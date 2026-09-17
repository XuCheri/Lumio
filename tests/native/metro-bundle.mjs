import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Ask the installed Expo CLI for its entry and transform options. Do not guess
// expo-router's pnpm path or reconstruct a bundle URL in this test runner.
export async function prepareAndroidBundle({ metroUrl, request = fetch }) {
  const base = new URL(metroUrl);
  assert.ok(
    base.protocol === "http:" &&
      ["127.0.0.1", "localhost"].includes(base.hostname) &&
      base.pathname === "/" &&
      !base.username &&
      !base.password &&
      !base.search &&
      !base.hash,
    "Android bundle preparation requires a local Metro root URL",
  );
  const started = Date.now();
  const signal = AbortSignal.timeout(120_000);
  const manifestResponse = await request(base.href, {
    headers: { accept: "application/expo+json", "expo-platform": "android" },
    redirect: "error",
    signal,
  });
  assert.equal(manifestResponse.status, 200, "Expo Android manifest failed");
  assert.match(
    manifestResponse.headers.get("content-type") || "",
    /^application\/(?:expo\+json|json)(?:;|$)/i,
    "Expo Android manifest is not JSON",
  );
  const manifest = await manifestResponse.json();
  assert.equal(
    manifest?.launchAsset?.contentType,
    "application/javascript",
    "Expo Android manifest has no JavaScript launch asset",
  );
  assert.equal(typeof manifest.launchAsset.url, "string");
  const bundle = new URL(manifest.launchAsset.url);
  assert.ok(
    bundle.origin === base.origin &&
      !bundle.username &&
      !bundle.password &&
      !bundle.hash &&
      bundle.pathname.endsWith(".bundle") &&
      bundle.searchParams.getAll("platform").length === 1 &&
      bundle.searchParams.get("platform") === "android" &&
      bundle.searchParams.get("dev") === "true",
    "Expo launch asset must be the same-origin Android development bundle",
  );
  const response = await request(bundle.href, {
    headers: { accept: "application/javascript" },
    redirect: "error",
    signal,
  });
  assert.equal(response.status, 200, "Metro Android bundle compilation failed");
  assert.match(
    response.headers.get("content-type") || "",
    /^(?:application|text)\/javascript(?:;|$)/i,
    "Metro Android bundle is not JavaScript",
  );
  assert.ok(response.body, "Metro Android bundle is empty");
  const hash = createHash("sha256");
  let bytes = 0;
  // Consume the full response so a streaming compilation failure cannot appear
  // ready, without retaining the potentially large development bundle in RAM.
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    hash.update(chunk);
  }
  assert.ok(bytes > 0, "Metro Android bundle is empty");
  return {
    manifestUrl: base.href,
    bundleUrl: bundle.href,
    bytes,
    sha256: hash.digest("hex"),
    elapsedMs: Date.now() - started,
  };
}
