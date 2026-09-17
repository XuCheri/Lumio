import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@lumio/shared";
import { useSession } from "./session";
import { SessionChangedError } from "../lib/auth-client";

const deps = vi.hoisted(() => ({
  updateProfile: vi.fn(),
  loginByPassword: vi.fn(),
  logout: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api: deps, fromApiUser: vi.fn() }));
vi.mock("@/lib/http", () => ({
  USE_REAL_API: true,
  authClient: { onInvalidated: vi.fn() },
}));
vi.mock("@/lib/account-query", () => ({
  accountQueryKeys: { root: ["account"] },
}));
vi.mock("@/lib/query", () => ({
  queryClient: { cancelQueries: vi.fn(), removeQueries: vi.fn() },
}));
vi.mock("@/lib/storage", () => ({ appStorage: {} }));
vi.mock("./watermark-editor", () => ({ bindEditorAccount: vi.fn() }));
vi.mock("@/lib/auth-client", async () => import("../lib/auth-client"));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const user = (nickname: string, id = "account-a"): User => ({
  id,
  nickname,
  bio: `${nickname}的签名`,
  avatarUrl: `https://example.test/${nickname}.webp`,
  level: 1,
  isCreator: false,
  ageVerified: false,
  authProviders: ["phone_otp"],
});
function save(nickname: string) {
  return useSession.getState().updateProfile({
    nickname,
    bio: `${nickname}的签名`,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  useSession.getState().logout();
  useSession.setState({ user: user("初始"), isAuthed: true, ready: true });
});

describe("account profile save response ordering", () => {
  it("does not replace a newer successful profile with an earlier delayed response", async () => {
    const earlier = deferred<User>();
    const newer = deferred<User>();
    deps.updateProfile
      .mockReturnValueOnce(earlier.promise)
      .mockReturnValueOnce(newer.promise);
    const first = save("第一次");
    const second = save("第二次");
    const rejectedFirst = expect(first).rejects.toThrow("较新的保存");
    newer.resolve(user("第二次"));
    await expect(second).resolves.toEqual(user("第二次"));
    earlier.resolve(user("第一次"));
    await rejectedFirst;
    expect(useSession.getState().user).toEqual(user("第二次"));
  });

  it("accepts an earlier successful response when the newer save fails, and permits retry", async () => {
    const earlier = deferred<User>();
    const newer = deferred<User>();
    deps.updateProfile
      .mockReturnValueOnce(earlier.promise)
      .mockReturnValueOnce(newer.promise);
    const first = save("第一次");
    const second = save("第二次");
    const rejectedSecond = expect(second).rejects.toThrow("offline");
    newer.reject(new Error("offline"));
    await rejectedSecond;
    earlier.resolve(user("第一次"));
    await expect(first).resolves.toEqual(user("第一次"));
    expect(useSession.getState().user).toEqual(user("第一次"));
    deps.updateProfile.mockResolvedValueOnce(user("重试"));
    await save("重试");
    expect(useSession.getState().user).toEqual(user("重试"));
  });

  it("applies saves normally when successful responses arrive in their original order", async () => {
    const earlier = deferred<User>();
    const newer = deferred<User>();
    deps.updateProfile
      .mockReturnValueOnce(earlier.promise)
      .mockReturnValueOnce(newer.promise);
    const first = save("第一次");
    const second = save("第二次");
    earlier.resolve(user("第一次"));
    await first;
    expect(useSession.getState().user).toEqual(user("第一次"));
    newer.resolve(user("第二次"));
    await second;
    expect(useSession.getState().user).toEqual(user("第二次"));
  });

  it.each(["account-a", "account-b"])(
    "rejects the former session after logout and login as %s, with fresh save ordering",
    async (nextAccount) => {
      deps.updateProfile.mockResolvedValueOnce(user("已保存"));
      await save("已保存");
      const oldResponse = deferred<User>();
      deps.updateProfile.mockReturnValueOnce(oldResponse.promise);
      const oldSave = save("旧会话");
      const rejectedOld = expect(oldSave).rejects.toBeInstanceOf(
        SessionChangedError,
      );
      useSession.getState().logout();
      deps.loginByPassword.mockResolvedValueOnce(user("重新登录", nextAccount));
      await useSession.getState().loginByPassword("13900000000", "test-password");
      deps.updateProfile.mockResolvedValueOnce(user("新会话", nextAccount));
      await save("新会话");
      oldResponse.resolve(user("旧会话"));
      await rejectedOld;
      expect(useSession.getState().user).toEqual(user("新会话", nextAccount));
    },
  );
});
