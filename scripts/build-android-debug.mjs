import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, "out/verification/android-native");
const sdk =
  process.env.ANDROID_HOME || resolve(root, "out/toolchains/android-sdk");
const jdk =
  process.env.JAVA_HOME ||
  resolve(root, "out/toolchains/jdk17/amazon-corretto-17.jdk/Contents/Home");
const abi =
  process.env.LUMIO_ANDROID_ABI ||
  (process.arch === "arm64" ? "arm64-v8a" : "x86_64");
assert.ok(
  ["arm64-v8a", "x86_64"].includes(abi),
  "Specify the test emulator ABI with LUMIO_ANDROID_ABI",
);
await access(resolve(jdk, "bin/java"));
await access(resolve(sdk, "platforms/android-36/android.jar"));
await mkdir(output, { recursive: true });
await rm(resolve(output, "apk.json"), { force: true });
const env = {
  ...process.env,
  JAVA_HOME: jdk,
  ANDROID_HOME: sdk,
  ANDROID_USER_HOME:
    process.env.ANDROID_USER_HOME ||
    resolve(root, "out/toolchains/android-user"),
  GRADLE_USER_HOME:
    process.env.GRADLE_USER_HOME || resolve(root, "out/toolchains/gradle"),
  EXPO_NO_DOTENV: "1",
  EXPO_PUBLIC_API_BASE:
    process.env.EXPO_PUBLIC_API_BASE || "http://127.0.0.1:3411/api",
  NODE_ENV: "development",
  CI: "1",
};
async function run(command, args, capture = false) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env,
      stdio: ["ignore", capture ? "pipe" : "inherit", "inherit"],
    });
    let result = "";
    child.stdout?.on("data", (chunk) => {
      result += chunk;
    });
    const stop = () => child.kill("SIGTERM");
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    child.once("error", reject);
    child.once("close", (code) => {
      process.removeListener("SIGINT", stop);
      process.removeListener("SIGTERM", stop);
      if (code === 0) resolveRun(result.trim());
      else reject(new Error(`${command} failed (${code})`));
    });
  });
}
await run("pnpm", ["--filter", "@lumio/shared", "build"]);
await run("pnpm", [
  "--filter",
  "@lumio/mobile",
  "exec",
  "expo",
  "prebuild",
  "--platform",
  "android",
  "--no-install",
]);
await run(resolve(root, "apps/mobile/android/gradlew"), [
  "--project-dir",
  resolve(root, "apps/mobile/android"),
  ":app:assembleDebug",
  `-PreactNativeArchitectures=${abi}`,
  "--no-daemon",
  "--max-workers=2",
  "--console=plain",
]);
const apk = resolve(
  root,
  "apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk",
);
const bytes = await readFile(apk);
assert.ok(bytes.length > 1_000_000, "APK is unexpectedly small");
const result = {
  status: "built",
  scope:
    "debug APK for native testing; not store-signed or a device test result",
  commit: await run("git", ["rev-parse", "HEAD"], true),
  dirty: Boolean(
    await run("git", ["status", "--porcelain", "--untracked-files=no"], true),
  ),
  abi,
  apk,
  bytes: bytes.length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
};
await writeFile(
  resolve(output, "apk.json"),
  JSON.stringify(result, null, 2) + "\n",
);
console.log(`Built ${abi} debug APK: ${apk}`);
