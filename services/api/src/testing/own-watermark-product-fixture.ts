import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { Prisma, type PrismaClient } from "@prisma/client";
import { compileFlow, WatermarkRecipe } from "@lumio/shared";
import { requireTestDatabaseUrl } from "./postgres";

export const PRODUCT_TRIAL_SLOTS = {
  text: "trial-text",
  logo: "trial-logo",
} as const;
export function productTrialRecipe(color = "#ff0000"): WatermarkRecipe {
  const flow = compileFlow(
    { schemaVersion: 1, canvas: {}, layers: [] },
    {
      id: "product-trial",
      title: "固定版本试运行",
      sellerId: "test",
      sellerName: "test",
      coverUrl: "",
    },
  );
  const base = flow.doc.layers[0]!;
  const at = (x: number, y: number, size: number) => ({
    ...base.transform,
    parentAnchor: { x, y },
    selfAnchor: { x: 0.5, y: 0.5 },
    sizeMode: "shorter_edge" as const,
    sizeRatio: size,
  });
  flow.doc.layers.push(
    {
      ...base,
      id: "version-mark",
      name: "固定版本标记",
      locked: false,
      content: { kind: "shape", shape: "rect", fill: color },
      transform: at(0.25, 0.25, 0.25),
    },
    {
      ...base,
      id: "input-logo",
      name: "试运行LOGO",
      locked: false,
      content: {
        kind: "image",
        assetSlotId: PRODUCT_TRIAL_SLOTS.logo,
        aspectRatio: 1.5,
      },
      transform: at(0.75, 0.25, 0.25),
    },
    {
      ...base,
      id: "input-text",
      name: "试运行文字",
      locked: false,
      content: {
        kind: "text",
        text: "",
        textSlotId: PRODUCT_TRIAL_SLOTS.text,
        fontId: "sans",
        fontSizeRatio: 0.06,
        color: "#ffffff",
        letterSpacing: 0,
      },
      transform: at(0.5, 0.75, 0.75),
    },
  );
  return WatermarkRecipe.parse({
    editorVersion: "1",
    doc: flow.doc,
    slots: [
      ...flow.slots,
      {
        id: PRODUCT_TRIAL_SLOTS.text,
        kind: "text",
        label: "试运行文字",
        required: true,
      },
      {
        id: PRODUCT_TRIAL_SLOTS.logo,
        kind: "logoImage",
        label: "试运行LOGO",
        required: true,
      },
    ],
    standardTestSizes: [{ w: 160, h: 240, label: "竖图" }],
    canvasSize: null,
  });
}

