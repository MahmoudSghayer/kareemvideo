"use client";

// Page-level pieces seen on the content screens.
//
//   <BulkBar count={3} onClear={clear} actions={[{ label: "Publish", tone: "accent", onSelect }]} />
//   <SwatchPicker value={palette} onChange={setPalette} />
//   <Notice icon="images" title="1 cut has no preview image." action={<Button size="sm">Add it</Button>}>…</Notice>
//   <EditorLayout side={<><Panel>publish</Panel></>} footer={<DangerZone />} bar={<ActionBar />}>…panels…</EditorLayout>

import type { ReactNode } from "react";
import { PALETTE_KEYS, PALETTES, type PaletteKey } from "@/lib/content/palettes";
import { useBottomBar } from "./bottom-bar";
import { cx } from "@/lib/admin/cx";
import { Icon, type IconName } from "../icons";
import { StickySide } from "./StickySide";

export interface BulkAction {
  label: string;
  tone?: "default" | "accent" | "danger";
  disabled?: boolean;
  onSelect: () => void;
}

/** Floating selection bar; renders nothing when nothing is selected. */
export function BulkBar({ count, actions, onClear }: { count: number; actions: BulkAction[]; onClear: () => void }) {
  const bar = useBottomBar();
  if (count === 0) return null;
  return (
    <div ref={bar} className="pointer-events-none sticky bottom-4 z-30 flex justify-center">
      <div
        role="toolbar"
        aria-label="Actions for the selection"
        className="ka-panel pointer-events-auto flex max-w-full animate-ka-rise items-center gap-1 overflow-x-auto !rounded-full py-1.5 pl-5 pr-1.5"
      >
        <span className="mr-2 flex-none border-r border-white/10 pr-4 text-[14px] font-semibold text-ink" aria-live="polite">
          <span className="text-orange-light">{count}</span> selected
        </span>
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            disabled={action.disabled}
            onClick={action.onSelect}
            className={cx(
              "h-11 flex-none rounded-full px-3.5 text-[14px] font-medium transition-colors hover:bg-white/[.07] disabled:opacity-40",
              action.tone === "accent" ? "text-teal" : action.tone === "danger" ? "text-danger" : "text-ink",
            )}
          >
            {action.label}
          </button>
        ))}
        <button type="button" onClick={onClear} aria-label="Clear selection" className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-white/[.07] text-ink hover:bg-white/15">
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}

export function SwatchPicker({ value, onChange, label = "Card palette" }: { value: PaletteKey; onChange: (value: PaletteKey) => void; label?: string }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
      <legend className="float-left flex w-full justify-between p-0 text-[13px] text-muted">
        <span>{label}</span>
        <span aria-hidden="true" className="font-mono text-[11px] uppercase tracking-[.2em] text-orange-light">
          {PALETTES[value].label}
        </span>
      </legend>
      <div className="grid grid-cols-4 gap-3">
        {PALETTE_KEYS.map((key) => (
          <label key={key} className="relative flex h-11 items-center justify-center">
            <input type="radio" name="palette" value={key} checked={value === key} onChange={() => onChange(key)} className="peer absolute inset-0 cursor-pointer appearance-none rounded-full" />
            <span
              aria-hidden="true"
              style={{ background: `${PALETTES[key].grade},${PALETTES[key].bg}` }}
              className="pointer-events-none flex h-11 w-11 items-center justify-center rounded-full border border-white/10 text-ink peer-checked:border-2 peer-checked:border-orange-light peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-orange-light"
            >
              {value === key && <Icon name="check" size={16} />}
            </span>
            <span className="sr-only">{PALETTES[key].label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Notice({
  icon = "info",
  tone = "orange",
  title,
  children,
  action,
}: {
  icon?: IconName;
  tone?: "orange" | "amber" | "teal";
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      className={cx(
        "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[26px] bg-gradient-to-r px-5 py-3.5 text-[14px]",
        tone === "orange" && "from-orange/[.16] via-orange/[.05] to-teal/[.07]",
        tone === "amber" && "from-[#FFC15C]/[.16] via-[#FFC15C]/[.07] to-white/[.02]",
        tone === "teal" && "from-teal/[.14] via-teal/[.05] to-white/[.02]",
      )}
    >
      <Icon name={icon} className={tone === "teal" ? "text-teal" : tone === "amber" ? "text-[#FFC15C]" : "text-orange-light"} />
      <div className="min-w-[200px] flex-1 leading-relaxed text-body">
        {title && <strong className="font-semibold text-ink">{title} </strong>}
        {children}
      </div>
      {action}
    </div>
  );
}

/** Main column plus a side column that stays in view; stacks on narrow screens. */
export function EditorLayout({ children, side, footer, bar }: { children: ReactNode; side: ReactNode; footer?: ReactNode; bar?: ReactNode }) {
  return (
    // The padding keeps the fixed bar off the last field and the delete button.
    <div className={cx("flex flex-col gap-6", Boolean(bar) && "max-xl:pb-16")}>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
        <StickySide>{side}</StickySide>
      </div>
      {footer && <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[.07] pt-6 text-[13.5px] text-muted">{footer}</div>}
      {bar}
    </div>
  );
}
