import { useCallback, useRef, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import {
  Agreement,
  AuthBackHeader,
  AuthButton,
  AuthScreen,
  CodeField,
  FormMessage,
  Hint,
  LinkText,
  MutedText,
  PageTitle,
  PasswordField,
  PhoneField,
} from "@/components/auth";
import { useCountdown } from "@/hooks/useCountdown";
import { api } from "@/lib/api";
import { useSession } from "@/store/session";

export default function RegisterScreen() {
  useFocusEffect(useCallback(() => () => useSession.getState().cancelLogin(), []));
  const router = useRouter();
  const { register } = useSession();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const { left, start } = useCountdown(60);

  async function sendCode() {
    setError("");
    try {
      const sent = await api.sendOtp(phone, "register");
      if (sent.devCode) setCode(sent.devCode);
      start();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function submit() {
    if (submitting.current) return;
    if (!agreed) {
      setError("请先阅读并勾选《用户协议》和《隐私政策》");
      return;
    }
    submitting.current = true;
    setLoading(true);
    setError("");
    try {
      await register(phone, code, password);
      if (router.canDismiss?.()) router.dismissAll();
      else router.replace("/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <AuthScreen>
      <AuthBackHeader />
      <PageTitle title="创建账号" subtitle="加入光与水，开启你的头像收藏" />

      <View style={{ gap: 14 }}>
        <PhoneField value={phone} onChangeText={setPhone} placeholder="请输入手机号" />
        <CodeField value={code} onChangeText={setCode} onSend={sendCode} countdownLeft={left} />
        <PasswordField value={password} onChangeText={setPassword} placeholder="设置登录密码" returnKeyType="go" onSubmitEditing={submit} />
        <Hint>8–20 位，字母 + 数字</Hint>
        {error ? <FormMessage>{error}</FormMessage> : null}
        <AuthButton label="注册并登录" onPress={submit} loading={loading} disabled={!agreed} />
        <Agreement checked={agreed} onToggle={() => setAgreed((v) => !v)} />
        <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: 4 }}>
          <MutedText>已有账号? </MutedText>
          <LinkText
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/login"))}
            strong
          >
            去登录
          </LinkText>
        </View>
      </View>
    </AuthScreen>
  );
}
