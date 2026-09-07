import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { api } from "@/lib/api";
import { accountQueryKeys } from "@/lib/account-query";
import { queryClient } from "@/lib/query";
import { appStorage } from "@/lib/storage";
import type { AuthProvider, User } from "@lumio/shared";

/**
 * 登录会话的当前用户来源。
 * actions 调用 `api.*`，由 API 接缝根据环境选择真实后端或本地预览。
 * 游客 = `isAuthed:false && user:null`；抽卡/下单前用 requireAuth 引导登录。
 *
 * 持久化：Web 走 localStorage（H5 刷新保留登录）；原生走 AsyncStorage（重启保留登录）。
 */

/** 第三方授权后、尚未绑定手机号的中间态（驱动「绑定手机号」页的账号卡） */
export type PendingProvider = { provider: AuthProvider; nickname: string };

function clearAccountCache(): void {
  queryClient.removeQueries({ queryKey: accountQueryKeys.root });
}

type SessionState = {
  user: User | null;
  isAuthed: boolean;
  /** 领域 User 不含手机号，登录/换绑后单独持久化，设置页展示用 */
  phone: string | null;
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
  updateProfile: (nickname: string) => Promise<User>;
  bindProvider: (provider: "wechat" | "qq" | "apple") => Promise<void>;
  unbindProvider: (provider: "wechat" | "qq" | "apple") => Promise<void>;
  deleteAccount: () => Promise<void>;
  logout: () => void;
};

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthed: false,
      phone: null,
      pending: null,
      intended: null,

      setIntended(href) {
        set({ intended: href });
      },
      async loginByPassword(phone, password) {
        const user = await api.loginByPassword(phone, password);
        set({ user, isAuthed: true, pending: null, phone });
      },
      async loginByOtp(phone, code) {
        const user = await api.loginByOtp(phone, code);
        set({ user, isAuthed: true, pending: null, phone });
      },
      async register(phone, code, password) {
        const user = await api.register(phone, code, password);
        set({ user, isAuthed: true, pending: null, phone });
      },
      async loginByProvider(provider) {
        const { user, needsBind } = await api.loginByProvider(provider);
        if (needsBind) set({ pending: { provider, nickname: user.nickname } });
        else set({ user, isAuthed: true, pending: null });
        return { needsBind };
      },
      async bindPhone(phone, code) {
        const user = await api.bindPhone(phone, code);
        set({ user, isAuthed: true, pending: null, phone });
      },
      async changePhone(newPhone, code) {
        const user = await api.changePhone(newPhone, code);
        set({ user, phone: newPhone });
      },
      async updateProfile(nickname) {
        const currentUser = get().user;
        if (!get().isAuthed || !currentUser) throw new Error("请先登录");
        const user = await api.updateProfile(nickname, currentUser);
        if (!get().isAuthed || get().user?.id !== currentUser.id) {
          throw new Error("登录状态已变化，请重新进入编辑资料");
        }
        set({ user });
        return user;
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
        clearAccountCache();
        set({ user: null, isAuthed: false, pending: null, phone: null });
      },
      logout() {
        clearAccountCache();
        void api.logout();
        set({ user: null, isAuthed: false, pending: null, phone: null });
      },
    }),
    {
      name: "lumio-session",
      storage: createJSONStorage(() => appStorage),
      partialize: (s) => ({ user: s.user, isAuthed: s.isAuthed, phone: s.phone }),
    },
  ),
);
