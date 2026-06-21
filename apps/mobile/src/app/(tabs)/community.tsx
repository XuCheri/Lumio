import { useState } from "react";
import { Image } from "expo-image";
import { useQuery } from "@tanstack/react-query";
import { Heart, MessageCircle, PencilLine, Share2 } from "lucide-react-native";
import { Pressable, Text, View } from "react-native";

import { Card, IconButton, Screen, ScreenHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useTokens } from "@/theme/tokens";
import type { Post } from "@lumio/shared";

export default function CommunityScreen() {
  const t = useTokens();
  const [feed, setFeed] = useState<Post["feed"]>("recommend");
  const { data: posts } = useQuery({ queryKey: ["posts", feed], queryFn: () => api.getPosts(feed) });

  return (
    <Screen>
      <ScreenHeader
        kicker="COMMUNITY"
        title="动态社区"
        right={
          <IconButton>
            <PencilLine color={t.fg} size={19} strokeWidth={2.2} />
          </IconButton>
        }
      />

      <View className="flex-row" style={{ gap: 8 }}>
        {(["recommend", "following"] as const).map((f) => (
          <Pressable
            key={f}
            onPress={() => setFeed(f)}
            className={`min-h-[34px] justify-center rounded-full border px-4 ${
              feed === f ? "border-warm bg-warm" : "border-border bg-surface"
            }`}
          >
            <Text className={`text-[13px] font-black ${feed === f ? "text-white" : "text-fg-muted"}`}>
              {f === "recommend" ? "推荐" : "关注"}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={{ gap: 12 }}>
        {(posts ?? []).map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
        {posts && posts.length === 0 ? (
          <Card className="items-center p-8">
            <Text className="text-[14px] font-bold text-fg-muted">还没有关注的人，去推荐流逛逛吧～</Text>
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}

function PostCard({ post }: { post: Post }) {
  const t = useTokens();
  return (
    <Card className="p-4" >
      <View className="flex-row items-center" style={{ gap: 10 }}>
        <Image source={{ uri: post.authorAvatarUrl }} style={{ width: 40, height: 40, borderRadius: 20 }} contentFit="cover" />
        <View style={{ flex: 1 }}>
          <Text className="text-[15px] font-black text-fg">{post.authorName}</Text>
          <Text className="text-[11px] font-bold text-fg-muted">原创画师 · 刚刚</Text>
        </View>
      </View>

      <Text className="mt-3 text-[14px] leading-5 text-fg">{post.text}</Text>

      {post.imageUrls.length > 0 ? (
        <View className="mt-3 flex-row flex-wrap" style={{ gap: 6 }}>
          {post.imageUrls.map((uri, i) => (
            <Image
              key={i}
              source={{ uri }}
              style={{ width: post.imageUrls.length === 1 ? "100%" : "48.5%", height: 150, borderRadius: 14 }}
              contentFit="cover"
              transition={180}
            />
          ))}
        </View>
      ) : null}

      <View className="mt-3 flex-row items-center" style={{ gap: 20 }}>
        <View className="flex-row items-center" style={{ gap: 5 }}>
          <Heart color={t.warm} size={18} strokeWidth={2.3} />
          <Text className="text-[12px] font-extrabold text-fg-muted">{post.likeCount}</Text>
        </View>
        <View className="flex-row items-center" style={{ gap: 5 }}>
          <MessageCircle color={t.fgMuted} size={18} strokeWidth={2.3} />
          <Text className="text-[12px] font-extrabold text-fg-muted">{post.commentCount}</Text>
        </View>
        <View className="flex-row items-center" style={{ gap: 5 }}>
          <Share2 color={t.fgMuted} size={18} strokeWidth={2.3} />
        </View>
      </View>
    </Card>
  );
}
