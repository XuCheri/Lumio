import { PoolListScreen } from "@/components/pool-list";
export default function HistoryScreen() {
  return (
    <PoolListScreen
      title="浏览记录"
      kind="history"
      emptyText="还没有浏览记录，去扭蛋商城逛逛吧～"
    />
  );
}
