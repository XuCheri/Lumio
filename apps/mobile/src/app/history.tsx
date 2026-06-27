import { PoolListScreen } from "@/components/pool-list";
import { useCollections } from "@/store/collections";

export default function HistoryScreen() {
  const browsed = useCollections((s) => s.browsed);
  return <PoolListScreen title="浏览记录" ids={browsed} emptyText="还没有浏览记录，去扭蛋商城逛逛吧～" />;
}
