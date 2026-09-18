import "reflect-metadata";

import assert from "node:assert/strict";
import test from "node:test";

import { NestFactory } from "@nestjs/core";
import {
  CODE_RE,
  OTP_CODE_MAX_LENGTH,
  OTP_CODE_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RE,
  PHONE_LENGTH,
  PHONE_RE,
  OwnOrderStatus,
} from "@lumio/shared";

import { AppModule } from "../app.module";
import { createOpenApiDocument } from "../openapi";

test("OpenAPI account collections use private identity, explicit desired state and bounded pagination", async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    app.setGlobalPrefix("api");
    const document = createOpenApiDocument(app);
    const prefix = "/api/me/collections";
    for (const [path, method] of [
      [prefix, "get"],
      [prefix + "/{poolId}", "get"],
      [prefix + "/{poolId}/favorite", "put"],
      [prefix + "/{poolId}/view", "post"],
    ] as const) {
      const operation = document.paths[path]?.[method];
      assert.ok(operation, `${method} ${path} must be published`);
      assert.deepEqual(operation.security, [{ bearer: [] }]);
      assert.ok(operation.responses["200"]);
      assert.ok(operation.responses["401"]);
      assert.ok(operation.responses["400"]);
      assert.equal(
        operation.parameters?.some((p) => "name" in p && p.name === "userId"),
        false,
      );
    }
    for (const name of ["page", "pageSize"]) {
      const parameter = document.paths[prefix]?.get?.parameters?.find(
        (p) => "name" in p && p.name === name,
      );
      assert.ok(
        parameter &&
          "schema" in parameter &&
          parameter.schema &&
          "type" in parameter.schema,
      );
      assert.equal(parameter.schema.type, "number");
    }
    const favorite =
      document.paths[prefix + "/{poolId}/favorite"]!.put!.requestBody!;
    assert.ok(!("$ref" in favorite));
    const schema = favorite.content["application/json"]!.schema!;
    assert.ok(!("$ref" in schema));
    assert.deepEqual(schema.required, ["favorite"]);
    assert.equal(schema.additionalProperties, false);
    const view = document.paths[prefix + "/{poolId}/view"]!.post!;
    assert.equal(view.responses["201"], undefined);
  } finally {
    await app.close();
  }
});

test("OpenAPI own finance queries preserve historical fields and omit private payment data", async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    app.setGlobalPrefix("api");
    const document = createOpenApiDocument(app);
    for (const path of [
      "/api/me/orders",
      "/api/me/orders/{id}",
      "/api/me/ledger",
    ]) {
      const operation = document.paths[path]?.get;
      assert.ok(operation);
      assert.deepEqual(operation.security, [{ bearer: [] }]);
      assert.ok(operation.responses["200"]);
      assert.equal(
        operation.parameters?.some((p) => "name" in p && p.name === "userId"),
        false,
      );
      const limit = operation.parameters?.find(
        (p) => "name" in p && p.name === "limit",
      );
      assert.ok(
        limit && "schema" in limit && limit.schema && !("$ref" in limit.schema),
      );
      assert.equal(limit.schema.minimum, 1);
      assert.equal(limit.schema.maximum, 100);
      assert.equal(limit.schema.default, 20);
      const cursor = operation.parameters?.find(
        (p) => "name" in p && p.name === "cursor",
      );
      assert.ok(
        cursor &&
          "schema" in cursor &&
          cursor.schema &&
          !("$ref" in cursor.schema),
      );
      assert.equal(cursor.schema.maxLength, 200);
    }
    const detail = document.paths["/api/me/orders/{id}"]!.get!;
    for (const status of ["400", "401", "404"])
      assert.ok(detail.responses[status]);
    const schemas = document.components!.schemas!;
    const order = schemas.OwnOrderSummaryDto!;
    assert.ok(!("$ref" in order));
    assert.deepEqual(Object.keys(order.properties!).sort(), [
      "amountCny",
      "channel",
      "createdAt",
      "id",
      "kind",
      "paidAt",
      "skuId",
      "status",
    ]);
    const status = order.properties!.status!;
    assert.ok(!("$ref" in status));
    assert.deepEqual(status.enum, OwnOrderStatus.options);
    const ledger = schemas.LedgerEntryDto!;
    assert.ok(!("$ref" in ledger));
    for (const field of ["balanceDiamonds", "balanceTickets", "orderId"]) {
      const schema: { nullable?: boolean; $ref?: string } | undefined =
        ledger.properties?.[field];
      assert.ok(schema && !("$ref" in schema));
      assert.equal(schema.nullable, true);
    }
    for (const field of ["userId", "raw", "externalId", "appAccountToken"]) {
      assert.equal(order.properties![field], undefined);
      assert.equal(ledger.properties![field], undefined);
    }
  } finally {
    await app.close();
  }
});

