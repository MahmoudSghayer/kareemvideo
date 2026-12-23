"use client";

// <Switch checked={featured} onChange={setFeatured} label="Featured" description="Show first" />
// <Checkbox checked={selected} onChange={toggle} label="Select BMW M4" hideLabel />

import { forwardRef, useId, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { Icon } from "../icons";

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  className?: string;
}

export const Switch = forwardRef<HTMLButtonElement, ToggleProps>(function Switch(
  { checked, onChange, label, description, disabled, className },
  ref,
) {
  const id = useId();
  return (
    <div className={cx("flex items-center justify-between gap-4", className)}>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span id={`${id}-label`} className="text-[14.5px] font-semibold text-ink">
          {label}
        </span>
        {description && (
          <span id={`${id}-desc`} className="text-[12.5px] text-muted">
            {description}
          </span>
        )}
      </span>
      <button
        ref={ref}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="flex h-11 flex-none items-center disabled:opacity-45"
      >
        <span
          className={cx(
            "relative block h-7 w-[50px] rounded-full border transition-colors duration-200",
            checked ? "border-transparent bg-cta shadow-[0_0_18px_-4px_rgba(255,106,44,.8)]" : "border-white/[.14] bg-white/[.06]",
          )}
        >
          <span
            className={cx(
              "absolute left-[3px] top-[3px] h-5 w-5 rounded-full transition-transform duration-200 ease-cine",
              checked ? "translate-x-[22px] bg-ink" : "bg-body",
            )}
          />
        </span>
      </button>
    </div>
  );
});

export const Checkbox = forwardRef<HTMLInputElement, ToggleProps & { hideLabel?: boolean }>(function Checkbox(
  { checked, onChange, label, description, disabled, hideLabel, className },
  ref,
) {
  return (
    <label className={cx("inline-flex min-h-11 cursor-pointer items-center gap-3 lg:min-h-9", hideLabel && "min-w-11 justify-center lg:min-w-9", className)}>
      <span className="relative flex h-5 w-5 flex-none">
        <input
          ref={ref}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer h-5 w-5 cursor-pointer appearance-none rounded-full border border-white/30 transition-colors checked:border-transparent checked:bg-orange checked:shadow-[0_0_14px_-2px_rgba(255,106,44,.8)]"
        />
        <Icon name="check" size={14} strokeWidth={2.6} className="pointer-events-none absolute left-[3px] top-[3px] text-[#160B05] opacity-0 peer-checked:opacity-100" />
      </span>
      <span className={hideLabel ? "sr-only" : "text-[14px] text-ink"}>
        {label}
        {description && <span className="block text-[12.5px] text-muted">{description}</span>}
      </span>
    </label>
  );
});
