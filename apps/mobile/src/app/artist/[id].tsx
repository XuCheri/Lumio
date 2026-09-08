import { Text, Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { PoolListScreen } from "@/components/pool-list";
import { api } from "@/lib/api";

export default function ArtistPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    data: pools = [],
    isLoading,
    error,
    refetch,
  } = useQuery({ queryKey: ["pools"], queryFn: api.getPools });
  const related = pools.filter((pool) =>
    pool.artists?.some((artist) => artist.id === id),
  );
  const artist = related
    .flatMap((pool) => pool.artists ?? [])
    .find((artist) => artist.id === id);
  if (error)
    return (
      <View style={{ padding: 32 }}>
        <Text>画师作品暂时无法加载</Text>
        <Pressable accessibilityRole="button" onPress={() => void refetch()}>
          <Text>重试</Text>
        </Pressable>
      </View>
    );
  return (
    <PoolListScreen
      title={
        isLoading
          ? "正在加载画师作品"
          : `${artist?.displayName ?? "画师"} · 参与奖池`
      }
      ids={related.map((pool) => pool.id)}
      emptyText={isLoading ? "正在加载" : "暂无公开的参与奖池"}
    />
  );
}
