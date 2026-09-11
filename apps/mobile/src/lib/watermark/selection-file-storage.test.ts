import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSelectionStorage,
  SELECTION_MAX_BYTES,
} from "./selection-file-storage";

const directories: string[] = [];
afterEach(async () => {
  for (const path of directories.splice(0))
    await rm(path, { recursive: true, force: true });
});
async function setup() {
  const path = await mkdtemp(join(tmpdir(), "lumio-selection-storage-"));
  directories.push(path);
  const pointers = new Map<string, string>([["auth", "unchanged"]]);
  const pointerStorage = {
    getItem: (key: string) => pointers.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      if (value.length > 100)
        throw new Error("SQLite must contain only the small pointer");
      pointers.set(key, value);
    }),
    removeItem: (key: string) => {
      pointers.delete(key);
    },
  };
  const files = {
    write: vi.fn(async (name: string, data: string) => {
      await writeFile(join(path, name), data);
    }),
    read: vi.fn((name: string) => readFile(join(path, name), "utf8")),
    size: async (name: string) =>
      (await stat(join(path, name)).catch(() => ({ size: 0 }))).size,
    remove: async (name: string) => {
      await rm(join(path, name), { force: true });
    },
    list: () => readdir(path),
  };
  return {
    path,
    pointers,
    pointerStorage,
    files,
    storage: createSelectionStorage(pointerStorage, files, randomUUID),
  };
}

describe("image recovery file commits", () => {
  it("round trips a snapshot larger than the Android SQLite quota through real files", async () => {
    const s = await setup();
    const data = JSON.stringify({
      image: "a".repeat(7 * 1024 * 1024),
      text: "保留水印",
    });
    await s.storage.setItem("selection", data);
    const restarted = createSelectionStorage(
      s.pointerStorage,
      s.files,
      randomUUID,
    );
    expect(await restarted.getItem()).toBe(data);
    expect(s.pointers.get("auth")).toBe("unchanged");
    expect([...s.pointers.values()].every((v) => v.length < 100)).toBe(true);
    await restarted.removeItem();
    expect(await s.files.list()).toEqual([]);
    expect(s.pointers).toEqual(new Map([["auth", "unchanged"]]));
  });
  it("preserves the previous snapshot when a file write is interrupted", async () => {
    const s = await setup();
    await s.storage.setItem("selection", "complete");
    s.files.write.mockImplementationOnce(async (name) => {
      await writeFile(join(s.path, name), "partial");
      throw new Error("disk full");
    });
    await expect(s.storage.setItem("selection", "new")).rejects.toThrow(
      "disk full",
    );
    expect(await s.storage.getItem()).toBe("complete");
    expect(await s.files.list()).toHaveLength(1);
  });
  it("preserves the old commit on pointer failure and cleans an orphan left by process death", async () => {
    const s = await setup();
    await s.storage.setItem("selection", "old");
    s.pointerStorage.setItem.mockImplementationOnce(() => {
      throw new Error("pointer failure");
    });
    await expect(s.storage.setItem("selection", "new")).rejects.toThrow(
      "pointer failure",
    );
    await s.files.write(`${randomUUID()}.json`, "orphan");
    expect(await s.storage.getItem()).toBe("old");
    expect(await s.files.list()).toHaveLength(1);
    await s.storage.setItem("selection", "replacement");
    expect(await s.storage.getItem()).toBe("replacement");
    expect(await s.files.list()).toHaveLength(1);
  });
  it("never reads a path from a corrupt pointer and leaves unrelated files alone", async () => {
    const s = await setup();
    s.pointers.set("lumio-image-selection-file-v1", "../auth.json");
    await writeFile(join(s.path, "unrelated.txt"), "keep");
    expect(await s.storage.getItem()).toBeNull();
    expect(s.files.read).not.toHaveBeenCalled();
    expect(await s.files.list()).toEqual(["unrelated.txt"]);
  });
  it("bounds actual UTF-8 bytes and checks saved file size before reading", async () => {
    const s = await setup();
    await s.storage.setItem("selection", "small");
    await expect(
      s.storage.setItem("selection", "水".repeat(SELECTION_MAX_BYTES / 3 + 1)),
    ).rejects.toThrow("太大");
    expect(await s.storage.getItem()).toBe("small");
    const committed = s.pointers.get("lumio-image-selection-file-v1")!;
    await s.files.write(committed, "a".repeat(SELECTION_MAX_BYTES + 1));
    s.files.read.mockClear();
    expect(await s.storage.getItem()).toBeNull();
    expect(s.files.read).not.toHaveBeenCalled();
    expect(await s.files.list()).toEqual([]);
  });
});
