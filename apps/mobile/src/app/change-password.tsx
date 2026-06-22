import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";

import {
  AuthBackHeader,
  AuthButton,
  AuthScreen,
  FormMessage,
  Hint,
  PageTitle,
  PasswordField,
} from "@/components/auth";
import { api } from "@/lib/api";

export default function ChangePasswordScreen() {
  const router = useRouter();
  const [oldPw, setOldPw] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const navTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mismatch = pw2.length > 0 && pw !== pw2;

  useEffect(
    () => () => {
      if (navTimer.current) clearTimeout(navTimer.current);
    },
    [],
  );

  async function submit() {
    if (loading || done) return;
    setError("");
    setNotice("");
    if (pw !== pw2) {
      setError("两次输入的新密码不一致");
      return;
    }
    setLoading(true);
    try {
      await api.changePassword(oldPw, pw);
      setDone(true);
      setNotice("密码已修改");
      navTimer.current = setTimeout(
        () => (router.canGoBack() ? router.back() : router.replace("/settings")),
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
      <PageTitle title="修改密码" subtitle="为账号设置新的登录密码" />
      <View style={{ gap: 14 }}>
        <PasswordField value={oldPw} onChangeText={setOldPw} placeholder="请输入原密码" eye />
        <PasswordField value={pw} onChangeText={setPw} placeholder="设置新密码" />
        <Hint>8–20 位，字母 + 数字</Hint>
        <PasswordField value={pw2} onChangeText={setPw2} placeholder="确认新密码" error={mismatch} returnKeyType="go" onSubmitEditing={submit} />
        {mismatch ? <FormMessage>两次输入的新密码不一致</FormMessage> : null}
        {error && !mismatch ? <FormMessage>{error}</FormMessage> : null}
        {notice ? (
          <FormMessage tone="positive" icon={false}>
            {notice}
          </FormMessage>
        ) : null}
        <AuthButton label="保存" onPress={submit} loading={loading} disabled={done} />
      </View>
    </AuthScreen>
  );
}
