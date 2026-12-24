"use client";

// Back and Forward bring a screen out of the router's cache, as it was when it was left. That is
// wrong once another tab has saved something, so then the browser loads the screen instead. This
// tab's own saves and a tab that heard nothing keep the instant restore.
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, type MutableRefObject } from "react";
import { leaveWithoutAsking } from "@/components/admin/ui/use-unsaved-changes";
import { TAB_ID } from "@/lib/admin/api";

// Path and query make a screen: a change of either mounts it anew, a change of hash does not.
const addressOf = (path: string, query: URLSearchParams) => `${path}?${query}`;

// Keeps the address of the screen on show. Apart, so that only this waits inside the Suspense
// boundary that reading the query asks for.
function ShownAddress({ into }: { into: MutableRefObject<string> }) {
  into.current = addressOf(usePathname() ?? "", new URLSearchParams(useSearchParams()?.toString()));
  return null;
}

export function ReloadOnRestore() {
  // Still the screen being left when `popstate` arrives: this listener is added before the
  // router's own, which draws the restored one. Not so if it waited in the Suspense boundary.
  const shown = useRef("");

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
      // A link within the screen (#files) also fires this; its form stays, so leave it be.
      const restored = addressOf(window.location.pathname, new URLSearchParams(window.location.search));
      if (!outdated || restored === shown.current) return;
      // Back has already moved: an unsaved form goes whether or not the browser is let ask.
      leaveWithoutAsking();
      window.location.reload();
    };
    window.addEventListener("popstate", restore);
    return () => {
      channel.close();
      window.removeEventListener("popstate", restore);
    };
  }, []);
  return (
    <Suspense fallback={null}>
      <ShownAddress into={shown} />
    </Suspense>
  );
}
