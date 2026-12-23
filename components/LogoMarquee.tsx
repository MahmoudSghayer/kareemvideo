import Image from "next/image";
import type { marqueeLogos } from "@/lib/clients";

type Logo = (typeof marqueeLogos)[number];

// Intrinsic PNG sizes, so each logo reserves its width before it loads.
const SIZES: Record<string, [number, number]> = {
  almutamyz: [398, 555],
  jazorakw: [689, 704],
  makfm: [1704, 612],
  manis: [697, 699],
  masterkey: [676, 681],
  reveera: [917, 637],
  symbol: [376, 465],
  vipgate: [175, 233],
  wans: [773, 483],
  yazan: [747, 225],
};

function Group({ logos, hidden }: { logos: Logo[]; hidden?: boolean }) {
  return (
    <div
      data-marq-group
      aria-hidden={hidden || undefined}
      style={{ display: "flex", alignItems: "center", gap: 60, paddingRight: 60 }}
    >
      {logos.map((l, i) => {
        const [w, h] = SIZES[l.logo] ?? [1, 1];
        const width = Math.round((l.height * w) / h);
        return (
          <Image
            key={`${l.logo}-${i}`}
            src={`/assets/logos/${l.logo}.png`}
            alt={hidden ? "" : l.alt}
            width={width}
            height={l.height}
            data-marq-logo
            style={{ height: l.height, width, opacity: 0.46 }}
          />
        );
      })}
    </div>
  );
}

export function LogoMarquee({ logos }: { logos: Logo[] }) {
  return (
    <div data-marq-band>
      <div
        data-marquee
        style={{ display: "flex", width: "max-content", animation: "marq 36s linear infinite" }}
      >
        <Group logos={logos} />
        <Group logos={logos} hidden />
      </div>
    </div>
  );
}
