"use client";

import Image from "next/image";
import { useOptionalLang } from "@/providers/LangProvider";
import { Reveal } from "@/components/util/Reveal";
import type { LaidOutCard } from "@/lib/content/layout";
import { PALETTES } from "@/lib/content/palettes";
import type { PublicPortfolioItem } from "@/lib/content/types";
import { tieMarks, type I18nKey } from "@/lib/i18n";
import { countText } from "@/lib/reviews";
import { Star } from "./Stars";

export type ProjectCardData = Pick<
  PublicPortfolioItem,
  | "title"
  | "metaLine"
  | "badge"
  | "tags"
  | "palette"
  | "mediaType"
  | "media"
  | "cover"
  | "externalUrl"
  | "isFeatured"
  | "rating"
>;

const mono = { fontFamily: "var(--font-mono), monospace" } as const;
const anton = "var(--font-anton), sans-serif";

/** What a click does: open the viewer, follow the link, or nothing. */
export function cutAction(
  card: Pick<ProjectCardData, "mediaType" | "media" | "externalUrl">
): "view" | "link" | null {
  if (card.mediaType !== "link" && card.media) return "view";
  return card.externalUrl ? "link" : null;
}

const HOSTS: [domain: string, key: I18nKey][] = [
  ["behance.net", "work_watch_behance"],
  ["youtube.com", "work_watch_youtube"],
  ["youtu.be", "work_watch_youtube"],
  ["vimeo.com", "work_watch_vimeo"],
];

export function linkLabelKey(url: string): I18nKey {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {}
  return HOSTS.find(([d]) => host === d || host.endsWith(`.${d}`))?.[1] ?? "work_open_link";
}

