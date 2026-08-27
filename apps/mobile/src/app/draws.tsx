import { Image } from "expo-image";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, Dices } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { formatDayLabel, useAccountDraws } from "@/hooks/use-account";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";
import { drawModeLabel, rarityLabel } from "@lumio/shared";

function formatDrawTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return formatDayLabel(value);
  return `${date.getMonth() + 1}.${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export default function DrawsScreen() {
  const t = useTokens();
  const router = useRouter();
  const drawsQuery = useAccountDraws(30);
  const items = drawsQuery.data?.items ?? [];
  const emptyText =
    drawsQuery.account.isRealApi && drawsQuery.account.enabled && drawsQuery.isPending
      ? "正在同步抽取记录…"
      : drawsQuery.account.isRealApi && !drawsQuery.account.enabled
        ? "登录后查看抽取记录"
        : "暂无抽取记录，去扭蛋池抽一发吧～";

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
            抽取记录
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={{
            width: "100%",
            maxWidth: 760,
            alignSelf: "center",
            paddingHorizontal: 22,
            paddingBottom: 40,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              {
                backgroundColor: "rgba(255,255,255,0.28)",
                padding: items.length === 0 ? 0 : 12,
                overflow: "hidden",
              },
              softCardEdge(22),
            ]}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: items.length === 0 ? 18 : 5,
                paddingTop: items.length === 0 ? 18 : 4,
                paddingBottom: 11,
              }}
            >
              <Text
                style={{
                  color: t.fg,
                  fontSize: 13,
                  fontWeight: "900",
                  fontFamily: displayFont,
                }}
              >
                最近抽取
              </Text>
              <Text
                style={{
                  color: t.fgMuted,
                  fontSize: 9.5,
                  fontWeight: "800",
                  letterSpacing: 1.3,
                }}
              >
                {items.length} DRAWS
              </Text>
            </View>

            {items.length === 0 ? (
              <View
                style={{ padding: 38, paddingTop: 24, alignItems: "center" }}
              >
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: "rgba(255,255,255,0.36)",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 11,
                  }}
                >
                  <Dices size={19} color={t.aqua} strokeWidth={2} />
                </View>
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: "700",
                    color: t.fgMuted,
                    textAlign: "center",
                  }}
                >
                  {emptyText}
                </Text>
              </View>
            ) : (
              items.map((draw) => (
                <View
                  key={draw.id}
                  style={{
                    paddingVertical: 12,
                    paddingHorizontal: 6,
                    borderTopWidth: 0.6,
                    borderTopColor: "rgba(255,255,255,0.48)",
                    gap: 8,
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Text
                      style={{ fontSize: 13, fontWeight: "800", color: t.fg }}
                    >
                      {drawModeLabel[draw.mode]} · {draw.quantity} 抽
                    </Text>
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        color: t.fgMuted,
                      }}
                    >
                      {formatDrawTime(draw.createdAt)}
                    </Text>
                  </View>
                  <Text
                    style={{ fontSize: 11, fontWeight: "600", color: t.fgMuted }}
                  >
                    {draw.chargedDiamonds > 0
                      ? `消耗 ${draw.chargedDiamonds} 钻`
                      : "会员免费 / 未扣钻"}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {draw.results.map((item) => (
                      <View
                        key={`${draw.id}-${item.position}`}
                        style={{ width: 64, alignItems: "center", gap: 4 }}
                      >
                        {item.thumbUrl ? (
                          <Image
                            source={{ uri: item.thumbUrl }}
                            style={{
                              width: 56,
                              height: 56,
                              borderRadius: 12,
                            }}
                            contentFit="cover"
                          />
                        ) : (
                          <View
                            style={{
                              width: 56,
                              height: 56,
                              borderRadius: 12,
                              backgroundColor: "rgba(255,255,255,0.36)",
                            }}
                          />
                        )}
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 9,
                            fontWeight: "700",
                            color: t.fgMuted,
                          }}
                        >
                          {rarityLabel[item.rarity]}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
