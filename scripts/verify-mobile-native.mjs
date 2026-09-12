import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import {
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";

// CNG configuration and Hermes bundles are pre-device gates, not APK/IPA or device acceptance.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, "out/verification/mobile-native-build");
const env = {
  ...process.env,
  EXPO_NO_DOTENV: "1",
  CI: "1",
  EXPO_PUBLIC_API_BASE: "https://native-check.invalid/api",
};
await mkdir(output, { recursive: true });
await rm(resolve(output, "result.json"), { force: true });
async function expo(args, capture = false) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(
      "pnpm",
      ["--filter", "@lumio/mobile", "exec", "expo", ...args],
      {
        cwd: root,
        env,
        stdio: ["ignore", capture ? "pipe" : "inherit", "inherit"],
      },
    );
    const abort = () => child.kill("SIGTERM");
    process.once("SIGINT", abort);
    process.once("SIGTERM", abort);
    let result = "";
    child.stdout?.on("data", (chunk) => {
      result += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) => {
      process.removeListener("SIGINT", abort);
      process.removeListener("SIGTERM", abort);
      if (code === 0) resolveRun(result);
      else reject(new Error(`Expo ${args[0]} failed (${code})`));
    });
  });
}

const config = JSON.parse(
  await expo(["config", "--type", "introspect", "--json"], true),
);
const iapLinking = {};
for (const platform of ["apple", "android"]) {
  const { stdout } = await promisify(execFile)(
    "pnpm",
    [
      "--filter",
      "@lumio/mobile",
      "exec",
      "expo-modules-autolinking",
      "resolve",
      "--platform",
      platform,
      "--json",
    ],
    { cwd: root, env, maxBuffer: 8 * 1024 * 1024, timeout: 60_000 },
  );
  const autolinking = JSON.parse(stdout);
  const modules = autolinking.modules;
  if (platform === "android")
    assert.ok(
      autolinking.configuration?.buildFromSource?.includes("expo-image-picker"),
      "Android must compile the patched ImagePicker source, not use the unpatched prebuilt AAR",
    );
  const iap = modules.find((entry) => entry.packageName === "expo-iap");
  if (platform === "apple")
    assert.ok(
      iap?.modules?.some((module) => module.class === "ExpoIapModule"),
      "StoreKit module must be linked for iOS",
    );
  else
    assert.equal(
      iap,
      undefined,
      "China Android build must not link Google Play billing",
    );
  const alipay = modules.find((entry) => entry.packageName === "lumio-alipay");
  if (platform === "android")
    assert.ok(
      alipay?.projects?.some((project) =>
        project.modules?.some(
          (module) =>
            module.classifier === "com.lumio.alipay.LumioAlipayModule",
        ),
      ),
      "Android must link the local Alipay SDK bridge",
    );
  else
    assert.equal(
      alipay,
      undefined,
      "iOS must not include the Android Alipay module",
    );
  const appLinks = modules.find(
    (entry) => entry.packageName === "lumio-app-links",
  );
  if (platform === "android") {
    assert.ok(
      appLinks?.projects?.some(
        (project) =>
          project.modules?.some(
            (module) =>
              module.classifier === "com.lumio.applinks.LumioAppLinksModule",
          ) &&
          project.packages?.includes("com.lumio.applinks.LumioAppLinksPackage"),
      ),
      "Android must link both the launch-intent lifecycle listener and its JS bridge",
    );
  } else {
    assert.equal(appLinks, undefined, "Activity link recovery is Android-only");
  }
  iapLinking[platform] = {
    iap: iap ?? null,
    alipay: alipay ?? null,
    appLinks: appLinks ?? null,
  };
}
await writeFile(
  resolve(output, "iap-native-linking.json"),
  JSON.stringify(iapLinking, null, 2) + "\n",
);
const mods = config._internal?.modResults;
const mainActivity =
  mods?.android?.manifest?.manifest?.application?.[0]?.activity?.find(
    (activity) => activity.$?.["android:name"] === ".MainActivity",
  );
