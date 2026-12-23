"use client";

// Every site string the owner may override, grouped and searchable.
import { useState } from "react";
import { Icon } from "@/components/admin/icons";
import { Badge, Button, Field, Input, Panel, Textarea } from "@/components/admin/ui";
import type { TextCatalogGroup } from "@/lib/content/text-catalog";
import { SaveBar, useSettingsForm, type TabProps } from "./common";
import { cleanOverrides, overrideCount, type Overrides } from "./model";

const same = (value: Overrides) => value;

export function TextsTab({ settings, onDirty, catalog }: TabProps & { catalog: TextCatalogGroup[] }) {
  const state = useSettingsForm("textOverrides", settings.textOverrides, same, cleanOverrides, onDirty);
  const { form, setForm, error } = state;
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<string[]>([]);
  const needle = query.trim().toLowerCase();

  const set = (key: string, lang: "en" | "ar", value: string) => setForm((all) => ({ ...all, [key]: { ...all[key], [lang]: value } }));
  const reset = (key: string) =>
    setForm((all) => {
      const next = { ...all };
      delete next[key];
      return next;
    });

  const groups = catalog
    .map((group) => ({
      ...group,
      shown: needle
        ? group.keys.filter(({ key, en, ar }) => [key, en, ar, form[key]?.en ?? "", form[key]?.ar ?? ""].some((t) => t.toLowerCase().includes(needle)))
        : group.keys,
    }))
    .filter((group) => group.shown.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <Input type="search" icon="search" pill aria-label="Search site texts" placeholder="Search the words on your site" value={query} onChange={(e) => setQuery(e.target.value)} />
      {groups.length === 0 && <p className="m-0 py-8 text-center text-[14px] text-muted">No text matches that.</p>}
      {groups.map((group) => {
        const open = Boolean(needle) || opened.includes(group.group);
        const count = overrideCount(form, group.keys.map((k) => k.key));
        return (
          <Panel key={group.group} data-group={group.group} padded={false} className="!gap-0 px-5 sm:px-7">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpened((list) => (list.includes(group.group) ? list.filter((g) => g !== group.group) : [...list, group.group]))}
              className="flex min-h-16 w-full items-center gap-3 text-left"
            >
              <span className="min-w-0 flex-1 font-anton text-[22px] uppercase text-ink">{group.label}</span>
              {count > 0 && <Badge tone="orange">{count} changed</Badge>}
              <span className="font-mono text-[11px] text-mono">{group.shown.length}</span>
              <Icon name="chevronDown" size={16} className={open ? "rotate-180 text-muted" : "text-muted"} />
            </button>
            {open && (
              <ul className="m-0 list-none p-0">
                {group.shown.map(({ key, en, ar }) => (
                  <li key={key} data-text={key} className="flex flex-col gap-3 border-t border-white/[.07] py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] tracking-[.08em] text-mono">{key}</span>
                      {cleanOverrides(form)[key] && (
                        <Button variant="ghost" size="sm" icon="refresh" onClick={() => reset(key)}>
                          Reset
                        </Button>
                      )}
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <Field label={<span className="whitespace-pre-line">{en}</span>} error={error(`${key}.en`)}>
                        <Textarea rows={1} value={form[key]?.en ?? ""} maxLength={2000} placeholder="Your English" aria-label={`English override for ${key}`} onChange={(e) => set(key, "en", e.target.value)} />
                      </Field>
                      <Field
                        label={
                          <span dir="rtl" lang="ar" className="block whitespace-pre-line">
                            {ar || "—"}
                          </span>
                        }
                        error={error(`${key}.ar`)}
                      >
                        <Textarea rows={1} dir="rtl" lang="ar" value={form[key]?.ar ?? ""} maxLength={2000} placeholder="نصك بالعربية" aria-label={`Arabic override for ${key}`} onChange={(e) => set(key, "ar", e.target.value)} />
                      </Field>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        );
      })}
      <SaveBar state={state} />
    </div>
  );
}
