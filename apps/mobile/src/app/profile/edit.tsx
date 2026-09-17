import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { ChevronLeft, UserRound } from "lucide-react-native";
import {
  NICKNAME_MAX_LENGTH,
  PROFILE_BIO_MAX_LENGTH,
  UpdateProfileInput,
  type User,
} from "@lumio/shared";

import { SceneBackground } from "@/components/scene-bg";
import { useCommunity } from "@/store/community";
import { useSession } from "@/store/session";
import { useProfileDrafts } from "@/store/profile-drafts";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";
import { authClient, USE_REAL_API } from "@/lib/http";
import { profileMedia } from "@/lib/profile-media";
import {
  readProfileSelection,
  type ProfileAvatarDraft,
} from "@/lib/profile-selection";
import { useImageSelection } from "@/lib/watermark/use-image-selection";
import { watermarkRequestId } from "@/lib/watermark/cloud-drafts";
import { imageSelection } from "@/lib/watermark/image-selection";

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

/** Cloud profile is authoritative; old device signatures require explicit draft import. */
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
  const [bio, setBio] = useState(user.bio ?? (USE_REAL_API ? "" : savedBio));
  const [avatarDraft, setAvatarDraft] = useState<ProfileAvatarDraft>({});
  const avatar =
    avatarDraft.id === null
      ? undefined
      : (avatarDraft.preview ?? user.avatarUrl);
  const [uploadStatus, setUploadStatus] = useState<
    "idle" | "selecting" | "uploading" | "failed"
  >("idle");
  const [attempt, setAttempt] = useState<{ id: string; source: string } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const selectingRef = useRef(false);
  const active = useRef(false);
  const generation = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const selectionToken = useRef<string | null>(null);
  const [error, setError] = useState("");

  const discardPending = useCallback(() => {
    const pending = imageSelection?.peek();
    if (pending?.route === "/profile/edit" && pending.accountId === user.id)
      imageSelection?.discard(pending.id);
  }, [user.id]);
  useFocusEffect(
    useCallback(() => {
      active.current = true;
      return () => {
        active.current = false;
        generation.current++;
        controller.current?.abort();
        discardPending();
      };
    }, [discardPending]),
  );
  const current = (ticket: number, epoch: number) =>
    active.current &&
    generation.current === ticket &&
    authClient.getEpoch() === epoch &&
    useSession.getState().isAuthed &&
    useSession.getState().user?.id === user.id;
  const leave = () => {
    active.current = false;
    generation.current++;
    controller.current?.abort();
    discardPending();
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/profile");
  };
  const upload = async (candidate: { id: string; source: string }) => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const ticket = ++generation.current;
    const epoch = authClient.getEpoch();
    setAttempt(candidate);
    setUploadStatus("uploading");
    setError("");
    try {
      if (!USE_REAL_API) {
        setAvatarDraft({ id: candidate.id, preview: candidate.source });
      } else {
        const result = await profileMedia.upload(
          candidate.source,
          candidate.id,
          abort.signal,
        );
        if (!current(ticket, epoch)) return;
        setAvatarDraft({ id: result.view.id, preview: result.preview });
      }
      if (current(ticket, epoch)) {
        setAttempt(null);
        setUploadStatus("idle");
      }
    } catch (cause) {
      if (!current(ticket, epoch)) return;
      setUploadStatus("failed");
      setError(
        `${cause instanceof Error ? cause.message : "头像上传失败"}；原头像未更改，可重试或重新选图`,
      );
    }
  };
  const selectImage = useImageSelection({
    route: "/profile/edit",
    ready: !saving,
    apply(result) {
      if (
        !active.current ||
        result.accountId !== user.id ||
        result.target !== "avatar"
      )
        return;
      try {
        const context = readProfileSelection(result.context);
        if (selectionToken.current && selectionToken.current !== context.token)
          return;
        selectionToken.current = context.token;
        setName(context.name);
        setBio(context.bio);
        setAvatarDraft(context.avatar);
        setUploadStatus("idle");
        if (result.error) {
          setError(result.error);
          return;
        }
        if (result.image)
          void upload({ id: result.id, source: result.image.uri });
      } catch (cause) {
        setUploadStatus("idle");
        setError(
          cause instanceof Error
            ? cause.message
            : "资料草稿恢复失败，请重新选择头像",
        );
      }
    },
  });
  const chooseAvatar = async () => {
    if (savingRef.current || selectingRef.current) return;
    selectingRef.current = true;
    controller.current?.abort();
    generation.current++;
    const token = watermarkRequestId();
    selectionToken.current = token;
    setAttempt(null);
    setError("");
    setUploadStatus("selecting");
    try {
      await selectImage(
        "avatar",
        { version: 1, token, name, bio, avatar: avatarDraft },
        2560,
      );
    } catch (cause) {
      if (!active.current || selectionToken.current !== token) return;
      setUploadStatus("idle");
      setError(cause instanceof Error ? cause.message : "无法选择头像，请重试");
    } finally {
      selectingRef.current = false;
    }
  };
  const removeAvatar = () => {
    controller.current?.abort();
    generation.current++;
    selectionToken.current = watermarkRequestId();
    discardPending();
    setAttempt(null);
    setAvatarDraft({ id: null });
    setUploadStatus("idle");
    setError("");
  };
  const cancelUpload = () => {
    controller.current?.abort();
    generation.current++;
    selectionToken.current = watermarkRequestId();
    discardPending();
    setAttempt(null);
    setUploadStatus("idle");
    setError("");
  };
  const busy = saving || uploadStatus !== "idle";

  const save = async () => {
    if (savingRef.current || uploadStatus !== "idle") return;
    setError("");
    const input = UpdateProfileInput.safeParse({
      nickname: name,
      bio,
      avatarId: avatarDraft.id,
    });
    if (!input.success) {
      setError(input.error.issues[0]?.message ?? "请检查昵称");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const ticket = generation.current;
    const epoch = authClient.getEpoch();
    try {
      const updated = await updateProfile(
        input.data,
        USE_REAL_API ? undefined : avatarDraft.preview,
      );
      if (!current(ticket, epoch)) return;
      if (!USE_REAL_API) {
        saveBio(updated.id, bio.trim());
        updateMe({
          name: updated.nickname,
          bio: bio.trim(),
          avatar: updated.avatarUrl,
        });
      }
      leave();
    } catch (error) {
      if (!current(ticket, epoch)) return;
      setError(
        error instanceof TypeError
          ? "网络连接失败，请稍后重试"
          : error instanceof Error
            ? error.message
            : "保存失败，请稍后重试",
      );
    } finally {
      if (active.current) setSaving(false);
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
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={saving ? "保存中" : "保存"}
            style={[
              {
                height: 38,
                paddingHorizontal: 20,
                borderRadius: 13,
                backgroundColor: t.fg,
                opacity: busy ? 0.5 : 1,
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
            {avatar ? (
              <Image
                source={{ uri: avatar }}
                accessibilityLabel="头像预览"
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 48,
                  borderWidth: 4,
                  borderColor: t.glassBorder,
                }}
                contentFit="cover"
              />
            ) : (
              <View
                accessibilityLabel="默认头像"
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 48,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: t.glassBg,
                }}
              >
                <UserRound color={t.fgMuted} size={42} />
              </View>
            )}
            <View style={{ flexDirection: "row", gap: 24 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="更换头像"
                disabled={saving || uploadStatus === "selecting"}
                onPress={chooseAvatar}
              >
                <Text style={{ color: t.fg, fontWeight: "700" }}>更换头像</Text>
              </Pressable>
              {avatar || attempt ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="移除头像"
                  disabled={saving}
                  onPress={removeAvatar}
                >
                  <Text style={{ color: t.fgMuted }}>移除头像</Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={{ fontSize: 12, color: t.fgMuted }}>
              {uploadStatus === "selecting"
                ? "正在选择图片…"
                : uploadStatus === "uploading"
                  ? "正在上传并准备头像预览…"
                  : avatarDraft.id === null
                    ? "头像将在保存后移除"
                    : avatarDraft.id
                      ? "新头像将在保存后生效"
                      : "选择清晰照片，头像会居中裁切"}
            </Text>
            {uploadStatus === "failed" && attempt ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="重试上传头像"
                onPress={() => upload(attempt)}
              >
                <Text style={{ color: t.fg, fontWeight: "700" }}>
                  重试上传头像
                </Text>
              </Pressable>
            ) : null}
            {attempt ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="取消本次上传"
                onPress={cancelUpload}
              >
                <Text style={{ color: t.fgMuted }}>取消本次上传</Text>
              </Pressable>
            ) : null}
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
              editable={!saving && uploadStatus !== "selecting"}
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
              editable={!saving && uploadStatus !== "selecting"}
              maxLength={PROFILE_BIO_MAX_LENGTH}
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
              {bio.length}/{PROFILE_BIO_MAX_LENGTH}
            </Text>
            {USE_REAL_API && savedBio ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="导入本机签名草稿"
                disabled={saving || uploadStatus === "selecting"}
                onPress={() =>
                  setBio(savedBio.slice(0, PROFILE_BIO_MAX_LENGTH))
                }
              >
                <Text style={{ fontSize: 12, color: t.fg }}>
                  导入本机签名草稿
                </Text>
              </Pressable>
            ) : null}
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
            （不可修改）。
            {USE_REAL_API
              ? "昵称、签名和头像会在保存后同步到账号。返回将放弃本次修改。"
              : "当前为演示模式，资料仅保存在当前设备。"}
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
