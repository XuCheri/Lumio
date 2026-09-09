import { Fragment, type PropsWithChildren } from "react";
import { Redirect } from "expo-router";
import { useSession } from "@/store/session";

/** Keep account forms closed until identity is confirmed; switching users drops drafts. */
export function AccountRequired({ children }: PropsWithChildren) {
  const { ready, restorationError, isAuthed, user } = useSession();
  if (!ready || restorationError) return null;
  if (!isAuthed || !user) return <Redirect href="/login" />;
  return <Fragment key={user.id}>{children}</Fragment>;
}
