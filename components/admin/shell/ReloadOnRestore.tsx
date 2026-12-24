"use client";

// Back and Forward bring a screen out of the router's cache, as it was when it was left. That is
// wrong once another tab has saved something, so then the browser loads the screen instead. This
// tab's own saves and a tab that heard nothing keep the instant restore.
import { useEffect } from "react";
import { TAB_ID } from "@/lib/admin/api";

export function ReloadOnRestore() {
  useEffect(() => {
    if (!("BroadcastChannel" in window)) return;
    const channel = new BroadcastChannel("ka-content");
    // Cleared by the reload itself, which starts the page anew.
    let outdated = false;
    channel.onmessage = (event) => {
      if (event.data !== TAB_ID) outdated = true;
    };
    // By now the address is that of the entry being restored.
    const restore = () => {
      if (outdated) window.location.reload();
    };
    window.addEventListener("popstate", restore);
    return () => {
      channel.close();
      window.removeEventListener("popstate", restore);
    };
  }, []);
  return null;
}
