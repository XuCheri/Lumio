import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { Controller, Get, Module, Query } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiOkResponse, DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import {
  CreatePublicationDto,
  OwnedPublicationPageDto,
  PrivatePublicationQueryDto,
  PublicPublicationPageDto,
  PublicationRevisionDto,
  PublicPublicationQueryDto,
  ReviewPublicationDto,
  SubmitPublicationDto,
  UpdatePublicationDto,
} from "./website-publication.dto";

const valid = {
  kind: "artist",
  displayName: "画师",
  title: "原创插画信息",
  summary: "作品与服务介绍",
  body: "第一行\n第二行",
  city: "",
  contactText: "",
  publisherName: "测试发布人",
  publisherPhone: "010-55550001",
  coverStyle: "tide",
};
const errors = <T extends object>(type: new () => T, value: object) =>
  validateSync(plainToInstance(type, value), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

test("官网发布 DTO：修剪文本、保留换行，拒绝越界、控制字节和伪造审核字段", () => {
  assert.equal(errors(CreatePublicationDto, valid).length, 0);
  assert.equal(
    plainToInstance(CreatePublicationDto, { ...valid, title: "  内容  " })
      .title,
    "内容",
  );
  for (const invalid of [
    { title: "   " },
    { displayName: "a".repeat(81) },
    { title: "a".repeat(121) },
    { summary: "a".repeat(241) },
    { body: "a".repeat(12001) },
    { body: "bad\u0000value" },
    { body: "bad\u0001value" },
    { kind: "admin" },
    { coverStyle: "https://external.example/image.png" },
    { city: null },
    { contactText: { value: "private" } },
    { publisherName: null },
    { publisherName: "a".repeat(81) },
    { publisherPhone: "javascript:alert(1)" },
    { publisherPhone: "123" },
    { publisherPhone: "+123456789012345678901" },
    { contactConsentAt: "2026-11-05T00:00:00.000Z" },
    { status: "published" },
    { authorId: "other-user" },
    { reviewedBy: "owner" },
  ])
    assert.ok(
      errors(CreatePublicationDto, { ...valid, ...invalid }).length > 0,
      JSON.stringify(invalid),
    );
  assert.equal(
    errors(CreatePublicationDto, {
      ...valid,
      body: "<script>not HTML</script>",
    }).length,
    0,
  );
});

test("官网公开联系人：草稿兼容留空，提交要求明确同意，姓名和电话不可伪造为账号字段", () => {
  const {
    publisherName: _name,
    publisherPhone: _phone,
    ...legacyDraft
  } = valid;
  assert.equal(errors(CreatePublicationDto, legacyDraft).length, 0);
  assert.equal(
    errors(CreatePublicationDto, {
      ...valid,
      publisherName: "",
      publisherPhone: "",
    }).length,
    0,
  );
  assert.equal(
    errors(SubmitPublicationDto, { revision: 1, publicContactConsent: true })
      .length,
    0,
  );
  for (const consent of [undefined, false, null, "true", 1])
    assert.ok(
      errors(SubmitPublicationDto, {
        revision: 1,
        publicContactConsent: consent,
      }).length > 0,
    );
  assert.ok(
    errors(UpdatePublicationDto, { revision: 1, publisherPhone: null }).length >
      0,
  );
  assert.equal(
    errors(UpdatePublicationDto, {
      revision: 1,
      publisherPhone: "+86 138 0000 0001",
    }).length,
    0,
  );
});

test("官网发布 DTO：PATCH 拒绝 null 和非法版本，分页限制与公开筛选隔离", () => {
  assert.equal(
    errors(UpdatePublicationDto, { revision: 1, title: "更新" }).length,
    0,
  );
  for (const invalid of [
    { revision: 0, title: "更新" },
    { revision: "1", title: "更新" },
    { revision: 1.1, title: "更新" },
    { revision: 1, title: null },
    { revision: 1, body: "" },
    { revision: 1, reason: "伪造" },
  ])
    assert.ok(errors(UpdatePublicationDto, invalid).length > 0);
  assert.equal(
    errors(PublicPublicationQueryDto, { page: "2", pageSize: "20" }).length,
    0,
  );
  for (const invalid of [
    { page: 0 },
    { pageSize: 51 },
    { pageSize: "1e9" },
    { status: "draft" },
    { q: "x".repeat(81) },
  ])
    assert.ok(errors(PublicPublicationQueryDto, invalid).length > 0);
  assert.equal(
    errors(ReviewPublicationDto, {
      revision: 1,
      decision: "reject",
      reason: "请完善信息",
    }).length,
    0,
  );
  assert.ok(
    errors(ReviewPublicationDto, { revision: 1, decision: "publish" }).length >
      0,
  );
  assert.ok(
    errors(ReviewPublicationDto, {
      revision: 1,
      decision: "approve",
      reason: null,
    }).length > 0,
  );
});

@Controller("website-schema-check")
class WebsiteSchemaCheckController {
  @Get("public")
  @ApiOkResponse({ type: PublicPublicationPageDto })
  publicList(@Query() _query: PublicPublicationQueryDto) {}

  @Get("owned")
  @ApiOkResponse({ type: OwnedPublicationPageDto })
  ownedList(@Query() _query: PrivatePublicationQueryDto) {}
}

@Module({ controllers: [WebsiteSchemaCheckController] })
class WebsiteSchemaCheckModule {}

test("官网发布 OpenAPI：分页和版本为整数，nullable 时间为字符串，枚举保留", async () => {
  const app = await NestFactory.create(WebsiteSchemaCheckModule, {
    logger: false,
  });
  try {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle("website-schema-test")
        .setVersion("1")
        .build(),
      { extraModels: [PublicationRevisionDto] },
    );
    for (const route of ["public", "owned"]) {
      const operation = document.paths["/website-schema-check/" + route]?.get;
      assert.ok(operation?.parameters);
      const parameters = operation.parameters;
      for (const [name, maximum, initial] of [
        ["page", 10000, 1],
        ["pageSize", 50, 12],
      ] as const) {
        const parameter = parameters.find(
          (value) => "name" in value && value.name === name,
        );
        assert.ok(
          parameter &&
            "schema" in parameter &&
            parameter.schema &&
            !("$ref" in parameter.schema),
        );
        assert.equal(parameter.schema.type, "integer");
        assert.equal(parameter.schema.minimum, 1);
        assert.equal(parameter.schema.maximum, maximum);
        assert.equal(parameter.schema.default, initial);
      }
    }
    const schemas = document.components!.schemas!;
    const properties = (name: string) =>
      (schemas[name] as SchemaObject).properties!;
    for (const name of ["PublicPublicationPageDto", "OwnedPublicationPageDto"])
      for (const field of ["total", "page", "pageSize"])
        assert.equal((properties(name)[field] as SchemaObject).type, "integer");
    for (const [name, fields] of [
      ["PublicPublicationDto", ["publishedAt"]],
      ["OwnedPublicationDto", ["publishedAt", "submittedAt", "reviewedAt"]],
    ] as const)
      for (const field of fields) {
        const schema = properties(name)[field] as SchemaObject;
        assert.equal(schema.type, "string");
        assert.equal(schema.format, "date-time");
        assert.equal(schema.nullable, true);
      }
    for (const name of ["PublicationRevisionDto", "OwnedPublicationDto"])
      assert.equal((properties(name).revision as SchemaObject).type, "integer");
    assert.deepEqual(
      (properties("PublicPublicationDto").kind as SchemaObject).enum,
      ["artist", "merchant"],
    );
    assert.equal(
      (properties("OwnedPublicationDto").status as SchemaObject).type,
      "string",
    );
  } finally {
    await app.close();
  }
});