test("OpenAPI asset archives keep identity private and distinguish permissions from delivery", async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    app.setGlobalPrefix("api");
    const document = createOpenApiDocument(app);
    for (const resource of ["asset", "entitlement", "draw"]) {
      for (const suffix of ["", "/{id}"]) {
        const operation =
          document.paths[`/api/me/${resource}-library${suffix}`]?.get;
        assert.ok(operation);
        assert.deepEqual(operation.security, [{ bearer: [] }]);
        for (const status of ["200", "400", "401", "404"])
          assert.ok(operation.responses[status]);
        assert.equal(
          operation.parameters?.some(
            (parameter) => "name" in parameter && parameter.name === "userId",
          ),
          false,
        );
        if (!suffix || resource === "asset") {
          const limit = operation.parameters?.find(
            (parameter) => "name" in parameter && parameter.name === "limit",
          );
          assert.ok(
            limit &&
              "schema" in limit &&
              limit.schema &&
              !("$ref" in limit.schema),
          );
          assert.equal(limit.schema.minimum, 1);
          assert.equal(limit.schema.maximum, 100);
          assert.equal(limit.schema.default, 20);
          const cursor = operation.parameters?.find(
            (parameter) => "name" in parameter && parameter.name === "cursor",
          );
          assert.ok(
            cursor &&
              "schema" in cursor &&
              cursor.schema &&
              !("$ref" in cursor.schema),
          );
          assert.equal(cursor.schema.minLength, 1);
          assert.equal(cursor.schema.maxLength, 200);
        }
      }
    }
    const schemas = document.components!.schemas!;
    const entitlement = schemas.EntitlementLibraryItemDto!;
    assert.ok(!("$ref" in entitlement));
    const permission = entitlement.properties!.permissionState!;
    assert.ok(!("$ref" in permission));
    assert.deepEqual(permission.enum, [
      "valid",
      "expired",
      "exhausted",
      "invalid",
    ]);
    assert.match(permission.description!, /不代表下载已就绪/);
    for (const name of [
      "AssetLibraryItemDto",
      "EntitlementLibraryItemDto",
      "DrawLibraryItemDto",
    ]) {
      const schema = schemas[name]!;
      assert.ok(!("$ref" in schema));
      for (const field of [
        "userId",
        "storageKey",
        "originalUrl",
        "downloadUrl",
        "randomSeed",
        "probabilitySnapshot",
      ]) {
        assert.equal(
          schema.properties?.[field],
          undefined,
          `${name} must not expose ${field}`,
        );
      }
    }
    const history = schemas.HistoricalAssetItemDto!;
    assert.ok(!("$ref" in history));
    for (const field of ["title", "rarity", "previewUrl"]) {
      const value: { nullable?: boolean; $ref?: string } =
        history.properties![field]!;
      assert.ok(!("$ref" in value));
      assert.equal(
        value.nullable,
        true,
        "Missing historical data must not be fabricated",
      );
    }
  } finally {
    await app.close();
  }
});

type JsonSchema = {
  $ref?: string;
  maxLength?: number;
  minLength?: number;
  pattern?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
};

