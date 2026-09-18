import { useEffect, useState } from "react";
import { AppState } from "react-native";
import type { EntitlementLibraryItem } from "@lumio/shared";
import {
  currentPermissionState,
  permissionStateLabel,
  watchPermissionExpiry,
} from "@/lib/asset-library-state";
import { AssetText } from "./common";

export function PermissionStatus({
  entitlement,
  reason = false,
}: {
  entitlement: Pick<
    EntitlementLibraryItem,
    "permissionState" | "expiresAt" | "unavailableReason"
  >;
  reason?: boolean;
}) {
  const [, rerender] = useState(0);
  const { permissionState, expiresAt, unavailableReason } = entitlement;
  useEffect(() => {
    const update = () => rerender((value) => value + 1);
    let stop = watchPermissionExpiry(expiresAt, update);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        update();
        stop();
        stop = watchPermissionExpiry(expiresAt, update);
      }
    });
    return () => {
      stop();
      subscription.remove();
    };
  }, [expiresAt]);
  const state = currentPermissionState(permissionState, expiresAt);
  const detail = state === "expired" ? "权益已到期" : unavailableReason;
  return (
    <>
      <AssetText>{permissionStateLabel[state]}</AssetText>
      {reason && detail ? <AssetText>{detail}</AssetText> : null}
    </>
  );
}
