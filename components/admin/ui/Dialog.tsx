"use client";

// <Dialog open={open} onClose={() => setOpen(false)} title="New category"
//   footer={<Button onClick={save}>Create</Button>}>…</Dialog>
// <Drawer open={open} onClose={close} side="right" label="Details">…</Drawer>

import { useId, useRef, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { IconButton } from "./IconButton";
import { Portal } from "./Portal";
import { useModal } from "./use-modal";

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  role = "dialog",
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  role?: "dialog" | "alertdialog";
  /** False when there is nothing behind to go back to yet: no close button. */
  dismissible?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useModal(ref, open, onClose);
  if (!open) return null;
  return (
    <Portal>
      <div className={cx("fixed inset-0 flex items-end justify-center p-3 sm:items-center sm:p-6", dismissible ? "z-50" : "z-[60]")}>
        <div aria-hidden="true" onClick={onClose} className="absolute inset-0 animate-ka-fade bg-[#050608]/75 backdrop-blur-sm" />
        <div
          ref={ref}
          role={role}
          aria-modal="true"
          aria-labelledby={`${id}-title`}
          aria-describedby={description ? `${id}-desc` : undefined}
          tabIndex={-1}
          className={cx(
            "ka-panel relative flex max-h-full w-full animate-ka-rise flex-col gap-4 overflow-y-auto p-6 sm:p-8",
            size === "sm" && "max-w-[440px]",
            size === "md" && "max-w-[560px]",
            size === "lg" && "max-w-[860px]",
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <h2 id={`${id}-title`} className="m-0 font-anton text-[28px] font-normal uppercase leading-none text-ink">
              {title}
            </h2>
            {dismissible && <IconButton icon="close" label="Close" onClick={onClose} className="-mr-2 -mt-2" />}
          </div>
          {description && (
            <div id={`${id}-desc`} className="text-[14.5px] leading-relaxed text-body">
              {description}
            </div>
          )}
          {children}
          {footer && <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">{footer}</div>}
        </div>
      </div>
    </Portal>
  );
}

export function Drawer({
  open,
  onClose,
  label,
  side = "right",
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  side?: "left" | "right";
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref, open, onClose);
  if (!open) return null;
  return (
    <Portal>
      <div className="fixed inset-0 z-40">
        <div aria-hidden="true" onClick={onClose} className="absolute inset-0 animate-ka-fade bg-[#050608]/75 backdrop-blur-sm" />
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          tabIndex={-1}
          className={cx(
            "ka-panel absolute bottom-3 top-3 flex w-[min(320px,calc(100%-24px))] flex-col overflow-y-auto",
            side === "left" ? "left-3 animate-ka-slide-left" : "right-3 animate-ka-slide-right",
            className,
          )}
        >
          {children}
        </div>
      </div>
    </Portal>
  );
}
