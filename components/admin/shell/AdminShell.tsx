"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { SITE_URL } from "@/lib/site";
import { cx } from "@/lib/admin/cx";
import { Icon } from "../icons";
import { activeNavItem } from "../nav";
import { Dot } from "../ui/Badge";
import { Drawer } from "../ui/Dialog";
import { IconButton } from "../ui/IconButton";
import { BreadcrumbContext } from "./Breadcrumb";
import { ReloadOnRestore } from "./ReloadOnRestore";
import { SidebarContent } from "./Sidebar";

const HOST = new URL(SITE_URL).host;

function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const [leaf, setLeaf] = useState<string | null>(null);
  const online = useOnline();
  const section = activeNavItem(pathname);
  const close = useCallback(() => setOpen(false), []);

  useEffect(close, [pathname, close]);
  // The drawer has no business staying open once the sidebar is visible.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const onChange = () => wide.matches && close();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [close]);

  const crumbs = ["Studio", section?.label ?? "Not found", ...(leaf ? [leaf] : [])];

  return (
    <BreadcrumbContext.Provider value={setLeaf}>
      <ReloadOnRestore />
      <a href="#studio-content" className="sr-only z-50 rounded-full bg-ink px-4 py-2 text-[#08090C] focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <div className="flex items-start">
        <aside className="ka-panel sticky top-4 m-4 hidden h-[calc(100dvh-32px)] w-[248px] flex-none overflow-y-auto !rounded-[26px] lg:block">
          <SidebarContent />
        </aside>
        <main id="studio-content" className="min-w-0 flex-1 px-4 pb-16 pt-4 lg:px-10 lg:pt-7">
          <div className="relative mx-auto flex max-w-[1120px] flex-col gap-7">
            <header className="flex min-h-11 items-center justify-between gap-3">
              <IconButton icon="menu" variant="solid" label="Open menu" onClick={() => setOpen(true)} aria-haspopup="dialog" className="relative z-10 lg:!hidden" />
              <nav aria-label="Breadcrumb" className="hidden min-w-0 font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono lg:block">
                <ol className="m-0 flex list-none gap-2 p-0">
                  {crumbs.map((crumb, i) => (
                    <li key={i} className={cx("truncate", i === crumbs.length - 1 && "text-ink")} aria-current={i === crumbs.length - 1 ? "page" : undefined}>
                      {i > 0 && <span aria-hidden="true" className="mr-2 text-mono">/</span>}
                      {crumb}
                    </li>
                  ))}
                </ol>
              </nav>
              <div className="hidden items-center gap-3 lg:flex">
                <a href="/" target="_blank" rel="noopener noreferrer" className="flex h-9 items-center gap-2.5 rounded-full border border-white/10 bg-white/[.03] px-4 font-mono text-[11px] font-medium uppercase tracking-[.2em] text-body hover:border-white/25 hover:text-ink">
                  <Dot glow className={online ? "text-success" : "text-[#FFC15C]"} />
                  {online ? "Live" : "Offline"} · {HOST}
                </a>
                <Link href="/admin/security" prefetch={false} aria-label="Account and security" className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-orange to-teal font-archivo text-[12px] font-bold text-[#08090C] hover:text-[#08090C]">
                  KA
                </Link>
              </div>
              {!online && <Icon name="alert" className="text-[#FFC15C] lg:hidden" aria-label="Offline" />}
            </header>
            {children}
          </div>
        </main>
      </div>
      <Drawer open={open} onClose={close} side="left" label="Studio menu">
        <SidebarContent onNavigate={close} header={<IconButton icon="close" label="Close menu" onClick={close} />} />
      </Drawer>
    </BreadcrumbContext.Provider>
  );
}
