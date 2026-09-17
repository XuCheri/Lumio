import type {
  CreateOwnWatermarkProductRender,
  OwnWatermarkProductInput,
} from "@lumio/shared";
import { readSelectionImage, readSelectionValues } from "./selection-context";

export type TrialScope = {
  userId: string;
  epoch: number;
  productId: string;
  versionId: string;
};
export function sameTrialScope(a: TrialScope, b: TrialScope) {
  return (
    a.userId === b.userId &&
    a.epoch === b.epoch &&
    a.productId === b.productId &&
    a.versionId === b.versionId
  );
}
/** Once submitted, the exact operation survives an uncertain response. */
export function createTrialAttempt(
  scope: TrialScope,
  body: CreateOwnWatermarkProductRender,
) {
  const saved = { ...body, slotValues: { ...body.slotValues } };
  return {
    scope: { ...scope },
    body: saved,
    isCurrent: (current: TrialScope) => sameTrialScope(scope, current),
  };
}
export function trialInputError(
  slots: OwnWatermarkProductInput[],
  values: Record<string, string>,
  logos: Record<string, string>,
) {
  for (const slot of slots) {
    const value = slot.kind === "logoImage" ? logos[slot.id] : values[slot.id];
    if (!value?.trim()) {
      if (slot.required && !slot.hasDefault) return `请填写${slot.label}`;
    } else if (
      slot.kind === "color" &&
      !/^#[a-f\d]{6}(?:[a-f\d]{2})?$/i.test(value)
    ) {
      return `${slot.label}请输入 #RRGGBB 或 #RRGGBBAA 颜色`;
    } else if (slot.kind === "text" && value.length > 2000) {
      return `${slot.label}不能超过 2000 字`;
    }
  }
  return null;
}
export function restoreTrialSelection(
  context: unknown,
  expected: TrialScope,
  slots: OwnWatermarkProductInput[],
) {
  if (!context || typeof context !== "object")
    throw new Error("选图上下文已失效，请重新选择");
  const c = context as {
    scope: TrialScope;
    img: unknown;
    values: unknown;
    logos: unknown;
  };
  // The manager binds persisted selections to an account and clears them on logout.
  // Epoch is process-local and can change after legitimate Android recreation.
  if (
    !c.scope ||
    c.scope.userId !== expected.userId ||
    c.scope.productId !== expected.productId ||
    c.scope.versionId !== expected.versionId
  )
    throw new Error("选图所属账号或商品版本已改变，请重新选择");
  const values = readSelectionValues(c.values),
    logos = readSelectionValues(c.logos, true);
  if (
    Object.keys(values).some(
      (id) => !slots.some((s) => s.id === id && s.kind !== "logoImage"),
    ) ||
    Object.keys(logos).some(
      (id) => !slots.some((s) => s.id === id && s.kind === "logoImage"),
    )
  )
    throw new Error("选图替换项已失效，请重新选择");
  return { img: readSelectionImage(c.img), values, logos };
}
