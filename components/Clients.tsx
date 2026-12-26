"use client";

import { tieMarks } from "@/lib/i18n";
import Image from "next/image";
import { useLang } from "@/providers/LangProvider";
import { Reveal } from "@/components/util/Reveal";
import { SectionTag } from "@/components/util/SectionTag";
import { SplitHeading } from "@/components/util/SplitHeading";
import { Aurora } from "@/components/util/Aurora";
import { logoStyle } from "@/lib/content/logo-style";
import type { PublicClient } from "@/lib/content/types";

const mono = { fontFamily: "var(--font-mono), monospace" } as const;
const anton = "var(--font-anton), sans-serif";

const cellStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 16,
  padding: "clamp(26px,2.8vw,36px) 18px",
  borderRadius: 18,
};

function CellInner({ c, row }: { c: PublicClient; row: number }) {
  return (
    <>
      <div style={{ height: row, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Image
          src={c.logoUrl}
          alt={c.name}
          width={c.logoWidth ?? 0}
          height={c.logoHeight ?? 0}
          sizes="160px"
          style={{ maxHeight: c.wallHeight, maxWidth: "86%", width: "auto", height: "auto", ...logoStyle(c.logoStyle, c.logoUrl, 0.7) }}
        />
      </div>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: "#F2EFE8" }}>
          <bdi>{tieMarks(c.name)}</bdi>
        </div>
        {c.industry ? (
          <div style={{ ...mono, fontSize: 10.5, letterSpacing: ".08em", color: "#8A8F98", marginTop: 6 }}>
            <bdi>{tieMarks(c.industry)}</bdi>
          </div>
        ) : null}
      </div>
    </>
  );
}

export function Clients({ clients }: { clients: PublicClient[] }) {
  const { t } = useLang();
  const row = Math.max(58, ...clients.map((c) => c.wallHeight));
  return (
    <section
      id="clients"
      style={{
        position: "relative",
        padding: "clamp(80px,12vh,150px) clamp(18px,5vw,64px)",
        maxWidth: 1320,
        margin: "0 auto",
        isolation: "isolate",
      }}
    >
      <Aurora warm="14% 60%" cool="86% 34%" strength={0.7} />
      <SectionTag num="06" labelKey="sec_clients" />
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
          maxWidth: "18ch",
        }}
          parts={[{ text: t("clients_h") }]}
        />

      <div data-clients-grid style={{ display: "grid", gap: "clamp(14px,2vw,22px)" }}>
        {clients.map((c, i) =>
          c.url ? (
            <Reveal
              key={c.id}
              as="a"
              href={c.url}
              target="_blank"
              rel="noopener"
              delay={(i % 3) * 40}
              data-client
              data-spot
              data-cursor="view"
              style={cellStyle}
            >
              <CellInner c={c} row={row} />
            </Reveal>
          ) : (
            <Reveal key={c.id} delay={(i % 3) * 40} data-client data-spot style={cellStyle}>
              <CellInner c={c} row={row} />
            </Reveal>
          )
        )}
      </div>
    </section>
  );
}
