"use client";

import { useEffect } from "react";

// Film grain (SVG turbulence, screen blend ~5%) + inset vignette — fixed above all.
// Ported verbatim from the reference overlay divs.

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

export function Overlays() {
  // Lets CSS pause decorative loops while the tab is in the background.
  useEffect(() => {
    const sync = () => document.documentElement.toggleAttribute("data-hidden", document.hidden);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  return (
    <>
      <div
        aria-hidden="true"
        data-grain
        style={{
          position: "fixed",
          inset: "-50%",
          zIndex: 9990,
          pointerEvents: "none",
          opacity: 0.05,
          mixBlendMode: "screen",
          backgroundImage: GRAIN,
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 9991,
          pointerEvents: "none",
          boxShadow: "inset 0 0 220px 40px rgba(0,0,0,.85)",
        }}
      />
    </>
  );
}
