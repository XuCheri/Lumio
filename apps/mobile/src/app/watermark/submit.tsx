import { useEffect, useRef, useState } from "react";
import { Text, TextInput } from "react-native";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { SubmitWatermarkReview } from "@lumio/shared";
import { AccountRequired } from "@/components/account-required";
import { GlassCard } from "@/components/kit";
import {
  ReviewAction,
  ReviewLayout,
} from "@/components/watermark/review-layout";
import { useSession } from "@/store/session";
import { useTokens } from "@/theme/tokens";
import { authClient } from "@/lib/http";
import { queryClient } from "@/lib/query";
import {
  assertWatermarkSession,
  cloudDraftApi,
  watermarkRequestId,
} from "@/lib/watermark/cloud-drafts";
import { reviewQueryKey, watermarkReviews } from "@/lib/watermark/reviews";

export default function SubmitScreen() {
  const { draftId } = useLocalSearchParams<{ draftId?: string }>();
  return (
    <AccountRequired
      returnTo={`/watermark/submit${draftId ? `?draftId=${encodeURIComponent(draftId)}` : ""}`}
    >
      <SubmitForm />
    </AccountRequired>
  );
}
function SubmitForm() {
  const t = useTokens(),
    router = useRouter();
  const { draftId } = useLocalSearchParams<{ draftId: string }>();
  const userId = useSession((s) => s.user!.id);
  const query = useQuery({
    queryKey: ["account", "watermark-submit", userId, draftId],
    queryFn: () => cloudDraftApi.get(draftId),
    enabled: !!draftId,
    retry: false,
    gcTime: 0,
  });
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true),
    busyRef = useRef(false);
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function submit() {
    if (!query.data || busyRef.current) return;
    const fields = {
      draftId,
      draftRevision: query.data.revision,
      description: description.trim(),
    };
    const fingerprint = JSON.stringify(fields);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, id: watermarkRequestId() };
    const parsed = SubmitWatermarkReview.safeParse({
      ...fields,
      id: attempt.current.id,
    });
    if (!parsed.success) {
      setError("请填写 1–2000 字的流程说明");
      return;
    }
    const epoch = authClient.getEpoch();
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await watermarkReviews.submit(parsed.data);
      assertWatermarkSession(epoch);
      await queryClient.invalidateQueries({ queryKey: reviewQueryKey(userId) });
      if (mounted.current && authClient.getEpoch() === epoch)
        router.replace("/watermark/reviews" as Href);
    } catch (e) {
      if (mounted.current && authClient.getEpoch() === epoch)
        setError(e instanceof Error ? e.message : "提交失败，请重试");
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <ReviewLayout title="提交水印审核">
      <Text style={{ color: t.fgMuted }}>
        提交的这一版流程与引用素材会交由平台审核。之后继续编辑草稿，不会改变本次提交内容。
      </Text>
      {query.isPending && draftId ? (
        <Text style={{ color: t.fg }}>正在读取已保存的流程…</Text>
      ) : null}
      {query.error || !draftId ? (
        <>
          <Text accessibilityRole="alert" style={{ color: t.fg }}>
            {query.error?.message ?? "请从自己的云端流程进入"}
          </Text>
          <ReviewAction
            label="重新读取"
            onPress={() => {
              void query.refetch();
            }}
          />
        </>
      ) : null}
      {query.data ? (
        <GlassCard style={{ padding: 20, gap: 12 }}>
          <Text style={{ color: t.fg, fontSize: 19, fontWeight: "800" }}>
            {query.data.title}
          </Text>
          <Text style={{ color: t.fgMuted }}>
            提交第 {query.data.revision} 版 · {query.data.layerCount} 个图层
          </Text>
          {query.data.status === "archived" ? (
            <Text style={{ color: t.fg }}>请先在水印坊恢复这个流程。</Text>
          ) : null}
          <Text style={{ color: t.fg }}>流程说明</Text>
          <TextInput
            accessibilityLabel="流程说明"
            placeholder="说明水印效果、适合的图片和可替换内容"
            placeholderTextColor={t.fgMuted}
            multiline
            maxLength={2000}
            value={description}
            onChangeText={setDescription}
            editable={!busy}
            style={{
              minHeight: 140,
              padding: 14,
              borderRadius: 14,
              color: t.fg,
              backgroundColor: t.surfaceMuted,
              textAlignVertical: "top",
            }}
          />
          <Text style={{ color: t.fgMuted }}>{description.length}/2000</Text>
          {error ? (
            <Text accessibilityRole="alert" style={{ color: t.fg }}>
              {error}
            </Text>
          ) : null}
          <ReviewAction
            label={busy ? "正在提交…" : "确认提交审核"}
            disabled={busy || query.data.status !== "draft"}
            onPress={() => {
              void submit();
            }}
          />
        </GlassCard>
      ) : null}
      <ReviewAction
        label="查看我的审核记录"
        onPress={() => router.push("/watermark/reviews" as Href)}
        disabled={busy}
      />
    </ReviewLayout>
  );
}
