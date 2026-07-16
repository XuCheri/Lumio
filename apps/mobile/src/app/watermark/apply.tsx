import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, Download, ImagePlus } from "lucide-react-native";

import { SaveImageSheet } from "@/components/watermark/save-sheet";
import { E } from "@/components/watermark/theme";
import { isWeChat, notify } from "@/lib/watermark/notify";
import { useKeyboardInset } from "@/lib/watermark/use-keyboard-inset";
import { api } from "@/lib/api";
import { pickImage, type PickedImage } from "@/lib/watermark/pick-image";
import { useWatermarkFlows } from "@/store/watermark-flows";
import { mockWatermarkFlows, type SlotValues } from "@lumio/shared";

/**
 * 一键套用页：买家选一个流程 → 上传自己的图 → 改文字槽位 → 预览 → 导出成品。
 * 预览与导出走同一条 api.applyWatermarkFlow 接缝（二期切服务端重放，UI 不动）。
 */

export default function ApplyFlowScreen() {
  const router = useRouter();
  const { flowId } = useLocalSearchParams<{ flowId: string }>();
  const { myFlows } = useWatermarkFlows();
  const flow = useMemo(
    () => myFlows.find((f) => f.id === flowId) ?? mockWatermarkFlows.find((f) => f.id === flowId) ?? null,
    [flowId, myFlows],
  );

  const [img, setImg] = useState<PickedImage | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [logos, setLogos] = useState<Record<string, string>>({});
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [saveUrl, setSaveUrl] = useState<string | null>(null);
  const kbInset = useKeyboardInset();

  const textSlots = useMemo(() => flow?.slots.filter((s) => s.kind === "text") ?? [], [flow]);
  const logoSlots = useMemo(() => flow?.slots.filter((s) => s.kind === "logoImage") ?? [], [flow]);
  // 必填校验（审查 bug：logo 槽位没入口、缺 required 也不拦截 → 付费流程套出"无水印成品"）
  const missingRequired = useMemo(
    () => logoSlots.filter((s) => s.required && !logos[s.id] && !s.default).map((s) => s.label),
    [logoSlots, logos],
  );

  // 预览：图/文字变化后防抖重渲（长边 ≤900 提速），与导出同一条 solve+重放路径
  useEffect(() => {
    if (!flow || !img || Platform.OS !== "web") return;
    let alive = true;
    const timer = setTimeout(async () => {
      setRendering(true);
      try {
        const long = 900;
        const scale = Math.min(1, long / Math.max(img.width, img.height));
        const values: SlotValues = { base: img.uri, ...texts, ...logos };
        const r = await api.applyWatermarkFlow(flow, values, {
          width: Math.max(1, Math.round(img.width * scale)),
          height: Math.max(1, Math.round(img.height * scale)),
        });
        if (alive) setPreviewUrl(r.url);
      } catch {
        if (alive) setPreviewUrl(null);
      } finally {
        if (alive) setRendering(false);
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [flow, img, texts, logos]);

  async function onPick() {
    const picked = await pickImage();
    if (picked) setImg(picked);
    else if (Platform.OS !== "web") notify("选图", "一键套用目前仅 H5 支持，原生端稍后接入。");
  }

  async function onPickLogo(slotId: string) {
    const picked = await pickImage({ maxLong: 1024 });
    if (picked) setLogos((m) => ({ ...m, [slotId]: picked.uri }));
    else if (Platform.OS !== "web") notify("上传 Logo", "目前仅 H5 支持，原生端稍后接入。");
  }

  async function onExport() {
    if (!flow || !img) return;
    if (missingRequired.length) {
      notify("还差一步", `该流程需要先上传：${missingRequired.join("、")}`);
      return;
    }
    if (Platform.OS !== "web") {
      notify("导出", "MVP 仅 H5 支持；原生端走服务端渲染（三期）。");
      return;
    }
    setExporting(true);
    try {
      const r = await api.applyWatermarkFlow(flow, { base: img.uri, ...texts, ...logos }, { width: img.width, height: img.height });
      if (isWeChat()) {
        setSaveUrl(r.url); // 微信屏蔽 a[download]：改为长按图片保存
      } else {
        const a = document.createElement("a");
        a.href = r.url;
        a.download = `lumio-${flow.meta.title}.png`;
        a.click();
      }
    } catch (e) {
      notify("导出失败", e instanceof Error ? e.message : String(e));
    } finally {
      setExporting(false);
    }
  }

  if (!flow) {
    return (
      <View style={{ flex: 1, backgroundColor: E.screen, alignItems: "center", justifyContent: "center", gap: 12 }}>
        <Text style={{ color: E.text, fontSize: 15, fontWeight: "800" }}>流程不存在或已删除</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: E.accent, fontSize: 14, fontWeight: "800" }}>返回</Text>
        </Pressable>
      </View>
    );
  }

  const previewAspect = img ? img.width / img.height : 1;

  return (
    <View style={{ flex: 1, backgroundColor: E.screen }}>
      <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
        {/* 顶栏 */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 12, backgroundColor: E.chrome }}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <ChevronLeft color={E.text} size={24} strokeWidth={2.4} />
            <Text style={{ color: E.text, fontSize: 15, fontWeight: "900" }} numberOfLines={1}>
              {flow.meta.title}
            </Text>
          </Pressable>
          <Text style={{ color: E.muted, fontSize: 12, fontWeight: "700" }}>by {flow.meta.sellerName}</Text>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 16 + kbInset }} keyboardShouldPersistTaps="handled">
          {/* 预览 */}
          <View style={{ borderRadius: 12, overflow: "hidden", backgroundColor: E.canvas, aspectRatio: previewAspect, alignItems: "center", justifyContent: "center" }}>
            {previewUrl ? (
              <Image source={{ uri: previewUrl }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
            ) : img ? (
              <ActivityIndicator color={E.accent} />
            ) : (
              <View style={{ alignItems: "center", gap: 10, padding: 26 }}>
                <ImagePlus color={E.muted} size={40} strokeWidth={1.6} />
                <Text style={{ color: E.muted, fontSize: 13, fontWeight: "700" }}>选择你的图片，一键套用这套水印流程</Text>
              </View>
            )}
            {rendering && previewUrl ? (
              <View style={{ position: "absolute", right: 10, top: 10 }}>
                <ActivityIndicator color={E.accent} size="small" />
              </View>
            ) : null}
          </View>

          {/* 选图 */}
          <Pressable onPress={onPick} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 13, borderRadius: 14, backgroundColor: img ? E.chip : E.accent, borderWidth: img ? 1 : 0, borderColor: E.border }}>
            <ImagePlus color={img ? E.text : "#fff"} size={18} />
            <Text style={{ color: img ? E.text : "#fff", fontSize: 14, fontWeight: "900" }}>{img ? "换一张图" : "选择我的图片"}</Text>
          </Pressable>

          {/* Logo 槽位（审查 bug：付费 Logo 流程之前没有上传入口，套用出"无水印成品"） */}
          {logoSlots.length ? (
            <View style={{ gap: 10 }}>
              <Text style={{ fontSize: 11, fontWeight: "900", color: E.muted, letterSpacing: 1 }}>上传素材{missingRequired.length ? "（必填）" : ""}</Text>
              {logoSlots.map((s) => (
                <Pressable key={s.id} onPress={() => onPickLogo(s.id)} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, backgroundColor: E.chip, borderWidth: 1.5, borderColor: logos[s.id] ? E.border : s.required ? E.accent : E.border }}>
                  {logos[s.id] ? (
                    <Image source={{ uri: logos[s.id] }} style={{ width: 40, height: 40, borderRadius: 8 }} contentFit="cover" />
                  ) : (
                    <View style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: E.track, alignItems: "center", justifyContent: "center" }}>
                      <ImagePlus color={E.muted} size={18} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: E.text, fontSize: 13.5, fontWeight: "800" }}>{s.label}</Text>
                    <Text style={{ color: E.muted, fontSize: 11.5, fontWeight: "600" }}>{logos[s.id] ? "点击更换" : s.required ? "必填 · 点击上传" : "选填 · 点击上传"}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}

          {/* 文字槽位 */}
          {textSlots.length ? (
            <View style={{ gap: 10 }}>
              <Text style={{ fontSize: 11, fontWeight: "900", color: E.muted, letterSpacing: 1 }}>替换文字（不填用原文）</Text>
              {textSlots.map((s) => (
                <View key={s.id} style={{ gap: 4 }}>
                  <Text style={{ color: E.muted, fontSize: 12, fontWeight: "700" }}>{s.label}</Text>
                  <TextInput
                    value={texts[s.id] ?? ""}
                    onChangeText={(v) => setTexts((t) => ({ ...t, [s.id]: v }))}
                    placeholder={s.default ?? ""}
                    placeholderTextColor={E.muted}
                    style={{ color: E.text, backgroundColor: E.chip, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, fontWeight: "700", borderWidth: 1, borderColor: E.border }}
                  />
                </View>
              ))}
            </View>
          ) : null}

          {/* 导出 */}
          {missingRequired.length && img ? (
            <Text style={{ color: E.accent, fontSize: 12, fontWeight: "700", textAlign: "center" }}>还需上传：{missingRequired.join("、")}，成品才会带水印</Text>
          ) : null}
          <Pressable onPress={onExport} disabled={!img || exporting || missingRequired.length > 0} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 14, backgroundColor: E.accent, opacity: !img || exporting || missingRequired.length > 0 ? 0.45 : 1 }}>
            {exporting ? <ActivityIndicator color="#fff" size="small" /> : <Download color="#fff" size={18} />}
            <Text style={{ color: "#fff", fontSize: 15, fontWeight: "900" }}>{exporting ? "生成中…" : "导出高清成品"}</Text>
          </Pressable>
          <Text style={{ color: E.muted, fontSize: 11, fontWeight: "600", textAlign: "center" }}>
            成品按你的原图分辨率生成 · 正式版由服务端渲染并嵌入隐形溯源水印
          </Text>
        </ScrollView>
      </SafeAreaView>
      {saveUrl ? <SaveImageSheet url={saveUrl} onClose={() => setSaveUrl(null)} /> : null}
    </View>
  );
}
