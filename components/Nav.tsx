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

// Remove once /downloads exists: prefetching a missing route logs a 404.
const prefetchFor = (id: string) => (id === "downloads" ? false : undefined);

const mono = { fontFamily: "var(--font-mono), monospace" } as const;
const INDICATOR_BASE = 100;

export function Nav() {
  const { t, lang, toggle } = useLang();
  const pathname = usePathname();
  const navRef = useRef<HTMLElement | null>(null);
  const scrubRef = useRef<HTMLDivElement | null>(null);
  const linksRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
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
  }, [active, lang]);

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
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
          aria-label="Kareem Anis — home"
          style={{ display: "flex", alignItems: "center", gap: 10 }}
        >
          <span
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
          {LINKS.map((l) => (
            <TransitionLink
              key={l.id}
              href={l.href}
              prefetch={prefetchFor(l.id)}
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
            aria-label="Toggle language"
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
            <span style={{ color: lang === "ar" ? "#6B7079" : "#F2EFE8" }}>EN</span>
            <span style={{ color: "#3a3d44" }}>/</span>
            <span style={{ color: lang === "ar" ? "#F2EFE8" : "#6B7079" }}>ع</span>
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

      <div id="mobile-menu" data-mobilemenu data-open={menuOpen || undefined}>
        {[...LINKS, { id: "contact", href: "/#contact", key: "nav_contact" as const }].map((l, i) => (
          <TransitionLink
            key={l.id}
            href={l.href}
            prefetch={prefetchFor(l.id)}
            onClick={() => setMenuOpen(false)}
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
