import { useCallback, useEffect, useState } from "react";

/**
 * 验证码倒计时。`start()` 后从 `seconds` 递减到 0；`active` 为是否进行中。
 * 用 setTimeout 逐秒递减，跨平台（含 RN Web）安全，组件卸载自动清理。
 */
export function useCountdown(seconds = 60) {
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((n) => (n <= 1 ? 0 : n - 1)), 1000);
    return () => clearTimeout(id);
  }, [left]);

  const start = useCallback(() => setLeft(seconds), [seconds]);
  const reset = useCallback(() => setLeft(0), []);

  return { left, active: left > 0, start, reset };
}
