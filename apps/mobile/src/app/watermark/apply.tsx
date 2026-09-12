import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { ChevronLeft, Download, ImagePlus } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { SaveImageSheet } from "@/components/watermark/save-sheet";
import { E } from "@/components/watermark/theme";
import { isWeChat, notify } from "@/lib/watermark/notify";
import { useKeyboardInset } from "@/lib/watermark/use-keyboard-inset";
import { api } from "@/lib/api";
import { authClient, USE_REAL_API } from "@/lib/http";
import { useSession } from "@/store/session";
import { useSessionHydrated } from "@/hooks/use-account";
import { useAccountRedirect } from "@/hooks/use-account-redirect";
import {
  loadCloudDraft,
  ownDraftFlow,
  assertWatermarkSession,
  watermarkRequestId,
} from "@/lib/watermark/cloud-drafts";
import { uploadRenderImage, watermarkRenders } from "@/lib/watermark/renders";
import { type PickedImage } from "@/lib/watermark/pick-image";
import { useImageSelection } from "@/lib/watermark/use-image-selection";
import {
  readSelectionImage,
  readSelectionValues,
} from "@/lib/watermark/selection-context";
import { useWatermarkFlows } from "@/store/watermark-flows";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";
import {
  mockWatermarkFlows,
  missingWatermarkInputs,
  type SlotValues,
} from "@lumio/shared";

/**
 * 一键套用页：买家选一个流程 → 上传自己的图 → 改文字槽位 → 预览 → 导出成品。
 * H5 即时预览与独立 Worker 共用渲染语义；正式账号的高清成品由云端任务生成。
 */

