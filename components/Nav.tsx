"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useLang } from "@/providers/LangProvider";
import { TransitionLink } from "@/components/transition/TransitionLink";
import { onScrollFrame } from "@/lib/motion/scroll";
import type { I18nKey } from "@/lib/i18n";

const LINKS: { id: string; href: string; key: I18nKey }[] = [
  { id: "about", href: "/#about", key: "nav_about" },
  { id: "work", href: "/#work", key: "nav_work" },
  { id: "skills", href: "/#skills", key: "nav_skills" },
  { id: "experience", href: "/#experience", key: "nav_exp" },
  { id: "services", href: "/#services", key: "nav_services" },
  { id: "downloads", href: "/downloads", key: "nav_downloads" },
];

const mono = { fontFamily: "var(--font-mono), monospace" } as const;
const INDICATOR_BASE = 100;

export function Nav({ hasDownloads }: { hasDownloads: boolean }) {
  const links = hasDownloads ? LINKS : LINKS.filter((l) => l.id !== "downloads");
  const { t, lang, toggle } = useLang();
  const pathname = usePathname() ?? "";
  const navRef = useRef<HTMLElement | null>(null);
  const scrubRef = useRef<HTMLDivElement | null>(null);
  const linksRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const burgerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const linkChosen = useRef(false);
  const [section, setSection] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const active = pathname.startsWith("/downloads")
    ? "downloads"
    : pathname === "/"
      ? section
      : "";

  useEffect(() => {
    let scrolled: boolean | null = null;
    return onScrollFrame(({ y, max }) => {
      if (scrubRef.current) scrubRef.current.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
      const next = y > 40;
      if (next !== scrolled) {
        scrolled = next;
        navRef.current?.toggleAttribute("data-scrolled", next);
      }
    });
  }, []);

  // Scroll-spy (home only). The hero is observed too so the highlight clears there.
  useEffect(() => {
    setSection("");
    if (pathname !== "/") return;
    const sections = ["home", ...LINKS.map((l) => l.id)]
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setSection(e.target.id === "home" ? "" : e.target.id);
        });
      },
      { rootMargin: "-45% 0px -50% 0px" }
    );
    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [pathname]);

  // Sliding indicator under the active link.
  useEffect(() => {
    const wrap = linksRef.current;
    const bar = indicatorRef.current;
    if (!wrap || !bar) return;
    const place = () => {
      const link = active ? wrap.querySelector<HTMLElement>(`[data-nav-id="${active}"]`) : null;
      if (!link || !link.offsetWidth) {
        bar.style.opacity = "0";
        return;
      }
      bar.style.opacity = "1";
      bar.style.transform = `translateX(${link.offsetLeft}px) scaleX(${link.offsetWidth / INDICATOR_BASE})`;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(wrap);
    wrap.querySelectorAll("a").forEach((a) => ro.observe(a));
    return () => ro.disconnect();
  }, [active, lang, hasDownloads]);

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    const nav = navRef.current;
    const menu = menuRef.current;
    const burger = burgerRef.current;
    if (!menuOpen || !nav || !menu || !burger) return;
    linkChosen.current = false;
    const links = Array.from(menu.querySelectorAll<HTMLElement>("a"));
    // The nav strip stays on screen above the menu, so only the page behind is inert.
    const behind = document.querySelectorAll<HTMLElement>("#site > main, #site > footer");
    behind.forEach((el) => el.setAttribute("inert", ""));
    document.body.style.overflow = "hidden";
    // Lenis scrolls programmatically, so overflow alone does not stop the wheel. Set on
    // body, not the menu, because the nav strip sits above the menu.
    document.body.setAttribute("data-lenis-prevent", "");
    links[0]?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
      if (e.key !== "Tab" || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      // Read at key time: which nav controls are displayed depends on the width.
      const items = [...Array.from(nav.querySelectorAll<HTMLElement>("a[href], button")), ...links].filter(
        (el) => el.getClientRects().length > 0
      );
      const at = items.indexOf(document.activeElement as HTMLElement);
      const step = e.shiftKey ? -1 : 1;
      (at < 0 ? links[0] : items[(at + step + items.length) % items.length]).focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      behind.forEach((el) => el.removeAttribute("inert"));
      document.body.style.overflow = "";
      document.body.removeAttribute("data-lenis-prevent");
      window.removeEventListener("keydown", onKey);
      if (!linkChosen.current) burger.focus({ preventScroll: true });
    };
  }, [menuOpen]);

  // auto-close the mobile menu when crossing to the wide layout
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 900) setMenuOpen(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <>
      {/* scroll scrubber */}
      <div aria-hidden="true" data-scrub>
        <div ref={scrubRef} data-scrub-fill />
      </div>

      <nav ref={navRef} data-nav>
        <TransitionLink
          href="/"
          data-magnetic
          aria-label={t("nav_logo")}
          // On the home page the path does not change, so nothing else would close the menu.
          onClick={() => {
            linkChosen.current = true;
            setMenuOpen(false);
          }}
          style={{ display: "flex", alignItems: "center", gap: 10 }}
        >
          <span
            data-logotype
            style={{
              fontFamily: "var(--font-anton), sans-serif",
              fontSize: 22,
              letterSpacing: ".02em",
              color: "#F2EFE8",
              textTransform: "uppercase",
            }}
          >
            KA
          </span>
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: 100,
              background: "#FF6A2C",
              boxShadow: "0 0 10px #FF6A2C",
            }}
          />
        </TransitionLink>

        <div data-navlinks ref={linksRef}>
          {links.map((l) => (
            <TransitionLink
              key={l.id}
              href={l.href}
              data-navlink
              data-nav-id={l.id}
              data-active={active === l.id || undefined}
              aria-current={active === l.id ? "true" : undefined}
            >
              {t(l.key)}
            </TransitionLink>
          ))}
          <span ref={indicatorRef} data-nav-indicator aria-hidden="true" />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button
            data-lang-toggle
            onClick={toggle}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              background: "none",
              border: "1px solid rgba(255,255,255,.16)",
              borderRadius: 100,
              padding: "7px 12px",
              color: "#F2EFE8",
              ...mono,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: ".08em",
              transition: "border-color .3s,color .3s",
            }}
          >
            <span lang="en" style={{ color: lang === "ar" ? "#7A7F89" : "#F2EFE8" }}>EN</span>
            <span style={{ color: "#3a3d44" }}>/</span>
            <span lang="ar" style={{ color: lang === "ar" ? "#F2EFE8" : "#7A7F89" }}>ع</span>
            {/* after what is on the button, so that its name starts the way it looks */}
            <span data-sr>{t("lang_switch")}</span>
          </button>

          <TransitionLink
            href="/#contact"
            data-magnetic
            data-cursor="say hi"
            data-navcta
            data-btn
            style={{
              padding: "10px 20px",
              background: "#F2EFE8",
              color: "#08090C",
              borderRadius: 100,
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: ".02em",
            }}
          >
            {t("cta_talk")}
          </TransitionLink>

          <button
            ref={burgerRef}
            data-burger
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Menu"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
          >
            <span />
            <span />
          </button>
        </div>
      </nav>

      <div ref={menuRef} id="mobile-menu" data-mobilemenu data-open={menuOpen || undefined}>
        {[...links, { id: "contact", href: "/#contact", key: "nav_contact" as const }].map((l, i) => (
          <TransitionLink
            key={l.id}
            href={l.href}
            onClick={() => {
              linkChosen.current = true;
              setMenuOpen(false);
            }}
            data-active={active === l.id || undefined}
            style={{
              transitionDelay: menuOpen ? `${60 + i * 45}ms` : "0ms",
              color: l.id === "contact" ? "#FF6A2C" : "#F2EFE8",
            }}
          >
            {t(l.key)}
          </TransitionLink>
        ))}
      </div>
    </>
  );
}
