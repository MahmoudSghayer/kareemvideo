"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { onScrollFrame } from "@/lib/motion/scroll";
import { prefersReducedMotion } from "@/lib/motion/env";
import { usePrefersReducedMotion } from "@/lib/motion/useReducedMotion";

// Drives every [data-parallax="speed"] element through the CSS `translate`
// property, so it composes with transforms owned by CSS or Framer.
// data-parallax-from="top" measures from the document top (hero layers) instead
// of from the viewport centre.
export function Parallax() {
  const pathname = usePathname() ?? "";
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const items = Array.from(document.querySelectorAll<HTMLElement>("[data-parallax]")).map(
      (el) => ({
        el,
        speed: parseFloat(el.dataset.parallax || "0"),
        fromTop: el.dataset.parallaxFrom === "top",
        // Cap the drift so very tall viewports cannot push a layer out of its section.
        max: parseFloat(el.dataset.parallaxMax || "60"),
        offset: 0,
        visible: false,
      })
    );
    const byEl = new Map(items.map((i) => [i.el as Element, i]));
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          const item = byEl.get(e.target);
          if (item) item.visible = e.isIntersecting;
        }),
      { rootMargin: "20% 0px" }
    );
    items.forEach((i) => io.observe(i.el));

    const off = onScrollFrame(({ y, vh }) => {
      // Read everything first, then write.
      const next = items.map((i) => {
        if (i.fromTop) return y < vh * 1.3 ? y * i.speed : i.offset;
        if (!i.visible) return i.offset;
        const r = i.el.getBoundingClientRect();
        const drift = (r.top - i.offset + r.height / 2 - vh / 2) * -i.speed;
        return Math.max(-i.max, Math.min(i.max, drift));
      });
      items.forEach((i, n) => {
        if (Math.abs(next[n] - i.offset) < 0.5) return;
        i.offset = next[n];
        i.el.style.translate = `0 ${next[n].toFixed(1)}px`;
      });
    });

    return () => {
      off();
      io.disconnect();
      items.forEach((i) => (i.el.style.translate = ""));
    };
  }, [pathname, reduced]);

  return null;
}