export default function ApplyFlowScreen() {
  const userId = useSession((s) => s.user?.id ?? "guest");
  const { draftId, flowId } = useLocalSearchParams<{
    draftId?: string;
    flowId?: string;
  }>();
  return <ApplyFlowBody key={`${userId}:${draftId ?? flowId ?? "none"}`} />;
}
function ApplyFlowBody() {
  const clientReady = useSessionHydrated();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const t = useTokens();
  const router = useRouter();
  const { flowId, draftId } = useLocalSearchParams<{
    flowId?: string;
    draftId?: string;
  }>();
  const { myFlows } = useWatermarkFlows();
  const session = useSession();
  const userId = session.user?.id;
  const draftQuery = useQuery({
    queryKey: ["account", "watermark-draft", userId, draftId],
    queryFn: () => loadCloudDraft(draftId!),
    enabled: USE_REAL_API && session.ready && session.isAuthed && !!draftId,
    retry: false,
    gcTime: 0,
  });
  const loading =
    USE_REAL_API &&
    (!clientReady || !session.ready || (!!draftId && draftQuery.isPending));
  const loadMessage = !draftId
    ? "请选择自己的云端流程"
    : (draftQuery.error?.message ?? "");
  const flow = useMemo(
    () =>
      USE_REAL_API
        ? session.isAuthed && userId && draftQuery.data
          ? ownDraftFlow(draftQuery.data.draft, draftQuery.data.recipe, userId)
          : null
        : (myFlows.find((f) => f.id === flowId) ??
          mockWatermarkFlows.find((f) => f.id === flowId) ??
          null),
    [session.isAuthed, userId, draftQuery.data, myFlows, flowId],
  );
  useAccountRedirect(
    `/watermark/apply${draftId ? `?draftId=${encodeURIComponent(draftId)}` : ""}`,
    USE_REAL_API,
  );

  const [img, setImg] = useState<PickedImage | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [logos, setLogos] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{
    flow: NonNullable<typeof flow>;
    img: PickedImage;
    texts: Record<string, string>;
    logos: Record<string, string>;
    url: string;
  } | null>(null);
  const previewUrl =
    preview?.flow === flow &&
    preview?.img === img &&
    preview?.texts === texts &&
    preview?.logos === logos
      ? preview.url
      : null;
  const [rendering, setRendering] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [picking, setPicking] = useState(false);
  const pickingRef = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [saveUrl, setSaveUrl] = useState<string | null>(null);
  const uploadIds = useRef(new Map<string, string>());
  const renderAttempt = useRef<{ fingerprint: string; id: string } | null>(
    null,
  );
  const exportBusy = useRef(false);
  const kbInset = useKeyboardInset();
  const selectionContext = () => ({ img, texts, logos });
  const selectImage = useImageSelection({
    route: `/watermark/apply${draftId ? `?draftId=${encodeURIComponent(draftId)}` : flowId ? `?flowId=${encodeURIComponent(flowId)}` : ""}`,
    ready: !loading && !!flow,
    apply(result) {
      const saved = result.context as ReturnType<typeof selectionContext>;
      if (
        !saved ||
        typeof saved.texts !== "object" ||
        typeof saved.logos !== "object"
      )
        throw new Error("Invalid selection context");
      const restoredImage = readSelectionImage(saved.img);
      const restoredTexts = readSelectionValues(saved.texts);
      const restoredLogos = readSelectionValues(saved.logos, true);
      setImg(restoredImage);
      setTexts(restoredTexts);
      setLogos(restoredLogos);
      if (!result.image) return;
      if (result.target === "base") setImg(result.image);
      else if (
        result.target.startsWith("logo:") &&
        flow?.slots.some(
          (slot) =>
            slot.kind === "logoImage" && slot.id === result.target.slice(5),
        )
      )
        setLogos({
          ...restoredLogos,
          [result.target.slice(5)]: result.image.uri,
        });
    },
  });

  const textSlots = useMemo(
    () => flow?.slots.filter((s) => s.kind === "text") ?? [],
    [flow],
  );
  const logoSlots = useMemo(
    () => flow?.slots.filter((s) => s.kind === "logoImage") ?? [],
    [flow],
  );
  // 必填校验（审查 bug：logo 槽位没入口、缺 required 也不拦截 → 付费流程套出"无水印成品"）
  const missingRequired = useMemo(
    () =>
      missingWatermarkInputs(
        flow?.slots.filter((s) => s.kind !== "baseImage") ?? [],
        { ...texts, ...logos },
      ),
    [flow, texts, logos],
  );

  // 预览：图/文字变化后防抖重渲（长边 ≤900 提速），与导出同一条 solve+重放路径
  useEffect(() => {
    if (!flow || !img || Platform.OS !== "web" || missingRequired.length)
      return;
    let alive = true;
    const timer = setTimeout(async () => {
      setPreviewError("");
      setRendering(true);
      try {
        const long = 900;
        const scale = Math.min(1, long / Math.max(img.width, img.height));
        const values: SlotValues = { base: img.uri, ...texts, ...logos };
        const r = await api.applyWatermarkFlow(flow, values, {
          width: Math.max(1, Math.round(img.width * scale)),
          height: Math.max(1, Math.round(img.height * scale)),
        });
        if (alive) setPreview({ flow, img, texts, logos, url: r.url });
      } catch {
        if (alive) {
          setPreview(null);
          setPreviewError("预览暂不可用，可以提交出图后查看成品");
        }
      } finally {
        if (alive) setRendering(false);
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [flow, img, texts, logos, missingRequired.length]);

  async function onPick() {
    if (pickingRef.current || exportBusy.current) return;
    const epoch = authClient.getEpoch();
    pickingRef.current = true;
    setPicking(true);
    try {
      await selectImage("base", selectionContext());
    } catch (error) {
      if (mounted.current && authClient.getEpoch() === epoch)
        notify(
          "选图失败",
          error instanceof Error ? error.message : "请重新选择图片",
        );
    } finally {
      pickingRef.current = false;
      if (mounted.current) setPicking(false);
    }
  }

  async function onPickLogo(slotId: string) {
    if (pickingRef.current || exportBusy.current) return;
    const epoch = authClient.getEpoch();
    pickingRef.current = true;
    setPicking(true);
    try {
      await selectImage(`logo:${slotId}`, selectionContext(), 1024);
    } catch (error) {
      if (mounted.current && authClient.getEpoch() === epoch)
        notify(
          "选图失败",
          error instanceof Error ? error.message : "请重新选择图片",
        );
    } finally {
      pickingRef.current = false;
      if (mounted.current) setPicking(false);
    }
  }

  async function onExport() {
    if (!flow || !img || exportBusy.current || pickingRef.current) return;
    if (missingRequired.length) {
      notify("还差一步", `请填写必填内容：${missingRequired.join("、")}`);
      return;
    }
    if (!USE_REAL_API && Platform.OS !== "web") {
      notify("导出", "当前支持网页端导出，原生端导出仍在开发。");
      return;
    }
    const epoch = authClient.getEpoch();
    exportBusy.current = true;
    setExporting(true);
    try {
      if (USE_REAL_API && draftId && draftQuery.data) {
        const inputMaterialId = await uploadRenderImage(
          img.uri,
          uploadIds.current,
          epoch,
        );
        const slotValues: Record<string, string> = { ...texts };
        for (const [key, uri] of Object.entries(logos))
          slotValues[key] =
            `wm-asset:${await uploadRenderImage(uri, uploadIds.current, epoch)}`;
        assertWatermarkSession(epoch);
        const fields = {
          draftId,
          draftRevision: draftQuery.data.draft.revision,
          inputMaterialId,
          slotValues,
        };
        const fingerprint = JSON.stringify(fields);
        if (renderAttempt.current?.fingerprint !== fingerprint)
          renderAttempt.current = { fingerprint, id: watermarkRequestId() };
        await watermarkRenders.create({
          ...fields,
          id: renderAttempt.current.id,
        });
        assertWatermarkSession(epoch);
        if (mounted.current) router.push("/watermark/renders" as Href);
        return;
      }
      const r = await api.applyWatermarkFlow(
        flow,
        { base: img.uri, ...texts, ...logos },
        { width: img.width, height: img.height },
      );
      if (!mounted.current || authClient.getEpoch() !== epoch) return;
      if (isWeChat()) {
        setSaveUrl(r.url); // 微信屏蔽 a[download]：改为长按图片保存
      } else {
        const a = document.createElement("a");
        a.href = r.url;
        a.download = `lumio-${flow.meta.title}.png`;
        a.click();
      }
    } catch (e) {
      if (mounted.current && authClient.getEpoch() === epoch)
        notify("导出失败", e instanceof Error ? e.message : String(e));
    } finally {
      exportBusy.current = false;
      if (mounted.current) setExporting(false);
    }
  }

  if (!flow) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: t.bg,
          alignItems: "center",
          justifyContent: "center",
          padding: 22,
        }}
      >
        <SceneBackground variant="tide" />
        <View
          style={[
            {
              width: "100%",
              maxWidth: 360,
              alignItems: "center",
              gap: 14,
              padding: 28,
              backgroundColor: "rgba(255,255,255,0.28)",
            },
            softCardEdge(23),
          ]}
        >
          <Text style={{ color: t.fg, fontSize: 15, fontWeight: "800" }}>
            {loading
              ? "正在读取你的流程…"
              : loadMessage || "流程不存在或已删除"}
          </Text>
          <Pressable
            onPress={() => router.back()}
            style={{
              height: 42,
              paddingHorizontal: 24,
              borderRadius: 14,
              backgroundColor: t.fg,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: t.bg, fontSize: 14, fontWeight: "800" }}>
              返回
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const previewAspect = img ? img.width / img.height : 1;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
        {/* 顶栏 */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 22,
            paddingVertical: 10,
            backgroundColor: t.bg,
          }}
        >
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            style={{ flexDirection: "row", alignItems: "center", gap: 2 }}
          >
            <ChevronLeft color={t.fg} size={24} strokeWidth={2.4} />
            <Text
              style={{
                color: t.fg,
                fontSize: 15,
                fontWeight: "800",
                fontFamily: displayFont,
              }}
              numberOfLines={1}
            >
              {flow.meta.title}
            </Text>
          </Pressable>
          <Text style={{ color: t.fgMuted, fontSize: 12, fontWeight: "700" }}>
            by {flow.meta.sellerName}
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 22,
            paddingVertical: 16,
            gap: 16,
            paddingBottom: 24 + kbInset,
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* 预览 */}
          <Pressable
            onPress={onPick}
            accessibilityRole="button"
            accessibilityLabel={img ? "更换套用图片" : "选择套用图片"}
            disabled={picking || exporting}
            style={({ pressed }) => [
              {
                overflow: "hidden",
                backgroundColor: E.canvas,
                aspectRatio: previewAspect,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.9 : 1,
              },
              softCardEdge(21),
            ]}
          >
            {previewUrl || img ? (
              <Image
                source={{ uri: previewUrl ?? img!.uri }}
                style={{ width: "100%", height: "100%" }}
                contentFit="contain"
              />
            ) : (
              <View style={{ alignItems: "center", gap: 10, padding: 26 }}>
                <ImagePlus color={t.fgMuted} size={40} strokeWidth={1.6} />
                <Text
                  style={{
                    color: t.fgMuted,
                    fontSize: 13,
                    fontWeight: "700",
                    textAlign: "center",
                  }}
                >
                  选择你的图片，一键套用这套水印流程
                </Text>
              </View>
            )}
            {rendering && previewUrl ? (
              <View style={{ position: "absolute", right: 10, top: 10 }}>
                <ActivityIndicator color={t.aqua} size="small" />
              </View>
            ) : null}
            {img ? (
              <View
                style={{
                  position: "absolute",
                  right: 14,
                  bottom: 14,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 12,
                  backgroundColor: "rgba(9,17,22,0.62)",
                }}
              >
                <ImagePlus color="#fff" size={15} />
                <Text
                  style={{ color: "#fff", fontSize: 12, fontWeight: "800" }}
                >
                  更换图片
                </Text>
              </View>
            ) : null}
          </Pressable>
          {picking ? (
            <Text style={{ color: t.fgMuted }}>正在读取所选图片…</Text>
          ) : null}
          {img && Platform.OS !== "web" ? (
            <Text style={{ color: t.fgMuted }}>
              待处理图片：{img.width}×{img.height}{" "}
              像素。提交后可在「我的云端出图」查看结果并保存成品。
            </Text>
          ) : null}
          {previewError ? (
            <Text accessibilityRole="alert" style={{ color: t.fgMuted }}>
              {previewError}
            </Text>
          ) : null}

          {!img ? (
            <Text
              style={{
                marginTop: -8,
                color: t.fgMuted,
                fontSize: 11,
                fontWeight: "700",
                textAlign: "center",
              }}
            >
              轻触上方画布选择图片
            </Text>
          ) : null}

          {/* Logo 槽位（审查 bug：付费 Logo 流程之前没有上传入口，套用出"无水印成品"） */}
          {logoSlots.length ? (
            <View
              style={{
                gap: 10,
                paddingVertical: 16,
                borderTopWidth: 1,
                borderBottomWidth: 1,
                borderColor: "rgba(255,255,255,0.62)",
                borderStyle: "dashed",
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "800",
                  color: t.fgMuted,
                  letterSpacing: 1,
                }}
              >
                替换图片
              </Text>
              {logoSlots.map((s) => (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityLabel={`选择${s.label}`}
                  onPress={() => onPickLogo(s.id)}
                  disabled={picking || exporting}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    padding: 11,
                    backgroundColor: logos[s.id]
                      ? "rgba(255,255,255,0.34)"
                      : "rgba(255,255,255,0.16)",
                    ...softCardEdge(16),
                  }}
                >
                  {logos[s.id] ? (
                    <Image
                      source={{ uri: logos[s.id] }}
                      style={{
                        width: 42,
                        height: 42,
                        ...softCardEdge(10),
                      }}
                      contentFit="cover"
                    />
                  ) : (
                    <View
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 10,
                        backgroundColor: t.aqua + "14",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <ImagePlus color={t.aqua} size={18} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{ color: t.fg, fontSize: 13.5, fontWeight: "800" }}
                    >
                      {s.label}
                    </Text>
                    <Text
                      style={{
                        color: t.fgMuted,
                        fontSize: 11.5,
                        fontWeight: "600",
                      }}
                    >
                      {logos[s.id]
                        ? "点击更换"
                        : s.required
                          ? "必填 · 点击上传"
                          : "选填 · 不上传保留原图"}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}

          {/* 文字槽位 */}
          {textSlots.length ? (
            <View style={{ gap: 12, paddingVertical: 4 }}>
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "800",
                  color: t.fgMuted,
                  letterSpacing: 1,
                }}
              >
                替换文字
              </Text>
              {textSlots.map((s) => (
                <View key={s.id} style={{ gap: 4 }}>
                  <Text
                    style={{
                      color: t.fgMuted,
                      fontSize: 12,
                      fontWeight: "700",
                    }}
                  >
                    {s.label}
                    {s.required ? " · 必填" : " · 选填，不填保留原文"}
                  </Text>
                  <TextInput
                    accessibilityLabel={s.label}
                    maxLength={2000}
                    value={texts[s.id] ?? ""}
                    onChangeText={(v) => setTexts((t) => ({ ...t, [s.id]: v }))}
                    placeholder={s.default ?? `请输入${s.label}`}
                    placeholderTextColor={t.fgMuted}
                    style={{
                      color: t.fg,
                      backgroundColor: "rgba(255,255,255,0.24)",
                      paddingHorizontal: 15,
                      paddingVertical: 12,
                      fontSize: 14,
                      fontWeight: "700",
                      ...softCardEdge(16),
                    }}
                  />
                </View>
              ))}
            </View>
          ) : null}

          {/* 导出 */}
          {missingRequired.length && img ? (
            <Text
              style={{
                color: t.danger,
                fontSize: 12,
                fontWeight: "700",
                textAlign: "center",
              }}
            >
              请填写必填内容：{missingRequired.join("、")}
            </Text>
          ) : null}
          <Pressable
            onPress={onExport}
            accessibilityRole="button"
            accessibilityLabel="导出高清成品"
            accessibilityState={{
              disabled: !img || exporting || missingRequired.length > 0,
              busy: exporting,
            }}
            disabled={!img || exporting || missingRequired.length > 0}
            style={[
              {
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                paddingVertical: 15,
                backgroundColor: t.fg,
                opacity:
                  !img || exporting || missingRequired.length > 0 ? 0.45 : 1,
              },
              softCardEdge(18),
            ]}
          >
            {exporting ? (
              <ActivityIndicator color={t.bg} size="small" />
            ) : (
              <Download color={t.bg} size={18} />
            )}
            <Text style={{ color: t.bg, fontSize: 15, fontWeight: "800" }}>
              {exporting ? "生成中…" : "导出高清成品"}
            </Text>
          </Pressable>
          <Text
            style={{
              color: t.fgMuted,
              fontSize: 11,
              fontWeight: "600",
              textAlign: "center",
            }}
          >
            成品尺寸以选入后的图片为准
            {USE_REAL_API
              ? " · 云端出图完成后可预览并保存"
              : " · 当前使用本地流程预览"}
          </Text>
        </ScrollView>
      </SafeAreaView>
      {saveUrl ? (
        <SaveImageSheet url={saveUrl} onClose={() => setSaveUrl(null)} />
      ) : null}
    </View>
  );
}
