const mono = { fontFamily: "var(--font-mono), monospace" } as const;

/** The "Dropped frame" screen. Self-contained: pages/500.tsx has no global stylesheet. */
export function ErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <main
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
      <div style={{ ...mono, fontSize: 11, letterSpacing: ".22em", color: "#8A8F98" }}>
        <span style={{ color: "#FF6A2C" }}>●</span> REC &nbsp;·&nbsp; PAUSED
      </div>
      <h1
        style={{
          margin: 0,
          fontFamily: "var(--font-anton), sans-serif",
          fontWeight: 400,
          fontSize: "clamp(56px,13vw,180px)",
          lineHeight: 0.9,
          letterSpacing: "-.01em",
          textTransform: "uppercase",
          color: "#F2EFE8",
        }}
      >
        Dropped
        <br />
        <span
          style={{
            background: "linear-gradient(100deg,#FF6A2C,#FFB07A 42%,#33CFD6)",
            WebkitBackgroundClip: "text",
            backgroundClip: "text",
            color: "transparent",
          }}
        >
          frame
        </span>
      </h1>
      <p style={{ margin: 0, maxWidth: "40ch", fontSize: 16, lineHeight: 1.65, color: "#B6BAC2" }}>
        The site will be back in a moment.
      </p>
      <button
        type="button"
        data-btn
        onClick={onRetry}
        style={{
          marginTop: 10,
          padding: "15px 28px",
          border: "none",
          borderRadius: 100,
          background: "#FF6A2C",
          color: "#08090C",
          fontFamily: "inherit",
          fontWeight: 700,
          fontSize: 15,
          cursor: "pointer",
          boxShadow: "0 10px 40px rgba(255,106,44,.3)",
        }}
      >
        Try again
      </button>
    </main>
  );
}
