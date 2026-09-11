import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import {
  commerceSkus,
  diamondsForPack,
  findCommerceSku,
  type CommerceSku,
  type CommerceStatus,
  type OrderView,
  type PaymentChannel,
} from "@lumio/shared";

import {
  CREDENTIAL_GROUPS,
  credentialMessage,
  missingKeys,
  type CredentialGroup,
} from "../config/credentials";
import { MembershipService } from "../membership/membership.service";
import { PrismaService } from "../prisma/prisma.service";
import { WalletService } from "../wallet/wallet.service";
import { AppleIapService } from "./apple-iap.service";

const CHANNEL_GROUPS: Record<PaymentChannel, CredentialGroup> = {
  apple_iap: CREDENTIAL_GROUPS.apple_iap,
  wechat_pay: CREDENTIAL_GROUPS.wechat_pay,
  alipay: CREDENTIAL_GROUPS.alipay,
};

type OrderRow = {
  id: string;
  userId: string;
  kind: string;
  skuId: string;
  amountCny: number;
  status: string;
  createdAt: Date;
  payment: {
    channel: string;
    externalId: string | null;
    appAccountToken: string | null;
  } | null;
};

@Injectable()
export class CommerceService {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WalletService) private readonly wallet: WalletService,
    @Inject(MembershipService) private readonly membership: MembershipService,
    @Inject(AppleIapService) private readonly apple: AppleIapService,
  ) {}

  catalog(): CommerceSku[] {
    return commerceSkus;
  }

  status(): CommerceStatus {
    const env = this.env();
    const groupStatus = (group: CredentialGroup) => ({
      ready: missingKeys(env, group).length === 0,
      missing: missingKeys(env, group),
    });
    return {
      channels: (["apple_iap", "wechat_pay", "alipay"] as const).map(
        (channel) => ({
          channel,
          ...(channel === "apple_iap"
            ? this.apple.status()
            : groupStatus(CHANNEL_GROUPS[channel])),
        }),
      ),
      storage: groupStatus(CREDENTIAL_GROUPS.storage),
      sms: groupStatus(CREDENTIAL_GROUPS.sms),
      oauth: {
        apple: groupStatus(CREDENTIAL_GROUPS.apple_signin),
        wechat: groupStatus(CREDENTIAL_GROUPS.wechat_oauth),
        qq: groupStatus(CREDENTIAL_GROUPS.qq_oauth),
      },
      devGrant: this.config.get<string>("NODE_ENV") !== "production",
    };
  }

  async createOrder(
    userId: string,
    skuId: string,
    channel: PaymentChannel,
  ): Promise<OrderView> {
    await this.requireUser(userId);
    const sku = findCommerceSku(skuId);
    if (!sku) {
      throw new BadRequestException("商品不存在");
    }
    this.requireChannel(channel);
    const created = await this.prisma.order.create({
      data: {
        userId,
        kind: sku.kind,
        skuId: sku.skuId,
        amountCny: sku.amountCny,
        status: "pending",
        payment: {
          create: {
            channel,
            appAccountToken: channel === "apple_iap" ? randomUUID() : null,
          },
        },
      },
      include: { payment: true },
    });
    return this.toView(created, sku);
  }

  /** StoreKit can redeliver an unfinished purchase after local app data is lost. */
  async recoverApple(
    userId: string,
    appAccountToken: string,
    transactionId: string,
  ): Promise<OrderView> {
    const order = await this.prisma.order.findFirst({
      where: {
        userId,
        payment: { is: { channel: "apple_iap", appAccountToken } },
      },
      select: { id: true },
    });
    if (!order) throw new NotFoundException("当前账号没有对应的购买订单");
    return this.confirmApple(userId, order.id, transactionId);
  }

  async confirmApple(
    userId: string,
    orderId: string,
    transactionId: string,
  ): Promise<OrderView> {
    this.requireChannel("apple_iap");
    const order = await this.loadOrder(userId, orderId);
    if (order.payment?.channel !== "apple_iap") {
      throw new BadRequestException("订单支付渠道不一致");
    }
    const sku = findCommerceSku(order.skuId);
    if (!sku) throw new BadRequestException("商品不存在");
    if (!order.payment.appAccountToken)
      throw new ConflictException(
        "旧订单缺少 Apple 购买绑定，请重新创建订单；已付款请联系客服核对",
      );
    const verified = await this.apple.verify({
      transactionId,
      productId: sku.appleProductId,
      appAccountToken: order.payment.appAccountToken,
      createdAt: order.createdAt,
      kind: order.kind,
    });
    return this.fulfill(
      order,
      transactionId,
      {
        source: "apple_iap",
        transactionId: verified.transactionId,
        originalTransactionId: verified.originalTransactionId ?? null,
        productId: verified.productId,
        bundleId: verified.bundleId,
        environment: verified.environment,
        appAccountToken: verified.appAccountToken,
        purchaseDate: verified.purchaseDate,
        signedDate: verified.signedDate,
        quantity: verified.quantity,
        type: verified.type,
      },
      new Date(verified.purchaseDate!),
    );
  }

  async fulfill(
    order: OrderRow,
    externalId: string,
    raw: unknown,
    paymentOccurredAt?: Date,
  ): Promise<OrderView> {
    if (!externalId.trim() || externalId.length > 128) {
      throw new BadRequestException("支付交易号无效");
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        // 锁后重读，不能相信校验票据前拿到的订单状态或商品信息。
        await tx.$queryRaw(
          Prisma.sql`SELECT "id" FROM "Order" WHERE "id" = ${order.id} AND "userId" = ${order.userId} FOR UPDATE`,
        );
        const current = await tx.order.findFirst({
          where: { id: order.id, userId: order.userId },
          include: { payment: true },
        });
        if (!current) throw new NotFoundException("订单不存在");
        if (
          current.skuId !== order.skuId ||
          current.kind !== order.kind ||
          current.amountCny !== order.amountCny
        ) {
          throw new ConflictException("订单信息已变更，请重新校验支付");
        }
        const sku = findCommerceSku(current.skuId);
        if (!sku) throw new BadRequestException("商品不存在");
        if (
          !current.payment ||
          current.payment.channel !== order.payment?.channel ||
          current.payment.appAccountToken !== order.payment?.appAccountToken
        ) {
          throw new ConflictException("订单支付渠道不一致");
        }
        if (
          current.payment.externalId &&
          current.payment.externalId !== externalId
        ) {
          throw new ConflictException("订单已绑定其他支付交易");
        }
        if (current.status === "fulfilled") {
          if (current.payment.externalId !== externalId) {
            throw new ConflictException("已完成订单缺少匹配的支付交易");
          }
          return this.toView(current, sku);
        }
        if (current.status !== "pending" && current.status !== "paid") {
          throw new ConflictException("当前订单状态不可履约");
        }
        if (current.kind !== sku.kind || current.amountCny !== sku.amountCny) {
          throw new ConflictException("订单商品或金额已变更，无法自动履约");
        }
        const user = await tx.user.findUnique({
          where: { id: current.userId },
        });
        if (!user || user.deletedAt) {
          throw new UnauthorizedException("用户不存在或已注销");
        }
        // 渠道交易唯一约束跨订单、跨用户生效，与权益发放一起提交或回滚。
        await tx.payment.update({
          where: { orderId: current.id },
          data: { externalId, raw: raw as Prisma.InputJsonValue },
        });
        await this.wallet.lockForUpdate(tx, current.userId);
        if (sku.kind === "topup") {
          await this.wallet.creditDiamonds(
            current.userId,
            diamondsForPack(sku),
            `充值 ¥${sku.amountCny}`,
            "order",
            current.id,
            tx,
          );
        } else {
          await this.membership.activatePaid(
            current.userId,
            sku.tier,
            sku.durationDays,
            tx,
          );
          if (sku.bonusDiamonds > 0) {
            await this.wallet.creditDiamonds(
              current.userId,
              sku.bonusDiamonds,
              `${sku.label}开通赠钻`,
              "order_bonus",
              `${current.id}:bonus`,
              tx,
            );
          }
        }
        const fulfilled = await tx.order.update({
          where: { id: current.id },
          data: {
            status: "fulfilled",
            paidAt: current.paidAt ?? paymentOccurredAt ?? new Date(),
          },
          include: { payment: true },
        });
        return this.toView(fulfilled, sku);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002" &&
        error.meta?.modelName === "Payment"
      ) {
        throw new ConflictException("该支付交易已用于其他订单");
      }
      throw error;
    }
  }

  private requireChannel(channel: PaymentChannel): void {
    if (channel === "apple_iap") {
      this.apple.configuration();
      return;
    }
    const group = CHANNEL_GROUPS[channel];
    const missing = missingKeys(this.env(), group);
    if (missing.length > 0) {
      throw new ServiceUnavailableException(
        credentialMessage(group.label, missing),
      );
    }
  }

  private async requireUser(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { deletedAt: true },
    });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException("用户不存在或已注销");
    }
  }

  private async loadOrder(userId: string, orderId: string): Promise<OrderRow> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { payment: true },
    });
    if (!order) throw new NotFoundException("订单不存在");
    return order;
  }

  private toView(order: OrderRow, sku: CommerceSku): OrderView {
    return {
      orderId: order.id,
      skuId: order.skuId,
      amountCny: order.amountCny,
      channel: (order.payment?.channel ?? "apple_iap") as PaymentChannel,
      status: order.status as OrderView["status"],
      appleProductId: sku.appleProductId,
      appAccountToken: order.payment?.appAccountToken ?? null,
    };
  }

  private env(): Record<string, unknown> {
    const snapshot: Record<string, unknown> = {};
    for (const group of Object.values(CREDENTIAL_GROUPS)) {
      for (const key of group.keys) {
        snapshot[key] = this.config.get<string>(key);
      }
    }
    return snapshot;
  }
}
