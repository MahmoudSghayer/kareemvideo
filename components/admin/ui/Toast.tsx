"use client";

// const toast = useToast();
// toast.success("Saved");  toast.error("Could not save", error.message);  toast.info("Copied");

import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { Icon } from "../icons";
import { BAR_MOVED } from "./bottom-bar";
import { Portal } from "./Portal";

type Kind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: Kind;
  title: string;
  body?: string;
}

export type ToastApi = Record<Kind, (title: string, body?: string) => void>;

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error("useToast needs <ToastProvider>");
  return toast;
}

const LIFETIME_MS: Record<Kind, number> = { success: 5000, info: 5000, error: 9000 };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);

  // When the messages no longer fit between the top of the screen and a bottom bar, the oldest goes.
  const stack = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const box = stack.current;
      const oldest = items[0];
      if (!box || items.length < 2 || !oldest) return;
      if (box.offsetHeight > window.innerHeight - parseFloat(getComputedStyle(box).bottom) - 12) dismiss(oldest.id);
    };
    fit();
    window.addEventListener(BAR_MOVED, fit);
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener(BAR_MOVED, fit);
      window.removeEventListener("resize", fit);
    };
  }, [items, dismiss]);

  const api = useMemo<ToastApi>(() => {
    const push = (kind: Kind) => (title: string, body?: string) => {
      const id = ++nextId.current;
      setItems((list) => [...list.slice(-3), { id, kind, title, body }]);
      setTimeout(() => dismiss(id), LIFETIME_MS[kind]);
    };
    return { success: push("success"), error: push("error"), info: push("info") };
  }, [dismiss]);

  const render = (kinds: Kind[]) =>
    items
      .filter((t) => kinds.includes(t.kind))
      .map((t) => (
        <div key={t.id} className="ka-panel pointer-events-auto flex animate-ka-rise items-start gap-3 !rounded-[18px] py-3.5 pl-4 pr-2">
          <span
            className={cx(
              "mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full",
              t.kind === "success" && "bg-success/15 text-success",
              t.kind === "error" && "bg-danger/15 text-danger",
              t.kind === "info" && "bg-teal/15 text-teal",
            )}
          >
            <Icon name={t.kind === "success" ? "check" : t.kind === "error" ? "alert" : "info"} size={14} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[14px] font-semibold text-ink">{t.title}</span>
            {t.body && <span className="break-words text-[13px] leading-snug text-muted">{t.body}</span>}
          </span>
          <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(t.id)} className="-mt-2 flex h-11 w-11 flex-none items-center justify-center rounded-full text-mono hover:text-ink">
            <Icon name="close" size={14} />
          </button>
        </div>
      ));

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Portal>
        <div ref={stack} className="pointer-events-none fixed inset-x-3 bottom-[calc(0.75rem+var(--ka-bar,0px))] z-[60] flex flex-col gap-2.5 sm:left-auto sm:right-5 sm:w-[380px]">
          {/* Separate regions so failures interrupt and the rest waits its turn. */}
          <div aria-live="polite" className="flex flex-col gap-2.5">
            {render(["success", "info"])}
          </div>
          <div aria-live="assertive" className="flex flex-col gap-2.5">
            {render(["error"])}
          </div>
        </div>
      </Portal>
    </ToastContext.Provider>
  );
}
