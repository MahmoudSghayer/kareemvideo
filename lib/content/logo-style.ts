import type { LogoStyle } from "./types";

// The built-in logo files are already painted flat light grey (232), so they are drawn as they are:
// a filter would still shift their pixels. It does the same painting to an uploaded file, whatever
// its colours, keeping its transparency.
const BUILT_IN = "/assets/logos/";
const MONO = "brightness(0) invert(.91)";

/** How a client's logo is drawn. `dimmed` is the resting opacity of a matched logo in that place. */
export function logoStyle(style: LogoStyle, url: string | null, dimmed: number) {
  if (style === "original") return { opacity: 1 };
  return url?.startsWith(BUILT_IN) ? { opacity: dimmed } : { opacity: dimmed, filter: MONO };
}
