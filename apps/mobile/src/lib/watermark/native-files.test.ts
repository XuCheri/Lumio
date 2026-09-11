import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { createImageUpload, saveRenderedImage, saveRenderedDataUrl } from "./image-file.native";
import { pickImage } from "./pick-image.native";
import { readResponseBlob } from "../response-blob.native";
import { postCanvasMessage, readCanvasMessage } from "./canvas-messages";
import {
  fitImage,
  parseImageDataUrl,
  PhotoPermissionError,
  readRenderData,
  releaseBlob,
} from "./image-data";

const native = vi.hoisted(() => ({
  platform: { OS: "ios", Version: 18 },
  files: new Map<string, string>(),
  permission: vi.fn(),
  requestPermission: vi.fn(),
  save: vi.fn(),
  assetCreate: vi.fn(),
  share: vi.fn(),
  available: vi.fn(),
  pick: vi.fn(),
  manipulate: vi.fn(),
  resize: vi.fn(),
  render: vi.fn(),
  saveImage: vi.fn(),
  releaseContext: vi.fn(),
  releaseImage: vi.fn(),
}));
vi.mock("react-native", () => ({ Platform: native.platform }));
vi.mock("expo-file-system", () => ({
  Paths: { cache: "file:///app-cache/" },
  File: class {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join("");
    }
    get exists() {
      return native.files.has(this.uri);
    }
    get size() {
      return Buffer.from(native.files.get(this.uri) ?? "", "base64").length;
    }
    get type() {
      return this.uri.endsWith(".jpg") ? "image/jpeg" : "image/png";
    }
    get name() {
      return this.uri.split("/").at(-1)!;
    }
    async bytes() {
      if (!this.exists) throw new Error("File does not exist");
      return new Uint8Array(Buffer.from(native.files.get(this.uri)!, "base64"));
    }
    create() {
      if (this.exists) throw new Error("File already exists");
      native.files.set(this.uri, "");
    }
    write(data: string | Uint8Array, options?: { encoding: string }) {
      if (data instanceof Uint8Array) {
        native.files.set(this.uri, Buffer.from(data).toString("base64"));
        return;
      }
      expect(options?.encoding).toBe("base64");
      native.files.set(this.uri, data);
    }
    delete() {
      native.files.delete(this.uri);
    }
    async base64() {
      return native.files.get(this.uri);
    }
  },
}));
vi.mock("expo-media-library/legacy", () => ({
  getPermissionsAsync: native.permission,
  requestPermissionsAsync: native.requestPermission,
  saveToLibraryAsync: native.save,
}));
vi.mock("expo-media-library", () => ({
  Asset: { create: native.assetCreate },
}));
vi.mock("expo-sharing", () => ({
  isAvailableAsync: native.available,
  shareAsync: native.share,
}));
vi.mock("expo-image-picker", () => ({ launchImageLibraryAsync: native.pick }));
vi.mock("expo-image-manipulator", () => ({
  ImageManipulator: { manipulate: native.manipulate },
  SaveFormat: { PNG: "png", JPEG: "jpeg" },
}));

// The actual bytes of a 1x1 PNG; OS APIs are mocked here, not claimed as device acceptance.
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
const pngUrl = `data:image/png;base64,${PNG}`;
const JPEG = Buffer.from([
  255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1,
]).toString("base64");
const options = () => ({
  title: "本人水印",
  width: 1,
  height: 1,
  kind: "save" as const,
  assertCurrent: vi.fn(),
});
const pngBlob = () =>
  new Blob([Buffer.from(PNG, "base64")], { type: "image/png" });

