"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/admin/icons";
import { Button, ErrorNote, Field, IconButton, Input, Textarea, useToast } from "@/components/admin/ui";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import type { Localized, SiteSettings } from "@/lib/content/types";

export interface TabProps {
  settings: SiteSettings;
  onDirty: (dirty: boolean) => void;
}

/**
 * One tab of settings: edited as `form`, saved as `toValue(form)` to PUT settings/<key>.
 * `error(path)` is the server's message for a field, e.g. error("meters.0.name").
 */
export function useSettingsForm<K extends keyof SiteSettings, F>(
  key: K,
  stored: SiteSettings[K],
  toForm: (value: SiteSettings[K]) => F,
  toValue: (form: F) => unknown,
  onDirty: (dirty: boolean) => void,
) {
  const router = useRouter();
  const toast = useToast();
  const [saved, setSaved] = useState(() => toForm(stored));
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const dirty = JSON.stringify(toValue(form)) !== JSON.stringify(toValue(saved));

  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  const save = async () => {
    setBusy(true);
    setFailure(null);
    const sent = form;
    try {
      const { settings } = await api.put<{ settings: SiteSettings }>(`/api/admin/settings/${key}`, { value: toValue(sent) });
      const fresh = toForm(settings[key]);
      setSaved(fresh);
      setForm((now) => (now === sent ? fresh : now));
      toast.success("Saved", "The site shows it from the next visit.");
      router.refresh();
    } catch (cause) {
      if (isApiError(cause)) setFailure(cause);
      toast.error("Not saved", isApiError(cause) ? cause.message : "Something went wrong.");
    }
    setBusy(false);
  };

  const error = (path = "") => failure?.fields?.[path ? `value.${path}` : "value"]?.join(" ");
  const discard = () => {
    setForm(saved);
    setFailure(null);
  };

  return { form, setForm, dirty, busy, save, discard, failure, error };
}

export function SaveBar({
  state,
  children,
}: {
  state: { dirty: boolean; busy: boolean; save: () => void; discard: () => void; failure: ApiError | null };
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      {state.failure && <ErrorNote error={{ message: state.failure.message }} />}
      {children}
      <div
        className={cx(
          "flex flex-wrap items-center justify-end gap-3 rounded-full py-2 pl-5 pr-2",
          state.dirty && "ka-panel sticky bottom-3 z-20",
        )}
      >
        <p aria-live="polite" className="m-0 mr-auto text-[13px] text-[#FFC15C]">
          {state.dirty ? "Unsaved changes" : ""}
        </p>
        {state.dirty && (
          <Button variant="ghost" size="sm" onClick={state.discard} disabled={state.busy}>
            Discard
          </Button>
        )}
        <Button onClick={state.save} loading={state.busy} disabled={!state.dirty}>
          Save changes
        </Button>
      </div>
    </div>
  );
}

/** English and Arabic side by side. Arabic is optional and falls back to English. */
export function Bilingual({
  label,
  value,
  onChange,
  errors,
  maxLength,
  multiline,
}: {
  label: string;
  value: Localized;
  onChange: (value: Localized) => void;
  errors?: { en?: string; ar?: string };
  maxLength: number;
  multiline?: boolean;
}) {
  const Control = multiline ? Textarea : Input;
  return (
    <div className="grid min-w-0 flex-1 gap-3 md:grid-cols-2">
      <Field label={`${label} · English`} error={errors?.en}>
        <Control value={value.en} maxLength={maxLength} onChange={(e: { target: { value: string } }) => onChange({ ...value, en: e.target.value })} />
      </Field>
      <Field label={`${label} · Arabic`} error={errors?.ar}>
        <Control
          dir="rtl"
          lang="ar"
          value={value.ar}
          maxLength={maxLength}
          onChange={(e: { target: { value: string } }) => onChange({ ...value, ar: e.target.value })}
        />
      </Field>
    </div>
  );
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <IconButton icon="trash" tone="danger" variant="solid" label={label} onClick={onClick} />;
}

export function AddButton({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-full border border-dashed border-white/20 text-[14px] font-semibold text-ink transition-colors hover:border-orange-light/60 disabled:opacity-40"
    >
      <Icon name="plus" size={17} className="text-orange-light" />
      {children}
    </button>
  );
}

export const ROW = "flex items-start gap-2 rounded-[24px] bg-gradient-to-r from-white/[.05] via-white/[.02] to-teal/[.06] py-3 pl-1 pr-3";
