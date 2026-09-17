import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Text, TextInput } from "react-native";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import type { OwnWatermarkProductVersionView } from "@lumio/shared";
import { AccountRequired } from "@/components/account-required";
import { GlassCard } from "@/components/kit";
import {
  ReviewAction,
  ReviewLayout,
} from "@/components/watermark/review-layout";
import { useAccountAccess } from "@/hooks/use-account";
import { authClient } from "@/lib/http";
import { queryClient } from "@/lib/query";
import {
  assertWatermarkSession,
  watermarkRequestId,
} from "@/lib/watermark/cloud-drafts";
import { ownProductKey, ownWatermarkProducts } from "@/lib/watermark/products";
import {
  createTrialAttempt,
  restoreTrialSelection,
  trialInputError,
  type TrialScope,
} from "@/lib/watermark/product-trial-state";
import { renderQueryKey, uploadRenderImage } from "@/lib/watermark/renders";
import { selectionRoute } from "@/lib/watermark/selection-context";
import { useImageSelection } from "@/lib/watermark/use-image-selection";
import type { PickedImage } from "@/lib/watermark/image-data";
import { useTokens } from "@/theme/tokens";

export default function ProductApplyScreen() {
  const params = useLocalSearchParams<{
    productId?: string;
    versionId?: string;
  }>();
  const productId =
    typeof params.productId === "string" ? params.productId : "";
  const versionId =
    typeof params.versionId === "string" ? params.versionId : "";
  const epoch = useSyncExternalStore(
    authClient.subscribe,
    authClient.getEpoch,
    authClient.getEpoch,
  );
  const account = useAccountAccess();
  const route = selectionRoute("/watermark/product-apply", {
    productId,
    versionId,
  });
  return (
    <AccountRequired returnTo={route}>
      <VersionLoader
        key={`${account.userId}:${epoch}:${productId}:${versionId}`}
        productId={productId}
        versionId={versionId}
        epoch={epoch}
        route={route}
      />
    </AccountRequired>
  );
}
function VersionLoader({
  productId,
  versionId,
  epoch,
  route,
}: {
  productId: string;
  versionId: string;
  epoch: number;
  route: string;
}) {
  const account = useAccountAccess(),
    t = useTokens(),
    router = useRouter();
  const query = useQuery({
    queryKey: [...ownProductKey(account.userId, epoch), productId, versionId],
    queryFn: ({ signal }) =>
      ownWatermarkProducts.version(productId, versionId, signal),
    enabled: account.enabled && !!productId && !!versionId,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (query.data && !query.error)
    return (
      <Trial
        version={query.data}
        scope={{ userId: account.userId!, epoch, productId, versionId }}
        route={route}
      />
    );
  return (
    <ReviewLayout title="商品版本试运行">
      <Text
        accessibilityRole={query.error ? "alert" : undefined}
        style={{ color: t.fg }}
      >
        {!account.isRealApi
          ? "演示模式不提供商品试运行"
          : !productId || !versionId
            ? "商品版本地址不完整"
            : query.error
              ? "无法加载商品版本，请返回列表或重试"
              : "正在加载商品版本…"}
      </Text>
      {query.error ? (
        <>
          <Text style={{ color: t.fgMuted }}>{query.error.message}</Text>
          <ReviewAction
            label="重新加载"
            disabled={query.isFetching}
            onPress={() => void query.refetch()}
          />
        </>
      ) : null}
      <ReviewAction
        label="返回商品列表"
        onPress={() => router.replace("/watermark/products" as Href)}
      />
    </ReviewLayout>
  );
}
function Trial({
  version,
  scope,
  route,
}: {
  version: OwnWatermarkProductVersionView;
  scope: TrialScope;
  route: string;
}) {
  const t = useTokens(),
    router = useRouter();
  const [img, setImg] = useState<PickedImage | null>(null),
    [logos, setLogos] = useState<Record<string, string>>({});
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      version.slots
        .filter((s) => s.kind !== "logoImage" && s.defaultValue !== null)
        .map((s) => [s.id, s.defaultValue!]),
    ),
  );
  const [busy, setBusy] = useState(false),
    [picking, setPicking] = useState(false),
    [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const attempt = useRef<ReturnType<typeof createTrialAttempt> | null>(null),
    uploads = useRef(new Map<string, string>()),
    mounted = useRef(true),
    running = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = () =>
    mounted.current && authClient.getEpoch() === scope.epoch;
  const disabled = busy || picking || pending || !version.canRender;
  const select = useImageSelection({
    route,
    ready: true,
    apply(result) {
      if (!current() || running.current || attempt.current) return;
      try {
        const restored = restoreTrialSelection(
          result.context,
          scope,
          version.slots,
        );
        if (
          result.target !== "base" &&
          !version.slots.some(
            (s) => s.kind === "logoImage" && `logo:${s.id}` === result.target,
          )
        )
          throw new Error("选图替换项已失效");
        setImg(
          result.target === "base" && result.image
            ? result.image
            : restored.img,
        );
        setValues(restored.values);
        setLogos(
          result.target.startsWith("logo:") && result.image
            ? { ...restored.logos, [result.target.slice(5)]: result.image.uri }
            : restored.logos,
        );
        setError("");
      } catch (e) {
        setError((e as Error).message);
      }
    },
  });
  async function choose(target: string) {
    if (disabled || running.current) return;
    setPicking(true);
    setError("");
    try {
      await select(
        target,
        { scope, img, values, logos },
        target === "base" ? 2560 : 1024,
      );
    } catch (e) {
      if (current()) setError((e as Error).message);
    } finally {
      if (current()) setPicking(false);
    }
  }
  async function submit() {
    if (running.current || picking || !version.canRender || !img) return;
    const invalid = trialInputError(version.slots, values, logos);
    if (invalid) {
      setError(invalid);
      return;
    }
    running.current = true;
    setBusy(true);
    setError("");
    try {
      if (!attempt.current) {
        const inputMaterialId = await uploadRenderImage(
          img.uri,
          uploads.current,
          scope.epoch,
        );
        if (!current()) return;
        const slotValues: Record<string, string> = {};
        for (const slot of version.slots) {
          if (slot.kind === "logoImage" && logos[slot.id]) {
            slotValues[slot.id] =
              `wm-asset:${await uploadRenderImage(logos[slot.id], uploads.current, scope.epoch)}`;
            if (!current()) return;
          } else if (slot.kind !== "logoImage" && values[slot.id]?.trim())
            slotValues[slot.id] = values[slot.id];
        }
        attempt.current = createTrialAttempt(scope, {
          id: watermarkRequestId(),
          inputMaterialId,
          slotValues,
        });
        setPending(true);
      }
      if (!attempt.current.isCurrent(scope))
        throw new Error("商品版本已改变，请重新打开");
      const result = await ownWatermarkProducts.render(
        scope.productId,
        scope.versionId,
        attempt.current.body,
      );
      assertWatermarkSession(scope.epoch);
      if (!current()) return;
      void queryClient.invalidateQueries({
        queryKey: renderQueryKey(scope.userId),
      });
      router.replace("/watermark/renders");
      // No second operation may be created before navigation completes.
      setError(
        result.status === "failed"
          ? "任务已创建，可在出图记录查看失败原因"
          : "",
      );
    } catch (e) {
      if (current()) setError((e as Error).message);
    } finally {
      running.current = false;
      if (current()) setBusy(false);
    }
  }
  return (
    <ReviewLayout title="商品版本试运行">
      <GlassCard>
        <Text
          accessibilityRole="header"
          style={{ color: t.fg, fontSize: 19, fontWeight: "800" }}
        >
          {version.title}
        </Text>
        <Text style={{ color: t.fgMuted }}>
          固定商品第 {version.version} 版 · 来源草稿第 {version.draftRevision}{" "}
          版
        </Text>
        <Text style={{ color: t.fgMuted }}>{version.description}</Text>
        <Text style={{ color: t.fgMuted }}>
          仅供作者本人试运行，尚未公开售卖。提交后由服务器生成实际成品，可在出图记录查看和下载。
        </Text>
      </GlassCard>
      {!version.canRender ? (
        <Text accessibilityRole="alert" style={{ color: t.fg }}>
          {version.unavailableReason ?? "此商品暂不可试运行"}
        </Text>
      ) : null}
      <ReviewAction
        label="返回商品版本"
        onPress={() =>
          router.replace(
            `/watermark/products?productId=${scope.productId}` as Href,
          )
        }
        disabled={busy || picking}
      />
      <GlassCard>
        <Text style={{ color: t.fg, fontWeight: "700" }}>底图</Text>
        {img ? (
          <Image
            accessibilityLabel="已选底图"
            source={img.uri}
            style={{ width: "100%", height: 190 }}
            contentFit="contain"
          />
        ) : null}
        <ReviewAction
          label={img ? "更换底图" : "选择底图"}
          onPress={() => void choose("base")}
          disabled={disabled}
        />
      </GlassCard>
      {version.slots.map((slot) => (
        <GlassCard key={slot.id}>
          <Text style={{ color: t.fg, fontWeight: "700" }}>
            {slot.label}
            {slot.required ? "（必填）" : ""}
          </Text>
          {slot.kind === "logoImage" ? (
            <>
              {logos[slot.id] ? (
                <Image
                  accessibilityLabel={`已选 LOGO：${slot.label}`}
                  source={logos[slot.id]}
                  style={{ width: 80, height: 80 }}
                  contentFit="contain"
                />
              ) : null}
              <Text style={{ color: t.fgMuted }}>
                {slot.hasDefault
                  ? "不替换时使用该固定版本的默认 LOGO。"
                  : "请选择本地 LOGO 图片。"}
              </Text>
              <ReviewAction
                label={`替换 LOGO：${slot.label}`}
                disabled={disabled}
                onPress={() => void choose(`logo:${slot.id}`)}
              />
              {logos[slot.id] ? (
                <ReviewAction
                  label={`移除 LOGO：${slot.label}`}
                  disabled={disabled}
                  onPress={() =>
                    setLogos((prev) => {
                      const next = { ...prev };
                      delete next[slot.id];
                      return next;
                    })
                  }
                />
              ) : null}
            </>
          ) : (
            <>
              <TextInput
                accessibilityLabel={slot.label}
                editable={!disabled}
                value={values[slot.id] ?? ""}
                onChangeText={(text) =>
                  setValues((prev) => ({ ...prev, [slot.id]: text }))
                }
                maxLength={slot.kind === "color" ? 9 : 2000}
                autoCapitalize="none"
                placeholder={
                  slot.kind === "color"
                    ? "#RRGGBB 或 #RRGGBBAA"
                    : slot.hasDefault
                      ? "留空使用版本默认文字"
                      : "输入文字"
                }
                placeholderTextColor={t.fgMuted}
                style={{
                  color: t.fg,
                  borderWidth: 1,
                  borderColor: t.border,
                  borderRadius: 10,
                  padding: 12,
                }}
              />
              {slot.kind === "color" ? (
                <Text style={{ color: t.fgMuted }}>
                  支持十六进制颜色，可附加透明度。
                </Text>
              ) : null}
            </>
          )}
        </GlassCard>
      ))}
      {error ? (
        <Text accessibilityRole="alert" style={{ color: t.fg }}>
          {error}
        </Text>
      ) : null}
      {pending ? (
        <Text style={{ color: t.fgMuted }}>
          已锁定本次图片和填写内容。若响应中断，请重试同一任务，或在出图记录核对；不会重复创建。
        </Text>
      ) : null}
      <ReviewAction
        label={pending ? "重试提交" : "提交试运行"}
        disabled={busy || picking || !img || !version.canRender}
        onPress={() => void submit()}
      />
      {busy ? <Text style={{ color: t.fgMuted }}>正在上传并提交…</Text> : null}
      <ReviewAction
        label="查看出图记录"
        disabled={busy || picking}
        onPress={() => router.push("/watermark/renders")}
      />
    </ReviewLayout>
  );
}
