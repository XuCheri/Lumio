import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { Prisma, type WebsitePublicationPaymentOrder } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { ownedPublication } from "./website-publication.service";
import {
  WebsiteAlipayService,
  type WebsiteAlipayTrade,
} from "./website-alipay.service";

export const websitePaymentOrder = (o: WebsitePublicationPaymentOrder) => ({
  id: o.id,
  requestId: o.requestId,
  publicationId: o.publicationId,
  publicationRevision: o.publicationRevision,
  terminal: o.terminal as "pc" | "wap",
  amountFen: o.amountFen,
  status: o.status,
  createdAt: o.createdAt.toISOString(),
  expiresAt: o.expiresAt.toISOString(),
  paidAt: o.paidAt?.toISOString() ?? null,
});
const notFound = () => new NotFoundException("付款订单或本人信息不存在");
const conflict = () =>
  new ConflictException("资料或付款状态已变化，请刷新后重试");
const expectation = (o: WebsitePublicationPaymentOrder) => ({
  ...o,
  id: `wp_${o.id}`,
});

@Injectable()
export class WebsitePublicationPaymentService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WebsiteAlipayService) private readonly alipay: WebsiteAlipayService,
  ) {}
  config() {
    return this.alipay.status();
  }
  private async lockAccount(tx: Prisma.TransactionClient, userId: string) {
    const rows = await tx.$queryRaw<
      { id: string; deletedAt: Date | null }[]
    >`SELECT "id","deletedAt" FROM "User" WHERE "id"=${userId} FOR UPDATE`;
    if (!rows[0]) throw notFound();
    return rows[0];
  }
  private async ownedOrder(userId: string, id: string) {
    const order = await this.prisma.websitePublicationPaymentOrder.findFirst({
      where: { id, authorId: userId },
    });
    if (!order) throw notFound();
    return order;
  }
  async state(userId: string, publicationId: string) {
    const item = await this.prisma.websitePublication.findFirst({
      where: { id: publicationId, authorId: userId },
    });
    if (!item) throw notFound();
    const order = await this.prisma.websitePublicationPaymentOrder.findFirst({
      where: { publicationId, authorId: userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const config = this.config();
    return {
      ...config,
      paid: !!item.publicationFeePaidAt,
      waived: !!item.feeWaiverReason.trim(),
      order: order ? websitePaymentOrder(order) : null,
    };
  }
  async list(userId: string, cursor?: string) {
    if (
      cursor &&
      !(await this.prisma.websitePublicationPaymentOrder.findFirst({
        where: { id: cursor, authorId: userId },
      }))
    )
      throw notFound();
    const rows = await this.prisma.websitePublicationPaymentOrder.findMany({
      where: { authorId: userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 21,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return {
      items: rows.slice(0, 20).map(websitePaymentOrder),
      nextCursor: rows.length > 20 ? rows[19]!.id : null,
    };
  }
  async prepare(
    userId: string,
    publicationId: string,
    input: { requestId: string; revision: number; terminal: "pc" | "wap" },
  ) {
    const settings = this.alipay.configuration();
    if (!settings.terminals.includes(input.terminal))
      throw new BadRequestException("该终端的支付宝网站支付尚未开通");
    const order = await this.prisma
      .$transaction(async (tx) => {
        const user = await this.lockAccount(tx, userId);
        if (user.deletedAt) throw new UnauthorizedException("账号不可用");
        const p = await tx.websitePublication.findFirst({
          where: { id: publicationId, authorId: userId },
        });
        if (!p) throw notFound();
        if (p.isDemo) throw new BadRequestException("演示信息不可收款");
        if (p.publicationFeePaidAt || p.feeWaiverReason.trim())
          throw new ConflictException(
            "本条信息已付费或已豁免费用，无需再次付款",
          );
        if (
          p.status !== "approved" ||
          p.revision !== input.revision ||
          !p.contactConsentAt ||
          !p.publisherName.trim() ||
          !p.publisherPhone
        )
          throw conflict();
        const existing = await tx.websitePublicationPaymentOrder.findUnique({
          where: { requestId: input.requestId },
        });
        if (existing) {
          if (
            existing.authorId !== userId ||
            existing.publicationId !== publicationId ||
            existing.publicationRevision !== input.revision ||
            existing.terminal !== input.terminal
          )
            throw conflict();
          if (
            existing.status !== "pending" ||
            existing.expiresAt.getTime() <= Date.now()
          )
            throw new ConflictException(
              "付款订单已到期或状态已变化，请先同步订单",
            );
          return existing;
        }
        if (
          await tx.websitePublicationPaymentOrder.findFirst({
            where: { publicationId, status: "pending" },
          })
        )
          throw new ConflictException(
            "已有待确认付款订单，请先同步或取消，避免重复付款",
          );
        const now = new Date();
        return tx.websitePublicationPaymentOrder.create({
          data: {
            id: randomUUID(),
            requestId: input.requestId,
            publicationId,
            authorId: userId,
            publicationRevision: input.revision,
            amountFen: settings.priceFen!,
            terminal: input.terminal,
            createdAt: now,
            expiresAt: new Date(now.getTime() + 30 * 60_000),
          },
        });
      })
      .catch((e: unknown) => {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        )
          throw conflict();
        throw e;
      });
    return {
      order: websitePaymentOrder(order),
      checkoutUrl: this.alipay.prepare(expectation(order), input.terminal),
    };
  }
  private async apply(
    order: WebsitePublicationPaymentOrder,
    trade: WebsiteAlipayTrade,
  ) {
    return this.prisma
      .$transaction(async (tx) => {
        const user = await this.lockAccount(tx, order.authorId);
        // All publication writers lock the account first; this preserves the same lock order.
        const p = await tx.websitePublication.findUnique({
          where: { id: order.publicationId },
        });
        if (!p) throw notFound();
        const o = await tx.websitePublicationPaymentOrder.findUniqueOrThrow({
          where: { id: order.id },
        });
        if (["paid", "paid_review_required"].includes(o.status))
          return {
            order: websitePaymentOrder(o),
            publicationStatus: p.status,
            message:
              o.status === "paid"
                ? "付款已确认，信息已公开。"
                : "付款已确认；资料已变化，需重新提交审核，无需重复付费。",
          };
        if (trade.state === "paid") {
          if (!trade.tradeNo) throw new BadRequestException("缺少支付宝交易号");
          const paidAt = trade.paidAt ?? new Date();
          const publish =
            user.deletedAt === null &&
            p.authorId === o.authorId &&
            p.status === "approved" &&
            p.revision === o.publicationRevision &&
            !!p.contactConsentAt &&
            !p.isDemo;
          const updated = await tx.websitePublication.update({
            where: { id: p.id },
            data: {
              publicationFeePaidAt: p.publicationFeePaidAt ?? paidAt,
              ...(publish
                ? { status: "published", publishedAt: new Date() }
                : p.status === "approved"
                  ? {
                      status: "draft",
                      reason:
                        "款项已确认，付款对应资料版本已变化，请重新提交审核；无需重复付费。",
                      reviewedAt: null,
                      reviewedBy: null,
                      submittedAt: null,
                      publishedAt: null,
                    }
                  : {}),
              revision: { increment: 1 },
            },
          });
          const after = await tx.websitePublicationPaymentOrder.update({
            where: { id: o.id },
            data: {
              status: publish ? "paid" : "paid_review_required",
              tradeNo: trade.tradeNo,
              paidAt,
            },
          });
          await tx.websitePublicationEvent.create({
            data: {
              publicationId: p.id,
              actorId: o.authorId,
              actorType: "payment",
              action: publish ? "payment-publish" : "payment-review",
              revision: updated.revision,
              fromStatus: p.status,
              toStatus: updated.status,
              reason: publish
                ? "支付宝付款核验通过"
                : "款项已确认，资料已变更或撤回，保留已付费权益待重新审核",
              snapshot: ownedPublication(updated),
            },
          });
          return {
            order: websitePaymentOrder(after),
            publicationStatus: updated.status,
            message: publish
              ? "付款已确认，信息已公开。"
              : "付款已确认；资料已变化，需重新提交审核，无需重复付费。",
          };
        }
        if (
          trade.state === "closed" ||
          (trade.state === "missing" &&
            Date.now() > o.expiresAt.getTime() + 5 * 60_000)
        ) {
          const after = await tx.websitePublicationPaymentOrder.update({
            where: { id: o.id },
            data: { status: "closed" },
          });
          return {
            order: websitePaymentOrder(after),
            publicationStatus: p.status,
            message: "付款订单已关闭，未产生发布权益。",
          };
        }
        return {
          order: websitePaymentOrder(o),
          publicationStatus: p.status,
          message:
            trade.state === "missing"
              ? "支付宝尚未生成交易。原付款链接仍可能有效，请到期后再同步；不要重复付款。"
              : "尚未确认付款，请稍后同步订单。",
        };
      })
      .catch((e: unknown) => {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        )
          throw new ConflictException(
            "交易号已被其他订单使用，款项需核对，请联系平台",
          );
        throw e;
      });
  }
  async reconcile(userId: string, id: string) {
    const order = await this.ownedOrder(userId, id);
    if (["paid", "paid_review_required"].includes(order.status)) {
      const p = await this.prisma.websitePublication.findUniqueOrThrow({
        where: { id: order.publicationId },
      });
      return {
        order: websitePaymentOrder(order),
        publicationStatus: p.status,
        message: "付款已由服务端核验，无需重复付款。",
      };
    }
    return this.apply(order, await this.alipay.query(expectation(order)));
  }
  async cancel(userId: string, id: string) {
    const order = await this.ownedOrder(userId, id);
    if (["paid", "paid_review_required"].includes(order.status))
      return this.reconcile(userId, id);
    await this.alipay.close(expectation(order).id);
    return this.apply(order, await this.alipay.query(expectation(order)));
  }
  async notify(body: unknown) {
    const data = this.alipay.notification(body);
    if (!/^wp_[0-9a-f-]{36}$/i.test(data.out_trade_no!)) throw notFound();
    const order = await this.prisma.websitePublicationPaymentOrder.findUnique({
      where: { id: data.out_trade_no!.slice(3) },
    });
    if (!order) throw notFound();
    this.alipay.validateTrade(data, expectation(order));
    // Return success only after the current vendor state has been signed and verified.
    await this.apply(order, await this.alipay.query(expectation(order)));
  }
}
