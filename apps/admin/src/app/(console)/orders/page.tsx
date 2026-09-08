import { CustomerOrders } from "@/components/Customers";
export default function OrdersPage({
  searchParams,
}: {
  searchParams: { id?: string };
}) {
  return (
    <CustomerOrders
      id={typeof searchParams.id === "string" ? searchParams.id : undefined}
    />
  );
}
