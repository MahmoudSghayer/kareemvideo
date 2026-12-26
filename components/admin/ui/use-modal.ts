"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { isTabbable } from "@/lib/admin/tabbable";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

// Only the top-most layer reacts to Escape and Tab.
const stack: symbol[] = [];

/**
 * For things that handle Escape themselves (an open menu, a keyboard drag): while active, the
 * dialog or drawer underneath leaves the key alone.
 */
export function useEscapeLayer(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    const layer = Symbol();
    stack.push(layer);
    return () => void stack.splice(stack.indexOf(layer), 1);
  }, [active]);
}

// Dialogs can close in any order, so the page unlocks when the last one has gone.
let locks = 0;
let unlockedOverflow = "";
function lockScroll() {
  if (locks++ === 0) {
    unlockedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  return () => {
    if (--locks === 0) document.body.style.overflow = unlockedOverflow;
  };
}

/** Focus trap, Escape, scroll lock and focus return for dialogs and drawers. */
export function useModal(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const layer = Symbol();
    stack.push(layer);
    const previous = document.activeElement as HTMLElement | null;
    const unlockScroll = lockScroll();
    const tabbables = () => Array.from(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(isTabbable);

    // Wait a frame so the panel is laid out.
    const frame = requestAnimationFrame(() => {
      const root = ref.current;
      if (!root || root.contains(document.activeElement)) return;
      (root.querySelector<HTMLElement>("[data-autofocus]") ?? tabbables()[0] ?? root).focus();
    });

    const onKey = (event: KeyboardEvent) => {
      if (stack.at(-1) !== layer) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab" || !ref.current) return;
      const items = tabbables();
      if (!items.length) return event.preventDefault();
      // Focus may sit on something Tab cannot reach (a drop zone), so compare positions.
      const active = document.activeElement;
      const inside = active !== null && ref.current.contains(active);
      const side = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
      if (!inside || !items.some((el) => el !== active && active.compareDocumentPosition(el) & side)) {
        event.preventDefault();
        (event.shiftKey ? items.at(-1)! : items[0]!).focus();
      }
    };
    // Capture phase: inner layers are still registered when this decides.
    document.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey, true);
      stack.splice(stack.indexOf(layer), 1);
      unlockScroll();
      if (previous?.isConnected) previous.focus();
    };
  }, [open, ref]);
}
