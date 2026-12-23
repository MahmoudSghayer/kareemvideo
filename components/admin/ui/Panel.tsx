// The soft card with the gradient hairline, and the mono-eyebrow + Anton header inside it.
//
//   <Panel eyebrow="Health" title="System status" actions={<Button size="sm">Run again</Button>}>…</Panel>
import { forwardRef, useId, type HTMLAttributes, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  eyebrow?: ReactNode;
  title?: ReactNode;
  actions?: ReactNode;
  /** Orange hairline and glow, for the step that needs attention. */
  accent?: boolean;
  lift?: boolean;
  padded?: boolean;
}

export const Panel = forwardRef<HTMLElement, PanelProps>(function Panel(
  { eyebrow, title, actions, accent, lift, padded = true, className, children, ...rest },
  ref,
) {
  const id = useId();
  return (
    <section
      ref={ref}
      aria-labelledby={title ? id : undefined}
      className={cx("ka-panel flex min-w-0 flex-col gap-5", accent && "ka-panel-accent", lift && "ka-panel-lift", padded && "p-5 sm:p-8", className)}
      {...rest}
    >
      {(title || eyebrow || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            {eyebrow && <span className="font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono">{eyebrow}</span>}
            {title && (
              <h2 id={id} className="m-0 break-words font-anton text-[26px] font-normal uppercase leading-none tracking-[.01em] text-ink sm:text-[28px]">
                {title}
              </h2>
            )}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
});

/** The mono caption with a fading gradient rule, used between blocks of a page. */
export function SectionLabel({ children, aside, className }: { children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex items-center gap-4 font-mono text-[11px] font-medium uppercase tracking-[.2em] text-body", className)}>
      <span>{children}</span>
      <span aria-hidden="true" className="h-px min-w-6 flex-1 bg-gradient-to-r from-orange/40 via-teal/20 to-transparent" />
      {aside && <span className="text-mono">{aside}</span>}
    </div>
  );
}
