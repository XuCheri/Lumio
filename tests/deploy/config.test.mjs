import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { parseDocument } from "yaml";

function yaml(file) {
  const document = parseDocument(readFileSync(file, "utf8"));
  assert.deepEqual(document.errors, [], `${file} must be valid YAML`);
  return document.toJS();
}
function temporary(t) {
  const directory = mkdtempSync(join(tmpdir(), "lumio-deploy-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}
function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: 60_000,
    maxBuffer: 4 * 1024 * 1024,
    ...options,
  });
  assert.equal(
    result.status,
    0,
    `${command} failed: ${result.error?.message ?? result.stderr}`,
  );
  return result.stdout;
}

const smsKeys = [
  "SMS_PROVIDER",
  "SMS_TIMEOUT_MS",
  "SMS_GATEWAY_URL",
  "SMS_GATEWAY_TOKEN",
  "SMS_GATEWAY_TIMEOUT_MS",
  "SMS_ALIYUN_ACCESS_KEY_ID",
  "SMS_ALIYUN_ACCESS_KEY_SECRET",
  "SMS_ALIYUN_SIGN_NAME",
  "SMS_ALIYUN_TEMPLATE_CODE",
  "SMS_ALIYUN_SECURITY_TOKEN",
];

function composeConfiguration(envFile, injected) {
  return JSON.parse(
    run(
      "docker",
      [
        "compose",
        "--profile",
        "render",
        "--env-file",
        envFile,
        "-f",
        resolve("infra/docker/docker-compose.prod.yml"),
        "config",
        "--format",
        "json",
      ],
      { env: { ...process.env, ...injected } },
    ),
  );
}

test(
  "Worker Docker 上下文只包含渲染源码，排除用户材料和全部服务密钥",
  { timeout: 120000 },
  (t) => {
    const directory = temporary(t),
      tag = `lumio-worker-context-test:${randomUUID()}`;
    let container;
    t.after(() => {
      if (container)
        spawnSync("docker", ["rm", "-f", container], { stdio: "ignore" });
      spawnSync("docker", ["image", "rm", tag], { stdio: "ignore" });
    });
    const allowed = [
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "tsconfig.base.json",
      "services/worker/package.json",
      "services/worker/tsconfig.json",
      "services/worker/src/main.ts",
      "services/worker/scripts/build-browser.mjs",
      "packages/shared/package.json",
      "packages/shared/src/index.ts",
    ];
    const denied = [
      ".env",
      ".git/config",
      "output/证件.png",
      "out/accounts.md",
      "services/api/.env",
      "services/api/src/main.ts",
      "services/worker/src/.env.local",
      "services/worker/src/private.key",
      "services/worker/src/private.p8",
      "services/worker/dist/main.js",
      "services/worker/node_modules/test.js",
      "apps/mobile/src/private.ts",
    ];
    for (const file of [...allowed, ...denied]) {
      mkdirSync(dirname(join(directory, file)), { recursive: true });
      writeFileSync(join(directory, file), "synthetic test content");
    }
    writeFileSync(
      join(directory, "services/worker/Dockerfile"),
      "FROM scratch\nCOPY . /context/\n",
    );
    writeFileSync(
      join(directory, "services/worker/Dockerfile.dockerignore"),
      readFileSync("services/worker/Dockerfile.dockerignore"),
    );
    run("docker", [
      "build",
      "-t",
      tag,
      "-f",
      join(directory, "services/worker/Dockerfile"),
      directory,
    ]);
    container = run("docker", ["create", tag, "unused-command"]).trim();
    const files = new Set(
      run("tar", ["-tf", "-"], {
        input: run("docker", ["export", container], { encoding: null }),
      })
        .trim()
        .split("\n"),
    );
    for (const file of allowed)
      assert.ok(files.has(`context/${file}`), `${file} must remain`);
    for (const file of denied)
      assert.ok(!files.has(`context/${file}`), `${file} must be excluded`);
  },
);