/** Synthetic fixed v1 / changed v2 content for isolated HTTP, H5 and native runs. */
export async function createOwnWatermarkProductFixture(
  prisma: PrismaClient,
  ownerId: string,
) {
  const expected = new URL(
    requireTestDatabaseUrl(process.env.TEST_DATABASE_URL),
  ).pathname.slice(1);
  const databases = await prisma.$queryRaw<
    { name: string }[]
  >`SELECT current_database() AS name`;
  if (databases[0]?.name !== expected)
    throw new Error("Fixture requires the explicit isolated test database");
  const draftId = randomUUID(),
    productId = randomUUID(),
    versionId = randomUUID();
  const sourceRevisionId = randomUUID(),
    currentRevisionId = randomUUID(),
    reviewId = randomUUID();
  const title = `固定版本试运行 ${productId.slice(0, 6)}`;
  const v1Recipe = productTrialRecipe(),
    v2Recipe = productTrialRecipe("#0000ff");
  const json = (value: unknown) =>
    JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  await prisma.$transaction(async (tx) => {
    await tx.watermarkDraft.create({
      data: {
        id: draftId,
        userId: ownerId,
        title,
        revision: 2,
        recipe: json(v2Recipe),
        layerCount: v2Recipe.doc.layers.length,
      },
    });
    for (const [id, revision, recipe] of [
      [sourceRevisionId, 1, v1Recipe],
      [currentRevisionId, 2, v2Recipe],
    ] as const)
      await tx.watermarkDraftRevision.create({
        data: {
          id,
          draftId,
          userId: ownerId,
          revision,
          requestId: randomUUID(),
          requestHash: `synthetic-product-trial-${revision}`,
          title: revision === 1 ? title : `${title} 新草稿`,
          status: "draft",
          recipe: json(recipe),
        },
      });
    await tx.watermarkReview.create({
      data: {
        id: reviewId,
        userId: ownerId,
        sourceRevisionId,
        description: "合成固定版本验证",
        requestHash: "synthetic-product-trial-review",
        status: "approved",
        decidedAt: new Date(),
      },
    });
    await tx.watermarkProduct.create({
      data: {
        id: productId,
        draftId,
        userId: ownerId,
        title,
        description: "仅供作者私有试运行",
      },
    });
    await tx.watermarkProductVersion.create({
      data: {
        id: versionId,
        productId,
        reviewId,
        userId: ownerId,
        sourceRevisionId,
        version: 1,
        title,
        description: "固定红色版本，草稿已经修改为蓝色",
      },
    });
  });
  return {
    productId,
    versionId,
    version: 1,
    title,
    versionTitle: title,
    draftId,
    sourceRevisionId,
    currentRevisionId,
    reviewId,
    slots: PRODUCT_TRIAL_SLOTS,
    v1Recipe,
    v2Recipe,
    async addVersion(recipe: WatermarkRecipe = v2Recipe) {
      return prisma.$transaction(async (tx) => {
        const current = await tx.watermarkDraft.findUniqueOrThrow({
          where: { id: draftId },
        });
        const currentSource = await tx.watermarkDraftRevision.findUniqueOrThrow(
          {
            where: {
              draftId_revision: { draftId, revision: current.revision },
            },
          },
        );
        const reviewed = await tx.watermarkReview.findUnique({
          where: { sourceRevisionId: currentSource.id },
        });
        const next =
          (await tx.watermarkProductVersion.count({ where: { productId } })) +
          1;
        const versionTitle = `${title} 版本 ${next}`;
        let source = currentSource;
        if (reviewed || !isDeepStrictEqual(current.recipe, recipe)) {
          source = await tx.watermarkDraftRevision.create({
            data: {
              id: randomUUID(),
              draftId,
              userId: ownerId,
              revision: current.revision + 1,
              requestId: randomUUID(),
              requestHash: `synthetic-product-trial-${next}`,
              title: versionTitle,
              status: "draft",
              recipe: json(recipe),
            },
          });
          await tx.watermarkDraft.update({
            where: { id: draftId },
            data: {
              revision: source.revision,
              recipe: json(recipe),
              title: versionTitle,
              layerCount: recipe.doc.layers.length,
            },
          });
        }
        const review = await tx.watermarkReview.create({
          data: {
            id: randomUUID(),
            userId: ownerId,
            sourceRevisionId: source.id,
            description: "合成固定版本验证",
            requestHash: `synthetic-product-trial-review-${next}`,
            status: "approved",
            decidedAt: new Date(),
          },
        });
        const version = await tx.watermarkProductVersion.create({
          data: {
            id: randomUUID(),
            productId,
            reviewId: review.id,
            sourceRevisionId: source.id,
            userId: ownerId,
            version: next,
            title: versionTitle,
            description: "合成历史版本",
          },
        });
        await tx.watermarkProduct.update({
          where: { id: productId },
          data: { revision: { increment: 1 } },
        });
        return {
          versionId: version.id,
          version: next,
          title: versionTitle,
          sourceRevisionId: source.id,
        };
      });
    },
    async cleanup() {
      const jobs = await prisma.watermarkRenderJob.findMany({
        where: { source: { draftId } },
        select: { id: true },
      });
      const ids = jobs.map((j) => j.id);
      await prisma.adminAuditLog.deleteMany({
        where: { targetId: { in: [...ids, productId, reviewId] } },
      });
      await prisma.watermarkRenderInput.deleteMany({
        where: { jobId: { in: ids } },
      });
      await prisma.watermarkRenderJob.deleteMany({
        where: { id: { in: ids } },
      });
      await prisma.watermarkProductReceipt.deleteMany({ where: { productId } });
      await prisma.watermarkProductVersion.deleteMany({ where: { productId } });
      await prisma.watermarkProduct.delete({ where: { id: productId } });
      await prisma.watermarkReview.deleteMany({
        where: { source: { draftId } },
      });
      await prisma.watermarkDraftMaterial.deleteMany({
        where: { revision: { draftId } },
      });
      await prisma.watermarkDraftRevision.deleteMany({ where: { draftId } });
      await prisma.watermarkDraft.delete({ where: { id: draftId } });
    },
  };
}
