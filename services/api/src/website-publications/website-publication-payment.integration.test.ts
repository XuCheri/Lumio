import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { NestFactory } from "@nestjs/core";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { WebsitePublicationPaymentService } from "./website-publication-payment.service";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import { configureHttp } from "../http";
import { createAdminFixture } from "../testing/admin-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";
import { websiteAlipayFixture } from "../testing/website-alipay-fixture";
import type {
  PreparedWebsitePaymentDto,
  WebsitePaymentResultDto,
} from "./website-publication-payment.controller";
import { WebsitePublicationService } from "./website-publication.service";

test(
  "PostgreSQL + real RSA2 HTTP: paid website publication, idempotency and edit/payment races",
  { skip: !postgresIntegrationEnabled(), timeout: 120000 },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const users = [randomUUID(), randomUUID()];
    const fixture = websiteAlipayFixture();
    const config = app.get(ConfigService);
    for (const [k, v] of Object.entries(fixture.configuration))
      config.set(k, v);
    const admins = await createAdminFixture(prisma);
    const originalFetch = globalThis.fetch;
    const trades = new Map<string, Record<string, unknown>>();
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      if (!url.startsWith("https://openapi-sandbox.dl.alipaydev.com/"))
        return originalFetch(input, init);
      assert.equal(url, "https://openapi-sandbox.dl.alipaydev.com/gateway.do");
      const { fields, biz } = fixture.request(String(init?.body));
      const id = String(biz.out_trade_no);
      const trade = trades.get(id);
      if (fields.method === "alipay.trade.close") {
        if (trade && trade.trade_status === "WAIT_BUYER_PAY")
          trade.trade_status = "TRADE_CLOSED";
        const data =
          trade && trade.trade_status === "TRADE_CLOSED"
            ? { code: "10000", out_trade_no: id }
            : {
                code: "40004",
                sub_code: trade
                  ? "ACQ.TRADE_HAS_SUCCESS"
                  : "ACQ.TRADE_NOT_EXIST",
              };
        return new Response(
          fixture.response(
            data,
            JSON.stringify(data),
            "alipay_trade_close_response",
          ),
        );
      }
      assert.equal(fields.method, "alipay.trade.query");
      const data = trade
        ? { code: "10000", ...trade }
        : { code: "40004", sub_code: "ACQ.TRADE_NOT_EXIST" };
      return new Response(fixture.response(data));
    }) as typeof fetch;
    t.after(async () => {
      globalThis.fetch = originalFetch;
      await app.close();
      await prisma.websitePublicationPaymentOrder.deleteMany({
        where: { authorId: { in: users } },
      });
      await prisma.websitePublication.deleteMany({
        where: { authorId: { in: users } },
      });
      await admins.cleanup();
      await prisma.user.deleteMany({ where: { id: { in: users } } });
      await prisma.$disconnect();
    });
    await prisma.user.createMany({
      data: users.map((id, i) => ({
        id,
        nickname: `付费信息测试${i}`,
        phone: `137${String(Date.now() + i).slice(-8)}`,
      })),
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const jwt = app.get(JwtService);
    const service = app.get(WebsitePublicationService);
    const bearer = (i = 0) => ({
      authorization: `Bearer ${jwt.sign({ sub: users[i], typ: "access" })}`,
    });
    const req = async (path: string, status = 200, data?: object, who = 0) => {
      const r = await originalFetch(
        base + path,
        data
          ? {
              method: "POST",
              headers: { ...bearer(who), "content-type": "application/json" },
              body: JSON.stringify(data),
            }
          : { headers: bearer(who) },
      );
      const body = (await r.json()) as PreparedWebsitePaymentDto &
        WebsitePaymentResultDto;
      assert.equal(r.status, status, JSON.stringify(body));
      return body;
    };
    const publication = async () => {
      const p = await service.create(users[0]!, {
        kind: "merchant",
        displayName: "本地测试公司",
        title: "信息发布收费测试",
        summary: "隔离数据库真实测试",
        body: "仅在专用测试库验证付款状态，不是公开商户。",
        city: "测试",
        contactText: "测试合作方向",
        publisherName: "测试联系人",
        publisherPhone: "13800000000",
        coverStyle: "tide",
      });
      const pending = await service.submit(users[0]!, p.id, p.revision, true);
      return service.review(admins.owner.id, p.id, {
        revision: pending.revision,
        decision: "approve",
      });
    };
    const prepare = async (
      p: { id: string; revision: number },
      requestId = randomUUID(),
      status = 201,
    ) =>
      req(`/website/me/publications/${p.id}/payment`, status, {
        requestId,
        revision: p.revision,
        terminal: "pc",
      });
    const setPaid = (
      id: string,
      tradeNo = `20261105${String(Date.now()).slice(-10)}${Math.floor(Math.random() * 1000)}`,
    ) => {
      const data = {
        out_trade_no: `wp_${id}`,
        total_amount: "20.00",
        trade_status: "TRADE_SUCCESS",
        trade_no: tradeNo,
        app_id: fixture.configuration.WEBSITE_ALIPAY_APP_ID,
        seller_id: fixture.configuration.WEBSITE_ALIPAY_SELLER_ID,
      };
      trades.set(`wp_${id}`, data);
      return fixture.signNotify(data);
    };
    const notify = async (data: Record<string, string>, expected = 200) => {
      const r = await originalFetch(base + "/website/payments/alipay/notify", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(data),
      });
      const body = await r.text();
      assert.equal(r.status, expected, body);
      return body;
    };
    await t.test(
      "unpaid approval is private; unavailable config creates no order; identity and revision are enforced",
      async () => {
        const p = await publication();
        assert.equal(p.status, "approved");
        const anon = await originalFetch(
          base + `/website/publications/${p.id}`,
        );
        assert.equal(anon.status, 404);
        config.set("WEBSITE_ALIPAY_ENABLED", "false");
        await prepare(p, randomUUID(), 503);
        assert.equal(
          await prisma.websitePublicationPaymentOrder.count({
            where: { publicationId: p.id },
          }),
          0,
        );
        config.set("WEBSITE_ALIPAY_ENABLED", "true");
        await req(
          `/website/me/publications/${p.id}/payment`,
          404,
          undefined,
          1,
        );
        await prepare({ ...p, revision: p.revision - 1 }, randomUUID(), 409);
        const requestId = randomUUID();
        const first = await prepare(p, requestId);
        const again = await prepare(p, requestId);
        assert.equal(first.order.id, again.order.id);
        assert.equal(first.order.amountFen, 2000);
        assert.equal(first.order.expiresAt, again.order.expiresAt);
        await prepare(p, randomUUID(), 409);
        assert.equal(
          await prisma.websitePublicationPaymentOrder.count({
            where: { publicationId: p.id },
          }),
          1,
        );
        await req(
          `/website/me/publication-payments/${first.order.id}/reconcile`,
          404,
          {},
          1,
        );
      },
    );
    await t.test(
      "real signed notification + concurrent queries fulfill and publish exactly once",
      async () => {
        const p = await publication();
        const { order } = await prepare(p);
        const signed = setPaid(order.id, "20261105000000000001");
        await notify({ ...signed, total_amount: "0.01" }, 400);
        config.set("WEBSITE_ALIPAY_ENABLED", "false");
        await Promise.all([
          notify(signed),
          req(
            `/website/me/publication-payments/${order.id}/reconcile`,
            200,
            {},
          ),
          notify(signed),
        ]);
        config.set("WEBSITE_ALIPAY_ENABLED", "true");
        const paid = await prisma.websitePublication.findUniqueOrThrow({
          where: { id: p.id },
        });
        assert.equal(paid.status, "published");
        assert.ok(paid.publicationFeePaidAt);
        assert.equal(paid.revision, p.revision + 1);
        assert.equal(
          await prisma.websitePublicationEvent.count({
            where: { publicationId: p.id, action: "payment-publish" },
          }),
          1,
        );
        const visible = await originalFetch(
          base + `/website/publications/${p.id}`,
        );
        assert.equal(visible.status, 200);
        assert.equal(
          ((await visible.json()) as Record<string, unknown>).publisherPhone,
          "13800000000",
        );
        const draft = await service.update(users[0]!, p.id, {
          revision: paid.revision,
          title: "已付费后修改",
        });
        const pending = await service.submit(
          users[0]!,
          p.id,
          draft.revision,
          true,
        );
        const reviewed = await service.review(admins.owner.id, p.id, {
          revision: pending.revision,
          decision: "approve",
        });
        assert.equal(reviewed.status, "published");
        assert.equal(
          await prisma.websitePublicationPaymentOrder.count({
            where: { publicationId: p.id },
          }),
          1,
        );
      },
    );
    await t.test(
      "edit/withdraw before payment confirmation retain the received fee without publishing stale text",
      async () => {
        for (const action of ["edit", "withdraw", "reviewed-edit"]) {
          const p = await publication();
          const { order } = await prepare(p);
          const changed =
            action !== "withdraw"
              ? await service.update(users[0]!, p.id, {
                  revision: p.revision,
                  title: "回调前修改新内容",
                })
              : await service.withdraw(users[0]!, p.id, p.revision);
          if (action === "reviewed-edit") {
            const submitted = await service.submit(
              users[0]!,
              p.id,
              changed.revision,
              true,
            );
            await service.review(admins.owner.id, p.id, {
              revision: submitted.revision,
              decision: "approve",
            });
          }
          const signed = setPaid(order.id);
          await notify(signed);
          const after = await prisma.websitePublication.findUniqueOrThrow({
            where: { id: p.id },
          });
          assert.equal(
            after.status,
            action === "reviewed-edit" ? "draft" : changed.status,
          );
          assert.ok(after.publicationFeePaidAt);
          assert.equal(
            (
              await prisma.websitePublicationPaymentOrder.findUniqueOrThrow({
                where: { id: order.id },
              })
            ).status,
            "paid_review_required",
          );
          const pending = await service.submit(
            users[0]!,
            p.id,
            after.revision,
            true,
          );
          const approved = await service.review(admins.owner.id, p.id, {
            revision: pending.revision,
            decision: "approve",
          });
          assert.equal(approved.status, "published");
          assert.equal(
            (
              await prisma.websitePublicationPaymentOrder.findUniqueOrThrow({
                where: { id: order.id },
              })
            ).status,
            "paid",
          );
        }
      },
    );
    await t.test(
      "an unused valid signed URL is not falsely cancelled; confirmed vendor close permits a new order",
      async () => {
        const p = await publication();
        const { order } = await prepare(p);
        const waiting = await req(
          `/website/me/publication-payments/${order.id}/cancel`,
          200,
          {},
        );
        assert.equal(waiting.order.status, "pending");
        trades.set(`wp_${order.id}`, {
          out_trade_no: `wp_${order.id}`,
          total_amount: "20.00",
          trade_status: "WAIT_BUYER_PAY",
        });
        const closed = await req(
          `/website/me/publication-payments/${order.id}/cancel`,
          200,
          {},
        );
        assert.equal(closed.order.status, "closed");
        const next = await app
          .get(WebsitePublicationPaymentService)
          .prepare(users[0]!, p.id, {
            requestId: randomUUID(),
            revision: p.revision,
            terminal: "pc",
          });
        assert.notEqual(next.order.id, order.id);
      },
    );
    await t.test(
      "trusted fee waivers do not create fake paid orders; demo information cannot collect payment",
      async () => {
        const p = await publication();
        await prisma.websitePublication.update({
          where: { id: p.id },
          data: { feeWaiverReason: "隔离测试平台自有内容", status: "pending" },
        });
        const waived = await service.review(admins.owner.id, p.id, {
          revision: p.revision,
          decision: "approve",
        });
        assert.equal(waived.status, "published");
        assert.equal(waived.publicationFeePaidAt, null);
        await assert.rejects(
          app
            .get(WebsitePublicationPaymentService)
            .prepare(users[0]!, waived.id, {
              requestId: randomUUID(),
              revision: waived.revision,
              terminal: "pc",
            }),
          ConflictException,
        );
        const demo = await publication();
        await prisma.websitePublication.update({
          where: { id: demo.id },
          data: { isDemo: true },
        });
        await assert.rejects(
          app
            .get(WebsitePublicationPaymentService)
            .prepare(users[0]!, demo.id, {
              requestId: randomUUID(),
              revision: demo.revision,
              terminal: "pc",
            }),
          BadRequestException,
        );
        assert.equal(
          await prisma.websitePublicationPaymentOrder.count({
            where: { publicationId: { in: [p.id, demo.id] } },
          }),
          0,
        );
      },
    );
  },
);