test("Compose 将应用所需配置传给容器，多行私钥不被改写", (t) => {
  const directory = temporary(t);
  const envFile = join(directory, "empty.env");
  writeFileSync(envFile, "");
  const exampleKeys = [
    ...readFileSync("services/api/.env.example", "utf8").matchAll(
      /^([A-Z][A-Z0-9_]*)=/gm,
    ),
  ].map((match) => match[1]);
  const keys = [...new Set([...exampleKeys, ...smsKeys])];
  const injected = Object.fromEntries(keys.map((key) => [key, `test-${key}`]));
  injected.POSTGRES_PASSWORD = "test-only-postgres-password";
  injected.APPLE_IAP_PRIVATE_KEY =
    "TEST PRIVATE KEY\nline one\nline two\nEND TEST KEY";
  const config = composeConfiguration(envFile, injected);
  const values = config.services.api.environment;
  for (const key of keys.filter(
    (key) => !["NODE_ENV", "DATABASE_URL", "REDIS_URL", "PORT"].includes(key),
  ))
    assert.equal(values[key], injected[key], `${key} must reach API`);
  assert.equal(values.NODE_ENV, "production");
  assert.equal(values.PORT, "3001");
  assert.equal(config.services.api.ports[0].host_ip, "127.0.0.1");
  assert.equal(
    config.services.api.depends_on.postgres.condition,
    "service_healthy",
  );
  assert.ok(
    config.services.api.healthcheck.test.join(" ").includes("/api/health"),
  );
  assert.equal(config.services.admin.ports[0].host_ip, "127.0.0.1");
  assert.equal(
    config.services.admin.depends_on.api.condition,
    "service_healthy",
  );
  assert.equal(config.services.admin.build.args.API_ORIGIN, "http://api:3001");
  const worker = config.services["watermark-worker"];
  assert.deepEqual(Object.keys(worker.environment).sort(), [
    "NODE_ENV",
    "WATERMARK_API_ORIGIN",
    "WATERMARK_WORKER_TOKEN",
  ]);
  assert.equal(
    worker.environment.WATERMARK_WORKER_TOKEN,
    injected.WATERMARK_WORKER_TOKEN,
  );
  assert.equal(worker.environment.WATERMARK_API_ORIGIN, "http://api:3001");
  assert.equal(worker.read_only, true);
  assert.equal(worker.init, true);
  assert.equal(worker.ports, undefined);
  assert.equal(worker.privileged, undefined);
  assert.ok(worker.security_opt.some((v) => v.startsWith("seccomp=")));
  assert.ok(worker.security_opt.includes("no-new-privileges:true"));
});

test("Compose 允许选择短信通道并将必填项和超时回退交给 API 校验", (t) => {
  const directory = temporary(t);
  const envFile = join(directory, "empty.env");
  writeFileSync(envFile, "");
  const emptySms = Object.fromEntries(smsKeys.map((key) => [key, ""]));
  const required = {
    POSTGRES_PASSWORD: "test-only-postgres-password",
    JWT_ACCESS_SECRET: "test-only-access-secret",
    JWT_REFRESH_SECRET: "test-only-refresh-secret",
    OTP_SECRET: "test-only-otp-secret",
    CORS_ORIGINS: "https://example.invalid",
  };
  for (const sms of [
    {
      SMS_PROVIDER: "aliyun",
      SMS_TIMEOUT_MS: "1500",
      SMS_ALIYUN_ACCESS_KEY_ID: "test-only-aliyun-id",
      SMS_ALIYUN_ACCESS_KEY_SECRET: "test-only-aliyun-secret",
      SMS_ALIYUN_SIGN_NAME: "测试企业短信签名",
      SMS_ALIYUN_TEMPLATE_CODE: "SMS_TEST_ONLY",
      SMS_ALIYUN_SECURITY_TOKEN: "test-only-aliyun-session",
    },
    {
      SMS_PROVIDER: "gateway",
      SMS_GATEWAY_URL: "https://example.invalid/sms",
      SMS_GATEWAY_TOKEN: "test-only-gateway-token",
      SMS_GATEWAY_TIMEOUT_MS: "2000",
    },
    {},
  ]) {
    const expected = { ...emptySms, ...sms };
    const values = composeConfiguration(envFile, {
      ...required,
      ...expected,
    }).services.api.environment;
    for (const key of smsKeys)
      assert.equal(
        values[key],
        expected[key],
        `${key} must reach API unchanged`,
      );
  }
});

