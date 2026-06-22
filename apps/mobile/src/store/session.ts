import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";

import { api } from "@/lib/api";
import type { AuthProvider, User } from "@lumio/shared";

/**
 * 登录会话（mock 阶段的「当前用户」单一事实来源）。
 * actions 调用 `api.*`（未来换成真实后端时只动 api，store/UI 不变）。
 * 游客 = `isAuthed:false && user:null`；抽卡/下单前用 requireAuth 引导登录。
 *
 * 持久化：Web 走 localStorage（H5 刷新保留登录）；原生走 AsyncStorage（重启保留登录）。
 */

const memoryStore: Record<string, string> = {};
const memoryStorage: StateStorage = {
  getItem: (k) => (k in memoryStore ? memoryStore[k] : null),
  setItem: (k, v) => {
    memoryStore[k] = v;
  },
  removeItem: (k) => {
    delete memoryStore[k];
  },
};
const storage: StateStorage =
  Platform.OS === "web"
    ? typeof localStorage !== "undefined"
      ? (localStorage as unknown as StateStorage)
      : memoryStorage
    : AsyncStorage;

/** 第三方授权后、尚未绑定手机号的中间态（驱动「绑定手机号」页的账号卡） */
export type PendingProvider = { provider: AuthProvider; nickname: string };

type SessionState = {
  user: User | null;
  isAuthed: boolean;
  pending: PendingProvider | null;
  /** 游客被门禁拦截时记下的目标路由，登录成功后回跳 */
  intended: string | null;

  setIntended: (href: string | null) => void;
  loginByPassword: (phone: string, password: string) => Promise<void>;
  loginByOtp: (phone: string, code: string) => Promise<void>;
  register: (phone: string, code: string, password: string) => Promise<void>;
  /** 第三方登录：返回是否需要补绑手机号 */
  loginByProvider: (provider: Extract<AuthProvider, "wechat" | "qq" | "apple">) => Promise<{ needsBind: boolean }>;
  bindPhone: (phone: string, code: string) => Promise<void>;
  changePhone: (newPhone: string, code: string) => Promise<void>;
  bindProvider: (provider: "wechat" | "qq" | "apple") => Promise<void>;
  unbindProvider: (provider: "wechat" | "qq" | "apple") => Promise<void>;
  deleteAccount: () => Promise<void>;
  logout: () => void;
};

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      user: null,
      isAuthed: false,
      pending: null,
      intended: null,

      setIntended(href) {
        set({ intended: href });
      },
      async loginByPassword(phone, password) {
        const user = await api.loginByPassword(phone, password);
        set({ user, isAuthed: true, pending: null });
      },
      async loginByOtp(phone, code) {
        const user = await api.loginByOtp(phone, code);
        set({ user, isAuthed: true, pending: null });
      },
      async register(phone, code, password) {
        const user = await api.register(phone, code, password);
        set({ user, isAuthed: true, pending: null });
      },
      async loginByProvider(provider) {
        const { user, needsBind } = await api.loginByProvider(provider);
        if (needsBind) set({ pending: { provider, nickname: user.nickname } });
        else set({ user, isAuthed: true, pending: null });
        return { needsBind };
      },
      async bindPhone(phone, code) {
        const user = await api.bindPhone(phone, code);
        set({ user, isAuthed: true, pending: null });
      },
      async changePhone(newPhone, code) {
        const user = await api.changePhone(newPhone, code);
        set({ user });
      },
      async bindProvider(provider) {
        await api.bindProvider(provider);
        set((s) =>
          s.user
            ? { user: { ...s.user, authProviders: Array.from(new Set<AuthProvider>([...s.user.authProviders, provider])) } }
            : {},
        );
      },
      async unbindProvider(provider) {
        await api.unbindProvider(provider);
        set((s) =>
          s.user ? { user: { ...s.user, authProviders: s.user.authProviders.filter((p) => p !== provider) } } : {},
        );
      },
      async deleteAccount() {
        await api.deleteAccount();
        set({ user: null, isAuthed: false, pending: null });
      },
      logout() {
        set({ user: null, isAuthed: false, pending: null });
      },
    }),
    {
      name: "lumio-session",
      storage: createJSONStorage(() => storage),
      partialize: (s) => ({ user: s.user, isAuthed: s.isAuthed }),
    },
  ),
);
