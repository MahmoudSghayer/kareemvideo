"use client";

// What the tabs of plain picture slots (About, Two moods) share: the form, saving and the save bar.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useToast, type SessionUploads } from "@/components/admin/ui";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import { prepareForUpload } from "@/lib/admin/image-prep";
import { UploadError } from "@/lib/admin/upload-core";
import type { AssetDTO } from "@/lib/storage/assets";
import type { UploadPurpose } from "@/lib/storage/file-rules";

/** Without its size the server would refuse a file at Save, so say so as it is chosen. */
export const preparePicture = (purpose: UploadPurpose) => async (file: File) => {
  try {
    (await createImageBitmap(file)).close();
  } catch {
    throw new UploadError("invalid_file", "This browser cannot open that picture. Save it as a PNG or JPG and choose it again.", false);
  }
  return prepareForUpload(file, purpose);
};

export function useSlotEditor<Answer, Saved extends { updatedAt: string | null }, Form>({
  path,
  read,
  initial,
  toForm,
  choice,
  assets,
  onDirty,
  uploads,
}: {
  path: string;
  read: (answer: Answer) => Saved;
  initial: Saved;
  toForm: (saved: Saved) => Form;
  /** The ids the form would leave in its slots: the body of the PUT, but for `baseUpdatedAt`. */
  choice: (form: Form) => object;
  assets: (form: Form) => (AssetDTO | null)[];
  onDirty: (dirty: boolean) => void;
  uploads: SessionUploads;
}) {
  const router = useRouter();
  const toast = useToast();
  // The state it was saved as stays beside the value, as in the other tabs' `version`.
  const [{ saved, base }, setLoaded] = useState(() => ({ saved: toForm(initial), base: initial.updatedAt }));
  const [form, setForm] = useState(saved);
  const [busy, setBusyFields] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  // A new key drops the upload fields together with a file still on its way.
  const [field, setField] = useState(0);
  const uploading = Object.values(busy).some(Boolean);
  const dirty = uploading || JSON.stringify(choice(form)) !== JSON.stringify(choice(saved));
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  const save = async () => {
    setSaving(true);
    setFailure(null);
    const sent = form;
    try {
      const stored = read(await api.put<Answer>(path, { ...choice(sent), baseUpdatedAt: base }));
      const fresh = toForm(stored);
      for (const asset of assets(fresh)) if (asset) uploads.release(asset.id);
      setLoaded({ saved: fresh, base: stored.updatedAt });
      setForm((now) => (now === sent ? fresh : now));
      toast.success("Saved", "The site shows it from the next visit.");
      router.refresh();
    } catch (cause) {
      if (isApiError(cause)) setFailure(cause);
      // A conflict has its own notice beside the bar, which a toast would only cover.
      if (!(isApiError(cause) && cause.code === "conflict")) toast.error("Not saved", isApiError(cause) ? cause.message : "Something went wrong.");
    }
    setSaving(false);
  };

  /** Drops what was uploaded and not saved, and shows `next`. */
  const reset = (next: Form) => {
    void uploads.discardAll();
    setForm(next);
    setBusyFields({});
    setField((n) => n + 1);
  };

  const discard = () => {
    reset(saved);
    // A conflict is not over until the latest has been loaded.
    setFailure((now) => (now?.code === "conflict" ? now : null));
  };

  const loadLatest = async () => {
    setLoading(true);
    try {
      const stored = read(await api.get<Answer>(path));
      const fresh = toForm(stored);
      setLoaded({ saved: fresh, base: stored.updatedAt });
      reset(fresh);
      setFailure(null);
      router.refresh();
    } catch (cause) {
      toast.error("Could not load the latest", isApiError(cause) ? cause.message : "Something went wrong.");
    }
    setLoading(false);
  };

  return {
    form,
    setForm,
    field,
    setBusy: (key: string, value: boolean) => setBusyFields((now) => ({ ...now, [key]: value })),
    failure,
    setFailure,
    bar: { dirty, blocked: uploading, busy: saving, loading, save, discard, loadLatest, failure },
  };
}
