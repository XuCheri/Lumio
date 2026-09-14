import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { requireNativeModule } from "expo-modules-core";
import { selectionStorage } from "./selection-storage.native";
import { normalizePickedImage } from "./pick-image.native";
import { createSelectionManager } from "./selection-manager";

type PendingResultEvents = {
  addListener(
    event: "onPendingResultAvailable",
    listener: () => void,
  ): { remove(): void };
};

/** The patched Android picker notifies after publishing its atomic pending result. */
export function subscribeImageSelectionResult(listener: () => void) {
  if (Platform.OS !== "android") return () => {};
  const subscription = requireNativeModule<PendingResultEvents>(
    "ExponentImagePicker",
  ).addListener("onPendingResultAvailable", listener);
  return () => subscription.remove();
}

export const imageSelection =
  Platform.OS === "android"
    ? createSelectionManager({
        storage: selectionStorage,
        launch: () =>
          ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            allowsMultipleSelection: false,
            allowsEditing: false,
            quality: 1,
            exif: false,
          }),
        pending: () => ImagePicker.getPendingResultAsync(),
        normalize: normalizePickedImage,
      })
    : null;
