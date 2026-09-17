import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { prepareAndroidBundle } from "../native/metro-bundle.mjs";

const metroUrl = "http://127.0.0.1:8081/";
const bundleUrl = `${metroUrl}node_modules/example/entry.bundle?platform=android&dev=true&lazy=true&transform.engine=hermes&transform.routerRoot=src%2Fapp`;
function manifest(url = bundleUrl, options = {}) {
  return new Response(
    JSON.stringify({
      launchAsset: { contentType: "application/javascript", url },
    }),
    { headers: { "content-type": "application/expo+json" }, ...options },
  );
}
const bundle = (body = "console.log('compiled');", options = {}) =>
  new Response(body, {
    headers: { "content-type": "application/javascript; charset=UTF-8" },
    ...options,
  });
function setup(...responses) {
  const calls = [];
  const request = async (url, options) => {
    calls.push({ url, ...options });
    const response = responses.shift();
    if (response instanceof Error) throw response;
    assert.ok(response, "Unexpected extra compilation request");
    return response;
  };
  return { calls, prepare: () => prepareAndroidBundle({ metroUrl, request }) };
}

test("Android precompile requests Expo manifest and consumes its exact launch asset", async () => {
  const content = "console.log('compiled');";
  const { prepare, calls } = setup(manifest(), bundle(content));
  const result = await prepare();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, metroUrl);
  assert.deepEqual(calls[0].headers, {
    accept: "application/expo+json",
    "expo-platform": "android",
  });
  assert.equal(calls[1].url, bundleUrl);
  assert.ok(calls.every((call) => call.redirect === "error"));
  assert.equal(result.bytes, Buffer.byteLength(content));
  assert.equal(
    result.sha256,
    createHash("sha256").update(content).digest("hex"),
  );
  assert.equal(result.bundleUrl, bundleUrl);
});

test("Android precompile rejects nonlocal Metro before making a request", async () => {
  for (const url of ["https://example.com/", "http://127.0.0.1:8081/other"]) {
    await assert.rejects(
      prepareAndroidBundle({
        metroUrl: url,
        request: () => assert.fail("Must not request untrusted Metro"),
      }),
      /local Metro root/,
    );
  }
});

test("Android precompile rejects nonmatching or unsafe launch assets before requesting them", async () => {
  for (const url of [
    bundleUrl.replace("127.0.0.1", "example.com"),
    bundleUrl.replace(":8081", ":3411"),
    bundleUrl.replace("http:", "https:"),
    bundleUrl.replace("127.0.0.1", "user:password@127.0.0.1"),
    bundleUrl.replace("platform=android", "platform=ios"),
    `${bundleUrl}&platform=ios`,
    bundleUrl.replace("dev=true", "dev=false"),
    `${bundleUrl}#fragment`,
  ]) {
    const { prepare, calls } = setup(manifest(url));
    await assert.rejects(prepare(), /same-origin Android development bundle/);
    assert.equal(calls.length, 1);
  }
});

test("Android precompile stops on failed, malformed or HTML manifest responses", async () => {
  for (const response of [
    manifest(bundleUrl, { status: 500 }),
    new Response("<html>Error</html>", {
      headers: { "content-type": "text/html" },
    }),
    new Response("{broken", {
      headers: { "content-type": "application/json" },
    }),
    new Response("{}", { headers: { "content-type": "application/json" } }),
  ]) {
    const { prepare, calls } = setup(response);
    await assert.rejects(prepare());
    assert.equal(calls.length, 1);
  }
});

test("Android precompile rejects Metro compiler errors and non-JavaScript bodies", async () => {
  for (const response of [
    bundle("compile error", { status: 500 }),
    new Response('{"type":"TransformError"}', {
      headers: { "content-type": "application/json" },
    }),
    new Response("<html>Error</html>", {
      headers: { "content-type": "text/html" },
    }),
    bundle(""),
  ]) {
    const { prepare, calls } = setup(manifest(), response);
    await assert.rejects(prepare());
    assert.equal(calls.length, 2);
  }
});

test("Android precompile never reports a truncated stream as ready", async () => {
  let reads = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (reads++ === 0)
        controller.enqueue(new TextEncoder().encode("partial"));
      else controller.error(new Error("Compiler connection lost"));
    },
  });
  const { prepare } = setup(manifest(), bundle(stream));
  await assert.rejects(prepare(), /Compiler connection lost/);
});

test("Android precompile preserves network and redirect failures without retry", async () => {
  for (const responses of [
    [new Error("fetch failed")],
    [manifest(), new Error("redirect rejected")],
  ]) {
    const count = responses.length;
    const { prepare, calls } = setup(...responses);
    await assert.rejects(prepare(), /fetch failed|redirect rejected/);
    assert.equal(calls.length, count);
  }
});
