import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createNativeFixture } from "../tests/native/fixture.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const paintOnly = process.argv.includes("--paint-only");
const output = resolve(
  root,
  `out/verification/android-native/${paintOnly ? "journey-paint" : "journey"}`,
);
const serial = process.env.LUMIO_ANDROID_SERIAL;
assert.match(
  serial || "",
  /^emulator-\d+$/,
  "Set LUMIO_ANDROID_SERIAL to a disposable Lumio emulator",
);
const adbPort = process.env.LUMIO_ANDROID_ADB_PORT || "5037";
assert.match(adbPort, /^\d{4,5}$/);
const sdk =
  process.env.ANDROID_HOME || resolve(root, "out/toolchains/android-sdk");
const adb = resolve(sdk, "platform-tools/adb");
const apk = resolve(
  root,
  "apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk",
);
const requireApi = createRequire(resolve(root, "services/api/package.json"));
const { requireTestDatabaseUrl } = requireApi("./dist/testing/postgres.js");
requireTestDatabaseUrl(process.env.TEST_DATABASE_URL);
await access(adb);
await access(apk);
await mkdir(output, { recursive: true });
await rm(resolve(output, "result.json"), { force: true });
await rm(resolve(output, "ui-checks.json"), { force: true });
await rm(resolve(output, "saved-image-verification.json"), { force: true });
const env = {
  ...process.env,
  ANDROID_HOME: sdk,
  ANDROID_USER_HOME:
    process.env.ANDROID_USER_HOME ||
    resolve(root, "out/toolchains/android-user"),
  EXPO_PUBLIC_API_BASE: "http://127.0.0.1:3411/api",
  EXPO_NO_DOTENV: "1",
  PYTHONDONTWRITEBYTECODE: "1",
  LUMIO_E2E_RUN_ID: `native-${randomUUID().slice(0, 8)}`,
  CI: "1",
};
const processes = [];
const reversedPorts = [];
function start(command, args, name, cwd = root) {
  const log = createWriteStream(resolve(output, `${name}.log`));
  const child = spawn(command, args, {
    cwd,
    env,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  const finished = new Promise((resolveExit, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => {
      log.end();
      resolveExit({ code, signal });
    });
  });
  // Keep launch failures observed while the readiness poll is running.
  finished.catch(() => {});
  processes.push({ child, finished, name });
  return { child, finished, name };
}
async function run(command, args) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "",
      stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0
        ? resolveRun(stdout.trim())
        : reject(
            new Error(`${command} failed (${code}): ${stderr.slice(-500)}`),
          ),
    );
  });
}
async function freePort(port) {
  await new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once("error", () =>
      reject(
        new Error(
          `Port ${port} is occupied; refusing to reuse or stop an existing service`,
        ),
      ),
    );
    server.listen(port, "127.0.0.1", () => server.close(resolvePort));
  });
}
async function ready(url, processInfo) {
  const end = Date.now() + 120_000;
  while (Date.now() < end) {
    if (
      processInfo.child.exitCode !== null ||
      processInfo.child.signalCode !== null
    )
      throw new Error(
        `${processInfo.name} exited before becoming ready; see its log`,
      );
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`${processInfo.name} did not become ready`);
}
let fixture, closing;
async function cleanup() {
  return (closing ??= (async () => {
    for (const { child, finished } of [...processes].reverse()) {
      if (child.exitCode !== null || child.signalCode !== null) continue;
      const kill = (signal) => {
        try {
          process.kill(
            process.platform === "win32" ? child.pid : -child.pid,
            signal,
          );
        } catch (error) {
          if (error.code !== "ESRCH") throw error;
        }
      };
      kill("SIGTERM");
      const timer = setTimeout(() => kill("SIGKILL"), 15_000);
      try {
        await finished;
      } finally {
        clearTimeout(timer);
      }
    }
    try {
      await fixture?.cleanup();
    } finally {
      await rm(resolve(output, "fixture.json"), { force: true });
      for (const port of reversedPorts)
        await run(adb, [
          "-P",
          adbPort,
          "-s",
          serial,
          "reverse",
          "--remove",
          `tcp:${port}`,
        ]);
    }
  })());
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    void cleanup().finally(() => process.exit(1));
  });

