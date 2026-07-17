import { Image } from "expo-image";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Eye, Lock, ShieldCheck, Sparkles, Type, Wand2 } from "lucide-react-native";
import { Pressable, ScrollView, Text, View } from "react-native";

import { Card, Pill, PrimaryButton, Screen, ScreenHeader, SectionHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useWatermarkFlows } from "@/store/watermark-flows";
import { useTokens } from "@/theme/tokens";

export default function WatermarkScreen() {
  const t = useTokens();
  const router = useRouter();
  const { data: templates } = useQuery({ queryKey: ["wmTemplates"], queryFn: api.getWatermarkTemplates });
  const { data: shopFlows } = useQuery({ queryKey: ["wmFlows"], queryFn: api.getWatermarkFlows });
  const { myFlows } = useWatermarkFlows();
  // as Href：expo-router 类型化路由在 dev server 启动时才为新路由生成类型；运行时正常。
  const openEditor = (params?: Record<string, string>) =>
    router.push({ pathname: "/watermark/editor", params } as unknown as Href);
  const openApply = (flowId: string) =>
    router.push({ pathname: "/watermark/apply", params: { flowId } } as unknown as Href);

  const flowCards = [
    ...myFlows.map((f) => ({ f, mine: true })),
    ...(shopFlows ?? []).map((f) => ({ f, mine: false })),
  ];

  return (
    <Screen>
      <ScreenHeader kicker="WATERMARK STUDIO" title="水印坊" />

      {/* 双层防盗说明 —— 护城河 */}
      <Card className="p-4">
        <View className="flex-row items-center" style={{ gap: 12 }}>
          <View className="h-12 w-12 items-center justify-center rounded-2xl bg-positive/15">
            <ShieldCheck color={t.positive} size={24} strokeWidth={2.3} />
          </View>
          <View style={{ flex: 1 }}>
            <Text className="text-[16px] font-black text-fg">双层防盗 · 隐形溯源</Text>
            <Text className="text-[12px] font-bold text-fg-muted">
              显性水印保护展示，隐形盲水印绑定买家——图片外流可反查溯源 ID
            </Text>
          </View>
        </View>
      </Card>

      {/* 自定义水印入口 */}
      <View className="flex-row" style={{ gap: 8 }}>
        <Pressable onPress={() => openEditor({ kind: "text" })} className="flex-1 items-center rounded-2xl border border-border bg-surface p-4 active:opacity-80" style={{ gap: 8 }}>
          <View className="h-11 w-11 items-center justify-center rounded-full bg-aqua/15">
            <Type color={t.aqua} size={20} strokeWidth={2.3} />
          </View>
          <Text className="text-[14px] font-black text-fg">文字水印</Text>
          <Text className="text-[11px] font-bold text-fg-muted">自定义文案/字体</Text>
        </Pressable>
        <Pressable onPress={() => openEditor({ kind: "logo" })} className="flex-1 items-center rounded-2xl border border-border bg-surface p-4 active:opacity-80" style={{ gap: 8 }}>
          <View className="h-11 w-11 items-center justify-center rounded-full bg-violet/15">
            <Sparkles color={t.violet} size={20} strokeWidth={2.3} />
          </View>
          <Text className="text-[14px] font-black text-fg">LOGO 水印</Text>
          <Text className="text-[11px] font-bold text-fg-muted">上传图案/印章</Text>
        </Pressable>
      </View>

      {/* 水印流程：编辑器「存流程」的成果 + 官方示例；点开一键套用到自己的图 */}
      <SectionHeader title="水印流程 · 一键套用" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 4 }}>
        {flowCards.map(({ f, mine }) => (
          <Pressable key={f.id} onPress={() => openApply(f.id)} className="overflow-hidden rounded-2xl border border-border bg-surface active:opacity-90" style={{ width: 132 }}>
            <View className="h-[92px] items-center justify-center bg-surface-muted">
              {f.meta.coverUrl ? (
                <Image source={{ uri: f.meta.coverUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} />
              ) : (
                <Wand2 color={t.fgMuted} size={26} strokeWidth={1.8} />
              )}
              <View style={{ position: "absolute", left: 6, top: 6 }}>
                <Pill tone={mine ? "aqua" : "violet"}>{mine ? "我的" : "官方"}</Pill>
              </View>
            </View>
            <View className="p-2" style={{ gap: 2 }}>
              <Text className="text-[12.5px] font-black text-fg" numberOfLines={1}>{f.meta.title}</Text>
              <Text className="text-[10.5px] font-bold text-fg-muted">点击一键套用</Text>
            </View>
          </Pressable>
        ))}
        {!flowCards.length ? (
          <View className="rounded-2xl border border-border bg-surface px-4 py-6">
            <Text className="text-[12px] font-bold text-fg-muted">在编辑器里点「存流程」，你的打水印流程会出现在这里</Text>
          </View>
        ) : null}
      </ScrollView>

      <SectionHeader title="水印模板" action="全部" />
      <View className="flex-row flex-wrap justify-between" style={{ rowGap: 12 }}>
        {(templates ?? []).map((tpl) => (
          <Pressable key={tpl.id} onPress={() => openEditor(tpl.flowId ? { flowId: tpl.flowId } : undefined)} style={{ width: "48.5%" }} className="overflow-hidden rounded-2xl border border-border bg-surface active:opacity-90">
            <View className="h-[120px]">
              <Image source={{ uri: tpl.previewUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} />
              <View style={{ position: "absolute", right: 8, top: 8 }}>
                {tpl.free ? <Pill tone="positive">免费</Pill> : <Pill tone="gold">¥{tpl.priceCny}</Pill>}
              </View>
            </View>
            <View className="p-2.5 flex-row items-center justify-between">
              <Text className="text-[13px] font-black text-fg" numberOfLines={1}>{tpl.name}</Text>
              {tpl.free ? (
                <Eye color={t.fgMuted} size={16} strokeWidth={2.2} />
              ) : (
                <Lock color={t.gold} size={16} strokeWidth={2.2} />
              )}
            </View>
          </Pressable>
        ))}
      </View>

      <PrimaryButton label="给已购作品加水印" tone="aqua" onPress={() => openEditor()} />
    </Screen>
  );
}
