"use client";

import { useEffect, useRef } from "react";
import { localized } from "@/components/util/inLang";
import { useLang } from "@/providers/LangProvider";
import { Reveal } from "@/components/util/Reveal";
import { SectionTag } from "@/components/util/SectionTag";
import { SplitHeading } from "@/components/util/SplitHeading";
import { Aurora } from "@/components/util/Aurora";
import { onScrollFrame } from "@/lib/motion/scroll";
import type { ExperienceScene, Localized } from "@/lib/content/types";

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
  const text = (value: Localized) => localized(lang, value.en, value.ar);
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
    <section id="experience">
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

      <div ref={tlRef} data-timeline>
        <div aria-hidden="true" data-tl-track />
        <div aria-hidden="true" ref={phRef} data-playhead />

        {scenes.map((scene, i) => (
          <Reveal
            key={scene.id}
            delay={(i % 3) * 60}
            data-scene
          >
            <Dot color={TONES[scene.tone]} />
            <div data-scene-head>
              <span data-scene-period style={{ color: TONES[scene.tone] }}>
                {localized(lang, scene.period, scene.periodAr)}
              </span>
              <span data-scene-num>{t("exp_scene")} {String(i + 1).padStart(2, "0")}</span>
            </div>
            <h3>
              {text(scene.title)}
            </h3>
            {scene.subtitle ? (
              <div data-scene-sub>{text(scene.subtitle)}</div>
            ) : null}
            {scene.layout === "bullets" ? (
              <ul>
                {scene.body.map((line, n) => (
                  <li key={n}>
                    <span data-fwd>→</span>
                    <span>{text(line)}</span>
                  </li>
                ))}
              </ul>
            ) : scene.layout === "paragraph" ? (
              <p>
                {scene.body[0] ? text(scene.body[0]) : null}
              </p>
            ) : (
              <div data-scene-chips>
                {scene.body.map((chip, n) => (
                  <span key={n}>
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
