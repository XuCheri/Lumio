/**
 * 活动会场 mock 数据。办活动时把参与奖池放进会场，首页入口直达。
 * 接真实后端时改为服务端下发。
 */

export type LumioEvent = {
  id: string;
  title: string;
  subtitle: string;
  tag: string; // 状态标：进行中 / 预告 / 已结束
  period: string;
  desc: string;
  poolIds: string[]; // 参与会场的奖池
};

export const EVENTS: LumioEvent[] = [
  {
    id: "anniv",
    title: "萌物番周年庆主会场",
    subtitle: "世界线 3R 情头机上新",
    tag: "进行中",
    period: "06.28 - 07.12",
    desc: "周年庆限时主会场开启！活动期间会场内奖池抽取享额外光屑加成，集齐会场任意一套还可解锁周年纪念头像框。全部奖池概率公开，快来挑选心仪的扭蛋吧～",
    poolIds: ["pool-tidelight", "pool-mint-candy", "pool-starsand", "pool-nightcafe"],
  },
];

export const currentEvent = EVENTS[0]!;

export const eventById = (id?: string) => EVENTS.find((e) => e.id === id);
