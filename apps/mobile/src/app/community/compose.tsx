import { useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { ChevronRight, Hash, Plus, Stamp, X } from "lucide-react-native";

import { useCommunity } from "@/store/community";
import { useTokens } from "@/theme/tokens";

const MAX_IMG = 9;
const newImg = (n: number) => `https://picsum.photos/seed/lumio-compose-${n}-${Math.floor(Date.now() / 1000)}/300/300`;
const REL_POOL = { id: "pool-tidelight", title: "潮光之盒" };

export default function ComposeScreen() {
  const t = useTokens();
  const router = useRouter();
  const topics = useCommunity((s) => s.topics);
  const addPost = useCommunity((s) => s.addPost);

  const [images, setImages] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [linkPool, setLinkPool] = useState(false);
  const [visible, setVisible] = useState<"public" | "private">("public");
  const [seed, setSeed] = useState(0);

  const canPost = text.trim().length > 0 || images.length > 0;

  function publish() {
    if (!canPost) return;
    const id = addPost({
      images,
      text: text.trim(),
      topics: picked,
      relatedPoolId: linkPool ? REL_POOL.id : undefined,
      relatedPoolTitle: linkPool ? REL_POOL.title : undefined,
    });
    router.replace(`/post/${id}` as Href);
  }

  return (
    <View className="flex-1 bg-bg">
      {/* header */}
      <View style={{ backgroundColor: t.surface }}>
        <SafeAreaView edges={["top"]}>
          <View style={{ height: 50, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18 }}>
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/community"))} hitSlop={8}>
              <Text style={{ fontSize: 14, color: t.fgMuted, fontWeight: "700" }}>取消</Text>
            </Pressable>
            <Text style={{ fontWeight: "800", fontSize: 16, color: t.fg }}>发布动态</Text>
            <Pressable onPress={publish} style={{ height: 32, paddingHorizontal: 18, borderRadius: 16, backgroundColor: canPost ? t.aqua : t.border, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>发布</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* 九宫格 */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {images.map((src, i) => (
            <View key={i} style={{ width: "31.5%", aspectRatio: 1, borderRadius: 14, overflow: "hidden" }}>
              <Image source={{ uri: src }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={120} />
              <Pressable onPress={() => setImages((a) => a.filter((_, k) => k !== i))} style={{ position: "absolute", top: 4, right: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(22,36,63,0.6)", alignItems: "center", justifyContent: "center" }}>
                <X size={11} color="#fff" strokeWidth={2.6} />
              </Pressable>
            </View>
          ))}
          {images.length < MAX_IMG ? (
            <Pressable
              onPress={() => { setImages((a) => [...a, newImg(seed)]); setSeed((s) => s + 1); }}
              style={{ width: "31.5%", aspectRatio: 1, borderRadius: 14, borderWidth: 2, borderColor: t.border, borderStyle: "dashed", backgroundColor: t.surface, alignItems: "center", justifyContent: "center", gap: 4 }}
            >
              <Plus size={26} color={t.aqua} strokeWidth={2.4} />
              <Text style={{ fontSize: 10, color: t.fgMuted, fontWeight: "700" }}>{images.length}/9</Text>
            </Pressable>
          ) : null}
        </View>

        {/* 文案 */}
        <View style={{ marginTop: 16, minHeight: 96, borderRadius: 16, backgroundColor: t.surfaceMuted, padding: 14 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="分享你的抽卡瞬间…"
            placeholderTextColor={t.fgMuted}
            multiline
            style={{ fontSize: 14, color: t.fg, fontWeight: "500", lineHeight: 22, minHeight: 70, textAlignVertical: "top" }}
          />
        </View>

        {/* 加话题 */}
        <View style={{ marginTop: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <Hash size={18} color={t.aqua} strokeWidth={2.2} />
            <Text style={{ fontSize: 14, color: t.fg, fontWeight: "700" }}>加话题</Text>
            <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600" }}>（可多选）</Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {topics.map((tp) => {
              const on = picked.includes(tp.id);
              return (
                <Pressable
                  key={tp.id}
                  onPress={() => setPicked((a) => (on ? a.filter((x) => x !== tp.id) : [...a, tp.id]))}
                  style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: on ? t.aqua + "1A" : t.surface, borderWidth: 1, borderColor: on ? t.aqua : t.border }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: on ? t.aqua : t.fgMuted }}>#{tp.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 关联奖池 */}
        <Pressable
          onPress={() => setLinkPool((v) => !v)}
          style={{ marginTop: 16, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, borderWidth: 1, borderColor: t.border, padding: 14 }}
        >
          <Stamp size={18} color={t.aqua} strokeWidth={2.1} />
          <Text style={{ fontSize: 14, color: t.fg, fontWeight: "700" }}>关联头像 / 奖池</Text>
          <Text style={{ fontSize: 12, color: linkPool ? t.aqua : t.fgMuted, fontWeight: "700", marginLeft: "auto", marginRight: 6 }}>{linkPool ? REL_POOL.title : "不关联"}</Text>
          <ChevronRight size={16} color={t.border} strokeWidth={2.2} />
        </Pressable>

        {/* 可见范围 */}
        <View style={{ marginTop: 16, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ fontSize: 13, color: t.fgMuted, fontWeight: "700" }}>可见范围</Text>
          <View style={{ flexDirection: "row", backgroundColor: t.surfaceMuted, borderRadius: 14, padding: 3 }}>
            {([["public", "公开"], ["private", "仅自己"]] as const).map(([k, l]) => {
              const on = visible === k;
              return (
                <Pressable key={k} onPress={() => setVisible(k)} style={[{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 11 }, on ? { backgroundColor: t.surface } : null]}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: on ? t.aqua : t.fgMuted }}>{l}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
