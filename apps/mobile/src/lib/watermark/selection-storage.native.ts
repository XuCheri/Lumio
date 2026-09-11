import * as FileSystem from "expo-file-system/legacy";
import { appStorage } from "../storage";
import { watermarkRequestId } from "./cloud-drafts";
import { createSelectionStorage } from "./selection-file-storage";

function directory() {
  if (!FileSystem.documentDirectory) throw new Error("应用存储暂不可用");
  return `${FileSystem.documentDirectory}lumio-image-selection/`;
}

export const selectionStorage = createSelectionStorage(
  appStorage,
  {
    async write(name, value) {
      await FileSystem.makeDirectoryAsync(directory(), { intermediates: true });
      await FileSystem.writeAsStringAsync(`${directory()}${name}`, value);
    },
    read: (name) => FileSystem.readAsStringAsync(`${directory()}${name}`),
    async size(name) {
      const info = await FileSystem.getInfoAsync(`${directory()}${name}`);
      return info.exists && !info.isDirectory ? info.size : 0;
    },
    remove: (name) =>
      FileSystem.deleteAsync(`${directory()}${name}`, { idempotent: true }),
    async list() {
      const info = await FileSystem.getInfoAsync(directory());
      return info.exists ? FileSystem.readDirectoryAsync(directory()) : [];
    },
  },
  watermarkRequestId,
);
