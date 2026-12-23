"use client";

import { useLang } from "@/providers/LangProvider";
import { Reveal } from "@/components/util/Reveal";
import { SectionTag } from "@/components/util/SectionTag";
import { SplitHeading } from "@/components/util/SplitHeading";
import { Aurora } from "@/components/util/Aurora";
import type { PublicService } from "@/lib/content/types";

const mono = { fontFamily: "var(--font-mono), monospace" } as const;
const anton = "var(--font-anton), sans-serif";

export function Services({ services }: { services: PublicService[] }) {
  const { t, lang } = useLang();
  return (
    <section
      id="services"
      style={{
        position: "relative",
        padding: "clamp(80px,12vh,150px) clamp(18px,5vw,64px)",
        isolation: "isolate",
      }}
      data-band
    >
      <Aurora warm="78% 18%" cool="16% 78%" />
      <div style={{ maxWidth: 1320, margin: "0 auto" }}>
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

        <div data-services-grid style={{ display: "grid", gap: 14 }}>
          {services.map((s, i) => (
            <Reveal key={s.id} delay={(i % 3) * 40} data-svc data-spot style={{ padding: "clamp(24px,3vw,38px)" }}>
              <div style={{ ...mono, fontSize: 12, color: "#FF6A2C", marginBottom: 22 }}>S{String(i + 1).padStart(2, "0")}</div>
              <h3
                style={{
                  margin: "0 0 10px",
                  fontFamily: anton,
                  fontWeight: 400,
                  fontSize: "clamp(20px,2.3vw,28px)",
                  textTransform: "uppercase",
                  color: "#F2EFE8",
                }}
              >
                {(lang === "ar" && s.title.ar) || s.title.en}
              </h3>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: "#9AA0AA" }}>{(lang === "ar" && s.description.ar) || s.description.en}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
