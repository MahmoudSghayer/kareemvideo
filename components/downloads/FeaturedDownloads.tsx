"use client";

import "./downloads.css";
import { TransitionLink } from "@/components/transition/TransitionLink";
import { Aurora } from "@/components/util/Aurora";
import { Reveal } from "@/components/util/Reveal";
import { SectionTag } from "@/components/util/SectionTag";
import { SplitHeading } from "@/components/util/SplitHeading";
import { useLang } from "@/providers/LangProvider";
import type { PublicDownloadCard } from "@/lib/content/types";
import { DownloadCard } from "./DownloadCard";

export function FeaturedDownloads({ items }: { items: PublicDownloadCard[] }) {
  const { t, lang } = useLang();
  if (items.length === 0) return null;
  return (
    <section id="downloads" data-dlhome>
      <Aurora warm="12% 40%" cool="90% 65%" />
      <SectionTag num="07" labelKey="dl_sec" />
      <SplitHeading
        key={lang}
        parts={[{ text: t("dl_home_h") }]}
        style={{
          margin: "0 0 clamp(30px,4vw,46px)",
          fontFamily: "var(--font-anton), sans-serif",
          fontWeight: 400,
          fontSize: "clamp(36px,6vw,76px)",
          lineHeight: 0.98,
          textTransform: "uppercase",
          color: "#F2EFE8",
        }}
      />
      <div data-dlgrid>
        {items.slice(0, 3).map((card, i) => (
          <Reveal key={card.id} delay={i * 90}>
            <DownloadCard card={card} headingAs="h3" />
          </Reveal>
        ))}
      </div>
      <Reveal style={{ display: "flex", justifyContent: "center", marginTop: 36 }}>
        <TransitionLink href="/downloads" data-dlghost data-btn data-magnetic>
          {t("dl_browse")} <span data-arrow data-dlarrow data-fwd>→</span>
        </TransitionLink>
      </Reveal>
    </section>
  );
}
