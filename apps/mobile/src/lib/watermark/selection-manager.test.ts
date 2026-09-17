import { describe, expect, it, vi } from "vitest";
import {
  createSelectionManager,
  type SelectionIntent,
  type SelectionResult,
} from "./selection-manager";
import {
  readSelectionImage,
  readSelectionValues,
  selectionRoute,
} from "./selection-context";

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (v: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}
const asset = {
  uri: "file:///picker/photo.jpg",
  width: 3000,
  height: 2000,
  mimeType: "image/jpeg",
};
const image = {
  uri: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
  width: 2560,
  height: 1707,
};
const result = { assets: [asset], canceled: false };
const intent = (id = "one", accountId = "account-a"): SelectionIntent => ({
  id,
  accountId,
  route: "/watermark/apply?draftId=private-a",
  target: "logo:signature",
  maxLong: 1024,
  createdAt: 1000,
  context: { texts: { author: "原作者" }, logos: {}, img: null },
});
function setup() {
  const values = new Map<string, string>();
  const storage = {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      values.delete(key);
    }),
  };
  const launch = vi
    .fn<() => Promise<SelectionResult>>()
    .mockResolvedValue(result);
  const pending = vi
    .fn<() => Promise<SelectionResult | null>>()
    .mockResolvedValue(null);
  const normalize = vi.fn().mockResolvedValue(image);
  const options = { storage, launch, pending, normalize, now: () => 1000 };
  return {
    values,
    ...options,
    options,
    manager: createSelectionManager(options),
  };
}

