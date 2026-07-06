import { useRef, useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { BadgeCheck, ChevronLeft, Copy } from "lucide-react-native";

import { ConfirmModal } from "@/components/confirm-modal";
import { useBond, type BondType } from "@/store/bond";
import { shadow, useTokens } from "@/theme/tokens";
import { relationshipLabel } from "@lumio/shared";

/** 情侣/闺蜜绑定：交换邀请码绑定（mock），解锁双人专属奖池。 */
export default function BondScreen() {
  const t = useTokens();
  const router = useRouter();
  const bond = useBond();
  const [type, setType] = useState<BondType>("couple");
  const [code, setCode] = useState("");
  const [toast, setToast] = useState("");
  const [confirmUnbind, setConfirmUnbind] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (m: string) => {
    setToast(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 2200);
  };

  const doBind = () => {
    const r = bond.bind(code, type);
    if (!r.ok) showToast(r.reason ?? "绑定失败");
  };

  return (
    <View className="flex-1 bg-bg">
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ height: 48, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 10 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))} hitSlop={8}>
            <ChevronLeft size={24} color={t.fg} strokeWidth={2.4} />
          </Pressable>
          <Text style={{ fontWeight: "900", fontSize: 18, color: t.fg }}>情侣 / 闺蜜绑定</Text>
        </View>

        <ScrollView contentContainerStyle={{ padding: 18, gap: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {bond.status === "bonded" ? (
            <>
              {/* 已绑定 */}
              <View style={[{ borderRadius: 22, backgroundColor: t.violet, padding: 20, alignItems: "center", gap: 10, overflow: "hidden" }, shadow(t, "md")]}>
                <View style={{ position: "absolute", width: 140, height: 140, borderRadius: 70, backgroundColor: "rgba(255,255,255,0.16)", top: -46, right: -30 }} />
                <Image source={{ uri: bond.partnerAvatar }} style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 3, borderColor: "#fff" }} contentFit="cover" />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={{ fontWeight: "900", fontSize: 18, color: "#fff" }}>{bond.type ? relationshipLabel[bond.type] : ""}绑定 · {bond.partnerName}</Text>
                  <BadgeCheck color="#fff" size={17} strokeWidth={2.4} />
                </View>
                <Text style={{ fontSize: 12, fontWeight: "700", color: "rgba(255,255,255,0.92)" }}>纪念日 {bond.anniversary} · 双人专属池已解锁</Text>
              </View>

              <Pressable onPress={() => router.push("/pool/pool-couple-bound" as Href)} style={[{ height: 52, borderRadius: 16, backgroundColor: t.gold, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}>
                <Text style={{ fontWeight: "900", fontSize: 15, color: "#fff" }}>💞 进入双人专属扭蛋池</Text>
              </Pressable>
              <Pressable onPress={() => setConfirmUnbind(true)} style={{ height: 48, borderRadius: 16, borderWidth: 1, borderColor: t.border, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontWeight: "800", fontSize: 14, color: t.danger }}>解除绑定</Text>
              </Pressable>
            </>
          ) : (
            <>
              {/* 未绑定：介绍卡 */}
              <View style={[{ borderRadius: 22, backgroundColor: t.violet, padding: 20, overflow: "hidden" }, shadow(t, "md")]}>
                <View style={{ position: "absolute", width: 140, height: 140, borderRadius: 70, backgroundColor: "rgba(255,255,255,0.16)", top: -46, right: -30 }} />
                <Text style={{ fontSize: 30 }}>💞</Text>
                <Text style={{ fontWeight: "900", fontSize: 19, color: "#fff", marginTop: 8 }}>和 TA 绑定，解锁双人专属池</Text>
                <Text style={{ fontSize: 12, fontWeight: "600", color: "rgba(255,255,255,0.92)", marginTop: 6, lineHeight: 18 }}>
                  互填邀请码完成绑定，解锁情侣/闺蜜专属奖池与配对头像，还会记录你们的纪念日。
                </Text>
              </View>

              {/* 选类型 */}
              <View style={{ flexDirection: "row", gap: 10 }}>
                {([["couple", "💑 情侣"], ["bestie", "👭 闺蜜"]] as const).map(([k, l]) => {
                  const on = type === k;
                  return (
                    <Pressable key={k} onPress={() => setType(k)} style={{ flex: 1, height: 52, borderRadius: 16, borderWidth: 2, borderColor: on ? t.aqua : t.border, backgroundColor: on ? t.aqua + "14" : t.surface, alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ fontWeight: "900", fontSize: 15, color: on ? t.aqua : t.fgMuted }}>{l}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* 我的邀请码 */}
              <View style={[{ borderRadius: 16, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, padding: 16, gap: 6 }, shadow(t, "sm")]}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: t.fgMuted }}>我的邀请码（发给 TA）</Text>
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <Text style={{ fontWeight: "900", fontSize: 20, color: t.fg, letterSpacing: 1, flex: 1 }}>{bond.myCode}</Text>
                  <Pressable onPress={() => showToast("邀请码已复制～")} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Copy size={14} color={t.aqua} strokeWidth={2.4} />
                    <Text style={{ fontSize: 12.5, fontWeight: "800", color: t.aqua }}>复制</Text>
                  </Pressable>
                </View>
              </View>

              {/* 输入对方邀请码 */}
              <View style={{ gap: 10 }}>
                <TextInput
                  value={code}
                  onChangeText={setCode}
                  placeholder="输入 TA 的邀请码，如 LUMIO-TA-0002"
                  placeholderTextColor={t.fgMuted}
                  autoCapitalize="characters"
                  returnKeyType="done"
                  onSubmitEditing={doBind}
                  style={[{ height: 50, borderRadius: 16, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, paddingHorizontal: 14, fontSize: 14, fontWeight: "700", color: t.fg }, shadow(t, "sm")]}
                />
                <Pressable onPress={doBind} style={[{ height: 52, borderRadius: 16, backgroundColor: t.aqua, alignItems: "center", justifyContent: "center" }, shadow(t, "sm")]}>
                  <Text style={{ fontWeight: "900", fontSize: 15, color: "#fff" }}>立即绑定</Text>
                </Pressable>
                <Text style={{ fontSize: 10.5, fontWeight: "600", color: t.fgMuted }}>测试环境：输入任意 6 位以上邀请码即可模拟绑定成功。</Text>
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      {toast ? (
        <View style={{ position: "absolute", bottom: 90, left: 0, right: 0, alignItems: "center" }}>
          <View style={{ backgroundColor: "rgba(22,36,63,0.92)", borderRadius: 14, paddingHorizontal: 18, paddingVertical: 10 }}>
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{toast}</Text>
          </View>
        </View>
      ) : null}

      <ConfirmModal
        visible={confirmUnbind}
        title="解除绑定"
        message="解除后将失去双人专属池的抽取资格，纪念日记录也会清除。确定要解除吗？"
        confirmLabel="解除绑定"
        danger
        onConfirm={() => {
          setConfirmUnbind(false);
          bond.unbind();
        }}
        onCancel={() => setConfirmUnbind(false)}
      />
    </View>
  );
}
