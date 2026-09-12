import { requireOptionalNativeModule } from "expo";
import type { ActivityLinkStore } from "./recreated-link";

export const activityLinks =
  requireOptionalNativeModule<ActivityLinkStore>("LumioAppLinks");
