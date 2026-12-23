"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from "react";
import Lenis from "lenis";
import { prefersReducedMotion } from "@/lib/motion/env";
import { usePrefersReducedMotion } from "@/lib/motion/useReducedMotion";

interface LenisCtx {
  /** Smooth-scroll to a position or element (elements honour their CSS scroll-margin). */
  scrollTo: (target: HTMLElement | number) => void;
  /** Drop any in-flight smooth scroll so it cannot fight a navigation. */
  halt: () => void;
}

const Ctx = createContext<LenisCtx | null>(null);

export function LenisProvider({ children }: { children: React.ReactNode }) {
  const lenisRef = useRef<Lenis | null>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const lenis = new Lenis({
      duration: 1.1,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      autoRaf: true,
    });
    lenisRef.current = lenis;
    return () => {
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [reduced]);

  const scrollTo = useCallback<LenisCtx["scrollTo"]>((target) => {
    const lenis = lenisRef.current;
    if (lenis) {
      lenis.scrollTo(target);
      return;
    }
    const behavior = prefersReducedMotion() ? "auto" : "smooth";
    if (typeof target === "number") window.scrollTo({ top: target, behavior });
    else target.scrollIntoView({ behavior });
  }, []);

  const halt = useCallback(() => {
    lenisRef.current?.stop();
    lenisRef.current?.start();
  }, []);

  // Same-page hash links scroll instead of jumping. Capture phase so that
  // next/link sees defaultPrevented and does not also run a router navigation.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[href*='#']");
      if (!a || (a.target && a.target !== "_self")) return;
      const url = new URL(a.href);
      if (url.origin !== location.origin || url.pathname !== location.pathname) return;
      const el = url.hash.length > 1 && document.getElementById(url.hash.slice(1));
      if (!el) return;
      e.preventDefault();
      scrollTo(el);
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", halt);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", halt);
    };
  }, [scrollTo, halt]);

  const value = useMemo(() => ({ scrollTo, halt }), [scrollTo, halt]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSmoothScroll() {
  return useContext(Ctx);
}
