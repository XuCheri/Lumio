import type { QueryClient, QueryKey } from "@tanstack/react-query";
/** Discard accumulated cursors and cancel the previous generation before reloading. */
export async function resetFinancePages(
  client: QueryClient,
  queryKey: QueryKey,
) {
  await client.cancelQueries({ queryKey, exact: true });
  await client.resetQueries({ queryKey, exact: true });
}
