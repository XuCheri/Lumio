import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { api, fromApiUser } from "@/lib/api";
import { authClient, USE_REAL_API } from "@/lib/http";
import { SessionChangedError } from "@/lib/auth-client";
import { accountQueryKeys } from "@/lib/account-query";
import { queryClient } from "@/lib/query";
import { appStorage } from "@/lib/storage";
import type { AuthProvider, User, UpdateProfileInput } from "@lumio/shared";
import { bindEditorAccount } from "./watermark-editor";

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
  void queryClient.cancelQueries({ queryKey: accountQueryKeys.root });
  queryClient.removeQueries({ queryKey: accountQueryKeys.root });
}

let operation = 0;
let profileWrites = { operation, started: 0, applied: 0 };
let restoration: Promise<void> | null = null;
const anonymous = { user: null, isAuthed: false, phone: null, pending: null };
function assertOperation(ticket: number) {
  if (ticket !== operation) throw new SessionChangedError();
}

type SessionState = {
  ready: boolean;
  restorationError: string;
  message: string;
  restore: () => Promise<void>;
  cancelLogin: () => void;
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
  loginByProvider: (
    provider: Extract<AuthProvider, "wechat" | "qq" | "apple">,
  ) => Promise<{ needsBind: boolean }>;
  bindPhone: (phone: string, code: string) => Promise<void>;
  changePhone: (newPhone: string, code: string) => Promise<void>;
  updateProfile: (
    input: UpdateProfileInput,
    localAvatar?: string,
  ) => Promise<User>;
  bindProvider: (provider: "wechat" | "qq" | "apple") => Promise<void>;
  unbindProvider: (provider: "wechat" | "qq" | "apple") => Promise<void>;
  deleteAccount: () => Promise<void>;
  logout: () => void;
};

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      ready: !USE_REAL_API,
      restorationError: "",
      message: "",
      cancelLogin() {
        operation++;
        authClient.cancelAuthentication();
        set({ ready: true });
      },
      restore() {
        if (restoration) return restoration;
        const ticket = operation;
        set({ ready: false, restorationError: "" });
        restoration = (async () => {
          // Always yield, including preview mode, before clearing the shared promise.
          await Promise.resolve();
          try {
            if (!useSession.persist.hasHydrated())
              await new Promise<void>((resolve) => {
                const stop = useSession.persist.onFinishHydration(() => {
                  stop();
                  resolve();
                });
                if (useSession.persist.hasHydrated()) {
                  stop();
                  resolve();
                }
              });
            if (!USE_REAL_API) return;
            await authClient.hydrate();
            assertOperation(ticket);
            if (!authClient.getAccessToken()) {
              set(anonymous);
              return;
            }
            const profile = await api.getAuthProfile();
            assertOperation(ticket);
            set({
              user: fromApiUser(profile),
              phone: profile.phone,
              isAuthed: true,
              pending: null,
              message: "",
            });
          } catch (error) {
            if (ticket === operation)
              set({
                ...anonymous,
                restorationError:
                  error instanceof Error
                    ? error.message
                    : "暂时无法确认登录状态",
              });
          } finally {
            if (ticket === operation) set({ ready: true });
            restoration = null;
          }
        })();
        return restoration;
      },
      user: null,
      isAuthed: false,
      phone: null,
      pending: null,
      intended: null,

      setIntended(href) {
        set({ intended: href });
      },
      async loginByPassword(phone, password) {
        const ticket = ++operation;
        set({ ready: true, restorationError: "", message: "" });
        const user = await api.loginByPassword(phone, password);
        assertOperation(ticket);
        clearAccountCache();
        set({
          user,
          isAuthed: true,
          pending: null,
          phone,
          ready: true,
          restorationError: "",
          message: "",
        });
      },
      async loginByOtp(phone, code) {
        const ticket = ++operation;
        set({ ready: true, restorationError: "", message: "" });
        const user = await api.loginByOtp(phone, code);
        assertOperation(ticket);
        clearAccountCache();
        set({
          user,
          isAuthed: true,
          pending: null,
          phone,
          ready: true,
          restorationError: "",
          message: "",
        });
      },
      async register(phone, code, password) {
        const ticket = ++operation;
        set({ ready: true, restorationError: "", message: "" });
        const user = await api.register(phone, code, password);
        assertOperation(ticket);
        clearAccountCache();
        set({
          user,
          isAuthed: true,
          pending: null,
          phone,
          ready: true,
          restorationError: "",
          message: "",
        });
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
        const ticket = operation;
        const user = await api.changePhone(newPhone, code);
        assertOperation(ticket);
        set({ user, phone: newPhone });
      },
      async updateProfile(input, localAvatar) {
        const ticket = operation;
        const currentUser = get().user;
        if (!get().isAuthed || !currentUser) throw new Error("请先登录");
        if (profileWrites.operation !== ticket)
          profileWrites = { operation: ticket, started: 0, applied: 0 };
        const writes = profileWrites;
        const sequence = ++writes.started;
        const user = await api.updateProfile(input, currentUser, localAvatar);
        assertOperation(ticket);
        if (!get().isAuthed || get().user?.id !== currentUser.id) {
          throw new Error("登录状态已变化，请重新进入编辑资料");
        }
        // A failed newer request must not suppress an earlier successful save.
        if (sequence < writes.applied)
          throw new Error("资料已由较新的保存更新，请重新进入编辑资料");
        writes.applied = sequence;
        set({ user });
        return user;
      },
      async bindProvider(provider) {
        await api.bindProvider(provider);
        set((s) =>
          s.user
            ? {
                user: {
                  ...s.user,
                  authProviders: Array.from(
                    new Set<AuthProvider>([...s.user.authProviders, provider]),
                  ),
                },
              }
            : {},
        );
      },
      async unbindProvider(provider) {
        await api.unbindProvider(provider);
        set((s) =>
          s.user
            ? {
                user: {
                  ...s.user,
                  authProviders: s.user.authProviders.filter(
                    (p) => p !== provider,
                  ),
                },
              }
            : {},
        );
      },
      async deleteAccount() {
        const ticket = operation;
        await api.deleteAccount();
        assertOperation(ticket);
        if (USE_REAL_API) authClient.clear();
        operation++;
        clearAccountCache();
        set({
          ...anonymous,
          intended: null,
          ready: true,
          restorationError: "",
          message: "",
        });
      },
      logout() {
        operation++;
        clearAccountCache();
        void api.logout();
        set({
          ...anonymous,
          intended: null,
          ready: true,
          restorationError: "",
          message: "",
        });
      },
    }),
    {
      name: "lumio-session",
      storage: createJSONStorage(() =>
        USE_REAL_API
          ? {
              getItem: () => null,
              setItem: () => {},
              removeItem: () => {},
            }
          : appStorage,
      ),
      partialize: (s) => ({
        user: s.user,
        isAuthed: s.isAuthed,
        phone: s.phone,
      }),
      // Real-mode identity is restored from /auth/me, never trusted from a stale local profile.
      merge: (persisted, current) =>
        USE_REAL_API
          ? current
          : { ...current, ...(persisted as Partial<SessionState>) },
    },
  ),
);

if (USE_REAL_API)
  authClient.onInvalidated((message) => {
    operation++;
    clearAccountCache();
    useSession.setState({
      ...anonymous,
      ready: true,
      restorationError: "",
      message,
    });
  });

if (USE_REAL_API) {
  let boundAccount: string | null | undefined;
  useSession.subscribe((state) => {
    if (!state.ready) return;
    const userId = state.isAuthed ? (state.user?.id ?? null) : null;
    if (userId === boundAccount) return;
    boundAccount = userId;
    void bindEditorAccount(userId);
  });
}
