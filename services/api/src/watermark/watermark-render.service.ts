import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, type WatermarkRenderJob } from "@prisma/client";
import sharp from "sharp";
import {
  ChangeWatermarkRender,
  CreateWatermarkRender,
  CreateOwnWatermarkProductRender,
  RenderErrorCode,
  RENDER_MAX_ATTEMPTS,
  RENDER_MAX_OUTPUT_BYTES,
  WatermarkRecipe,
  WatermarkRenderSummary,
  renderInputs,
  type WatermarkRenderQuery,
  type WatermarkRenderClaim,
} from "@lumio/shared";
import { PrismaService } from "../prisma/prisma.service";
import { ObjectStorage } from "../storage/object-storage";
import { WatermarkDraftService } from "./watermark-draft.service";

const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const include = {
  source: true,
  productVersion: true,
  user: { select: { id: true, nickname: true, deletedAt: true } },
} satisfies Prisma.WatermarkRenderJobInclude;
type Job = Prisma.WatermarkRenderJobGetPayload<{ include: typeof include }>;
const json = (v: unknown) =>
  JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const LEASE_MS = 120_000;
const MAX_RESULT_SPACE = 256 * 1024 * 1024;
const view = (row: Job): WatermarkRenderSummary =>
  WatermarkRenderSummary.parse({
    id: row.id,
    sourceProduct: row.productVersion
      ? {
          id: row.productVersion.productId,
          versionId: row.productVersion.id,
          version: row.productVersion.version,
          title: row.productVersion.title,
        }
      : null,
    draftId: row.source.draftId,
    draftRevision: row.source.revision,
    title: row.source.title,
    author: {
      id: row.userId,
      nickname: row.user.nickname,
      active: !row.user.deletedAt,
    },
    status: row.status,
    revision: row.revision,
    attempts: row.attempts,
    retries: row.retries,
    width: row.width,
    height: row.height,
    resultBytes: row.resultBytes,
    errorCode: row.errorCode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  });

