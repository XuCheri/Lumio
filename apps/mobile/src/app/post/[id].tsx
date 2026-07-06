import { useRef, useState } from "react";
import { Image } from "expo-image";
import { Pressable, ScrollView, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { Bookmark, ChevronLeft, Heart, MessageCircle, MoreHorizontal, Repeat2, Share2 } from "lucide-react-native";

import { ReportSheet } from "@/components/report-sheet";
import { ShareSheet } from "@/components/share-sheet";
import { fmtK } from "@/components/post-waterfall";
import { useAuthGuard } from "@/lib/auth-guard";
import { useCommunity } from "@/store/community";
import { useTokens } from "@/theme/tokens";

export default function PostDetailScreen() {
  const t = useTokens();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const guard = useAuthGuard();
  const { id } = useLocalSearchParams<{ id: string }>();

  const post = useCommunity((s) => s.posts.find((p) => p.id === id));
  const users = useCommunity((s) => s.users);
  const topics = useCommunity((s) => s.topics);
  const commentsMap = useCommunity((s) => s.comments);
  const toggleLike = useCommunity((s) => s.toggleLike);
  const toggleCollect = useCommunity((s) => s.toggleCollect);
  const toggleFollow = useCommunity((s) => s.toggleFollow);
  const addComment = useCommunity((s) => s.addComment);
  const deleteComment = useCommunity((s) => s.deleteComment);
  const toggleRepost = useCommunity((s) => s.toggleRepost);
  const me = useCommunity((s) => s.me);

  const [idx, setIdx] = useState(0);
  const [w, setW] = useState(0);
  const [draft, setDraft] = useState("");
  const [share, setShare] = useState(false);
  const [viewer, setViewer] = useState(false);
  const [report, setReport] = useState(false);
  const scRef = useRef<ScrollView>(null);

  if (!post) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ color: t.fgMuted, fontWeight: "700" }}>动态不存在</Text>
      </View>
    );
  }
  const author = users[post.userId];
  const comments = (id ? commentsMap[id] : undefined) ?? [];
  const topicName = (tid: string) => topics.find((x) => x.id === tid)?.name ?? tid;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (w > 0) setIdx(Math.round(e.nativeEvent.contentOffset.x / w));
  };
  function submit() {
    const text = draft.trim();
    if (!text) return;
    guard({ run: () => { addComment(post!.id, text); setDraft(""); } });
  }

  return (
    <View className="flex-1 bg-bg">
      {/* header */}
      <View style={{ backgroundColor: t.surface }}>
        <SafeAreaView edges={["top"]}>
          <View style={{ height: 50, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14 }}>
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/community"))} hitSlop={8}>
              <ChevronLeft size={24} color={t.fg} strokeWidth={2.4} />
            </Pressable>
            <Pressable onPress={() => router.push(`/u/${post.userId}` as Href)} style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
              <Image source={{ uri: author?.avatar }} style={{ width: 34, height: 34, borderRadius: 17 }} contentFit="cover" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontWeight: "800", fontSize: 14, color: t.fg }} numberOfLines={1}>{author?.name ?? "用户"}</Text>
                <Text style={{ fontSize: 10.5, color: t.fgMuted, fontWeight: "600" }}>{post.time}</Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => guard({ run: () => toggleFollow(post.userId) })}
              style={{ height: 30, paddingHorizontal: 16, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: author?.isFollowing ? t.surfaceMuted : t.aqua, borderWidth: author?.isFollowing ? 1 : 0, borderColor: t.border }}
            >
              <Text style={{ fontWeight: "800", fontSize: 12, color: author?.isFollowing ? t.fgMuted : "#fff" }}>{author?.isFollowing ? "已关注" : "+ 关注"}</Text>
            </Pressable>
            <Pressable onPress={() => setReport(true)} hitSlop={8}>
              <MoreHorizontal size={22} color={t.fg} strokeWidth={2} />
            </Pressable>
          </View>
        </SafeAreaView>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        {/* 主图轮播 */}
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ backgroundColor: t.surfaceMuted }}>
          <ScrollView ref={scRef} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onScroll={onScroll} scrollEventThrottle={16}>
            {post.images.map((src, i) => (
              <Pressable key={i} onPress={() => setViewer(true)} style={{ width: w, height: w * 1.0 }}>
                {w > 0 ? <Image source={{ uri: src }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={160} /> : null}
              </Pressable>
            ))}
          </ScrollView>
          {post.images.length > 1 ? (
            <>
              <View style={{ position: "absolute", top: 12, right: 14, backgroundColor: "rgba(22,36,63,0.5)", borderRadius: 11, paddingHorizontal: 10, paddingVertical: 3 }}>
                <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>{idx + 1} / {post.images.length}</Text>
              </View>
              <View style={{ position: "absolute", bottom: 12, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 6 }}>
                {post.images.map((_, i) => (
                  <View key={i} style={{ width: i === idx ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === idx ? "#fff" : "rgba(255,255,255,0.6)" }} />
                ))}
              </View>
            </>
          ) : null}
        </View>

        {/* 文案 + 话题 */}
        <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
          <Text style={{ fontSize: 14, color: t.fg, fontWeight: "600", lineHeight: 22 }}>{post.text}</Text>
          {post.topics.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              {post.topics.map((tid) => (
                <Pressable key={tid} onPress={() => router.push(`/topic/${tid}` as Href)} style={{ backgroundColor: t.aqua + "1A", paddingHorizontal: 11, paddingVertical: 4, borderRadius: 13 }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: t.aqua }}>#{topicName(tid)}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {/* 同款头像 */}
          {post.relatedPoolId ? (
            <Pressable
              onPress={() => router.push(`/pool/${post.relatedPoolId}` as Href)}
              style={{ flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: t.surfaceMuted, borderWidth: 1, borderColor: t.border, borderRadius: 16, padding: 10, marginTop: 14 }}
            >
              <Image source={{ uri: post.images[0] }} style={{ width: 48, height: 48, borderRadius: 12 }} contentFit="cover" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 9.5, color: t.gold, fontWeight: "800" }}>同款头像 · 来自奖池</Text>
                <Text style={{ fontWeight: "800", fontSize: 14, color: t.fg, marginTop: 2 }} numberOfLines={1}>{post.relatedPoolTitle}</Text>
                <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600", marginTop: 1 }}>概率公开</Text>
              </View>
              <View style={{ height: 32, paddingHorizontal: 16, borderRadius: 16, backgroundColor: t.aqua, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12 }}>去抽</Text>
              </View>
            </Pressable>
          ) : null}
        </View>

        {/* 评论 */}
        <View style={{ paddingHorizontal: 16, paddingTop: 18 }}>
          <Text style={{ fontWeight: "800", fontSize: 14, color: t.fg, marginBottom: 12 }}>
            评论 <Text style={{ color: t.fgMuted, fontWeight: "700" }}>{post.commentN}</Text>
          </Text>
          {comments.length === 0 ? (
            <Text style={{ fontSize: 12.5, color: t.fgMuted, fontWeight: "600", paddingVertical: 12 }}>还没有评论，来抢沙发～</Text>
          ) : (
            comments.map((c) => {
              const cu = users[c.userId];
              const ru = c.reply ? users[c.reply.userId] : undefined;
              return (
                <View key={c.id} style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
                  <Image source={{ uri: cu?.avatar }} style={{ width: 32, height: 32, borderRadius: 16 }} contentFit="cover" />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 12, color: t.fgMuted, fontWeight: "700" }}>{cu?.name ?? "用户"}</Text>
                    <Text style={{ fontSize: 13, color: t.fg, fontWeight: "500", marginTop: 3, lineHeight: 20 }}>{c.text}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 6 }}>
                      <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "600" }}>{c.time}</Text>
                      <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "700" }}>回复</Text>
                      {c.userId === me ? (
                        <Text onPress={() => deleteComment(post.id, c.id)} style={{ fontSize: 11, color: t.danger, fontWeight: "700" }}>删除</Text>
                      ) : null}
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 3, marginLeft: "auto" }}>
                        <Heart size={13} color={t.fgMuted} strokeWidth={1.8} />
                        <Text style={{ fontSize: 10.5, color: t.fgMuted, fontWeight: "700" }}>{c.likes}</Text>
                      </View>
                    </View>
                    {c.reply ? (
                      <View style={{ flexDirection: "row", gap: 8, marginTop: 10, backgroundColor: t.surfaceMuted, borderRadius: 12, padding: 9 }}>
                        <Image source={{ uri: ru?.avatar }} style={{ width: 24, height: 24, borderRadius: 12 }} contentFit="cover" />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "700" }}>
                            {ru?.name} <Text style={{ color: t.aqua }}>回复</Text> {cu?.name}
                          </Text>
                          <Text style={{ fontSize: 12.5, color: t.fg, fontWeight: "500", marginTop: 2, lineHeight: 19 }}>{c.reply.text}</Text>
                        </View>
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* 底部互动栏 */}
      <View style={{ backgroundColor: t.surface, borderTopWidth: 1, borderTopColor: t.border, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingTop: 9, paddingBottom: insets.bottom + 9 }}>
        <View style={{ flex: 1, height: 38, backgroundColor: t.surfaceMuted, borderRadius: 19, flexDirection: "row", alignItems: "center", paddingHorizontal: 15 }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="说点什么…"
            placeholderTextColor={t.fgMuted}
            onSubmitEditing={submit}
            returnKeyType="send"
            style={{ flex: 1, fontSize: 12.5, color: t.fg, fontWeight: "600" }}
          />
        </View>
        <Pressable onPress={() => guard({ run: () => toggleLike(post.id) })} style={{ alignItems: "center", flexDirection: "row", gap: 3 }}>
          <Heart size={24} color="#F08CA0" fill={post.liked ? "#F08CA0" : "transparent"} strokeWidth={1.8} />
          <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "700" }}>{fmtK(post.likes)}</Text>
        </Pressable>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
          <MessageCircle size={23} color={t.fgMuted} strokeWidth={1.9} />
          <Text style={{ fontSize: 11, color: t.fgMuted, fontWeight: "700" }}>{post.commentN}</Text>
        </View>
        <Pressable onPress={() => guard({ run: () => toggleRepost(post.id) })} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
          <Repeat2 size={23} color={post.reposted ? t.aqua : t.fgMuted} strokeWidth={1.9} />
          <Text style={{ fontSize: 11, color: post.reposted ? t.aqua : t.fgMuted, fontWeight: "700" }}>{(post.reposts ?? 0) > 0 ? fmtK(post.reposts ?? 0) : "转发"}</Text>
        </Pressable>
        <Pressable onPress={() => guard({ run: () => toggleCollect(post.id) })}>
          <Bookmark size={23} color={post.collected ? t.gold : t.fgMuted} fill={post.collected ? t.gold : "transparent"} strokeWidth={1.9} />
        </Pressable>
        <Pressable onPress={() => setShare(true)}>
          <Share2 size={22} color={t.fgMuted} strokeWidth={1.9} />
        </Pressable>
      </View>

      {/* 全屏看图 */}
      {viewer ? (
        <Pressable onPress={() => setViewer(false)} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(8,12,28,0.96)", zIndex: 120 }}>
          <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: idx * w, y: 0 }} style={{ flex: 1 }}>
              {post.images.map((src, i) => (
                <View key={i} style={{ width: w, height: "100%", alignItems: "center", justifyContent: "center" }}>
                  <Image source={{ uri: src }} style={{ width: w, height: "100%" }} contentFit="contain" />
                </View>
              ))}
            </ScrollView>
            <Text style={{ position: "absolute", bottom: 30, left: 0, right: 0, textAlign: "center", color: "rgba(255,255,255,0.6)", fontSize: 12, fontWeight: "700" }}>轻触关闭</Text>
          </SafeAreaView>
        </Pressable>
      ) : null}

      <ShareSheet visible={share} onClose={() => setShare(false)} />
      <ReportSheet visible={report} onClose={() => setReport(false)} />
    </View>
  );
}
