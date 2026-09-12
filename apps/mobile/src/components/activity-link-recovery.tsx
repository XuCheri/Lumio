import { useEffect } from "react";
import { AppState } from "react-native";
import {
  useNavigationContainerRef,
  useRouter,
  useUnstableGlobalHref,
  type Href,
} from "expo-router";
import { activityLinks } from "@/lib/navigation/activity-links";
import {
  recoverActivityLink,
  recreatedLinkPath,
} from "@/lib/navigation/recreated-link";

/** Reconcile a fresh launch Intent when Router restored a surviving Android host. */
export function ActivityLinkRecovery() {
  const navigation = useNavigationContainerRef();
  const router = useRouter();
  // SDK 56 returns the complete local path, including encoded query parameters.
  // Validate it so a future universal-URL return value cannot become a local route.
  const href = useUnstableGlobalHref();
  useEffect(() => {
    if (!activityLinks) return;
    const recover = () =>
      recoverActivityLink(activityLinks, navigation.isReady(), (path) =>
        router.replace(path as Href),
      );
    const unsubscribeReady = navigation.addListener("ready", recover);
    recover();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") recover();
    });
    return () => {
      unsubscribeReady();
      subscription.remove();
    };
  }, [navigation, router]);
  useEffect(() => {
    if (!href.startsWith("/") || !navigation.isReady()) return;
    const path = recreatedLinkPath(`lumio://${href}`);
    if (path) activityLinks?.rememberPath(path);
  }, [href, navigation]);
  return null;
}
