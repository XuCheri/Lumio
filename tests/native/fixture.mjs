import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const requireApi = createRequire(resolve(root, "services/api/package.json"));
const sharp = requireApi("sharp");
const { createProfileFixture } = requireApi(
  "./dist/testing/profile-fixture.js",
);
const { compileFlow, AuthUser } = requireApi("@lumio/shared");

// The existing fixture rejects every database except an explicit lumio_test* database.
export async function createNativeFixture(apiBase, output) {
  assert.equal(new URL(apiBase).hostname, "127.0.0.1");
  const accounts = [];
  try {
    accounts.push(await createProfileFixture("Native author"));
    accounts.push(await createProfileFixture("Native viewer"));
    for (const account of accounts) AuthUser.parse(account.user);
    const [a, b] = accounts;
    const response = await fetch(`${apiBase}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phone: a.user.phone, password: a.password }),
    });
    assert.equal(response.status, 201, "Native fixture login failed");
    const { accessToken } = await response.json();
    assert.equal(typeof accessToken, "string");
    const flow = compileFlow(
      { schemaVersion: 1, canvas: {}, layers: [] },
      {
        id: "native-fixture",
        title: "Native image",
        sellerId: "fixture",
        sellerName: "fixture",
        coverUrl: "",
      },
    );
    const base = flow.doc.layers[0];
    flow.doc.layers.push({
      ...base,
      id: "native-red-watermark",
      locked: false,
      content: { kind: "shape", shape: "rect", fill: "#ff0000" },
      transform: {
        ...base.transform,
        parentAnchor: { x: 0.5, y: 0.5 },
        selfAnchor: { x: 0.5, y: 0.5 },
        sizeMode: "shorter_edge",
        sizeRatio: 0.5,
      },
    });
    const title = `Native-${randomUUID().slice(0, 8)}`;
    const saved = await fetch(
      `${apiBase}/me/watermark/drafts/${randomUUID()}`,
      {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          requestId: randomUUID(),
          revision: 0,
          title,
          status: "draft",
          recipe: {
            editorVersion: "1",
            doc: flow.doc,
            slots: flow.slots,
            standardTestSizes: [],
            canvasSize: null,
          },
        }),
      },
    );
    assert.equal(saved.status, 200, "Native fixture draft save failed");
    const draft = await saved.json();
    const inputPath = resolve(output, "native-input.jpg");
    await sharp({
      create: { width: 3000, height: 2000, channels: 3, background: "#224466" },
    })
      .jpeg({ quality: 95 })
      .toFile(inputPath);
    return {
      data: {
        apiBase,
        inputPath,
        draftId: draft.id,
        title,
        a: { phone: a.user.phone, password: a.password },
        b: { phone: b.user.phone, password: b.password },
      },
      async verifySavedImage(filename) {
        const jobsResponse = await fetch(`${apiBase}/me/watermark/renders`, {
          headers: { authorization: `Bearer ${accessToken}` },
        });
        assert.equal(jobsResponse.status, 200);
        const { items } = await jobsResponse.json();
        const jobs = items.filter((job) => job.draftId === draft.id);
        assert.equal(
          jobs.length,
          1,
          "The native journey must create exactly one render job",
        );
        const job = jobs[0];
        assert.equal(job.status, "succeeded");
        assert.equal(job.width, 2560);
        assert.equal(job.height, 1707);
        const remote = await fetch(
          `${apiBase}/me/watermark/renders/${job.id}/content`,
          {
            headers: { authorization: `Bearer ${accessToken}` },
          },
        );
        assert.equal(remote.status, 200);
        const remoteBytes = Buffer.from(await remote.arrayBuffer());
        const { readFile } = await import("node:fs/promises");
        const localBytes = await readFile(filename);
        assert.deepEqual(
          localBytes,
          remoteBytes,
          "Gallery file differs from the private Worker result",
        );
        const { data, info } = await sharp(localBytes)
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        assert.equal(info.width, 2560);
        assert.equal(info.height, 1707);
        const center =
          (Math.floor(info.height / 2) * info.width +
            Math.floor(info.width / 2)) *
          info.channels;
        assert.ok(
          data[center] > 245 && data[center + 1] < 10 && data[center + 2] < 10,
          "Actual watermark pixels are missing",
        );
        assert.ok(
          data[0] < 60 && data[2] > 80,
          "Original image background is missing",
        );
        const evidence = {
          jobId: job.id,
          draftId: draft.id,
          width: info.width,
          height: info.height,
          bytes: localBytes.length,
          identicalToWorker: true,
          watermarkPixelsVerified: true,
        };
        await writeFile(
          resolve(output, "saved-image-verification.json"),
          JSON.stringify(evidence, null, 2) + "\n",
        );
        return evidence;
      },
      async cleanup() {
        for (const account of accounts.reverse()) await account.cleanup();
      },
    };
  } catch (error) {
    for (const account of accounts.reverse()) await account.cleanup();
    throw error;
  }
}
