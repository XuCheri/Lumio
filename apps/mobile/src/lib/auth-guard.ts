import { useCallback } from "react";
import { useRouter, type Href } from "expo-router";

import { useSession } from "@/store/session";

/**
 * 游客门禁。返回一个 `guard` 函数：
 * - 已登录：执行动作（导航到 `to`，或运行 `run`）。
 * - 游客：记下意图（`to` 路由）并跳登录；登录成功后由登录页回跳 `to`。
 *
 * 用法：
 *   const guard = useAuthGuard();
 *   <Pressable onPress={() => guard({ to: "/mall" })} />        // 跳转类动作
 *   <Pressable onPress={() => guard({ run: () => draw() })} />  // 回调类动作
 */
export function useAuthGuard() {
  const router = useRouter();
  const isAuthed = useSession((s) => s.isAuthed);
  const setIntended = useSession((s) => s.setIntended);

  return useCallback(
    ({ to, run }: { to?: Href; run?: () => void | Promise<void> }) => {
      if (isAuthed) {
        if (run) void run();
        else if (to) router.push(to);
        return;
      }
      // 仅记录字符串路由作为回跳目标；回调类动作登录后回到原页由用户再触发
      setIntended(typeof to === "string" ? to : null);
      router.push("/login");
    },
    [isAuthed, router, setIntended],
  );
}
