import { useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, RefreshCw } from "lucide-react-native";

import { SceneBackground } from "@/components/scene-bg";
import { useCommunity } from "@/store/community";
import { displayFont, softCardEdge, useTokens } from "@/theme/tokens";

/** 编辑资料：头像（mock 换一换）/ 昵称 / 签名。保存写回 community store 的 me。 */
export default function EditProfileScreen() {
  const t = useTokens();
  const router = useRouter();
  const me = useCommunity((s) => s.users[s.me]);
  const updateMe = useCommunity((s) => s.updateMe);

  const [name, setName] = useState(me?.name ?? "");
  const [bio, setBio] = useState(me?.bio ?? "");
  const [avatar, setAvatar] = useState(me?.avatar ?? "");
  const [seed, setSeed] = useState(0);

  const shuffleAvatar = () => {
    const n = seed + 1;
    setSeed(n);
    setAvatar(`https://picsum.photos/seed/lumio-av-me-${n}/120/120`);
  };

  const save = () => {
    updateMe({ name: name.trim() || me?.name, bio: bio.trim(), avatar });
    router.back();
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
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/(tabs)/profile")
            }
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
              保存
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
            <Pressable
              onPress={shuffleAvatar}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                height: 36,
                paddingHorizontal: 16,
                borderRadius: 12,
                backgroundColor: t.aqua + "18",
                borderWidth: 1,
                borderColor: t.aqua + "30",
              }}
            >
              <RefreshCw size={13} color={t.aqua} strokeWidth={2.4} />
              <Text style={{ fontSize: 12, fontWeight: "800", color: t.aqua }}>
                换头像（上线后支持上传）
              </Text>
            </Pressable>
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
              maxLength={16}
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
            LUMIO 号：{me?.lumioNo}
            （不可修改）。头像上传、实名信息等将在接入后端后开放。
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
