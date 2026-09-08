import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { verifyAdminDeployment } from "../../deploy/scripts/verify-admin-deployment.mjs";

const revision = "a".repeat(40);
async function fixture(t, overrides = {}) {
  const routes = {
    "/health": [
      200,
      "application/json",
      JSON.stringify({ status: "ok", service: "lumio-admin", revision }),
    ],
    "/login": [
      200,
      "text/html",
      '登录运营后台<script src="/_next/static/app.js"></script><link href="/_next/static/app.css"/>',
    ],
    "/_next/static/app.js": [200, "application/javascript", "console.log(1)"],
    "/_next/static/app.css": [200, "text/css", "body{color:blue}"],
    "/api/health": [200, "application/json", '{"status":"ok","db":"up"}'],
    "/api/admin/auth/me": [401, "application/json", "{}"],
    ...overrides,
  };
  const server = createServer((request, response) => {
    const [status, type, body] = routes[request.url] || [
      404,
      "text/plain",
      "missing",
    ];
    response.writeHead(status, {
      "content-type": type,
      "cache-control": "no-store",
    });
    response.end(body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  return `http://127.0.0.1:${server.address().port}`;
}
test("后台验收读取实际版本、静态资源和 API 保护", async (t) => {
  assert.deepEqual(await verifyAdminDeployment(await fixture(t), revision), {
    revision,
    assets: 2,
  });
});
test("旧版本不可误报发布成功", async (t) => {
  await assert.rejects(
    verifyAdminDeployment(await fixture(t), "b".repeat(40)),
    /版本不一致/,
  );
});
for (const [label, overrides, error] of [
  [
    "静态资源返回 HTML",
    { "/_next/static/app.js": [200, "text/html", "fallback"] },
    /资源类型/,
  ],
  [
    "静态资源缺失",
    { "/_next/static/app.css": [404, "text/plain", "missing"] },
    /状态异常/,
  ],
  [
    "空静态资源",
    { "/_next/static/app.css": [200, "text/css", ""] },
    /资源为空/,
  ],
  [
    "数据库未就绪",
    { "/api/health": [200, "application/json", '{"status":"ok","db":"down"}'] },
    /数据库不可用/,
  ],
  [
    "管理接口缺少保护",
    { "/api/admin/auth/me": [200, "application/json", "{}"] },
    /状态异常/,
  ],
  [
    "登录 HTML 不完整",
    { "/login": [200, "text/html", "登录运营后台"] },
    /资源缺失/,
  ],
])
  test(`后台验收拒绝${label}`, async (t) => {
    await assert.rejects(
      verifyAdminDeployment(await fixture(t, overrides), revision),
      error,
    );
  });
