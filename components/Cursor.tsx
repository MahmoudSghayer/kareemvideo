"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { hasFinePointer, prefersReducedMotion } from "@/lib/motion/env";
import { usePrefersReducedMotion } from "@/lib/motion/useReducedMotion";

// Custom cursor, pointer-fine only. Hover targets are resolved by delegation, and
// the follow loop only runs while the ring is still catching up with the pointer.
export function Cursor() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const shapeRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);
  const resetRef = useRef<() => void>(() => {});
  const pathname = usePathname() ?? "";
  const reduced = usePrefersReducedMotion();
  // A ref, so a preference change does not restart the follow loop and lose its position.
  const easeRef = useRef(0.18);

  useEffect(() => {
    easeRef.current = prefersReducedMotion() ? 1 : 0.18;
  }, [reduced]);

  useEffect(() => {
    if (!hasFinePointer()) return;
    const root = rootRef.current;
    const ring = ringRef.current;
    const shape = shapeRef.current;
    const dot = dotRef.current;
    const label = labelRef.current;
    if (!root || !ring || !shape || !dot || !label) return;
    root.style.display = "block";

    let mx = innerWidth / 2,
      my = innerHeight / 2,
      rx = mx,
      ry = my,
      raf = 0;
    let hover: Element | null = null;

    const loop = () => {
      rx += (mx - rx) * easeRef.current;
      ry += (my - ry) * easeRef.current;
      const settled = Math.abs(mx - rx) < 0.1 && Math.abs(my - ry) < 0.1;
      if (settled) {
        rx = mx;
        ry = my;
      }
      ring.style.transform = `translate3d(${rx}px,${ry}px,0)`;
      raf = settled ? 0 : requestAnimationFrame(loop);
    };
    const setHover = (el: Element | null) => {
      if (el === hover) return;
      hover = el;
      const text = el?.getAttribute("data-cursor")?.toUpperCase() ?? "";
      shape.dataset.state = text ? "label" : el ? "hover" : "idle";
      label.textContent = text;
    };
    resetRef.current = () => setHover(null);

    const onMove = (e: MouseEvent) => {
      mx = e.clientX;
      my = e.clientY;
      root.style.opacity = "1";
      dot.style.transform = `translate3d(${mx}px,${my}px,0)`;
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const onOver = (e: MouseEvent) => {
      const t = e.target as Element;
      setHover(t.closest?.("[data-cursor]") ?? t.closest?.("a, button, [data-magnetic]") ?? null);
    };
    const onDown = () => (ring.style.opacity = ".6");
    const onUp = () => (ring.style.opacity = "1");
    const onLeave = () => (root.style.opacity = "0");

    window.addEventListener("mousemove", onMove, { passive: true });
    document.addEventListener("mouseover", onOver);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);
    document.documentElement.addEventListener("mouseleave", onLeave);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseover", onOver);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  // The hovered element disappears with the old page.
  useEffect(() => resetRef.current(), [pathname]);

  return (
    <div ref={rootRef} aria-hidden="true" style={{ display: "none", opacity: 0 }}>
      <div ref={ringRef} data-cur-ring>
        <div ref={shapeRef} data-cur-shape data-state="idle">
          <span ref={labelRef} />
        </div>
      </div>
      <div ref={dotRef} data-cur-dot />
    </div>
  );
}
