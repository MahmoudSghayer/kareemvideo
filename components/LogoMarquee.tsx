import Image from "next/image";
import { logoStyle } from "@/lib/content/logo-style";
import type { PublicClient } from "@/lib/content/types";

// A group narrower than the screen would show a gap when the loop wraps.
const MIN_PER_GROUP = 10;

function Group({ logos, hidden }: { logos: PublicClient[]; hidden?: boolean }) {
  return (
    <div
      data-marq-group
      aria-hidden={hidden || undefined}
      style={{ display: "flex", alignItems: "center", gap: 60, paddingRight: 60 }}
    >
      {logos.map((l, i) => {
        const known = l.logoWidth && l.logoHeight;
        const width = known ? Math.round((l.marqueeHeight * l.logoWidth!) / l.logoHeight!) : null;
        return (
          <Image
            key={`${l.id}-${i}`}
            src={l.logoUrl}
            alt={hidden ? "" : l.name}
            width={width ?? l.marqueeHeight * 2}
            height={l.marqueeHeight}
            data-marq-logo
            style={{ height: l.marqueeHeight, width: width ?? "auto", ...logoStyle(l.logoStyle, l.logoUrl, 0.46) }}
          />
        );
      })}
    </div>
  );
}

export function LogoMarquee({ logos }: { logos: PublicClient[] }) {
  if (logos.length === 0) return null;
  const copies = Math.ceil(MIN_PER_GROUP / logos.length);
  const group = Array.from({ length: copies }, () => logos).flat();
  return (
    <div data-marq-band>
      <div
        data-marquee
        style={{
          display: "flex",
          width: "max-content",
          animation: `marq ${(36 * group.length) / MIN_PER_GROUP}s linear infinite`,
        }}
      >
        <Group logos={group} />
        <Group logos={group} hidden />
      </div>
    </div>
  );
}
