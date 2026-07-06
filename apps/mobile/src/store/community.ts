import { create } from "zustand";

/**
 * 动态社区有状态层（mock）。开放式图片社区：动态/话题/评论/关注/点赞/收藏。
 * 内存态（刷新重置）；接真实后端时改为服务端。
 */

const cov = (s: string, h = 420) => `https://picsum.photos/seed/lumio-cov-${s}/300/${h}`;
const av = (s: string) => `https://picsum.photos/seed/lumio-av-${s}/120/120`;

export type CommUser = {
  id: string;
  name: string;
  avatar: string;
  lumioNo: string;
  bio: string;
  postCount: number;
  following: string;
  followers: string;
  isFollowing: boolean;
};

export type CommComment = {
  id: string;
  userId: string;
  text: string;
  time: string;
  likes: number;
  reply?: { userId: string; text: string };
};

export type CommTopic = { id: string; name: string; cover: string; desc: string; join: string; posts: string; hot: boolean };

export type CommPost = {
  id: string;
  userId: string;
  images: string[];
  text: string;
  topics: string[]; // 话题 id
  relatedPoolId?: string;
  relatedPoolTitle?: string;
  likes: number;
  liked: boolean;
  commentN: number;
  collected: boolean;
  reposts?: number;
  reposted?: boolean;
  repostOf?: string; // 转发自某帖 id
  pinned?: boolean; // 在个人主页置顶
  time: string;
  h: number; // 瀑布流封面高
};

const USERS: CommUser[] = [
  { id: "u-me", name: "我", avatar: av("me"), lumioNo: "lumio_0001", bio: "记录我的抽蛋日常～", postCount: 12, following: "36", followers: "128", isFollowing: false },
  { id: "u1", name: "星野澪", avatar: av("u1"), lumioNo: "lumio_2049", bio: "收集潮汐与星海系列头像 🌊✨ 主页随缘晒卡", postCount: 86, following: "1.2w", followers: "3.8w", isFollowing: true },
  { id: "u2", name: "蓝汐", avatar: av("u2"), lumioNo: "lumio_3120", bio: "蓝色控 💙", postCount: 41, following: "210", followers: "6.2k", isFollowing: false },
  { id: "u3", name: "蝶野梦", avatar: av("u3"), lumioNo: "lumio_5566", bio: "紫色系氛围感收集者", postCount: 53, following: "302", followers: "1.1w", isFollowing: true },
  { id: "u4", name: "青屿", avatar: av("u4"), lumioNo: "lumio_7788", bio: "治愈系专场", postCount: 28, following: "98", followers: "3.4k", isFollowing: false },
  { id: "u5", name: "糖球", avatar: av("u5"), lumioNo: "lumio_9012", bio: "和闺蜜一人一只 🍬", postCount: 64, following: "455", followers: "9.8k", isFollowing: false },
  { id: "u6", name: "潮声", avatar: av("u6"), lumioNo: "lumio_3344", bio: "海边氛围感", postCount: 33, following: "120", followers: "5.1k", isFollowing: true },
];

const TOPICS: CommTopic[] = [
  { id: "t1", name: "潮汐物语", cover: cov("t1", 200), desc: "晒出你抽到的潮汐系列头像，一起收集光与水 🌊", join: "3.6w", posts: "1.2w", hot: true },
  { id: "t2", name: "隐藏款晒卡", cover: cov("t2", 200), desc: "金光闪闪的隐藏款集合地", join: "2.8w", posts: "9.6k", hot: true },
  { id: "t3", name: "闺蜜双子", cover: cov("t3", 200), desc: "和好朋友配对同款头像", join: "1.9w", posts: "7.1k", hot: false },
  { id: "t4", name: "今日头像", cover: cov("t4", 200), desc: "每天换一个心情头像", join: "1.4w", posts: "5.3k", hot: false },
  { id: "t5", name: "治愈系收集", cover: cov("t5", 200), desc: "软乎乎治愈风专场", join: "9.2k", posts: "3.8k", hot: false },
];

const POSTS: CommPost[] = [
  { id: "p1", userId: "u1", images: [cov("p1a", 440), cov("p1b", 440), cov("p1c", 440)], text: "抽到啦！黑潮家的限定隐藏款「荧光夜游」🌙 这个发色在阳光下真的会发光，太治愈了～配上官方水印一秒变壁纸 💙", topics: ["t1", "t2", "t4"], relatedPoolId: "pool-tidelight", relatedPoolTitle: "潮光之盒", likes: 3243, liked: false, commentN: 128, collected: false, time: "2 小时前", h: 200 },
  { id: "p2", userId: "u2", images: [cov("p2", 360)], text: "潮汐系列三连，蓝色控狂喜💙", topics: ["t1"], likes: 862, liked: false, commentN: 23, collected: false, time: "3 小时前", h: 150 },
  { id: "p3", userId: "u3", images: [cov("p3a", 470), cov("p3b", 470)], text: "星砂蝴蝶柜出货，紫色系氛围感拉满", topics: ["t2"], relatedPoolId: "pool-starsand", relatedPoolTitle: "星砂蝴蝶", likes: 1500, liked: true, commentN: 64, collected: true, time: "5 小时前", h: 176 },
  { id: "p4", userId: "u4", images: [cov("p4", 380)], text: "薄荷气泡夏，清清爽爽一整天", topics: ["t5"], likes: 540, liked: false, commentN: 12, collected: false, time: "昨天", h: 158 },
  { id: "p5", userId: "u5", images: [cov("p5", 460)], text: "软糖恋人 CP 款，和闺蜜一人一只🍬", topics: ["t3"], relatedPoolId: "pool-couple-bound", relatedPoolTitle: "月下双生", likes: 2100, liked: false, commentN: 88, collected: false, time: "昨天", h: 188 },
  { id: "p6", userId: "u6", images: [cov("p6", 360)], text: "月海信箱新品到手", topics: ["t1"], likes: 430, liked: false, commentN: 9, collected: false, time: "2 天前", h: 152 },
];

