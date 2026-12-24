"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/admin/icons";
import { Button, ErrorNote, Field, IconButton, Input, Notice, Textarea, useToast } from "@/components/admin/ui";
import { useBottomBar } from "@/components/admin/ui/bottom-bar";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import type { SettingsVersions, VersionedSettings } from "@/lib/content/settings";
import type { Localized, SiteSettings } from "@/lib/content/types";

export interface TabProps {
  settings: SiteSettings;
  /** Which saved state each group of `settings` is; a save names the one it started from. */
  versions: SettingsVersions;
  onDirty: (dirty: boolean) => void;
}

/**
 * One tab of settings: edited as `form`, saved as `toValue(form)` to PUT settings/<key>.
 * `error(path)` is the server's first message for a field, e.g. error("meters.0.name").
 */
export function useSettingsForm<K extends keyof SiteSettings, F>(
  key: K,
  { settings: stored, versions, onDirty }: TabProps,
  toForm: (value: SiteSettings[K]) => F,
  toValue: (form: F) => unknown,
) {
  const router = useRouter();
  const toast = useToast();
  // The version stays beside the value it came with. Taken from refreshed props instead, a stale
  // form would gain a fresh version and undo the other save after all.
  const [{ saved, version }, setLoaded] = useState(() => ({ saved: toForm(stored[key]), version: versions[key] }));
  const [form, setForm] = useState(saved);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const dirty = JSON.stringify(toValue(form)) !== JSON.stringify(toValue(saved));

  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  const save = async () => {
    setBusy(true);
    setFailure(null);
    const sent = form;
    try {
      const next = await api.put<VersionedSettings>(`/api/admin/settings/${key}`, { value: toValue(sent), baseVersion: version });
      const fresh = toForm(next.settings[key]);
      setLoaded({ saved: fresh, version: next.versions[key] });
      setForm((now) => (now === sent ? fresh : now));
      toast.success("Saved", "The site shows it from the next visit.");
      router.refresh();
    } catch (cause) {
      if (isApiError(cause)) setFailure(cause);
      // A conflict has its own notice beside the bar, which a toast would only cover.
      if (!(isApiError(cause) && cause.code === "conflict")) toast.error("Not saved", isApiError(cause) ? cause.message : "Something went wrong.");
    }
    setBusy(false);
  };

  const error = (path = "") => failure?.fields?.[path ? `value.${path}` : "value"]?.[0];
  const discard = () => {
    setForm(saved);
    // A conflict is not over until the latest has been loaded.
    setFailure((now) => (now?.code === "conflict" ? now : null));
  };

  const loadLatest = async () => {
    setLoading(true);
    try {
      const next = await api.get<VersionedSettings>("/api/admin/settings");
      const fresh = toForm(next.settings[key]);
      setLoaded({ saved: fresh, version: next.versions[key] });
      setForm(fresh);
      setFailure(null);
      router.refresh();
    } catch (cause) {
      toast.error("Could not load the latest", isApiError(cause) ? cause.message : "Something went wrong.");
    }
    setLoading(false);
  };

  return { form, setForm, dirty, busy, loading, save, discard, loadLatest, failure, error };
}

export function SaveBar({
  state,
  children,
}: {
  state: { dirty: boolean; /** Not ready to save yet, e.g. a file still on its way. */ blocked?: boolean; busy: boolean; loading: boolean; save: () => void; discard: () => void; loadLatest: () => void; failure: ApiError | null };
  children?: ReactNode;
}) {
  const conflict = state.failure?.code === "conflict";
  const bar = useBottomBar();
  return (
    // A conflict stays in view with the bar: the save that hit it was pressed far above the page's end.
    <div ref={conflict ? bar : undefined} className={cx("flex flex-col gap-3", conflict && "sticky bottom-3 z-20")}>
      {state.failure && conflict ? (
        <div role="alert" className="ka-panel overflow-hidden !rounded-[26px]">
          <Notice
            tone="amber"
            icon="alert"
            title={state.failure.message}
            action={
              <Button variant="secondary" size="sm" icon="refresh" onClick={state.loadLatest} loading={state.loading}>
                Load the latest
              </Button>
            }
          >
            Nothing was saved. Loading the latest replaces the fields here with what is saved, and what you typed here will be lost.
          </Notice>
        </div>
      ) : (
        state.failure && <ErrorNote error={{ message: state.failure.message }} />
      )}
      {children}
      <div
        ref={!conflict && state.dirty ? bar : undefined}
        className={cx(
          "flex flex-wrap items-center justify-end gap-3 rounded-full py-2 pl-5 pr-2",
          state.dirty && cx("ka-panel", !conflict && "sticky bottom-3 z-20"),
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
        <Button onClick={state.save} loading={state.busy} disabled={!state.dirty || state.blocked}>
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
  placeholder,
}: {
  label: string;
  placeholder?: Localized;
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
        <Control value={value.en} placeholder={placeholder?.en} maxLength={maxLength} onChange={(e: { target: { value: string } }) => onChange({ ...value, en: e.target.value })} />
      </Field>
      <Field label={`${label} · Arabic`} error={errors?.ar}>
        <Control
          dir="rtl"
          lang="ar"
          value={value.ar}
          placeholder={placeholder?.ar}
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
