"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import type { PublicHeroPicture } from "@/lib/content/types";
import builtIn from "@/public/assets/kareem-cut.webp";


/**
 * The owner standing in the page's light: the hero's picture and the dashboard's preview of it.
 * Everything inside is measured against the box's own width, so it looks the same at any size.
 * `picture` null is the built-in cut-out.
 */
export function HeroPortrait({ picture, alt, variant }: { picture: PublicHeroPicture | null; alt: string; variant: "hero" | "preview" }) {
  const light = useId();
  const hero = variant === "hero";
  // On the home page a file that cannot be loaded gives way to the built-in picture. The dashboard says so itself.
  const img = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const url = picture?.url;
  const shown = hero && url === broken ? null : picture;
  const style = shown?.style ?? "cutout";
  // The request may have failed before React was there to hear it.
  useEffect(() => {
    if (hero && url && img.current?.complete && img.current.naturalWidth === 0) setBroken(url);
  }, [hero, url]);
  // In the hero the light arrives with the words. The picture does not wait, so it is painted early.
  const arrives = hero ? { "data-hero-fx": true, style: { opacity: 0 } } : null;

  return (
    <div data-hp={style}>
      <span data-hp-light aria-hidden="true" {...arrives} />
      <svg data-hp-halo viewBox="-100 -100 200 200" aria-hidden="true" {...arrives}>
        <linearGradient id={light} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#FF6A2C" />
          <stop offset=".5" stopColor="#FFB07A" stopOpacity=".35" />
          <stop offset="1" stopColor="#33CFD6" />
        </linearGradient>
        <g data-hp-turn>
          <circle r="96" fill="none" stroke={`url(#${light})`} strokeWidth=".8" />
          <circle r="93.5" fill="none" stroke="#F2EFE8" strokeOpacity=".22" strokeWidth="2.6" strokeDasharray=".35 9.44" />
          <path d="M0 -99.5v7" stroke="#FF6A2C" strokeWidth="1.6" />
        </g>
        {/* a tilted ring: the ellipse is the tilt, the travelling highlight is the turn */}
        <g transform="rotate(-16)">
          <ellipse rx="97" ry="34" fill="none" stroke={`url(#${light})`} strokeOpacity=".55" strokeWidth=".7" />
          <ellipse data-hp-run rx="97" ry="34" fill="none" stroke="#FFE3CF" strokeWidth="1.3" strokeLinecap="round" pathLength="100" strokeDasharray="14 86" />
        </g>
      </svg>
      <div data-hp-photo>
        <Image
          ref={img}
          onError={hero && shown ? () => setBroken(shown.url) : undefined}
          src={shown?.url ?? builtIn}
          alt={alt}
          fill
          priority={hero}
          // `priority` preloads but no longer says how urgent it is (Next 15).
          fetchPriority={hero ? "high" : undefined}
          unoptimized={/^(blob|data):/.test(shown?.url ?? "")}
          sizes={hero ? "(min-width: 1024px) 600px, 72vw" : "420px"}
        />
        {style === "framed" ? <span data-hp-grade aria-hidden="true" /> : null}
      </div>
    </div>
  );
}
