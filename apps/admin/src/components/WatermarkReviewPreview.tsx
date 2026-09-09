"use client";
import { useEffect, useState } from "react";
import { Alert, Space, Spin, Typography } from "antd";
import {
  mapWatermarkAssets,
  watermarkAssetRefs,
  type WatermarkFlow,
  type WatermarkReviewView,
} from "@lumio/shared";
import { renderFlowToDataURL } from "@lumio/shared/browser-watermark";
import { adminApi } from "@/lib/api";

function background(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#c3dce5");
  gradient.addColorStop(1, "#394954");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff30";
  for (let x = 0; x < width; x += 64)
    for (let y = 0; y < height; y += 64)
      if ((x + y) % 128 === 0) ctx.fillRect(x, y, 64, 64);
  const url = canvas.toDataURL("image/png");
  canvas.width = canvas.height = 1;
  return url;
}
export function WatermarkReviewPreview({
  row,
  onReady,
}: {
  row: WatermarkReviewView;
  onReady: (ready: boolean) => void;
}) {
  const [images, setImages] = useState<{ url: string; label: string }[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController(),
      urls: string[] = [];
    const alive = () => !controller.signal.aborted;
    onReady(false);
    setImages([]);
    setError("");
    void (async () => {
      const refs = new Map<string, string>();
      for (const ref of watermarkAssetRefs(row.recipe)) {
        if (!alive()) return;
        const blob = await adminApi.watermarkReviewMaterial(
          row.id,
          ref.slice(9),
          controller.signal,
        );
        if (!alive()) return;
        const url = URL.createObjectURL(blob);
        urls.push(url);
        refs.set(ref, url);
      }
      const recipe = mapWatermarkAssets(row.recipe, (ref) => refs.get(ref)!);
      const flow: WatermarkFlow = {
        id: row.id,
        editorVersion: recipe.editorVersion,
        schemaVersion: 1,
        status: "submitted",
        doc: recipe.doc,
        slots: recipe.slots,
        standardTestSizes: recipe.standardTestSizes,
        meta: {
          title: row.title,
          sellerId: row.author.id,
          sellerName: row.author.nickname,
          coverUrl: "",
          priceCny: 0,
          free: false,
          entitlementKind: "perpetual_unlimited",
        },
      };
      const targets = recipe.standardTestSizes.length
        ? recipe.standardTestSizes
        : [
            { w: 600, h: 800, label: "竖图" },
            { w: 800, h: 600, label: "横图" },
          ];
      const results: { url: string; label: string }[] = [];
      for (const target of targets) {
        if (!alive()) return;
        const factor = 640 / Math.max(target.w, target.h),
          size = {
            width: Math.max(1, Math.round(target.w * factor)),
            height: Math.max(1, Math.round(target.h * factor)),
          };
        const output = await renderFlowToDataURL(
          flow,
          { base: background(size.width, size.height) },
          size,
        );
        results.push({
          url: output.url,
          label: `${target.label} (${target.w}×${target.h})`,
        });
      }
      if (alive()) {
        setImages(results);
        onReady(true);
      }
    })().catch((e: Error) => {
      if (alive()) {
        setError(e.message);
        onReady(false);
      }
    });
    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [
    row.id,
    row.recipe,
    row.author.id,
    row.author.nickname,
    row.title,
    onReady,
  ]);
  return (
    <section aria-label="提交版本效果预览">
      <Typography.Paragraph type="secondary">
        使用提交时的配方与私有素材，在示例底图上检查不同尺寸的效果。替换槽位使用作者保存的默认值。
      </Typography.Paragraph>
      {error ? (
        <Alert
          type="error"
          showIcon
          message={error}
          description="请重新读取后重试；素材或渲染未完成时不能确认通过。"
        />
      ) : !images.length ? (
        <Spin tip="正在读取素材并生成效果预览" />
      ) : null}
      <Space wrap align="start">
        {images.map((item, index) => (
          <figure key={index} style={{ margin: 0, width: 240 }}>
            {/* Private pixels are loaded with a reviewer session, then rendered locally. */}
            <img
              src={item.url}
              alt={`审核效果预览 ${item.label}`}
              style={{
                width: "100%",
                height: 250,
                objectFit: "contain",
                borderRadius: 10,
                background: "#edf2f4",
              }}
            />
            <figcaption>{item.label}</figcaption>
          </figure>
        ))}
      </Space>
    </section>
  );
}
