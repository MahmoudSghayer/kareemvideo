"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";

/** Sticks only while the whole column fits the window, so it never needs a scrollbar of its own. */
export function StickySide({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [fits, setFits] = useState(false);
  useEffect(() => {
    const column = ref.current!;
    // 16px above (top-4) and as much below.
    const measure = () => setFits(column.offsetHeight <= window.innerHeight - 32);
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
  return (
    <aside ref={ref} className={cx("flex min-w-0 flex-col gap-5", fits && "xl:sticky xl:top-4")}>
      {children}
    </aside>
  );
}
