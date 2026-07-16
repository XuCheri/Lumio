import { useEffect, useState } from "react";
import { Platform } from "react-native";

/**
 * H5 软键盘避让（审查：贴底输入框被键盘遮挡，且 RN 的 KeyboardAvoidingView 在 web 无效）。
 * 用 visualViewport 算被键盘占掉的高度，作为底部 padding。
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const onChange = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    vv.addEventListener("resize", onChange);
    vv.addEventListener("scroll", onChange);
    return () => {
      vv.removeEventListener("resize", onChange);
      vv.removeEventListener("scroll", onChange);
    };
  }, []);
  return inset;
}
