"use client";

// Below the two-column layout the editor's actions live here, always within reach.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";

const TYPES_INTO = 'textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="button"]):not([type="submit"]):not([type="range"])';

export function ActionBar({ state, note, children }: { state: ReactNode; note?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [typing, setTyping] = useState(false);

  // An on-screen keyboard would push the bar over the field being typed in.
  useEffect(() => {
    const check = () => setTyping(window.matchMedia("(pointer: coarse)").matches && Boolean(document.activeElement?.matches(TYPES_INTO)));
    // After focusout the next element has not taken focus yet.
    const later = () => setTimeout(check, 0);
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", check);
      document.removeEventListener("focusout", later);
    };
  }, []);

  // Toasts sit above the bar; it is 0 high while hidden.
  useEffect(() => {
    const bar = ref.current!;
    const observer = new ResizeObserver(() => document.documentElement.style.setProperty("--ka-bar", `${bar.offsetHeight}px`));
    observer.observe(bar);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--ka-bar");
    };
  }, []);

  return (
    <div
      ref={ref}
      data-action-bar=""
      className={cx("pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 lg:left-[280px] lg:px-10 xl:hidden", typing && "hidden")}
    >
      <div className="ka-panel pointer-events-auto flex items-center gap-2 !rounded-[26px] py-2 pl-4 pr-2 shadow-panel">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          {state}
          {note && <span className="text-[11.5px] leading-tight text-[#FFC15C]">{note}</span>}
        </div>
        {children}
      </div>
    </div>
  );
}
