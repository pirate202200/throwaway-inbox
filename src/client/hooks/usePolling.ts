import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

/** Reloads one route's loader every few seconds while the page is visible. */
export function usePolling(routeId: string, everyMs = 3000) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void router.invalidate({ filter: (match) => match.routeId === routeId });
    }, everyMs);
    return () => clearInterval(timer);
  }, [router, routeId, everyMs]);
}
