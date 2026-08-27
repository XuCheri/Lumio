import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";

import {
  AuthBackHeader,
  AuthButton,
  AuthScreen,
  CodeField,
  FormMessage,
  PageTitle,
  PasswordField,
  PhoneField,
} from "@/components/auth";
import { useCountdown } from "@/hooks/useCountdown";
import { api } from "@/lib/api";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(false);
  const { left, start } = useCountdown(60);
  const navTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (navTimer.current) clearTimeout(navTimer.current);
    },
    [],
  );

  const mismatch = pw2.length > 0 && pw !== pw2;

  async function sendCode() {
    setError("");
    try {
      const sent = await api.sendOtp(phone, "reset");
      if (sent.devCode) setCode(sent.devCode);
      start();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function submit() {
    if (loading || done) return;
    setError("");
    setNotice("");
    if (pw !== pw2) {
      setError("两次输入的密码不一致");
      return;
    }
    setLoading(true);
    try {
      await api.resetPassword(phone, code, pw);
      setDone(true);
      setNotice("密码已重置，请用新密码登录");
      navTimer.current = setTimeout(
        () => (router.canGoBack() ? router.back() : router.replace("/login")),
        900,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthScreen>
      <AuthBackHeader />
      <PageTitle title="找回密码" subtitle="通过手机验证码重置你的登录密码" />

      <View style={{ gap: 14 }}>
        <PhoneField value={phone} onChangeText={setPhone} placeholder="请输入手机号" />
        <CodeField value={code} onChangeText={setCode} onSend={sendCode} countdownLeft={left} />
        <PasswordField value={pw} onChangeText={setPw} placeholder="设置新密码" />
        <PasswordField value={pw2} onChangeText={setPw2} placeholder="确认新密码" error={mismatch} returnKeyType="go" onSubmitEditing={submit} />
        {mismatch ? <FormMessage>两次输入的密码不一致</FormMessage> : null}
        {error && !mismatch ? <FormMessage>{error}</FormMessage> : null}
        {notice ? (
          <FormMessage tone="positive" icon={false}>
            {notice}
          </FormMessage>
        ) : null}
        <AuthButton label="重置密码" onPress={submit} loading={loading} disabled={done} />
      </View>
    </AuthScreen>
  );
}
