"use client";

import { createContext, useCallback, useContext, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSmoothScroll } from "@/providers/LenisProvider";
import { prefersReducedMotion } from "@/lib/motion/env";
import { tc } from "@/lib/timecode";

const COVER_MS = 260;
const REVEAL_MS = 340;
// If the route never changes (aborted or failed navigation) the panel still lifts.
const FAILSAFE_MS = 2500;

const Ctx = createContext<(href: string) => void>(() => {});

export const useTransitionNavigate = () => useContext(Ctx);

export function PageTransitionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const smooth = useSmoothScroll();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const tcRef = useRef<HTMLSpanElement | null>(null);
  const phase = useRef<"idle" | "cover" | "wait" | "reveal">("idle");
  const target = useRef("");
  const timer = useRef(0);
  const flick = useRef(0);

  const reset = useCallback(() => {
    window.clearTimeout(timer.current);
    window.clearInterval(flick.current);
    phase.current = "idle";
    const panel = panelRef.current;
    if (panel) {
      panel.removeAttribute("data-phase");
      panel.style.visibility = "hidden";
    }
  }, []);

  const reveal = useCallback(() => {
    if (phase.current !== "wait") return;
    window.clearTimeout(timer.current);
    phase.current = "reveal";
    panelRef.current?.setAttribute("data-phase", "reveal");
    timer.current = window.setTimeout(reset, REVEAL_MS);
  }, [reset]);

  const navigate = useCallback(
    (href: string) => {
      const url = new URL(href, location.href);
      if (url.pathname === location.pathname && url.search === location.search) {
        const el = url.hash && document.getElementById(url.hash.slice(1));
        smooth?.scrollTo(el || 0);
        return;
      }
      const to = url.pathname + url.search + url.hash;
      smooth?.halt();
      if (prefersReducedMotion() || url.pathname === location.pathname) {
        router.push(to);
        return;
      }

      target.current = to;
      // A second click while the panel is closing only retargets the push.
      if (phase.current === "cover" || phase.current === "wait") {
        if (phase.current === "wait") router.push(to);
        return;
      }
      reset();
      const panel = panelRef.current;
      if (!panel) {
        router.push(to);
        return;
      }
      phase.current = "cover";
      panel.style.visibility = "visible";
      panel.setAttribute("data-phase", "cover");
      const t0 = performance.now();
      flick.current = window.setInterval(() => {
        if (tcRef.current) tcRef.current.textContent = tc((performance.now() - t0) / 1000);
      }, 42);
      timer.current = window.setTimeout(() => {
        phase.current = "wait";
        if (!target.current) return reveal();
        router.push(target.current);
        timer.current = window.setTimeout(reveal, FAILSAFE_MS);
      }, COVER_MS);
    },
    [router, smooth, reset, reveal]
  );

  useEffect(() => {
    // One frame so the new page has painted and scrolled before it is uncovered.
    const id = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(id);
  }, [pathname, reveal]);

  // A click back to the current URL while the panel is closing cancels the pending push.
  // Listens on the document because hash links are handled before they reach navigate().
  useEffect(() => {
    const cancel = (e: MouseEvent) => {
      if (phase.current !== "cover" || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[href]");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) target.current = "";
    };
    document.addEventListener("click", cancel, true);
    return () => document.removeEventListener("click", cancel, true);
  }, []);

  useEffect(() => {
    window.addEventListener("popstate", reset);
    window.addEventListener("pageshow", reset);
    return () => {
      window.removeEventListener("popstate", reset);
      window.removeEventListener("pageshow", reset);
      reset();
    };
  }, [reset]);

  return (
    <Ctx.Provider value={navigate}>
      {children}
      <div ref={panelRef} data-wipe aria-hidden="true" style={{ visibility: "hidden" }}>
        <span data-wipe-edge />
        <span data-wipe-label dir="ltr">
          <span style={{ color: "#FF6A2C" }}>●</span> CUT&nbsp;&nbsp;
          <span ref={tcRef}>00:00:00:00</span>
        </span>
      </div>
    </Ctx.Provider>
  );
}
