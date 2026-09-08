import { Customers } from "@/components/Customers";
export default function UsersPage({
  searchParams,
}: {
  searchParams: { id?: string };
}) {
  return (
    <Customers
      id={typeof searchParams.id === "string" ? searchParams.id : undefined}
    />
  );
}
