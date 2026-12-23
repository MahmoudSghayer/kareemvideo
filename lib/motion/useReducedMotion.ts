import { useSyncExternalStore } from "react";
import { prefersReducedMotion } from "./env";

function subscribe(onChange: () => void) {
  const list = window.matchMedia("(prefers-reduced-motion: reduce)");
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

// False on the server and during hydration, then follows the media query.
export const usePrefersReducedMotion = () =>
  useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
