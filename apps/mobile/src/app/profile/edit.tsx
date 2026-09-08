import { useRef, useState, useSyncExternalStore } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Redirect, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import {
  NICKNAME_MAX_LENGTH,
  UpdateProfileInput,
  type User,
} from "@lumio/shared";

import { SceneBackground } from "@/components/scene-bg";
import { useCommunity } from "@/store/community";
import { useSession } from "@/store/session";
import { useProfileDrafts } from "@/store/profile-drafts";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";

function subscribeHydration(listener: () => void) {
  const started = useSession.persist.onHydrate(listener);
  const finished = useSession.persist.onFinishHydration(listener);
  const draftsStarted = useProfileDrafts.persist.onHydrate(listener);
  const draftsFinished = useProfileDrafts.persist.onFinishHydration(listener);
  return () => {
    started();
    finished();
    draftsStarted();
    draftsFinished();
  };
}

function hasHydrated() {
  return (
    useSession.persist.hasHydrated() && useProfileDrafts.persist.hasHydrated()
  );
}

/** 昵称以服务端账号资料为准；社区签名暂存本地，等待社区后端接入。 */
export default function EditProfileScreen() {
  const user = useSession((s) => s.user);
  const isAuthed = useSession((s) => s.isAuthed);
  const ready = useSession((s) => s.ready);
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    hasHydrated,
    () => false,
  );
  if (!hydrated || !ready) return null;
  if (!isAuthed || !user) return <Redirect href="/login" />;
  return <ProfileForm key={user.id} user={user} />;
}

function ProfileForm({ user }: { user: User }) {
  const t = useTokens();
  const router = useRouter();
  const updateMe = useCommunity((s) => s.updateMe);
  const updateProfile = useSession((s) => s.updateProfile);
  const savedBio = useProfileDrafts((s) => s.bios[user.id] ?? "");
  const saveBio = useProfileDrafts((s) => s.setBio);

  const [name, setName] = useState(user.nickname);
  const [bio, setBio] = useState(savedBio);
  const avatar = user.avatarUrl ?? "";
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState("");

  const leave = () =>
    router.canGoBack() ? router.back() : router.replace("/(tabs)/profile");

  const save = async () => {
    if (savingRef.current) return;
    setError("");
    const input = UpdateProfileInput.safeParse({ nickname: name });
    if (!input.success) {
      setError(input.error.issues[0]?.message ?? "请检查昵称");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const updated = await updateProfile(input.data.nickname);
      saveBio(updated.id, bio.trim());
      updateMe({
        name: updated.nickname,
        bio: bio.trim(),
        avatar: updated.avatarUrl,
      });
      leave();
    } catch (error) {
      setError(
        error instanceof TypeError
          ? "网络连接失败，请稍后重试"
          : error instanceof Error
            ? error.message
            : "保存失败，请稍后重试",
      );
    } finally {
      setSaving(false);
      savingRef.current = false;
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <SceneBackground variant="tide" />
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View
          style={{
            height: 58,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 22,
            gap: 10,
          }}
        >
          <Pressable
            onPress={leave}
            accessibilityRole="button"
            accessibilityLabel="返回个人中心"
            hitSlop={8}
            style={[
              {
                width: 42,
                height: 42,
                borderRadius: 21,
                backgroundColor: t.glassBg,
                borderWidth: 1,
                borderColor: t.glassBorder,
                alignItems: "center",
                justifyContent: "center",
              },
              softCardEdge(21),
            ]}
          >
            <ChevronLeft size={24} color={t.fg} strokeWidth={2.4} />
          </Pressable>
          <Text
            style={{
              fontWeight: "800",
              fontSize: 19,
              fontFamily: displayFont,
              color: t.fg,
              flex: 1,
            }}
          >
            编辑资料
          </Text>
          <Pressable
            onPress={save}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel={saving ? "保存中" : "保存"}
            style={[
              {
                height: 38,
                paddingHorizontal: 20,
                borderRadius: 13,
                backgroundColor: t.fg,
                alignItems: "center",
                justifyContent: "center",
              },
              softCardEdge(13),
            ]}
          >
            <Text style={{ fontWeight: "800", fontSize: 13, color: t.bg }}>
              {saving ? "保存中…" : "保存"}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 22,
            paddingVertical: 18,
            gap: 18,
            paddingBottom: 40,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {error ? (
            <Text
              accessibilityRole="alert"
              style={{ color: t.fg, fontSize: 13 }}
            >
              {error}
            </Text>
          ) : null}
          {/* 头像 */}
          <View
            style={[
              {
                alignItems: "center",
                gap: 12,
                padding: 22,
                backgroundColor: t.glassBg,
              },
              softCardEdge(23),
            ]}
          >
            <Image
              source={{ uri: avatar }}
              style={{
                width: 96,
                height: 96,
                borderRadius: 48,
                borderWidth: 4,
                borderColor: t.glassBorder,
              }}
              contentFit="cover"
            />
            <Text style={{ fontSize: 12, fontWeight: "700", color: t.fgMuted }}>
              暂不支持更换头像
            </Text>
          </View>

          {/* 昵称 */}
          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontWeight: "800",
                fontSize: 13.5,
                fontFamily: displayFont,
                color: t.fg,
              }}
            >
              昵称
            </Text>
            <TextInput
              value={name}
              onChangeText={setName}
              accessibilityLabel="昵称"
              editable={!saving}
              maxLength={NICKNAME_MAX_LENGTH}
              placeholder="给自己取个好听的名字"
              placeholderTextColor={t.fgMuted}
              style={[
                {
                  height: 52,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderColor: "rgba(255,255,255,0.82)",
                  backgroundColor: t.glassBg,
                  paddingHorizontal: 18,
                  fontSize: 14,
                  fontWeight: "600",
                  color: t.fg,
                },
              ]}
            />
          </View>

          {/* 签名 */}
          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontWeight: "800",
                fontSize: 13.5,
                fontFamily: displayFont,
                color: t.fg,
              }}
            >
              个性签名
            </Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              accessibilityLabel="个性签名"
              editable={!saving}
              maxLength={60}
              multiline
              placeholder="介绍一下自己～"
              placeholderTextColor={t.fgMuted}
              style={[
                {
                  minHeight: 104,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderColor: "rgba(255,255,255,0.82)",
                  backgroundColor: t.glassBg,
                  paddingHorizontal: 18,
                  paddingTop: 15,
                  fontSize: 14,
                  fontWeight: "600",
                  color: t.fg,
                  textAlignVertical: "top",
                },
              ]}
            />
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: "600",
                color: t.fgMuted,
                alignSelf: "flex-end",
              }}
            >
              {bio.length}/60
            </Text>
          </View>

          <Text
            style={{
              fontSize: 11,
              fontWeight: "600",
              color: t.fgMuted,
              lineHeight: 17,
              backgroundColor: t.glassBg,
              borderWidth: 1,
              borderRadius: 14,
              borderColor: "rgba(255,255,255,0.82)",
              padding: 14,
            }}
          >
            账号 ID：{user.id}
            （不可修改）。昵称会同步到账号资料；个性签名仅保存在当前设备。
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
