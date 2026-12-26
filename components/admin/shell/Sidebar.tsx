"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { cx } from "@/lib/admin/cx";
import { Icon } from "../icons";
import { activeNavItem, NAV } from "../nav";
import { usePendingReviews } from "../reviews/pending";
import { Button } from "../ui/Button";
import { StudioLogo } from "./Logo";
import { useLock } from "./use-lock";

type PrefetchOptions = Parameters<ReturnType<typeof useRouter>["prefetch"]>[1];

export function SidebarContent({ onNavigate, header }: { onNavigate?: () => void; header?: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const active = activeNavItem(pathname)?.href;
  const nav = useRef<HTMLElement>(null);
  const [indicator, setIndicator] = useState<{ top: number; height: number } | null>(null);
  const { lock, locking } = useLock();
  const [more, setMore] = useState(false);
  const router = useRouter();
  const waiting = usePendingReviews(pathname);
  // Fetches a screen's loading state once a link is aimed at, so a click shows it with no round
  // trip. "auto" matters: the default would fetch the data too and serve it for five minutes.
  const warm = (href: string) => router.prefetch(href, { kind: "auto" } as PrefetchOptions);

  // On a short screen the list scrolls; the faded edge says there is more below.
  const measure = () => {
    // Gone once the sidebar has unmounted, and a resize can still be reported after that.
    const list = nav.current;
    if (list) setMore(list.scrollHeight - list.clientHeight - list.scrollTop > 2);
  };
  // A layout effect, so the observer is disconnected in the same commit that removes the list.
  useLayoutEffect(() => {
    const list = nav.current;
    if (!list) return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const link = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    setIndicator(link ? { top: link.offsetTop, height: link.offsetHeight } : null);
    link?.scrollIntoView?.({ block: "nearest" });
  }, [active]);

  return (
    <div className="flex h-full flex-col px-[22px] pt-[22px] max-lg:pt-3.5">
      <div className="flex items-center justify-between px-3 pb-5 max-lg:pb-1.5">
        <StudioLogo />
        {header}
      </div>
      <nav
        ref={nav}
        aria-label="Studio"
        onScroll={measure}
        data-more={more || undefined}
        className={cx(
          "relative -mx-2.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto",
          more && "[mask-image:linear-gradient(to_bottom,#000_calc(100%-56px),transparent)]",
        )}
      >
        {indicator && (
          <span
            aria-hidden="true"
            style={{ transform: `translateY(${indicator.top}px)`, height: indicator.height }}
            className="pointer-events-none absolute inset-x-0 top-0 rounded-xl bg-gradient-to-r from-orange/[.22] via-orange/[.08] to-transparent transition-[transform,height] duration-300 ease-cine"
          >
            <span className="absolute bottom-[9px] left-0 top-[9px] w-[3px] rounded-full bg-orange shadow-[0_0_12px_#FF6A2C]" />
          </span>
        )}
        {NAV.map((group, i) => (
          <div key={group.label ?? i} className="flex flex-col gap-0.5">
            {group.label && (
              <span className="px-3 pb-1.5 pt-[18px] max-lg:pb-1 max-lg:pt-2.5 font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono">{group.label}</span>
            )}
            {group.items.map((item) => {
              const current = item.href === active;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  // Warmed on intent below rather than every link on every page load.
                  prefetch={false}
                  onPointerEnter={() => warm(item.href)}
                  onFocus={() => warm(item.href)}
                  onTouchStart={() => warm(item.href)}
                  onClick={onNavigate}
                  aria-current={current ? "page" : undefined}
                  className={cx(
                    "flex h-11 flex-none scroll-mb-14 items-center gap-3 rounded-xl px-3 text-[14.5px] transition-colors lg:h-10",
                    current ? "font-semibold text-ink hover:text-ink" : "text-body hover:bg-white/[.04] hover:text-ink",
                  )}
                >
                  <Icon name={item.icon} className={current ? "text-orange-light" : undefined} />
                  {item.label}
                  {item.href === "/admin/reviews" && waiting > 0 && (
                    <span className="ml-auto min-w-6 rounded-full bg-orange/[.18] px-2 py-0.5 text-center font-mono text-[11px] font-medium text-orange-light">
                      {waiting}
                      <span className="sr-only"> waiting for approval</span>
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="flex-none pb-[18px] pt-4 max-lg:pb-3 max-lg:pt-2">
        <div className="flex items-center justify-between gap-2.5 border-t border-white/[.07] pt-[18px] max-lg:pt-2.5">
          <a href="/" target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 text-[13.5px] text-body hover:text-ink">
            View site <Icon name="external" size={16} />
          </a>
          <Button variant="secondary" size="sm" icon="lock" loading={locking} onClick={lock}>
            Lock
          </Button>
        </div>
      </div>
    </div>
  );
}