test("OpenAPI auth contract stays aligned with Shared", async () => {
  const app = await NestFactory.create(AppModule, { logger: false });

  try {
    app.setGlobalPrefix("api");
    const document = createOpenApiDocument(app);
    const schemas = document.components?.schemas as
      | Record<string, JsonSchema>
      | undefined;
    const register = schemas?.RegisterDto;
    const phone = register?.properties?.phone;
    const code = register?.properties?.code;
    const password = register?.properties?.password;

    assert.ok(register, "RegisterDto must be published");
    assert.equal(phone?.minLength, PHONE_LENGTH);
    assert.equal(phone?.maxLength, PHONE_LENGTH);
    assert.equal(phone?.pattern, PHONE_RE.source);
    assert.equal(code?.minLength, OTP_CODE_MIN_LENGTH);
    assert.equal(code?.maxLength, OTP_CODE_MAX_LENGTH);
    assert.equal(code?.pattern, CODE_RE.source);
    assert.equal(password?.minLength, PASSWORD_MIN_LENGTH);
    assert.equal(password?.maxLength, PASSWORD_MAX_LENGTH);
    assert.equal(password?.pattern, PASSWORD_RE.source);

    const loginPassword = schemas?.LoginPasswordDto;
    assert.equal(
      loginPassword?.properties?.password?.pattern,
      PASSWORD_RE.source,
    );

    const authUser = schemas?.AuthUserDto;
    assert.deepEqual(authUser?.required?.sort(), [
      "ageVerified",
      "avatarUrl",
      "bio",
      "id",
      "isCreator",
      "level",
      "nickname",
      "phone",
    ]);
    assert.equal(
      schemas?.AuthSessionDto?.properties?.user?.$ref,
      "#/components/schemas/AuthUserDto",
    );

    assert.ok(document.paths["/api/auth/register"]?.post?.requestBody);
    const registerResponse =
      document.paths["/api/auth/register"]?.post?.responses?.["201"];
    assert.ok(registerResponse && !("$ref" in registerResponse));
    const responseSchema =
      registerResponse.content?.["application/json"]?.schema;
    assert.ok(responseSchema && "$ref" in responseSchema);
    assert.equal(responseSchema.$ref, "#/components/schemas/AuthSessionDto");

    for (const path of ["password/change", "phone/change", "password/reset"]) {
      const responses = document.paths[`/api/auth/${path}`]?.post?.responses;
      assert.ok(responses?.["201"], `${path} publishes the actual POST status`);
      assert.equal(responses?.["200"], undefined);
      assert.ok(responses?.["400"], `${path} distinguishes invalid input`);
      assert.ok(responses?.["401"], `${path} distinguishes invalid sessions`);
    }
    assert.ok(
      document.paths["/api/auth/phone/change"]?.post?.responses?.["409"],
    );
  } finally {
    await app.close();
  }
});

test("OpenAPI pool drafts publish numeric pagination and protected publishing operations", async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    app.setGlobalPrefix("api");
    const document = createOpenApiDocument(app);
    const path = document.paths["/api/admin/pool-drafts"]!;
    for (const name of ["page", "pageSize"]) {
      const parameter = path.get?.parameters?.find(
        (p) => "name" in p && p.name === name,
      );
      assert.ok(
        parameter &&
          "schema" in parameter &&
          parameter.schema &&
          "type" in parameter.schema,
      );
      assert.equal(parameter.schema.type, "number");
    }
    assert.deepEqual(path.post?.security, [{ adminSession: [] }]);
    assert.ok(path.post?.responses["201"]);
    const detail = document.paths["/api/admin/pool-drafts/{id}"]!;
    assert.ok(detail.put?.responses["409"]);
    assert.equal(detail.delete, undefined);
    const publish =
      document.paths["/api/admin/pool-drafts/{id}/publish"]!.post!;
    assert.deepEqual(publish.security, [{ adminSession: [] }]);
    assert.ok(publish.responses["201"]);
    assert.ok(publish.responses["409"]);
    assert.deepEqual(
      document.paths["/api/admin/pool-drafts/{id}/availability"]!.put!.security,
      [{ adminSession: [] }],
    );
    assert.ok(
      document.paths["/api/catalog/items/{id}/preview"]!.get!.responses["200"],
    );
  } finally {
    await app.close();
  }
});

