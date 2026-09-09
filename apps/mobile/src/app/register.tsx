import { useCallback, useRef, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";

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
import { useOtpCode } from "@/hooks/use-otp-code";
import { useSession } from "@/store/session";
import { useFocusedRequest } from "@/hooks/use-focused-request";

export default function RegisterScreen() {
  useFocusEffect(
    useCallback(() => () => useSession.getState().cancelLogin(), []),
  );
  const router = useRouter();
  const { register, intended, setIntended } = useSession();
  const begin = useFocusedRequest();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const otp = useOtpCode(phone, "register");
  const { code, setCode, left } = otp;

  function sendCode() {
    setError("");
    void otp.send();
  }

  async function submit() {
    if (submitting.current) return;
    if (!agreed) {
      setError("请先阅读并勾选《用户协议》和《隐私政策》");
      return;
    }
    submitting.current = true;
    const current = begin();
    setLoading(true);
    setError("");
    otp.clearError();
    try {
      await register(phone, code, password);
      if (!current()) return;
      if (intended) {
        setIntended(null);
        router.replace(intended as Href);
        return;
      }
      if (router.canDismiss?.()) router.dismissAll();
      else router.replace("/");
    } catch (e) {
      if (current()) setError((e as Error).message);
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
        <PhoneField
          value={phone}
          onChangeText={setPhone}
          placeholder="请输入手机号"
        />
        <CodeField
          value={code}
          onChangeText={setCode}
          onSend={sendCode}
          sending={otp.sending}
          countdownLeft={left}
        />
        <PasswordField
          value={password}
          onChangeText={setPassword}
          placeholder="设置登录密码"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Hint>8–20 位，字母 + 数字</Hint>
        {error || otp.error ? (
          <FormMessage>{error || otp.error}</FormMessage>
        ) : null}
        <AuthButton
          label="注册并登录"
          onPress={submit}
          loading={loading}
          disabled={!agreed}
        />
        <Agreement checked={agreed} onToggle={() => setAgreed((v) => !v)} />
        <View
          style={{
            flexDirection: "row",
            justifyContent: "center",
            alignItems: "center",
            marginTop: 4,
          }}
        >
          <MutedText>已有账号? </MutedText>
          <LinkText
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/login")
            }
            strong
          >
            去登录
          </LinkText>
        </View>
      </View>
    </AuthScreen>
  );
}
