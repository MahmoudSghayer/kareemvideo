// Parts of a whole. Names and values live in the legend beside it, so colour is never the only cue.

export interface DonutSlice {
  label: string;
  value: number;
  color: string;
  display: string;
}

const RADIUS = 84;
const LENGTH = 2 * Math.PI * RADIUS;
const GAP = 3;

export function Donut({ slices, total, caption }: { slices: DonutSlice[]; total: string; caption: string }) {
  const shown = slices.filter((s) => s.value > 0);
  const sum = shown.reduce((a, s) => a + s.value, 0);
  let offset = 0;
  return (
    <div className="relative h-[208px] w-[208px] flex-none self-center">
      <svg
        role="img"
        aria-label={sum ? `${total} ${caption}: ${shown.map((s) => `${s.label} ${s.display}`).join(", ")}` : "Nothing stored yet"}
        width="208"
        height="208"
        viewBox="0 0 208 208"
        fill="none"
      >
        {!sum && <circle cx="104" cy="104" r={RADIUS} stroke="rgba(255,255,255,.07)" strokeWidth="16" />}
        {shown.map((slice) => {
          const length = (slice.value / sum) * LENGTH;
          const at = offset;
          offset += length;
          return (
            <circle
              key={slice.label}
              cx="104"
              cy="104"
              r={RADIUS}
              stroke={slice.color}
              strokeWidth="16"
              strokeDasharray={`${Math.max(1, length - (shown.length > 1 ? GAP : 0))} ${LENGTH}`}
              strokeDashoffset={-at}
              transform="rotate(-90 104 104)"
            >
              <title>{`${slice.label} ${slice.display}`}</title>
            </circle>
          );
        })}
      </svg>
      <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
        <span className="font-anton text-[40px] leading-none text-ink">{total}</span>
        <span className="font-mono text-[11px] uppercase tracking-[.2em] text-mono">{caption}</span>
      </div>
    </div>
  );
}
