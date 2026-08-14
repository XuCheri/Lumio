import { useRef, useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import {
  BadgeCheck,
  ChevronLeft,
  Copy,
  HeartHandshake,
  Sparkles,
} from "lucide-react-native";

import { ConfirmModal } from "@/components/confirm-modal";
import { SceneBackground } from "@/components/scene-bg";
import { WhiteEdgeWash } from "@/components/ui";
import { useBond, type BondType } from "@/store/bond";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";
import { relationshipLabel } from "@lumio/shared";

const INK = "#091116";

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

  const showToast = (message: string) => {
    setToast(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 2200);
  };

  const doBind = () => {
    const result = bond.bind(code, type);
    if (!result.ok) showToast(result.reason ?? "绑定失败");
  };

  return (
    <View className="flex-1">
      <SceneBackground variant="tide" />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View
          style={{
            width: "100%",
            maxWidth: 760,
            alignSelf: "center",
            height: 54,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 22,
          }}
        >
          <Pressable
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/(tabs)/profile")
            }
            hitSlop={10}
            style={{
              position: "absolute",
              left: 22,
              width: 38,
              height: 38,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ChevronLeft size={22} color={t.fg} strokeWidth={2.2} />
          </Pressable>
          <Text
            style={{
              fontWeight: "800",
              fontSize: 18,
              fontFamily: displayFont,
              color: t.fg,
            }}
          >
            情侣 / 闺蜜绑定
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={{
            width: "100%",
            maxWidth: 760,
            alignSelf: "center",
            paddingHorizontal: 22,
            paddingTop: 8,
            gap: 16,
            paddingBottom: 44,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              {
                height: 250,
                overflow: "hidden",
                backgroundColor: "rgba(255,255,255,0.16)",
              },
              softCardEdge(24),
            ]}
          >
            <Image
              source={require("../../assets/gacha/pool-couple-bound.jpg")}
              style={{ width: "100%", height: "100%" }}
              contentFit="cover"
              transition={180}
            />
            <LinearGradient
              colors={[
                "rgba(7,17,22,0.04)",
                "rgba(7,17,22,0.12)",
                "rgba(7,17,22,0.90)",
              ]}
              locations={[0, 0.42, 1]}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                bottom: 0,
                padding: 20,
                justifyContent: "space-between",
              }}
            >
              <WhiteEdgeWash radius={24} />
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                }}
              >
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 19,
                    backgroundColor: "rgba(7,17,22,0.46)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <HeartHandshake size={19} color="#fff" strokeWidth={1.8} />
                </View>
                {bond.status === "bonded" ? (
                  <View
                    style={{
                      width: 58,
                      height: 58,
                      borderRadius: 29,
                      padding: 2,
                      backgroundColor: "rgba(255,255,255,0.62)",
                    }}
                  >
                    <Image
                      source={{ uri: bond.partnerAvatar }}
                      style={{
                        width: "100%",
                        height: "100%",
                        borderRadius: 27,
                      }}
                      contentFit="cover"
                    />
                  </View>
                ) : (
                  <Text
                    style={{
                      color: "rgba(255,255,255,0.72)",
                      fontSize: 9.5,
                      fontWeight: "800",
                      letterSpacing: 2,
                    }}
                  >
                    LUMIO TOGETHER
                  </Text>
                )}
              </View>

              <View>
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                >
                  <Text
                    style={{
                      color: "#fff",
                      fontSize: 24,
                      fontWeight: "900",
                      fontFamily: displayFont,
                      textShadowColor: "rgba(0,0,0,0.28)",
                      textShadowOffset: { width: 0, height: 1 },
                      textShadowRadius: 7,
                    }}
                  >
                    {bond.status === "bonded"
                      ? `${bond.type ? relationshipLabel[bond.type] : ""}绑定 · ${bond.partnerName}`
                      : "和 TA 绑定，解锁双人专属池"}
                  </Text>
                  {bond.status === "bonded" ? (
                    <BadgeCheck color="#BDEBFA" size={18} strokeWidth={2.3} />
                  ) : null}
                </View>
                <Text
                  style={{
                    color: "rgba(255,255,255,0.76)",
                    fontSize: 11.5,
                    fontWeight: "600",
                    lineHeight: 18,
                    marginTop: 7,
                    maxWidth: 560,
                  }}
                >
                  {bond.status === "bonded"
                    ? `纪念日 ${bond.anniversary} · 双人专属池已解锁`
                    : "互填邀请码完成绑定，获得配对头像、纪念日与情侣 / 闺蜜专属奖池"}
                </Text>
              </View>
            </LinearGradient>
          </View>

          {bond.status === "bonded" ? (
            <>
              <Pressable
                onPress={() => router.push("/pool/pool-couple-bound" as Href)}
                style={({ pressed }) => ({
                  height: 54,
                  backgroundColor: INK,
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "row",
                  gap: 8,
                  opacity: pressed ? 0.76 : 1,
                  ...softCardEdge(18),
                })}
              >
                <Sparkles size={17} color="#fff" strokeWidth={2.2} />
                <Text
                  style={{ fontWeight: "900", fontSize: 15, color: "#fff" }}
                >
                  进入双人专属扭蛋池
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setConfirmUnbind(true)}
                hitSlop={10}
                style={{ alignSelf: "center", padding: 8 }}
              >
                <Text
                  style={{ fontWeight: "800", fontSize: 12.5, color: t.danger }}
                >
                  解除绑定
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <View
                style={{
                  flexDirection: "row",
                  gap: 24,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingVertical: 3,
                }}
              >
                {(
                  [
                    ["couple", "情侣"],
                    ["bestie", "闺蜜"],
                  ] as const
                ).map(([key, label]) => {
                  const active = type === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => setType(key)}
                      style={{
                        height: 38,
                        minWidth: 76,
                        alignItems: "center",
                        justifyContent: "center",
                        borderBottomWidth: active ? 2 : 0,
                        borderBottomColor: t.fg,
                      }}
                    >
                      <Text
                        style={{
                          fontWeight: "900",
                          fontSize: 14,
                          color: active ? t.fg : t.fgMuted,
                        }}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View
                style={[
                  {
                    backgroundColor: "rgba(255,255,255,0.28)",
                    padding: 18,
                    gap: 8,
                  },
                  softCardEdge(20),
                ]}
              >
                <Text
                  style={{
                    fontSize: 10.5,
                    fontWeight: "700",
                    color: t.fgMuted,
                    letterSpacing: 0.4,
                  }}
                >
                  我的邀请码 · 发给 TA
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <Text
                    selectable
                    style={{
                      fontWeight: "900",
                      fontSize: 22,
                      color: t.fg,
                      letterSpacing: 1.4,
                      flex: 1,
                    }}
                  >
                    {bond.myCode}
                  </Text>
                  <Pressable
                    onPress={() => showToast("邀请码已复制～")}
                    hitSlop={8}
                    style={({ pressed }) => ({
                      height: 34,
                      paddingHorizontal: 12,
                      borderRadius: 17,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      backgroundColor: "rgba(255,255,255,0.38)",
                      opacity: pressed ? 0.65 : 1,
                    })}
                  >
                    <Copy size={14} color={t.aqua} strokeWidth={2.4} />
                    <Text
                      style={{ fontSize: 12, fontWeight: "900", color: t.aqua }}
                    >
                      复制
                    </Text>
                  </Pressable>
                </View>
              </View>

              <View
                style={[
                  {
                    gap: 11,
                    backgroundColor: "rgba(255,255,255,0.24)",
                    padding: 16,
                  },
                  softCardEdge(21),
                ]}
              >
                <TextInput
                  value={code}
                  onChangeText={setCode}
                  placeholder="输入 TA 的邀请码"
                  placeholderTextColor={t.fgMuted}
                  autoCapitalize="characters"
                  returnKeyType="done"
                  onSubmitEditing={doBind}
                  style={{
                    height: 52,
                    backgroundColor: "rgba(255,255,255,0.62)",
                    paddingHorizontal: 18,
                    fontSize: 14,
                    fontWeight: "700",
                    color: t.fg,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.82)",
                  }}
                />
                <Pressable
                  onPress={doBind}
                  style={({ pressed }) => ({
                    height: 52,
                    backgroundColor: INK,
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: pressed ? 0.76 : 1,
                    ...softCardEdge(18),
                  })}
                >
                  <Text
                    style={{ fontWeight: "900", fontSize: 15, color: "#fff" }}
                  >
                    立即绑定
                  </Text>
                </Pressable>
                <Text
                  style={{
                    fontSize: 10.5,
                    fontWeight: "600",
                    color: t.fgMuted,
                    paddingHorizontal: 3,
                  }}
                >
                  测试环境：输入任意 6 位以上邀请码即可模拟绑定成功。
                </Text>
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      {toast ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: 90,
            left: 0,
            right: 0,
            alignItems: "center",
          }}
        >
          <View
            style={{
              backgroundColor: "rgba(9,17,22,0.92)",
              borderRadius: 18,
              paddingHorizontal: 18,
              paddingVertical: 10,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>
              {toast}
            </Text>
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