describe("Android image selection recovery", () => {
  it("restores profile avatar selection only to the exact profile route and target", async () => {
    const s = setup();
    const draft = {
      ...intent(),
      route: "/profile/edit",
      target: "avatar",
      context: { name: "未保存昵称", bio: "未保存签名", avatar: { id: null } },
    };
    await s.manager.bind("account-a");
    await s.manager.select(draft);
    expect(s.manager.take("account-a", "/watermark/editor")).toBeNull();
    expect(s.manager.take("account-a", "/profile/edit")).toMatchObject({
      ...draft,
      image,
    });
    expect(selectionRoute("/profile/edit", { draftId: "irrelevant" })).toBe(
      "/profile/edit",
    );
    for (const bad of [
      { route: "/profile/edit?x=1", target: "avatar" },
      { route: "/profile/edit\n", target: "avatar" },
      { route: "/profile/edit", target: "base" },
    ]) {
      const other = setup();
      other.values.set(
        "lumio-image-selection-v1",
        JSON.stringify({ ...draft, ...bad, phase: "ready", image }),
      );
      await other.manager.bind("account-a");
      expect(other.manager.peek()).toBeNull();
    }
  });
  it("distinguishes another draft on the same screen when offering return navigation", () => {
    expect(selectionRoute("/watermark/apply", { draftId: "private-a" })).toBe(
      intent().route,
    );
    expect(
      selectionRoute("/watermark/apply", { draftId: "private-b" }),
    ).not.toBe(intent().route);
    expect(
      selectionRoute("/watermark/editor", { fresh: "new one", kind: "text" }),
    ).toBe("/watermark/editor?fresh=new%20one&kind=text");
  });
  it("validates persisted pixels and form values before restoring them", () => {
    expect(readSelectionImage(image)).toEqual(image);
    expect(() =>
      readSelectionImage({ ...image, uri: "https://unexpected.invalid/image" }),
    ).toThrow();
    expect(() => readSelectionImage({ ...image, width: Infinity })).toThrow();
    expect(readSelectionValues({ author: "原作者" })).toEqual({
      author: "原作者",
    });
    expect(() => readSelectionValues({ author: 1 })).toThrow();
    expect(() =>
      readSelectionValues({ signature: "file:///arbitrary" }, true),
    ).toThrow();
  });
  it("persists the exact destination before launching; delivers once only to the original account and route", async () => {
    const s = setup();
    s.launch.mockImplementation(async () => {
      expect(JSON.parse([...s.values.values()][0])).toMatchObject({
        ...intent(),
        phase: "waiting",
      });
      return result;
    });
    await s.manager.bind("account-a");
    await s.manager.select(intent());
    expect(s.normalize).toHaveBeenCalledWith(asset, 1024);
    expect(s.manager.take("account-b", intent().route)).toBeNull();
    expect(
      s.manager.take("account-a", "/watermark/apply?draftId=other"),
    ).toBeNull();
    expect(s.manager.take("account-a", intent().route)).toMatchObject({
      image,
      target: "logo:signature",
      context: intent().context,
    });
    expect(s.manager.take("account-a", intent().route)).toBeNull();
  });
  it("a recreated JS runtime recovers the OS pending result with the original context", async () => {
    const s = setup();
    const waiting = deferred<SelectionResult>();
    s.launch.mockReturnValue(waiting.promise);
    await s.manager.bind("account-a");
    const original = s.manager.select(intent());
    await vi.waitFor(() => expect(s.launch).toHaveBeenCalledOnce());
    const recreated = createSelectionManager(s.options);
    s.pending.mockResolvedValueOnce(result);
    await recreated.bind("account-a");
    await recreated.recover();
    expect(recreated.take("account-a", intent().route)).toMatchObject({
      image,
      context: intent().context,
    });
    waiting.resolve({ canceled: true });
    await original;
  });
  it("never reassigns the former account's image after logout and another login", async () => {
    const s = setup();
    const waiting = deferred<SelectionResult>();
    s.launch.mockReturnValue(waiting.promise);
    await s.manager.bind("account-a");
    const task = s.manager.select(intent());
    await vi.waitFor(() => expect(s.launch).toHaveBeenCalledOnce());
    await s.manager.bind(null);
    await s.manager.bind("account-b");
    waiting.resolve(result);
    await task;
    expect(s.manager.peek()).toBeNull();
    expect(s.normalize).not.toHaveBeenCalled();
  });
  it("discards saved context and OS results that belong to a different account", async () => {
    const s = setup();
    s.values.set(
      "lumio-image-selection-v1",
      JSON.stringify({ ...intent(), phase: "waiting" }),
    );
    s.pending.mockResolvedValueOnce(result);
    await s.manager.bind("account-b");
    await s.manager.recover();
    expect(s.values.size).toBe(0);
    expect(s.normalize).not.toHaveBeenCalled();
  });
  it("cancellation still restores the form snapshot without supplying an image", async () => {
    const s = setup();
    s.launch.mockResolvedValue({ canceled: true });
    await s.manager.bind("account-a");
    await s.manager.select(intent());
    expect(s.manager.take("account-a", intent().route)).toMatchObject({
      image: null,
      context: intent().context,
    });
    expect(s.normalize).not.toHaveBeenCalled();
  });
  it("a restarted runtime restores the original form after an OS cancellation and allows another selection", async () => {
    const s = setup();
    const context = { img: image, texts: { author: "保留原作者" }, logos: {} };
    s.values.set(
      "lumio-image-selection-v1",
      JSON.stringify({ ...intent(), context, phase: "waiting" }),
    );
    s.pending.mockResolvedValueOnce({ canceled: true, assets: null });
    await s.manager.bind("account-a");
    await s.manager.recover();
    expect(s.manager.take("account-a", intent().route)).toMatchObject({
      context,
      image: null,
    });
    expect(s.normalize).not.toHaveBeenCalled();
    expect(s.manager.take("account-a", intent().route)).toBeNull();
    await s.manager.select(intent("replacement"));
    expect(s.manager.take("account-a", intent().route)?.image).toEqual(image);
  });
  it.each([
    ["cancellation", { canceled: true }, null],
    ["selected image", result, image],
  ] as const)(
    "a late %s notification rechecks an in-flight empty read and delivers the original context once",
    async (_name, lateResult, expectedImage) => {
      const s = setup();
      s.values.set(
        "lumio-image-selection-v1",
        JSON.stringify({ ...intent(), phase: "waiting" }),
      );
      await s.manager.bind("account-a");
      const reading = deferred<SelectionResult | null>();
      const started = deferred<void>();
      s.pending
        .mockImplementationOnce(() => {
          started.resolve();
          return reading.promise;
        })
        .mockResolvedValueOnce(lateResult);
      const initial = s.manager.recover();
      await started.promise;
      // The native result arrived after the first get-and-clear read saw null,
      // but before that old read's Promise reached JS. Coalesce this burst.
      const notifications = Array.from({ length: 4 }, () =>
        s.manager.recover(),
      );
      reading.resolve(null);
      await Promise.all([initial, ...notifications]);
      expect(s.pending).toHaveBeenCalledTimes(2);
      expect(s.manager.take("account-a", intent().route)).toMatchObject({
        id: "one",
        context: intent().context,
        image: expectedImage,
      });
      expect(s.manager.take("account-a", intent().route)).toBeNull();
      expect(s.normalize).toHaveBeenCalledTimes(expectedImage ? 1 : 0);
      expect(s.launch).not.toHaveBeenCalled();
    },
  );
  it("an empty follow-up read stops until another notification, without assuming cancellation", async () => {
    const s = setup();
    s.values.set(
      "lumio-image-selection-v1",
      JSON.stringify({ ...intent(), phase: "waiting" }),
    );
    await s.manager.bind("account-a");
    const reading = deferred<SelectionResult | null>();
    const started = deferred<void>();
    s.pending.mockImplementationOnce(() => {
      started.resolve();
      return reading.promise;
    });
    const initial = s.manager.recover();
    await started.promise;
    const notification = s.manager.recover();
    reading.resolve(null);
    await Promise.all([initial, notification]);
    expect(s.pending).toHaveBeenCalledTimes(2);
    expect(s.manager.peek()).toMatchObject({ id: "one", phase: "waiting" });
    expect(s.manager.take("account-a", intent().route)).toBeNull();
    expect(s.normalize).not.toHaveBeenCalled();
    s.pending.mockResolvedValueOnce({ canceled: true });
    await s.manager.recover();
    expect(s.pending).toHaveBeenCalledTimes(3);
    expect(s.manager.take("account-a", intent().route)?.image).toBeNull();
  });
  it("a queued recovery after an account switch cannot apply the old account's result", async () => {
    const s = setup();
    s.values.set(
      "lumio-image-selection-v1",
      JSON.stringify({ ...intent(), phase: "waiting" }),
    );
    await s.manager.bind("account-a");
    const reading = deferred<SelectionResult | null>();
    const started = deferred<void>();
    s.pending
      .mockImplementationOnce(() => {
        started.resolve();
        return reading.promise;
      })
      .mockResolvedValueOnce(result);
    const initial = s.manager.recover();
    await started.promise;
    await s.manager.bind(null);
    s.values.set(
      "lumio-image-selection-v1",
      JSON.stringify({ ...intent("two", "account-b"), phase: "waiting" }),
    );
    await s.manager.bind("account-b");
    const notification = s.manager.recover();
    reading.resolve({ canceled: true });
    await Promise.all([initial, notification]);
    expect(s.pending).toHaveBeenCalledTimes(2);
    expect(s.manager.take("account-a", intent().route)).toBeNull();
    expect(s.manager.take("account-b", intent().route)).toMatchObject({
      id: "two",
      accountId: "account-b",
      image,
    });
    expect(s.manager.take("account-b", intent().route)).toBeNull();
    expect(s.normalize).toHaveBeenCalledOnce();
  });
  it("does not open the OS picker when preserving its destination fails", async () => {
    const s = setup();
    s.storage.setItem.mockImplementation(() => {
      throw new Error("disk full");
    });
    await s.manager.bind("account-a");
    await s.manager.select(intent());
    expect(s.launch).not.toHaveBeenCalled();
    expect(s.manager.take("account-a", intent().route)?.error).toBe(
      "disk full",
    );
  });
  it.each([
    "invalid JSON",
    JSON.stringify({ ...intent(), createdAt: -1800001, phase: "waiting" }),
    JSON.stringify({
      ...intent(),
      route: "https://other.invalid",
      phase: "waiting",
    }),
  ])("rejects corrupt, expired or foreign-route records", async (saved) => {
    const s = setup();
    s.values.set("lumio-image-selection-v1", saved);
    await s.manager.bind("account-a");
    expect(s.manager.peek()).toBeNull();
  });
  it("persists the granted asset before normalization, so a restart can finish processing", async () => {
    const s = setup();
    const processing = deferred<typeof image>();
    s.normalize.mockReturnValueOnce(processing.promise);
    await s.manager.bind("account-a");
    const task = s.manager.select(intent());
    await vi.waitFor(() => expect(s.normalize).toHaveBeenCalledOnce());
    expect(JSON.parse([...s.values.values()][0])).toMatchObject({
      phase: "asset",
      asset,
    });
    const recreated = createSelectionManager(s.options);
    await recreated.bind("account-a");
    await recreated.recover();
    expect(recreated.take("account-a", intent().route)?.image).toEqual(image);
    processing.resolve(image);
    await task;
  });
  it("blocks duplicate launch while a selection is pending", async () => {
    const s = setup();
    const wait = deferred<SelectionResult>();
    s.launch.mockReturnValue(wait.promise);
    await s.manager.bind("account-a");
    const task = s.manager.select(intent());
    await vi.waitFor(() => expect(s.launch).toHaveBeenCalledOnce());
    await expect(s.manager.select(intent("two"))).rejects.toThrow(
      "上次选图尚未结束",
    );
    expect(s.launch).toHaveBeenCalledOnce();
    wait.resolve(result);
    await task;
  });
  it("foreground recovery does not unlock a picker that is still open", async () => {
    const s = setup();
    const wait = deferred<SelectionResult>();
    s.launch.mockReturnValue(wait.promise);
    await s.manager.bind("account-a");
    const task = s.manager.select(intent());
    await vi.waitFor(() => expect(s.launch).toHaveBeenCalledOnce());
    await s.manager.recover();
    await expect(s.manager.select(intent("two"))).rejects.toThrow(
      "上次选图尚未结束",
    );
    expect(s.launch).toHaveBeenCalledOnce();
    expect(s.manager.peek()?.id).toBe("one");
    wait.resolve(result);
    await task;
    expect(s.manager.take("account-a", intent().route)?.id).toBe("one");
  });
  it("rejects a competing selection that passed the initial check before recovery completed", async () => {
    const s = setup();
    const reading = deferred<SelectionResult | null>();
    const waiting = deferred<SelectionResult>();
    s.pending.mockReturnValueOnce(reading.promise);
    s.launch.mockReturnValueOnce(waiting.promise);
    await s.manager.bind("account-a");
    const first = s.manager.select(intent());
    const second = s.manager.select(intent("two"));
    const rejectedSecond = expect(second).rejects.toThrow("上次选图尚未结束");
    await vi.waitFor(() => expect(s.pending).toHaveBeenCalledOnce());
    reading.resolve(null);
    await rejectedSecond;
    expect(s.launch).toHaveBeenCalledOnce();
    expect(s.manager.peek()?.id).toBe("one");
    waiting.resolve({ canceled: true });
    await first;
    expect(s.manager.take("account-a", intent().route)?.id).toBe("one");
  });
  it("does not open a second system picker after switching accounts while the first is open", async () => {
    const s = setup();
    const wait = deferred<SelectionResult>();
    s.launch.mockReturnValueOnce(wait.promise);
    await s.manager.bind("account-a");
    const task = s.manager.select(intent());
    await vi.waitFor(() => expect(s.launch).toHaveBeenCalledOnce());
    await s.manager.bind("account-b");
    await expect(
      s.manager.select(intent("two", "account-b")),
    ).rejects.toThrow("上次选图尚未结束");
    expect(s.launch).toHaveBeenCalledOnce();
    wait.resolve(result);
    await task;
    expect(s.normalize).not.toHaveBeenCalled();
    await s.manager.select(intent("two", "account-b"));
    expect(s.manager.take("account-b", intent().route)?.id).toBe("two");
  });
  it("foreground recovery shares image processing with the normal callback", async () => {
    const s = setup();
    const processing = deferred<typeof image>();
    s.normalize.mockReturnValueOnce(processing.promise);
    await s.manager.bind("account-a");
    const selection = s.manager.select(intent());
    await vi.waitFor(() => expect(s.normalize).toHaveBeenCalledOnce());
    const recovery = s.manager.recover();
    await vi.waitFor(() => expect(s.pending).toHaveBeenCalled());
    // Allow the foreground recovery continuation to run before completing processing.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(s.normalize).toHaveBeenCalledOnce();
    processing.resolve(image);
    await Promise.all([selection, recovery]);
    expect(s.manager.take("account-a", intent().route)?.image).toEqual(image);
  });
  it("drains an unowned OS result before creating a new selection", async () => {
    const s = setup();
    const wait = deferred<SelectionResult>();
    s.pending.mockResolvedValueOnce(result);
    s.launch.mockReturnValue(wait.promise);
    await s.manager.bind("account-b");
    const task = s.manager.select(intent("new", "account-b"));
    await vi.waitFor(() => expect(s.launch).toHaveBeenCalledOnce());
    await s.manager.recover();
    expect(s.normalize).not.toHaveBeenCalled();
    expect(s.manager.peek()?.phase).toBe("waiting");
    wait.resolve({ canceled: true });
    await task;
    expect(s.manager.take("account-b", intent().route)?.image).toBeNull();
  });
  it.each([
    { ...asset, uri: "https://unexpected.invalid/image" },
    { ...asset, uri: "file:///bad\npath.jpg" },
    { ...asset, width: -1 },
    { ...asset, width: 100_000, height: 100_000 },
    null,
  ])(
    "discards an invalid saved asset without passing it to the native decoder",
    async (savedAsset) => {
      const s = setup();
      s.values.set(
        "lumio-image-selection-v1",
        JSON.stringify({
          ...intent(),
          phase: "asset",
          asset: savedAsset,
        }),
      );
      await s.manager.bind("account-a");
      await s.manager.recover();
      expect(s.normalize).not.toHaveBeenCalled();
      expect(s.manager.peek()).toBeNull();
      expect(s.values.size).toBe(0);
    },
  );
  it("rejects malformed decoder output instead of persisting it as a ready image", async () => {
    const s = setup();
    s.normalize.mockResolvedValue({
      ...image,
      uri: "file:///temporary-output",
    });
    await s.manager.bind("account-a");
    await s.manager.select(intent());
    expect(s.manager.take("account-a", intent().route)).toMatchObject({
      image: null,
      error: expect.any(String),
    });
  });
  it("an error returned by the OS becomes a recoverable message, without an image", async () => {
    const s = setup();
    s.values.set(
      "lumio-image-selection-v1",
      JSON.stringify({ ...intent(), phase: "waiting" }),
    );
    s.pending.mockResolvedValue({ code: "E_PICKER", message: "picker failed" });
    await s.manager.bind("account-a");
    await s.manager.recover();
    expect(s.manager.take("account-a", intent().route)).toMatchObject({
      image: null,
      error: "picker failed",
    });
  });
  it("a late normalization cannot overwrite a newer selection", async () => {
    const s = setup();
    const processing = deferred<typeof image>();
    s.normalize.mockReturnValueOnce(processing.promise);
    await s.manager.bind("account-a");
    const first = s.manager.select(intent());
    await vi.waitFor(() => expect(s.normalize).toHaveBeenCalledOnce());
    s.manager.discard("one");
    await s.manager.select(intent("two"));
    processing.resolve({ ...image, width: 10 });
    await first;
    expect(s.manager.take("account-a", intent().route)).toMatchObject({
      id: "two",
      image,
    });
  });
});

describe("fixed product image selection recovery", () => {
  it("recovers only the original account and fixed version after recreating the manager", async () => {
    const s = setup();
    await s.manager.bind("account-a");
    const selection = {
      ...intent(),
      route: "/watermark/product-apply?productId=product&versionId=v1",
      target: "logo:signature",
    };
    await s.manager.select(selection);
    const recreated = createSelectionManager(s.options);
    await recreated.bind("account-a");
    expect(
      recreated.take(
        "account-a",
        "/watermark/product-apply?productId=product&versionId=v2",
      ),
    ).toBeNull();
    expect(recreated.take("account-b", selection.route)).toBeNull();
    expect(recreated.take("account-a", selection.route)?.image).toEqual(image);
  });
});
