import { useCallback, useRef, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";

import {
  Agreement,
  AuthButton,
  AuthScreen,
  BrandHeader,
  CodeField,
  Divider,
  FormMessage,
  Hint,
  LinkText,
  MutedText,
  PasswordField,
  PhoneField,
  Segmented,
  SocialRow,
} from "@/components/auth";
import { useCountdown } from "@/hooks/useCountdown";
import { api } from "@/lib/api";
import { useSession } from "@/store/session";
import { USE_REAL_API } from "@/lib/http";

type Mode = "password" | "otp";

export default function LoginScreen() {
  const router = useRouter();
  const { loginByPassword, loginByOtp, loginByProvider, intended, setIntended } = useSession();
  const [mode, setMode] = useState<Mode>("password");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [hasDevCode, setHasDevCode] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { left, start } = useCountdown(60);
  const submitting = useRef(false);
  useFocusEffect(useCallback(() => () => useSession.getState().cancelLogin(), []));

  function exitToApp() {
    if (intended) {
      setIntended(null);
      router.replace(intended as Href);
      return;
    }
    if (router.canDismiss?.()) router.dismissAll();
    else router.replace("/");
  }
  function ensureAgreed() {
    if (agreed) return true;
    setError("请先阅读并勾选《用户协议》和《隐私政策》");
    return false;
  }

  async function sendCode() {
    setError("");
    try {
      const sent = await api.sendOtp(phone, "login");
      setHasDevCode(Boolean(sent.devCode));
      if (sent.devCode) setCode(sent.devCode);
      start();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function submit() {
    if (submitting.current) return;
    if (!ensureAgreed()) return;
    submitting.current = true;
    setLoading(true);
    setError("");
    try {
      if (mode === "password") await loginByPassword(phone, password);
      else await loginByOtp(phone, code);
      exitToApp();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  async function social(p: "wechat" | "qq" | "apple") {
    if (!ensureAgreed()) return;
    setLoading(true);
    setError("");
    try {
      const { needsBind } = await loginByProvider(p);
      if (needsBind) router.push("/bind-phone");
      else exitToApp();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthScreen>
      <BrandHeader />

      <View style={{ gap: 14 }}>
        <Segmented
          options={[
            { key: "password", label: "密码登录" },
            { key: "otp", label: "验证码登录" },
          ]}
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError("");
          }}
        />
        <PhoneField value={phone} onChangeText={setPhone} placeholder="请输入手机号" />
        {mode === "password" ? (
          <PasswordField value={password} onChangeText={setPassword} eye returnKeyType="go" onSubmitEditing={submit} />
        ) : (
          <>
            <CodeField value={code} onChangeText={setCode} onSend={sendCode} countdownLeft={left} onSubmitEditing={submit} />
            <Hint>
              {hasDevCode
                ? "开发环境已填入验证码，可直接登录（未注册会自动创建）"
                : "未注册手机号将自动创建账号"}
            </Hint>
          </>
        )}
        {error ? <FormMessage>{error}</FormMessage> : null}
        <AuthButton
          label={mode === "password" ? "登录" : "登录 / 注册"}
          onPress={submit}
          loading={loading}
          disabled={!agreed}
        />
        {mode === "password" ? (
          <View style={{ alignItems: "flex-start" }}>
            <LinkText onPress={() => router.push("/forgot-password")}>忘记密码?</LinkText>
          </View>
        ) : null}
      </View>

      <View style={{ marginTop: 24, gap: 20 }}>
        {!USE_REAL_API && <><Divider label="其他方式登录" /><SocialRow onProvider={social} /></>}
        <Agreement checked={agreed} onToggle={() => setAgreed((v) => !v)} />
        <View style={{ alignItems: "center", gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <MutedText>还没有账号? </MutedText>
            <LinkText onPress={() => router.push("/register")} strong>
              去注册
            </LinkText>
          </View>
          <LinkText onPress={() => {
            useSession.getState().cancelLogin();
            setIntended(null);
            router.replace("/");
          }} muted>
            游客浏览
          </LinkText>
        </View>
      </View>
    </AuthScreen>
  );
}
