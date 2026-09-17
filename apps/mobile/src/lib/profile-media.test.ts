import { describe, it, expect, vi } from "vitest";
import { ProfileAvatarView } from "@lumio/shared";
import { createProfileMediaClient } from "./profile-media-client";
import { readProfileSelection } from "./profile-selection";
import { SessionChangedError, type HttpOpts } from "./auth-client";

const id = "35a06813-3215-4b02-aa57-2c2498c4130d";
const otherId = "35a06813-3215-4b02-aa57-2c2498c4130e";
const source =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
const webp = "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";
const receipt = (requestId = id) =>
  ProfileAvatarView.parse({
    id: requestId,
    status: "ready",
    avatarUrl: `/api/profile/avatars/${requestId}`,
    previewUrl: `/api/auth/me/avatars/${requestId}`,
    width: 512,
    height: 512,
    bytes: Buffer.from(webp, "base64").length,
    mime: "image/webp",
  });
function setup() {
  let epoch = 1;
  const dispose = vi.fn();
  const close = vi.fn();
  const blob = {
    type: "image/webp",
    base64: async () => webp,
    close,
  } as unknown as Blob;
  const request = vi
    .fn<(path: string, options: HttpOpts) => Promise<unknown>>()
    .mockImplementation(async (path) =>
      path === "/auth/me/avatars" ? receipt() : blob,
    );
  const createUpload = vi.fn(async () => ({
    formData: new FormData(),
    dispose,
  }));
  const client = createProfileMediaClient({
    request: <T>(path: string, options: HttpOpts) =>
      request(path, options) as Promise<T>,
    createUpload,
    getEpoch: () => epoch,
  });
  return {
    client,
    request,
    createUpload,
    dispose,
    close,
    changeAccount: () => epoch++,
  };
}

describe("private account avatar upload", () => {
  it("uses the exact request id, privately reads the server crop and never publishes", async () => {
    const s = setup();
    const result = await s.client.upload(source, id);
    expect(s.createUpload).toHaveBeenCalledWith(source);
    expect(s.request.mock.calls[0][1].formData?.get("requestId")).toBe(id);
    expect(s.request.mock.calls.map(([path]) => path)).toEqual([
      "/auth/me/avatars",
      `/auth/me/avatars/${id}`,
    ]);
    expect(s.request.mock.calls[1][1]).toMatchObject({
      auth: true,
      responseType: "blob",
    });
    expect(result.preview).toBe(`data:image/webp;base64,${webp}`);
    expect(result.view).toEqual(receipt());
    expect(s.dispose).toHaveBeenCalledOnce();
    expect(s.close).toHaveBeenCalledOnce();
  });
  it("retries an uncertain upload with the same source and request id", async () => {
    const s = setup();
    s.request.mockRejectedValueOnce(new Error("response lost"));
    await expect(s.client.upload(source, id)).rejects.toThrow("response lost");
    await s.client.upload(source, id);
    expect(s.createUpload.mock.calls).toEqual([[source], [source]]);
    const writes = s.request.mock.calls.filter(
      ([path]) => path === "/auth/me/avatars",
    );
    expect(writes.map(([, opts]) => opts.formData?.get("requestId"))).toEqual([
      id,
      id,
    ]);
    expect(s.dispose).toHaveBeenCalledTimes(2);
  });
  it("rejects another upload's valid receipt and does not read that preview", async () => {
    const s = setup();
    s.request.mockResolvedValueOnce(receipt(otherId));
    await expect(s.client.upload(source, id)).rejects.toThrow(
      "头像上传结果无法确认",
    );
    expect(s.request).toHaveBeenCalledOnce();
    expect(s.dispose).toHaveBeenCalledOnce();
  });
  it("rejects late account changes before fetching or applying private pixels", async () => {
    const s = setup();
    s.request.mockImplementationOnce(async () => {
      s.changeAccount();
      return receipt();
    });
    await expect(s.client.upload(source, id)).rejects.toBeInstanceOf(
      SessionChangedError,
    );
    expect(s.request).toHaveBeenCalledOnce();
    expect(s.dispose).toHaveBeenCalledOnce();
    const t = setup();
    t.request
      .mockImplementationOnce(async () => receipt())
      .mockImplementationOnce(async () => ({
        type: "image/webp",
        base64: async () => {
          t.changeAccount();
          return webp;
        },
        close: t.close,
      }));
    await expect(t.client.upload(source, id)).rejects.toBeInstanceOf(
      SessionChangedError,
    );
    expect(t.close).toHaveBeenCalledOnce();
  });
  it("aborts after preparation without sending and rejects mismatched private content", async () => {
    const s = setup();
    const abort = new AbortController();
    abort.abort();
    await expect(s.client.upload(source, id, abort.signal)).rejects.toThrow(
      "请求已取消",
    );
    expect(s.request).not.toHaveBeenCalled();
    expect(s.dispose).toHaveBeenCalledOnce();
    const t = setup();
    t.request.mockResolvedValueOnce({
      ...receipt(),
      bytes: receipt().bytes + 1,
    });
    await expect(t.client.upload(source, id)).rejects.toThrow(
      "头像预览无法确认",
    );
    expect(t.close).toHaveBeenCalledOnce();
  });
});

describe("account profile recovery draft", () => {
  const context = {
    version: 1,
    token: id,
    name: "未保存昵称",
    bio: "未保存签名",
    avatar: { id, preview: source },
  };
  it("restores unsaved fields and the previous staged avatar, including removal", () => {
    expect(readProfileSelection(context)).toEqual(context);
    expect(
      readProfileSelection({ ...context, avatar: { id: null } }).avatar,
    ).toEqual({ id: null });
    expect(readProfileSelection({ ...context, avatar: {} }).avatar).toEqual({});
  });
  it("does not accept external previews, invalid ids or oversized draft fields", () => {
    for (const bad of [
      { ...context, bio: "a".repeat(61) },
      { ...context, name: "a".repeat(1000) },
      { ...context, token: id + "\n" },
      { ...context, avatar: { id: otherId + "/../x", preview: source } },
      { ...context, avatar: { id, preview: "https://example.com/avatar" } },
      { ...context, avatar: { preview: source } },
    ])
      expect(() => readProfileSelection(bad)).toThrow();
  });
});
