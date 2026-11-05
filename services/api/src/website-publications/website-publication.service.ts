import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma, type WebsitePublication } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { PUBLIC_PUBLISHER_PHONE } from "./website-publication.dto";
import type {
  CreatePublicationDto,
  PrivatePublicationQueryDto,
  PublicPublicationQueryDto,
  ReviewPublicationDto,
  UpdatePublicationDto,
} from "./website-publication.dto";

const FIELDS = [
  "kind",
  "displayName",
  "title",
  "summary",
  "body",
  "city",
  "contactText",
  "publisherName",
  "publisherPhone",
  "coverStyle",
] as const;
const OPEN_STATUSES = ["draft", "pending", "approved", "rejected"] as const;
export const MAX_OPEN_PUBLICATIONS = 50;
export const MAX_PUBLICATIONS_PER_USER = 200;
const conflict = () =>
  new ConflictException("信息已被修改或状态已变化，请刷新后重试");
const notFound = () => new NotFoundException("信息不存在或暂未公开");

// Explicit field allowlists keep private account/review metadata off the website.
export const publicPublication = (item: WebsitePublication) => ({
  id: item.id,
  isDemo: item.isDemo,
  kind: item.kind,
  displayName: item.displayName,
  title: item.title,
  summary: item.summary,
  body: item.body,
  city: item.city,
  contactText: item.contactText,
  publisherName: item.publisherName,
  publisherPhone: item.publisherPhone,
  coverStyle: item.coverStyle,
  createdAt: item.createdAt.toISOString(),
  updatedAt: item.updatedAt.toISOString(),
  publishedAt: item.publishedAt?.toISOString() ?? null,
});
export const ownedPublication = (item: WebsitePublication) => ({
  ...publicPublication(item),
  contactConsentAt: item.contactConsentAt?.toISOString() ?? null,
  publicationFeePaidAt: item.publicationFeePaidAt?.toISOString() ?? null,
  feeWaiverReason: item.feeWaiverReason,
  status: item.status,
  revision: item.revision,
  reason: item.reason,
  submittedAt: item.submittedAt?.toISOString() ?? null,
  reviewedAt: item.reviewedAt?.toISOString() ?? null,
});
const adminPublication = (
  item: WebsitePublication & {
    author: { id: string; nickname: string; deletedAt: Date | null };
  },
) => ({
  ...ownedPublication(item),
  author: {
    id: item.author.id,
    nickname: item.author.nickname,
    deleted: item.author.deletedAt !== null,
  },
});
const authorSelect = { id: true, nickname: true, deletedAt: true } as const;

function search(
  query: PublicPublicationQueryDto,
): Prisma.WebsitePublicationWhereInput {
  // Prisma binds values; escape LIKE wildcards so a search is literal text.
  const q = query.q?.replace(/[\\%_]/g, "\\$&");
  return {
    ...(query.kind ? { kind: query.kind } : {}),
    ...(q
      ? {
          OR: ["displayName", "title", "summary", "city"].map((field) => ({
            [field]: { contains: q, mode: "insensitive" },
          })),
        }
      : {}),
  };
}

