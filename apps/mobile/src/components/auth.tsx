import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  Eye,
  EyeOff,
} from "lucide-react-native";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { SceneBackground } from "@/components/scene-bg";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";

/**
 * 登录流程共享 UI —— 严格还原 Claude Design 的 `LUMIO 登录流程.dc.html`：
 * 输入框 56px / 圆角 16、主按钮 54px / 圆角 14、聚焦蓝环、错误红环、品牌图标。
 * 颜色全部走主题 token（自动适配亮/暗），仅个别品牌色（微信绿等）按规范硬编码。
 */

const web = Platform.OS === "web";
// 扩散投影（聚焦环/柔光）在 Web 用 boxShadow；原生忽略（改用边框强调）。
const shadowWeb = (value: string): any => (web ? { boxShadow: value } : null);

// --- 外壳 -------------------------------------------------------------------

export function AuthScreen({ children }: { children: ReactNode }) {
  const t = useTokens();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <ScrollView
        className="flex-1"
        contentContainerClassName="items-center"
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <SafeAreaView edges={["top", "bottom"]} className="w-full items-center">
          <View
            className="w-full"
            style={{
              maxWidth: 470,
              paddingHorizontal: 22,
              paddingVertical: 18,
            }}
          >
            <View
              style={[
                {
                  paddingHorizontal: 22,
                  paddingTop: 18,
                  paddingBottom: 26,
                  borderRadius: 24,
                  borderWidth: 1.5,
                  borderColor: "rgba(255,255,255,0.82)",
                  backgroundColor: t.glassBg,
                },
                softCardEdge(24),
              ]}
            >
              {children}
            </View>
          </View>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
}

export function BrandHeader() {
  const t = useTokens();
  return (
    <View style={{ alignItems: "center", marginTop: 18, marginBottom: 26 }}>
      <Text
        style={{
          fontWeight: "800",
          fontSize: 42,
          letterSpacing: 6,
          color: t.aqua,
          lineHeight: 46,
        }}
      >
        LUMIO
      </Text>
      <Text
        style={{
          fontWeight: "800",
          fontSize: 17,
          letterSpacing: 5,
          color: t.fg,
          marginTop: 10,
        }}
      >
        光 与 水
      </Text>
      <Text
        style={{
          fontSize: 13,
          fontWeight: "600",
          color: t.fgMuted,
          marginTop: 12,
        }}
      >
        抽一只只属于你的原创头像
      </Text>
    </View>
  );
}

export function AuthBackHeader() {
  const t = useTokens();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="返回"
      onPress={() =>
        router.canGoBack() ? router.back() : router.replace("/(tabs)")
      }
      hitSlop={8}
      style={[
        {
          width: 44,
          height: 44,
          borderRadius: 22,
          borderWidth: 1,
          borderColor: t.glassBorder,
          backgroundColor: t.glassBg,
          alignItems: "center",
          justifyContent: "center",
          marginBottom: 18,
        },
        softCardEdge(22),
      ]}
    >
      <ChevronLeft size={26} color={t.fg} strokeWidth={2.2} />
    </Pressable>
  );
}

