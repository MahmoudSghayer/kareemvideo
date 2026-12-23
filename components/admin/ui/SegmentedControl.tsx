"use client";

// Pill filter with optional counts; arrow keys move the choice.
//
//   <SegmentedControl label="Status" value={status} onChange={setStatus}
//     options={[{ value: "all", label: "All", count: 8 }, { value: "draft", label: "Drafts", count: 1 }]} />

import { useRef, type KeyboardEvent } from "react";
import { cx } from "@/lib/admin/cx";
import { Icon, type IconName } from "../icons";

export interface Segment<V extends string> {
  value: V;
  label: string;
  count?: number;
  icon?: IconName;
}

export function rovingIndex(key: string, index: number, length: number): number | null {
  if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % length;
  if (key === "ArrowLeft" || key === "ArrowUp") return (index - 1 + length) % length;
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  return null;
}

export function SegmentedControl<V extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: Segment<V>[];
  value: V;
  onChange: (value: V) => void;
  className?: string;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const next = rovingIndex(event.key, index, options.length);
    if (next === null) return;
    event.preventDefault();
    onChange(options[next]!.value);
    buttons.current[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cx(
        "flex max-w-full gap-2 overflow-x-auto [scrollbar-width:none] lg:w-fit lg:gap-1 lg:rounded-full lg:border lg:border-white/[.1] lg:bg-white/[.03] lg:p-1",
        className,
      )}
    >
      {options.map((option, i) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, i)}
            className={cx(
              "inline-flex h-11 flex-none items-center gap-2 rounded-full px-4 text-[13.5px] font-medium transition-colors duration-150 lg:h-9",
              active ? "bg-ink font-semibold text-[#08090C]" : "border border-white/[.12] bg-white/[.03] text-body hover:text-ink lg:border-0 lg:bg-transparent",
            )}
          >
            {option.icon && <Icon name={option.icon} size={16} />}
            {option.label}
            {option.count !== undefined && <span className={cx("font-mono text-[11px]", active ? "opacity-60" : "text-mono")}>{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
