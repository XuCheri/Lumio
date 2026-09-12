import "../../global.css";

import { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform, useColorScheme, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClientProvider } from "@tanstack/react-query";

import { useSession } from "@/store/session";
import { SessionNotice } from "@/components/session-notice";
import { queryClient } from "@/lib/query";
import { useTokens } from "@/theme/tokens";
import { usePurchaseRecovery } from "@/hooks/use-purchases";
import { ImageSelectionRecovery } from "@/components/image-selection-recovery";
import { ActivityLinkRecovery } from "@/components/activity-link-recovery";

function PurchaseRecovery() {
  usePurchaseRecovery();
  return null;
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const t = useTokens();
  useEffect(() => {
    void useSession.getState().restore();
  }, []);
  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: t.surfaceMuted }}
    >
      <View
        style={[
          { flex: 1, width: "100%", backgroundColor: t.bg },
          Platform.OS === "web"
            ? ({
                maxWidth: 760,
                alignSelf: "center",
                borderLeftWidth: 1,
                borderRightWidth: 1,
                borderColor: t.glassBorder,
                boxShadow: `0 0 72px ${t.shadow}33`,
                overflow: "hidden",
              } as any)
            : null,
        ]}
      >
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <PurchaseRecovery />
            <StatusBar style={scheme === "dark" ? "light" : "dark"} />
            <SessionNotice />
            <ImageSelectionRecovery />
            <ActivityLinkRecovery />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: "transparent" },
              }}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="login" />
              <Stack.Screen name="register" />
              <Stack.Screen name="forgot-password" />
              <Stack.Screen name="bind-phone" />
            </Stack>
          </QueryClientProvider>
        </SafeAreaProvider>
      </View>
    </GestureHandlerRootView>
  );
}
