import { create } from "zustand";

/**
 * 秀图福利申请（mock）。用户在抖音/快手/小红书等秀出已购头像 → 提交申请 → 审核 → 发放福利款/赠币。
 * 内存态（刷新重置）；接真实后端时改为服务端审核。
 */

export type ShowcaseChannel = "kuaishou" | "douyin" | "xiaohongshu" | "other";
export type ShowcaseStatus = "pending" | "approved" | "rejected";

export const showcaseChannelLabel: Record<ShowcaseChannel, string> = {
  kuaishou: "快手",
  douyin: "抖音",
  xiaohongshu: "小红书",
  other: "其他",
};
export const showcaseStatusLabel: Record<ShowcaseStatus, string> = {
  pending: "审核中",
  approved: "已通过",
  rejected: "已驳回",
};

export type ShowcaseSubmission = {
  id: string;
  avatarNo: string;
  channel: ShowcaseChannel;
  link: string;
  shots: number; // 上传截图数（mock）
  status: ShowcaseStatus;
  reward: string;
  createdAt: string;
};

type ShowcaseInput = { avatarNo: string; channel: ShowcaseChannel; link: string; shots: number };

type ShowcaseState = {
  submissions: ShowcaseSubmission[];
  submit: (input: ShowcaseInput) => void;
};

let seq = 0;

export const useShowcase = create<ShowcaseState>((set) => ({
  submissions: [],
  submit: (input) =>
    set((s) => ({
      submissions: [
        {
          id: `sc-${++seq}`,
          ...input,
          status: "pending",
          reward: "待审核：通过后发放该套头像福利款",
          createdAt: new Date().toISOString().slice(0, 16).replace("T", " "),
        },
        ...s.submissions,
      ],
    })),
}));
