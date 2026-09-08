import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: 240_000,
    maxBuffer: 8 * 1024 * 1024,
    ...options,
  });
  assert.equal(
    result.status,
    0,
    `${command} failed: ${result.error?.message || result.stderr || result.stdout}`,
  );
  return result.stdout;
}
const revision = process.env.LUMIO_ADMIN_EXPECTED_REVISION;
assert.match(revision || "", /^[a-f0-9]{40}$/);
const apiImage = process.env.LUMIO_API_TEST_IMAGE;
const adminImage = process.env.LUMIO_ADMIN_TEST_IMAGE;
for (const image of [apiImage, adminImage]) {
  assert.ok(image, "必须指定本地测试镜像");
  run("docker", ["image", "inspect", image]);
}
const directory = mkdtempSync(join(tmpdir(), "lumio-admin-image-"));
const project = `lumio-admin-test-${randomUUID().slice(0, 8)}`;
const file = join(directory, "compose.json");
const emptyEnv = join(directory, "empty.env");
writeFileSync(emptyEnv, "");
const compose = [
  "compose",
  "--project-name",
  project,
  "--env-file",
  emptyEnv,
  "-f",
  file,
];
try {
  const config = JSON.parse(
    run(
      "docker",
      [
        "compose",
        "--project-name",
        project,
        "--env-file",
        emptyEnv,
        "-f",
        resolve("infra/docker/docker-compose.prod.yml"),
        "config",
        "--format",
        "json",
      ],
      {
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          DOCKER_HOST: process.env.DOCKER_HOST,
          POSTGRES_PASSWORD: "image-test-db-password",
          JWT_ACCESS_SECRET: "image-test-access-secret-at-least-32",
          JWT_REFRESH_SECRET: "image-test-refresh-secret-at-least-32",
          OTP_SECRET: "image-test-otp-secret-at-least-32",
          SMS_GATEWAY_URL: "http://127.0.0.1:9/test-disabled",
          SMS_GATEWAY_TOKEN: "image-test-sms-token-at-least-32-bytes",
          CORS_ORIGINS: "http://localhost:3442",
          ADMIN_ORIGINS: "http://localhost:3442",
        },
      },
    ),
  );
  for (const name of ["api", "admin"]) {
    delete config.services[name].build;
    config.services[name].image = name === "api" ? apiImage : adminImage;
  }
  delete config.services.api.ports;
  config.services.admin.ports = [
    { target: 3002, published: "3442", host_ip: "127.0.0.1", protocol: "tcp" },
  ];
  config.services.postgres.environment.POSTGRES_DB = "lumio_test_admin_image";
  config.services.api.environment.DATABASE_URL =
    "postgresql://lumio:image-test-db-password@postgres:5432/lumio_test_admin_image?schema=public";
  writeFileSync(file, JSON.stringify(config));
  run(
    "docker",
    [...compose, "up", "-d", "--no-build", "--wait", "--wait-timeout", "120"],
    { stdio: "inherit" },
  );
  const credentials = JSON.stringify({
    username: "image-test-owner",
    password: "ImageTestPassword2026!",
  });
  const bootstrap = [
    ...compose,
    "exec",
    "-T",
    "api",
    "node",
    "dist/scripts/bootstrap-admin.js",
    "--stdin",
  ];
  const output = run("docker", bootstrap, { input: credentials });
  assert.ok(!output.includes("ImageTestPassword2026!"));
  const duplicate = spawnSync("docker", bootstrap, {
    input: credentials,
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.equal(duplicate.status, 1, "已有后台账号必须拒绝重复初始化");
  assert.ok(
    !`${duplicate.stdout}${duplicate.stderr}`.includes(
      "ImageTestPassword2026!",
    ),
  );
  assert.equal(
    run("docker", [...compose, "exec", "-T", "admin", "id", "-u"]).trim(),
    "1000",
  );
  run(
    "docker",
    [
      ...compose,
      "exec",
      "-T",
      "admin",
      "node",
      "/app/verify-admin-deployment.mjs",
      revision,
    ],
    { stdio: "inherit" },
  );
  run(
    "pnpm",
    [
      "exec",
      "playwright",
      "test",
      "--config",
      "playwright.admin-deployment.config.ts",
    ],
    { stdio: "inherit" },
  );
  console.log(
    "生产后台镜像验证通过：真实数据库、非 root 运行、初始化防重复、版本/资源/API、浏览器完整旅程。",
  );
} finally {
  if (
    spawnSync("docker", [...compose, "down", "--volumes", "--remove-orphans"], {
      stdio: "inherit",
      timeout: 60_000,
    }).status !== 0
  )
    process.exitCode = 1;
  rmSync(directory, { recursive: true, force: true });
}
