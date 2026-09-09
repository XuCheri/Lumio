import { Platform } from "react-native";
import {
  WatermarkMaterialView,
  WatermarkRenderPage,
  WatermarkRenderSummary,
  type ChangeWatermarkRender,
  type CreateWatermarkRender,
} from "@lumio/shared";
import { authClient, http } from "../http";
import { assertWatermarkSession, watermarkRequestId } from "./cloud-drafts";

export const renderQueryKey = (userId: string) =>
  ["account", "watermark-renders", userId] as const;
export const watermarkRenders = {
  async create(input: CreateWatermarkRender) {
    return WatermarkRenderSummary.parse(
      await http("/me/watermark/renders", {
        auth: true,
        method: "POST",
        body: input,
      }),
    );
  },
  async list(page = 1) {
    return WatermarkRenderPage.parse(
      await http(`/me/watermark/renders?page=${page}&pageSize=20`, {
        auth: true,
      }),
    );
  },
  async change(
    id: string,
    action: "retry" | "cancel",
    input: ChangeWatermarkRender,
  ) {
    return WatermarkRenderSummary.parse(
      await http(`/me/watermark/renders/${encodeURIComponent(id)}/${action}`, {
        auth: true,
        method: "POST",
        body: input,
      }),
    );
  },
  content(id: string) {
    return authClient.request<Blob>(
      `/me/watermark/renders/${encodeURIComponent(id)}/content`,
      { auth: true, responseType: "blob" },
    );
  },
};
export async function uploadRenderImage(
  uri: string,
  ids: Map<string, string>,
  epoch: number,
) {
  if (!/^(data:image\/(png|jpeg|webp);base64,|blob:|file:|content:)/.test(uri))
    throw new Error("请重新选择本地图片");
  assertWatermarkSession(epoch);
  const id = ids.get(uri) ?? watermarkRequestId();
  ids.set(uri, id);
  const form = new FormData();
  if (Platform.OS === "web") {
    const response = await fetch(uri);
    if (!response.ok) throw new Error("所选图片已失效");
    const blob = await response.blob();
    if (blob.size > 8 * 1024 * 1024) throw new Error("输入图片不能超过 8 MB");
    form.append("file", blob, "render-input");
  } else
    form.append("file", {
      uri,
      name: "render-input.png",
      type: "image/png",
    } as unknown as Blob);
  assertWatermarkSession(epoch);
  const result = WatermarkMaterialView.parse(
    await authClient.request(`/me/watermark/materials/${id}`, {
      auth: true,
      method: "PUT",
      formData: form,
    }),
  );
  assertWatermarkSession(epoch);
  return result.id;
}