function clock(seconds: number) {
  const s = Math.round(seconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(s / 3600);
  return `${hours ? `${hours}:` : ""}${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

function sizesFor(colSpan: 12 | 6 | 4) {
  // The full-width card is tall on phones, so a landscape picture renders wider than the screen.
  if (colSpan === 12) return "(max-width: 720px) 200vw, (max-width: 1400px) 92vw, 1272px";
  const [wide, max] = colSpan === 6 ? ["46vw", "630px"] : ["30vw", "420px"];
  return `(max-width: 720px) 92vw, (max-width: 1400px) ${wide}, ${max}`;
}

const tagChip: React.CSSProperties = {
  padding: "6px 12px",
  background: "rgba(8,9,12,.5)",
  border: "1px solid rgba(255,255,255,.14)",
  borderRadius: 100,
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: ".04em",
  color: "#cfd3da",
};

const oneLine: React.CSSProperties = {
  maxWidth: "76%",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

function chipStyle(badge: boolean, small: boolean): React.CSSProperties {
  if (badge) {
    return {
      ...oneLine,
      padding: "5px 10px",
      background: "rgba(255,106,44,.16)",
      border: "1px solid rgba(255,106,44,.4)",
      borderRadius: 100,
      fontSize: 10,
      fontWeight: 700,
      color: "#ffb98c",
    };
  }
  return {
    ...oneLine,
    padding: small ? "5px 10px" : "6px 12px",
    background: "rgba(8,9,12,.5)",
    border: "1px solid rgba(255,255,255,.14)",
    borderRadius: 100,
    fontSize: small ? 10 : 11,
    fontWeight: 600,
    color: "#cfd3da",
  };
}

function Duration({ seconds }: { seconds: number }) {
  return (
    <span dir="ltr" data-proj-duration style={mono}>
      <span aria-hidden="true">
        <svg width="7" height="8" viewBox="0 0 7 8">
          <path d="M0 0L7 4L0 8Z" fill="#08090C" />
        </svg>
      </span>
      {clock(seconds)}
    </span>
  );
}

export function ProjectCard({
  card,
  preview = false,
  onOpen,
}: {
  card: LaidOutCard<ProjectCardData>;
  /** Dashboard preview: not interactive, no reveal, plain <img> (the URL may be a blob:). */
  preview?: boolean;
  /** Set for cuts that open the viewer. */
  onOpen?: () => void;
}) {
  const { t, lang } = useOptionalLang();
  const { item, variant, colSpan, aspect, revealDelay, indexLabel, showCta } = card;
  const feature = variant === "feature";
  const small = variant === "small";
  const palette = PALETTES[item.palette];

  const action = cutAction(item);
  const link = !preview && action === "link" ? item.externalUrl : null;
  const open = !preview && action === "view" ? onOpen : undefined;

  const cta = !action
    ? null
    : action === "link"
      ? t(linkLabelKey(item.externalUrl ?? ""))
      : t(item.mediaType === "video" ? "work_play" : "work_view");
  const glyph = action === "link" ? "↗" : item.mediaType === "video" ? "▶" : "⤢";

  const picture = item.cover?.url ?? (item.mediaType === "image" ? (item.media?.url ?? null) : null);
  const seconds = item.mediaType === "video" ? item.media?.durationSeconds : null;
  const tags = item.tags.join("\u00a0· ");
  const chip = tieMarks(item.badge || tags);
  const lift = picture ? { textShadow: "0 2px 18px rgba(0,0,0,.55)" } : null;

  const rating = item.rating ? (
    <span data-proj-rating>
      {item.metaLine ? <span aria-hidden="true">{"\u00a0· "}</span> : null}
      <Star lit />
      <bdi>{item.rating.average.toFixed(1)}</bdi>
      <span data-sr>, {countText(t, lang, "rev_count", item.rating.count)}</span>
    </span>
  ) : null;

  const inner = (
    <>
      <div data-proj-plane style={{ background: palette.bg }}>
        {picture ? (
          <div data-proj-pic>
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={picture} alt="" />
            ) : (
              <Image
                src={picture}
                alt=""
                fill
                sizes={sizesFor(colSpan)}
                placeholder={item.cover?.blurDataUrl ? "blur" : "empty"}
                blurDataURL={item.cover?.blurDataUrl ?? undefined}
                style={{ objectFit: "cover" }}
              />
            )}
          </div>
        ) : null}
        <div
          aria-hidden="true"
          data-proj-grade
          style={{
            position: "absolute",
            inset: 0,
            background: palette.grade,
            backgroundSize: "180% 180%",
            opacity: picture ? 0.75 : undefined,
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            background: "repeating-linear-gradient(0deg,transparent 0 2px,rgba(0,0,0,.16) 2px 3px)",
            opacity: 0.5,
          }}
        />
        <div
          aria-hidden="true"
          data-proj-sheen
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            width: "40%",
            background: "linear-gradient(90deg,transparent,rgba(255,255,255,.09),transparent)",
            transform: "translateX(-140%) skewX(-18deg)",
          }}
        />
        {picture ? <div aria-hidden="true" data-proj-scrim /> : null}
        <div aria-hidden="true" data-proj-glare />
      </div>
      <div
        data-proj-content
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: feature
            ? "clamp(22px,3vw,42px)"
            : small
              ? "clamp(18px,2vw,26px)"
              : "clamp(20px,2.4vw,32px)",
          // A lifted layer would otherwise take the clicks meant for the button over it.
          pointerEvents: open ? "none" : undefined,
        }}
      >
        {feature && action ? (
          <div
            aria-hidden="true"
            data-proj-play
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%,-50%)",
              zIndex: 1,
              width: 78,
              height: 78,
              borderRadius: 100,
              border: "1px solid rgba(255,255,255,.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(8,9,12,.32)",
              backdropFilter: "blur(3px)",
            }}
          >
            <span
              style={{
                position: "absolute",
                inset: -1,
                borderRadius: 100,
                border: "1px solid rgba(255,106,44,.55)",
                animation: "pulseRing 2.4s ease-out infinite",
              }}
            />
            {action === "view" && item.mediaType === "image" ? (
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="#F2EFE8" strokeWidth="2">
                <path d="M13 2h7v7M9 20H2v-7M20 2l-7 7M2 20l7-7" />
              </svg>
            ) : (
              <svg width="20" height="23" viewBox="0 0 20 23" fill="none">
                <path d="M1 1.5L19 11.5L1 21.5V1.5Z" fill="#F2EFE8" />
              </svg>
            )}
          </div>
        ) : null}
        {feature ? (
          <>
            <div
              dir="ltr"
              style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 18 }}
            >
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "7px 13px",
                  background: "rgba(8,9,12,.55)",
                  backdropFilter: "blur(6px)",
                  border: "1px solid rgba(255,255,255,.14)",
                  borderRadius: 100,
                  ...mono,
                  fontSize: 11,
                  letterSpacing: ".1em",
                  textTransform: "uppercase",
                  color: "#F2EFE8",
                }}
              >
                <span style={{ color: "#FF6A2C" }}>●</span> FEATURED{"\u00a0· "}
                {tieMarks(item.badge || "SHOWREEL")}
              </span>
              <span style={{ ...mono, fontSize: 11, letterSpacing: ".1em", color: "rgba(242,239,232,.7)" }}>
                {indexLabel}
              </span>
            </div>
            <div>
              {item.tags.length || seconds != null ? (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
                  {item.tags.map((tag, i) => (
                    <span key={`${i}-${tag}`} style={tagChip}>
                      {tieMarks(tag)}
                    </span>
                  ))}
                  {seconds != null ? <Duration seconds={seconds} /> : null}
                </div>
              ) : null}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 20, flexWrap: "wrap" }}>
                <div>
                  {item.metaLine || rating ? (
                    <div style={{ ...mono, fontSize: 12, letterSpacing: ".14em", color: palette.accent, marginBottom: 8, ...lift }}>
                      {item.metaLine ? <bdi>{tieMarks(item.metaLine)}</bdi> : null}
                      {rating}
                    </div>
                  ) : null}
                  <h3
                    style={{
                      margin: 0,
                      fontFamily: anton,
                      fontWeight: 400,
                      fontSize: "clamp(30px,5.4vw,72px)",
                      lineHeight: 0.92,
                      textTransform: "uppercase",
                      overflowWrap: "break-word",
                      color: "#F2EFE8",
                      ...lift,
                    }}
                  >
                    <bdi>{item.title}</bdi>
                  </h3>
                </div>
                {showCta && cta ? (
                  <span
                    data-proj-cta
                    style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, fontWeight: 700, color: "#F2EFE8", opacity: 0.85 }}
                  >
                    {cta}{" "}
                    <span
                      data-arrow={action === "link" ? "out" : undefined}
                      style={{
                        display: "inline-flex",
                        width: 34,
                        height: 34,
                        alignItems: "center",
                        justifyContent: "center",
                        border: "1px solid rgba(255,255,255,.3)",
                        borderRadius: 100,
                      }}
                    >
                      {glyph}
                    </span>
                  </span>
                ) : null}
              </div>
            </div>
          </>
        ) : (
          <>
            <div dir="ltr" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              {chip ? <span style={chipStyle(Boolean(item.badge), small)}>{chip}</span> : <span />}
              <span style={{ ...mono, fontSize: small ? 10 : 11, color: "rgba(242,239,232,.6)", flex: "none" }}>
                {indexLabel}
              </span>
            </div>
            <div>
              {seconds != null ? (
                <div style={{ display: "flex", marginBottom: 12 }}>
                  <Duration seconds={seconds} />
                </div>
              ) : null}
              {item.metaLine || rating ? (
                <div
                  style={{
                    ...mono,
                    fontSize: small ? 10 : 11,
                    letterSpacing: small ? ".12em" : ".14em",
                    color: palette.accent,
                    marginBottom: 6,
                    ...lift,
                  }}
                >
                  {item.metaLine ? <bdi>{tieMarks(item.metaLine)}</bdi> : null}
                  {rating}
                </div>
              ) : null}
              <h3
                style={{
                  margin: showCta && cta ? "0 0 8px" : 0,
                  fontFamily: anton,
                  fontWeight: 400,
                  fontSize: small ? "clamp(22px,2.4vw,32px)" : "clamp(24px,3.2vw,42px)",
                  lineHeight: 0.94,
                  textTransform: "uppercase",
                  overflowWrap: "break-word",
                  color: "#F2EFE8",
                  ...lift,
                }}
              >
                <bdi>{item.title}</bdi>
              </h3>
              {showCta && cta ? (
                <span
                  data-proj-cta
                  style={{ fontSize: 13, fontWeight: 700, color: "#F2EFE8", opacity: 0, transition: "opacity .3s" }}
                >
                  {cta} {glyph}
                </span>
              ) : null}
            </div>
          </>
        )}
      </div>
    </>
  );

  const shell = {
    "data-proj": true,
    "data-proj-variant": variant,
    "data-tilt-inner": true,
    // More than one line of text or chips: the play button moves up to stay clear on phones.
    "data-proj-busy": feature && (seconds != null || item.title.length > 16) ? true : undefined,
  };
  const body = link ? (
    <a {...shell} href={link} target="_blank" rel="noopener" data-cursor="view reel">
      {inner}
    </a>
  ) : (
    <div {...shell} data-cursor={open ? "view reel" : undefined}>
      {inner}
      {open ? (
        <button type="button" data-proj-hit aria-label={`${cta}: ${item.title}`} aria-haspopup="dialog" onClick={open} />
      ) : null}
    </div>
  );

  const cell = {
    "data-proj-cell": true,
    "data-proj-wide": colSpan === 12 || undefined,
    "data-tilt": colSpan === 12 ? "4" : "9",
    style: {
      ["--proj-col" as string]: `span ${colSpan}`,
      ["--proj-aspect" as string]: aspect,
    },
  };

  return preview ? (
    <div {...cell}>{body}</div>
  ) : (
    <Reveal {...cell} delay={revealDelay}>
      {body}
    </Reveal>
  );
}
