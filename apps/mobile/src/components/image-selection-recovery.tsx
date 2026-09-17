import { useEffect, useSyncExternalStore } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import {
  usePathname,
  useRouter,
  useGlobalSearchParams,
  type Href,
} from "expo-router";
import { useAccountAccess } from "@/hooks/use-account";
import {
  imageSelection,
  subscribeImageSelectionResult,
} from "@/lib/watermark/image-selection";
import { useTokens } from "@/theme/tokens";
import { selectionRoute } from "@/lib/watermark/selection-context";
import { useSession } from "@/store/session";

const noopSubscribe = () => () => {};
const zero = () => 0;
export function ImageSelectionRecovery() {
  const account = useAccountAccess();
  const restorationError = useSession((s) => s.restorationError);
  const router = useRouter();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const t = useTokens();
  useSyncExternalStore(
    imageSelection?.subscribe ?? noopSubscribe,
    imageSelection?.getRevision ?? zero,
    zero,
  );
  useEffect(() => {
    if (!imageSelection || !account.ready || restorationError) return;
    let alive = true;
    const recover = () => {
      if (!alive) return;
      void imageSelection!
        .bind(account.enabled ? account.userId : null)
        .then(() => {
          if (alive) return imageSelection!.recover();
        });
    };
    // Subscribe before the first read: a result published before subscription is
    // still pending; a later result wakes recovery even after the app is active.
    const stopResultSubscription = subscribeImageSelectionResult(recover);
    recover();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") recover();
    });
    return () => {
      alive = false;
      stopResultSubscription();
      subscription.remove();
    };
  }, [account.ready, account.enabled, account.userId, restorationError]);
  const pending = imageSelection?.peek();
  if (
    !pending ||
    !account.enabled ||
    pending.accountId !== account.userId ||
    pending.route === selectionRoute(pathname, params)
  )
    return null;
  return (
    <View style={{ backgroundColor: t.surfaceMuted, padding: 12 }}>
      <Text style={{ color: t.ink }}>
        {pending.route === "/profile/edit"
          ? "上次头像选图尚未完成，可以回到编辑资料继续。"
          : "上次选图尚未完成，可以回到原流程继续。"}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="返回上次选图流程"
        onPress={() => router.push(pending.route as Href)}
      >
        <Text style={{ color: t.ink }}>
          {pending.route === "/profile/edit" ? "返回编辑资料" : "返回流程"}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="放弃上次选图"
        onPress={() => imageSelection?.discard(pending.id)}
      >
        <Text style={{ color: t.ink }}>放弃</Text>
      </Pressable>
    </View>
  );
}