@Injectable()
export class WebsitePublicationService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async listPublic(query: PublicPublicationQueryDto) {
    const where: Prisma.WebsitePublicationWhereInput = {
      ...search(query),
      status: "published",
      author: { deletedAt: null },
    };
    return this.prisma.$transaction(
      async (tx) => ({
        items: (
          await tx.websitePublication.findMany({
            where,
            orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          })
        ).map(publicPublication),
        total: await tx.websitePublication.count({ where }),
        page: query.page,
        pageSize: query.pageSize,
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async getPublic(id: string) {
    const item = await this.prisma.websitePublication.findFirst({
      where: { id, status: "published", author: { deletedAt: null } },
    });
    if (!item) throw notFound();
    return publicPublication(item);
  }

  async listOwned(userId: string, query: PrivatePublicationQueryDto) {
    const where: Prisma.WebsitePublicationWhereInput = {
      ...search(query),
      authorId: userId,
      ...(query.status ? { status: query.status } : {}),
    };
    return this.prisma.$transaction(
      async (tx) => ({
        items: (
          await tx.websitePublication.findMany({
            where,
            orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          })
        ).map(ownedPublication),
        total: await tx.websitePublication.count({ where }),
        page: query.page,
        pageSize: query.pageSize,
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async getOwned(userId: string, id: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const item = await this.findOwned(tx, userId, id);
        return {
          ...ownedPublication(item),
          history: await this.history(tx, id),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async listAdmin(query: PrivatePublicationQueryDto) {
    const where: Prisma.WebsitePublicationWhereInput = {
      ...search(query),
      ...(query.status ? { status: query.status } : {}),
    };
    return this.prisma.$transaction(
      async (tx) => ({
        items: (
          await tx.websitePublication.findMany({
            where,
            include: { author: { select: authorSelect } },
            orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
          })
        ).map(adminPublication),
        total: await tx.websitePublication.count({ where }),
        page: query.page,
        pageSize: query.pageSize,
      }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async getAdmin(id: string) {
    return this.prisma.$transaction(async (tx) => this.adminDetail(tx, id), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  private async findOwned(
    tx: Prisma.TransactionClient,
    userId: string,
    id: string,
  ) {
    const item = await tx.websitePublication.findFirst({
      where: { id, authorId: userId },
    });
    if (!item) throw notFound();
    return item;
  }

  private async history(tx: Prisma.TransactionClient, id: string) {
    const rows = await tx.websitePublicationEvent.findMany({
      where: { publicationId: id },
      orderBy: { revision: "desc" },
      take: 50,
      select: {
        action: true,
        revision: true,
        fromStatus: true,
        toStatus: true,
        reason: true,
        actorType: true,
        createdAt: true,
      },
    });
    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  private async adminDetail(tx: Prisma.TransactionClient, id: string) {
    const item = await tx.websitePublication.findUnique({
      where: { id },
      include: { author: { select: authorSelect } },
    });
    if (!item) throw notFound();
    return { ...adminPublication(item), history: await this.history(tx, id) };
  }

  private async lockAccount(
    tx: Prisma.TransactionClient,
    userId: string,
    allowDeleted = false,
  ) {
    // Account-scoped lock serializes quota checks and author edits. It also
    // prevents a concurrent account deletion from being missed by publication.
    const rows = await tx.$queryRaw<{ id: string; deletedAt: Date | null }[]>`
      SELECT "id", "deletedAt" FROM "User" WHERE "id" = ${userId} FOR UPDATE
    `;
    if (!rows[0] || (!allowDeleted && rows[0].deletedAt !== null))
      throw new UnauthorizedException("账号不可用，请重新登录");
    return rows[0];
  }

  private async checkOpenLimit(tx: Prisma.TransactionClient, userId: string) {
    const count = await tx.websitePublication.count({
      where: { authorId: userId, status: { in: [...OPEN_STATUSES] } },
    });
    if (count >= MAX_OPEN_PUBLICATIONS)
      throw new ConflictException(
        "最多保留 50 条草稿、待审核或已驳回信息，请先撤回不需要的信息",
      );
  }

  private async record(
    tx: Prisma.TransactionClient,
    after: WebsitePublication,
    before: WebsitePublication | null,
    actorId: string,
    actorType: "user" | "admin",
    action: string,
  ) {
    await tx.websitePublicationEvent.create({
      data: {
        publicationId: after.id,
        actorId,
        actorType,
        action,
        revision: after.revision,
        fromStatus: before?.status ?? null,
        toStatus: after.status,
        reason: after.reason,
        snapshot: ownedPublication(after),
      },
    });
    if (actorType === "admin")
      await tx.adminAuditLog.create({
        data: {
          actorId,
          targetId: after.id,
          action: `website-publication.${action}`,
          details: {
            before: before ? ownedPublication(before) : null,
            after: ownedPublication(after),
          },
        },
      });
  }

  async create(userId: string, input: CreatePublicationDto) {
    return this.prisma
      .$transaction(async (tx) => {
        await this.lockAccount(tx, userId);
        const { id = randomUUID(), ...suppliedFields } = input;
        const fields = {
          ...suppliedFields,
          publisherName: suppliedFields.publisherName ?? "",
          publisherPhone: suppliedFields.publisherPhone ?? "",
        };
        const existing = await tx.websitePublication.findUnique({
          where: { id },
        });
        if (existing) {
          if (
            existing.authorId !== userId ||
            existing.revision !== 1 ||
            !FIELDS.every((field) => existing[field] === fields[field])
          )
            throw conflict();
          return {
            ...ownedPublication(existing),
            history: await this.history(tx, id),
          };
        }
        await this.checkOpenLimit(tx, userId);
        if (
          (await tx.websitePublication.count({
            where: { authorId: userId },
          })) >= MAX_PUBLICATIONS_PER_USER
        )
          throw new ConflictException(
            "当前账号最多保存 200 条信息，如需扩容请联系平台",
          );
        const item = await tx.websitePublication.create({
          data: { ...fields, id, authorId: userId },
        });
        await this.record(tx, item, null, userId, "user", "create");
        return {
          ...ownedPublication(item),
          history: await this.history(tx, id),
        };
      })
      .catch((error: unknown) => {
        // Two different accounts may concurrently submit the same client UUID.
        // Do not expose a raw database uniqueness failure or the other user's row.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
          throw conflict();
        throw error;
      });
  }

  async update(userId: string, id: string, input: UpdatePublicationDto) {
    const { revision, ...fields } = input;
    if (!FIELDS.some((field) => fields[field] !== undefined))
      throw new BadRequestException("请至少修改一个内容字段");
    return this.prisma.$transaction(async (tx) => {
      await this.lockAccount(tx, userId);
      const before = await this.findOwned(tx, userId, id);
      if (before.revision !== revision) throw conflict();
      if (!OPEN_STATUSES.some((status) => status === before.status))
        await this.checkOpenLimit(tx, userId);
      const changed = await tx.websitePublication.updateMany({
        where: { id, authorId: userId, revision },
        data: {
          ...fields,
          ...((
            ["publisherName", "publisherPhone", "contactText"] as const
          ).some(
            (field) =>
              fields[field] !== undefined && fields[field] !== before[field],
          )
            ? { contactConsentAt: null }
            : {}),
          status: "draft",
          revision: { increment: 1 },
          reason: "",
          submittedAt: null,
          reviewedAt: null,
          reviewedBy: null,
          publishedAt: null,
        },
      });
      if (changed.count !== 1) throw conflict();
      const item = await this.findOwned(tx, userId, id);
      await this.record(tx, item, before, userId, "user", "edit");
      return { ...ownedPublication(item), history: await this.history(tx, id) };
    });
  }

  private requirePublicContact(item: WebsitePublication) {
    if (
      !item.publisherName.trim() ||
      !item.publisherPhone ||
      !PUBLIC_PUBLISHER_PHONE.test(item.publisherPhone)
    )
      throw new BadRequestException(
        "请填写可公开的发布人姓名和有效联系电话后再提交",
      );
  }

  async submit(
    userId: string,
    id: string,
    revision: number,
    publicContactConsent: true,
  ) {
    if (publicContactConsent !== true)
      throw new BadRequestException("请确认同意公开发布人姓名、电话和信息");
    return this.prisma.$transaction(async (tx) => {
      await this.lockAccount(tx, userId);
      const before = await this.findOwned(tx, userId, id);
      if (
        before.revision !== revision ||
        !["draft", "rejected", "withdrawn"].includes(before.status)
      )
        throw conflict();
      this.requirePublicContact(before);
      if (before.status === "withdrawn") await this.checkOpenLimit(tx, userId);
      const changed = await tx.websitePublication.updateMany({
        where: { id, authorId: userId, revision, status: before.status },
        data: {
          status: "pending",
          contactConsentAt: new Date(),
          revision: { increment: 1 },
          reason: "",
          submittedAt: new Date(),
          reviewedAt: null,
          reviewedBy: null,
          publishedAt: null,
        },
      });
      if (changed.count !== 1) throw conflict();
      const item = await this.findOwned(tx, userId, id);
      await this.record(tx, item, before, userId, "user", "submit");
      return { ...ownedPublication(item), history: await this.history(tx, id) };
    });
  }

  async withdraw(userId: string, id: string, revision: number) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockAccount(tx, userId);
      const before = await this.findOwned(tx, userId, id);
      if (before.revision !== revision || before.status === "withdrawn")
        throw conflict();
      const changed = await tx.websitePublication.updateMany({
        where: { id, authorId: userId, revision, status: before.status },
        data: {
          status: "withdrawn",
          revision: { increment: 1 },
          publishedAt: null,
        },
      });
      if (changed.count !== 1) throw conflict();
      const item = await this.findOwned(tx, userId, id);
      await this.record(tx, item, before, userId, "user", "withdraw");
      return { ...ownedPublication(item), history: await this.history(tx, id) };
    });
  }

  async review(adminId: string, id: string, input: ReviewPublicationDto) {
    const reason = input.reason ?? "";
    if (input.decision !== "approve" && !reason)
      throw new BadRequestException("驳回或下架时请填写原因");
    return this.prisma.$transaction(async (tx) => {
      const initial = await tx.websitePublication.findUnique({ where: { id } });
      if (!initial) throw notFound();
      const user = await this.lockAccount(tx, initial.authorId, true);
      const before = await tx.websitePublication.findUniqueOrThrow({
        where: { id },
      });
      const expectedStatus =
        input.decision === "unpublish" ? "published" : "pending";
      if (
        before.revision !== input.revision ||
        before.status !== expectedStatus
      )
        throw conflict();
      if (input.decision === "approve") {
        if (user.deletedAt !== null)
          throw new ConflictException("发布者账号已注销，无法通过审核");
        this.requirePublicContact(before);
        if (!before.contactConsentAt)
          throw new BadRequestException(
            "发布者尚未确认公开姓名和电话，请退回补充后重新提交",
          );
      }
      const status =
        input.decision === "approve"
          ? before.publicationFeePaidAt || before.feeWaiverReason.trim()
            ? "published"
            : "approved"
          : input.decision === "reject"
            ? "rejected"
            : "withdrawn";
      const now = new Date();
      const changed = await tx.websitePublication.updateMany({
        where: { id, revision: input.revision, status: expectedStatus },
        data: {
          status,
          revision: { increment: 1 },
          reason,
          reviewedBy: adminId,
          reviewedAt: now,
          publishedAt: status === "published" ? now : null,
        },
      });
      if (changed.count !== 1) throw conflict();
      const after = await tx.websitePublication.findUniqueOrThrow({
        where: { id },
      });
      if (after.status === "published" && after.publicationFeePaidAt) {
        await tx.websitePublicationPaymentOrder.updateMany({
          where: { publicationId: id, status: "paid_review_required" },
          data: { status: "paid" },
        });
      }
      await this.record(tx, after, before, adminId, "admin", input.decision);
      return this.adminDetail(tx, id);
    });
  }
}
