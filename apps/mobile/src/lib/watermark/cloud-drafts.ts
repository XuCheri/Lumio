import {
  WatermarkDraftPage,
  WatermarkDraftView,
  WatermarkMaterialView,
  WatermarkRecipe,
  mapWatermarkAssets,
  watermarkAssetRefs,
  type WatermarkFlow,
  type SaveWatermarkDraftInput,
} from "@lumio/shared";
import { authClient, http } from "../http";
import { SessionChangedError } from "../auth-client";
import { createImageUpload } from "./image-file";
import { readBlobDataUrl, releaseBlob } from "./image-data";

export function watermarkRequestId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // An operation identifier, never an authorization credential; works on HTTP H5 too.
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => {
    const bytes = new Uint8Array(1);
    if (globalThis.crypto?.getRandomValues)
      globalThis.crypto.getRandomValues(bytes);
    else bytes[0] = Math.floor(Math.random() * 256);
    return (Number(c) ^ (bytes[0]! & (15 >> (Number(c) / 4)))).toString(16);
  });
}
export function assertWatermarkSession(epoch: number) {
  if (authClient.getEpoch() !== epoch) throw new SessionChangedError();
}
export const cloudDraftKey = (userId: string | null) =>
  ["account", "watermark-drafts", userId] as const;
export const cloudDraftApi = {
  async list(page = 1, status: "draft" | "archived" = "draft") {
    return WatermarkDraftPage.parse(
      await http(
        `/me/watermark/drafts?page=${page}&pageSize=20&status=${status}`,
        { auth: true },
      ),
    );
  },
  async get(id: string) {
    return WatermarkDraftView.parse(
      await http(`/me/watermark/drafts/${encodeURIComponent(id)}`, {
        auth: true,
      }),
    );
  },
  async save(id: string, input: SaveWatermarkDraftInput) {
    return WatermarkDraftView.parse(
      await http(`/me/watermark/drafts/${encodeURIComponent(id)}`, {
        auth: true,
        method: "PUT",
        body: input,
      }),
    );
  },
};
export async function loadCloudDraft(id: string) {
  const epoch = authClient.getEpoch();
  const draft = await cloudDraftApi.get(id);
  assertWatermarkSession(epoch);
  const sourceToRef = new Map<string, string>();
  const refToSource = new Map<string, string>();
  for (const ref of watermarkAssetRefs(draft.recipe)) {
    assertWatermarkSession(epoch);
    const blob = await authClient.request<Blob>(
      `/me/watermark/materials/${encodeURIComponent(ref.slice(9))}/content`,
      { auth: true, responseType: "blob" },
    );
    let source: string;
    try {
      source = await readBlobDataUrl(blob);
    } finally {
      releaseBlob(blob);
    }
    assertWatermarkSession(epoch);
    sourceToRef.set(source, ref);
    refToSource.set(ref, source);
  }
  return {
    draft,
    recipe: mapWatermarkAssets(draft.recipe, (ref) => refToSource.get(ref)!),
    sourceToRef,
  };
}

export type DraftSaveAttempt = {
  fingerprint: string;
  input: SaveWatermarkDraftInput;
};
/** Retain IDs after a timeout; retries reuse the exact operation and immutable material. */
export async function prepareCloudSave(options: {
  recipe: WatermarkRecipe;
  title: string;
  revision: number;
  epoch: number;
  sourceToRef: Map<string, string>;
  uploadIds: Map<string, string>;
  previous: DraftSaveAttempt | null;
}) {
  const { epoch, sourceToRef, uploadIds } = options;
  for (const source of watermarkAssetRefs(options.recipe)) {
    assertWatermarkSession(epoch);
    if (source.startsWith("wm-asset:") || sourceToRef.has(source)) continue;
    // Never download a remote URL on behalf of an author; selected files and in-memory drawings only.
    if (
      !/^(data:image\/(png|jpeg|webp);base64,|blob:|file:|content:)/.test(
        source,
      )
    )
      throw new Error("请重新选择这张素材后保存，不能直接保存外部图片地址");
    const uploadId = uploadIds.get(source) ?? watermarkRequestId();
    uploadIds.set(source, uploadId);
    const upload = await createImageUpload(source);
    try {
      assertWatermarkSession(epoch);
      const result = WatermarkMaterialView.parse(
        await authClient.request(`/me/watermark/materials/${uploadId}`, {
          method: "PUT",
          auth: true,
          formData: upload.formData,
        }),
      );
      assertWatermarkSession(epoch);
      sourceToRef.set(source, result.ref);
    } finally {
      upload.dispose();
    }
  }
  const parsed = WatermarkRecipe.safeParse(
    mapWatermarkAssets(options.recipe, (source) =>
      source.startsWith("wm-asset:") ? source : sourceToRef.get(source)!,
    ),
  );
  if (!parsed.success)
    throw new Error(
      parsed.error.issues[0]?.message ?? "流程内容不符合保存要求",
    );
  const recipe = parsed.data;
  const fields = {
    title: options.title,
    status: "draft" as const,
    revision: options.revision,
    recipe,
  };
  const fingerprint = JSON.stringify(fields);
  return options.previous?.fingerprint === fingerprint
    ? options.previous
    : { fingerprint, input: { ...fields, requestId: watermarkRequestId() } };
}
/** Only the creator's private recipe is used by this local preview; no sale/entitlement claim. */
export function ownDraftFlow(
  draft: WatermarkDraftView,
  recipe: WatermarkRecipe,
  userId: string,
): WatermarkFlow {
  return {
    id: draft.id,
    schemaVersion: 1,
    editorVersion: recipe.editorVersion,
    status: "draft",
    doc: recipe.doc,
    slots: recipe.slots,
    standardTestSizes: recipe.standardTestSizes,
    meta: {
      sellerId: userId,
      sellerName: "我",
      title: draft.title,
      coverUrl: "",
      priceCny: 0,
      free: false,
      entitlementKind: "perpetual_unlimited",
    },
  };
}
