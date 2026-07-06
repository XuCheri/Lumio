import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTokens } from "@/theme/tokens";

const REASONS = ["侵权盗图 / 未授权使用", "色情低俗", "垃圾广告", "人身攻击 / 引战", "血腥暴力", "其他违规"];

/** 帖子举报弹层（mock）：选原因 → 提交成功提示 → 自动关闭。 */
export function ReportSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTokens();
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const submit = () => {
    setDone(true);
    timer.current = setTimeout(() => {
      setDone(false);
      onClose();
    }, 1300);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(22,36,63,0.5)", justifyContent: "flex-end" }}>
        <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: t.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
          <SafeAreaView edges={["bottom"]}>
            <View style={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 18 }}>
              <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: t.border, alignSelf: "center", marginBottom: 14 }} />
              {done ? (
                <View style={{ paddingVertical: 36, alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 34 }}>✅</Text>
                  <Text style={{ fontWeight: "800", fontSize: 15, color: t.fg }}>已收到举报</Text>
                  <Text style={{ fontSize: 12, fontWeight: "600", color: t.fgMuted }}>审核团队会尽快处理，感谢守护社区～</Text>
                </View>
              ) : (
                <>
                  <Text style={{ fontWeight: "900", fontSize: 16, color: t.fg, textAlign: "center", marginBottom: 14 }}>举报该动态</Text>
                  <View style={{ gap: 8 }}>
                    {REASONS.map((r) => (
                      <Pressable key={r} onPress={submit} style={{ height: 48, borderRadius: 14, borderWidth: 1, borderColor: t.border, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ fontWeight: "700", fontSize: 14, color: t.fg }}>{r}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable onPress={onClose} style={{ marginTop: 12, height: 48, borderRadius: 14, backgroundColor: t.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontWeight: "800", fontSize: 14, color: t.fgMuted }}>取消</Text>
                  </Pressable>
                </>
              )}
            </View>
          </SafeAreaView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
