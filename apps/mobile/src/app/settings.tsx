import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { useQuery } from "@tanstack/react-query";

import {
  AuthBackHeader,
  AuthButton,
  AuthScreen,
  FormMessage,
  PageTitle,
} from "@/components/auth";
import { ConfirmModal } from "@/components/confirm-modal";
import { maskPhone, useAccountAccess } from "@/hooks/use-account";
import { api } from "@/lib/api";
import { USE_REAL_API } from "@/lib/http";
import { useSession } from "@/store/session";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";

const PROVIDERS: {
  key: "wechat" | "qq" | "apple";
  label: string;
  color: string;
}[] = [
  { key: "wechat", label: "微信", color: "#07C160" },
  { key: "qq", label: "QQ", color: "#12B7F5" },
  { key: "apple", label: "Apple", color: "#16243F" },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  const t = useTokens();
  return (
    <View style={{ gap: 8 }}>
      <Text
        style={{
          fontSize: 12,
          fontWeight: "800",
          fontFamily: displayFont,
          color: t.fgMuted,
          marginLeft: 8,
          letterSpacing: 0.8,
        }}
      >
        {title}
      </Text>
      <View
        style={[
          {
            backgroundColor: t.glassBg,
            overflow: "hidden",
          },
          softCardEdge(20),
        ]}
      >
        {children}
      </View>
    </View>
  );
}

function Row({
  label,
  value,
  onPress,
  danger,
  right,
  first,
}: {
  label: string;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  right?: ReactNode;
  first?: boolean;
}) {
  const t = useTokens();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        minHeight: 58,
        paddingHorizontal: 18,
        gap: 10,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: t.border,
      }}
    >
      <Text
        style={{
          flex: 1,
          fontSize: 15,
          fontWeight: "700",
          color: danger ? t.danger : t.fg,
        }}
      >
        {label}
      </Text>
      {value ? (
        <Text style={{ fontSize: 14, fontWeight: "600", color: t.fgMuted }}>
          {value}
        </Text>
      ) : null}
      {right}
      {onPress && !right ? (
        <ChevronRight size={18} color={t.fgMuted} strokeWidth={2.2} />
      ) : null}
    </Pressable>
  );
}

export default function SettingsScreen() {
  const t = useTokens();
  const router = useRouter();
  const {
    user,
    isAuthed,
    phone,
    logout,
    bindProvider,
    unbindProvider,
    deleteAccount,
  } = useSession();
  const account = useAccountAccess();
  const profileQuery = useQuery({
    queryKey: ["account", "profile", account.userId],
    queryFn: api.getAuthProfile,
    enabled: account.enabled && !phone,
  });

  useEffect(() => {
    const next = profileQuery.data?.phone;
    if (next) useSession.setState({ phone: next });
  }, [profileQuery.data?.phone]);
  const [confirm, setConfirm] = useState<null | "logout" | "delete">(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pBusy, setPBusy] = useState<string | null>(null);
  const providers = user?.authProviders ?? [];

  function exitToApp() {
    if (router.canDismiss?.()) router.dismissAll();
    else router.replace("/");
  }

  async function toggleProvider(key: "wechat" | "qq" | "apple") {
    if (pBusy) return;
    setPBusy(key);
    setError("");
    try {
      if (providers.includes(key)) await unbindProvider(key);
      else await bindProvider(key);
    } catch (error) {
      setError(error instanceof Error ? error.message : "操作失败，请重试");
    } finally {
      setPBusy(null);
    }
  }

  async function onConfirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (confirm === "delete") await deleteAccount();
      else logout();
      setConfirm(null);
      exitToApp();
    } catch (error) {
      setConfirm(null);
      setError(error instanceof Error ? error.message : "操作失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  if (!account.ready) return <AuthScreen><AuthBackHeader /><ActivityIndicator accessibilityLabel="正在恢复登录" /></AuthScreen>;
  if (!isAuthed) {
    return (
      <AuthScreen>
        <AuthBackHeader />
        <PageTitle title="账号与设置" subtitle="登录后管理你的账号" />
        <AuthButton label="去登录" onPress={() => router.replace("/login")} />
        <View style={{ marginTop: 24 }}>
          <Section title="应用信息">
            <Row first label="关于光与水" onPress={() => router.push("/about")} />
          </Section>
        </View>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen>
      <AuthBackHeader />
      <PageTitle title="账号与设置" />

      <View style={{ gap: 20 }}>
        {error ? <FormMessage>{error}</FormMessage> : null}
        <Section title="账号">
          <Row first label="手机号" value={maskPhone(phone)} />
          <Row
            label="修改密码"
            onPress={() => router.push("/change-password")}
          />
          <Row
            label="换绑手机号"
            onPress={() => router.push("/change-phone")}
          />
        </Section>

        {!USE_REAL_API && <Section title="第三方账号">
          {PROVIDERS.map((p, i) => {
            const bound = providers.includes(p.key);
            return (
              <Row
                key={p.key}
                first={i === 0}
                label={p.label}
                right={
                  <Pressable
                    onPress={() => toggleProvider(p.key)}
                    style={{
                      minWidth: 64,
                      height: 32,
                      paddingHorizontal: 12,
                      borderRadius: 11,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: bound ? t.surfaceMuted : p.color,
                      borderWidth: bound ? 1 : 0,
                      borderColor: t.glassBorder,
                    }}
                  >
                    {pBusy === p.key ? (
                      <ActivityIndicator
                        size="small"
                        color={bound ? t.fgMuted : "#fff"}
                      />
                    ) : (
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "800",
                          color: bound ? t.fgMuted : "#fff",
                        }}
                      >
                        {bound ? "解绑" : "绑定"}
                      </Text>
                    )}
                  </Pressable>
                }
              />
            );
          })}
        </Section>}

        <Section title="安全">
          <Row first label="退出登录" onPress={() => setConfirm("logout")} />
          <Row label="注销账号" danger onPress={() => setConfirm("delete")} />
        </Section>

        <Section title="应用信息">
          <Row first label="关于光与水" onPress={() => router.push("/about")} />
        </Section>
      </View>

      <ConfirmModal
        visible={confirm === "logout"}
        title="退出登录"
        message="退出后需重新登录才能抽卡、下单与查看资产。"
        confirmLabel="退出"
        loading={busy}
        onConfirm={onConfirm}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmModal
        visible={confirm === "delete"}
        title="注销账号"
        message="注销将永久删除账号及关联数据，且不可恢复。确定继续？"
        confirmLabel="确认注销"
        danger
        loading={busy}
        onConfirm={onConfirm}
        onCancel={() => setConfirm(null)}
      />
    </AuthScreen>
  );
}