const COMMENTS: Record<string, CommComment[]> = {
  p1: [
    { id: "c1", userId: "u2", text: "这个发色绝了！求同款奖池链接🥺", time: "1小时前", likes: 56, reply: { userId: "u1", text: "已经贴在动态里啦，潮光之盒～" } },
    { id: "c2", userId: "u5", text: "隐藏款的金光好梦幻，恭喜欧皇！", time: "48分钟前", likes: 32 },
    { id: "c3", userId: "u4", text: "我抽了二十连还没出，蹲一个手气🙏", time: "30分钟前", likes: 18 },
  ],
};

type AddPostInput = { images: string[]; text: string; topics: string[]; relatedPoolId?: string; relatedPoolTitle?: string };

type CommunityState = {
  me: string;
  users: Record<string, CommUser>;
  posts: CommPost[];
  topics: CommTopic[];
  comments: Record<string, CommComment[]>;
  toggleLike: (postId: string) => void;
  toggleCollect: (postId: string) => void;
  toggleFollow: (userId: string) => void;
  addComment: (postId: string, text: string) => void;
  deleteComment: (postId: string, commentId: string) => void;
  toggleRepost: (postId: string) => void;
  togglePin: (postId: string) => void;
  addPost: (input: AddPostInput) => string;
  updateMe: (patch: { name?: string; bio?: string; avatar?: string }) => void;
};

let seq = 0;

export const useCommunity = create<CommunityState>((set, get) => ({
  me: "u-me",
  users: Object.fromEntries(USERS.map((u) => [u.id, u])),
  posts: POSTS,
  topics: TOPICS,
  comments: COMMENTS,

  toggleLike: (postId) =>
    set((s) => ({
      posts: s.posts.map((p) => (p.id === postId ? { ...p, liked: !p.liked, likes: p.likes + (p.liked ? -1 : 1) } : p)),
    })),

  toggleCollect: (postId) =>
    set((s) => ({ posts: s.posts.map((p) => (p.id === postId ? { ...p, collected: !p.collected } : p)) })),

  toggleFollow: (userId) =>
    set((s) => {
      const u = s.users[userId];
      if (!u) return s;
      return { users: { ...s.users, [userId]: { ...u, isFollowing: !u.isFollowing } } };
    }),

  addComment: (postId, text) =>
    set((s) => {
      const list = s.comments[postId] ?? [];
      const c: CommComment = { id: `nc-${++seq}`, userId: s.me, text, time: "刚刚", likes: 0 };
      return {
        comments: { ...s.comments, [postId]: [c, ...list] },
        posts: s.posts.map((p) => (p.id === postId ? { ...p, commentN: p.commentN + 1 } : p)),
      };
    }),

  deleteComment: (postId, commentId) =>
    set((s) => {
      const list = s.comments[postId] ?? [];
      if (!list.some((c) => c.id === commentId)) return s;
      return {
        comments: { ...s.comments, [postId]: list.filter((c) => c.id !== commentId) },
        posts: s.posts.map((p) => (p.id === postId ? { ...p, commentN: Math.max(0, p.commentN - 1) } : p)),
      };
    }),

  toggleRepost: (postId) =>
    set((s) => {
      const orig = s.posts.find((p) => p.id === postId);
      if (!orig) return s;
      if (orig.reposted) {
        return {
          posts: s.posts
            .filter((p) => !(p.repostOf === postId && p.userId === s.me))
            .map((p) => (p.id === postId ? { ...p, reposted: false, reposts: Math.max(0, (p.reposts ?? 0) - 1) } : p)),
        };
      }
      const repost: CommPost = {
        id: `rp-${++seq}`,
        userId: s.me,
        images: orig.images,
        text: orig.text,
        topics: orig.topics,
        relatedPoolId: orig.relatedPoolId,
        relatedPoolTitle: orig.relatedPoolTitle,
        likes: 0,
        liked: false,
        commentN: 0,
        collected: false,
        reposts: 0,
        reposted: false,
        repostOf: postId,
        time: "刚刚",
        h: orig.h,
      };
      return { posts: [repost, ...s.posts.map((p) => (p.id === postId ? { ...p, reposted: true, reposts: (p.reposts ?? 0) + 1 } : p))] };
    }),

  togglePin: (postId) =>
    set((s) => ({ posts: s.posts.map((p) => (p.id === postId ? { ...p, pinned: !p.pinned } : p)) })),

  updateMe: (patch) =>
    set((s) => {
      const me = s.users[s.me];
      if (!me) return s;
      return { users: { ...s.users, [s.me]: { ...me, ...patch } } };
    }),

  addPost: (input) => {
    const id = `np-${++seq}`;
    const post: CommPost = {
      id,
      userId: get().me,
      images: input.images.length ? input.images : [cov(`new-${seq}`, 420)],
      text: input.text,
      topics: input.topics,
      relatedPoolId: input.relatedPoolId,
      relatedPoolTitle: input.relatedPoolTitle,
      likes: 0,
      liked: false,
      commentN: 0,
      collected: false,
      time: "刚刚",
      h: 180,
    };
    set((s) => ({ posts: [post, ...s.posts] }));
    return id;
  },
}));
