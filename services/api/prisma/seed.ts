import {
  CreatorModel,
  CurrencyKind,
  PoolStatus,
  PoolTier,
  PrismaClient,
  Rarity,
} from "@prisma/client";

const prisma = new PrismaClient();

const image = (seed: string, width = 900, height = 900) =>
  `https://picsum.photos/seed/lumio-dev-${seed}/${width}/${height}`;

const creators = [
  {
    id: "c-zhihai",
    displayName: "织海 ZHIHAI",
    shopName: "潮声馆",
    avatarUrl: image("creator-zhihai", 240, 240),
    model: CreatorModel.direct_signed,
    verified: true,
    followerCount: 1842,
    rating: 4.9,
  },
  {
    id: "c-mianwu",
    displayName: "眠雾",
    shopName: "薄荷小径",
    avatarUrl: image("creator-mianwu", 240, 240),
    model: CreatorModel.user_onboarded,
    verified: true,
    followerCount: 982,
    rating: 4.7,
  },
  {
    id: "c-ajing",
    displayName: "阿井",
    shopName: "夜蝶社",
    avatarUrl: image("creator-ajing", 240, 240),
    model: CreatorModel.user_onboarded,
    verified: true,
    followerCount: 2410,
    rating: 4.8,
  },
] as const;

const products = [
  {
    id: "p-sea-secret",
    title: "静海秘语",
    category: "avatar",
    deliveryType: "image",
    coverUrl: image("sea-secret"),
    priceCny: 18,
    commercialAllowed: false,
  },
  {
    id: "p-tide-flower",
    title: "潮光花影",
    category: "wallpaper",
    deliveryType: "image",
    coverUrl: image("tide-flower"),
    priceCny: 28,
    commercialAllowed: false,
  },
  {
    id: "p-night-butterfly",
    title: "白夜蝶语",
    category: "illustration",
    deliveryType: "psd_package",
    coverUrl: image("night-butterfly"),
    priceCny: 36,
    commercialAllowed: false,
  },
  {
    id: "p-mint-dream",
    title: "薄荷梦境",
    category: "avatar",
    deliveryType: "image",
    coverUrl: image("mint-dream"),
    priceCny: 16,
    commercialAllowed: false,
  },
  {
    id: "p-candy-cloud",
    title: "软糖云朵",
    category: "wallpaper",
    deliveryType: "image",
    coverUrl: image("candy-cloud"),
    priceCny: 22,
    commercialAllowed: false,
  },
  {
    id: "p-starlit-shell",
    title: "星夜贝壳",
    category: "illustration",
    deliveryType: "image",
    coverUrl: image("starlit-shell"),
    priceCny: 32,
    commercialAllowed: false,
  },
] as const;

const pools = [
  {
    id: "pool-tidelight",
    title: "潮光之盒",
    tier: PoolTier.limited,
    shopName: "潮声馆",
    creatorId: "c-zhihai",
    coverUrl: image("pool-tidelight", 1200, 800),
    unitPriceAmount: 12,
    unitPriceCcy: CurrencyKind.diamond,
    status: PoolStatus.live,
    endsAt: new Date("2099-12-31T15:59:59.000Z"),
    collectionTotal: 6,
    favoriteCount: 1820,
    soldCount: 12000,
    boundOnly: false,
  },
  {
    id: "pool-mint-candy",
    title: "花影软糖机",
    tier: PoolTier.standard,
    shopName: "薄荷小径",
    creatorId: "c-mianwu",
    coverUrl: image("pool-mint-candy", 1200, 800),
    unitPriceAmount: 9,
    unitPriceCcy: CurrencyKind.diamond,
    status: PoolStatus.live,
    endsAt: null,
    collectionTotal: 6,
    favoriteCount: 982,
    soldCount: 9800,
    boundOnly: false,
  },
  {
    id: "pool-daily-free",
    title: "潮光之盒·每日赠礼",
    tier: PoolTier.daily_free,
    shopName: "光与水官方",
    creatorId: "c-zhihai",
    coverUrl: image("pool-daily-free", 1200, 800),
    unitPriceAmount: 0,
    unitPriceCcy: CurrencyKind.gacha_ticket,
    status: PoolStatus.live,
    endsAt: null,
    collectionTotal: 6,
    favoriteCount: 320,
    soldCount: 6200,
    boundOnly: false,
  },
] as const;

const productIds = products.map((product) => product.id);
const names = [
  "夜游头像 A",
  "水镜壁纸",
  "荧光隐藏款",
  "浪花镜",
  "贝壳 B",
  "气泡 D",
];
const rarities = [
  Rarity.normal,
  Rarity.normal,
  Rarity.hidden,
  Rarity.rare,
  Rarity.normal,
  Rarity.rare,
] as const;
// rate 是正权重；目录接口会依据实时在库项重新归一化，不把这里的值直接公示。
const weights = [0.36, 0.24, 0.04, 0.11, 0.17, 0.08] as const;

async function seed(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("生产环境禁止运行开发目录种子数据");
  }

  await prisma.$transaction(async (tx) => {
    for (const creator of creators) {
      const { id, ...data } = creator;
      await tx.creator.upsert({
        where: { id },
        create: { id, ...data },
        // 种子只补齐缺失目录，不能覆盖真实创作者资料。
        update: {},
      });
    }

    for (const product of products) {
      const { id, ...data } = product;
      await tx.product.upsert({
        where: { id },
        create: { id, ...data },
        update: {},
      });
    }

    for (const pool of pools) {
      const { id, ...data } = pool;
      await tx.pool.upsert({
        where: { id },
        create: { id, ...data },
        // soldCount 和库存会被抽卡事务写入，重复 seed 绝不能将其重置。
        update: {},
      });

      // 迁移可能为旧数据创建了 legacy_* 版本；按业务唯一键复用它，
      // 不能假定版本 ID 一定是 <pool>-v1。
      const version = await tx.poolVersion.upsert({
        where: { poolId_version: { poolId: id, version: 1 } },
        create: {
          id: `${id}-v1`,
          poolId: id,
          version: 1,
          publishedAt: new Date("2026-08-18T00:00:00.000Z"),
          pityEvery: 50,
          duplicatePolicy: "重复款保留并累计数量",
          isCurrent: true,
        },
        update: {},
      });

      for (let index = 0; index < productIds.length; index += 1) {
        const itemId = `${id}-i${index + 1}`;
        const totalStock = index === 2 ? 30 : 300 - index * 24;
        // 在一个开发池中保留售罄样本，便于直接验证 rate=0 的边界。
        const remainingStock =
          id === "pool-mint-candy" && index === 5
            ? 0
            : Math.max(1, totalStock - 12 - index * 3);
        const data = {
          versionId: version.id,
          productId: productIds[index]!,
          name: names[index]!,
          rarity: rarities[index]!,
          rate: weights[index]!,
          totalStock,
          remainingStock,
          thumbUrl: image(`${id}-item-${index + 1}`, 480, 480),
        };
        await tx.poolItem.upsert({
          where: { id: itemId },
          create: { id: itemId, ...data },
          update: {},
        });
      }
    }
  });

  console.log("Lumio development catalog seed completed");
}

seed()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
