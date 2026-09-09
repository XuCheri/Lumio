import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, Sparkles, Type, Wand2 } from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";

import { GalleryGroup, Screen, WhiteEdgeWash } from "@/components/ui";
import { api } from "@/lib/api";
import { USE_REAL_API } from "@/lib/http";
import { CloudDraftList } from "@/components/watermark/cloud-draft-list";
import { watermarkRequestId } from "@/lib/watermark/cloud-drafts";
import { gachaDetailImages } from "@/lib/gacha-assets";
import { useWatermarkFlows } from "@/store/watermark-flows";
import {
  displayFont,
  imageCardEdge,
  imageTextBubble,
  imageTextBubbleCompact,
  imageTitleInk,
  imageTitleWashColors,
  softCardEdge,
  useTokens,
} from "@/theme/tokens";

const TEMPLATE_HEIGHTS = [214, 180, 188, 220, 204, 190];

export default function WatermarkScreen() {
  const t = useTokens();
  const router = useRouter();
  const { data: templates } = useQuery({
    queryKey: ["wmTemplates"],
    queryFn: api.getWatermarkTemplates,
  });
  const { data: shopFlows } = useQuery({
    queryKey: ["wmFlows"],
    queryFn: api.getWatermarkFlows,
  });
  const { myFlows } = useWatermarkFlows();
  // as Href：expo-router 类型化路由在 dev server 启动时才为新路由生成类型；运行时正常。
  const openEditor = (params?: Record<string, string>) =>
    router.push({
      pathname: "/watermark/editor",
      params: {
        ...params,
        ...(USE_REAL_API && !params?.draftId
          ? { fresh: watermarkRequestId() }
          : {}),
      },
    } as unknown as Href);
  const openApply = (flowId: string) =>
    router.push({
      pathname: "/watermark/apply",
      params: { flowId },
    } as unknown as Href);

  const flowCards = [
    ...(!USE_REAL_API ? myFlows : []).map((f) => ({ f, mine: true })),
    ...(shopFlows ?? []).map((f) => ({ f, mine: false })),
  ];
  const templateCards = templates ?? [];

  return (
    <Screen horizontalPadding={22}>
      <View>
        <Text
          style={{
            color: t.aqua,
            fontSize: 11,
            fontWeight: "800",
            letterSpacing: 2.2,
          }}
        >
          WATERMARK STUDIO
        </Text>
        <Text
          style={{
            color: t.fg,
            fontSize: 27,
            lineHeight: 36,
            fontWeight: "900",
            fontFamily: displayFont,
          }}
        >
          水印坊
        </Text>
      </View>

      {/* 说明退到一条轻量分隔信息，不再单独占一张实体卡。 */}
      <View
        className="flex-row items-center"
        style={{
          gap: 10,
          paddingBottom: 14,
          borderBottomWidth: 0.7,
          borderStyle: "dashed",
          borderColor: t.glassBorder,
        }}
      >
        <ShieldCheck color={t.aqua} size={19} strokeWidth={2.1} />
        <View style={{ flex: 1 }}>
          <Text className="text-[14px] font-black text-fg">
            {USE_REAL_API ? "创作水印 · 保存与复用" : "双层防盗 · 隐形溯源"}
          </Text>
          <Text className="text-[11px] font-bold text-fg-muted">
            {USE_REAL_API
              ? "把文字、图片和绘画组合成自己的水印流程"
              : "显性展示保护 + 买家盲水印，可反查溯源 ID"}
          </Text>
        </View>
      </View>

      {/* 两个编辑入口共用一张主视觉，操作直接压在画面内。 */}
      <View
        style={{
          height: 196,
          overflow: "hidden",
          ...imageCardEdge(23),
        }}
      >
        {templates?.[0]?.previewUrl ? (
          <Image
            source={gachaDetailImages.related[1]}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
            transition={160}
          />
        ) : (
          <View style={{ flex: 1, backgroundColor: t.surfaceMuted }} />
        )}
        <LinearGradient
          colors={imageTitleWashColors}
          locations={[0.56, 0.8, 1]}
          style={{
            position: "absolute",
            inset: 0,
            padding: 17,
            justifyContent: "flex-end",
          }}
        >
          <WhiteEdgeWash radius={23} />
          <View
            style={{
              ...imageTextBubble,
              alignSelf: "flex-start",
              maxWidth: "100%",
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                color: imageTitleInk,
                fontSize: 20,
                fontWeight: "900",
                fontFamily: displayFont,
              }}
            >
              给作品留下自己的光
            </Text>
            <View style={{ flexDirection: "row", gap: 18, marginTop: 7 }}>
              <Pressable
                onPress={() => openEditor({ kind: "text" })}
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <Type color={imageTitleInk} size={16} strokeWidth={2.3} />
                <Text
                  style={{
                    color: imageTitleInk,
                    fontSize: 12.5,
                    fontWeight: "800",
                  }}
                >
                  文字水印
                </Text>
              </Pressable>
              <Pressable
                onPress={() => openEditor({ kind: "logo" })}
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <Sparkles color={imageTitleInk} size={16} strokeWidth={2.3} />
                <Text
                  style={{
                    color: imageTitleInk,
                    fontSize: 12.5,
                    fontWeight: "800",
                  }}
                >
                  LOGO 水印
                </Text>
              </Pressable>
            </View>
          </View>
        </LinearGradient>
      </View>

      {/* 水印流程：编辑器「存流程」的成果 + 官方示例；点开一键套用到自己的图 */}
      {USE_REAL_API ? (
        <CloudDraftList />
      ) : (
        <GalleryGroup>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ height: 188 }}
            contentContainerStyle={{ gap: 10, paddingRight: 4 }}
          >
            {flowCards.map(({ f }, index) => (
              <Pressable
                key={f.id}
                onPress={() => openApply(f.id)}
                className="overflow-hidden active:opacity-90"
                style={{
                  width: index === 0 ? 170 : 138,
                  height: index === 0 ? 188 : 156,
                  marginTop: index === 0 ? 0 : 32,
                  ...imageCardEdge(18),
                }}
              >
                <View className="h-full items-center justify-center bg-surface-muted">
                  {f.meta.coverUrl ? (
                    <Image
                      source={
                        gachaDetailImages.gifts[
                          index % gachaDetailImages.gifts.length
                        ] ?? f.meta.coverUrl
                      }
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                      transition={160}
                    />
                  ) : (
                    <Wand2 color={t.fgMuted} size={26} strokeWidth={1.8} />
                  )}
                  <LinearGradient
                    colors={imageTitleWashColors}
                    locations={[0.56, 0.8, 1]}
                    style={{
                      position: "absolute",
                      inset: 0,
                      justifyContent: "flex-end",
                      padding: 11,
                    }}
                  >
                    <WhiteEdgeWash radius={18} />
                    <View
                      style={{
                        ...imageTextBubbleCompact,
                        alignSelf: "flex-start",
                        maxWidth: "100%",
                      }}
                    >
                      <Text
                        style={{
                          color: imageTitleInk,
                          fontSize: 13,
                          fontWeight: "900",
                        }}
                        numberOfLines={1}
                      >
                        {f.meta.title}
                      </Text>
                    </View>
                  </LinearGradient>
                  {index === 0 ? (
                    <View
                      pointerEvents="none"
                      style={{
                        position: "absolute",
                        top: 13,
                        left: 13,
                        ...imageTextBubbleCompact,
                      }}
                    >
                      <Text
                        style={{
                          color: imageTitleInk,
                          fontSize: 15,
                          fontWeight: "900",
                          fontFamily: displayFont,
                        }}
                      >
                        水印流程
                      </Text>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            ))}
            {!flowCards.length ? (
              <View className="bg-white/20 px-4 py-6" style={softCardEdge(12)}>
                <Text className="text-[12px] font-bold text-fg-muted">
                  在编辑器里点「存流程」，你的打水印流程会出现在这里
                </Text>
              </View>
            ) : null}
          </ScrollView>
        </GalleryGroup>
      )}

      <View className="flex-row" style={{ gap: 10 }}>
        {[0, 1].map((column) => (
          <View key={column} style={{ flex: 1, gap: 10 }}>
            {templateCards
              .filter((_, itemIndex) => itemIndex % 2 === column)
              .map((tpl, itemIndex) => {
                const index = itemIndex * 2 + column;
                return (
                  <Pressable
                    key={tpl.id}
                    onPress={() =>
                      openEditor(
                        tpl.flowId ? { flowId: tpl.flowId } : undefined,
                      )
                    }
                    style={{
                      height: TEMPLATE_HEIGHTS[index % TEMPLATE_HEIGHTS.length],
                      ...imageCardEdge(20),
                    }}
                    className="overflow-hidden bg-white/20 active:opacity-90"
                  >
                    <View className="h-full">
                      <Image
                        source={
                          gachaDetailImages.stickers[
                            index % gachaDetailImages.stickers.length
                          ] ?? tpl.previewUrl
                        }
                        style={{ width: "100%", height: "100%" }}
                        contentFit="cover"
                        transition={160}
                      />
                      <LinearGradient
                        colors={imageTitleWashColors}
                        locations={[0.56, 0.8, 1]}
                        style={{
                          position: "absolute",
                          inset: 0,
                          justifyContent: "flex-end",
                          padding: 12,
                        }}
                      >
                        <WhiteEdgeWash radius={20} />
                        <View
                          style={{
                            ...imageTextBubbleCompact,
                            alignSelf: "flex-start",
                            maxWidth: "100%",
                          }}
                        >
                          <Text
                            style={{
                              color: imageTitleInk,
                              fontSize: 13.5,
                              fontWeight: "900",
                            }}
                            numberOfLines={1}
                          >
                            {tpl.name}
                          </Text>
                        </View>
                      </LinearGradient>
                      {index === 0 ? (
                        <View
                          pointerEvents="none"
                          style={{
                            position: "absolute",
                            top: 13,
                            left: 13,
                            ...imageTextBubbleCompact,
                          }}
                        >
                          <Text
                            style={{
                              color: imageTitleInk,
                              fontSize: 15,
                              fontWeight: "900",
                              fontFamily: displayFont,
                            }}
                          >
                            水印模板
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
          </View>
        ))}
      </View>
    </Screen>
  );
}
