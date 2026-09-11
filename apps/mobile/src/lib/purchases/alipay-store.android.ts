import { requireOptionalNativeModule } from "expo";
import type { AlipayStore } from "./alipay-store";

/** Optional for Expo Go; the installed Android build links the local native module. */
export const alipayStore =
  requireOptionalNativeModule<AlipayStore>("LumioAlipay");
