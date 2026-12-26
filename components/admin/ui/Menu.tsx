"use client";

// <DropdownMenu label="Actions for BMW M4" items={[{ label: "Edit", icon: "edit", onSelect },
//   { label: "Delete", icon: "trash", tone: "danger", onSelect }]} />
// <Tooltip content="Exact time"><button>…</button></Tooltip>

import { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { Icon, type IconName } from "../icons";
import { IconButton } from "./IconButton";
import { Portal } from "./Portal";
import { useEscapeLayer } from "./use-modal";

export interface MenuItem {
  label: string;
  icon?: IconName;
  tone?: "default" | "danger";
  disabled?: boolean;
  onSelect: () => void;
}

export function DropdownMenu({ label, items, trigger }: { label: string; items: MenuItem[]; trigger?: ReactElement }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const id = useId();
  useEscapeLayer(open);

  const close = (refocus: boolean) => {
    setOpen(false);
    setPosition(null);
    if (refocus) anchor.current?.querySelector<HTMLElement>("button")?.focus();
  };

  useLayoutEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const a = anchor.current?.getBoundingClientRect();
      const m = menu.current;
      if (!a || !m) return;
      const below = a.bottom + 6 + m.offsetHeight <= window.innerHeight;
      setPosition({
        top: below ? a.bottom + 6 : Math.max(8, a.top - 6 - m.offsetHeight),
        left: Math.max(8, Math.min(a.right - m.offsetWidth, window.innerWidth - m.offsetWidth - 8)),
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (position) menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [position]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) close(false);
    };
    const dismiss = () => close(false);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" || event.key === "Tab") {
      // Back to the trigger: the menu sits at the end of the page, so Tab from here would jump.
      event.preventDefault();
      return close(true);
    }
    const entries = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
    const at = entries.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? at + 1 : event.key === "ArrowUp" ? at - 1 : null;
    if (next === null) return;
    event.preventDefault();
    entries[(next + entries.length) % entries.length]?.focus();
  };

  const toggle = () => (open ? close(false) : setOpen(true));
  const props = { "aria-haspopup": "menu" as const, "aria-expanded": open, "aria-controls": open ? id : undefined, onClick: toggle };

  return (
    <>
      <span ref={anchor} className="inline-flex">
        {trigger ? cloneElement(trigger, props) : <IconButton icon="more" label={label} {...props} />}
      </span>
      {open && (
        <Portal>
          <div
            ref={menu}
            id={id}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            style={position ?? { top: 0, left: 0, visibility: "hidden" }}
            className="ka-panel fixed z-50 flex min-w-[200px] animate-ka-fade flex-col !rounded-[18px] p-1.5"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  close(true);
                  item.onSelect();
                }}
                className={cx(
                  "flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-[14px] transition-colors disabled:opacity-40 lg:min-h-9",
                  item.tone === "danger" ? "text-danger hover:bg-danger/15 focus:bg-danger/15" : "text-ink hover:bg-white/[.07] focus:bg-white/[.07]",
                )}
              >
                {item.icon && <Icon name={item.icon} size={16} />}
                {item.label}
              </button>
            ))}
          </div>
        </Portal>
      )}
    </>
  );
}

export function Tooltip({ content, children, className }: { content: ReactNode; children: ReactElement<{ "aria-describedby"?: string }>; className?: string }) {
  const id = useId();
  const [dismissed, setDismissed] = useState(false);
  const [focused, setFocused] = useState(false);
  useEscapeLayer(focused && !dismissed);
  return (
    <span
      className={cx("group/tip relative inline-flex", className)}
      onKeyDown={(e) => e.key === "Escape" && setDismissed(true)}
      onMouseLeave={() => setDismissed(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setDismissed(false);
      }}
    >
      {cloneElement(children, { "aria-describedby": id })}
      <span
        id={id}
        role="tooltip"
        className={cx(
          "pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 w-max max-w-[260px] -translate-x-1/2 rounded-lg border border-white/[.12] bg-[#15171d] px-2.5 py-1.5 text-center text-[12px] normal-case tracking-normal text-ink shadow-panel",
          // Not merely invisible: a hidden tip at the edge of a phone would still widen the page.
          "hidden",
          !dismissed && "group-focus-within/tip:block group-hover/tip:block",
        )}
      >
        {content}
      </span>
    </span>
  );
}
