"use client";

import { tieMarks } from "@/lib/i18n";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { inLang } from "@/components/util/inLang";
import { useLang } from "@/providers/LangProvider";
import { useSmoothScroll } from "@/providers/LenisProvider";
import { cutAction, linkLabelKey } from "./ProjectCard";
import { Reviews } from "./Reviews";
import { Star } from "./Stars";
import { countText } from "@/lib/reviews";
import { PALETTES } from "@/lib/content/palettes";
import type { PublicPortfolioItem } from "@/lib/content/types";
import { hasFinePointer } from "@/lib/motion/env";
import { tc } from "@/lib/timecode";

const SEEK_SECONDS = 5;
const SWIPE_PX = 50;
// Native video controls sit here; a drag on them is a scrub, not a swipe.
const CONTROLS_PX = 70;

const stamp = (seconds: number) => tc(seconds).slice(0, 8);

function Icon({ d, filled }: { d: string; filled?: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

const PLAY = "M8 5l11 7-11 7z";
const PAUSE = "M8 5v14M16 5v14";

function Player({ item, onRatio }: { item: PublicPortfolioItem; onRatio: (ratio: number) => void }) {
  const { t } = useLang();
  const media = item.media!;
  const [custom] = useState(hasFinePointer);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(media.durationSeconds ?? 0);
  const [buffered, setBuffered] = useState(0);

  const toggle = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  };
  const seek = (to: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min(to, video.duration || duration));
    setTime(video.currentTime);
  };

  const readMeta = () => {
    const video = videoRef.current;
    if (!video) return;
    if (Number.isFinite(video.duration)) setDuration(video.duration);
    if (video.videoWidth && video.videoHeight) onRatio(video.videoWidth / video.videoHeight);
  };

  // The metadata can arrive before React attaches its listeners.
  useEffect(() => {
    if ((videoRef.current?.readyState ?? 0) > 0) readMeta();
  });

  useEffect(() => {
    if (!custom) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement;
      const inside = rootRef.current?.contains(target);
      // Letters and spaces belong to whoever is writing.
      if (target.closest("textarea,input:not([type=range])")) return;
      if (e.code === "KeyK" || (e.code === "Space" && !target.closest("a,button,input"))) {
        e.preventDefault();
        toggle();
      } else if (inside && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        const video = videoRef.current;
        if (video) seek(video.currentTime + (e.key === "ArrowLeft" ? -SEEK_SECONDS : SEEK_SECONDS));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const share = (value: number) => `${duration ? Math.min(100, (value / duration) * 100) : 0}%`;

  return (
    <div ref={rootRef} data-lb-player role="group" tabIndex={custom ? 0 : undefined} aria-label={item.title}>
      <video
        ref={videoRef}
        src={media.url}
        poster={item.cover?.url}
        preload="metadata"
        playsInline
        controls={!custom}
        onClick={custom ? toggle : undefined}
        onLoadedMetadata={readMeta}
        onDurationChange={readMeta}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
        onProgress={(e) => {
          const ranges = e.currentTarget.buffered;
          if (ranges.length) setBuffered(ranges.end(ranges.length - 1));
        }}
      />
      {custom ? (
        <>
          {!playing ? (
            <button type="button" data-lb-bigplay tabIndex={-1} aria-hidden="true" onClick={toggle}>
              <Icon d={PLAY} filled />
            </button>
          ) : null}
          <div data-lb-bar dir="ltr">
            <input
              type="range"
              data-lb-scrub
              min={0}
              max={duration || 0}
              step={0.01}
              value={time}
              aria-label={t("work_seek")}
              aria-valuetext={`${stamp(time)} / ${stamp(duration)}`}
              onChange={(e) => seek(Number(e.target.value))}
              style={{ ["--p" as string]: share(time), ["--b" as string]: share(Math.max(buffered, time)) }}
            />
            <div data-lb-controls>
              <button type="button" onClick={toggle} aria-label={t(playing ? "work_pause" : "work_play")}>
                <Icon d={playing ? PAUSE : PLAY} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const video = videoRef.current;
                  if (video) video.muted = !video.muted;
                }}
                aria-label={t(muted ? "work_unmute" : "work_mute")}
              >
                <Icon d={muted ? "M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6" : "M4 9h4l5-4v14l-5-4H4zM17 8.5a5 5 0 010 7"} />
              </button>
              <span data-lb-time>
                <b>{stamp(time)}</b> / {stamp(duration)}
              </span>
              <button
                type="button"
                data-lb-full
                onClick={() => {
                  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                  else rootRef.current?.requestFullscreen?.().catch(() => {});
                }}
                aria-label={t("work_fullscreen")}
              >
                <Icon d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

function Media({ item, onSwipe }: { item: PublicPortfolioItem; onSwipe: (dx: number) => void }) {
  const media = item.media!;
  const width = media.width ?? item.cover?.width;
  const height = media.height ?? item.cover?.height;
  const [ratio, setRatio] = useState(width && height ? width / height : 16 / 9);
  const start = useRef<{ x: number; y: number } | null>(null);

  return (
    <div
      data-lb-frame
      data-tall={ratio < 1 || undefined}
      style={{ ["--ar" as string]: ratio }}
      onTouchStart={(e) => {
        const { clientX: x, clientY: y } = e.touches[0]!;
        const onControls =
          item.mediaType === "video" && y > e.currentTarget.getBoundingClientRect().bottom - CONTROLS_PX;
        start.current = e.touches.length === 1 && !onControls ? { x, y } : null;
      }}
      onTouchEnd={(e) => {
        if (!start.current) return;
        const dx = e.changedTouches[0]!.clientX - start.current.x;
        const dy = e.changedTouches[0]!.clientY - start.current.y;
        start.current = null;
        if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) onSwipe(dx);
      }}
    >
      {item.mediaType === "video" ? (
        <Player item={item} onRatio={setRatio} />
      ) : (
        <Image
          src={media.url}
          alt={item.title}
          fill
          sizes="(max-width: 1040px) 100vw, 1040px"
          placeholder={item.cover?.blurDataUrl ? "blur" : "empty"}
          blurDataURL={item.cover?.blurDataUrl ?? undefined}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth && img.naturalHeight) setRatio(img.naturalWidth / img.naturalHeight);
          }}
          style={{ objectFit: "contain" }}
        />
      )}
    </div>
  );
}

export function Lightbox({
  items,
  slug,
  reviewsOn,
  onStep,
  onClose,
}: {
  items: PublicPortfolioItem[];
  slug: string;
  reviewsOn: boolean;
  onStep: (slug: string) => void;
  onClose: () => void;
}) {
  const { t, lang } = useLang();
  const smooth = useSmoothScroll();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const index = Math.max(0, items.findIndex((i) => i.slug === slug));
  const item = items[index];
  const rtl = lang === "ar";
  // What the viewer has since heard about this cut's ratings, newer than what came with the page.
  const [heard, setHeard] = useState<{ slug: string; enabled: boolean; average: number | null; count: number } | null>(null);
  const live = heard?.slug === slug ? heard : null;
  const rateable = reviewsOn && live?.enabled !== false;
  const rating = live ? (live.average !== null && live.count ? { average: live.average, count: live.count } : null) : item?.rating;

  const jumpToRatings = () => {
    const section = rootRef.current?.querySelector<HTMLElement>("[data-rev]");
    if (!section) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
    section
      .querySelector<HTMLElement>("input[type=radio]:checked, input[type=radio], [data-rev-done]")
      ?.focus({ preventScroll: true });
  };

  const go = (delta: number) => {
    const next = items[(index + delta + items.length) % items.length];
    if (next && next.slug !== slug) onStep(next.slug);
  };

  useEffect(() => {
    const root = rootRef.current;
    if (!root?.parentElement) return;
    const behind = Array.from(root.parentElement.children).filter(
      (el) => el !== root && !el.hasAttribute("inert")
    );
    behind.forEach((el) => el.setAttribute("inert", ""));
    document.body.style.overflow = "hidden";
    document.body.setAttribute("data-lenis-prevent", "");
    smooth?.halt();
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      behind.forEach((el) => el.removeAttribute("inert"));
      document.body.style.overflow = "";
      document.body.removeAttribute("data-lenis-prevent");
    };
  }, [smooth]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    // A new cut replaces the player, which may have held the focus.
    if (!root.contains(document.activeElement)) closeRef.current?.focus({ preventScroll: true });
    root.scrollTop = 0;
  }, [slug]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (e.isComposing) return;
        // With something typed and not sent, the first press only leaves the form.
        const field = e.target as HTMLElement;
        if (field.closest?.("[data-rev-unsent]")) field.blur();
        else onClose();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if ((e.target as Element).closest?.("[data-lb-player], input, textarea")) return;
        e.preventDefault();
        go((e.key === "ArrowRight") !== rtl ? 1 : -1);
      } else if (e.key === "Tab") {
        const stops = Array.from(
          root.querySelectorAll<HTMLElement>("a[href], button, input, textarea, video[controls], [tabindex='0']")
        )
          .filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0)
          // A radio group is one stop, at its chosen member; the arrows move inside it.
          .filter((el, _, all) => {
            if (!(el instanceof HTMLInputElement) || el.type !== "radio") return true;
            const group = all.filter((o): o is HTMLInputElement => o instanceof HTMLInputElement && o.name === el.name);
            return el === (group.find((o) => o.checked) ?? group[0]);
          });
        if (!stops.length) return;
        e.preventDefault();
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const next = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
        stops[next]!.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!item || !item.media || cutAction(item) !== "view") return null;
  const count = (n: number) => String(n).padStart(2, "0");

  return createPortal(
    <div ref={rootRef} data-lb role="dialog" aria-modal="true" aria-labelledby="lb-title" data-lenis-prevent>
      <div data-lb-top>
        <span dir="ltr" data-lb-count>
          <i />
          {count(index + 1)} / {count(items.length)}
        </span>
        <span data-lb-section>{t("work_h")}</span>
        <button ref={closeRef} type="button" data-lb-round data-lb-close onClick={onClose} aria-label={t("work_close")}>
          <Icon d="M6 6l12 12M18 6L6 18" />
        </button>
      </div>

      <div data-lb-stage data-tall={(item.media.height ?? 0) > (item.media.width ?? 0) || undefined}>
        <div data-lb-media>
          <Media key={item.slug} item={item} onSwipe={(dx) => go(dx < 0 !== rtl ? 1 : -1)} />
        </div>
        {items.length > 1 ? (
          <div data-lb-arrows>
            <button type="button" data-lb-round data-lb-prev onClick={() => go(-1)} aria-label={t("work_prev")}>
              <Icon d="M15 5l-7 7 7 7" />
            </button>
            <button type="button" data-lb-round data-lb-next onClick={() => go(1)} aria-label={t("work_next")}>
              <Icon d="M9 5l7 7-7 7" />
            </button>
          </div>
        ) : null}
        <div data-lb-info>
          <div>
            {item.metaLine || rateable ? (
              <div data-lb-meta style={{ color: PALETTES[item.palette].accent }}>
                {item.metaLine ? <bdi>{tieMarks(item.metaLine)}</bdi> : null}
                {rateable ? (
                  <button type="button" data-lb-rate onClick={jumpToRatings}>
                    <Star lit={Boolean(rating)} />
                    {rating ? (
                      <>
                        <bdi>{rating.average.toFixed(1)}</bdi>
                        <span data-sr>, {countText(t, lang, "rev_count", rating.count)}. </span>
                        <span aria-hidden="true">·</span>
                      </>
                    ) : null}
                    <span>{t("rev_jump")}</span>
                    <span aria-hidden="true">↓</span>
                  </button>
                ) : null}
              </div>
            ) : null}
            <h2 id="lb-title">{inLang(item.title, lang)}</h2>
            {item.tags.length ? (
              <ul data-lb-tags>
                {item.tags.map((tag, i) => (
                  <li key={`${i}-${tag}`}>{tieMarks(tag)}</li>
                ))}
              </ul>
            ) : null}
          </div>
          {item.description || item.externalUrl ? (
            <div>
              {item.description ? (
                <p data-lb-desc>{inLang(item.description, lang)}</p>
              ) : null}
              {item.externalUrl ? (
                <a data-lb-link href={item.externalUrl} target="_blank" rel="noopener">
                  {t(linkLabelKey(item.externalUrl))} ↗
                </a>
              ) : null}
            </div>
          ) : null}
          {reviewsOn ? (
            <Reviews key={item.slug} slug={item.slug} onData={(data) => setHeard({ slug: item.slug, ...data })} />
          ) : null}
        </div>
      </div>
    </div>,
    document.getElementById("site") ?? document.body
  );
}
