"use client";

// useUnsavedChangesGuard(dirty, { onDiscard: () => uploads.discardAll() });
//
// Covers reload, tab close and in-app links. The App Router offers no hook for the browser's
// back button, so that one is not intercepted.

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useConfirm } from "./ConfirmDialog";

export function useUnsavedChangesGuard(dirty: boolean, { onDiscard }: { onDiscard?: () => void } = {}) {
  const confirm = useConfirm();
  const router = useRouter();
  const discard = useRef(onDiscard);
  discard.current = onDiscard;

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      event.preventDefault();
      event.stopPropagation();
      void confirm({
        title: "Leave without saving?",
        body: "Your changes on this page will be lost.",
        confirmLabel: "Leave",
        cancelLabel: "Keep editing",
        tone: "danger",
      }).then((leave) => {
        if (!leave) return;
        discard.current?.();
        router.push(url.pathname + url.search + url.hash);
      });
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty, confirm, router]);
}
