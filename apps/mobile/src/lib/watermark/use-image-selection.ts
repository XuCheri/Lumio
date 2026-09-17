import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { useFocusEffect } from "expo-router";
import { authClient } from "../http";
import { useAccountAccess } from "@/hooks/use-account";
import { watermarkRequestId } from "./cloud-drafts";
import { imageSelection } from "./image-selection";
import { pickImage } from "./pick-image";
import { notify } from "./notify";
import type { SelectionRecord } from "./selection-manager";

const noopSubscribe = () => () => {};
const empty = () => null;

export function useImageSelection(options: {
  route: string;
  ready: boolean;
  apply(result: SelectionRecord): void;
}) {
  const account = useAccountAccess();
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const pending = useSyncExternalStore(
    imageSelection?.subscribe ?? noopSubscribe,
    imageSelection?.peek ?? empty,
    empty,
  );
  useFocusEffect(
    useCallback(() => {
      if (
        !imageSelection ||
        !pending ||
        !account.enabled ||
        !account.userId ||
        !options.ready
      )
        return;
      const result = imageSelection.take(account.userId, options.route);
      if (!result) return;
      try {
        latest.current.apply(result);
        if (result.error) notify("选图失败", result.error);
      } catch {
        notify(
          "选图恢复失败",
          "无法恢复上次编辑内容，请重新进入编辑页面并选择图片",
        );
      }
    }, [
      pending,
      account.enabled,
      account.userId,
      options.route,
      options.ready,
    ]),
  );

  return async (target: string, context: unknown, maxLong = 2560) => {
    const epoch = authClient.getEpoch();
    const intent = {
      id: watermarkRequestId(),
      accountId: account.userId ?? "preview",
      route: options.route,
      target,
      context,
      maxLong,
      createdAt: Date.now(),
    };
    if (imageSelection && account.isRealApi) {
      await imageSelection.bind(account.enabled ? account.userId : null);
      await imageSelection.select(intent);
      return;
    }
    const image = await pickImage({ maxLong });
    if (
      mounted.current &&
      authClient.getEpoch() === epoch &&
      latest.current.route === intent.route
    )
      latest.current.apply({ ...intent, phase: "ready", image });
  };
}
