"use client";

import Image from "next/image";
import { m } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useLang } from "@/providers/LangProvider";
import { Reveal } from "@/components/util/Reveal";
import { SplitHeading } from "@/components/util/SplitHeading";
import { Aurora } from "@/components/util/Aurora";
import { usePrefersReducedMotion } from "@/lib/motion/useReducedMotion";
import { frameRatio, frameWidth } from "@/lib/content/grade";
import type { PublicGrade } from "@/lib/content/types";
import type { I18nKey } from "@/lib/i18n";
import portrait from "@/public/assets/kareem.webp";

const EASE = [0.16, 1, 0.3, 1] as const;
// The divider stops short of the edges, so the handle stays reachable.
const MIN = 2;
const MAX = 98;
const STEP = 5;
const SLOP = 6; // px a finger travels before we know which way it is going

/**
 * The two pictures and the handle: the home page's frame and the dashboard's preview of it.
 * `pictures` null is the built-in pair.
 */
export function GradeFrame({ pictures, t, preview }: { pictures: PublicGrade | null; t: (key: I18nKey) => string; preview?: boolean }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);
  const divRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const picked = useRef<number | null>(null); // where the visitor dragged to
  const reduced = usePrefersReducedMotion();
  const valueText = (p: number) => `${t("grade_raw")} ${p}%, ${t("grade_graded")} ${100 - p}%`;
  const valueTextRef = useRef(valueText);
  valueTextRef.current = valueText;

  // A change of language re-renders the handle's text for the starting position.
  useEffect(() => {
    const knob = knobRef.current;
    if (!knob) return;
    const p = Number(knob.getAttribute("aria-valuenow"));
    knob.setAttribute("aria-valuetext", valueTextRef.current(p));
  }, [t]);

  // initGrade() — pointer drag (clamp 2–98), keys + auto-nudge ±22% once on view.
  useEffect(() => {
    const wrap = wrapRef.current;
    const top = topRef.current;
    const dv = divRef.current;
    const knob = knobRef.current;
    if (!wrap || !knob) return;
    let drag = false;
    let touch: { id: number; x: number; y: number } | null = null;
    let raf = 0;
    const set = (p: number) => {
      p = Math.max(MIN, Math.min(MAX, p));
      if (top) top.style.clipPath = "inset(0 " + (100 - p) + "% 0 0)";
      if (dv) dv.style.transform = `translateX(${p}%)`;
      const whole = Math.round(p);
      knob.setAttribute("aria-valuenow", String(whole));
      knob.setAttribute("aria-valuetext", valueTextRef.current(whole));
    };
    set(picked.current ?? 50);
    const pick = (p: number) => {
      cancelAnimationFrame(raf);
      picked.current = Math.max(MIN, Math.min(MAX, p));
      set(picked.current);
    };
    const fromX = (x: number) => {
      const r = wrap.getBoundingClientRect();
      pick(((x - r.left) / r.width) * 100);
    };
    const capture = (e: PointerEvent) => {
      try {
        wrap.setPointerCapture(e.pointerId);
      } catch {}
    };
    const onDown = (e: PointerEvent) => {
      // A finger may be starting a vertical scroll; wait to see where it goes.
      if (e.pointerType === "touch") {
        touch = { id: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }
      if (e.button !== 0) return;
      // Without this the press moves focus off the handle, and the arrow keys with it.
      e.preventDefault();
      // Chromium rings any focus set from script; a pointer press should not show one.
      knob.dataset.pointer = "";
      knob.focus({ preventScroll: true });
      drag = true;
      fromX(e.clientX);
      capture(e);
    };
    const onMove = (e: PointerEvent) => {
      if (!drag && touch?.id === e.pointerId) {
        const dx = Math.abs(e.clientX - touch.x);
        if (dx < SLOP || dx <= Math.abs(e.clientY - touch.y)) return;
        drag = true;
        capture(e);
      }
      if (drag) fromX(e.clientX);
    };
    const onUp = (e: PointerEvent) => {
      // A tap, which never became a drag, still places the divider.
      if (!drag && touch?.id === e.pointerId) {
        if (Math.hypot(e.clientX - touch.x, e.clientY - touch.y) < SLOP) fromX(e.clientX);
      }
      drag = false;
      touch = null;
    };
    const onCancel = () => {
      drag = false;
      touch = null;
    };
    // Left and right move the divider the way the arrow points, in either language.
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const now = picked.current ?? Number(knob.getAttribute("aria-valuenow"));
      const to: Record<string, number> = {
        ArrowLeft: now - STEP,
        ArrowDown: now - STEP,
        ArrowRight: now + STEP,
        ArrowUp: now + STEP,
        PageDown: now - STEP * 4,
        PageUp: now + STEP * 4,
        Home: MIN,
        End: MAX,
      };
      if (!(e.key in to)) return;
      e.preventDefault();
      delete knob.dataset.pointer;
      pick(to[e.key]);
    };
    const onBlur = () => delete knob.dataset.pointer;
    wrap.addEventListener("pointerdown", onDown);
    wrap.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    wrap.addEventListener("pointercancel", onCancel);
    knob.addEventListener("keydown", onKey);
    knob.addEventListener("blur", onBlur);

    let io: IntersectionObserver | null = null;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && picked.current === null) {
      let t0: number | null = null;
      const dur = 1500;
      const anim = (now: number) => {
        if (drag || picked.current !== null) return;
        if (!t0) t0 = now;
        const p = Math.min(1, (now - t0) / dur);
        set(50 + Math.sin(p * Math.PI * 2) * 22);
        if (p < 1) raf = requestAnimationFrame(anim);
        else set(50);
      };
      io = new IntersectionObserver(
        (ents) => {
          ents.forEach((ent) => {
            if (ent.isIntersecting) {
              io?.unobserve(ent.target);
              raf = requestAnimationFrame(anim);
            }
          });
        },
        { threshold: 0.4 }
      );
      io.observe(wrap);
    }

    return () => {
      wrap.removeEventListener("pointerdown", onDown);
      wrap.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      wrap.removeEventListener("pointercancel", onCancel);
      knob.removeEventListener("keydown", onKey);
      knob.removeEventListener("blur", onBlur);
      io?.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [reduced]);

  // The owner's two files are `unoptimized`: a colourist's frames go out as uploaded, not re-encoded.
  // On the home page, if either of the owner's files cannot be loaded, both give way to the built-in pair.
  const rawImg = useRef<HTMLImageElement>(null);
  const gradedImg = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const pair = pictures ? `${pictures.before.url} ${pictures.after.url}` : null;
  const own = !preview && pair === broken ? null : pictures;
  const fail = preview ? undefined : () => setBroken(pair);
  // A request may have failed before React was there to hear it.
  useEffect(() => {
    if (preview || !pair) return;
    if ([rawImg, gradedImg].some(({ current }) => current?.complete && current.naturalWidth === 0)) setBroken(pair);
  }, [preview, pair]);

  const sizes = preview ? "(min-width: 1280px) 600px, 90vw" : "(max-width: 1330px) 90vw, 1200px";
  // The dashboard has no motion features loaded, so its preview is a plain box.
  const Box = (preview ? "div" : m.div) as typeof m.div;
  const motion = preview
    ? null
    : ({
        initial: { opacity: 0, y: 30 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.12, margin: "0px 0px -8% 0px" },
        transition: { duration: 0.95, ease: EASE },
      } as const);

  return (
    <Box
      data-reveal
      ref={wrapRef}
      data-grade-wrap
      data-cursor="drag"
      {...motion}
      style={{
        position: "relative",
        width: own ? frameWidth(own.after) : "100%",
        marginInline: "auto",
        aspectRatio: own ? String(frameRatio(own.after)) : "16 / 10",
        borderRadius: 20,
        overflow: "hidden",
        border: "1px solid rgba(255,255,255,.1)",
        boxShadow: "0 40px 90px -40px rgba(0,0,0,.9),0 0 80px -30px rgba(255,106,44,.25)",
        touchAction: "pan-y",
        userSelect: "none",
      }}
    >
      {own ? (
        <Image
          key={own.after.url}
          ref={gradedImg}
          onError={fail}
          src={own.after.url}
          alt={t("grade_alt_graded")}
          fill
          unoptimized
          draggable={false}
          style={{ objectFit: "cover" }}
        />
      ) : (
        <Image
          src={portrait}
          placeholder="blur"
          alt={t("grade_alt_graded")}
          fill
          draggable={false}
          sizes={sizes}
          style={{
            objectFit: "cover",
            objectPosition: "50% 20%",
            filter: "contrast(1.2) saturate(1.38) brightness(1.0)",
          }}
        />
      )}
      {/* The tint, wash and filters make the built-in pair from one photo: the owner's own stay as they are. */}
      {own ? null : (
        <div
          aria-hidden="true"
          data-grade-tint
        />
      )}
      <div aria-hidden="true" data-grade-vignette />
      <div ref={topRef} data-grade-top style={{ position: "absolute", inset: 0, clipPath: "inset(0 50% 0 0)" }}>
        {own ? (
          <Image
            key={own.before.url}
            ref={rawImg}
            onError={fail}
            src={own.before.url}
            alt={t("grade_alt_raw")}
            fill
            draggable={false}
            sizes={sizes}
            style={{ objectFit: "cover" }}
          />
        ) : (
          <Image
            src={portrait}
            placeholder="blur"
            alt={t("grade_alt_raw")}
            fill
            draggable={false}
            sizes={sizes}
            style={{
              objectFit: "cover",
              objectPosition: "50% 20%",
              filter: "saturate(.36) contrast(.84) brightness(1.09)",
            }}
          />
        )}
        {own ? null : <div aria-hidden="true" data-grade-wash />}
      </div>
      <span dir="ltr" data-grade-pill="raw">
        {t("grade_raw")} · LOG
      </span>
      <span dir="ltr" data-grade-pill="graded">
        {t("grade_graded")} · REC.709
      </span>
      {/* full-width carrier so the handle moves by transform, not layout */}
      <div
        ref={divRef}
        data-grade-div
        style={{ position: "absolute", inset: 0, transform: "translateX(50%)", pointerEvents: "none" }}
      >
        <div
          data-grade-line
        >
          <div
            ref={knobRef}
            data-grade-knob
            role="slider"
            tabIndex={0}
            aria-label={t("grade_slider")}
            aria-orientation="horizontal"
            aria-valuemin={MIN}
            aria-valuemax={MAX}
            aria-valuenow={50}
            aria-valuetext={valueText(50)}
          >
            <svg width="22" height="12" viewBox="0 0 22 12" fill="none">
              <path
                d="M7 1L2 6L7 11M15 1L20 6L15 11"
                stroke="#08090C"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>
      <span dir="ltr" data-grade-hint>
        {t("grade_hint")}
      </span>
    </Box>
  );
}

