import { Fragment, type PropsWithChildren } from "react";
import { usePathname } from "expo-router";
import { useAccountRedirect } from "@/hooks/use-account-redirect";
import { useSession } from "@/store/session";

/** Keep account forms closed until identity is confirmed; switching users drops drafts. */
export function AccountRequired({
  children,
  returnTo,
}: PropsWithChildren<{ returnTo?: string }>) {
  const pathname = usePathname();
  useAccountRedirect(returnTo ?? pathname);
  const { ready, restorationError, isAuthed, user } = useSession();
  if (!ready || restorationError) return null;
  if (!isAuthed || !user) return null;
  return <Fragment key={user.id}>{children}</Fragment>;
}
