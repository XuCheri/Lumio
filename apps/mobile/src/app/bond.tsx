import { useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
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
import {
  formatDayLabel,
  useAccountAccess,
  useBondStatus,
} from "@/hooks/use-account";
import { api } from "@/lib/api";
import { accountQueryKeys } from "@/lib/account-query";
import { useBond, type BondType } from "@/store/bond";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTextOnLightInk,
  imageTitleInk,
  imageTitleMuted,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";
import { relationshipLabel } from "@lumio/shared";

const INK = "#091116";

/** 情侣/闺蜜绑定：交换邀请码绑定，解锁双人专属奖池。 */
export default function BondScreen() {
  const t = useTokens();
  const router = useRouter();
  const queryClient = useQueryClient();
  const account = useAccountAccess();
  const bond = useBondStatus();
  const localBond = useBond();
  const [type, setType] = useState<BondType>("couple");
  const [code, setCode] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmUnbind, setConfirmUnbind] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inviteCode = bond.code ?? (account.isRealApi ? "" : localBond.myCode);
  const partnerName = bond.partner?.nickname ?? "";
  const partnerAvatar = bond.partner?.avatarUrl;
  const anniversary = formatDayLabel(bond.anniversary);

  const showToast = (message: string) => {
    setToast(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 2200);
  };

  const rememberBond = (view: typeof bond) => {
    queryClient.setQueryData(accountQueryKeys.bond(account.userId), view);
  };

  useEffect(() => {
    if (!account.enabled || bond.status !== "none") return;
    let cancelled = false;
    void api
      .inviteBond(type)
      .then((view) => {
        if (!cancelled) rememberBond(view);
      })
      .catch((error: unknown) => {
        if (!cancelled) showToast((error as Error).message);
      });
    return () => {
      cancelled = true;
    };
    // 仅在进入未绑定态时向服务端要一次邀请码
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account.enabled, bond.status]);

  async function onSelectType(next: BondType) {
    setType(next);
    if (!account.isRealApi || !account.enabled || bond.status === "bonded") return;
    try {
      rememberBond(await api.inviteBond(next));
    } catch (error) {
      showToast((error as Error).message);
    }
  }

  async function copyInvite() {
    if (!inviteCode) {
      showToast("邀请码还在生成，稍后再试");
      return;
    }
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteCode);
        showToast("邀请码已复制～");
        return;
      }
    } catch {
      /* fall through */
    }
    showToast("长按邀请码即可复制");
  }

  const doBind = async () => {
    if (busy) return;
    if (account.isRealApi) {
      setBusy(true);
      try {
        rememberBond(await api.acceptBond(code));
        setCode("");
        showToast("绑定成功");
      } catch (error) {
        showToast((error as Error).message);
      } finally {
        setBusy(false);
      }
      return;
    }
    const result = localBond.bind(code, type);
    if (!result.ok) showToast(result.reason ?? "绑定失败");
  };

  async function doUnbind() {
    setConfirmUnbind(false);
    if (account.isRealApi) {
      try {
        rememberBond(await api.releaseBond());
      } catch (error) {
        showToast((error as Error).message);
      }
      return;
    }
    localBond.unbind();
  }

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
              imageCardEdge(24),
            ]}
          >
            <Image
              source={require("../../assets/gacha/pool-couple-bound.jpg")}
              style={{ width: "100%", height: "100%" }}
              contentFit="cover"
              transition={180}
            />
            <LinearGradient
              colors={imageTitleWashColors}
              locations={[0.56, 0.8, 1]}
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
                    backgroundColor: "rgba(255,255,255,0.62)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <HeartHandshake
                    size={19}
                    color={imageTextOnLightInk}
                    strokeWidth={1.8}
                  />
                </View>
                {bond.status === "bonded" && partnerAvatar ? (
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
                      source={{ uri: partnerAvatar ?? undefined }}
                      style={{
                        width: "100%",
                        height: "100%",
                        borderRadius: 27,
                      }}
                      contentFit="cover"
                    />
                  </View>
                ) : null}
              </View>

              <View
                style={[
                  imageTextBubble,
                  { alignSelf: "flex-start", maxWidth: "100%" },
                ]}
              >
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      color: imageTitleInk,
                      fontSize: 24,
                      fontWeight: "900",
                      fontFamily: displayFont,
                      flexShrink: 1,
                    }}
                  >
                    {bond.status === "bonded"
                      ? `${bond.type ? relationshipLabel[bond.type] : ""}绑定 · ${partnerName}`
                      : "和 TA 绑定，解锁双人专属池"}
                  </Text>
                  {bond.status === "bonded" ? (
                    <BadgeCheck color="#BDEBFA" size={18} strokeWidth={2.3} />
                  ) : null}
                </View>
                <Text
                  numberOfLines={1}
                  style={{
                    color: imageTitleMuted,
                    fontSize: 11.5,
                    fontWeight: "600",
                    lineHeight: 18,
                    marginTop: 7,
                    maxWidth: 560,
                  }}
                >
                  {bond.status === "bonded"
                    ? `纪念日 ${anniversary} · 双人专属池已解锁`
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
                      onPress={() => onSelectType(key)}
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
                    {inviteCode || (account.isRealApi ? "生成中…" : "")}
                  </Text>
                  <Pressable
                    onPress={() => void copyInvite()}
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
                  onPress={() => void doBind()}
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
                    {busy ? "绑定中…" : "立即绑定"}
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
                  {account.isRealApi
                    ? "互填邀请码完成绑定。邀请码由服务端签发，不能绑定自己的码。"
                    : "测试环境：输入任意 6 位以上邀请码即可模拟绑定成功。"}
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
          void doUnbind();
        }}
        onCancel={() => setConfirmUnbind(false)}
      />
    </View>
  );
}