test("OpenAPI watermark products expose protected preparation and fixed versions without public purchase endpoints", async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    app.setGlobalPrefix("api");
    const document = createOpenApiDocument(app);
    const prefix = "/api/admin/watermark-products";
    for (const [suffix, method, status] of [
      ["", "get", "200"],
      ["", "post", "201"],
      ["/{id}", "get", "200"],
      ["/{id}", "put", "200"],
      ["/{id}/versions", "post", "201"],
      ["/{id}/versions/{versionId}", "get", "200"],
    ] as const) {
      const operation = document.paths[prefix + suffix]?.[method];
      assert.ok(operation, `${method} ${suffix} must be documented`);
      assert.deepEqual(operation.security, [{ adminSession: [] }]);
      assert.ok(operation.responses[status]);
      assert.ok(operation.responses["401"]);
      assert.ok(operation.responses["403"]);
    }
    for (const name of ["page", "pageSize"]) {
      const parameter = document.paths[prefix]?.get?.parameters?.find(
        (p) => "name" in p && p.name === name,
      );
      assert.ok(
        parameter &&
          "schema" in parameter &&
          parameter.schema &&
          "type" in parameter.schema,
      );
      assert.equal(parameter.schema.type, "number");
    }
    const schemas = document.components?.schemas as Record<string, JsonSchema>;
    assert.deepEqual(schemas.CreateWatermarkProductDto?.required?.sort(), [
      "id",
      "reviewId",
    ]);
    assert.ok(document.paths[prefix + "/{id}"]?.put?.responses["409"]);
    assert.equal(document.paths[prefix + "/{id}"]?.delete, undefined);
    assert.equal(
      document.paths[prefix + "/{id}/versions/{versionId}"]?.put,
      undefined,
    );
    assert.equal(document.paths["/api/watermark-products"], undefined);
  } finally {
    await app.close();
  }
});

test("OpenAPI author product trials expose fixed versions, strict inputs and bounded private pagination", async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    app.setGlobalPrefix("api");
    const document = createOpenApiDocument(app);
    const prefix = "/api/me/watermark/products";
    for (const suffix of [
      "",
      "/{id}",
      "/{id}/versions",
      "/{id}/versions/{versionId}",
    ]) {
      const operation = document.paths[prefix + suffix]!.get!;
      assert.deepEqual(operation.security, [{ bearer: [] }]);
      for (const status of ["200", "400", "401", "404"])
        assert.ok(operation.responses[status]);
    }
    for (const path of [prefix, prefix + "/{id}/versions"])
      for (const name of ["page", "pageSize"]) {
        const p = document.paths[path]!.get!.parameters!.find(
          (v) => "name" in v && v.name === name,
        );
        assert.ok(p && "schema" in p && p.schema && "type" in p.schema);
        assert.equal(p.schema.type, "number");
      }
    const operation =
      document.paths[prefix + "/{id}/versions/{versionId}/renders"]!.post!;
    assert.deepEqual(operation.security, [{ bearer: [] }]);
    for (const status of ["201", "400", "401", "404", "409", "422", "503"])
      assert.ok(operation.responses[status]);
    const body = operation.requestBody!;
    assert.ok(!("$ref" in body));
    const schema = body.content["application/json"]!.schema!;
    assert.ok(!("$ref" in schema));
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.required, ["id", "inputMaterialId"]);
    assert.deepEqual(Object.keys(schema.properties!).sort(), [
      "id",
      "inputMaterialId",
      "slotValues",
    ]);
    const schemas = document.components!.schemas as Record<string, JsonSchema>;
    const fields = Object.keys(
      schemas.OwnWatermarkProductVersionViewDto!.properties!,
    );
    assert.ok(fields.includes("slots") && fields.includes("canRender"));
    for (const field of [
      "recipe",
      "doc",
      "materials",
      "price",
      "entitlementKind",
    ])
      assert.ok(!fields.includes(field));
    assert.ok(schemas.RenderSummaryDto!.properties!.sourceProduct);
  } finally {
    await app.close();
  }
});
