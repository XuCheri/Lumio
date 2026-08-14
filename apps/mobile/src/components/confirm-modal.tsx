import type { ReactNode } from "react";
import { Modal, Pressable, Text, View } from "react-native";

import { softCardEdge, useTokens } from "@/theme/tokens";

/** 跨平台确认弹窗（退出登录 / 注销账号等）。RN Modal，Web/原生通用。 */
export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = "确认",
  cancelLabel = "取消",
  danger,
  loading,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useTokens();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <Pressable
        onPress={onCancel}
        style={{
          flex: 1,
          backgroundColor: "rgba(18,46,60,0.34)",
          alignItems: "center",
          justifyContent: "center",
          padding: 32,
        }}
      >
        <Pressable
          onPress={() => {
            /* 吞掉卡片内点击，避免误关 */
          }}
          style={[
            {
              width: "100%",
              maxWidth: 380,
              backgroundColor: t.glassBg,
              borderRadius: 24,
              borderWidth: 1.5,
              borderColor: "rgba(255,255,255,0.82)",
              padding: 24,
            },
            softCardEdge(24),
          ]}
        >
          <Text
            style={{
              fontWeight: "800",
              fontSize: 18,
              color: t.fg,
              marginBottom: message ? 10 : 18,
            }}
          >
            {title}
          </Text>
          {message ? (
            <Text
              style={{
                fontSize: 13,
                fontWeight: "600",
                color: t.fgMuted,
                lineHeight: 20,
                marginBottom: 18,
              }}
            >
              {message}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable
              onPress={onCancel}
              style={{
                flex: 1,
                height: 46,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: t.glassBorder,
                backgroundColor: t.surfaceMuted,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }}>
                {cancelLabel}
              </Text>
            </Pressable>
            <Pressable
              onPress={loading ? undefined : onConfirm}
              style={[
                {
                  flex: 1,
                  height: 46,
                  borderRadius: 16,
                  backgroundColor: danger ? t.danger : t.aqua,
                  alignItems: "center",
                  justifyContent: "center",
                },
                softCardEdge(16),
              ]}
            >
              <Text style={{ fontWeight: "800", fontSize: 15, color: "#fff" }}>
                {loading ? "请稍候…" : confirmLabel}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
