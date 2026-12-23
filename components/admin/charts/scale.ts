/** A zero-based integer axis with four equal steps that reaches `max`. */
export function niceAxis(max: number): { top: number; ticks: number[] } {
  const raw = Math.max(1, Math.ceil(max / 4));
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw && Number.isInteger(s)) ?? 10 * power;
  return { top: step * 4, ticks: [0, 1, 2, 3, 4].map((i) => i * step) };
}

/** Monotone cubic path (Fritsch–Carlson): smooth, and never dips below zero between two points. */
export function smoothPath(points: { x: number; y: number }[]): string {
  const n = points.length;
  if (n === 0) return "";
  const p = points as [{ x: number; y: number }, ...{ x: number; y: number }[]];
  const slope = p.slice(1).map((b, i) => (b.y - p[i]!.y) / (b.x - p[i]!.x || 1));
  const tangent = p.map((_, i) => {
    const before = slope[i - 1] ?? slope[i] ?? 0;
    const after = slope[i] ?? before;
    return before * after <= 0 ? 0 : (before + after) / 2;
  });
  slope.forEach((s, i) => {
    if (s === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      return;
    }
    const h = Math.hypot(tangent[i]! / s, tangent[i + 1]! / s);
    if (h > 3) {
      tangent[i] = (3 * tangent[i]!) / h;
      tangent[i + 1] = (3 * tangent[i + 1]!) / h;
    }
  });
  let d = `M${p[0].x} ${p[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const a = p[i]!;
    const b = p[i + 1]!;
    const third = (b.x - a.x) / 3;
    d += `C${a.x + third} ${a.y + tangent[i]! * third} ${b.x - third} ${b.y - tangent[i + 1]! * third} ${b.x} ${b.y}`;
  }
  return d;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-03" -> "3 Dec", without shifting the day into the viewer's time zone. */
export function shortDay(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]}`;
}
