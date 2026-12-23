"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { StudioLogo } from "../shell/Logo";

const FPS = 24;

export function timecode(elapsedMs: number): string {
  const frames = Math.floor((elapsedMs / 1000) * FPS);
  const seconds = Math.floor(frames / FPS);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60, frames % FPS]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function Recorder({ stopped }: { stopped: boolean }) {
  const [time, setTime] = useState("00:00:00:00");
  useEffect(() => {
    if (stopped) return;
    const started = performance.now();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = setInterval(() => setTime(timecode(performance.now() - started)), still ? 1000 : 83);
    return () => clearInterval(id);
  }, [stopped]);
  return (
    <span aria-hidden="true" className="flex items-center gap-2.5 font-mono text-[11px] font-medium uppercase tracking-[.2em] text-ink">
      <span className={cx("h-2 w-2 rounded-full bg-orange shadow-[0_0_12px_#FF6A2C]", stopped ? "opacity-40" : "animate-ka-rec")} />
      {stopped ? <span className="text-mono">Cut</span> : "Rec"}
      {!stopped && <span className="text-mono">{time}</span>}
    </span>
  );
}

// The colour-graded "timeline" ribbon along the bottom of the desktop screen.
function Waves() {
  const lines = [-3, -2, -1, 0, 1, 2, 3, 4];
  const opacity = [0.12, 0.2, 0.34, 0.85, 0.34, 0.22, 0.14, 0.08];
  return (
    <svg aria-hidden="true" viewBox="0 0 1440 900" preserveAspectRatio="none" fill="none" className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block">
      <defs>
        <linearGradient id="ka-wave" x1="0" y1="0" x2="1440" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FF6A2C" />
          <stop offset=".42" stopColor="#FFB07A" />
          <stop offset="1" stopColor="#33CFD6" />
        </linearGradient>
      </defs>
      {lines.map((k, i) => (
        <path
          key={k}
          d={`M-40 ${765 + k * 15} C 220 ${676 + k * 22}, 470 ${835 - k * 5}, 760 ${759 + k * 8} S 1220 ${660 + k * 20}, 1480 ${723 + k * 11}`}
          stroke="url(#ka-wave)"
          strokeWidth={k === 0 ? 1.6 : 1}
          opacity={opacity[i]}
        />
      ))}
    </svg>
  );
}

/** Sign-in and setup share this stage; `children` is the card on the right. */
export function AuthFrame({ children, locked = false }: { children: ReactNode; locked?: boolean }) {
  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-x-clip lg:flex-row">
      <Waves />
      <div aria-hidden="true" className="pointer-events-none absolute -left-44 top-28 h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(255,106,44,.17),transparent_66%)]" />
      <section className="relative flex min-w-0 flex-col justify-between gap-8 px-6 pt-6 lg:sticky lg:top-0 lg:h-[100dvh] lg:flex-[999_1_560px] lg:self-start lg:px-16 lg:py-12">
        <div className="flex items-center justify-between gap-4 lg:pr-4">
          <StudioLogo size={22} />
          <Recorder stopped={locked} />
        </div>
        <div className={cx("flex flex-col gap-4 lg:mb-28 lg:gap-[22px]", locked && "max-lg:hidden")}>
          <span className="font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono">
            <span className="text-orange">Scene 01</span> —— The cutting room
          </span>
          {/* Decorative on phones too, but the card carries the page's heading. */}
          <p className="m-0 font-anton text-[52px] uppercase leading-[.94] text-ink sm:text-[72px] lg:text-[clamp(64px,8.6vw,124px)]">
            Behind
            <br className="max-lg:hidden" /> every
            <br />
            <span className="ka-text-brand">frame.</span>
          </p>
          <p className="m-0 max-w-[420px] text-[17px] leading-relaxed text-body max-lg:hidden">
            Cuts, videos, images and downloads for kareem.video, managed in one private studio.
          </p>
        </div>
        <div className="flex flex-wrap justify-between gap-3 font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono max-lg:hidden">
          <span>Kareem Anis · Cairo</span>
          <span>Private · Owner only</span>
        </div>
      </section>
      <main className="relative flex min-w-0 flex-1 items-center justify-center px-4 py-6 sm:px-6 lg:flex-[1_1_500px] lg:px-12">{children}</main>
    </div>
  );
}

export function AuthCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx("ka-panel flex w-full max-w-[480px] flex-col gap-6 !rounded-[34px] p-7 sm:p-12 lg:p-14", className)}>{children}</div>
  );
}

export function AuthBadge({ icon }: { icon: ReactNode }) {
  return (
    <span className="flex h-[58px] w-[58px] flex-none items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_20%,rgba(255,106,44,.34),rgba(255,106,44,.07)_72%)] text-orange-light shadow-[0_0_40px_-6px_rgba(255,106,44,.5),inset_0_1px_0_rgba(255,255,255,.14)]">
      {icon}
    </span>
  );
}

export function AuthTitle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <h1 className="m-0 font-anton text-[40px] font-normal uppercase leading-none text-ink sm:text-[46px]">{title}</h1>
      <p className="m-0 text-[15px] leading-relaxed text-body">{children}</p>
    </div>
  );
}
