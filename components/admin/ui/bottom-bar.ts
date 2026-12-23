"use client";

// A bar along the bottom of the screen registers itself here, and pop-up messages stay above it:
// --ka-bar is how far up from the bottom edge the highest one reaches, as measured right now.
import { useEffect, useState } from "react";

/** Fired on window when --ka-bar changes. */
export const BAR_MOVED = "ka-bar";

const bars = new Set<HTMLElement>();

function measure() {
  let reach = 0;
  for (const bar of bars) {
    const box = bar.getBoundingClientRect();
    // Hidden, scrolled away, or still up in the page rather than along its bottom.
    if (!box.height || box.top >= window.innerHeight || box.bottom <= window.innerHeight / 2) continue;
    reach = Math.max(reach, Math.ceil(window.innerHeight - box.top));
  }
  const style = document.documentElement.style;
  const next = reach ? `${reach}px` : "";
  if (style.getPropertyValue("--ka-bar") === next) return;
  if (next) style.setProperty("--ka-bar", next);
  else style.removeProperty("--ka-bar");
  window.dispatchEvent(new Event(BAR_MOVED));
}

/** Returns the ref for the bar's element; leave it off while the element is not acting as a bar. */
export function useBottomBar() {
  const [bar, setBar] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!bar) return;
    bars.add(bar);
    // A sticky bar moves with the scroll and with whatever the page above it does.
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    observer.observe(document.body);
    window.addEventListener("scroll", measure, { capture: true, passive: true });
    window.addEventListener("resize", measure);
    measure();
    return () => {
      bars.delete(bar);
      observer.disconnect();
      window.removeEventListener("scroll", measure, { capture: true });
      window.removeEventListener("resize", measure);
      measure();
    };
  }, [bar]);
  return setBar;
}
