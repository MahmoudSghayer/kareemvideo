"use client";

import { localized } from "@/components/util/inLang";
import { useLang } from "@/providers/LangProvider";
import { Reveal } from "@/components/util/Reveal";
import { SectionTag } from "@/components/util/SectionTag";
import { SplitHeading } from "@/components/util/SplitHeading";
import { Aurora } from "@/components/util/Aurora";
import type { PublicService } from "@/lib/content/types";

const anton = "var(--font-anton), sans-serif";

export function Services({ services }: { services: PublicService[] }) {
  const { t, lang } = useLang();
  return (
    <section id="services" data-band>
      <Aurora warm="78% 18%" cool="16% 78%" />
      <div data-svc-wrap>
        <SectionTag num="05" labelKey="sec_services" />
        <SplitHeading
          style={{
            margin: "0 0 56px",
            fontFamily: anton,
            fontWeight: 400,
            fontSize: "clamp(34px,6vw,84px)",
            lineHeight: 0.95,
            letterSpacing: "-.01em",
            textTransform: "uppercase",
            color: "#F2EFE8",
          }}
          parts={[{ text: t("services_h") }]}
        />

        <div data-services-grid>
          {services.map((s, i) => (
            <Reveal key={s.id} delay={(i % 3) * 40} data-svc data-spot>
              <div data-svc-num>S{String(i + 1).padStart(2, "0")}</div>
              <h3>
                {localized(lang, s.title.en, s.title.ar)}
              </h3>
              <p>{localized(lang, s.description.en, s.description.ar)}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
