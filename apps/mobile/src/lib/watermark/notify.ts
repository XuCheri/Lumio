import { Alert, Platform } from "react-native";

/** RNW 的 Alert.alert 是空实现（H5 静默无反应，审查 bug），web 用 window.alert 兜底 */
export function notify(title: string, msg?: string): void {
  if (Platform.OS === "web" && typeof window !== "undefined") window.alert(msg ? `${title}\n${msg}` : title);
  else Alert.alert(title, msg);
}

/** 微信内置浏览器屏蔽 a[download]（审查：导出点了毫无反应），需改为"长按图片保存" */
export const isWeChat = (): boolean => typeof navigator !== "undefined" && /MicroMessenger/i.test(navigator.userAgent);
