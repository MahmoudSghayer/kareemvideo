import type { ReactNode } from "react";
import Link from "next/link";

const mono = { fontFamily: "var(--font-mono), monospace" } as const;

/**
 * The 404's one look, for both screens that show it. No hooks and no "use client": the root screen
 * draws it on the server, so that the dashboard, which shares that layout, is sent no code for it.
 */
export function MissingView({ h1, h2, p, home, downloads }: Record<"h1" | "h2" | "p" | "home" | "downloads", ReactNode>) {
  return (
    <main
      data-nf
      style={{
        minHeight: "100svh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 22,
        padding: "40px 22px",
        textAlign: "center",
        background:
          "radial-gradient(60% 50% at 18% 90%,rgba(255,106,44,.16),transparent 70%),radial-gradient(50% 45% at 85% 8%,rgba(51,207,214,.14),transparent 70%),#08090C",
      }}
    >
      <div dir="ltr" style={{ ...mono, fontSize: 11, letterSpacing: ".22em", color: "#8A8F98" }}>
        <span style={{ color: "#FF6A2C" }}>●</span> REC &nbsp;·&nbsp; 00:00:04:04
      </div>
      <h1
        style={{
          margin: 0,
          fontFamily: "var(--font-anton), sans-serif",
          fontWeight: 400,
          fontSize: "clamp(56px,13vw,180px)",
          letterSpacing: "-.01em",
          textTransform: "uppercase",
          color: "#F2EFE8",
        }}
      >
        {h1}
        <br />
        <span
          style={{
            background: "linear-gradient(100deg,#FF6A2C,#FFB07A 42%,#33CFD6)",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
          }}
        >
          {h2}
        </span>
      </h1>
      <p style={{ margin: 0, maxWidth: "40ch", fontSize: 16, lineHeight: 1.65, color: "#B6BAC2" }}>
        {p}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 14, marginTop: 10 }}>
        <Link
          href="/"
          data-btn
          style={{
            padding: "15px 28px",
            borderRadius: 100,
            background: "#FF6A2C",
            color: "#08090C",
            fontWeight: 700,
            fontSize: 15,
            boxShadow: "0 10px 40px rgba(255,106,44,.3)",
          }}
        >
          {home}
        </Link>
        <Link
          href="/downloads"
          data-btn
          style={{
            padding: "14px 27px",
            borderRadius: 100,
            border: "1px solid rgba(255,255,255,.18)",
            color: "#F2EFE8",
            fontWeight: 600,
            fontSize: 15,
          }}
        >
          {downloads}
        </Link>
      </div>
    </main>
  );
}
