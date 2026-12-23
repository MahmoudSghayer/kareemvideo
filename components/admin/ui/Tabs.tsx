"use client";

// <Tabs label="Editor" tabs={[{ id: "en", label: "English", content: <En /> }]} />
// Pass `value` / `onChange` to control it.

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { rovingIndex } from "./SegmentedControl";

export interface TabItem {
  id: string;
  label: ReactNode;
  content: ReactNode;
}

export function Tabs({
  label,
  tabs,
  value,
  onChange,
  className,
}: {
  label: string;
  tabs: TabItem[];
  value?: string;
  onChange?: (id: string) => void;
  className?: string;
}) {
  const base = useId();
  const [own, setOwn] = useState(tabs[0]?.id);
  const current = value ?? own;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const select = (id: string) => {
    setOwn(id);
    onChange?.(id);
  };
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const next = rovingIndex(event.key, index, tabs.length);
    if (next === null) return;
    event.preventDefault();
    select(tabs[next]!.id);
    refs.current[next]?.focus();
  };
  return (
    <div className={cx("flex min-w-0 flex-col gap-5", className)}>
      <div role="tablist" aria-label={label} className="flex gap-6 overflow-x-auto border-b border-white/[.07] [scrollbar-width:none]">
        {tabs.map((tab, i) => {
          const active = tab.id === current;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              id={`${base}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${base}-panel-${tab.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => select(tab.id)}
              onKeyDown={(event) => onKeyDown(event, i)}
              className={cx("relative h-11 flex-none text-[14px] font-medium transition-colors", active ? "text-ink" : "text-muted hover:text-ink")}
            >
              {tab.label}
              <span className={cx("absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-brand transition-opacity", active ? "opacity-100" : "opacity-0")} />
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div key={tab.id} id={`${base}-panel-${tab.id}`} role="tabpanel" aria-labelledby={`${base}-tab-${tab.id}`} hidden={tab.id !== current}>
          {tab.content}
        </div>
      ))}
    </div>
  );
}
