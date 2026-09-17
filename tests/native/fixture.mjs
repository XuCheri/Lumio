import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";
import { createNativeObserver } from "./observer.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const requireApi = createRequire(resolve(root, "services/api/package.json"));
const sharp = requireApi("sharp");
const { PrismaClient } = requireApi("@prisma/client");
const { requireTestDatabaseUrl } = requireApi("./dist/testing/postgres.js");
const { createProfileFixture } = requireApi(
  "./dist/testing/profile-fixture.js",
);
const { compileFlow, AuthUser } = requireApi("@lumio/shared");

// The existing fixture rejects every database except an explicit lumio_test* database.
export async function createNativeFixture(apiBase, output, options = {}) {
  assert.equal(new URL(apiBase).hostname, "127.0.0.1");
  const accounts = [];
  let productTrial;
  let productPrisma;
  async function cleanupProductTrial() {
    try {
      await productTrial?.cleanup();
    } finally {
      await productPrisma?.$disconnect();
    }
  }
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
    const session = await response.json();
    assert.ok(
      session.user?.id === a.user.id && session.user.phone === a.user.phone,
      "Native fixture login identity mismatch",
    );
    const { accessToken } = session;
    assert.ok(typeof accessToken === "string" && accessToken.length > 0);
    const observer = createNativeObserver({
      apiBase,
      owner: { id: a.user.id, phone: a.user.phone, password: a.password },
      accessToken,
    });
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
    const paintTitle = `Paint-${randomUUID().slice(0, 8)}`;
    const paintAuthorPath = resolve(output, "paint-author.png");
    const paintBuyerPath = resolve(output, "paint-buyer.png");
    async function halves(path, width, height, left, right) {
      await sharp({ create: { width, height, channels: 4, background: left } })
        .composite([
          {
            input: await sharp({
              create: {
                width: width / 2,
                height,
                channels: 4,
                background: right,
              },
            })
              .png()
              .toBuffer(),
            left: width / 2,
            top: 0,
          },
        ])
        .png()
        .toFile(path);
    }
    await halves(paintAuthorPath, 600, 400, "#ff0000", "#0000ff");
    await halves(paintBuyerPath, 400, 600, "#00ff00", "#ffff00");
    const inputsTitle = `Inputs-${randomUUID().slice(0, 8)}`;
    const inputsAuthorPath = resolve(output, "inputs-author.png");
    const inputsBuyerPath = resolve(output, "inputs-buyer.png");
    const inputsBasePath = resolve(output, "inputs-base.png");
    const profileAvatarPath = resolve(output, "profile-avatar.png");
    await sharp({
      create: { width: 1200, height: 800, channels: 3, background: "#224466" },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: 400,
              height: 800,
              channels: 3,
              background: "#22cc44",
            },
          })
            .png()
            .toBuffer(),
          left: 400,
          top: 0,
        },
      ])
      .png()
      .toFile(profileAvatarPath);
    for (const [path, color, width, height] of [
      [inputsAuthorPath, "#ff0000", 48, 32],
      [inputsBuyerPath, "#00ff00", 48, 32],
      [inputsBasePath, "#222222", 160, 240],
    ])
      await sharp({ create: { width, height, channels: 4, background: color } })
        .png()
        .toFile(path);
    let productTrialData;
    if (options.productTrial) {
      const { createOwnWatermarkProductFixture } = requireApi(
        "./dist/testing/own-watermark-product-fixture.js",
      );
      productPrisma = new PrismaClient({
        datasources: {
          db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
        },
      });
      productTrial = await createOwnWatermarkProductFixture(
        productPrisma,
        a.user.id,
      );
      const text = productTrial.v1Recipe.slots.find(
        (slot) => slot.id === productTrial.slots.text,
      );
      const logo = productTrial.v1Recipe.slots.find(
        (slot) => slot.id === productTrial.slots.logo,
      );
      assert.ok(text?.required && logo?.required);
      productTrialData = {
        productId: productTrial.productId,
        versionId: productTrial.versionId,
        title: productTrial.title,
        versionTitle: productTrial.versionTitle,
        textLabel: text.label,
        logoLabel: logo.label,
        replacementText: "NativeProductOwner",
      };
    }
    return {
      data: {
        apiBase,
        inputPath,
        draftId: draft.id,
        title,
        paintTitle,
        paintAuthorPath,
        paintBuyerPath,
        inputsTitle,
        inputsAuthorPath,
        inputsBuyerPath,
        inputsBasePath,
        profileAvatarPath,
        productTrial: productTrialData,
        observerToken: accessToken,
        a: { id: a.user.id, phone: a.user.phone, password: a.password },
        b: { phone: b.user.phone, password: b.password },
      },
      async verifyNoPayment() {
        const prisma = new PrismaClient({
          datasources: {
            db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
          },
        });
        try {
          for (const account of accounts) {
            const userId = account.user.id;
            assert.equal(
              (await prisma.wallet.findUniqueOrThrow({ where: { userId } }))
                .diamonds,
              0,
              "An unavailable payment channel must not grant diamonds",
            );
            assert.equal(
              await prisma.order.count({ where: { userId } }),
              0,
              "An unavailable payment channel must not create orders",
            );
            assert.equal(
              await prisma.ledgerEntry.count({ where: { userId } }),
              0,
              "An unavailable payment channel must not create ledger entries",
            );
          }
          return {
            accounts: accounts.length,
            orders: 0,
            ledgerEntries: 0,
            diamonds: 0,
          };
        } finally {
          await prisma.$disconnect();
        }
      },
      async verifyProfile() {
        const { readFile } = await import("node:fs/promises");
        const observation = JSON.parse(
          await readFile(resolve(output, "profile-observation.json"), "utf8"),
        );
        assert.equal(observation.saved.nickname, "Native profile");
        assert.equal(observation.saved.bio, "Native signature");
        assert.match(
          observation.saved.avatarUrl,
          /^\/api\/profile\/avatars\/[0-9a-f-]{36}$/,
        );
        const bytes = await readFile(resolve(output, "profile-avatar.webp"));
        const meta = await sharp(bytes).metadata();
        assert.equal(meta.format, "webp");
        assert.equal(meta.width, 512);
        assert.equal(meta.height, 512);
        assert.equal(meta.exif, undefined);
        const { data, info } = await sharp(bytes)
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        const center = (256 * info.width + 256) * info.channels;
        assert.ok(
          data[center] < 50 && data[center + 1] > 190 && data[center + 2] < 85,
          "Avatar lost the selected image's green center",
        );
        assert.ok(
          data[0] < 50 && data[1] > 50 && data[1] < 85 && data[2] > 85,
          "Avatar lost the selected image's blue edge",
        );
        const current = await a.readUser();
        assert.equal(current.nickname, "Native profile");
        assert.equal(current.bio, "Native signature");
        assert.equal(
          current.avatarUrl,
          null,
          "Clearing the avatar must persist on the server",
        );
        assert.equal(
          (await b.readUser()).bio,
          null,
          "A different account must not inherit the signature",
        );
        assert.equal(
          (await b.readUser()).avatarUrl,
          null,
          "A different account must not inherit the avatar",
        );
        const revoked = await fetch(
          new URL(observation.saved.avatarUrl, apiBase),
        );
        assert.equal(
          revoked.status,
          404,
          "Cleared avatar must no longer be publicly served",
        );
        return {
          width: meta.width,
          height: meta.height,
          format: meta.format,
          bytes: bytes.length,
          selectedImagePixelsVerified: true,
          cloudSignaturePersisted: true,
          publicAfterClear: revoked.status,
          otherAccountUnchanged: true,
        };
      },
      async verifySavedImage(filename) {
        const jobsResponse = await observer.get("/me/watermark/renders");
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
        const remote = await observer.get(
          `/me/watermark/renders/${job.id}/content`,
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
        try {
          await cleanupProductTrial();
        } finally {
          for (const account of accounts.reverse()) await account.cleanup();
        }
      },
      async verifyProductTrialImage() {
        assert.ok(productTrial && productPrisma && productTrialData);
        const response = await observer.get("/me/watermark/renders");
        const jobs = (await response.json()).items.filter(
          (job) => job.sourceProduct?.id === productTrial.productId,
        );
        assert.equal(
          jobs.length,
          1,
          "The UI must submit exactly one product trial",
        );
        const summary = jobs[0];
        assert.equal(summary.status, "succeeded");
        assert.equal(summary.draftId, productTrial.draftId);
        assert.equal(summary.draftRevision, 1);
        assert.equal(summary.title, productTrial.versionTitle);
        assert.deepEqual(summary.sourceProduct, {
          id: productTrial.productId,
          versionId: productTrial.versionId,
          version: 1,
          title: productTrial.versionTitle,
        });
        const job = await productPrisma.watermarkRenderJob.findFirstOrThrow({
          where: { id: summary.id, userId: a.user.id },
          select: {
            status: true,
            productVersionId: true,
            sourceRevisionId: true,
            slotValues: true,
            source: { select: { revision: true, recipe: true } },
          },
        });
        assert.equal(job.status, "succeeded");
        assert.equal(job.productVersionId, productTrial.versionId);
        assert.equal(job.sourceRevisionId, productTrial.sourceRevisionId);
        assert.equal(job.source.revision, 1);
        assert.deepEqual(job.source.recipe, productTrial.v1Recipe);
        assert.equal(
          job.slotValues[productTrial.slots.text],
          productTrialData.replacementText,
          "Product trial did not persist the text entered through native controls",
        );
        assert.match(
          job.slotValues[productTrial.slots.logo],
          /^wm-asset:[0-9a-f-]{36}$/,
          "Product trial must persist the uploaded private LOGO reference",
        );
        const currentDraft =
          await productPrisma.watermarkDraft.findUniqueOrThrow({
            where: { id: productTrial.draftId },
            select: { revision: true, recipe: true },
          });
        assert.equal(currentDraft.revision, 2);
        assert.deepEqual(currentDraft.recipe, productTrial.v2Recipe);
        const version =
          await productPrisma.watermarkProductVersion.findUniqueOrThrow({
            where: { id: productTrial.versionId },
            select: { sourceRevisionId: true, version: true },
          });
        assert.equal(version.sourceRevisionId, productTrial.sourceRevisionId);
        assert.equal(version.version, 1);
        const remote = await observer.get(
          `/me/watermark/renders/${summary.id}/content`,
        );
        const { readFile } = await import("node:fs/promises");
        const gallery = await readFile(
          resolve(output, "product-trial-result.png"),
        );
        assert.deepEqual(
          gallery,
          Buffer.from(await remote.arrayBuffer()),
          "Product trial gallery file differs from its private Worker result",
        );
        const { data, info } = await sharp(gallery)
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        assert.equal(info.width, 160);
        assert.equal(info.height, 240);
        assert.equal(info.channels, 3);
        const pixel = (x, y) => [
          ...data.subarray(
            (y * info.width + x) * 3,
            (y * info.width + x) * 3 + 3,
          ),
        ];
        assert.deepEqual(
          pixel(40, 60),
          [255, 0, 0],
          "Actual output used the changed blue draft instead of the fixed red product version",
        );
        assert.deepEqual(
          pixel(120, 60),
          [0, 255, 0],
          "The native selected replacement LOGO is absent from the product PNG",
        );
        assert.deepEqual(
          pixel(0, 0),
          [34, 34, 34],
          "The native selected base image is absent from the product PNG",
        );
        const result = {
          jobId: summary.id,
          productId: productTrial.productId,
          versionId: productTrial.versionId,
          productVersion: 1,
          sourceRevisionId: job.sourceRevisionId,
          sourceDraftRevision: 1,
          currentDraftRevision: 2,
          currentDraftUnchanged: true,
          fixedVersionUnchanged: true,
          replacementText: productTrialData.replacementText,
          textScope:
            "Persisted UI-entered text; text glyph pixels not verified",
          width: info.width,
          height: info.height,
          fixedRedVersionPixels: pixel(40, 60),
          replacementLogoPixels: pixel(120, 60),
          baseImagePixels: pixel(0, 0),
          identicalToWorker: true,
        };
        await writeFile(
          resolve(output, "product-trial-image-verification.json"),
          JSON.stringify(result, null, 2) + "\n",
        );
        return result;
      },
      async verifyInputImage() {
        const response = await observer.get("/me/watermark/renders");
        assert.equal(response.status, 200);
        const jobs = (await response.json()).items.filter(
          (job) => job.title === inputsTitle,
        );
        assert.equal(jobs.length, 1);
        assert.equal(jobs[0].status, "succeeded");
        const prisma = new PrismaClient({
          datasources: {
            db: { url: requireTestDatabaseUrl(process.env.TEST_DATABASE_URL) },
          },
        });
        let persistedTextInputs;
        try {
          const job = await prisma.watermarkRenderJob.findFirstOrThrow({
            where: { id: jobs[0].id, userId: a.user.id },
            select: {
              status: true,
              sourceRevisionId: true,
              slotValues: true,
              source: {
                select: { draftId: true, revision: true, recipe: true },
              },
            },
          });
          assert.equal(job.status, "succeeded");
          assert.equal(job.source.draftId, jobs[0].draftId);
          assert.equal(job.source.revision, jobs[0].draftRevision);
          const recipe = job.source.recipe;
          const textSlots = recipe.slots.filter(
            (slot) => slot.kind === "text" && slot.label === "YourName",
          );
          assert.equal(
            textSlots.length,
            1,
            "The job must bind one YourName text input",
          );
          const slot = textSlots[0];
          assert.equal(slot.required, true);
          assert.equal(
            job.slotValues[slot.id],
            "NativeOwner",
            "The successful job did not persist the entered replacement text",
          );
          const tiled = recipe.doc.layers.filter(
            (layer) =>
              layer.content?.kind === "tile" &&
              layer.content.unit.kind === "text" &&
              layer.content.unit.textSlotId === slot.id,
          );
          assert.equal(
            tiled.length,
            1,
            "The job's tiled text lost its YourName binding",
          );
          const fixed = recipe.doc.layers.filter(
            (layer) =>
              layer.content?.kind === "text" &&
              layer.content.text === "FixedMaker",
          );
          assert.equal(
            fixed.length,
            1,
            "The job lost the fixed author signature",
          );
          assert.ok(
            !fixed[0].content.textSlotId,
            "The author signature became replaceable",
          );
          persistedTextInputs = {
            scope:
              "Persisted successful-job inputs and source recipe; text pixels not verified",
            sourceRevisionId: job.sourceRevisionId,
            draftRevision: job.source.revision,
            replacementText: {
              slotId: slot.id,
              label: slot.label,
              required: slot.required,
              value: job.slotValues[slot.id],
              tiledLayerId: tiled[0].id,
            },
            fixedSignature: {
              layerId: fixed[0].id,
              text: fixed[0].content.text,
              replaceable: false,
            },
          };
        } finally {
          await prisma.$disconnect();
        }
        const remote = await observer.get(
          `/me/watermark/renders/${jobs[0].id}/content`,
        );
        assert.equal(remote.status, 200);
        const { readFile } = await import("node:fs/promises");
        const bytes = await readFile(
          resolve(output, "inputs-worker-result.png"),
        );
        assert.deepEqual(bytes, Buffer.from(await remote.arrayBuffer()));
        const { data, info } = await sharp(bytes)
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        assert.equal(info.width, 160);
        assert.equal(info.height, 240);
        let green = 0,
          red = 0;
        for (let i = 0; i < data.length; i += 3) {
          if (data[i] < 20 && data[i + 1] > 230 && data[i + 2] < 20) green++;
          if (data[i] > 230 && data[i + 1] < 20 && data[i + 2] < 20) red++;
        }
        assert.ok(
          green > 1000,
          "The user-selected green logo is absent from the actual PNG",
        );
        assert.equal(red, 0, "The original red logo remains in the actual PNG");
        const result = {
          title: inputsTitle,
          jobId: jobs[0].id,
          draftId: jobs[0].draftId,
          width: info.width,
          height: info.height,
          greenPixels: green,
          originalRedPixels: red,
          identicalToWorker: true,
          persistedTextInputs,
        };
        await writeFile(
          resolve(output, "inputs-image-verification.json"),
          JSON.stringify(result, null, 2) + "\n",
        );
        return result;
      },
      async verifyPaintImages() {
        const { readFile } = await import("node:fs/promises");
        async function image(name, width, height, buyer) {
          const bytes = await readFile(resolve(output, name));
          const { data, info } = await sharp(bytes)
            .removeAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          assert.equal(info.width, width);
          assert.equal(info.height, height);
          const pixel = (x, y) => [
            ...data.subarray((y * width + x) * 3, (y * width + x) * 3 + 3),
          ];
          assert.deepEqual(
            pixel(Math.floor(width * 0.35), Math.floor(height * 0.25)),
            [255, 107, 107],
            "Real native brush pixels missing",
          );
          const edge = pixel(width / 2 - 1, Math.floor(height * 0.65));
          assert.ok(edge[0] > 30 && edge[0] < 225, "The paint blur is absent");
          if (buyer) {
            assert.deepEqual(
              edge.slice(1),
              [255, 0],
              "Blur contains old author pixels",
            );
            assert.deepEqual(pixel(width / 2 - 1, 10), [0, 255, 0]);
          } else {
            assert.equal(edge[1], 0);
            assert.ok(edge[2] > 30);
          }
          return bytes;
        }
        await image("paint-author-export.png", 600, 400, false);
        await image("paint-buyer-export.png", 400, 600, true);
        const gallery = await image("paint-worker-result.png", 400, 600, true);
        const jobsResponse = await observer.get("/me/watermark/renders");
        assert.equal(jobsResponse.status, 200);
        const jobs = (await jobsResponse.json()).items.filter(
          (row) => row.title === paintTitle,
        );
        assert.equal(jobs.length, 1);
        assert.equal(jobs[0].status, "succeeded");
        const remote = await observer.get(
          `/me/watermark/renders/${jobs[0].id}/content`,
        );
        assert.equal(remote.status, 200);
        assert.deepEqual(gallery, Buffer.from(await remote.arrayBuffer()));
        const result = {
          title: paintTitle,
          draftId: jobs[0].draftId,
          jobId: jobs[0].id,
          directNativeExportsVerified: 2,
          buyerWidth: 400,
          buyerHeight: 600,
          blurUsesNewImage: true,
          brushPixelsVerified: true,
          galleryIdenticalToWorker: true,
        };
        await writeFile(
          resolve(output, "paint-image-verification.json"),
          JSON.stringify(result, null, 2) + "\n",
        );
        return result;
      },
    };
  } catch (error) {
    try {
      await cleanupProductTrial();
    } finally {
      for (const account of accounts.reverse()) await account.cleanup();
    }
    throw error;
  }
}