export function PageTitle({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  const t = useTokens();
  return (
    <View style={{ marginBottom: 26 }}>
      <Text
        style={{
          fontWeight: "800",
          fontSize: 28,
          fontFamily: displayFont,
          color: t.fg,
          marginBottom: 6,
        }}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text
          style={{
            fontSize: 13,
            fontWeight: "600",
            color: t.fgMuted,
            lineHeight: 20,
          }}
        >
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

// --- 输入控件 ---------------------------------------------------------------

type FieldProps = {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "number-pad" | "phone-pad";
  secureTextEntry?: boolean;
  maxLength?: number;
  error?: boolean;
  returnKeyType?: "done" | "go" | "next" | "send";
  onSubmitEditing?: () => void;
  left?: ReactNode;
  right?: ReactNode;
};

function AuthInput({
  value,
  onChangeText,
  placeholder,
  keyboardType = "default",
  secureTextEntry,
  maxLength,
  error,
  returnKeyType,
  onSubmitEditing,
  left,
  right,
}: FieldProps) {
  const t = useTokens();
  const [focused, setFocused] = useState(false);
  const active = !!error || focused;
  const borderColor = error ? t.danger : focused ? t.aqua : t.border;
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: t.surface,
          borderColor,
          borderWidth: active ? 1.5 : 1,
          borderRadius: 16,
          height: 56,
          paddingLeft: 16,
          paddingRight: right ? 6 : 16,
        },
        error
          ? shadowWeb("0 0 0 4px rgba(233,126,146,0.14)")
          : focused
            ? shadowWeb("0 0 0 4px rgba(106,182,209,0.18)")
            : null,
        softCardEdge(16),
      ]}
    >
      {left}
      <TextInput
        style={{
          flex: 1,
          color: t.fg,
          fontSize: 16,
          fontWeight: "600",
          paddingVertical: 0,
        }}
        placeholder={placeholder}
        placeholderTextColor={t.fgMuted}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        maxLength={maxLength}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        autoCapitalize="none"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {right}
    </View>
  );
}

function PhonePrefix() {
  const t = useTokens();
  return (
    <View
      style={{
        paddingRight: 12,
        marginRight: 12,
        borderRightWidth: 1,
        borderRightColor: t.border,
      }}
    >
      <Text style={{ color: t.fg, fontWeight: "700", fontSize: 16 }}>+86</Text>
    </View>
  );
}

export function PhoneField(props: Omit<FieldProps, "left" | "keyboardType">) {
  return (
    <AuthInput
      {...props}
      keyboardType="phone-pad"
      maxLength={13}
      left={<PhonePrefix />}
    />
  );
}

export function PasswordField({
  value,
  onChangeText,
  placeholder = "请输入密码",
  eye = false,
  error,
  returnKeyType,
  onSubmitEditing,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  eye?: boolean;
  error?: boolean;
  returnKeyType?: "done" | "go";
  onSubmitEditing?: () => void;
}) {
  const t = useTokens();
  const [hidden, setHidden] = useState(true);
  return (
    <AuthInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      secureTextEntry={hidden}
      error={error}
      returnKeyType={returnKeyType}
      onSubmitEditing={onSubmitEditing}
      right={
        eye ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            hitSlop={8}
            style={{ paddingHorizontal: 10 }}
          >
            {hidden ? (
              <Eye size={22} color={t.fgMuted} strokeWidth={1.8} />
            ) : (
              <EyeOff size={22} color={t.aqua} strokeWidth={1.8} />
            )}
          </Pressable>
        ) : undefined
      }
    />
  );
}

export function CodeField({
  value,
  onChangeText,
  onSend,
  countdownLeft,
  error,
  placeholder = "请输入验证码",
  onSubmitEditing,
  sending = false,
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSend: () => void;
  countdownLeft: number;
  error?: boolean;
  placeholder?: string;
  onSubmitEditing?: () => void;
  sending?: boolean;
}) {
  const t = useTokens();
  const counting = countdownLeft > 0;
  const counterBg = t.surfaceMuted;
  return (
    <AuthInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      keyboardType="number-pad"
      maxLength={6}
      error={error}
      returnKeyType="go"
      onSubmitEditing={onSubmitEditing}
      right={
        counting ? (
          <View
            style={{
              height: 42,
              paddingHorizontal: 16,
              borderRadius: 14,
              backgroundColor: counterBg,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: t.fgMuted, fontWeight: "700", fontSize: 13 }}>
              {countdownLeft}s 后重发
            </Text>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="获取验证码"
            accessibilityState={{ disabled: sending, busy: sending }}
            disabled={sending}
            onPress={onSend}
            style={{
              height: 42,
              paddingHorizontal: 16,
              borderRadius: 14,
              backgroundColor: t.aqua + "1A",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: t.aqua, fontWeight: "800", fontSize: 13 }}>
              {sending ? "发送中…" : "获取验证码"}
            </Text>
          </Pressable>
        )
      }
    />
  );
}

