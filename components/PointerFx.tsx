"use client";

import { useEffect } from "react";
import { hasFinePointer, prefersReducedMotion } from "@/lib/motion/env";
import { usePrefersReducedMotion } from "@/lib/motion/useReducedMotion";

const MAGNET_STRENGTH = 0.32;

// All pointer-follow effects, delegated from the document so they apply to
// content rendered later and survive route changes:
//   [data-magnetic]  pull toward the pointer
//   [data-spot]      --mx/--my for spotlight and lit hairline
//   [data-tilt]      3D tilt of its [data-tilt-inner] (or itself), plus --mx/--my
export function PointerFx() {
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    if (!hasFinePointer()) return;
    const motion = !prefersReducedMotion();
    let magnet: HTMLElement | null = null;
    let tilt: HTMLElement | null = null;
    let last: PointerEvent | null = null;
    let raf = 0;
    const pulled = new Set<HTMLElement>();

    const inner = (el: HTMLElement) =>
      el.querySelector<HTMLElement>(":scope > [data-tilt-inner]") ?? el;

    const releaseMagnet = () => {
      if (!magnet) return;
      magnet.style.transition = "translate .5s cubic-bezier(.16,1,.3,1)";
      magnet.style.translate = "0px 0px";
      magnet = null;
    };
    const releaseTilt = () => {
      if (!tilt) return;
      const el = inner(tilt);
      el.style.transform = "";
      tilt.removeAttribute("data-tilting");
      tilt = null;
    };
    const setLight = (el: HTMLElement, r: DOMRect, x: number, y: number) => {
      el.style.setProperty("--mx", `${x - r.left}px`);
      el.style.setProperty("--my", `${y - r.top}px`);
    };

    const apply = () => {
      raf = 0;
      if (!last) return;
      const { clientX: x, clientY: y } = last;
      const target = last.target as Element;
      if (!target.closest) return;

      const spot = target.closest<HTMLElement>("[data-spot]");
      if (spot) setLight(spot, spot.getBoundingClientRect(), x, y);

      if (!motion) return;

      const nextMagnet = target.closest<HTMLElement>("[data-magnetic]");
      if (nextMagnet !== magnet) releaseMagnet();
      if (nextMagnet) {
        magnet = nextMagnet;
        pulled.add(magnet);
        const r = magnet.getBoundingClientRect();
        magnet.style.transition = "translate .1s linear";
        magnet.style.translate = `${(x - r.left - r.width / 2) * MAGNET_STRENGTH}px ${
          (y - r.top - r.height / 2) * MAGNET_STRENGTH
        }px`;
      }

      const nextTilt = target.closest<HTMLElement>("[data-tilt]");
      if (nextTilt !== tilt) releaseTilt();
      if (nextTilt) {
        tilt = nextTilt;
        const r = tilt.getBoundingClientRect();
        const max = parseFloat(tilt.dataset.tilt || "") || 8;
        const rx = ((y - r.top) / r.height - 0.5) * -max;
        const ry = ((x - r.left) / r.width - 0.5) * max;
        setLight(tilt, r, x, y);
        tilt.setAttribute("data-tilting", "");
        inner(tilt).style.transform = `perspective(1100px) rotateX(${rx}deg) rotateY(${ry}deg)`;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      last = e;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      last = null;
      releaseMagnet();
      releaseTilt();
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      onLeave();
      pulled.forEach((el) => {
        el.style.translate = "";
        el.style.transition = "";
      });
    };
  }, [reduced]);

  return null;
}
