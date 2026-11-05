import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import { configureHttp } from "../http";
import {
  ADMIN_TEST_PASSWORD,
  createAdminFixture,
} from "../testing/admin-fixture";
import { postgresIntegrationEnabled } from "../testing/postgres";
import { WebsitePublicationService } from "./website-publication.service";
import type {
  AdminPublicationDetailDto,
  CreatePublicationDto,
  OwnedPublicationDetailDto,
  PublicPublicationDto,
} from "./website-publication.dto";

type Reply = OwnedPublicationDetailDto &
  AdminPublicationDetailDto & {
    items: PublicPublicationDto[];
    total: number;
    message?: unknown;
  };

test(
  "PostgreSQL + HTTP: 官网发布、审核、权限、并发、撤回与公开隔离",
  { skip: !postgresIntegrationEnabled(), timeout: 120_000 },
  async (t) => {
    const { AppModule } = await import("../app.module");
    const app = await NestFactory.create(AppModule, {
      logger: false,
      abortOnError: false,
    });
    const prisma = new PrismaClient();
    const users = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    let admins: Awaited<ReturnType<typeof createAdminFixture>> | undefined;
    t.after(async () => {
      try {
        await app.close();
        await prisma.websitePublication.deleteMany({
          where: { authorId: { in: users } },
        });
        await admins?.cleanup();
        await prisma.user.deleteMany({ where: { id: { in: users } } });
      } finally {
        await prisma.$disconnect();
      }
    });
    admins = await createAdminFixture(prisma);
    await prisma.user.createMany({
      data: users.map((id, index) => ({
        id,
        nickname: `官网测试用户${index}`,
        phone: `139${String(Date.now() + index).slice(-8)}`,
      })),
    });
    configureHttp(app);
    await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    const jwt = app.get(JwtService);
    const bearer = (index = 0) => ({
      authorization: `Bearer ${jwt.sign({ sub: users[index], typ: "access" })}`,
    });
    const origin = "http://127.0.0.1:3002";
    const req = async (
      path: string,
      expected = 200,
      init: RequestInit = {},
    ) => {
      const response = await fetch(base + path, init);
      const body = (await response.json()) as Reply;
      assert.equal(
        response.status,
        expected,
        `${init.method ?? "GET"} ${path}: ${JSON.stringify(body)}`,
      );
      return { response, body };
    };
    const json = (
      data: object,
      headers: Record<string, string> = bearer(),
      method = "POST",
    ): RequestInit => ({
      method,
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(data),
    });
    const cookie = async (role: "owner" | "viewer") => {
      const { response } = await req(
        "/admin/auth/login",
        200,
        json(
          { username: admins![role].username, password: ADMIN_TEST_PASSWORD },
          { origin },
        ),
      );
      return response.headers.get("set-cookie")!.split(";")[0]!;
    };
    const ownerCookie = await cookie("owner");
    const viewerCookie = await cookie("viewer");
    const owner = { cookie: ownerCookie, origin };
    const viewer = { cookie: viewerCookie, origin };
    const service = app.get(WebsitePublicationService);
    const prefix = `官网-${randomUUID()}`;
    const input: CreatePublicationDto = {
      id: randomUUID(),
      kind: "artist",
      displayName: `${prefix}画师`,
      title: `${prefix}原创插画`,
      summary: "公开服务简介",
      body: "作品介绍\n<script>alert('literal text')</script>",
      city: "衡水",
      contactText: "公开工作邮箱：artist@example.test",
      publisherName: "测试发布人",
      publisherPhone: "010-55550001",
      coverStyle: "tide",
    };
    const id = input.id!;
    let current: OwnedPublicationDetailDto;

    await t.test("会话、角色、Origin 以及字段写入边界", async () => {
      await req("/website/me/publications", 401);
      await req("/website/me/publications", 401, json(input, {}));
      await req("/admin/website-publications", 401, { headers: bearer() });
      await req("/website/publications?status=draft", 400);
      await req("/website/publications?pageSize=51", 400);
      await req("/website/publications/not-uuid", 400);
      await req(
        "/website/me/publications",
        400,
        json({ ...input, status: "published" }),
      );
      await req(
        "/website/me/publications",
        400,
        json({ ...input, authorId: users[1] }),
      );
      await req(
        "/website/me/publications",
        400,
        json({ ...input, title: null }),
      );
      current = (await req("/website/me/publications", 201, json(input))).body;
      assert.equal(current.status, "draft");
      assert.equal(current.revision, 1);
      assert.equal(current.history.length, 1);
      assert.equal(current.contactConsentAt, null);
      await req(
        `/website/me/publications/${id}/submit`,
        400,
        json({ revision: 1 }),
      );
      await req(
        `/website/me/publications/${id}/submit`,
        400,
        json({ revision: 1, publicContactConsent: false }),
      );
      const retry = (await req("/website/me/publications", 201, json(input)))
        .body;
      assert.deepEqual(retry, current);
      assert.equal(
        await prisma.websitePublicationEvent.count({
          where: { publicationId: id },
        }),
        1,
      );
      await req("/website/me/publications", 409, json(input, bearer(1)));
      await req(`/website/me/publications/${id}`, 404, { headers: bearer(1) });
      await req(
        `/website/me/publications/${id}`,
        404,
        json({ revision: 1, title: "冒改" }, bearer(1), "PATCH"),
      );
      await req(
        `/website/me/publications/${id}/submit`,
        404,
        json({ publicContactConsent: true, revision: 1 }, bearer(1)),
      );
      await req(
        `/website/me/publications/${id}/withdraw`,
        404,
        json({ revision: 1 }, bearer(1)),
      );
      await req(`/website/publications/${id}`, 404);
      assert.equal(
        (await req(`/website/publications?q=${encodeURIComponent(prefix)}`))
          .body.total,
        0,
      );
      await req(
        `/admin/website-publications/${id}/review`,
        403,
        json({ revision: 1, decision: "approve" }, viewer),
      );
      await req(
        `/admin/website-publications/${id}/review`,
        403,
        json({ revision: 1, decision: "approve" }, { cookie: ownerCookie }),
      );
      await req(
        `/admin/website-publications/${id}/review`,
        403,
        json(
          { revision: 1, decision: "approve" },
          { ...owner, origin: "https://other.example" },
        ),
      );
      await req(
        `/admin/website-publications/${id}/review`,
        409,
        json({ revision: 1, decision: "approve" }, owner),
      );
    });

    await t.test(
      "重复提交只有一个获胜；审核后公开并严格过滤私密字段",
      async () => {
        const submissions = await Promise.all(
          [1, 2].map(() =>
            fetch(
              `${base}/website/me/publications/${id}/submit`,
              json({ publicContactConsent: true, revision: 1 }),
            ),
          ),
        );
        assert.deepEqual(submissions.map((r) => r.status).sort(), [200, 409]);
        current = (
          await req(`/website/me/publications/${id}`, 200, {
            headers: bearer(),
          })
        ).body;
        assert.equal(current.status, "pending");
        assert.equal(current.revision, 2);
        assert.equal(
          current.history.filter((event) => event.action === "submit").length,
          1,
        );
        await req(`/website/publications/${id}`, 404);
        const queue = (
          await req(
            `/admin/website-publications?status=pending&q=${encodeURIComponent(prefix)}`,
            200,
            { headers: { cookie: viewerCookie } },
          )
        ).body;
        assert.equal(queue.total, 1);
        const detail = (
          await req(`/admin/website-publications/${id}`, 200, {
            headers: owner,
          })
        ).body;
        assert.equal(detail.author.id, users[0]);
        assert.equal(detail.author.deleted, false);
        await req(
          `/admin/website-publications/${id}/review`,
          400,
          json({ revision: 2, decision: "reject", reason: "  " }, owner),
        );
        await prisma.websitePublication.update({
          where: { id },
          data: { feeWaiverReason: "隔离测试：平台内容费用豁免" },
        });
        const approved = (
          await req(
            `/admin/website-publications/${id}/review`,
            200,
            json({ revision: 2, decision: "approve" }, owner),
          )
        ).body;
        assert.equal(approved.status, "published");
        assert.equal(approved.revision, 3);
        const { body: publicItem, response } = await req(
          `/website/publications/${id}`,
        );
        assert.equal(response.headers.get("cache-control"), "no-store");
        for (const field of [
          "authorId",
          "author",
          "status",
          "revision",
          "reason",
          "reviewedBy",
          "reviewedAt",
          "history",
          "passwordHash",
          "phone",
        ])
          assert.equal(Object.hasOwn(publicItem, field), false, field);
        assert.equal(publicItem.body, input.body);
        assert.equal(publicItem.contactText, input.contactText);
        assert.equal(publicItem.publisherName, input.publisherName);
        assert.equal(publicItem.publisherPhone, input.publisherPhone);
        assert.notEqual(
          publicItem.publisherPhone,
          (await prisma.user.findUniqueOrThrow({ where: { id: users[0] } }))
            .phone,
        );
        assert.equal(Object.hasOwn(publicItem, "contactConsentAt"), false);
        assert.ok(current.contactConsentAt);
        const listed = (
          await req(
            `/website/publications?kind=artist&q=${encodeURIComponent(prefix)}&pageSize=1`,
          )
        ).body;
        assert.equal(listed.total, 1);
        assert.equal(listed.items[0]?.id, id);
        assert.equal(
          (
            await req(
              `/website/publications?kind=merchant&q=${encodeURIComponent(prefix)}`,
            )
          ).body.total,
          0,
        );
        current = approved;
      },
    );

    await t.test(
      "发布后编辑立即下架，旧审核不能覆盖新稿，驳回再提交与管理员下架",
      async () => {
        await req(
          `/website/me/publications/${id}`,
          400,
          json({ revision: 3 }, bearer(), "PATCH"),
        );
        current = (
          await req(
            `/website/me/publications/${id}`,
            200,
            json({ revision: 3, title: `${prefix}修订版` }, bearer(), "PATCH"),
          )
        ).body;
        assert.equal(current.status, "draft");
        assert.equal(current.publishedAt, null);
        assert.equal(current.reviewedAt, null);
        assert.equal(current.reason, "");
        await req(`/website/publications/${id}`, 404);
        await req(
          `/admin/website-publications/${id}/review`,
          409,
          json({ revision: 3, decision: "approve" }, owner),
        );
        current = (
          await req(
            `/website/me/publications/${id}/submit`,
            200,
            json({ publicContactConsent: true, revision: current.revision }),
          )
        ).body;
        const race = await Promise.all([
          fetch(
            `${base}/admin/website-publications/${id}/review`,
            json(
              {
                revision: current.revision,
                decision: "reject",
                reason: "请补充服务说明",
              },
              owner,
            ),
          ),
          fetch(
            `${base}/website/me/publications/${id}`,
            json(
              { revision: current.revision, summary: "补充后的服务说明" },
              bearer(),
              "PATCH",
            ),
          ),
        ]);
        assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
        current = (
          await req(`/website/me/publications/${id}`, 200, {
            headers: bearer(),
          })
        ).body;
        if (current.status === "draft") {
          current = (
            await req(
              `/website/me/publications/${id}/submit`,
              200,
              json({ publicContactConsent: true, revision: current.revision }),
            )
          ).body;
          current = (
            await req(
              `/admin/website-publications/${id}/review`,
              200,
              json(
                {
                  revision: current.revision,
                  decision: "reject",
                  reason: "请补充服务说明",
                },
                owner,
              ),
            )
          ).body;
        }
        assert.equal(current.status, "rejected");
        assert.equal(current.reason, "请补充服务说明");
        await req(`/website/publications/${id}`, 404);
        current = (
          await req(
            `/website/me/publications/${id}`,
            200,
            json(
              { revision: current.revision, body: "已补充服务范围及使用说明" },
              bearer(),
              "PATCH",
            ),
          )
        ).body;
        assert.equal(current.reason, "");
        current = (
          await req(
            `/website/me/publications/${id}/submit`,
            200,
            json({ publicContactConsent: true, revision: current.revision }),
          )
        ).body;
        current = (
          await req(
            `/admin/website-publications/${id}/review`,
            200,
            json({ revision: current.revision, decision: "approve" }, owner),
          )
        ).body;
        await req(
          `/admin/website-publications/${id}/review`,
          400,
          json({ revision: current.revision, decision: "unpublish" }, owner),
        );
        current = (
          await req(
            `/admin/website-publications/${id}/review`,
            200,
            json(
              {
                revision: current.revision,
                decision: "unpublish",
                reason: "平台复核期间暂停展示",
              },
              owner,
            ),
          )
        ).body;
        assert.equal(current.status, "withdrawn");
        assert.equal(current.publishedAt, null);
        assert.equal(current.reason, "平台复核期间暂停展示");
        await req(`/website/publications/${id}`, 404);
        assert.ok(
          current.history.some(
            (event) =>
              event.action === "unpublish" && event.actorType === "admin",
          ),
        );
        assert.ok(
          (await prisma.adminAuditLog.count({
            where: { targetId: id, action: "website-publication.approve" },
          })) >= 2,
        );
      },
    );

    await t.test(
      "商家分类、本人撤回、已注销作者隐藏和审核审计事务回滚",
      async () => {
        const merchant = (
          await req(
            "/website/me/publications",
            201,
            json({
              ...input,
              id: randomUUID(),
              kind: "merchant",
              title: `${prefix}商家`,
              coverStyle: "bloom",
            }),
          )
        ).body;
        await prisma.websitePublication.update({
          where: { id: merchant.id },
          data: { feeWaiverReason: "隔离测试：平台内容费用豁免" },
        });
        let item = await service.submit(
          users[0]!,
          merchant.id,
          merchant.revision,
          true,
        );
        await assert.rejects(
          service.review(randomUUID(), item.id, {
            revision: item.revision,
            decision: "approve",
          }),
        );
        assert.equal(
          (
            await prisma.websitePublication.findUniqueOrThrow({
              where: { id: item.id },
            })
          ).status,
          "pending",
        );
        assert.equal(
          await prisma.websitePublicationEvent.count({
            where: { publicationId: item.id, action: "approve" },
          }),
          0,
        );
        item = await service.review(admins!.owner.id, item.id, {
          revision: item.revision,
          decision: "approve",
        });
        assert.equal(
          (
            await req(
              `/website/publications?kind=merchant&q=${encodeURIComponent(prefix)}`,
            )
          ).body.total,
          1,
        );
        item = (
          await req(
            `/website/me/publications/${item.id}/withdraw`,
            200,
            json({ revision: item.revision }),
          )
        ).body;
        assert.equal(item.status, "withdrawn");
        await req(`/website/publications/${item.id}`, 404);
        item = await service.submit(users[0]!, item.id, item.revision, true);
        item = await service.review(admins!.owner.id, item.id, {
          revision: item.revision,
          decision: "approve",
        });
        await prisma.user.update({
          where: { id: users[0] },
          data: { deletedAt: new Date() },
        });
        await req(`/website/publications/${item.id}`, 404);
        assert.equal(
          (await req(`/website/publications?q=${encodeURIComponent(prefix)}`))
            .body.total,
          0,
        );
        await req("/website/me/publications", 401, { headers: bearer() });
        const other = await service.create(users[1]!, {
          ...input,
          id: randomUUID(),
        });
        const pending = await service.submit(
          users[1]!,
          other.id,
          other.revision,
          true,
        );
        await prisma.user.update({
          where: { id: users[1] },
          data: { deletedAt: new Date() },
        });
        await req(
          `/admin/website-publications/${other.id}/review`,
          409,
          json({ revision: pending.revision, decision: "approve" }, owner),
        );
        assert.equal(
          (
            await req(`/admin/website-publications/${other.id}`, 200, {
              headers: owner,
            })
          ).body.author.deleted,
          true,
        );
      },
    );

    await t.test(
      "公开联系人只能来自发布资料；未同意或联系缺失不得提交/批准，修改后须重新确认",
      async () => {
        const {
          publisherName: _name,
          publisherPhone: _phone,
          ...legacy
        } = input;
        let draft = await service.create(users[2]!, {
          ...legacy,
          id: randomUUID(),
        });
        assert.equal(draft.publisherName, "");
        assert.equal(draft.publisherPhone, "");
        await req(
          `/website/me/publications/${draft.id}/submit`,
          400,
          json(
            { revision: draft.revision, publicContactConsent: true },
            bearer(2),
          ),
        );
        draft = await service.update(users[2]!, draft.id, {
          revision: draft.revision,
          publisherName: "测试联系人",
          publisherPhone: "0318-5555001",
        });
        draft = await service.submit(users[2]!, draft.id, draft.revision, true);
        assert.ok(draft.contactConsentAt);
        await prisma.websitePublication.update({
          where: { id: draft.id },
          data: { contactConsentAt: null },
        });
        await req(
          `/admin/website-publications/${draft.id}/review`,
          400,
          json({ revision: draft.revision, decision: "approve" }, owner),
        );
        draft = await service.update(users[2]!, draft.id, {
          revision: draft.revision,
          publisherPhone: "0318-5555002",
        });
        assert.equal(draft.contactConsentAt, null);
        draft = await service.submit(users[2]!, draft.id, draft.revision, true);
        await prisma.websitePublication.update({
          where: { id: draft.id },
          data: { feeWaiverReason: "隔离测试：联系信息费用豁免" },
        });
        draft = await service.review(admins!.owner.id, draft.id, {
          revision: draft.revision,
          decision: "approve",
        });
        const publicContact = (await req(`/website/publications/${draft.id}`))
          .body;
        assert.equal(publicContact.publisherName, "测试联系人");
        assert.equal(publicContact.publisherPhone, "0318-5555002");
        assert.equal(Object.hasOwn(publicContact, "phone"), false);
        assert.equal(Object.hasOwn(publicContact, "contactConsentAt"), false);
        draft = await service.update(users[2]!, draft.id, {
          revision: draft.revision,
          publisherName: "新测试联系人",
        });
        assert.equal(draft.contactConsentAt, null);
        await req(`/website/publications/${draft.id}`, 404);
        await prisma.websitePublication.delete({ where: { id: draft.id } });
      },
    );

    await t.test(
      "账户级数量限额在并发创建时有效，撤回释放草稿额度且总数受限",
      async () => {
        const { id: _id, ...fields } = input;
        const collidingId = randomUUID();
        const collision = await Promise.allSettled(
          [users[2]!, users[3]!].map((userId) =>
            service.create(userId, { ...fields, id: collidingId }),
          ),
        );
        assert.equal(
          collision.filter((result) => result.status === "fulfilled").length,
          1,
        );
        const duplicate = collision.find(
          (result) => result.status === "rejected",
        );
        assert.ok(duplicate?.status === "rejected");
        assert.equal(duplicate.reason.getStatus(), 409);
        await prisma.websitePublication.delete({ where: { id: collidingId } });
        await prisma.websitePublication.createMany({
          data: Array.from({ length: 49 }, () => ({
            ...fields,
            id: randomUUID(),
            authorId: users[2]!,
          })),
        });
        const created = await Promise.allSettled(
          [1, 2].map(() =>
            service.create(users[2]!, { ...fields, id: randomUUID() }),
          ),
        );
        assert.equal(
          created.filter((result) => result.status === "fulfilled").length,
          1,
        );
        assert.equal(
          created.filter((result) => result.status === "rejected").length,
          1,
        );
        assert.equal(
          await prisma.websitePublication.count({
            where: { authorId: users[2], status: "draft" },
          }),
          50,
        );
        const selected = await prisma.websitePublication.findFirstOrThrow({
          where: { authorId: users[2] },
        });
        await service.withdraw(users[2]!, selected.id, selected.revision);
        await service.create(users[2]!, { ...fields, id: randomUUID() });
        await prisma.websitePublication.createMany({
          data: Array.from({ length: 200 }, () => ({
            ...fields,
            id: randomUUID(),
            authorId: users[3]!,
            status: "withdrawn",
          })),
        });
        await assert.rejects(
          service.create(users[3]!, { ...fields, id: randomUUID() }),
          /200 条/,
        );
      },
    );
  },
);
