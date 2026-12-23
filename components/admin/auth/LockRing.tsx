"use client";

// The server's lockout as a film-leader countdown.
import { useCallback, useEffect, useState } from "react";

/** The server's lockout window; a longer answer widens the ring instead. */
const WINDOW_SECONDS = 15 * 60;

export function useCountdown() {
  const [deadline, setDeadline] = useState<{ at: number; total: number } | null>(null);
  const [remaining, setRemaining] = useState(0);

  const start = useCallback((seconds: number) => {
    setRemaining(Math.ceil(seconds));
    setDeadline({ at: Date.now() + seconds * 1000, total: Math.max(WINDOW_SECONDS, seconds) });
  }, []);

  useEffect(() => {
    if (!deadline) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((deadline.at - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) setDeadline(null);
    };
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [deadline]);

  return { locked: deadline !== null, remaining, total: deadline?.total ?? WINDOW_SECONDS, start };
}

export const clockLabel = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

const RADIUS = 108;
const LENGTH = 2 * Math.PI * RADIUS;

export function LockRing({ remaining, total }: { remaining: number; total: number }) {
  const fraction = Math.max(0, Math.min(1, remaining / total));
  const angle = fraction * 2 * Math.PI - Math.PI / 2;
  return (
    <div role="timer" aria-label={`Locked for ${Math.floor(remaining / 60)} minutes ${remaining % 60} seconds`} className="relative h-[260px] w-[260px] flex-none self-center">
      <svg aria-hidden="true" width="260" height="260" viewBox="0 0 260 260" fill="none">
        <defs>
          <linearGradient id="ka-ring" x1="20" y1="20" x2="240" y2="240" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#33CFD6" />
            <stop offset=".58" stopColor="#FFB07A" />
            <stop offset="1" stopColor="#FF6A2C" />
          </linearGradient>
        </defs>
        {Array.from({ length: 60 }, (_, i) => (
          <line key={i} x1="130" y1="3" x2="130" y2={i % 5 ? 6 : 9} transform={`rotate(${i * 6} 130 130)`} stroke={`rgba(255,255,255,${i % 5 ? 0.14 : 0.3})`} />
        ))}
        <circle cx="130" cy="130" r={RADIUS} stroke="rgba(255,255,255,.07)" strokeWidth="7" />
        <circle cx="130" cy="130" r={RADIUS} stroke="url(#ka-ring)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${fraction * LENGTH} ${LENGTH}`} transform="rotate(-90 130 130)" />
        <circle cx={(130 + RADIUS * Math.cos(angle)).toFixed(1)} cy={(130 + RADIUS * Math.sin(angle)).toFixed(1)} r="6" fill="#F2EFE8" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[.2em]">
        <span className="text-mono">Locked</span>
        <span className="font-anton text-[68px] leading-none tracking-[.01em] text-ink">{clockLabel(remaining)}</span>
        <span className="text-orange-light">Until retry</span>
      </div>
    </div>
  );
}