// --- 分段切换 / 协议 / 按钮 --------------------------------------------------

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (k: T) => void;
}) {
  const t = useTokens();
  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: t.surfaceMuted,
        borderWidth: 1,
        borderColor: t.border,
        borderRadius: 18,
        padding: 4,
      }}
    >
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            style={[
              {
                flex: 1,
                alignItems: "center",
                paddingVertical: 10,
                borderRadius: 14,
                backgroundColor: on ? t.surface : "transparent",
              },
              on ? shadowWeb("0 4px 14px rgba(91,182,211,0.16)") : null,
            ]}
          >
            <Text
              style={{
                color: on ? t.fg : t.fgMuted,
                fontWeight: on ? "800" : "700",
                fontSize: 14,
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Agreement({
  checked,
  onToggle,
}: {
  checked: boolean;
  onToggle: () => void;
}) {
  const t = useTokens();
  const router = useRouter();
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel="同意用户协议和隐私政策"
        accessibilityState={{ checked }}
        onPress={onToggle}
        hitSlop={6}
        style={{ marginTop: 1 }}
      >
        <View
          style={{
            width: 20,
            height: 20,
            borderRadius: 6,
            borderWidth: 1.5,
            borderColor: checked ? t.aqua : t.border,
            backgroundColor: checked ? t.aqua : t.surface,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {checked ? <Check size={12} color="#fff" strokeWidth={3} /> : null}
        </View>
      </Pressable>
      <Text
        style={{
          flex: 1,
          fontSize: 12,
          color: t.fgMuted,
          fontWeight: "600",
          lineHeight: 18,
        }}
      >
        <Text onPress={onToggle}>我已阅读并同意</Text>
        <Text
          onPress={() => router.push("/legal/user")}
          style={{ color: t.aqua }}
        >
          《用户协议》
        </Text>
        <Text onPress={onToggle}>和</Text>
        <Text
          onPress={() => router.push("/legal/privacy")}
          style={{ color: t.aqua }}
        >
          《隐私政策》
        </Text>
      </Text>
    </View>
  );
}

export function AuthButton({
  label,
  onPress,
  loading,
  disabled,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  const t = useTokens();
  const off = !!disabled || !!loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy: !!loading }}
      disabled={off}
      onPress={off ? undefined : onPress}
      style={[
        {
          height: 54,
          borderRadius: 17,
          backgroundColor: off ? t.aqua + "80" : t.aqua,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
        },
        off
          ? null
          : web
            ? shadowWeb("0 8px 22px rgba(91,182,211,0.26)")
            : {
                shadowColor: t.aqua,
                shadowOpacity: 0.22,
                shadowRadius: 20,
                shadowOffset: { width: 0, height: 8 },
                elevation: 4,
              },
      ]}
    >
      {loading ? <ActivityIndicator color="#fff" /> : null}
      <Text style={{ color: "#fff", fontWeight: "800", fontSize: 17 }}>
        {label}
      </Text>
    </Pressable>
  );
}

// --- 分割线 / 提示 / 反馈 ----------------------------------------------------

export function Divider({ label }: { label: string }) {
  const t = useTokens();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
      <Text style={{ color: t.fgMuted, fontSize: 12, fontWeight: "600" }}>
        {label}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: t.border }} />
    </View>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  const t = useTokens();
  return (
    <Text
      style={{
        fontSize: 11.5,
        fontWeight: "600",
        color: t.fgMuted,
        marginHorizontal: 4,
        lineHeight: 17,
      }}
    >
      {children}
    </Text>
  );
}

export function FormMessage({
  tone = "error",
  icon = true,
  children,
}: {
  tone?: "error" | "positive";
  icon?: boolean;
  children: ReactNode;
}) {
  const t = useTokens();
  const color = tone === "error" ? t.danger : t.positive;
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        marginHorizontal: 4,
      }}
    >
      {icon ? <AlertCircle size={14} color={color} strokeWidth={2} /> : null}
      <Text style={{ fontSize: 11.5, fontWeight: "700", color }}>
        {children}
      </Text>
    </View>
  );
}

