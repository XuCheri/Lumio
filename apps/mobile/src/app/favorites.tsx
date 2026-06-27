import { PoolListScreen } from "@/components/pool-list";
import { useCollections } from "@/store/collections";

export default function FavoritesScreen() {
  const favorites = useCollections((s) => s.favorites);
  return <PoolListScreen title="收藏袋" ids={favorites} emptyText="还没有收藏，去扭蛋商城逛逛吧～" />;
}
