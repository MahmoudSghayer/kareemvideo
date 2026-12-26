"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { PublicPicture } from "@/lib/content/types";
import portrait from "@/public/assets/kareem.webp";

const mono = { fontFamily: "var(--font-mono), monospace" } as const;

/**
 * The About section's framed picture: the home page's and the dashboard's preview of it.
 * `picture` null is the built-in one.
 */
export function AboutPortrait({ picture, preview }: { picture: PublicPicture | null; preview?: boolean }) {
  // On the home page a file that cannot be loaded gives way to the built-in picture. The dashboard says so itself.
  const img = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const url = picture?.url;
  const shown = !preview && url === broken ? null : picture;
  // The request may have failed before React was there to hear it.
  useEffect(() => {
    if (!preview && url && img.current?.complete && img.current.naturalWidth === 0) setBroken(url);
  }, [preview, url]);

  return (
    <div
      data-tilt="8"
      style={{
        position: "relative",
        borderRadius: 20,
        overflow: "hidden",
        border: "1px solid rgba(255,255,255,.1)",
        aspectRatio: "4 / 5",
        background: "#111",
      }}
    >
      <div data-portrait data-parallax="0.05" data-parallax-max="26">
        <Image
          key={shown?.url ?? "built-in"}
          ref={img}
          onError={!preview && shown ? () => setBroken(shown.url) : undefined}
          src={shown?.url ?? portrait}
          alt="Kareem Anis, video editor"
          fill
          placeholder={shown ? "empty" : "blur"}
          sizes={preview ? "420px" : "(max-width: 900px) 90vw, (max-width: 1320px) 41vw, 540px"}
          style={{
            objectFit: "cover",
            objectPosition: "50% 20%",
            filter: "contrast(1.08) saturate(1.05)",
          }}
        />
      </div>
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background: "linear-gradient(180deg,transparent 40%,rgba(8,9,12,.7))",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(115deg,rgba(255,106,44,.12),transparent 45%,rgba(51,207,214,.14))",
          mixBlendMode: "overlay",
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          background: "repeating-linear-gradient(0deg,transparent 0 3px,rgba(0,0,0,.14) 3px 4px)",
          opacity: 0.5,
        }}
      />
      <div
        dir="ltr"
        style={{
          position: "absolute",
          top: 14,
          left: 14,
          right: 14,
          display: "flex",
          justifyContent: "space-between",
          ...mono,
          fontSize: 10,
          letterSpacing: ".14em",
          color: "rgba(242,239,232,.85)",
        }}
      >
        <span>
          <span style={{ color: "#FF6A2C" }}>●</span> A-CAM
        </span>
        <span>50mm · f1.8</span>
      </div>
      <div
        dir="ltr"
        style={{
          position: "absolute",
          bottom: 16,
          left: 16,
          ...mono,
          fontSize: 10,
          letterSpacing: ".14em",
          color: "rgba(242,239,232,.85)",
        }}
      >
        CAIRO, EG · 30.04°N
      </div>
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          width: 64,
          height: 64,
          transform: "translate(-50%,-50%)",
          border: "1px solid rgba(255,255,255,.35)",
        }}
      />
    </div>
  );
}
