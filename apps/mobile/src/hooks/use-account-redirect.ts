import { useCallback } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useSession } from "@/store/session";

/** Native stacks keep hidden screens mounted. Only the focused route may request login. */
export function useAccountRedirect(returnTo: string, enabled = true) {
  const router = useRouter();
  const { ready, restorationError, isAuthed, user } = useSession();
  const userId = user?.id;
  useFocusEffect(
    useCallback(() => {
      if (!enabled || !ready || restorationError || (isAuthed && userId))
        return;
      useSession.getState().setIntended(returnTo);
      router.replace("/login");
    }, [enabled, ready, restorationError, isAuthed, userId, returnTo, router]),
  );
}
