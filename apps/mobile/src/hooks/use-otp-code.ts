import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useFocusEffect } from "expo-router";
import type { OtpScene } from "@lumio/shared";
import { api } from "@/lib/api";
import { useFocusedRequest } from "./use-focused-request";

/** One request at a time; codes and resend deadlines belong to a phone and scene. */
export function useOtpCode(phone: string, scene: OtpScene) {
  const key = `${scene}:${phone}`;
  const [fields, setFields] = useState({
    key,
    revision: 0,
    code: "",
    error: "",
    hasDevCode: false,
  });
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(Date.now);
  const pending = useRef(false);
  const [deadlines, setDeadlines] = useState(() => new Map<string, number>());
  const input = useRef({ key, revision: 0 });
  if (fields.key !== key)
    setFields({
      key,
      revision: fields.revision + 1,
      code: "",
      error: "",
      hasDevCode: false,
    });
  useLayoutEffect(() => {
    input.current = { key, revision: fields.revision };
  }, [key, fields.revision]);
  const begin = useFocusedRequest();
  const left = Math.max(0, Math.ceil(((deadlines.get(key) ?? 0) - now) / 1000));
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
    }, []),
  );
  useEffect(() => {
    if (!left) return;
    const timer = setTimeout(() => setNow(Date.now()), 1000);
    return () => clearTimeout(timer);
  }, [left, now, key]);

  async function send() {
    if (pending.current || (deadlines.get(key) ?? 0) > Date.now()) return;
    const visit = begin(),
      revision = input.current.revision;
    const current = () => visit() && input.current.revision === revision;
    pending.current = true;
    setSending(true);
    // The old code belongs to the superseded challenge, including when delivery fails.
    setFields((value) => ({
      ...value,
      code: "",
      error: "",
      hasDevCode: false,
    }));
    try {
      const sent = await api.sendOtp(phone, scene);
      const deadline = Date.now() + 60_000;
      setDeadlines((value) => new Map(value).set(key, deadline));
      if (!current()) return;
      setFields((value) => ({
        ...value,
        code: sent.devCode ?? "",
        hasDevCode: Boolean(sent.devCode),
      }));
    } catch (e) {
      if (current())
        setFields((value) => ({
          ...value,
          error: e instanceof Error ? e.message : "验证码发送失败，请重试",
        }));
    } finally {
      pending.current = false;
      setSending(false);
      setNow(Date.now());
    }
  }
  return {
    code: fields.code,
    setCode: (code: string) => setFields((value) => ({ ...value, code })),
    error: fields.error,
    clearError: () => setFields((value) => ({ ...value, error: "" })),
    sending,
    hasDevCode: fields.hasDevCode,
    left,
    send,
  };
}
