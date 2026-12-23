import "./downloads.css";
import { dottedType } from "./format";

export type PosterSize = "card" | "wide" | "hero";

// [glow, line, second line, deep background]
const TINTS = [
  ["#1E6E74", "#33CFD6", "#FF6A2C", "#08131A"],
  ["#5B2A86", "#C79BF0", "#FF8AB4", "#110A1A"],
  ["#1F5A85", "#62C4FF", "#33CFD6", "#08111D"],
  ["#7A5320", "#FFC978", "#FF6A2C", "#161008"],
  ["#8A3A17", "#FF8A4C", "#FFC978", "#170C09"],
  ["#17695A", "#5FE0BD", "#33CFD6", "#07130F"],
] as const;

function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The accent a download keeps everywhere (poster lines, category label). */
export const posterAccent = (seed: string): string => TINTS[(hash(seed) >>> 9) % TINTS.length][1];

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

// Drawn on a 400x200 field; the right side carries the motif, the bottom left stays for the label.
const MOTIFS: ((a: string, b: string, h: number) => React.ReactNode)[] = [
  // grading curves
  (a, b) => (
    <g fill="none" strokeWidth="1.4">
      <path d="M0 188C110 176 160 104 230 98S310 16 400 8" stroke={a} />
      <path d="M0 180C105 168 160 94 225 91S310 34 400 24" stroke="#FFB07A" opacity=".6" />
      <path d="M0 171C100 160 165 82 222 85S310 46 400 39" stroke={b} opacity=".85" />
      <path d="M0 164C95 160 172 70 220 76S290 58 400 55" stroke="#F2EFE8" opacity=".22" />
    </g>
  ),
  // waveform and clips
  (a, _b, h) => (
    <g stroke={a} strokeLinecap="round">
      {range(40).map((i) => {
        const tall = 4 + (((h >>> (i % 24)) + i * 7) % 13);
        return <path key={i} d={`M${24 + i * 8.8} ${42 - tall}v${tall * 2}`} strokeWidth="1.6" opacity=".38" />;
      })}
      <path d="M180 88h170" strokeWidth="10" opacity=".22" />
      <path d="M300 88h60" strokeWidth="10" opacity=".75" />
      <path d="M205 114h140" strokeWidth="10" opacity=".22" />
      <path d="M205 114h92" strokeWidth="10" opacity=".6" />
    </g>
  ),
  // stacked frames
  (a) => (
    <g fill="none" stroke={a} strokeWidth="1.3">
      {range(4).map((i) => (
        <rect
          key={i}
          x={164 + i * 32}
          y={72 - i * 18}
          width="120"
          height="80"
          rx="10"
          opacity={0.85 - i * 0.2}
          transform={`rotate(${i * 4} ${224 + i * 32} ${112 - i * 18})`}
        />
      ))}
    </g>
  ),
  // sliders
  (a, _b, h) => (
    <g strokeLinecap="round">
      {range(4).map((i) => {
        const knob = 225 + ((h >>> (i * 5)) % 120);
        return (
          <g key={i}>
            <path d={`M190 ${34 + i * 34}H370`} stroke="#F2EFE8" strokeWidth="3" opacity=".12" />
            <path d={`M190 ${34 + i * 34}H${knob}`} stroke={a} strokeWidth="3" opacity=".8" />
            <circle cx={knob} cy={34 + i * 34} r="7.5" fill="#F2EFE8" opacity=".82" />
          </g>
        );
      })}
    </g>
  ),
  // node tree
  (a) => (
    <g fill="none" stroke={a} strokeWidth="1.3">
      <rect x="180" y="88" width="34" height="24" rx="11" opacity=".75" />
      {[42, 100, 158].map((y) => (
        <g key={y}>
          <path d={`M214 100C250 100 250 ${y} 288 ${y}`} opacity=".65" />
          <rect x="288" y={y - 12} width="76" height="24" rx="11" fill={a} fillOpacity=".12" opacity=".75" />
        </g>
      ))}
    </g>
  ),
  // motion fan
  (a, b) => (
    <g fill="none" strokeLinecap="round">
      {range(7).map((i) => (
        <path
          key={i}
          d={`M6 ${170 + i * 3}C120 ${150 - i * 6} ${190 + i * 8} ${-6 + i * 24} 404 ${64 + i * 2}`}
          stroke={i % 2 ? b : a}
          strokeWidth={2.2 - i * 0.24}
          opacity={0.9 - i * 0.1}
        />
      ))}
    </g>
  ),
];

/** What a download without a cover shows. Fills its container, or keeps its own ratio in one without a height. */
export function FileTypePoster({ label, seed, size = "card" }: { label: string; seed: string; size?: PosterSize }) {
  const h = hash(seed);
  const [glow, line, second, deep] = TINTS[(h >>> 9) % TINTS.length];
  const text = dottedType(label);
  return (
    <div
      data-dlposter={size}
      role="img"
      aria-label={text}
      style={{
        background:
          `radial-gradient(75% 85% at 76% 8%,${glow}d9,transparent 72%),` +
          `radial-gradient(60% 55% at 6% 108%,${second}33,transparent 70%),` +
          `linear-gradient(160deg,${deep},#0B0D11)`,
      }}
    >
      <svg viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {MOTIFS[h % MOTIFS.length](line, second, h)}
      </svg>
      <span
        data-dltype
        dir="ltr"
        style={{ "--len": Math.max(text.length, 5) } as React.CSSProperties}
      >
        {text}
      </span>
    </div>
  );
}