beforeEach(() => {
  vi.clearAllMocks();
  native.files.clear();
  native.platform.OS = "ios";
  native.platform.Version = 18;
  native.permission.mockResolvedValue({ granted: true, canAskAgain: true });
  native.requestPermission.mockResolvedValue({
    granted: true,
    canAskAgain: true,
  });
  native.available.mockResolvedValue(true);
  native.save.mockImplementation(async (uri: string) => {
    expect(native.files.get(uri)).toBe(PNG);
  });
  native.assetCreate.mockImplementation(async (uri: string) => {
    expect(native.files.get(uri)).toBe(PNG);
    return { release: vi.fn() };
  });
  native.share.mockImplementation(async (uri: string) => {
    expect(native.files.get(uri)).toBe(PNG);
  });
  native.pick.mockResolvedValue({
    canceled: false,
    assets: [
      {
        uri: "file:///picker/original.png",
        width: 4000,
        height: 3000,
        mimeType: "image/png",
      },
    ],
  });
  native.saveImage.mockImplementation(async () => {
    native.files.set("file:///app-cache/normalized.png", PNG);
    return {
      uri: "file:///app-cache/normalized.png",
      width: 2560,
      height: 1920,
      base64: PNG,
    };
  });
  native.render.mockResolvedValue({
    saveAsync: native.saveImage,
    release: native.releaseImage,
  });
  native.manipulate.mockReturnValue({
    resize: native.resize,
    renderAsync: native.render,
    release: native.releaseContext,
  });
  vi.stubGlobal(
    "FileReader",
    class {
      result: string | null = null;
      onload?: () => void;
      onerror?: () => void;
      readAsDataURL(blob: Blob) {
        void blob
          .arrayBuffer()
          .then((buffer) => {
            this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString("base64")}`;
            this.onload?.();
          })
          .catch(() => this.onerror?.());
      }
    },
  );
  vi.stubGlobal(
    "FormData",
    class {
      fields: [string, unknown][] = [];
      append(name: string, value: unknown) {
        this.fields.push([name, value]);
      }
      get(name: string) {
        return this.fields.find(([key]) => key === name)?.[1];
      }
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("terminal canvas events", () => {
  it("delivers a result once without waiting for a reply to a closed native view; web uses its callback", () => {
    vi.stubGlobal("window", {});
    expect(postCanvasMessage({ type: "lumio.paint.cancel" })).toBe(false);
    const postMessage = vi.fn((raw: string) => {
      expect(readCanvasMessage(raw)).toEqual({ type: "lumio.paint.cancel" });
      vi.stubGlobal("window", {}); // native handler closes the view immediately
    });
    vi.stubGlobal("window", { ReactNativeWebView: { postMessage } });
    expect(postCanvasMessage({ type: "lumio.paint.cancel" })).toBe(false);
    vi.stubGlobal("window", { $$EXPO_INITIAL_PROPS: {}, ReactNativeWebView: { postMessage } });
    expect(postCanvasMessage({ type: "lumio.paint.cancel" })).toBe(true);
    expect(postMessage).toHaveBeenCalledTimes(1);
  });
  it("validates native result envelopes before saving and rejects baked source pixels", () => {
    const data = { id: "export-1", dataUrl: pngUrl, width: 1, height: 1 };
    const message = { type: "lumio.render.done", data };
    expect(readCanvasMessage(JSON.stringify(message))).toEqual(message);
    for (const invalid of [{ width: 0 }, { height: 5000 }, { dataUrl: "https://other.test/file.png" }])
      expect(() => readCanvasMessage(JSON.stringify({ ...message, data: { ...data, ...invalid } }))).toThrow();
    const paint = {
      kind: "paint", version: 1, baseLayerId: "base", authoredWidth: 600,
      authoredHeight: 400, operations: [],
    };
    expect(readCanvasMessage(JSON.stringify({ type: "lumio.paint.done", data: paint }))).toEqual({ type: "lumio.paint.done", data: paint });
    expect(() => readCanvasMessage(JSON.stringify({ type: "lumio.paint.done", data: { ...paint, baseAssetRef: pngUrl } }))).toThrow();
    expect(readCanvasMessage(JSON.stringify({ type: "unrelated" }))).toBeNull();
  });
});

describe("native image picker and upload boundaries", () => {
  it("normalizes a selected transparent image, keeps PNG and frees only its generated file", async () => {
    native.files.set("file:///picker/original.png", PNG);
    const result = await pickImage();
    expect(result).toEqual({ uri: pngUrl, width: 2560, height: 1920 });
    expect(native.resize).toHaveBeenCalledWith({ width: 2560, height: 1920 });
    expect(native.saveImage).toHaveBeenCalledWith({
      format: "png",
      compress: 1,
      base64: true,
    });
    expect(native.permission).not.toHaveBeenCalled();
    expect([...native.files.keys()]).toEqual(["file:///picker/original.png"]);
    expect(native.releaseContext).toHaveBeenCalledOnce();
    expect(native.releaseImage).toHaveBeenCalledOnce();
  });
  it("converts HEIC to JPEG and applies the smaller logo limit", async () => {
    native.pick.mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: "file:///photo.heic",
          width: 3000,
          height: 4000,
          mimeType: "image/heic",
        },
      ],
    });
    native.saveImage.mockResolvedValue({
      uri: "file:///normalized.jpg",
      width: 768,
      height: 1024,
      base64: JPEG,
    });
    expect((await pickImage({ maxLong: 1024 }))?.uri).toBe(
      `data:image/jpeg;base64,${JPEG}`,
    );
    expect(native.resize).toHaveBeenCalledWith({ width: 768, height: 1024 });
    expect(native.saveImage).toHaveBeenCalledWith({
      format: "jpeg",
      compress: 0.85,
      base64: true,
    });
  });
  it("treats cancellation as cancellation and unlocks the picker after failure", async () => {
    native.pick
      .mockResolvedValueOnce({ canceled: true, assets: null })
      .mockRejectedValueOnce(new Error("picker failure"));
    expect(await pickImage()).toBeNull();
    await expect(pickImage()).rejects.toThrow("picker failure");
    expect(await pickImage()).not.toBeNull();
  });
  it("prevents two simultaneous system picker windows", async () => {
    let finish!: (value: unknown) => void;
    native.pick.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = pickImage();
    expect(await pickImage()).toBeNull();
    finish({ canceled: true, assets: null });
    await first;
    expect(native.pick).toHaveBeenCalledOnce();
  });
  it("keeps the picker locked until native image processing finishes", async () => {
    let finish!: (value: unknown) => void;
    native.render.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const first = pickImage();
    await vi.waitFor(() => expect(native.render).toHaveBeenCalledOnce());
    expect(await pickImage()).toBeNull();
    expect(native.pick).toHaveBeenCalledOnce();
    finish({ saveAsync: native.saveImage, release: native.releaseImage });
    await first;
    expect(await pickImage()).not.toBeNull();
    expect(native.pick).toHaveBeenCalledTimes(2);
  });
  it("uploads the exact JPEG bytes with matching MIME and holds the file until disposed", async () => {
    const upload = await createImageUpload(`data:image/jpeg;base64,${JPEG}`);
    const file = upload.formData.get("file") as unknown as {
      uri: string;
      name: string;
      type: string;
      bytes: () => Promise<Uint8Array>;
    };
    expect(file).toMatchObject({
      type: "image/jpeg",
      name: expect.stringMatching(/^lumio-image-.*\.jpg$/),
    });
    // The multipart body must expose readable bytes, not only a native URI descriptor.
    expect(await file.bytes()).toEqual(
      new Uint8Array(Buffer.from(JPEG, "base64")),
    );
    expect(await file.bytes()).toEqual(
      new Uint8Array(Buffer.from(JPEG, "base64")),
    );
    expect(native.files.get(file.uri)).toBe(JPEG);
    upload.dispose();
    expect(native.files.size).toBe(0);
    await expect(file.bytes()).rejects.toThrow("File does not exist");
  });
  it("copies legacy local inputs without deleting the original, rejects remote and oversized input", async () => {
    native.files.set("file:///old.jpg", JPEG);
    const upload = await createImageUpload("file:///old.jpg");
    upload.dispose();
    expect([...native.files.keys()]).toEqual(["file:///old.jpg"]);
    await expect(
      createImageUpload("https://untrusted.test/a.png"),
    ).rejects.toThrow();
    await expect(
      createImageUpload(
        `data:image/png;base64,${"A".repeat(12 * 1024 * 1024)}`,
      ),
    ).rejects.toThrow("8 MB");
  });
  it("rejects a MIME mismatch and dimensions that would cause excessive allocation", () => {
    expect(() => parseImageDataUrl(`data:image/jpeg;base64,${PNG}`)).toThrow(
      "格式与内容",
    );
    expect(() => fitImage(0, 4000)).toThrow();
    expect(() => fitImage(20000, 20000)).toThrow();
    expect(fitImage(500, 400)).toEqual({ width: 500, height: 400 });
  });
});

describe("native private render saving", () => {
  it("reads an Expo response without the unsupported RN Blob constructor and releases its owned file", async () => {
    const response = new Response(Buffer.from(PNG, "base64"), {
      headers: { "Content-Type": "image/png" },
    });
    const unsupportedBlob = vi
      .spyOn(response, "blob")
      .mockRejectedValue(new Error("RN Blob cannot accept ArrayBuffer"));
    const file = await readResponseBlob(response);
    expect(unsupportedBlob).not.toHaveBeenCalled();
    expect(file.type).toBe("image/png");
    expect((await readRenderData(file, { width: 1, height: 1 })).base64).toBe(
      PNG,
    );
    await saveRenderedImage(file, options());
    expect(native.files.size).toBe(1);
    releaseBlob(file);
    releaseBlob(file);
    expect(native.files.size).toBe(0);
  });
  it("rejects invalid private image responses before creating native files", async () => {
    await expect(
      readResponseBlob(
        new Response("bad", { headers: { "Content-Type": "text/html" } }),
      ),
    ).rejects.toThrow("格式");
    const oversized = new Response("bad", {
      headers: { "Content-Type": "image/png", "Content-Length": "20971521" },
    });
    await expect(readResponseBlob(oversized)).rejects.toThrow("大小");
    expect(oversized.bodyUsed).toBe(false);
    await expect(
      readResponseBlob(
        new Response(null, { headers: { "Content-Type": "image/png" } }),
      ),
    ).rejects.toThrow("大小");
    expect(native.files.size).toBe(0);
  });
  it("saves a local renderer data URL with dimension checks and releases both owned files", async () => {
    const result = await saveRenderedDataUrl(`data:image/png;base64,${PNG}`, options());
    expect(result.message).toBe("已保存到系统相册");
    expect(native.files.size).toBe(0);
    await expect(saveRenderedDataUrl(`data:image/png;base64,${PNG}`, { ...options(), width: 2 })).rejects.toThrow("尺寸或内容不一致");
    expect(native.files.size).toBe(0);
  });
  it("requests iOS add-only permission on explicit save and saves the PNG before removing its temporary file", async () => {
    native.permission.mockResolvedValue({ granted: false, canAskAgain: true });
    const result = await saveRenderedImage(pngBlob(), options());
    expect(result.message).toBe("已保存到系统相册");
    expect(native.requestPermission).toHaveBeenCalledWith(true, ["photo"]);
    expect(native.save).toHaveBeenCalledOnce();
    expect(native.files.size).toBe(0);
  });
  it("does not save or re-prompt after permanently denied permission", async () => {
    native.permission.mockResolvedValue({ granted: false, canAskAgain: false });
    await expect(
      saveRenderedImage(pngBlob(), options()),
    ).rejects.toBeInstanceOf(PhotoPermissionError);
    expect(native.requestPermission).not.toHaveBeenCalled();
    expect(native.save).not.toHaveBeenCalled();
    expect(native.files.size).toBe(0);
  });
  it("stops after account change while a system permission request is pending", async () => {
    const input = options();
    native.permission.mockImplementation(async () => {
      input.assertCurrent.mockImplementation(() => {
        throw new Error("Session changed");
      });
      return { granted: true };
    });
    await expect(saveRenderedImage(pngBlob(), input)).rejects.toThrow(
      "Session changed",
    );
    expect(native.save).not.toHaveBeenCalled();
    expect(native.files.size).toBe(0);
  });
  it("uses modern Android asset creation without asking to read the photo library", async () => {
    native.platform.OS = "android";
    native.platform.Version = 30;
    await saveRenderedImage(pngBlob(), options());
    expect(native.assetCreate).toHaveBeenCalledOnce();
    expect(native.save).not.toHaveBeenCalled();
    expect(native.permission).not.toHaveBeenCalled();
    expect(native.files.size).toBe(0);
  });
  it("requests write permission on Android 9 before saving", async () => {
    native.platform.OS = "android";
    native.platform.Version = 28;
    await saveRenderedImage(pngBlob(), options());
    expect(native.permission).toHaveBeenCalledWith(true, ["photo"]);
    expect(native.assetCreate).toHaveBeenCalledOnce();
  });
  it("hands a private local PNG to the share sheet without album permission or claiming it was saved", async () => {
    const result = await saveRenderedImage(pngBlob(), {
      ...options(),
      kind: "share",
    });
    expect(native.share).toHaveBeenCalledWith(
      expect.stringMatching(/^file:\/\/\/app-cache\//),
      expect.objectContaining({ mimeType: "image/png", UTI: "public.png" }),
    );
    expect(result.message).not.toContain("已保存");
    expect(native.permission).not.toHaveBeenCalled();
    expect(native.files.size).toBe(0);
  });
  it("removes temporary private output after OS save/share failure", async () => {
    native.share.mockRejectedValueOnce(new Error("system rejected"));
    await expect(
      saveRenderedImage(pngBlob(), { ...options(), kind: "share" }),
    ).rejects.toThrow("system rejected");
    expect(native.files.size).toBe(0);
    native.save.mockRejectedValueOnce(new Error("storage full"));
    await expect(saveRenderedImage(pngBlob(), options())).rejects.toThrow(
      "storage full",
    );
    expect(native.files.size).toBe(0);
  });
  it("rejects error pages and mismatching render dimensions before any OS interaction", async () => {
    await expect(
      saveRenderedImage(
        new Blob(["<html>error</html>"], { type: "text/html" }),
        options(),
      ),
    ).rejects.toThrow("文件无效");
    await expect(
      saveRenderedImage(pngBlob(), { ...options(), width: 2 }),
    ).rejects.toThrow("尺寸或内容不一致");
    expect(native.permission).not.toHaveBeenCalled();
    expect(native.save).not.toHaveBeenCalled();
    expect(
      (await readRenderData(pngBlob(), { width: 1, height: 1 })).base64,
    ).toBe(PNG);
  });
});
