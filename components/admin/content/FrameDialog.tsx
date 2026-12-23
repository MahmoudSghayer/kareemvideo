"use client";

// Scrub through the video and keep one frame as the preview image.

import { useEffect, useRef, useState } from "react";
import { Button, Dialog, IconButton, Skeleton } from "@/components/admin/ui";
import { frameFile } from "./cover";
import { timecode } from "./model";

const FRAME = 1 / 30;

export function FrameDialog({
  source,
  duration,
  onClose,
  onFrame,
  onUpload,
}: {
  source: File | string;
  duration: number | null;
  onClose: () => void;
  onFrame: (file: File) => void;
  onUpload: () => void;
}) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [length, setLength] = useState(duration ?? 0);
  const [time, setTime] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    if (typeof source === "string") {
      // A separate cache entry: a copy loaded elsewhere without CORS could not be drawn.
      setUrl(`${source}${source.includes("?") ? "&" : "?"}frame=1`);
      return;
    }
    const local = URL.createObjectURL(source);
    setUrl(local);
    return () => URL.revokeObjectURL(local);
  }, [source]);

  const seek = (to: number) => {
    const at = Math.max(0, Math.min(to, Math.max(0, length - 0.05)));
    setTime(at);
    if (video.current) video.current.currentTime = at;
  };

  const capture = () => {
    const el = video.current;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const refuse = () => setFailed("This browser cannot read a frame from that video.");
    if (!el || !context || !el.videoWidth) return refuse();
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    try {
      context.drawImage(el, 0, 0);
      canvas.toBlob((blob) => (blob ? onFrame(frameFile(blob)) : refuse()), "image/jpeg", 0.92);
    } catch {
      refuse();
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title="Pick a frame"
      description="Scrub to the moment that should represent this cut."
      footer={
        failed ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            <Button icon="upload" onClick={onUpload}>
              Upload image
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button icon="check" onClick={capture} disabled={!ready}>
              Use this frame
            </Button>
          </>
        )
      }
    >
      {failed && (
        <p role="alert" className="m-0 rounded-2xl bg-danger/[.1] px-4 py-3 text-[14px] text-ink">
          {failed}
        </p>
      )}
      <div className="relative aspect-video w-full flex-none overflow-hidden rounded-2xl bg-black">
        {!ready && !failed && <Skeleton className="absolute inset-0 h-full w-full" />}
        {url && (
          <video
            // Must be set before src, or the frame taints the canvas.
            crossOrigin="anonymous"
            ref={video}
            src={url}
            muted
            playsInline
            preload="auto"
            className="relative h-full w-full object-contain"
            onLoadedData={(event) => {
              const total = event.currentTarget.duration;
              if (Number.isFinite(total)) setLength(total);
              setReady(true);
            }}
            onError={() => setFailed("This browser cannot play that video, so no frame can be taken from it.")}
          />
        )}
      </div>
      <div className="flex items-center gap-2">
        <IconButton icon="arrowLeft" variant="solid" label="Back one frame" onClick={() => seek(time - FRAME)} disabled={!ready} />
        <input
          type="range"
          min={0}
          max={length || 0}
          step={FRAME}
          value={time}
          disabled={!ready}
          onChange={(event) => seek(Number(event.target.value))}
          aria-label="Position in the video"
          aria-valuetext={timecode(time)}
          className="h-11 min-w-0 flex-1 accent-[#FF6A2C]"
        />
        <IconButton icon="arrowRight" variant="solid" label="Forward one frame" onClick={() => seek(time + FRAME)} disabled={!ready} />
      </div>
      <p className="m-0 text-center font-mono text-[13px] tracking-[.14em] text-orange-light">
        {timecode(time)} <span className="text-mono">/ {timecode(length)}</span>
      </p>
    </Dialog>
  );
}
