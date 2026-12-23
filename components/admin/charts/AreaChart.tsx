"use client";

// One series over time. Hover, touch or arrow keys read a single day; a hidden table has them all.
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { niceAxis, shortDay, smoothPath } from "./scale";

const W = 600;
const H = 240;

export function AreaChart({ data, unit, label }: { data: { date: string; count: number }[]; unit: string; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const counts = data.map((d) => d.count);
  const peak = Math.max(0, ...counts);
  const peakAt = peak > 0 ? counts.lastIndexOf(peak) : null;
  const { top, ticks } = niceAxis(peak);
  const x = (i: number) => (data.length < 2 ? 0 : (i / (data.length - 1)) * W);
  const y = (v: number) => H - (v / top) * H;
  const line = smoothPath(data.map((d, i) => ({ x: x(i), y: y(d.count) })));
  const shown = active ?? peakAt;
  const point = shown === null ? undefined : data[shown];
  const left = shown === null ? 0 : (x(shown) / W) * 100;
  const plural = (n: number) => `${n.toLocaleString("en-GB")} ${unit}${n === 1 ? "" : "s"}`;

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setActive(Math.round(ratio * (data.length - 1)));
  };
  const keys = (event: KeyboardEvent) => {
    const at = active ?? data.length - 1;
    const next =
      event.key === "ArrowLeft" ? at - 1 : event.key === "ArrowRight" ? at + 1 : event.key === "Home" ? 0 : event.key === "End" ? data.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    setActive(Math.min(data.length - 1, Math.max(0, next)));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-[250px] gap-3.5 pt-2">
        <div aria-hidden="true" className="relative w-8 flex-none font-mono text-[11px] text-mono">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(y(t) / H) * 100}%` }}>
              {t >= 10_000 ? `${t / 1000}k` : t}
            </span>
          ))}
        </div>
        <div
          role="img"
          tabIndex={0}
          aria-label={label}
          onPointerMove={move}
          onPointerDown={move}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive((a) => a ?? data.length - 1)}
          onBlur={() => setActive(null)}
          onKeyDown={keys}
          className="relative mr-1.5 min-w-0 flex-1 cursor-crosshair touch-pan-y rounded-sm"
        >
          <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" fill="none" className="absolute inset-0 h-full w-full overflow-visible">
            <defs>
              <linearGradient id="ka-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FF6A2C" stopOpacity=".42" />
                <stop offset="1" stopColor="#FF6A2C" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <line key={t} x1="0" x2={W} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,.07)" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={`${line}L${W} ${H}L0 ${H}Z`} fill="url(#ka-area)" />
            <path d={line} stroke="#FF6A2C" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            {active !== null && (
              <line x1={x(active)} x2={x(active)} y1="0" y2={H} stroke="rgba(255,255,255,.22)" vectorEffect="non-scaling-stroke" />
            )}
          </svg>
          {point && (
            <>
              <span
                aria-hidden="true"
                className="absolute -ml-[5px] -mt-[5px] h-2.5 w-2.5 rounded-full bg-orange shadow-[0_0_0_2px_#0D0F13,0_0_14px_#FF6A2C]"
                style={{ left: `${left}%`, top: `${(y(point.count) / H) * 100}%` }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute flex h-7 -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-white/[.12] bg-[#181B22] px-3 text-[12px]"
                style={{
                  left: `${left}%`,
                  top: `${Math.max(6, (y(point.count) / H) * 100)}%`,
                  transform: `translate(${left > 50 ? "calc(-100% - 14px)" : "14px"},-50%)`,
                }}
              >
                <strong className="font-semibold text-ink">{point.count.toLocaleString("en-GB")}</strong>
                <span className="text-body">{shortDay(point.date)}</span>
              </span>
            </>
          )}
        </div>
      </div>
      <div aria-hidden="true" className="flex justify-between whitespace-nowrap pl-[46px] font-mono text-[11px] uppercase tracking-[.08em] text-mono">
        {[0, Math.floor((data.length - 1) / 2), data.length - 1].map((i) => (
          <span key={i}>{data[i] ? shortDay(data[i].date) : ""}</span>
        ))}
      </div>
      <p aria-live="polite" className="sr-only">
        {active !== null && data[active] ? `${shortDay(data[active].date)}: ${plural(data[active].count)}` : ""}
      </p>
      {/* The wrapper is what hides it: a table ignores a 1px width. */}
      <div className="sr-only">
      <table>
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Count</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.date}>
              <th scope="row">{shortDay(d.date)}</th>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
