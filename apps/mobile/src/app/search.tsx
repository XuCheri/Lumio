import { useMemo, useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, type Href } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Search } from "lucide-react-native";

import { api } from "@/lib/api";
import { useCommunity } from "@/store/community";
import { shadow, useTokens } from "@/theme/tokens";

const HOT_WORDS = ["潮光之盒", "隐藏款", "情侣头像", "古风", "闺蜜双子", "Live2D"];

/** 全局搜索：奖池 / 动态 / 用户 三组结果（mock 前端过滤）。 */
export default function SearchScreen() {
  const t = useTokens();
  const router = useRouter();
  const [q, setQ] = useState("");
  const { data: pools = [] } = useQuery({ queryKey: ["pools"], queryFn: api.getPools });
  const posts = useCommunity((s) => s.posts);
  const users = useCommunity((s) => s.users);

  const kw = q.trim().toLowerCase();
  const hitPools = useMemo(
    () => (kw ? pools.filter((p) => `${p.title}${p.shopName}`.toLowerCase().includes(kw)) : []),
    [kw, pools],
  );
  const hitPosts = useMemo(() => (kw ? posts.filter((p) => p.text.toLowerCase().includes(kw)) : []), [kw, posts]);
  const hitUsers = useMemo(
    () => (kw ? Object.values(users).filter((u) => `${u.name}${u.lumioNo}`.toLowerCase().includes(kw)) : []),
    [kw, users],
  );
  const empty = kw && hitPools.length === 0 && hitPosts.length === 0 && hitUsers.length === 0;

  return (
    <View className="flex-1 bg-bg">
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        {/* 搜索栏 */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingTop: 6 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)"))} hitSlop={8}>
            <ChevronLeft size={24} color={t.fg} strokeWidth={2.4} />
          </Pressable>
          <View style={[{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 16, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, paddingHorizontal: 12, height: 42 }, shadow(t, "sm")]}>
            <Search color={t.fgMuted} size={17} strokeWidth={2.2} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="搜索奖池、动态、用户"
              placeholderTextColor={t.fgMuted}
              autoFocus
              returnKeyType="search"
              style={{ flex: 1, fontSize: 14, fontWeight: "600", color: t.fg, paddingVertical: 0 }}
            />
            {q ? (
              <Pressable onPress={() => setQ("")} hitSlop={6}>
                <Text style={{ fontSize: 13, color: t.fgMuted, fontWeight: "800" }}>✕</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {!kw ? (
            <>
              <Text style={{ fontWeight: "900", fontSize: 15, color: t.fg, marginBottom: 10 }}>🔥 热门搜索</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {HOT_WORDS.map((w) => (
                  <Pressable key={w} onPress={() => setQ(w)} style={{ height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: t.surfaceMuted, alignItems: "center", justifyContent: "center" }}>
                    <Text style={{ fontSize: 12.5, fontWeight: "700", color: t.fg }}>{w}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : empty ? (
            <View style={{ padding: 48, alignItems: "center" }}>
              <Text style={{ fontSize: 13, fontWeight: "700", color: t.fgMuted }}>没有找到「{q.trim()}」相关内容</Text>
            </View>
          ) : (
            <View style={{ gap: 20 }}>
              {hitPools.length > 0 ? (
                <View style={{ gap: 10 }}>
                  <Text style={{ fontWeight: "900", fontSize: 15, color: t.fg }}>扭蛋奖池</Text>
                  {hitPools.map((p) => (
                    <Pressable key={p.id} onPress={() => router.push(`/pool/${p.id}` as Href)} style={[{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: t.surface, borderRadius: 16, borderWidth: 1, borderColor: t.border, padding: 10 }, shadow(t, "sm")]}>
                      <Image source={{ uri: p.coverUrl }} style={{ width: 56, height: 56, borderRadius: 12 }} contentFit="cover" />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ fontWeight: "800", fontSize: 14.5, color: t.fg }} numberOfLines={1}>{p.title}</Text>
                        <Text style={{ fontSize: 11.5, fontWeight: "600", color: t.fgMuted, marginTop: 2 }} numberOfLines={1}>{p.shopName} · {p.unitPrice.amount}💎/抽</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {hitUsers.length > 0 ? (
                <View style={{ gap: 10 }}>
                  <Text style={{ fontWeight: "900", fontSize: 15, color: t.fg }}>用户</Text>
                  {hitUsers.map((u) => (
                    <Pressable key={u.id} onPress={() => router.push(`/u/${u.id}` as Href)} style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: t.surface, borderRadius: 16, borderWidth: 1, borderColor: t.border, padding: 10 }}>
                      <Image source={{ uri: u.avatar }} style={{ width: 44, height: 44, borderRadius: 22 }} contentFit="cover" />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ fontWeight: "800", fontSize: 14, color: t.fg }} numberOfLines={1}>{u.name}</Text>
                        <Text style={{ fontSize: 11, fontWeight: "600", color: t.fgMuted, marginTop: 2 }} numberOfLines={1}>LUMIO 号：{u.lumioNo}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {hitPosts.length > 0 ? (
                <View style={{ gap: 10 }}>
                  <Text style={{ fontWeight: "900", fontSize: 15, color: t.fg }}>社区动态</Text>
                  {hitPosts.map((p) => (
                    <Pressable key={p.id} onPress={() => router.push(`/post/${p.id}` as Href)} style={{ flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: t.surface, borderRadius: 16, borderWidth: 1, borderColor: t.border, padding: 10 }}>
                      <Image source={{ uri: p.images[0] }} style={{ width: 56, height: 56, borderRadius: 12 }} contentFit="cover" />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ fontWeight: "700", fontSize: 13, color: t.fg, lineHeight: 18 }} numberOfLines={2}>{p.text}</Text>
                        <Text style={{ fontSize: 11, fontWeight: "600", color: t.fgMuted, marginTop: 3 }}>{users[p.userId]?.name ?? "用户"} · 赞 {p.likes}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
