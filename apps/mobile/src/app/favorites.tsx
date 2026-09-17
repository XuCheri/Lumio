import { PoolListScreen } from "@/components/pool-list";
export default function FavoritesScreen() {
  return (
    <PoolListScreen
      title="收藏袋"
      kind="favorites"
      emptyText="还没有收藏，去扭蛋商城逛逛吧～"
    />
  );
}