test("两个部署工作流必须等待同一提交的完整 CI，根配置变更也会触发", () => {
  const ci = yaml(".github/workflows/ci.yml");
  assert.ok(Object.hasOwn(ci.on, "workflow_call"));
  for (const job of [
    "quality",
    "postgres-integration",
    "admin-functional",
    "deployment-guards",
    "native-bundles",
    "android-functional",
  ])
    assert.ok(ci.jobs[job], `${job} gate required`);
  for (const name of ["deploy-api", "deploy-web"]) {
    const workflow = yaml(`.github/workflows/${name}.yml`);
    assert.equal(workflow.jobs.checks.uses, "./.github/workflows/ci.yml");
    assert.equal(workflow.jobs.deploy.needs, "checks");
    assert.equal(
      workflow.jobs.deploy.if,
      undefined,
      "deployment must not bypass failed checks with always()",
    );
    assert.deepEqual(workflow.on.push.branches, ["main", "staging"]);
    for (const path of [
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      ".github/workflows/ci.yml",
    ])
      assert.ok(
        workflow.on.push.paths.includes(path),
        `${name}: missing trigger ${path}`,
      );
    const checkout = workflow.jobs.deploy.steps.find(
      (step) => step.uses === "actions/checkout@v4",
    );
    assert.equal(checkout.with.ref, "${{ github.sha }}");
  }
  for (const job of Object.values(ci.jobs))
    assert.equal(
      job.steps.find((step) => step.uses === "actions/checkout@v4").with.ref,
      "${{ github.sha }}",
    );
  const deploy = yaml(".github/workflows/deploy-api.yml").jobs.deploy.steps;
  const start = deploy.find(
    (step) => step.name === "Build & start containers (compose)",
  ).run;
  assert.match(start, /deployment-space\.py/);
  const capacity = deploy.find(
    (step) => step.name === "Check server deployment capacity",
  );
  assert.ok(
    capacity &&
      deploy.indexOf(capacity) <
        deploy.findIndex((step) => step.name === "Sync repo to server"),
  );
  assert.match(
    readFileSync("deploy/scripts/deployment-space.py", "utf8"),
    /--wait --wait-timeout 120/,
  );
  assert.doesNotMatch(start, /image prune/);
  const sync = deploy.find((step) => step.name === "Sync repo to server").run;
  assert.ok(sync.includes("--exclude '.env.*'"));
  const health = deploy.find((step) => step.name === "Verify health");
  assert.equal(health.if, "${{ env.API_HOST != '' }}");
  assert.match(health.run, /127\.0\.0\.1:3001\/api\/health/);
  assert.ok(
    yaml(".github/workflows/deploy-api.yml").on.push.paths.includes(
      "apps/admin/**",
    ),
  );
  for (const path of [
    "services/worker/**",
    "infra/docker/worker/**",
    "scripts/test-worker-deployment.mjs",
  ])
    assert.ok(
      yaml(".github/workflows/deploy-api.yml").on.push.paths.includes(path),
      `${path} must trigger the gated deployment workflow`,
    );
  assert.match(start, /--revision '\$GITHUB_SHA'/);
  const admin = deploy.find((step) => step.name === "Verify admin deployment");
  assert.equal(admin.if, "${{ env.API_HOST != '' }}");
  assert.match(admin.run, /verify-admin-deployment\.mjs '\$GITHUB_SHA'/);
  const web = yaml(".github/workflows/deploy-web.yml").jobs.deploy.steps;
  const verifyWeb = web.find((step) => step.name === "Verify deployment");
  assert.equal(verifyWeb.if, "${{ env.STAGING_HOST != '' }}");
  assert.match(verifyWeb.run, /deploy-version\.txt/);
  assert.ok(verifyWeb.run.includes('"$deployed" != "$GITHUB_SHA"'));
});

