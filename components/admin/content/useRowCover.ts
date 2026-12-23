"use client";

// Setting a preview image straight from a list: pick or drop a picture on a cut.
import { useRef, useState } from "react";
import { useToast, useUploadLimits } from "@/components/admin/ui";
import { api } from "@/lib/admin/api";
import { acceptFor, toUploadError } from "@/lib/admin/upload-core";
import type { PortfolioItemDTO } from "@/lib/content/types";
import { deleteAssetQuietly, uploadCover } from "./cover";

export function useRowCover(onSaved: (item: PortfolioItemDTO) => void) {
  const limits = useUploadLimits();
  const toast = useToast();
  const [busy, setBusy] = useState<Record<string, number>>({});
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<PortfolioItemDTO | null>(null);
  const running = useRef(new Set<string>());

  const set = async (item: PortfolioItemDTO, file: File) => {
    if (running.current.has(item.id)) return;
    running.current.add(item.id);
    const progress = (value: number) => setBusy((map) => ({ ...map, [item.id]: value }));
    progress(0);
    let assetId: string | null = null;
    try {
      const asset = await uploadCover(file, limits, { onProgress: (p) => progress(p.fraction) });
      assetId = asset.id;
      const { item: saved } = await api.patch<{ item: PortfolioItemDTO }>(`/api/admin/portfolio/${item.id}`, { coverAssetId: asset.id });
      assetId = null;
      onSaved(saved);
      toast.success("Preview image added", item.title);
    } catch (error) {
      if (assetId) void deleteAssetQuietly(assetId);
      toast.error("Could not add the preview image", toUploadError(error).message);
    } finally {
      running.current.delete(item.id);
      setBusy(({ [item.id]: _done, ...rest }) => rest);
    }
  };

  const pick = (item: PortfolioItemDTO) => {
    target.current = item;
    input.current?.click();
  };

  const inputProps = {
    ref: input,
    type: "file",
    accept: acceptFor("cover"),
    className: "sr-only",
    tabIndex: -1,
    "aria-label": "Preview image file",
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (file && target.current) void set(target.current, file);
    },
  } as const;

  return { busy, set, pick, inputProps };
}

export type RowCover = ReturnType<typeof useRowCover>;
