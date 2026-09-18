import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
  access,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createNativeFixture } from "../tests/native/fixture.mjs";
import { createNativeFinanceFixture } from "../tests/native/finance-fixture.mjs";
import { prepareAndroidBundle } from "../tests/native/metro-bundle.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const paintOnly = process.argv.includes("--paint-only");
const inputsOnly = process.argv.includes("--inputs-only");
const profileOnly = process.argv.includes("--profile-only");
const productTrialOnly = process.argv.includes("--product-trial-only");
const financeOnly = process.argv.includes("--finance-only");
const assetLibraryOnly = process.argv.includes("--asset-library-only");
assert.ok(
  [
    paintOnly,
    inputsOnly,
    profileOnly,
    productTrialOnly,
    financeOnly,
    assetLibraryOnly,
  ].filter(Boolean).length <= 1,
  "Choose only one targeted journey",
);
const targeted =
  paintOnly ||
  inputsOnly ||
  profileOnly ||
  productTrialOnly ||
  financeOnly ||
  assetLibraryOnly;
const output = resolve(
  root,
  `out/verification/android-native/${paintOnly ? "journey-paint" : inputsOnly ? "journey-inputs" : profileOnly ? "journey-profile" : productTrialOnly ? "journey-product-trial" : financeOnly ? "journey-finance" : assetLibraryOnly ? "journey-asset-library" : "journey"}`,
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
const runLock = resolve(dirname(output), ".native-journey.lock");
let ownsRunLock = false;
let outputPrepared = false;
async function prepareOutput() {
  const previous = await readdir(output).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  if (previous.length) {
    const archive = resolve(dirname(output), "archive");
    await mkdir(archive, { recursive: true });
    await rename(
      output,
      resolve(
        archive,
        `${basename(output)}-${Date.now()}-${randomUUID().slice(0, 8)}`,
      ),
    );
  }
  await mkdir(output, { recursive: true });
  outputPrepared = true;
}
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
      if (outputPrepared)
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
  })().finally(async () => {
    if (ownsRunLock) await rmdir(runLock);
  }));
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
  assert.equal(
    await run(adb, [
      "-P",
      adbPort,
      "-s",
      serial,
      "shell",
      "settings",
      "get",
      "global",
      "development_settings_enabled",
    ]),
    "1",
    "Enable developer options on the disposable test AVD before the journey; restoring a disabled baseline would disconnect ADB during cleanup",
  );
  // All modes share ports and one emulator. Refuse a duplicate before moving
  // its evidence directory or deleting its still-live fixture credentials.
  await mkdir(dirname(output), { recursive: true });
  await mkdir(runLock).catch((error) => {
    if (error.code === "EEXIST")
      throw new Error(
        "A native journey holds the run lock; do not start another run",
      );
    throw error;
  });
  ownsRunLock = true;
  await Promise.all([freePort(3411), freePort(8081)]);
  await prepareOutput();
  // Preserve the entire lifecycle across process death; a final tail can omit
  // the result-delivery error while UIAutomator produces hundreds of log lines.
  await run(adb, ["-P", adbPort, "-s", serial, "logcat", "-c"]);
  const nativeLog = start(
    adb,
    [
      "-P",
      adbPort,
      "-s",
      serial,
      "logcat",
      "-v",
      "threadtime",
      "-b",
      "main",
      "-b",
      "system",
      "-b",
      "events",
      "-b",
      "crash",
    ],
    "native",
  );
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
      "--max-workers",
      "2",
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
  console.log(
    "Preparing the Expo Android launch bundle before starting App UI",
  );
  const preparedBundle = await prepareAndroidBundle({
    metroUrl: "http://127.0.0.1:8081/",
  });
  await writeFile(
    resolve(output, "metro-bundle.json"),
    JSON.stringify(preparedBundle, null, 2),
  );
  console.log(
    `Android bundle ready: ${preparedBundle.bytes} bytes in ${preparedBundle.elapsedMs} ms`,
  );
  fixture = assetLibraryOnly
    ? await (
        await import("../tests/native/asset-library-fixture.mjs")
      ).createNativeAssetLibraryFixture(
        env.EXPO_PUBLIC_API_BASE,
        `${env.LUMIO_E2E_RUN_ID}-owner`,
      )
    : financeOnly
      ? await createNativeFinanceFixture(env.EXPO_PUBLIC_API_BASE)
      : await createNativeFixture(env.EXPO_PUBLIC_API_BASE, output, {
          productTrial: !targeted || productTrialOnly,
        });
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
      assetLibraryOnly
        ? "tests/native/android_asset_library.py"
        : financeOnly
          ? "tests/native/android_finance.py"
          : "tests/native/android-watermark.py",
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
      ...(inputsOnly ? ["--inputs-only"] : []),
      ...(profileOnly ? ["--profile-only"] : []),
      ...(productTrialOnly ? ["--product-trial-only"] : []),
    ],
    "journey",
  );
  const result = await python.finished;
  assert.equal(
    result.code,
    0,
    "Native UI journey failed; inspect journey.log and screenshots",
  );
  assert.equal(
    nativeLog.child.exitCode,
    null,
    "Native log capture exited early",
  );
  assert.equal(
    nativeLog.child.signalCode,
    null,
    "Native log capture was interrupted",
  );
  const nativeEvents = await readFile(resolve(output, "native.log"), "utf8");
  assert.ok(nativeEvents.length > 0, "Native lifecycle log is missing");
  assert.doesNotMatch(
    nativeEvents,
    /Tried to access onActivityResult while context is not ready/,
    "Android dropped an Activity result during cold start; inspect native.log",
  );
  const image = targeted
    ? undefined
    : await fixture.verifySavedImage(resolve(output, "saved-result.png"));
  const paint =
    inputsOnly ||
    profileOnly ||
    productTrialOnly ||
    financeOnly ||
    assetLibraryOnly
      ? undefined
      : await fixture.verifyPaintImages();
  const inputs =
    paintOnly ||
    profileOnly ||
    productTrialOnly ||
    financeOnly ||
    assetLibraryOnly
      ? undefined
      : await fixture.verifyInputImage();
  const profile =
    paintOnly ||
    inputsOnly ||
    productTrialOnly ||
    financeOnly ||
    assetLibraryOnly
      ? undefined
      : await fixture.verifyProfile();
  const productTrial =
    !targeted || productTrialOnly
      ? await fixture.verifyProductTrialImage()
      : undefined;
  const unavailablePayment =
    targeted && !productTrialOnly ? undefined : await fixture.verifyNoPayment();
  const finance = financeOnly ? await fixture.verifyFinance() : undefined;
  const assetLibrary = assetLibraryOnly
    ? await fixture.verifyAssetLibrary()
    : undefined;
  const checks = JSON.parse(
    await readFile(resolve(output, "ui-checks.json"), "utf8"),
  );
  await writeFile(
    resolve(output, "result.json"),
    JSON.stringify(
      {
        status: "passed",
        scope: targeted
          ? `Android ${inputsOnly ? "configured-inputs" : profileOnly ? "account-profile" : productTrialOnly ? "own-product-trial" : financeOnly ? "account-finance" : assetLibraryOnly ? "asset-library" : "creator-paint"} journey only; not the complete native regression`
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
        inputs,
        profile,
        productTrial,
        unavailablePayment,
        finance,
        assetLibrary,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `Android native journey passed: ${checks.length} UI checks and ${financeOnly ? "unchanged financial records" : assetLibraryOnly ? "unchanged asset and transaction records" : profileOnly ? "avatar WebP pixels" : "saved PNG"} verification`,
  );
} finally {
  await cleanup();
}
