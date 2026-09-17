import {
  OwnWatermarkProductPage,
  OwnWatermarkProductView,
  OwnWatermarkProductVersionPage,
  OwnWatermarkProductVersionView,
  WatermarkRenderSummary,
  type CreateOwnWatermarkProductRender,
} from "@lumio/shared";
import { http, authClient } from "../http";
import { assertWatermarkSession } from "./cloud-drafts";

export const ownProductKey = (userId: string | null, epoch: number) =>
  ["account", "watermark-products", userId, epoch] as const;
const productPath = (id: string) =>
  `/me/watermark/products/${encodeURIComponent(id)}`;
const versionPath = (id: string, versionId: string) =>
  `${productPath(id)}/versions/${encodeURIComponent(versionId)}`;
async function read(path: string, signal?: AbortSignal): Promise<unknown> {
  const epoch = authClient.getEpoch();
  const result = await http(path, { auth: true, signal });
  assertWatermarkSession(epoch);
  return result;
}
export const ownWatermarkProducts = {
  async list(page: number, signal?: AbortSignal) {
    return OwnWatermarkProductPage.parse(
      await read(`/me/watermark/products?page=${page}&pageSize=20`, signal),
    );
  },
  async get(id: string, signal?: AbortSignal) {
    return OwnWatermarkProductView.parse(await read(productPath(id), signal));
  },
  async versions(id: string, page: number, signal?: AbortSignal) {
    return OwnWatermarkProductVersionPage.parse(
      await read(
        `${productPath(id)}/versions?page=${page}&pageSize=20`,
        signal,
      ),
    );
  },
  async version(id: string, versionId: string, signal?: AbortSignal) {
    return OwnWatermarkProductVersionView.parse(
      await read(versionPath(id, versionId), signal),
    );
  },
  async render(
    id: string,
    versionId: string,
    body: CreateOwnWatermarkProductRender,
  ) {
    const epoch = authClient.getEpoch();
    const result = await http(`${versionPath(id, versionId)}/renders`, {
      auth: true,
      method: "POST",
      body,
    });
    assertWatermarkSession(epoch);
    return WatermarkRenderSummary.parse(result);
  },
};
