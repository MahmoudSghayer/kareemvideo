"use client";

import { useLang } from "@/providers/LangProvider";
import { Reveal } from "@/components/util/Reveal";
import { SectionTag } from "@/components/util/SectionTag";
import { SplitHeading } from "@/components/util/SplitHeading";
import { Aurora } from "@/components/util/Aurora";
import type { services as serviceList } from "@/lib/skills";

const mono = { fontFamily: "var(--font-mono), monospace" } as const;
const anton = "var(--font-anton), sans-serif";

export function Services({ services }: { services: typeof serviceList }) {
  const { t } = useLang();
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
          {services.map((s) => (
            <Reveal key={s.no} delay={s.rd} data-svc data-spot style={{ padding: "clamp(24px,3vw,38px)" }}>
              <div style={{ ...mono, fontSize: 12, color: "#FF6A2C", marginBottom: 22 }}>{s.no}</div>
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
                {t(s.titleKey)}
              </h3>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: "#9AA0AA" }}>{t(s.bodyKey)}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
