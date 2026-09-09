import { describe, expect, it, vi } from "vitest";
import {
  accountEditorStorage,
  restoreAccountEditor,
} from "./account-editor-storage";

const { read, write } = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn() }));
vi.mock("../storage", () => ({ appStorage: { getItem: read } }));
vi.mock("./flow-storage", () => ({ debouncedSafeStorage: { setItem: write } }));

describe("account editor persistence", () => {
  it("does not restore an old account when its asynchronous read completes after switching", async () => {
    let release!: (value: string) => void;
    read.mockImplementation((key: string) =>
      key.endsWith("account-A")
        ? new Promise<string>((resolve) => {
            release = resolve;
          })
        : JSON.stringify({ state: { title: "B draft" } }),
    );
    const a = vi.fn(),
      b = vi.fn(),
      readyA = vi.fn(),
      readyB = vi.fn();
    const first = restoreAccountEditor("A", () => {}, a, readyA);
    await restoreAccountEditor("B", () => {}, b, readyB);
    release(JSON.stringify({ state: { title: "A private draft" } }));
    await first;
    expect(a).not.toHaveBeenCalled();
    expect(readyA).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledWith({ title: "B draft" });
    expect(readyB).toHaveBeenCalledOnce();
    write.mockClear();
    accountEditorStorage.setItem("unused-global-key", "B edits");
    expect(write).toHaveBeenCalledWith("lumio-wm-editor-account-B", "B edits");
  });
  it("does not overwrite a saved account while resetting/loading and never saves a guest under the last account", async () => {
    write.mockClear();
    read.mockResolvedValue(JSON.stringify({ state: { title: "saved" } }));
    await restoreAccountEditor(
      "C",
      () => {
        accountEditorStorage.setItem("old", "empty reset");
      },
      () => {
        accountEditorStorage.setItem("old", "hydrated");
      },
      () => {},
    );
    expect(write).not.toHaveBeenCalled();
    accountEditorStorage.setItem("old", "C changes");
    expect(write).toHaveBeenCalledWith(
      "lumio-wm-editor-account-C",
      "C changes",
    );
    write.mockClear();
    await restoreAccountEditor(
      null,
      () => {},
      () => {},
      () => {},
    );
    accountEditorStorage.setItem("old", "guest");
    expect(write).not.toHaveBeenCalled();
  });
});
