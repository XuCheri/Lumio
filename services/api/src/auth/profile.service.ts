import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma, type ProfileAvatar } from "@prisma/client";
import {
  PROFILE_AVATAR_MAX_BYTES,
  ProfileAvatarId,
  ProfileAvatarView,
  profileAvatarUrl,
  profileAvatarPreviewUrl,
  UpdateProfileInput,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import { ObjectStorage } from "../storage/object-storage";
import { prepareProfileAvatar } from "./profile-image";

const LEASE_MS = 120_000;
const view = (row: ProfileAvatar): ProfileAvatarView =>
  ProfileAvatarView.parse({
    id: row.id,
    status: "ready",
    avatarUrl: profileAvatarUrl(row.id),
    previewUrl: profileAvatarPreviewUrl(row.id),
    width: row.width,
    height: row.height,
    bytes: row.bytes,
    mime: "image/webp",
  });

@Injectable()
export class ProfileService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
  ) {}
  private async activeUser(
    userId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt)
      throw new UnauthorizedException("用户不存在或已注销");
    return user;
  }
  private async lockUser(tx: Prisma.TransactionClient, userId: string) {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
    return this.activeUser(userId, tx);
  }
  private async lockUpload(tx: Prisma.TransactionClient, id: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`profile-avatar:${id}`}, 0))`;
  }
  private async avatar(
    userId: string,
    id: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const row = await tx.profileAvatar.findFirst({
      where: { id, userId, status: "ready" },
    });
    if (!row) throw new NotFoundException("头像不存在或尚未上传完成");
    return row;
  }
  private async readObject(row: ProfileAvatar) {
    await this.storage.assertPrivateBucket();
    await this.storage.assertAnonymousDenied(row.objectKey);
    return this.storage.readPrivate(
      row.objectKey,
      row.bytes,
      row.sha256,
      PROFILE_AVATAR_MAX_BYTES,
    );
  }
  private invalidSelection(error: unknown): never {
    if (error instanceof NotFoundException)
      throw new BadRequestException("请选择本人已上传完成的头像");
    throw error;
  }
  async updateProfile(userId: string, value: unknown) {
    const parsed = UpdateProfileInput.safeParse(value);
    if (!parsed.success)
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? "资料格式无效",
      );
    const input = parsed.data;
    // Check actual bytes before the transaction; an immutable ready record is
    // checked again after locking User, using the same lock as account deletion.
    if (input.avatarId)
      await this.readAvatar(userId, input.avatarId).catch((error) =>
        this.invalidSelection(error),
      );
    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      if (input.avatarId)
        await this.avatar(userId, input.avatarId, tx).catch((error) =>
          this.invalidSelection(error),
        );
      return tx.user.update({
        where: { id: userId },
        data: {
          nickname: input.nickname,
          ...(input.bio !== undefined ? { bio: input.bio || null } : {}),
          ...(input.avatarId !== undefined
            ? {
                avatarUrl: input.avatarId
                  ? profileAvatarUrl(input.avatarId)
                  : null,
              }
            : {}),
        },
      });
    });
  }
  async uploadAvatar(
    userId: string,
    requestId: string,
    file: Express.Multer.File,
  ) {
    const id = ProfileAvatarId.safeParse(requestId.toLowerCase());
    if (!id.success) throw new BadRequestException("上传编号无效");
    requestId = id.data;
    this.storage.settings();
    await this.activeUser(userId);
    const prepared = await prepareProfileAvatar(file.buffer, userId);
    const leaseToken = randomUUID();
    const reserved = await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      await this.lockUpload(tx, requestId);
      const existing = await tx.profileAvatar.findUnique({
        where: { id: requestId },
      });
      if (existing) {
        if (
          existing.userId !== userId ||
          existing.requestHash !== prepared.requestHash
        )
          throw new ConflictException(
            "此上传编号已用于其他账号或文件，请重新选择头像",
          );
        if (existing.status === "ready") return { row: existing, replay: true };
        if (
          existing.sha256 !== prepared.sha256 ||
          existing.bytes !== prepared.bytes ||
          existing.width !== prepared.width ||
          existing.height !== prepared.height
        )
          throw new ConflictException("头像处理结果已变化，请重新选择头像");
        if (
          existing.status === "pending" &&
          existing.leaseUntil &&
          existing.leaseUntil.getTime() > Date.now()
        )
          throw new ConflictException(
            "本次上传正在处理中，请稍后使用同一文件重试",
          );
      }
      const data = {
        status: "pending" as const,
        leaseToken,
        leaseUntil: new Date(Date.now() + LEASE_MS),
      };
      const row = existing
        ? await tx.profileAvatar.update({ where: { id: requestId }, data })
        : await tx.profileAvatar.create({
            data: {
              id: requestId,
              userId,
              requestHash: prepared.requestHash,
              objectKey: `private/profile-avatars/${userId}/${requestId}/${prepared.sha256}.webp`,
              sha256: prepared.sha256,
              bytes: prepared.bytes,
              width: prepared.width,
              height: prepared.height,
              ...data,
            },
          });
      return { row, replay: false };
    });
    if (reserved.replay) {
      await this.readAvatar(userId, requestId);
      return view(reserved.row);
    }
    try {
      await this.storage.assertPrivateBucket();
      const probeKey = `private/profile-avatars/${userId}/${requestId}/privacy-probe-${leaseToken}.webp`;
      try {
        await this.storage.putPrivate(
          probeKey,
          Buffer.from("Lumio private storage probe"),
          "text/plain",
        );
        await this.storage.assertAnonymousDenied(probeKey);
      } finally {
        await this.storage.remove(probeKey).catch(() => undefined);
      }
      // All leases for this request write exactly the same normalized bytes.
      await this.storage.putPrivate(
        reserved.row.objectKey,
        prepared.data,
        "image/webp",
      );
      await this.readObject(reserved.row);
      const ready = await this.prisma.$transaction(async (tx) => {
        await this.lockUser(tx, userId);
        await this.lockUpload(tx, requestId);
        const current = await tx.profileAvatar.findUniqueOrThrow({
          where: { id: requestId },
        });
        if (current.status === "ready") return current;
        if (
          current.status !== "pending" ||
          current.leaseToken !== leaseToken ||
          !current.leaseUntil ||
          current.leaseUntil.getTime() <= Date.now()
        )
          throw new ConflictException("本次上传租约已失效，请使用同一文件重试");
        return tx.profileAvatar.update({
          where: { id: requestId },
          data: {
            status: "ready",
            leaseToken: null,
            leaseUntil: null,
          },
        });
      });
      return view(ready);
    } catch (error) {
      try {
        await this.prisma.profileAvatar.updateMany({
          where: { id: requestId, userId, status: "pending", leaseToken },
          data: { status: "failed", leaseToken: null, leaseUntil: null },
        });
      } catch {
        /* A lost DB response keeps a recoverable pending intent. */
      }
      // Never delete a real object: another lease or uncertain commit may own it.
      if (
        error instanceof ConflictException ||
        error instanceof UnauthorizedException ||
        error instanceof ServiceUnavailableException
      )
        throw error;
      throw new ServiceUnavailableException(
        "头像保存尚未完成，请使用同一文件重试",
      );
    }
  }
  async readAvatar(userId: string, id: string) {
    if (!ProfileAvatarId.safeParse(id).success)
      throw new NotFoundException("头像不存在");
    await this.activeUser(userId);
    const row = await this.avatar(userId, id);
    const buffer = await this.readObject(row);
    await this.activeUser(userId);
    return buffer;
  }
  async publicAvatar(id: string) {
    if (!ProfileAvatarId.safeParse(id).success)
      throw new NotFoundException("头像不存在");
    const url = profileAvatarUrl(id);
    const authorize = async () => {
      const row = await this.prisma.profileAvatar.findFirst({
        where: {
          id,
          status: "ready",
          user: { deletedAt: null, avatarUrl: url },
        },
      });
      if (!row) throw new NotFoundException("头像当前不可公开访问");
      return row;
    };
    const row = await authorize();
    const buffer = await this.readObject(row);
    await authorize();
    return buffer;
  }
}
