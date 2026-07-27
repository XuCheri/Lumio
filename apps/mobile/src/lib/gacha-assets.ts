import type { GachaPool } from "@lumio/shared";

/**
 * 本地扭蛋视觉预览资源。
 *
 * 原图来自仓库根目录 `1/`；这里只引用为移动端预览压缩过的副本，避免把 335 MB
 * 原图直接打进 H5 / App。领域 mock 保持平台无关，本模块只在 mobile API 接缝做展示层替换。
 */

// Expo Image 可直接消费 require() 返回的本地资源模块。领域类型仍约定 URL string，
// 因此只在这个 mobile 展示适配层收窄类型；渲染处必须把值直接传给 source。
const asset = (module: number | string | { uri: string }): string => module as unknown as string;

const poolIds = [
  "pool-tidelight",
  "pool-mint-candy",
  "pool-starsand",
  "pool-couple-bound",
  "pool-nightcafe",
  "pool-wavelet",
  "pool-daily-free",
] as const;

const poolCovers: Record<(typeof poolIds)[number], string> = {
  "pool-tidelight": asset(require("../../assets/gacha/pool-tidelight.jpg")),
  "pool-mint-candy": asset(require("../../assets/gacha/pool-mint-candy.jpg")),
  "pool-starsand": asset(require("../../assets/gacha/pool-starsand.jpg")),
  "pool-couple-bound": asset(require("../../assets/gacha/pool-couple-bound.jpg")),
  "pool-nightcafe": asset(require("../../assets/gacha/pool-nightcafe.jpg")),
  "pool-wavelet": asset(require("../../assets/gacha/pool-wavelet.jpg")),
  "pool-daily-free": asset(require("../../assets/gacha/pool-daily-free.jpg")),
};

const prizeImages = [
  asset(require("../../assets/gacha/prize-01.jpg")),
  asset(require("../../assets/gacha/prize-02.jpg")),
  asset(require("../../assets/gacha/prize-03.jpg")),
  asset(require("../../assets/gacha/prize-04.jpg")),
  asset(require("../../assets/gacha/prize-05.jpg")),
  asset(require("../../assets/gacha/prize-06.jpg")),
] as const;

const relatedImages = [
  asset(require("../../assets/gacha/related-01.jpg")),
  asset(require("../../assets/gacha/related-02.jpg")),
  asset(require("../../assets/gacha/related-03.jpg")),
  asset(require("../../assets/gacha/related-04.jpg")),
] as const;

const giftImages = [
  asset(require("../../assets/gacha/gift-01.jpg")),
  asset(require("../../assets/gacha/gift-02.jpg")),
  asset(require("../../assets/gacha/gift-03.jpg")),
  asset(require("../../assets/gacha/gift-04.jpg")),
  asset(require("../../assets/gacha/gift-05.jpg")),
] as const;

const stickerImages = [
  asset(require("../../assets/gacha/sticker-01.jpg")),
  asset(require("../../assets/gacha/sticker-02.jpg")),
  asset(require("../../assets/gacha/sticker-03.jpg")),
  asset(require("../../assets/gacha/sticker-04.jpg")),
] as const;

const allPrizeImages = [...prizeImages, ...relatedImages, ...giftImages, ...stickerImages];

export const gachaDetailImages = {
  related: relatedImages,
  gifts: giftImages,
  stickers: stickerImages,
} as const;

/** 给平台无关的 mock 奖池换上 mobile 本地预览图；不修改传入对象。 */
export function withLocalGachaAssets(pool: GachaPool): GachaPool {
  const poolIndex = poolIds.findIndex((id) => id === pool.id);
  const artworkStart = (poolIndex < 0 ? 0 : poolIndex * 3) % allPrizeImages.length;

  return {
    ...pool,
    coverUrl: poolCovers[pool.id as keyof typeof poolCovers] ?? pool.coverUrl,
    currentVersion: {
      ...pool.currentVersion,
      items: pool.currentVersion.items.map((item, index) => ({
        ...item,
        thumbUrl: allPrizeImages[(artworkStart + index) % allPrizeImages.length] ?? item.thumbUrl,
      })),
    },
  };
}