assert.equal(
  mainActivity?.$?.["android:launchMode"],
  "singleTask",
  "Activity link recovery relies on MainActivity's singleTask lifecycle",
);
const info = mods?.ios?.infoPlist;
assert.ok(
  info?.NSPhotoLibraryAddUsageDescription?.includes("保存"),
  "Missing iOS save-photo permission message",
);
assert.ok(
  info?.NSPhotoLibraryUsageDescription?.includes("选择"),
  "Missing iOS selected-photo permission message",
);
assert.equal(
  info.NSCameraUsageDescription,
  undefined,
  "Unexpected camera permission",
);
assert.equal(
  info.NSMicrophoneUsageDescription,
  undefined,
  "Unexpected microphone permission",
);
const permissions =
  mods?.android?.manifest?.manifest?.["uses-permission"]?.map((row) => row.$) ??
  [];
const blocked = [
  "CAMERA",
  "RECORD_AUDIO",
  "READ_MEDIA_IMAGES",
  "READ_MEDIA_VIDEO",
  "READ_MEDIA_AUDIO",
  "READ_MEDIA_VISUAL_USER_SELECTED",
  "ACCESS_MEDIA_LOCATION",
  "READ_EXTERNAL_STORAGE",
];
for (const permission of blocked) {
  const rows = permissions.filter(
    (row) => row["android:name"] === `android.permission.${permission}`,
  );
  assert.ok(
    rows.length > 0 && rows.every((row) => row["tools:node"] === "remove"),
    `Unexpected Android permission: ${permission}`,
  );
}
const writePermission = permissions.find(
  (row) => row["android:name"] === "android.permission.WRITE_EXTERNAL_STORAGE",
);
assert.ok(
  writePermission && Number(writePermission["android:maxSdkVersion"]) <= 32,
  "Legacy write permission must be version bounded",
);
await writeFile(
  resolve(output, "permissions.json"),
  JSON.stringify(
    {
      ios: {
        read: info.NSPhotoLibraryUsageDescription,
        add: info.NSPhotoLibraryAddUsageDescription,
      },
      android: permissions,
    },
    null,
    2,
  ) + "\n",
);

const bundleDir = resolve(output, "bundles");
await rm(bundleDir, { recursive: true, force: true });
await expo([
  "export",
  "--platform",
  "ios",
  "--platform",
  "android",
  "--output-dir",
  bundleDir,
  "--dump-assetmap",
]);
const metadata = JSON.parse(
  await readFile(resolve(bundleDir, "metadata.json"), "utf8"),
);
const bundles = [];
for (const platform of ["ios", "android"]) {
  const entry = metadata.fileMetadata?.[platform];
  assert.ok(
    entry?.bundle?.endsWith(".hbc"),
    `${platform} must compile to Hermes bytecode`,
  );
  const filename = resolve(bundleDir, entry.bundle);
  assert.ok(
    !relative(bundleDir, filename).startsWith(".."),
    "Bundle escaped output directory",
  );
  const bundle = await stat(filename);
  assert.ok(bundle.size > 1024, `${platform} bytecode is empty`);
  for (const asset of entry.assets) await stat(resolve(bundleDir, asset.path));
  bundles.push({ platform, bytes: bundle.size, assets: entry.assets.length });
}
// A valid Hermes bundle alone cannot prove the local painting/export HTML was packaged.
const domDirectory = resolve(bundleDir, "www.bundle");
const domHtml = (await readdir(domDirectory)).filter((name) =>
  name.endsWith(".html"),
);
assert.ok(
  domHtml.length >= 2,
  "Painting and export DOM bundles must be packaged",
);
const domBundles = [];
for (const name of domHtml) {
  const html = await readFile(resolve(domDirectory, name), "utf8");
  const sources = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(
    (match) => match[1],
  );
  assert.ok(sources.length > 0, `${name} has no executable local script`);
  for (const source of sources) {
    assert.match(
      source,
      /^\.\/[a-zA-Z0-9._-]+\.js$/,
      "DOM scripts must be local packaged files",
    );
    assert.ok(
      (await stat(resolve(domDirectory, source))).size > 1024,
      "DOM script is empty",
    );
  }
  domBundles.push({ html: name, scripts: sources });
}
await writeFile(
  resolve(output, "result.json"),
  JSON.stringify(
    {
      status: "passed",
      scope:
        "CNG permissions and Hermes bundles only; no native device or store package acceptance",
      bundles,
      domBundles,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "iOS / Android permissions and Hermes bundles passed. Device tests are still required.",
);
