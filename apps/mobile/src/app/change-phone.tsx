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
import { useOtpCode } from "@/hooks/use-otp-code";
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const focused = useRef(true);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
      };
    }, []),
  );
  const otp = useOtpCode(phone, "bind");
  const { code, setCode, left } = otp;

  function sendCode() {
    setError("");
    void otp.send();
  }

  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setLoading(true);
    setError("");
    otp.clearError();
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
          onSend={sendCode} sending={otp.sending}
          countdownLeft={left}
          onSubmitEditing={submit}
        />
        <Hint>换绑后可用新手机号登录</Hint>
        {error || otp.error ? <FormMessage>{error || otp.error}</FormMessage> : null}
        <AuthButton label="确认换绑" onPress={submit} loading={loading} />
      </View>
    </AuthScreen>
  );
}
