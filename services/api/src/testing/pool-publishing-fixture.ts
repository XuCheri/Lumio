import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type {
  PoolDraftConfig,
  PoolDraftView,
  ArtworkUploadView,
} from "@lumio/shared";

/** Only synthetic data, written through actual owner HTTP routes. Caller owns cleanup. */
export async function createPoolPublishingFixture(
  request: (path: string, init?: RequestInit) => Promise<Response>,
  origin: string,
) {
  const title = `发布验证-${randomUUID().slice(0, 8)}`;
  const merchantId = randomUUID(),
    productId = randomUUID(),
    id = randomUUID();
  const artistIds = [randomUUID(), randomUUID()];
  const json = async <T>(
    path: string,
    data: object,
    method = "POST",
  ): Promise<T> => {
    const response = await request(path, {
      method,
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!response.ok)
      throw new Error(`Publishing fixture ${path}: HTTP ${response.status}`);
    return response.json() as Promise<T>;
  };
  await json("/admin/merchants", {
    id: merchantId,
    displayName: `${title}商家`,
    bio: "",
    kind: "self_operated",
    status: "active",
  });
  for (const [index, artistId] of artistIds.entries()) {
    await json("/admin/artists", {
      id: artistId,
      displayName: `${title}画师${index + 1}`,
      bio: "",
      status: "active",
    });
    await json(
      `/admin/merchants/${merchantId}/artists/${artistId}`,
      { revision: 0, status: "linked" },
      "PUT",
    );
  }
  await json("/admin/artworks", {
    id: productId,
    title: `${title}作品`,
    category: "illustration",
    adminNotes: "",
  });
  await json(
    `/admin/attribution/products/${productId}`,
    { revision: 1, artistIds },
    "PUT",
  );
  const bytes = await sharp({
    create: { width: 720, height: 840, channels: 4, background: "#12a8d3" },
  })
    .png()
    .toBuffer();
  const body = new FormData();
  body.append("requestId", randomUUID());
  body.append("revision", "0");
  body.append(
    "file",
    new Blob([new Uint8Array(bytes)], { type: "image/png" }),
    "发布测试.png",
  );
  const response = await request(`/admin/artworks/${productId}/media`, {
    method: "POST",
    headers: { origin },
    body,
  });
  if (response.status !== 201)
    throw new Error(`Publishing fixture upload: HTTP ${response.status}`);
  const upload = (await response.json()) as ArtworkUploadView;
  const config: PoolDraftConfig = {
    merchantId,
    tier: "standard",
    currency: "diamond",
    unitPriceAmount: 12,
    startsAt: null,
    endsAt: null,
    pityEvery: null,
    themes: ["古风"],
    items: [{ productId, rarity: "normal", stock: 20, weightBps: 10000 }],
    adminNotes: "",
  };
  const draft = await json<PoolDraftView>("/admin/pool-drafts", {
    id,
    title,
    config,
  });
  return { id, title, merchantId, artistIds, productId, draft, upload, bytes };
}
