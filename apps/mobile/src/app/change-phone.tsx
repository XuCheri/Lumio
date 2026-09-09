import { useCallback, useRef, useState } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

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
import { AccountRequired } from "@/components/account-required";

export default function ChangePhoneScreen() {
  return (
    <AccountRequired>
      <ChangePhoneForm />
    </AccountRequired>
  );
}

function ChangePhoneForm() {
  const router = useRouter();
  const { changePhone } = useSession();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const sendingCode = useRef(false);
  const focused = useRef(true);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
      };
    }, []),
  );
  const { left, start } = useCountdown(60);

  async function sendCode() {
    if (sendingCode.current) return;
    sendingCode.current = true;
    setError("");
    try {
      const sent = await api.sendOtp(phone, "bind");
      if (!focused.current) return;
      if (sent.devCode) setCode(sent.devCode);
      start();
    } catch (e) {
      if (focused.current) setError((e as Error).message);
    } finally {
      sendingCode.current = false;
    }
  }

  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setLoading(true);
    setError("");
    try {
      await changePhone(phone, code);
      if (!focused.current) return;
      if (router.canGoBack()) router.back();
      else router.replace("/settings");
    } catch (e) {
      if (focused.current) setError((e as Error).message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <AuthScreen>
      <AuthBackHeader />
      <PageTitle title="换绑手机号" subtitle="验证新手机号完成换绑" />
      <View style={{ gap: 14 }}>
        <PhoneField
          value={phone}
          onChangeText={setPhone}
          placeholder="请输入新手机号"
        />
        <CodeField
          value={code}
          onChangeText={setCode}
          onSend={sendCode}
          countdownLeft={left}
          onSubmitEditing={submit}
        />
        <Hint>换绑后可用新手机号登录</Hint>
        {error ? <FormMessage>{error}</FormMessage> : null}
        <AuthButton label="确认换绑" onPress={submit} loading={loading} />
      </View>
    </AuthScreen>
  );
}
