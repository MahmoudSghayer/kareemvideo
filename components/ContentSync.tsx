"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * When the owner saves something in the dashboard, the public tabs open in the same browser fetch
 * themselves again, keeping scroll, typing and language. lib/admin/api sends the message; for
 * anyone else nothing ever arrives.
 */
export function ContentSync() {
  const router = useRouter();

  useEffect(() => {
    if (!("BroadcastChannel" in window)) return;
    const channel = new BroadcastChannel("ka-content");
    let stale = false;
    let timer: number | undefined;
    // A hidden tab waits until it is looked at.
    const refresh = () => {
      if (!stale || document.hidden) return;
      stale = false;
      router.refresh();
    };
    channel.onmessage = () => {
      stale = true;
      window.clearTimeout(timer);
      // Several saves in a row make one refresh.
      timer = window.setTimeout(refresh, 400);
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      channel.close();
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  return null;
}
