import { useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, RefreshCw } from "lucide-react-native";

import { useCommunity } from "@/store/community";
import { shadow, useTokens } from "@/theme/tokens";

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
    <View className="flex-1 bg-bg">
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={{ height: 48, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 10 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/profile"))} hitSlop={8}>
            <ChevronLeft size={24} color={t.fg} strokeWidth={2.4} />
          </Pressable>
          <Text style={{ fontWeight: "900", fontSize: 18, color: t.fg, flex: 1 }}>编辑资料</Text>
          <Pressable onPress={save} style={{ height: 34, paddingHorizontal: 18, borderRadius: 17, backgroundColor: t.aqua, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontWeight: "800", fontSize: 13, color: "#fff" }}>保存</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ padding: 20, gap: 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {/* 头像 */}
          <View style={{ alignItems: "center", gap: 10 }}>
            <Image source={{ uri: avatar }} style={{ width: 92, height: 92, borderRadius: 46, borderWidth: 3, borderColor: t.surface }} contentFit="cover" />
            <Pressable onPress={shuffleAvatar} style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: t.surfaceMuted }}>
              <RefreshCw size={13} color={t.aqua} strokeWidth={2.4} />
              <Text style={{ fontSize: 12, fontWeight: "800", color: t.aqua }}>换头像（上线后支持上传）</Text>
            </Pressable>
          </View>

          {/* 昵称 */}
          <View style={{ gap: 8 }}>
            <Text style={{ fontWeight: "800", fontSize: 13.5, color: t.fg }}>昵称</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              maxLength={16}
              placeholder="给自己取个好听的名字"
              placeholderTextColor={t.fgMuted}
              style={[{ height: 48, borderRadius: 14, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, paddingHorizontal: 14, fontSize: 14, fontWeight: "600", color: t.fg }, shadow(t, "sm")]}
            />
          </View>

          {/* 签名 */}
          <View style={{ gap: 8 }}>
            <Text style={{ fontWeight: "800", fontSize: 13.5, color: t.fg }}>个性签名</Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              maxLength={60}
              multiline
              placeholder="介绍一下自己～"
              placeholderTextColor={t.fgMuted}
              style={[{ minHeight: 88, borderRadius: 14, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, paddingHorizontal: 14, paddingTop: 12, fontSize: 14, fontWeight: "600", color: t.fg, textAlignVertical: "top" }, shadow(t, "sm")]}
            />
            <Text style={{ fontSize: 10.5, fontWeight: "600", color: t.fgMuted, alignSelf: "flex-end" }}>{bio.length}/60</Text>
          </View>

          <Text style={{ fontSize: 11, fontWeight: "600", color: t.fgMuted, lineHeight: 17 }}>
            LUMIO 号：{me?.lumioNo}（不可修改）。头像上传、实名信息等将在接入后端后开放。
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