/** 文字链接（去注册 / 去登录 / 忘记密码 / 游客浏览） */
export function LinkText({
  children,
  onPress,
  strong,
  muted,
}: {
  children: ReactNode;
  onPress: () => void;
  strong?: boolean;
  muted?: boolean;
}) {
  const t = useTokens();
  return (
    <Text
      onPress={onPress}
      style={{
        fontSize: muted ? 12 : 13,
        fontWeight: strong ? "800" : "700",
        color: muted ? t.fgMuted : t.aqua,
        opacity: muted ? 0.75 : 1,
      }}
    >
      {children}
    </Text>
  );
}

/** 静态次要文字（如「还没有账号? 」「已有账号? 」前缀） */
export function MutedText({
  children,
  size = 13,
}: {
  children: ReactNode;
  size?: number;
}) {
  const t = useTokens();
  return (
    <Text style={{ fontSize: size, fontWeight: "600", color: t.fgMuted }}>
      {children}
    </Text>
  );
}

// --- 第三方授权账号卡（绑定手机号页）----------------------------------------

export function ProviderAccountCard({
  provider,
  nickname,
}: {
  provider: "wechat" | "qq" | "apple";
  nickname: string;
}) {
  const t = useTokens();
  const label =
    provider === "wechat"
      ? "微信已授权"
      : provider === "qq"
        ? "QQ 已授权"
        : "Apple 已授权";
  const badge =
    provider === "wechat" ? "#07C160" : provider === "qq" ? "#12B7F5" : t.fg;
  const badgeText =
    provider === "wechat" ? "#07965A" : provider === "qq" ? "#0E8FC4" : t.fg;
  // 头像字取个人名首字：昵称形如「微信用户 · 潮汐旅人」，应取「潮」而非前缀「微」
  const display = nickname.split("·").pop()?.trim() || nickname;
  const initial = display.charAt(0) || "潮";
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        backgroundColor: t.glassBg,
        padding: 14,
        ...softCardEdge(20),
      }}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Svg width={48} height={48} style={{ position: "absolute" }}>
          <Defs>
            <LinearGradient id="lumioAvatarGrad" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={t.warm} />
              <Stop offset="1" stopColor={t.violet} />
            </LinearGradient>
          </Defs>
          <Rect width={48} height={48} fill="url(#lumioAvatarGrad)" />
        </Svg>
        <Text style={{ color: "#fff", fontWeight: "800", fontSize: 18 }}>
          {initial}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{ fontWeight: "800", fontSize: 15, color: t.fg }}
          numberOfLines={1}
        >
          {nickname}
        </Text>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "flex-start",
            gap: 5,
            marginTop: 6,
            backgroundColor: badge + "1F",
            paddingHorizontal: 9,
            paddingVertical: 3,
            borderRadius: 12,
          }}
        >
          <View
            style={{
              width: 14,
              height: 14,
              borderRadius: 7,
              backgroundColor: badge,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Check size={9} color="#fff" strokeWidth={3} />
          </View>
          <Text style={{ fontSize: 11, fontWeight: "700", color: badgeText }}>
            {label}
          </Text>
        </View>
      </View>
    </View>
  );
}

// --- 第三方圆形按钮行 -------------------------------------------------------

function WechatIcon() {
  // 微信官方品牌图标（双气泡 + 四点），白色填充于绿底
  return (
    <Svg width={27} height={27} viewBox="0 0 24 24">
      <Path
        fill="#fff"
        d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.296.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-3.94 0-7.135 2.66-7.135 5.946 0 3.286 3.196 5.945 7.135 5.945a8.385 8.385 0 0 0 2.354-.337.792.792 0 0 1 .65.066l1.548.893a.273.273 0 0 0 .139.05c.135 0 .244-.11.244-.245 0-.06-.024-.12-.04-.177l-.318-1.206a.49.49 0 0 1 .177-.553c1.524-1.12 2.494-2.78 2.494-4.626 0-3.286-3.196-5.946-7.136-5.946zm-2.59 2.187c.534 0 .968.44.968.982a.976.976 0 0 1-.968.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982zm4.755 0c.534 0 .968.44.968.982a.976.976 0 0 1-.968.983.976.976 0 0 1-.969-.983c0-.542.435-.982.969-.982z"
      />
    </Svg>
  );
}

