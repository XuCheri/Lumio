import { useCallback, useRef } from "react";
import { useFocusEffect } from "expo-router";

/** Capture a page visit, so leaving and returning cannot revive an old request. */
export function useFocusedRequest() {
  const epoch = useRef(0);
  useFocusEffect(
    useCallback(() => {
      epoch.current++;
      return () => {
        epoch.current++;
      };
    }, []),
  );
  return useCallback(() => {
    const ticket = epoch.current;
    return () => epoch.current === ticket;
  }, []);
}
