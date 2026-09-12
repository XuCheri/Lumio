import { z } from "zod";
import type { WatermarkDoc, WatermarkLayer, WatermarkSlot } from "./types";

// Local editor choices are compiled into the existing recipe; no commercial rights live here.
export const FlowInputSettings = z
  .array(
    z
      .object({
        layerId: z.string().min(1).max(100),
        enabled: z.boolean(),
        label: z.string().max(100),
        required: z.boolean(),
      })
      .strict(),
  )
  .max(120);
export type FlowInputSetting = z.infer<typeof FlowInputSettings>[number];

function candidates(doc: WatermarkDoc, baseLayerId: string) {
  const result: WatermarkLayer[] = [];
  const walk = (layers: WatermarkLayer[]) => {
    for (const layer of layers) {
      const c =
        layer.content?.kind === "tile" ? layer.content.unit : layer.content;
      if (
        layer.id !== baseLayerId &&
        (c?.kind === "text" || c?.kind === "image")
      )
        result.push(layer);
      if (layer.children) walk(layer.children);
    }
  };
  walk(doc.layers);
  return result;
}

/** When reopening a saved recipe, an unbound layer is deliberately fixed. */
export function flowInputChoices(
  doc: WatermarkDoc,
  slots: WatermarkSlot[] = [],
  saved = false,
  baseLayerId = "l-base",
) {
  return candidates(doc, baseLayerId).map((layer) => {
    const c =
      layer.content?.kind === "tile" ? layer.content.unit : layer.content;
    const slotId =
      c?.kind === "text"
        ? c.textSlotId
        : c?.kind === "image"
          ? c.assetSlotId
          : undefined;
    const slot = slots.find((s) => s.id === slotId);
    return {
      layerId: layer.id,
      layerName: layer.name || (c?.kind === "text" ? "文字" : "图片"),
      kind: c?.kind === "text" ? ("text" as const) : ("logoImage" as const),
      sample: c?.kind === "text" ? c.text.slice(0, 80) : undefined,
      imageUri: c?.kind === "image" ? (c.assetRef ?? slot?.default) : undefined,
      enabled: !!slot || (!saved && c?.kind === "text"),
      label:
        slot?.label ??
        ((c?.kind === "text" ? c.text.trim().slice(0, 30) : layer.name) ||
          "替换内容"),
      required: slot?.required ?? false,
    };
  });
}

/** Compile explicitly chosen text/logo inputs, dropping removed bindings and orphan defaults. */
export function configureFlowInputs(
  doc: WatermarkDoc,
  existing: WatermarkSlot[],
  settings: FlowInputSetting[],
  baseLayerId = "l-base",
): { doc: WatermarkDoc; slots: WatermarkSlot[] } {
  const checked = FlowInputSettings.parse(settings);
  const choices = new Map(checked.map((s) => [s.layerId, s]));
  const layers = candidates(doc, baseLayerId);
  if (
    choices.size !== checked.length ||
    choices.size !== layers.length ||
    layers.some((l) => !choices.has(l.id))
  )
    throw new Error("替换项已变化，请重新打开保存面板");
  const slots = existing
    .filter((s) => s.kind === "color")
    .map((s) => ({ ...s }));
  const claimed = new Set(["base", ...slots.map((s) => s.id)]);
  const reserved = new Set([...claimed, ...existing.map((s) => s.id)]);
  let sequence = 0;
  const walk = (layer: WatermarkLayer): WatermarkLayer => {
    const setting = choices.get(layer.id);
    let content = layer.content;
    let c = content?.kind === "tile" ? content.unit : content;
    if (setting && (c?.kind === "text" || c?.kind === "image")) {
      const kind = c.kind === "text" ? "text" : "logoImage";
      const oldId = c.kind === "text" ? c.textSlotId : c.assetSlotId;
      const old = existing.find((s) => s.id === oldId && s.kind === kind);
      const fallback =
        c.kind === "text" ? c.text : (c.assetRef ?? old?.default);
      if (!setting.enabled) {
        if (c.kind === "image" && !fallback)
          throw new Error(
            `「${layer.name}」没有固定图片，请保留为替换项或重新添加图片`,
          );
        c =
          c.kind === "text"
            ? { ...c, textSlotId: undefined }
            : { ...c, assetRef: fallback, assetSlotId: undefined };
      } else {
        const label = setting.label.trim();
        if (!label) throw new Error(`请填写「${layer.name}」的替换项名称`);
        let id = old?.id;
        const fallbackValue = !setting.required ? fallback : undefined;
        const reusable = slots.find(
          (s) =>
            s.id === id &&
            s.kind === kind &&
            s.label === label &&
            s.required === setting.required &&
            s.default === fallbackValue,
        );
        if (!id || (claimed.has(id) && !reusable)) {
          do {
            id = `${kind === "text" ? "text" : "logo"}-${++sequence}`;
          } while (reserved.has(id));
        }
        claimed.add(id);
        reserved.add(id);
        if (!reusable)
          slots.push({
            id,
            kind,
            label,
            required: setting.required,
            ...(fallbackValue !== undefined ? { default: fallbackValue } : {}),
          });
        c =
          c.kind === "text"
            ? { ...c, textSlotId: id }
            : { ...c, assetRef: fallback, assetSlotId: id };
      }
      content =
        content?.kind === "tile"
          ? { ...content, unit: c as typeof content.unit }
          : c;
    }
    return { ...layer, content, children: layer.children?.map(walk) };
  };
  return { doc: { ...doc, layers: doc.layers.map(walk) }, slots };
}

/** Shared by the apply form and server: whitespace is not a supplied required text. */
export function missingWatermarkInputs(
  slots: WatermarkSlot[],
  values: Record<string, string>,
) {
  return slots
    .filter((slot) => {
      if (!slot.required) return false;
      const value = values[slot.id] || slot.default;
      return slot.kind === "text" ? !value?.trim() : !value;
    })
    .map((slot) => slot.label);
}
