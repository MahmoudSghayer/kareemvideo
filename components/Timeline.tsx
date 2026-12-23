"use client";

import { useEffect, useRef } from "react";
import { useLang } from "@/providers/LangProvider";
import { Reveal } from "@/components/util/Reveal";
import { SectionTag } from "@/components/util/SectionTag";
import { SplitHeading } from "@/components/util/SplitHeading";
import { Aurora } from "@/components/util/Aurora";
import { onScrollFrame } from "@/lib/motion/scroll";
import type { ExperienceScene, Localized } from "@/lib/content/types";

const mono = { fontFamily: "var(--font-mono), monospace" } as const;
const anton = "var(--font-anton), sans-serif";

const dotLeft =
  "calc(-1 * clamp(38px,6vw,72px) + clamp(14px,2.4vw,26px) - 6px)";

function Dot({ color }: { color: string }) {
  return (
    <span
      data-dot
      style={{
        position: "absolute",
        left: dotLeft,
        top: 4,
        width: 14,
        height: 14,
        borderRadius: 100,
        background: "#08090C",
        border: `2px solid ${color}`,
        transition: "box-shadow .4s,background .4s",
      }}
    />
  );
}

const TONES = { orange: "#FF6A2C", teal: "#33CFD6", grey: "#8A8F98" } as const;

export function Timeline({ scenes }: { scenes: ExperienceScene[] }) {
  const { t, lang } = useLang();
  const text = (value: Localized) => (lang === "ar" && value.ar) || value.en;
  const tlRef = useRef<HTMLDivElement | null>(null);
  const phRef = useRef<HTMLDivElement | null>(null);

  // Scroll-driven playhead + dot lighting.
  useEffect(() => {
    const tl = tlRef.current;
    const ph = phRef.current;
    if (!tl || !ph) return;
    const dots = Array.from(tl.querySelectorAll<HTMLElement>("[data-dot]"));
    let lit = "";

    return onScrollFrame(({ vh }) => {
      const r = tl.getBoundingClientRect();
      const start = vh * 0.7;
      const end = vh * 0.2;
      const p = Math.max(0, Math.min(1, (start - r.top) / (r.height + (start - end))));
      ph.style.transform = `scaleY(${p})`;
      const active = p > 0.02 ? Math.floor(p * dots.length + 0.15) : -1;
      const key = String(active);
      if (key === lit) return;
      lit = key;
      dots.forEach((dot, i) => {
        const on = i <= active;
        dot.style.background = on ? dot.style.borderColor : "#08090C";
        dot.style.boxShadow = on ? "0 0 16px " + dot.style.borderColor : "none";
      });
    });
  }, []);

  return (
    <section
      id="experience"
      style={{
        position: "relative",
        padding: "clamp(80px,12vh,150px) clamp(18px,5vw,64px)",
        maxWidth: 1100,
        margin: "0 auto",
        isolation: "isolate",
      }}
    >
      <Aurora warm="92% 66%" cool="6% 22%" strength={0.7} />
      <SectionTag num="04" labelKey="sec_exp" />
      <SplitHeading
          style={{
          margin: "0 0 64px",
          fontFamily: anton,
          fontWeight: 400,
          fontSize: "clamp(34px,6vw,84px)",
          lineHeight: 0.95,
          letterSpacing: "-.01em",
          textTransform: "uppercase",
          color: "#F2EFE8",
        }}
          parts={[{ text: t("exp_h") }]}
        />

      <div ref={tlRef} data-timeline style={{ position: "relative", paddingLeft: "clamp(38px,6vw,72px)" }}>
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: "clamp(14px,2.4vw,26px)",
            top: 6,
            bottom: 6,
            width: 2,
            background: "rgba(255,255,255,.1)",
          }}
        />
        <div
          aria-hidden="true"
          ref={phRef}
          data-playhead
          style={{
            position: "absolute",
            left: "clamp(14px,2.4vw,26px)",
            top: 6,
            width: 2,
            height: "100%",
            transform: "scaleY(0)",
            transformOrigin: "top",
            background: "linear-gradient(#FF6A2C,#33CFD6)",
            boxShadow: "0 0 12px rgba(255,106,44,.6)",
          }}
        />

        {scenes.map((scene, i) => (
          <Reveal
            key={scene.id}
            delay={(i % 3) * 60}
            data-scene
            style={{ position: "relative", marginBottom: i < scenes.length - 1 ? 44 : 0 }}
          >
            <Dot color={TONES[scene.tone]} />
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 12, marginBottom: 6 }}>
              <span dir="ltr" style={{ ...mono, fontSize: 12, letterSpacing: ".1em", color: TONES[scene.tone] }}>
                {scene.period}
              </span>
              <span style={{ ...mono, fontSize: 11, color: "#7A7F89" }}>SCENE {String(i + 1).padStart(2, "0")}</span>
            </div>
            <h3 style={{ margin: scene.subtitle ? "0 0 6px" : "0 0 16px", fontFamily: "var(--font-archivo), sans-serif", fontWeight: 700, fontSize: "clamp(20px,2.6vw,28px)", color: "#F2EFE8" }}>
              {text(scene.title)}
            </h3>
            {scene.subtitle ? (
              <div style={{ fontSize: 14, color: "#8A8F98", marginBottom: 14 }}>{text(scene.subtitle)}</div>
            ) : null}
            {scene.layout === "bullets" ? (
              <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
                {scene.body.map((line, n) => (
                  <li key={n} style={{ display: "flex", gap: 10, color: "#B6BAC2", fontSize: 15, lineHeight: 1.5 }}>
                    <span style={{ color: "#33CFD6", flex: "none" }}>→</span>
                    <span>{text(line)}</span>
                  </li>
                ))}
              </ul>
            ) : scene.layout === "paragraph" ? (
              <p style={{ margin: 0, color: "#B6BAC2", fontSize: 15, lineHeight: 1.6, maxWidth: "60ch" }}>
                {scene.body[0] ? text(scene.body[0]) : null}
              </p>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {scene.body.map((chip, n) => (
                  <span
                    key={n}
                    style={{
                      padding: "8px 14px",
                      background: "#0E1015",
                      border: "1px solid rgba(255,255,255,.12)",
                      borderRadius: 100,
                      fontSize: 13,
                      color: "#cfd3da",
                    }}
                  >
                    {text(chip)}
                  </span>
                ))}
              </div>
            )}
          </Reveal>
        ))}
      </div>
    </section>
  );
}
