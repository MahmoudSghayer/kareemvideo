"use client";

import { useEffect, useRef } from "react";
import { useLang } from "@/providers/LangProvider";
import { loaderSignal } from "@/lib/loaderSignal";
import { prefersReducedMotion } from "@/lib/motion/env";
import { usePrefersReducedMotion } from "@/lib/motion/useReducedMotion";
import { Hero3D } from "@/components/hero3d/Hero3D";
import { HeroPortrait } from "@/components/hero/HeroPortrait";
import type { PublicHero } from "@/lib/content/types";

export function Hero({ available, hero }: { available: boolean; hero: PublicHero }) {
  const { t } = useLang();
  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = usePrefersReducedMotion();

  // Masked headline + hero chrome reveal (ported from revealHero()), gated on loader.
  useEffect(() => {
    const root = sectionRef.current;
    if (!root) return;
    let settle = 0;
    const reveal = () => {
      // Once settled, drop the line clips so Arabic diacritics are not cut off.
      settle = window.setTimeout(() => {
        root.querySelectorAll<HTMLElement>("[data-hero-clip]").forEach((c) => {
          c.style.overflow = "visible";
        });
      }, 1600);
      const lines = Array.from(root.querySelectorAll<HTMLElement>("[data-hero-line]"));
      lines.forEach((l, i) => {
        l.style.transitionDelay = i * 0.11 + "s";
        requestAnimationFrame(() => {
          l.style.transform = "translateY(0)";
        });
      });
      const fx = Array.from(root.querySelectorAll<HTMLElement>("[data-hero-fx]"));
      fx.forEach((el, i) => {
        el.style.transition =
          "opacity 1s ease " +
          (0.35 + i * 0.09) +
          "s, transform 1s cubic-bezier(.16,1,.3,1) " +
          (0.35 + i * 0.09) +
          "s";
        el.style.transform = "translateY(14px)";
        requestAnimationFrame(() => {
          el.style.opacity = "1";
          el.style.transform = "translateY(0)";
        });
      });
    };
    if (loaderSignal.get()) reveal();
    const unsub = loaderSignal.subscribe(reveal);
    return () => {
      unsub();
      window.clearTimeout(settle);
    };
  }, []);

  // Particle field. Stops while off-screen or in a background tab.
  useEffect(() => {
    const cv = canvasRef.current;
    const root = sectionRef.current;
    if (!cv || !root || prefersReducedMotion()) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    // One pre-rendered glow per colour; drawing it is far cheaper than a gradient per particle.
    const sprite = (rgb: string) => {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const g2 = c.getContext("2d")!;
      const g = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, `rgba(${rgb},1)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      g2.fillStyle = g;
      g2.fillRect(0, 0, 64, 64);
      return c;
    };
    const sprites = [sprite("255,106,44"), sprite("51,207,214")];

    let w = 0,
      h = 0,
      raf = 0,
      onScreen = true;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = cv.offsetWidth;
      h = cv.offsetHeight;
      cv.width = w * dpr;
      cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const parts = Array.from({ length: Math.min(46, Math.floor(w / 26)) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 2.4 + 0.6,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -(Math.random() * 0.35 + 0.08),
      a: Math.random() * 0.5 + 0.15,
      s: Math.random() > 0.5 ? 0 : 1,
    }));

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) {
          p.y = h + 10;
          p.x = Math.random() * w;
        }
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;
        const d = p.r * 8;
        ctx.globalAlpha = p.a;
        ctx.drawImage(sprites[p.s], p.x - d / 2, p.y - d / 2, d, d);
      }
      raf = requestAnimationFrame(draw);
    };
    const sync = () => {
      const run = onScreen && !document.hidden;
      if (run && !raf) raf = requestAnimationFrame(draw);
      if (!run && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    sync();

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", sync);
    const io = new IntersectionObserver(([ent]) => {
      onScreen = ent.isIntersecting;
      sync();
    });
    io.observe(root);

    let onPointer: ((e: MouseEvent) => void) | null = null;
    if (window.matchMedia("(pointer: fine)").matches) {
      onPointer = (e: MouseEvent) => {
        const cx = e.clientX / innerWidth - 0.5;
        const cy = e.clientY / innerHeight - 0.5;
        cv.style.transform = `translate(${cx * 18}px,${cy * 18}px)`;
      };
      root.addEventListener("mousemove", onPointer);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", sync);
      io.disconnect();
      if (onPointer) root.removeEventListener("mousemove", onPointer);
      cv.style.transform = "";
      ctx.clearRect(0, 0, w, h);
    };
  }, [reduced]);

  const mono = { fontFamily: "var(--font-mono), monospace" } as const;
  const picture = hero.visual === "picture";
  const lineBase: React.CSSProperties = {
    display: "block",
    transform: "translateY(110%)",
    transition: "transform 1.05s cubic-bezier(.16,1,.3,1)",
  };

  return (
    <section
      id="home"
      data-picture={picture ? "" : undefined}
      ref={sectionRef}
      style={{
        position: "relative",
        minHeight: "100svh",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "120px clamp(18px,5vw,64px) 90px",
        overflow: "hidden",
      }}
    >
      <canvas
        ref={canvasRef}
        data-particles
        data-parallax="0.22"
        data-parallax-from="top"
        style={{ position: "absolute", inset: 0, zIndex: 0, width: "100%", height: "100%" }}
      />
      {/* radial glows */}
      <div
        aria-hidden="true"
        data-parallax="0.34"
        data-parallax-from="top"
        style={{
          position: "absolute",
          bottom: "-10%",
          left: "-5%",
          width: "60vw",
          height: "60vw",
          maxWidth: 820,
          maxHeight: 820,
          zIndex: 0,
          background: "radial-gradient(circle,rgba(255,106,44,.16),transparent 62%)",
          filter: "blur(20px)",
          animation: "glowPulse 7s ease-in-out infinite",
        }}
      />
      <div
        aria-hidden="true"
        data-parallax="0.16"
        data-parallax-from="top"
        style={{
          position: "absolute",
          top: "-15%",
          right: "-8%",
          width: "52vw",
          height: "52vw",
          maxWidth: 720,
          maxHeight: 720,
          zIndex: 0,
          background: "radial-gradient(circle,rgba(51,207,214,.14),transparent 62%)",
          filter: "blur(20px)",
          animation: "glowPulse 9s ease-in-out infinite",
        }}
      />
      {/* grid */}
      <div
        aria-hidden="true"
        data-parallax="0.1"
        data-parallax-from="top"
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 0,
          backgroundImage:
            "linear-gradient(rgba(255,255,255,.028) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.028) 1px,transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage: "radial-gradient(circle at 50% 45%,#000,transparent 78%)",
          WebkitMaskImage: "radial-gradient(circle at 50% 45%,#000,transparent 78%)",
        }}
      />

      {picture ? null : <Hero3D />}

      {/* letterbox bars */}
      <div
        data-hero-fx
        aria-hidden="true"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "clamp(28px,6vh,64px)",
          zIndex: 1,
          background: "linear-gradient(#000,transparent)",
          opacity: 0,
        }}
      />
      <div
        data-hero-fx
        aria-hidden="true"
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: "clamp(28px,6vh,64px)",
          zIndex: 1,
          background: "linear-gradient(transparent,#000)",
          opacity: 0,
        }}
      />

      {/* chrome corners */}
      <div
        data-hero-fx
        data-hero-rec
        dir="ltr"
        style={{
          position: "absolute",
          top: 96,
          left: "clamp(18px,5vw,64px)",
          zIndex: 2,
          ...mono,
          fontSize: 11,
          letterSpacing: ".16em",
          color: "#7A7F89",
          opacity: 0,
        }}
      >
        <span style={{ color: "#FF6A2C", animation: "blink 1.4s step-end infinite" }}>●</span> REC
        &nbsp; <span>00:00:14:22</span>
      </div>
      <div
        data-hero-fx
        data-hero-meta
        dir="ltr"
        style={{
          position: "absolute",
          top: 96,
          right: "clamp(18px,5vw,64px)",
          zIndex: 2,
          ...mono,
          fontSize: 11,
          letterSpacing: ".16em",
          color: "#7A7F89",
          textAlign: "right",
          opacity: 0,
        }}
      >
        SHOWREEL / 2025 &nbsp;·&nbsp; ISO 800 &nbsp;·&nbsp; 24FPS
      </div>

      {picture ? (
        <div data-hero-visual>
          <HeroPortrait picture={hero.picture} alt={t("hero_alt")} variant="hero" />
        </div>
      ) : null}

      {/* content */}
      <div style={{ position: "relative", zIndex: 3, maxWidth: 1320, width: "100%", margin: "0 auto" }}>
        <div
          data-hero-fx
          data-hero-intro
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            marginBottom: 26,
            opacity: 0,
            flexWrap: "wrap",
          }}
        >
          {available ? (
            <span
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "7px 14px",
                border: "1px solid rgba(74,222,128,.3)",
                borderRadius: 100,
                background: "rgba(74,222,128,.06)",
                ...mono,
                fontSize: 11,
                letterSpacing: ".1em",
                color: "#9be8b4",
              }}
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 100,
                  background: "#4ade80",
                  animation: "pulseDot 2.4s infinite",
                }}
              />
              <span>{t("hero_avail")}</span>
            </span>
          ) : null}
          <span
            style={{
              ...mono,
              fontSize: 12,
              letterSpacing: ".14em",
              color: "#8A8F98",
              textTransform: "uppercase",
            }}
          >
            {t("hero_role")}
          </span>
        </div>

        <h1
          style={{
            margin: 0,
            fontFamily: "var(--font-anton), sans-serif",
            fontWeight: 400,
            lineHeight: 0.88,
            letterSpacing: "-.02em",
            fontSize: "clamp(50px,11.2vw,196px)",
            textTransform: "uppercase",
            color: "#F2EFE8",
          }}
        >
          <span data-hero-clip style={{ display: "block", overflow: "hidden", paddingBottom: ".05em" }}>
            <span data-hero-line style={lineBase}>
              {t("hero_l1")}
            </span>
          </span>
          <span data-hero-clip style={{ display: "block", overflow: "hidden", paddingBottom: ".05em" }}>
            <span data-hero-line style={lineBase}>
              {t("hero_l2")}
            </span>
          </span>
          <span data-hero-clip style={{ display: "block", overflow: "hidden", paddingBottom: ".05em" }}>
            <span
              data-hero-line
              style={{
                ...lineBase,
                background: "linear-gradient(100deg,#FF6A2C,#FFB07A 42%,#33CFD6)",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
              }}
            >
              {t("hero_l3")}
            </span>
          </span>
        </h1>

        <div
          data-hero-row
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 36,
            alignItems: "flex-end",
            justifyContent: "space-between",
            marginTop: 40,
          }}
        >
          <p
            data-hero-fx
            style={{
              maxWidth: 520,
              margin: 0,
              fontSize: "clamp(15px,1.5vw,18px)",
              lineHeight: 1.65,
              color: "#B6BAC2",
              opacity: 0,
            }}
          >
            {t("hero_sub")}
          </p>
          <div data-hero-fx style={{ display: "flex", flexWrap: "wrap", gap: 14, opacity: 0 }}>
            <a
              href="#work"
              data-btn
              data-magnetic
              data-cursor="watch"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 11,
                padding: "16px 26px",
                background: "#FF6A2C",
                color: "#08090C",
                borderRadius: 100,
                fontWeight: 700,
                fontSize: 15,
                letterSpacing: ".01em",
                boxShadow: "0 10px 40px rgba(255,106,44,.3)",
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  width: 22,
                  height: 22,
                  alignItems: "center",
                  justifyContent: "center",
                  background: "#08090C",
                  borderRadius: 100,
                }}
              >
                <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
                  <path d="M1 0.5L8 4.5L1 8.5V0.5Z" fill="#FF6A2C" />
                </svg>
              </span>
              <span>{t("btn_reel")}</span>
            </a>
            <a
              href="#contact"
              data-btn
              data-magnetic
              data-cursor="hire"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 9,
                padding: "16px 26px",
                border: "1px solid rgba(255,255,255,.22)",
                borderRadius: 100,
                color: "#F2EFE8",
                fontWeight: 600,
                fontSize: 15,
              }}
            >
              {t("btn_hire")}
            </a>
          </div>
        </div>
      </div>

      {/* scroll cue */}
      <div
        data-hero-fx
        data-hero-cue
        style={{
          position: "absolute",
          bottom: 26,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 3,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 10,
          opacity: 0,
        }}
      >
        <span
          style={{
            ...mono,
            fontSize: 10,
            letterSpacing: ".28em",
            color: "#7A7F89",
            textTransform: "uppercase",
          }}
        >
          {t("scroll")}
        </span>
        <span
          style={{
            position: "relative",
            width: 1,
            height: 46,
            background: "rgba(255,255,255,.14)",
            overflow: "hidden",
          }}
        >
          <span
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "40%",
              background: "#FF6A2C",
              animation: "scan 1.8s cubic-bezier(.6,0,.4,1) infinite",
            }}
          />
        </span>
      </div>
    </section>
  );
}
