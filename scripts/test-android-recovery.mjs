import { spawn } from "node:child_process";
import { access, mkdir, copyFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const jdk =
  process.env.JAVA_HOME ||
  resolve(root, "out/toolchains/jdk17/amazon-corretto-17.jdk/Contents/Home");
const sdk =
  process.env.ANDROID_HOME || resolve(root, "out/toolchains/android-sdk");
const output = resolve(root, "out/verification/android-picker-recovery");
await access(resolve(jdk, "bin/java"));
await access(resolve(root, "apps/mobile/android/gradlew"));
await mkdir(output, { recursive: true });
await new Promise((resolveRun, reject) => {
  const child = spawn(
    resolve(root, "apps/mobile/android/gradlew"),
    [
      "--project-dir",
      resolve(root, "apps/mobile/android"),
      "-I",
      resolve(root, "tests/native/activity-result-tests.gradle"),
      ":expo-modules-core:testDebugUnitTest",
      "--tests",
      "expo.modules.kotlin.activityresult.LumioActivityResultRecoveryTest",
      ":expo-image-picker:testDebugUnitTest",
      "--tests",
      "expo.modules.imagepicker.LumioImagePickerPendingTest",
      ":expo:testDebugUnitTest",
      "--tests",
      "expo.modules.LumioActivityResultContextTest",
      ":lumio-app-links:testDebugUnitTest",
      "--tests",
      "com.lumio.applinks.*",
      `-PreactNativeArchitectures=${process.env.LUMIO_ANDROID_ABI || (process.arch === "arm64" ? "arm64-v8a" : "x86_64")}`,
      "--no-daemon",
      "--max-workers=2",
      "--console=plain",
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        JAVA_HOME: jdk,
        ANDROID_HOME: sdk,
        ANDROID_USER_HOME:
          process.env.ANDROID_USER_HOME ||
          resolve(root, "out/toolchains/android-user"),
        GRADLE_USER_HOME:
          process.env.GRADLE_USER_HOME ||
          resolve(root, "out/toolchains/gradle"),
        CI: "1",
      },
      stdio: "inherit",
    },
  );
  const stop = () => child.kill("SIGTERM");
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  child.once("error", reject);
  child.once("close", (code) => {
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    if (code === 0) resolveRun();
    else reject(new Error(`Native recovery unit tests failed (${code})`));
  });
});
await copyFile(
  resolve(
    root,
    "apps/mobile/node_modules/expo/android/build/test-results/testDebugUnitTest/TEST-expo.modules.LumioActivityResultContextTest.xml",
  ),
  resolve(output, "activity-context-kotlin-tests.xml"),
);
await copyFile(
  resolve(
    root,
    "apps/mobile/node_modules/expo-modules-core/android/build/test-results/testDebugUnitTest/TEST-expo.modules.kotlin.activityresult.LumioActivityResultRecoveryTest.xml",
  ),
  resolve(output, "kotlin-tests.xml"),
);
await copyFile(
  resolve(
    root,
    "apps/mobile/node_modules/expo-image-picker/android/build/test-results/testDebugUnitTest/TEST-expo.modules.imagepicker.LumioImagePickerPendingTest.xml",
  ),
  resolve(output, "picker-kotlin-tests.xml"),
);
await copyFile(
  resolve(
    root,
    "apps/mobile/modules/lumio-app-links/android/build/test-results/testDebugUnitTest/TEST-com.lumio.applinks.ActivityLinkRegistryTest.xml",
  ),
  resolve(output, "app-links-kotlin-tests.xml"),
);
await copyFile(
  resolve(
    root,
    "apps/mobile/modules/lumio-app-links/android/build/test-results/testDebugUnitTest/TEST-com.lumio.applinks.SavedRouteStateTest.xml",
  ),
  resolve(output, "saved-route-kotlin-tests.xml"),
);