test(
  "Docker 实际构建上下文保留源码并排除配置、私钥和无关目录",
  { timeout: 120_000 },
  (t) => {
    const dockerfile = readFileSync("services/api/Dockerfile", "utf8");
    const entrypoint = dockerfile.match(/^ENTRYPOINT (.+)$/m);
    assert.ok(entrypoint, "生产镜像必须连接已验证的迁移启动入口");
    assert.deepEqual(JSON.parse(entrypoint[1]), [
      "sh",
      "/repo/deploy/scripts/api-entrypoint.sh",
    ]);
    const directory = temporary(t);
    const tag = `lumio-context-test:${randomUUID()}`;
    let container;
    t.after(() => {
      if (container)
        spawnSync("docker", ["rm", "-f", container], { stdio: "ignore" });
      spawnSync("docker", ["image", "rm", tag], { stdio: "ignore" });
    });
    const allowed = [
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "tsconfig.base.json",
      "services/api/package.json",
      "services/api/src/main.ts",
      "services/api/prisma/schema.prisma",
      "services/api/prisma/migrations/example/migration.sql",
      "packages/shared/src/index.ts",
      "deploy/scripts/api-entrypoint.sh",
    ];
    const denied = [
      ".env",
      ".env.production",
      ".git/config",
      "services/api/.env",
      "services/api/src/.env.local",
      "services/api/src/test.pem",
      "services/api/src/secret.key",
      "services/api/src/signing.p8",
      "services/api/dist/main.js",
      "node_modules/example/index.js",
      "apps/mobile/src/private.ts",
      "services/other/src/private.ts",
      "packages/other/src/private.ts",
      "deploy/scripts/unrelated.sh",
      "docs/internal.md",
      "test-results/report.xml",
    ];
    for (const path of [...allowed, ...denied]) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), "synthetic-test-data");
    }
    writeFileSync(
      join(directory, ".dockerignore"),
      readFileSync(".dockerignore"),
    );
    run("docker", ["build", "-t", tag, "-f", "-", directory], {
      input: "FROM scratch\nCOPY . /context/\n",
    });
    container = run("docker", ["create", tag, "unused-command"]).trim();
    const archive = run("docker", ["export", container], { encoding: null });
    const files = new Set(
      run("tar", ["-tf", "-"], { input: archive }).trim().split("\n"),
    );
    for (const path of allowed)
      assert.ok(files.has(`context/${path}`), `${path} must remain in context`);
    for (const path of denied)
      assert.ok(!files.has(`context/${path}`), `${path} must not enter image`);
  },
);

test(
  "后台 Dockerfile 独立上下文不引入 API、个人文件或密钥",
  { timeout: 120_000 },
  (t) => {
    const directory = temporary(t);
    const tag = `lumio-admin-context-test:${randomUUID()}`;
    let container;
    t.after(() => {
      if (container)
        spawnSync("docker", ["rm", "-f", container], { stdio: "ignore" });
      spawnSync("docker", ["image", "rm", tag], { stdio: "ignore" });
    });
    const allowed = [
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "apps/admin/package.json",
      "apps/admin/next.config.mjs",
      "apps/admin/src/app/page.tsx",
      "apps/admin/public/icon.svg",
      "packages/shared/src/index.ts",
      "deploy/scripts/verify-admin-deployment.mjs",
    ];
    const denied = [
      ".env",
      ".git/config",
      "out/user-actions/accounts.md",
      "apps/admin/.env.local",
      "apps/admin/src/password.key",
      "apps/admin/src/token.pem",
      "apps/admin/.next/server.js",
      "apps/admin/node_modules/test.js",
      "services/api/src/main.ts",
      "services/api/.env",
      "apps/mobile/src/main.ts",
      "docs/internal.md",
    ];
    for (const path of [...allowed, ...denied]) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), "synthetic-test-data");
    }
    writeFileSync(
      join(directory, ".dockerignore"),
      readFileSync(".dockerignore"),
    );
    writeFileSync(
      join(directory, "apps/admin/Dockerfile.dockerignore"),
      readFileSync("apps/admin/Dockerfile.dockerignore"),
    );
    writeFileSync(
      join(directory, "apps/admin/Dockerfile"),
      "FROM scratch\nCOPY . /context/\n",
    );
    run("docker", [
      "build",
      "-t",
      tag,
      "-f",
      join(directory, "apps/admin/Dockerfile"),
      directory,
    ]);
    container = run("docker", ["create", tag, "unused-command"]).trim();
    const files = new Set(
      run("tar", ["-tf", "-"], {
        input: run("docker", ["export", container], { encoding: null }),
      })
        .trim()
        .split("\n"),
    );
    for (const path of allowed)
      assert.ok(files.has(`context/${path}`), `${path} must remain`);
    for (const path of denied)
      assert.ok(!files.has(`context/${path}`), `${path} must not enter image`);
  },
);
