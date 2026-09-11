export const SELECTION_MAX_BYTES = 24 * 1024 * 1024;
const POINTER = "lumio-image-selection-file-v1";
const ownFile = (name: unknown): name is string =>
  typeof name === "string" && /^[0-9a-f-]{36}\.json$/.test(name);

type PointerStorage = {
  getItem(key: string): unknown;
  setItem(key: string, value: string): unknown;
  removeItem(key: string): unknown;
};
type SelectionFiles = {
  write(name: string, value: string): Promise<void>;
  read(name: string): Promise<string>;
  size(name: string): Promise<number>;
  remove(name: string): Promise<void>;
  list(): Promise<string[]>;
};

/** Called serially by the selection manager. Only the small commit pointer uses SQLite. */
export function createSelectionStorage(
  pointers: PointerStorage,
  files: SelectionFiles,
  newId: () => string,
) {
  const prune = async (keep: string | null) => {
    for (const name of await files.list())
      if (ownFile(name) && name !== keep) await files.remove(name);
  };
  return {
    async getItem() {
      const name = await pointers.getItem(POINTER);
      if (!ownFile(name)) {
        await pointers.removeItem(POINTER);
        await prune(null);
        return null;
      }
      // Files left by an interrupted write are never treated as committed records.
      await prune(name).catch(() => {});
      const size = await files.size(name);
      if (size <= 0 || size > SELECTION_MAX_BYTES) {
        await this.removeItem();
        return null;
      }
      return files.read(name);
    },
    async setItem(_key: string, value: string) {
      const name = `${newId()}.json`;
      if (!ownFile(name)) throw new Error("无法保存选图进度");
      try {
        await files.write(name, value);
        if ((await files.size(name)) > SELECTION_MAX_BYTES)
          throw new Error("当前编辑内容太大，请先保存流程后再选择图片");
        // Publish only after the entire file has been written and closed. An
        // interrupted write preserves the previous complete record and pointer.
        await pointers.setItem(POINTER, name);
      } catch (error) {
        // A storage error can be ambiguous; never delete a possibly committed file.
        try {
          if ((await pointers.getItem(POINTER)) !== name)
            await files.remove(name);
        } catch {
          /* Retry orphan cleanup on the next hydration. */
        }
        throw error;
      }
      // Failure to collect an old file does not undo a successful commit.
      await prune(name).catch(() => {});
    },
    async removeItem() {
      await pointers.removeItem(POINTER);
      await prune(null);
    },
  };
}
