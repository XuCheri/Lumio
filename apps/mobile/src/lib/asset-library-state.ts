export function drawChargeLabel(diamonds: number, tickets: number): string {
  const parts = [
    diamonds > 0 ? `${diamonds} 钻石` : null,
    tickets > 0 ? `${tickets} 扭蛋券` : null,
  ].filter(Boolean);
  return parts.length ? `消耗 ${parts.join(" · ")}` : "本次未消耗钻石或扭蛋券";
}

export function licenseLabel(value: string): string {
  return (
    ({ personal_noncommercial: "个人非商业使用" } as Record<string, string>)[
      value
    ] ?? value
  );
}

export function entitlementKindLabel(value: string): string {
  return (
    (
      {
        perpetual_unlimited: "不限次数",
        credit_pack: "按次数使用",
        membership_included: "会员权益",
      } as Record<string, string>
    )[value] ?? value
  );
}

export function recordedEntitlementStatus(value: string): string {
  return (
    (
      {
        verified: "已取得",
        downloadable: "已开放交付",
        downloaded: "已交付",
        expired: "已失效",
      } as Record<string, string>
    )[value] ?? value
  );
}

export const libraryQueryKeys = {
  root: (userId: string | null) =>
    ["account", "asset-library", userId ?? "anonymous"] as const,
};

export const permissionStateLabel = {
  valid: "授权有效",
  expired: "授权已到期",
  exhausted: "可用次数已用完",
  invalid: "授权不可用",
} as const;

type PermissionState = keyof typeof permissionStateLabel;
export function currentPermissionState(
  state: PermissionState,
  expiresAt: string | null,
  now = Date.now(),
): PermissionState {
  // Never turn an invalid/inconsistent source into another apparently usable state.
  if (state === "invalid" || state === "expired" || !expiresAt) return state;
  const expires = Date.parse(expiresAt);
  return Number.isFinite(expires) && expires <= now ? "expired" : state;
}

/** A single deadline timer, capped to avoid the native/JS 32-bit timeout overflow. */
export function watchPermissionExpiry(
  expiresAt: string | null,
  update: () => void,
) {
  const expires = expiresAt ? Date.parse(expiresAt) : NaN;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const schedule = () => {
    if (stopped || !Number.isFinite(expires) || expires <= Date.now()) return;
    timer = setTimeout(
      () => {
        if (stopped) return;
        update();
        schedule();
      },
      Math.min(expires - Date.now() + 1, 2_147_483_647),
    );
  };
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

export function assetPreviewUrl(
  value: string | null | undefined,
  apiBase: string,
) {
  return value?.startsWith("/api/") && /^https?:\/\//.test(apiBase)
    ? new URL(value, apiBase).toString()
    : value;
}
