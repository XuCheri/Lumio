import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";

import {
  AuthBackHeader,
  AuthButton,
  AuthScreen,
  CodeField,
  FormMessage,
  Hint,
  PageTitle,
  PhoneField,
} from "@/components/auth";
import { useCountdown } from "@/hooks/useCountdown";
import { api } from "@/lib/api";
import { useSession } from "@/store/session";

export default function ChangePhoneScreen() {
  const router = useRouter();
  const { changePhone } = useSession();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { left, start } = useCountdown(60);

  async function sendCode() {
    setError("");
    try {
      const sent = await api.sendOtp(phone, "bind");
      if (sent.devCode) setCode(sent.devCode);
      start();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function submit() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      await changePhone(phone, code);
      if (router.canGoBack()) router.back();
      else router.replace("/settings");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthScreen>
      <AuthBackHeader />
      <PageTitle title="换绑手机号" subtitle="验证新手机号完成换绑" />
      <View style={{ gap: 14 }}>
        <PhoneField value={phone} onChangeText={setPhone} placeholder="请输入新手机号" />
        <CodeField value={code} onChangeText={setCode} onSend={sendCode} countdownLeft={left} onSubmitEditing={submit} />
        <Hint>换绑后可用新手机号登录</Hint>
        {error ? <FormMessage>{error}</FormMessage> : null}
        <AuthButton label="确认换绑" onPress={submit} loading={loading} />
      </View>
    </AuthScreen>
  );
}
