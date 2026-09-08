import { useSyncExternalStore } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "@/store/session";
import { authClient, USE_REAL_API } from "@/lib/http";

export function SessionNotice() {
  const { ready, restorationError, message, restore } = useSession();
  const storageError = useSyncExternalStore(
    authClient.subscribe,
    authClient.hasPersistenceError,
    () => false,
  );
  if (
    !USE_REAL_API ||
    (ready && !restorationError && !message && !storageError)
  )
    return null;
  const text = !ready
    ? "正在恢复登录…"
    : restorationError
      ? "暂时无法确认登录状态，请检查网络后重试。"
      : message || "设备存储暂不可用，本次登录或退出可能无法在重启后保留。";
  return (
    <SafeAreaView edges={["top"]} style={{ backgroundColor: "#edf8fc" }}>
      <View
        accessibilityRole={ready ? "alert" : undefined}
        style={{ padding: 12, gap: 8 }}
      >
        <Text style={{ color: "#234d62", fontSize: 12 }}>{text}</Text>
        {restorationError && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="重试登录状态"
            onPress={() => void restore()}
          >
            <Text style={{ color: "#137e9d" }}>重试登录状态</Text>
          </Pressable>
        )}
        {ready && message && !restorationError && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭登录提示"
            onPress={() => useSession.setState({ message: "" })}
          >
            <Text style={{ color: "#137e9d" }}>关闭提示</Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}
