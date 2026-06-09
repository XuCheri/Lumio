import type { ImageSourcePropType } from 'react-native';

export const lumioImages = {
  heroTide: require('@/assets/lumio/hero-tide.png') as ImageSourcePropType,
  gachaCrystal: require('@/assets/lumio/gacha-crystal.png') as ImageSourcePropType,
  dropSeaSecret: require('@/assets/lumio/drop-sea-secret.png') as ImageSourcePropType,
  dropBlueFlower: require('@/assets/lumio/drop-blue-flower.png') as ImageSourcePropType,
  dropNightButterfly: require('@/assets/lumio/drop-night-butterfly.png') as ImageSourcePropType,
};

export const heroArtwork = {
  title: '潮汐之约',
  creator: '织海 ZHIHAI',
  price: '¥28',
  image: lumioImages.heroTide,
  tags: ['本周推荐', '月下潮声', '潮光系列'],
};

export const categories = [
  { label: '头像', tone: 'aqua' },
  { label: '壁纸', tone: 'violet' },
  { label: '插画', tone: 'warm' },
  { label: '水印', tone: 'gold' },
  { label: 'PSD', tone: 'aqua' },
  { label: 'Live2D', tone: 'violet' },
];

export const featuredDrops = [
  {
    id: 'drop-1',
    title: '静海秘语',
    creator: '眠雾',
    price: '¥18.00',
    meta: '头像 · 正版原创',
    image: lumioImages.dropSeaSecret,
  },
  {
    id: 'drop-2',
    title: '潮光花影',
    creator: 'Reirei',
    price: '¥28.00',
    meta: '壁纸 · 原图交付',
    image: lumioImages.dropBlueFlower,
  },
  {
    id: 'drop-3',
    title: '白夜蝶语',
    creator: '阿井',
    price: '¥36.00',
    meta: '插画 · 链上存证',
    image: lumioImages.dropNightButterfly,
  },
];

export const gachaPool = {
  title: '潮声馆 · 潮光之盒',
  creator: '潮声馆',
  price: '¥12 / 抽',
  cover: lumioImages.gachaCrystal,
  progress: '23 / 60 已收集',
  endTime: '06.18 22:00 截止',
  duplicatePolicy: '重复款可换 6 枚光屑，或补差价全收集',
  items: [
    { name: '夜游头像 A', rarity: '常规', rate: '18.00%', stock: '284' },
    { name: '水镜壁纸', rarity: '常规', rate: '12.00%', stock: '126' },
    { name: '荧光隐藏款', rarity: '隐藏', rate: '1.20%', stock: '18' },
  ],
};

export const gachaMerchants = [
  {
    id: 'merchant-1',
    shop: '潮声馆',
    owner: '织海 ZHIHAI',
    pool: '潮光之盒',
    price: '¥12 / 抽',
    status: '今日上新',
    remain: '剩余 426 抽',
    favoriteCount: '1.8k',
    image: lumioImages.gachaCrystal,
    preview: [lumioImages.dropSeaSecret, lumioImages.dropBlueFlower, lumioImages.dropNightButterfly],
    tones: ['头像', '壁纸', '隐藏款'],
  },
  {
    id: 'merchant-2',
    shop: '薄荷小径',
    owner: '眠雾',
    pool: '花影软糖机',
    price: '¥9 / 抽',
    status: '高收藏',
    remain: '剩余 218 抽',
    favoriteCount: '982',
    image: lumioImages.dropBlueFlower,
    preview: [lumioImages.dropBlueFlower, lumioImages.dropSeaSecret, lumioImages.gachaCrystal],
    tones: ['水印', '头像', '套装'],
  },
  {
    id: 'merchant-3',
    shop: '夜蝶社',
    owner: '阿井',
    pool: '星砂蝴蝶柜',
    price: '¥16 / 抽',
    status: '即将结束',
    remain: '06.18 22:00',
    favoriteCount: '2.4k',
    image: lumioImages.dropNightButterfly,
    preview: [lumioImages.dropNightButterfly, lumioImages.dropBlueFlower, lumioImages.dropSeaSecret],
    tones: ['插画', 'PSD', 'Live2D'],
  },
];

export const entitlements = [
  {
    id: 'asset-1',
    title: '薄荷玻璃头像',
    type: 'PNG 原图',
    status: '已校验',
    license: '个人头像授权',
    image:
      'https://images.unsplash.com/photo-1634986666676-ec8fd927c23d?auto=format&fit=crop&w=800&q=84',
  },
  {
    id: 'asset-2',
    title: '月潮少女 PSD',
    type: 'PSD 分层包',
    status: '可续传',
    license: '个人使用，不可二传',
    image:
      'https://images.unsplash.com/photo-1618005198919-d3d4b5a92ead?auto=format&fit=crop&w=800&q=84',
  },
  {
    id: 'asset-3',
    title: '星砂水印包',
    type: '透明 PNG',
    status: '已下载',
    license: '可用于作品展示',
    image:
      'https://images.unsplash.com/photo-1617791160505-6f00504e3519?auto=format&fit=crop&w=800&q=84',
  },
];

export const creatorStats = [
  { label: '本月成交', value: '¥18,420' },
  { label: '下载成功率', value: '99.6%' },
  { label: '粉丝增长', value: '+1,284' },
];

export const creatorListings = [
  { title: '月潮少女头像集', state: '审核通过', value: '128 / 200' },
  { title: '浮光夜游扭蛋', state: '开售中', value: '12.4% 完成率' },
  { title: 'Live2D 小夜灯', state: '待补授权', value: '草稿' },
];
