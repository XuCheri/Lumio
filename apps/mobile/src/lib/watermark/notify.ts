import { Alert, Platform } from "react-native";

/** RNW 的 Alert.alert 是空实现（H5 静默无反应，审查 bug），web 用 window.alert 兜底 */
export function notify(title: string, msg?: string): void {
  if (Platform.OS === "web" && typeof window !== "undefined") window.alert(msg ? `${title}\n${msg}` : title);
  else Alert.alert(title, msg);
}

/** 微信内置浏览器屏蔽 a[download]（审查：导出点了毫无反应），需改为"长按图片保存" */
export const isWeChat = (): boolean => typeof navigator !== "undefined" && /MicroMessenger/i.test(navigator.userAgent);

/** 跨端确认弹窗：web 用 window.confirm（RNW Alert 无按钮支持），原生用 Alert 双按钮 */
export function confirmDialog(title: string, msg: string, confirmLabel = "确定"): Promise<boolean> {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    return Promise.resolve(window.confirm(`${title}\n${msg}`));
  }
  return new Promise((resolve) =>
    Alert.alert(title, msg, [
      { text: "取消", style: "cancel", onPress: () => resolve(false) },
      { text: confirmLabel, style: "destructive", onPress: () => resolve(true) },
    ]),
  );
}
