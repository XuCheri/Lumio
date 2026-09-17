import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRouter, type Href } from "expo-router";
import { type WatermarkDraftSummary } from "@lumio/shared";
import {
  cloudDraftApi,
  cloudDraftKey,
  watermarkRequestId,
  assertWatermarkSession,
} from "@/lib/watermark/cloud-drafts";
import { authClient } from "@/lib/http";
import { queryClient } from "@/lib/query";
import { useSession } from "@/store/session";
import { softCardEdge, useTokens } from "@/theme/tokens";

function DraftButton({
  label,
  accessibilityLabel,
  onPress,
  disabled = false,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const t = useTokens();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 12,
        backgroundColor: t.surfaceMuted,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: t.fg, fontWeight: "700", fontSize: 12 }}>
        {label}
      </Text>
    </Pressable>
  );
}
export function CloudDraftList() {
  const accountId = useSession((state) => state.user?.id ?? "guest");
  return <CloudDraftListBody key={accountId} />;
}
function CloudDraftListBody() {
  const t = useTokens(),
    router = useRouter();
  const { user, ready, isAuthed } = useSession();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<"draft" | "archived">("draft");
  const [busy, setBusy] = useState("");
  const busyRef = useRef(false);
  const requests = useRef(new Map<string, string>());
  const [message, setMessage] = useState("");
  const query = useQuery({
    queryKey: [...cloudDraftKey(user?.id ?? null), status, page],
    queryFn: () => cloudDraftApi.list(page, status),
    enabled: ready && isAuthed && !!user,
    retry: false,
  });

  async function archive(row: WatermarkDraftSummary) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(row.id);
    setMessage("");
    const epoch = authClient.getEpoch();
    const nextStatus = row.status === "draft" ? "archived" : "draft";
    try {
      const current = await cloudDraftApi.get(row.id);
      assertWatermarkSession(epoch);
      if (current.status !== nextStatus) {
        if (current.revision !== row.revision)
          throw new Error("流程已更新，请刷新列表后再操作");
        const key = `${row.id}:${row.revision}:${nextStatus}`;
        const requestId = requests.current.get(key) ?? watermarkRequestId();
        requests.current.set(key, requestId);
        await cloudDraftApi.save(row.id, {
          title: current.title,
          recipe: current.recipe,
          status: nextStatus,
          revision: current.revision,
          requestId,
        });
        assertWatermarkSession(epoch);
      }
      await queryClient.invalidateQueries({
        queryKey: cloudDraftKey(user!.id),
      });
    } catch (e) {
      if (authClient.getEpoch() === epoch)
        setMessage(e instanceof Error ? e.message : "操作失败，请重试");
    } finally {
      busyRef.current = false;
      setBusy("");
    }
  }
  if (!ready) return <Text style={{ color: t.fgMuted }}>正在确认账号…</Text>;
  if (!isAuthed || !user)
    return (
      <View style={{ gap: 12 }}>
        <Text style={{ color: t.fgMuted }}>
          登录后可保存自己的流程，换设备继续编辑。
        </Text>
        <DraftButton
          label="登录查看我的流程"
          onPress={() => {
            useSession.getState().setIntended("/watermark");
            router.push("/login");
          }}
        />
      </View>
    );
  return (
    <View style={{ gap: 14 }}>
      <Text style={{ color: t.fg, fontSize: 18, fontWeight: "900" }}>
        我的云端流程
      </Text>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <DraftButton
          label="草稿"
          onPress={() => {
            setStatus("draft");
            setPage(1);
          }}
          disabled={status === "draft"}
        />
        <DraftButton
          label="已归档"
          onPress={() => {
            setStatus("archived");
            setPage(1);
          }}
          disabled={status === "archived"}
        />
        <DraftButton
          label="刷新流程"
          onPress={() => {
            setMessage("");
            void query.refetch();
          }}
          disabled={query.isFetching}
        />
      </View>
      <Text style={{ color: t.fgMuted, fontSize: 12 }}>
        这里保存的是你自己的私有流程，可继续编辑或套用。
      </Text>
      <DraftButton
        label="我的商品版本"
        onPress={() => router.push("/watermark/products" as Href)}
      />
      <DraftButton
        label="我的审核记录"
        onPress={() => router.push("/watermark/reviews" as Href)}
      />
      <DraftButton
        label="我的云端出图"
        onPress={() => router.push("/watermark/renders" as Href)}
      />
      {message || query.error ? (
        <Text accessibilityRole="alert" style={{ color: t.fg }}>
          {message || query.error?.message}
        </Text>
      ) : null}
      {query.isPending ? (
        <Text style={{ color: t.fgMuted }}>正在读取流程…</Text>
      ) : null}
      {!query.isPending && !query.isError && !query.data?.items.length ? (
        <Text style={{ color: t.fgMuted }}>
          这里还没有{status === "archived" ? "归档" : "云端"}流程
        </Text>
      ) : null}
      {query.data?.items.map((row) => (
        <View
          key={row.id}
          testID={`cloud-draft-${row.id}`}
          style={{
            ...softCardEdge(16),
            padding: 16,
            gap: 10,
            backgroundColor: t.surfaceMuted,
          }}
        >
          <Text
            numberOfLines={2}
            style={{ color: t.fg, fontSize: 16, fontWeight: "800" }}
          >
            {row.title}
          </Text>
          <Text style={{ color: t.fgMuted, fontSize: 12 }}>
            第 {row.revision} 版 · {row.layerCount} 个图层
          </Text>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {row.status === "draft" ? (
              <DraftButton
                label="提交审核"
                accessibilityLabel={`提交「${row.title}」审核`}
                disabled={!!busy}
                onPress={() =>
                  router.push(
                    `/watermark/submit?draftId=${encodeURIComponent(row.id)}` as Href,
                  )
                }
              />
            ) : null}
            <DraftButton
              label="编辑"
              accessibilityLabel={`编辑「${row.title}」`}
              onPress={() =>
                router.push({
                  pathname: "/watermark/editor",
                  params: { draftId: row.id },
                } as Href)
              }
              disabled={!!busy}
            />
            <DraftButton
              label="套用"
              accessibilityLabel={`套用「${row.title}」`}
              onPress={() =>
                router.push({
                  pathname: "/watermark/apply",
                  params: { draftId: row.id },
                } as Href)
              }
              disabled={!!busy}
            />
            <DraftButton
              label={row.status === "draft" ? "归档" : "恢复"}
              accessibilityLabel={`${row.status === "draft" ? "归档" : "恢复"}「${row.title}」`}
              onPress={() => {
                void archive(row);
              }}
              disabled={!!busy}
            />
          </View>
        </View>
      ))}
      {query.data && query.data.total > 20 ? (
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <DraftButton
            label="上一页"
            onPress={() => setPage((p) => p - 1)}
            disabled={page === 1}
          />
          <Text style={{ color: t.fgMuted }}>第 {page} 页</Text>
          <DraftButton
            label="下一页"
            onPress={() => setPage((p) => p + 1)}
            disabled={page * 20 >= query.data.total}
          />
        </View>
      ) : null}
    </View>
  );
}
