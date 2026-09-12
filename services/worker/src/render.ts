import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, type Browser } from "playwright";
import sharp from "sharp";
import {
  mapWatermarkAssets,
  WatermarkRenderClaim,
  RENDER_MAX_OUTPUT_BYTES,
  missingWatermarkInputs,
  type RenderErrorCode,
} from "@lumio/shared";

export class RenderFailure extends Error {
  constructor(readonly code: RenderErrorCode) {
    super(code);
  }
}
/** A separate, sandboxed browser per job; its only image sources are checked buffers. */
export async function renderImage(
  value: WatermarkRenderClaim,
  buffers: Map<string, Buffer>,
  signal?: AbortSignal,
  timeoutMs = 30_000,
): Promise<Buffer> {
  const job = WatermarkRenderClaim.parse(value);
  if (missingWatermarkInputs(job.recipe.slots, job.slotValues).length)
    throw new RenderFailure("input_unavailable");
  if (signal?.aborted) throw new RenderFailure("render_timeout");
  const refs = new Map<string, string>();
  let total = 0;
  for (const item of job.materials) {
    const data = buffers.get(item.id);
    if (
      !data ||
      data.length !== item.bytes ||
      createHash("sha256").update(data).digest("hex") !== item.sha256
    )
      throw new RenderFailure("input_unavailable");
    total += data.length;
    if (total > 40 * 1024 * 1024) throw new RenderFailure("input_unavailable");
    refs.set(
      `wm-asset:${item.id}`,
      `data:image/webp;base64,${data.toString("base64")}`,
    );
  }
  let recipe: ReturnType<typeof mapWatermarkAssets>;
  try {
    recipe = mapWatermarkAssets(job.recipe, (ref) => {
      const value = refs.get(ref);
      if (!value) throw new Error();
      return value;
    });
  } catch {
    throw new RenderFailure("input_unavailable");
  }
  const values = Object.fromEntries(
    Object.entries(job.slotValues).map(([key, value]) => {
      const slot = job.recipe.slots.find((s) => s.id === key);
      if (!slot) throw new RenderFailure("input_unavailable");
      if (slot.kind === "baseImage" || slot.kind === "logoImage") {
        const data = refs.get(value);
        if (!data) throw new RenderFailure("input_unavailable");
        return [key, data];
      }
      return [key, value];
    }),
  );
  let browser: Browser | undefined,
    timedOut = false;
  const abort = () => {
    timedOut = true;
    void browser?.close().catch(() => undefined);
  };
  const timer = setTimeout(abort, timeoutMs);
  signal?.addEventListener("abort", abort, { once: true });
  try {
    browser = await chromium.launch({
      headless: true,
      chromiumSandbox: true,
      timeout: Math.min(timeoutMs, 30_000),
      args: [
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-sync",
      ],
    });
    if (timedOut || signal?.aborted) throw new RenderFailure("render_timeout");
    const context = await browser.newContext({
      serviceWorkers: "block",
      acceptDownloads: false,
      viewport: { width: 640, height: 480 },
    });
    await context.route("**/*", (route) => route.abort());
    const page = await context.newPage();
    await page.setContent(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; img-src data: blob:; style-src 'unsafe-inline'; connect-src 'none'; font-src 'none'; frame-src 'none'">`,
    );
    await page.addScriptTag({
      content: await readFile(resolve(__dirname, "browser.js"), "utf8"),
    });
    const result = await page.evaluate(
      async ({ recipe, values, width, height }) => {
        const renderer = (
          globalThis as unknown as {
            lumioRender: (
              recipe: unknown,
              values: Record<string, string>,
              target: { width: number; height: number },
            ) => Promise<{ url: string; width: number; height: number }>;
          }
        ).lumioRender;
        return renderer(recipe, values, { width, height });
      },
      { recipe, values, width: job.width, height: job.height },
    );
    if (
      result.width !== job.width ||
      result.height !== job.height ||
      !result.url.startsWith("data:image/png;base64,")
    )
      throw new RenderFailure("output_invalid");
    if (result.url.length > Math.ceil((RENDER_MAX_OUTPUT_BYTES * 4) / 3) + 64)
      throw new RenderFailure("output_invalid");
    const png = Buffer.from(result.url.slice(22), "base64");
    const meta = await sharp(png, { limitInputPixels: 16_777_216 }).metadata();
    if (
      png.length > RENDER_MAX_OUTPUT_BYTES ||
      meta.format !== "png" ||
      meta.width !== job.width ||
      meta.height !== job.height
    )
      throw new RenderFailure("output_invalid");
    return png;
  } catch (e) {
    throw e instanceof RenderFailure
      ? e
      : new RenderFailure(
          timedOut || signal?.aborted ? "render_timeout" : "renderer_failed",
        );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
    await browser?.close().catch(() => undefined);
  }
}
