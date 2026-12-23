"use client";

// "What visitors see first": the current preview image in a viewfinder, and every way to set it.
// The cut editor and the Videos / Images dialogs both use this.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, Icon, ProgressBar, useUploadLimits } from "@/components/admin/ui";
import { BrokenNote } from "@/components/admin/ui/Broken";
import { cx } from "@/lib/admin/cx";
import type { AssetDTO } from "@/lib/admin/upload";
import { acceptFor, describeAccept, toUploadError } from "@/lib/admin/upload-core";
import type { MediaType, PaletteKey } from "@/lib/content/types";
import { uploadCover } from "./cover";
import { FrameDialog } from "./FrameDialog";
import { paletteBackground } from "./model";

export interface PreviewPickerProps {
  title: string;
  mediaType: MediaType;
  palette: PaletteKey;
  cover: AssetDTO | null;
  /** The cut's own video or image file. */
  media: AssetDTO | null;
  /** The chosen video itself, when it was uploaded on this page: frames need no download. */
  localVideo?: File | null;
  /** An image was uploaded; the caller attaches it. A rejection is shown here. */
  onPicked: (asset: AssetDTO) => void | Promise<void>;
  onRemove: () => void | Promise<void>;
  onBusyChange?: (busy: boolean) => void;
  /** The picture being uploaded, so a preview can show it before it has a URL. */
  onPendingFile?: (file: File | null) => void;
  error?: ReactNode;
}

const CORNERS = [
  "left-3.5 top-3.5 rounded-tl-lg border-l-2 border-t-2",
  "right-3.5 top-3.5 rounded-tr-lg border-r-2 border-t-2",
  "bottom-3.5 left-3.5 rounded-bl-lg border-b-2 border-l-2",
  "bottom-3.5 right-3.5 rounded-br-lg border-b-2 border-r-2",
];

export function PreviewPicker({ title, mediaType, palette, cover, media, localVideo, onPicked, onRemove, onBusyChange, onPendingFile, error }: PreviewPickerProps) {
  const limits = useUploadLimits();
  const input = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const [framing, setFraming] = useState(false);
  const [canPaste, setCanPaste] = useState(false);
  const [ownImage, setOwnImage] = useState(false);
  const busy = progress !== null;

  useEffect(() => setCanPaste(typeof navigator.clipboard?.read === "function"), []);
  useEffect(() => () => controller.current?.abort(), []);
  const busyListener = useRef(onBusyChange);
  busyListener.current = onBusyChange;
  useEffect(() => busyListener.current?.(busy), [busy]);

  // An image cut stands for itself until the owner wants another picture.
  const usesOwnImage = mediaType === "image" && !cover && Boolean(media);
  const shown = cover?.url ?? (usesOwnImage ? media!.url : null);
  const controls = !usesOwnImage || ownImage;

  const send = async (file: File) => {
    setNote("");
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setProgress(0);
    onPendingFile?.(file);
    try {
      const asset = await uploadCover(file, limits, { signal: current.signal, onProgress: (p) => setProgress(p.fraction) });
      await onPicked(asset);
      setOwnImage(false);
    } catch (failure) {
      const known = toUploadError(failure);
      if (known.code !== "aborted") setNote(known.message);
    }
    if (controller.current === current) {
      setProgress(null);
      onPendingFile?.(null);
    }
  };

  const paste = async () => {
    setNote("");
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (!type) continue;
        const blob = await item.getType(type);
        return await send(new File([blob], `pasted.${type.split("/")[1]}`, { type }));
      }
      setNote("There is no image on the clipboard.");
    } catch {
      setNote("The browser blocked the clipboard. Click the picture and press Ctrl+V or Cmd+V.");
    }
  };

  return (
    <>
    <div
      tabIndex={-1}
      className="flex min-w-0 flex-col gap-5 rounded-2xl outline-offset-4"
      onClick={(event) => {
        if (!(event.target as Element).closest("button, input")) event.currentTarget.focus({ preventScroll: true });
      }}
      onPaste={(event) => {
        const files = Array.from(event.clipboardData.files);
        event.preventDefault();
        const image = files.find((file) => file.type.startsWith("image/"));
        if (image) void send(image);
        else setNote("There is no image on the clipboard.");
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files[0];
        if (file) void send(file);
      }}
    >
      <div className={cx("relative aspect-video w-full overflow-hidden rounded-2xl", over && "outline outline-2 outline-orange")} style={{ background: paletteBackground(palette) }}>
        {shown ? (
          <img src={shown} alt={`Preview image of ${title || "this cut"}`} className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-black/40 text-orange-light">
              <Icon name="imagePlus" size={20} />
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[.2em] text-body">Drop preview · {title || "new cut"}</span>
          </div>
        )}
        {CORNERS.map((corner) => (
          <span key={corner} aria-hidden="true" className={cx("pointer-events-none absolute h-6 w-6 border-orange-light/80", corner)} />
        ))}
        {cover && !busy && (
          <Button variant="danger" size="sm" icon="trash" onClick={() => void onRemove()} className="!absolute right-11 top-3 !bg-[#08090C]/80 backdrop-blur hover:!bg-danger">
            Remove
          </Button>
        )}
        {busy && (
          <div className="absolute inset-x-5 bottom-5 flex items-center gap-3 rounded-full bg-black/70 py-2 pl-4 pr-2 backdrop-blur">
            <ProgressBar value={progress} label="Uploading the preview image" />
            <Button variant="ghost" size="sm" onClick={() => controller.current?.abort()}>
              Cancel
            </Button>
          </div>
        )}
      </div>

      {(cover?.broken || (usesOwnImage && media?.broken)) && !busy && <BrokenNote />}

      {controls ? (
        <div className="flex flex-wrap gap-2.5 [&>button]:flex-1">
          <Button icon="upload" onClick={() => input.current?.click()} disabled={busy}>
            {cover ? "Replace image" : "Upload image"}
          </Button>
          {canPaste && (
            <Button variant="secondary" icon="clipboard" onClick={paste} disabled={busy}>
              Paste from clipboard
            </Button>
          )}
          {mediaType === "video" && (
            <Button
              variant="secondary"
              icon="videos"
              onClick={() => setFraming(true)}
              disabled={busy || !media?.url}
              title={media ? undefined : "Upload the video first"}
            >
              Use a frame from the video
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[14px] text-body">The image itself is the preview.</span>
          <Button variant="secondary" icon="imagePlus" onClick={() => setOwnImage(true)}>
            Use a different preview
          </Button>
        </div>
      )}

      <input
        ref={input}
        type="file"
        accept={acceptFor("cover")}
        className="sr-only"
        tabIndex={-1}
        aria-label="Preview image file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void send(file);
        }}
      />
      <p className="m-0 text-center font-mono text-[11px] uppercase leading-relaxed tracking-[.14em] text-mono">
        Shown on the card{mediaType === "video" ? " and as the video poster" : ""} · {describeAccept("cover", limits)}
      </p>
      <p aria-live="polite" className={cx("m-0 text-center text-[13px] text-danger", !note && !error && "sr-only")}>
        {error ?? note}
      </p>

    </div>
      {framing && media?.url && (
        <FrameDialog
          source={localVideo ?? media.url}
          duration={media.durationSeconds}
          onClose={() => setFraming(false)}
          onFrame={(file) => {
            setFraming(false);
            void send(file);
          }}
          onUpload={() => {
            setFraming(false);
            input.current?.click();
          }}
        />
      )}
    </>
  );
}
