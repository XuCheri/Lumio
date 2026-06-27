import { Linking } from "react-native";

/** 占位客服 QQ，替换为真实号即可。H5 点击跳转 QQ 临时会话。 */
export const SERVICE_QQ = "800000000";

export function openCustomerService() {
  Linking.openURL(`https://wpa.qq.com/msgrd?v=3&uin=${SERVICE_QQ}&site=qq&menu=yes`).catch(() => {});
}
