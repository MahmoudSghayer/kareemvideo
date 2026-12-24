"use client";

// useUnsavedChangesGuard(dirty, { onDiscard: () => uploads.discardAll() });
//
// Covers reload, tab close and in-app links. The App Router offers no hook for the browser's
// back button, so that one is not intercepted.

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useConfirm } from "./ConfirmDialog";

// Every dirty form on screen, so that leaving by other means (Lock) can ask first.
const guards = new Set<() => unknown>();
let leaving = false;

/**
 * For actions that leave the page without a link. `ask` runs only if a form is dirty. Resolves
 * false to stay; otherwise the forms' files are discarded and the browser's own prompt is off
 * until `stayed()`.
 */
export async function leaveGuardedForms(ask: () => Promise<boolean>): Promise<boolean> {
  if (guards.size === 0) return true;
  if (!(await ask())) return false;
  leaving = true;
  // Awaited: the deletes need the session that is about to end.
  await Promise.all(Array.from(guards, (discard) => discard()));
  return true;
}

export const stayed = () => void (leaving = false);

/** For a page load after which the screen is gone whatever is answered: the browser does not ask. */
export const leaveWithoutAsking = () => void (leaving = true);
export const isLeaving = () => leaving;

export function useUnsavedChangesGuard(dirty: boolean, { onDiscard }: { onDiscard?: () => unknown } = {}) {
  const confirm = useConfirm();
  const router = useRouter();
  const discard = useRef(onDiscard);
  discard.current = onDiscard;

  useEffect(() => {
    if (!dirty) return;
    const guard = () => discard.current?.();
    guards.add(guard);
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (leaving) return;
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
      guards.delete(guard);
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty, confirm, router]);
}