function QQIcon() {
  // 腾讯 QQ 官方企鹅剪影，白色填充于蓝底
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24">
      <Path
        fill="#fff"
        d="M21.395 15.035a39.548 39.548 0 0 0-.803-2.264l-1.079-2.695c.001-.032.014-.562.014-.836C19.526 4.632 17.351 0 12 0S4.474 4.632 4.474 9.241c0 .274.013.804.014.836l-1.08 2.695a38.97 38.97 0 0 0-.802 2.264c-1.021 3.18-.69 4.498-.438 4.528.54.065 2.103-2.472 2.103-2.472 0 1.469.756 3.387 2.394 4.766-.612.188-1.363.479-1.845.835-.434.32-.379.646-.301.778.343.578 5.883.369 7.482.189 1.6.18 7.14.389 7.483-.189.078-.132.132-.458-.301-.778-.483-.356-1.233-.646-1.846-.836 1.637-1.379 2.393-3.297 2.393-4.766 0 0 1.563 2.537 2.103 2.472.251-.03.581-1.349-.438-4.528z"
      />
    </Svg>
  );
}

function AppleIcon() {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="#fff">
      <Path d="M16 1.8c.1 1-.3 2-1 2.8-.7.8-1.8 1.4-2.8 1.3-.1-1 .4-2 1-2.7.7-.8 1.9-1.3 2.8-1.4Z" />
      <Path d="M19.6 17.3c-.5 1.2-.8 1.7-1.5 2.7-.9 1.4-2.3 3.2-3.9 3.2-1.5 0-1.8-1-3.8-1-1.9 0-2.3 1-3.8 1-1.6 0-2.8-1.6-3.8-3C.3 16.5-.1 12 1.6 9.6c1-1.7 2.7-2.7 4.2-2.7 1.6 0 2.6 1 3.9 1 1.3 0 2-1 3.9-1 1.4 0 2.8.7 3.9 2-3.4 1.9-2.9 6.8.1 8.4Z" />
    </Svg>
  );
}

const SOCIALS = [
  {
    key: "wechat",
    label: "微信",
    bg: "#07C160",
    shadow: "0 4px 12px rgba(7,193,96,0.28)",
    Icon: WechatIcon,
  },
  {
    key: "qq",
    label: "QQ",
    bg: "#12B7F5",
    shadow: "0 4px 12px rgba(18,183,245,0.28)",
    Icon: QQIcon,
  },
  {
    key: "apple",
    label: "Apple",
    bg: "#000000",
    shadow: "0 4px 12px rgba(0,0,0,0.24)",
    Icon: AppleIcon,
  },
] as const;

export function SocialRow({
  onProvider,
}: {
  onProvider: (p: "wechat" | "qq" | "apple") => void;
}) {
  const t = useTokens();
  return (
    <View style={{ flexDirection: "row", justifyContent: "center", gap: 34 }}>
      {SOCIALS.map(({ key, label, bg, shadow, Icon }) => (
        <Pressable
          key={key}
          onPress={() => onProvider(key)}
          style={{ alignItems: "center", gap: 8 }}
        >
          <View
            style={[
              {
                width: 54,
                height: 54,
                borderRadius: 27,
                backgroundColor: bg,
                alignItems: "center",
                justifyContent: "center",
              },
              web
                ? shadowWeb(shadow)
                : {
                    shadowColor: bg,
                    shadowOpacity: 0.28,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 4 },
                    elevation: 4,
                  },
            ]}
          >
            <Icon />
          </View>
          <Text style={{ fontSize: 12, color: t.fgMuted, fontWeight: "600" }}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