try {
  const avd = await run(adb, [
    "-P",
    adbPort,
    "-s",
    serial,
    "shell",
    "getprop",
    "ro.boot.qemu.avd_name",
  ]);
  assert.match(
    avd,
    /^lumio_native_/,
    "Refusing to operate on another emulator",
  );
  assert.equal(
    await run(adb, [
      "-P",
      adbPort,
      "-s",
      serial,
      "shell",
      "getprop",
      "sys.boot_completed",
    ]),
    "1",
  );
  await Promise.all([freePort(3411), freePort(8081)]);
  const api = start(
    process.execPath,
    ["services/api/dist/scripts/start-admin-e2e.js"],
    "api",
  );
  const requireMobile = createRequire(
    resolve(root, "apps/mobile/package.json"),
  );
  const metro = start(
    process.execPath,
    [
      "--dns-result-order=ipv4first",
      requireMobile.resolve("expo/bin/cli"),
      "start",
      "--localhost",
      "--port",
      "8081",
    ],
    "metro",
    resolve(root, "apps/mobile"),
  );
  await Promise.all([
    ready("http://127.0.0.1:3411/api/health", api),
    ready("http://127.0.0.1:8081/status", metro),
  ]);
  fixture = await createNativeFixture(env.EXPO_PUBLIC_API_BASE, output);
  await writeFile(
    resolve(output, "fixture.json"),
    JSON.stringify(fixture.data),
    { mode: 0o600 },
  );
  for (const port of [3411, 8081]) {
    await run(adb, [
      "-P",
      adbPort,
      "-s",
      serial,
      "reverse",
      `tcp:${port}`,
      `tcp:${port}`,
    ]);
    reversedPorts.push(port);
  }
  const apkBytes = await readFile(apk);
  const apkSha256 = createHash("sha256").update(apkBytes).digest("hex");
  await run(adb, ["-P", adbPort, "-s", serial, "install", "-r", apk]);
  const python = start(
    process.env.LUMIO_TEST_PYTHON || "python3",
    [
      "tests/native/android-watermark.py",
      "--adb",
      adb,
      "--serial",
      serial,
      "--port",
      adbPort,
      "--output",
      output,
      "--fixture",
      resolve(output, "fixture.json"),
      ...(paintOnly ? ["--paint-only"] : []),
    ],
    "journey",
  );
  const result = await python.finished;
  assert.equal(
    result.code,
    0,
    "Native UI journey failed; inspect journey.log and screenshots",
  );
  const image = paintOnly
    ? undefined
    : await fixture.verifySavedImage(resolve(output, "saved-result.png"));
  const paint = await fixture.verifyPaintImages();
  const unavailablePayment = paintOnly
    ? undefined
    : await fixture.verifyNoPayment();
  const checks = JSON.parse(
    await readFile(resolve(output, "ui-checks.json"), "utf8"),
  );
  await writeFile(
    resolve(output, "result.json"),
    JSON.stringify(
      {
        status: "passed",
        scope: paintOnly
          ? "Android creator-paint journey only; not the complete native regression"
          : "Android emulator against isolated API, database and real Worker; no iOS, physical-device or payment acceptance",
        serial,
        avd,
        completedAt: new Date().toISOString(),
        source: {
          commit: await run("git", ["rev-parse", "HEAD"]),
          dirty: Boolean(
            await run("git", ["status", "--porcelain", "--untracked-files=no"]),
          ),
          delivery: "Debug APK with JavaScript served by this checkout's Metro",
        },
        apk: { bytes: apkBytes.length, sha256: apkSha256 },
        checks,
        image,
        paint,
        unavailablePayment,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `Android native journey passed: ${checks.length} UI checks and exact saved PNG verification`,
  );
} finally {
  await cleanup();
}
