// The card colour schemes of the original project posters (values from lib/projects.ts).
export const PALETTES = {
  "teal-ember": {
    label: "Teal & Ember",
    bg: "linear-gradient(125deg,#070c11,#0f2028 55%,#1a2a30)",
    grade:
      "radial-gradient(120% 120% at 78% 20%,rgba(51,207,214,.28),transparent 55%),radial-gradient(90% 90% at 10% 95%,rgba(255,106,44,.32),transparent 50%)",
    accent: "#33CFD6",
  },
  steel: {
    label: "Steel",
    bg: "linear-gradient(135deg,#0a0d12,#161b23)",
    grade:
      "radial-gradient(120% 120% at 80% 15%,rgba(160,180,200,.22),transparent 55%),radial-gradient(90% 90% at 15% 100%,rgba(255,140,60,.3),transparent 55%)",
    accent: "#f2a25a",
  },
  ember: {
    label: "Ember",
    bg: "linear-gradient(135deg,#140a06,#2a1509)",
    grade:
      "radial-gradient(120% 120% at 78% 18%,rgba(255,180,80,.3),transparent 55%),radial-gradient(90% 90% at 12% 100%,rgba(210,50,30,.34),transparent 55%)",
    accent: "#ffb765",
  },
  violet: {
    label: "Violet",
    bg: "linear-gradient(160deg,#12071c,#25103a)",
    grade:
      "radial-gradient(120% 120% at 75% 15%,rgba(190,80,255,.32),transparent 55%),radial-gradient(90% 90% at 15% 100%,rgba(255,60,150,.3),transparent 55%)",
    accent: "#d79bff",
  },
  gold: {
    label: "Gold",
    bg: "linear-gradient(160deg,#150d06,#2a1a0a)",
    grade:
      "radial-gradient(120% 120% at 78% 15%,rgba(224,162,74,.32),transparent 55%),radial-gradient(90% 90% at 15% 100%,rgba(120,60,20,.4),transparent 55%)",
    accent: "#e6b46a",
  },
  midnight: {
    label: "Midnight",
    bg: "linear-gradient(160deg,#0a0f16,#141d28)",
    grade:
      "radial-gradient(120% 120% at 76% 15%,rgba(90,150,220,.3),transparent 55%),radial-gradient(90% 90% at 15% 100%,rgba(255,120,50,.28),transparent 55%)",
    accent: "#8fb8e6",
  },
  azure: {
    label: "Azure",
    bg: "linear-gradient(135deg,#05101a,#0a2236)",
    grade:
      "radial-gradient(120% 120% at 80% 15%,rgba(67,199,255,.3),transparent 55%),radial-gradient(90% 90% at 12% 100%,rgba(30,120,200,.34),transparent 55%)",
    accent: "#66cfff",
  },
  aqua: {
    label: "Aqua",
    bg: "linear-gradient(135deg,#04121a,#0a2630)",
    grade:
      "radial-gradient(120% 120% at 78% 15%,rgba(51,207,214,.32),transparent 55%),radial-gradient(90% 90% at 12% 100%,rgba(40,180,160,.3),transparent 55%)",
    accent: "#5fe0e6",
  },
} as const satisfies Record<string, { label: string; bg: string; grade: string; accent: string }>;

export type PaletteKey = keyof typeof PALETTES;

export const PALETTE_KEYS = Object.keys(PALETTES) as PaletteKey[];

export const DEFAULT_PALETTE: PaletteKey = "teal-ember";

export function isPaletteKey(value: unknown): value is PaletteKey {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PALETTES, value);
}
