import { useState } from "react";
import { View } from "react-native";
import { Redirect, useRouter } from "expo-router";

import {
  Agreement,
  AuthBackHeader,
  AuthButton,
  AuthScreen,
  CodeField,
  FormMessage,
  Hint,
  PageTitle,
  PhoneField,
  ProviderAccountCard,
} from "@/components/auth";
import { useCountdown } from "@/hooks/useCountdown";
import { api } from "@/lib/api";
import { USE_REAL_API } from "@/lib/http";
import { useSession } from "@/store/session";

export default function BindPhoneScreen() {
  const router = useRouter();
  const { pending, bindPhone } = useSession();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { left, start } = useCountdown(60);

  const provider: "wechat" | "qq" | "apple" =
    pending?.provider === "qq" ? "qq" : pending?.provider === "apple" ? "apple" : "wechat";
  const nickname = pending?.nickname ?? "微信用户 · 潮汐旅人";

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
    if (!agreed) {
      setError("请先阅读并勾选《用户协议》和《隐私政策》");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await bindPhone(phone, code);
      if (router.canDismiss?.()) router.dismissAll();
      else router.replace("/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  if (USE_REAL_API) return <Redirect href="/login" />;
  return (
    <AuthScreen>
      <AuthBackHeader />
      <PageTitle title="绑定手机号" subtitle="为了账号安全与版权溯源，请绑定手机号" />

      <View style={{ gap: 14 }}>
        <ProviderAccountCard provider={provider} nickname={nickname} />
        <PhoneField value={phone} onChangeText={setPhone} placeholder="请输入手机号" />
        <CodeField value={code} onChangeText={setCode} onSend={sendCode} countdownLeft={left} onSubmitEditing={submit} />
        {error ? <FormMessage>{error}</FormMessage> : null}
        <AuthButton label="完成绑定并进入" onPress={submit} loading={loading} disabled={!agreed} />
        <Agreement checked={agreed} onToggle={() => setAgreed((v) => !v)} />
        <Hint>绑定后可用手机号登录，密码可稍后在设置中补充</Hint>
      </View>
    </AuthScreen>
  );
}