/** `pictures` comes from the home page's content; null is the built-in pair. */
export function GradeSlider({ pictures }: { pictures: PublicGrade | null }) {
  const { t } = useLang();

  return (
    <section
      style={{
        position: "relative",
        padding: "clamp(70px,10vh,130px) clamp(18px,5vw,64px)",
        isolation: "isolate",
      }}
      data-band
    >
      <Aurora warm="90% 26%" cool="10% 74%" />
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <Reveal
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: 20,
            marginBottom: 32,
          }}
        >
          <div>
            <div data-grade-label>
              {t("grade_label")}
            </div>
            <SplitHeading
              style={{
                margin: 0,
                fontFamily: "var(--font-anton), sans-serif",
                fontWeight: 400,
                fontSize: "clamp(30px,5vw,68px)",
                lineHeight: 0.95,
                textTransform: "uppercase",
                color: "#F2EFE8",
              }}
              parts={[{ text: t("grade_h1") }, { text: t("grade_h2"), style: { color: "#6B7079" } }]}
            />
          </div>
          <p style={{ maxWidth: "38ch", margin: 0, color: "#9AA0AA", fontSize: 14, lineHeight: 1.6 }}>
            {t("grade_p")}
          </p>
        </Reveal>

        <GradeFrame pictures={pictures} t={t} />
      </div>
    </section>
  );
}
