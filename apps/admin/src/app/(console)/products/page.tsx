import { Attributions } from "@/components/Attributions";
export default function Page({
  searchParams,
}: {
  searchParams: { id?: string };
}) {
  return <Attributions kind="products" initialId={searchParams.id} />;
}