@Injectable()
export class WatermarkRenderService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ObjectStorage) private readonly storage: ObjectStorage,
    @Inject(WatermarkDraftService)
    private readonly drafts: WatermarkDraftService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  workerKey() {
    const key = this.config.get<string>("WATERMARK_WORKER_TOKEN")?.trim();
    if (!key || key.length < 32 || key.length > 256)
      throw new ServiceUnavailableException("服务端出图尚未配置");
    return key;
  }
  private async lockUser(
    tx: Prisma.TransactionClient,
    userId: string,
    admin = false,
  ) {
    const users = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM "User" WHERE id=${userId} AND "deletedAt" IS NULL FOR NO KEY UPDATE`;
    if (!users.length)
      throw admin
        ? new ConflictException("用户账号已不可用")
        : new UnauthorizedException("用户账号已不可用");
  }
  private async row(
    id: string,
    userId?: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const row = await tx.watermarkRenderJob.findFirst({
      where: { id, ...(userId ? { userId } : {}) },
      include,
    });
    if (!row) throw new NotFoundException("出图任务不存在");
    return row;
  }
  private async audit(
    tx: Prisma.TransactionClient,
    action: string,
    row: WatermarkRenderJob,
    details: unknown = {},
    actorId: string | null = null,
  ) {
    await tx.adminAuditLog.create({
      data: {
        actorId,
        action: `watermark-render.${action}`,
        targetId: row.id,
        details: json({
          userId: row.userId,
          status: row.status,
          attempts: row.attempts,
          ...(details as object),
        }),
      },
    });
  }
  async list(query: WatermarkRenderQuery, userId?: string) {
    const where = {
      ...(userId ? { userId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    return this.prisma.$transaction(
      async (tx) => ({
        items: (
          await tx.watermarkRenderJob.findMany({
            where,
            include,
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          })
        ).map(view),
        total: await tx.watermarkRenderJob.count({ where }),
        page: query.page,
        pageSize: query.pageSize,
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  async get(id: string, userId?: string) {
    return view(await this.row(id, userId));
  }

  async create(userId: string, value: unknown) {
    const input = CreateWatermarkRender.safeParse(value);
    if (!input.success) throw new BadRequestException("出图请求无效");
    return this.createForSource(userId, input.data, null);
  }
  async createProductVersion(
    userId: string,
    productId: string,
    versionId: string,
    value: unknown,
  ) {
    const input = CreateOwnWatermarkProductRender.safeParse(value);
    if (!input.success) throw new BadRequestException("固定版本试运行请求无效");
    return this.createForSource(userId, input.data, {
      productId: productId.toLowerCase(),
      versionId: versionId.toLowerCase(),
    });
  }
  private async productSource(
    userId: string,
    productId: string,
    versionId: string,
    tx: Prisma.TransactionClient = this.prisma,
    lock = false,
  ) {
    if (lock)
      await tx.$queryRaw`SELECT id FROM "WatermarkProduct" WHERE id=${productId}::uuid AND "userId"=${userId} FOR SHARE`;
    const version = await tx.watermarkProductVersion.findFirst({
      where: { id: versionId, productId, userId },
      include: { product: true, review: { include: { source: true } } },
    });
    if (!version) throw new NotFoundException("自己的商品版本不存在");
    if (version.product.status !== "draft")
      throw new ConflictException("商品已归档，请联系平台恢复后再试运行");
    if (version.review.status !== "approved")
      throw new ConflictException("该固定版本尚未通过审核");
    return version.review.source;
  }
  private async createForSource(
    userId: string,
    data: CreateWatermarkRender | CreateOwnWatermarkProductRender,
    product: { productId: string; versionId: string } | null,
  ) {
    this.workerKey();
    const requestHash = product
      ? hash({ source: "own_product_version", ...product, ...data })
      : hash(data);
    const replay = await this.prisma.watermarkRenderJob.findUnique({
      where: { id: data.id },
      include,
    });
    if (replay) {
      if (replay.userId !== userId)
        throw new NotFoundException("出图任务不存在");
      if (replay.user.deletedAt)
        throw new UnauthorizedException("用户账号已不可用");
      if (
        replay.productVersionId !== (product?.versionId ?? null) ||
        replay.requestHash !== requestHash
      )
        throw new ConflictException("请求编号已用于其他出图内容");
      return view(replay);
    }
    const draftData = data as CreateWatermarkRender;
    const source = product
      ? await this.productSource(userId, product.productId, product.versionId)
      : await this.prisma.watermarkDraftRevision.findFirst({
          where: {
            draftId: draftData.draftId,
            revision: draftData.draftRevision,
            userId,
          },
        });
    if (!source) throw new NotFoundException("自己的已保存流程版本不存在");
    let inputs: ReturnType<typeof renderInputs>;
    try {
      inputs = renderInputs(
        WatermarkRecipe.parse(source.recipe),
        data.inputMaterialId,
        data.slotValues,
      );
    } catch (e) {
      throw new BadRequestException(
        e instanceof Error ? e.message : "替换内容无效",
      );
    }
    const materials = await this.prisma.watermarkMaterial.findMany({
      where: { id: { in: inputs.materialIds }, userId, status: "ready" },
    });
    if (materials.length !== inputs.materialIds.length || materials.length > 64)
      throw new BadRequestException("流程或输入引用了未完成或不属于自己的素材");
    if (materials.reduce((sum, m) => sum + m.bytes, 0) > 40 * 1024 * 1024)
      throw new BadRequestException("本次出图素材总量超过 40 MB");
    const base = materials.find((m) => m.id === data.inputMaterialId)!;
    for (const m of materials) await this.drafts.readMaterial(userId, m.id);
    return this.prisma.$transaction(
      async (tx) => {
        await this.lockUser(tx, userId);
        const prior = await tx.watermarkRenderJob.findUnique({
          where: { id: data.id },
          include,
        });
        if (prior) {
          if (prior.userId !== userId)
            throw new NotFoundException("出图任务不存在");
          if (
            prior.productVersionId !== (product?.versionId ?? null) ||
            prior.requestHash !== requestHash
          )
            throw new ConflictException("请求编号已用于其他出图内容");
          return view(prior);
        }
        if (product) {
          const currentSource = await this.productSource(
            userId,
            product.productId,
            product.versionId,
            tx,
            true,
          );
          if (currentSource.id !== source.id)
            throw new ConflictException("固定版本来源已变化");
        } else {
          const draft = await tx.watermarkDraft.findFirst({
            where: { id: draftData.draftId, userId, status: "draft" },
          });
          if (!draft) throw new BadRequestException("请先恢复自己的流程草稿");
          if (draft.revision !== draftData.draftRevision)
            throw new ConflictException(
              "流程已更新，请重新读取后确认要使用的版本",
            );
        }
        const [total, active, recent] = await Promise.all([
          tx.watermarkRenderJob.count({ where: { userId } }),
          tx.watermarkRenderJob.count({
            where: { userId, status: { in: ["queued", "running"] } },
          }),
          tx.watermarkRenderJob.count({
            where: {
              userId,
              createdAt: { gte: new Date(Date.now() - 86400000) },
            },
          }),
        ]);
        if (active >= 5 || total >= 200 || recent >= 50)
          throw new HttpException(
            "已达到当前出图任务上限，请等待任务完成或联系平台",
            422,
          );
        const row = await tx.watermarkRenderJob.create({
          data: {
            id: data.id,
            userId,
            sourceRevisionId: source.id,
            productVersionId: product?.versionId ?? null,
            inputMaterialId: base.id,
            slotValues: json(inputs.slotValues),
            requestHash,
            width: base.width,
            height: base.height,
          },
          include,
        });
        await tx.watermarkRenderInput.createMany({
          data: inputs.materialIds.map((materialId) => ({
            jobId: row.id,
            userId,
            materialId,
          })),
        });
        await this.audit(tx, "create", row, {
          sourceRevisionId: source.id,
          sourceKind: product ? "own_product_version" : "own_draft",
          productVersionId: product?.versionId ?? null,
          recipeHash: hash(source.recipe),
        });
        return view(row);
      },
      { timeout: 15000 },
    );
  }

  async change(
    id: string,
    userId: string,
    action: "retry" | "cancel",
    value: unknown,
    actorId?: string,
  ) {
    const input = ChangeWatermarkRender.safeParse(value);
    if (!input.success) throw new BadRequestException("操作请求无效");
    const requestHash = hash({
      id,
      userId,
      actorId: actorId ?? null,
      action,
      ...input.data,
    });
    return this.prisma.$transaction(async (tx) => {
      if (actorId) {
        const admins = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM "AdminAccount" WHERE id=${actorId} AND role='owner' AND "disabledAt" IS NULL FOR SHARE`;
        if (!admins.length)
          throw new ForbiddenException("当前账号无任务操作权限");
      }
      await this.lockUser(tx, userId, Boolean(actorId));
      const candidate = await this.row(id, userId, tx);
      if (
        action === "retry" &&
        candidate.productVersion &&
        candidate.actionRequestId !== input.data.requestId
      )
        await this.productSource(
          userId,
          candidate.productVersion.productId,
          candidate.productVersion.id,
          tx,
          true,
        );
      await tx.$queryRaw`SELECT id FROM "WatermarkRenderJob" WHERE id=${id}::uuid FOR UPDATE`;
      const row = await this.row(id, userId, tx);
      if (row.actionRequestId === input.data.requestId) {
        if (row.actionRequestHash !== requestHash)
          throw new ConflictException("操作编号已用于其他内容");
        return view(row);
      }
      if (row.revision !== input.data.revision)
        throw new ConflictException("任务状态已变化，请刷新");
      if (
        action === "retry"
          ? row.status !== "failed"
          : !["queued", "running"].includes(row.status)
      )
        throw new ConflictException("当前任务状态不能执行此操作");
      if (action === "retry") {
        this.workerKey();
        if (
          row.retries >= 5 ||
          (await tx.watermarkRenderJob.count({
            where: { userId, status: { in: ["queued", "running"] } },
          })) >= 5
        )
          throw new HttpException("当前任务重试或并行数量已达到上限", 422);
      }
      const updated = await tx.watermarkRenderJob.update({
        where: { id },
        data: {
          status: action === "retry" ? "queued" : "cancelled",
          revision: { increment: 1 },
          leaseToken: null,
          leaseUntil: null,
          workerId: null,
          ...(action === "retry"
            ? {
                attempts: 0,
                retries: { increment: 1 },
                availableAt: new Date(),
                errorCode: "",
                completedAt: null,
              }
            : { completedAt: new Date() }),
          actionRequestId: input.data.requestId,
          actionRequestHash: requestHash,
        },
        include,
      });
      await this.audit(
        tx,
        action,
        updated,
        { requestId: input.data.requestId },
        actorId,
      );
      return view(updated);
    });
  }
  async adminChange(
    id: string,
    actorId: string,
    action: "retry" | "cancel",
    value: unknown,
  ) {
    const row = await this.row(id);
    return this.change(id, row.userId, action, value, actorId);
  }

  private assertLease(row: Job, leaseToken: string) {
    if (
      row.user.deletedAt ||
      row.status !== "running" ||
      row.leaseToken !== leaseToken ||
      !row.leaseUntil ||
      row.leaseUntil.getTime() <= Date.now()
    )
      throw new ConflictException("执行租约已失效");
  }
  async claim(workerId: string): Promise<WatermarkRenderClaim | null> {
    const claimed = await this.prisma.$transaction(
      async (tx) => {
        for (let i = 0; i < 20; i++) {
          const rows = await tx.$queryRaw<WatermarkRenderJob[]>`
          SELECT j.* FROM "WatermarkRenderJob" j JOIN "User" u ON u.id=j."userId"
          WHERE u."deletedAt" IS NULL AND ((j.status='queued' AND j."availableAt"<=NOW()) OR (j.status='running' AND j."leaseUntil"<=NOW()))
          ORDER BY j."availableAt", j."createdAt", j.id FOR UPDATE OF j SKIP LOCKED LIMIT 1`;
          const row = rows[0];
          if (!row) return null;
          if (row.attempts >= RENDER_MAX_ATTEMPTS) {
            const failed = await tx.watermarkRenderJob.update({
              where: { id: row.id },
              data: {
                status: "failed",
                errorCode: "attempts_exhausted",
                leaseToken: null,
                leaseUntil: null,
                workerId: null,
                completedAt: new Date(),
                revision: { increment: 1 },
              },
            });
            await this.audit(tx, "exhausted", failed);
            continue;
          }
          const running = await tx.watermarkRenderJob.update({
            where: { id: row.id },
            data: {
              status: "running",
              leaseToken: randomUUID(),
              workerId,
              leaseUntil: new Date(Date.now() + LEASE_MS),
              attempts: { increment: 1 },
              revision: { increment: 1 },
              errorCode: "",
            },
            include: { source: true, inputs: { include: { material: true } } },
          });
          await this.audit(tx, "claim", running);
          return running;
        }
        return null;
      },
      { timeout: 15000 },
    );
    if (!claimed) return null;
    return {
      id: claimed.id,
      leaseToken: claimed.leaseToken!,
      leaseUntil: claimed.leaseUntil!.toISOString(),
      recipe: WatermarkRecipe.parse(claimed.source.recipe),
      slotValues: claimed.slotValues as Record<string, string>,
      width: claimed.width,
      height: claimed.height,
      materials: claimed.inputs.map(({ material: m }) => ({
        id: m.id,
        bytes: m.bytes,
        sha256: m.sha256,
      })),
    };
  }
  async heartbeat(id: string, lease: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "WatermarkRenderJob" WHERE id=${id}::uuid FOR UPDATE`;
      const row = await this.row(id, undefined, tx);
      this.assertLease(row, lease);
      const next = await tx.watermarkRenderJob.update({
        where: { id },
        data: { leaseUntil: new Date(Date.now() + LEASE_MS) },
      });
      return { leaseUntil: next.leaseUntil!.toISOString() };
    });
  }
  async input(id: string, lease: string, materialId: string) {
    const row = await this.row(id);
    this.assertLease(row, lease);
    const linked = await this.prisma.watermarkRenderInput.findUnique({
      where: { jobId_materialId: { jobId: id, materialId } },
    });
    if (!linked || linked.userId !== row.userId)
      throw new NotFoundException("此任务未引用该素材");
    const bytes = await this.drafts.readMaterial(row.userId, materialId);
    this.assertLease(await this.row(id), lease);
    return bytes;
  }
  async fail(id: string, lease: string, code: unknown) {
    const parsed = RenderErrorCode.safeParse(code);
    if (!parsed.success) throw new BadRequestException("错误类别无效");
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "WatermarkRenderJob" WHERE id=${id}::uuid FOR UPDATE`;
      const row = await this.row(id, undefined, tx);
      this.assertLease(row, lease);
      const final = row.attempts >= RENDER_MAX_ATTEMPTS;
      const updated = await tx.watermarkRenderJob.update({
        where: { id },
        data: {
          status: final ? "failed" : "queued",
          errorCode: parsed.data,
          availableAt: new Date(Date.now() + 5000),
          leaseToken: null,
          leaseUntil: null,
          workerId: null,
          revision: { increment: 1 },
          completedAt: final ? new Date() : null,
        },
        include,
      });
      await this.audit(tx, "failure", updated, { code: parsed.data });
      return view(updated);
    });
  }

  async complete(id: string, lease: string, file?: Express.Multer.File) {
    if (
      !file?.buffer.length ||
      file.size > RENDER_MAX_OUTPUT_BYTES ||
      file.mimetype !== "image/png"
    )
      throw new BadRequestException("成品必须是 20 MB 以内的 PNG");
    const row = await this.row(id),
      sha256 = createHash("sha256").update(file.buffer).digest("hex");
    const isReplay = (current: Job) =>
      current.status === "succeeded" &&
      current.completedLease === lease &&
      current.resultSha256 === sha256;
    if (row.user.deletedAt) throw new ConflictException("用户账号已不可用");
    if (isReplay(row)) return view(row);
    this.assertLease(row, lease);
    try {
      const meta = await sharp(file.buffer, {
        limitInputPixels: 16_777_216,
        failOn: "warning",
      }).metadata();
      if (
        meta.format !== "png" ||
        (meta.pages ?? 1) !== 1 ||
        meta.width !== row.width ||
        meta.height !== row.height
      )
        throw new Error();
      await sharp(file.buffer, {
        limitInputPixels: 16_777_216,
        failOn: "warning",
      })
        .raw()
        .toBuffer();
    } catch {
      throw new BadRequestException("成品无法解码或尺寸与输入不一致");
    }
    // A distinct object for every upload attempt prevents a stale finalizer from
    // overwriting or deleting the winner's file. Only the committed key is downloadable.
    const key = `watermark-results/${row.userId}/${id}/${randomUUID()}.png`;
    try {
      await this.storage.assertPrivateBucket();
      await this.storage.putPrivate(key, file.buffer, "image/png");
      await this.storage.assertAnonymousDenied(key);
      await this.storage.assertObject(key, file.size, sha256);
      const final = await this.prisma.$transaction(
        async (tx) => {
          await this.lockUser(tx, row.userId, true);
          await tx.$queryRaw`SELECT id FROM "WatermarkRenderJob" WHERE id=${id}::uuid FOR UPDATE`;
          const current = await this.row(id, row.userId, tx);
          if (isReplay(current)) return current;
          this.assertLease(current, lease);
          const used = await tx.watermarkRenderJob.aggregate({
            where: { userId: row.userId, status: "succeeded" },
            _sum: { resultBytes: true },
          });
          if ((used._sum.resultBytes ?? 0) + file.size > MAX_RESULT_SPACE)
            throw new HttpException("成品空间已达到当前上限", 422);
          const completed = await tx.watermarkRenderJob.update({
            where: { id },
            data: {
              status: "succeeded",
              completedAt: new Date(),
              completedLease: lease,
              leaseToken: null,
              leaseUntil: null,
              workerId: null,
              errorCode: "",
              resultKey: key,
              resultBytes: file.size,
              resultSha256: sha256,
              revision: { increment: 1 },
            },
            include,
          });
          await this.audit(tx, "complete", completed, {
            sha256,
            bytes: file.size,
          });
          return completed;
        },
        { timeout: 15000 },
      );
      if (final.resultKey !== key)
        await this.storage.remove(key).catch(() => undefined);
      return view(final);
    } catch (error) {
      // Preserve a possibly committed result when a DB response was lost; never
      // delete on an uncertain read. Unreferenced orphan cleanup is a later job.
      const current = await this.prisma.watermarkRenderJob
        .findUnique({ where: { id }, select: { resultKey: true } })
        .catch(() => undefined);
      if (current && current.resultKey !== key)
        await this.storage.remove(key).catch(() => undefined);
      throw error;
    }
  }
  async content(id: string, userId: string) {
    const row = await this.row(id, userId);
    if (row.user.deletedAt) throw new UnauthorizedException("用户账号已不可用");
    if (
      row.status !== "succeeded" ||
      !row.resultKey ||
      !row.resultBytes ||
      !row.resultSha256
    )
      throw new ConflictException("出图尚未完成");
    await this.storage.assertPrivateBucket();
    await this.storage.assertAnonymousDenied(row.resultKey);
    const bytes = await this.storage.readPrivate(
      row.resultKey,
      row.resultBytes,
      row.resultSha256,
      RENDER_MAX_OUTPUT_BYTES,
    );
    const current = await this.row(id, userId);
    if (current.user.deletedAt)
      throw new UnauthorizedException("用户账号已不可用");
    if (
      current.status !== "succeeded" ||
      current.resultKey !== row.resultKey ||
      current.resultSha256 !== row.resultSha256
    )
      throw new ConflictException("成品状态已变化，请重新读取");
    return bytes;
  }
}
