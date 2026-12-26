"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader, Tabs, useSessionUploads, useUnsavedChangesGuard } from "@/components/admin/ui";
import type { SettingsVersions } from "@/lib/content/settings";
import type { TextCatalogGroup } from "@/lib/content/text-catalog";
import type { SiteSettings } from "@/lib/content/types";
import type { TabProps } from "./common";
import { AboutTab } from "./AboutTab";
import { ContactTab, GeneralTab, NumbersTab } from "./GeneralTabs";
import { GradeTab } from "./GradeTab";
import { HeroTab } from "./HeroTab";
import { CraftsTab, ExperienceTab, SkillsTab } from "./ListTabs";
import { TextsTab } from "./TextsTab";

const TABS = [
  { id: "general", label: "General" },
  { id: "hero", label: "Hero" },
  { id: "about", label: "About" },
  { id: "grade", label: "Two moods" },
  { id: "contact", label: "Contact & social" },
  { id: "numbers", label: "Numbers" },
  { id: "skills", label: "Skills" },
  { id: "crafts", label: "Crafts" },
  { id: "experience", label: "Experience" },
  { id: "texts", label: "Site texts" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function SettingsScreen({
  settings,
  versions,
  catalog,
  initialTab,
}: {
  settings: SiteSettings;
  versions: SettingsVersions;
  catalog: TextCatalogGroup[];
  /** From `?tab=`; anything unknown opens General. */
  initialTab?: string;
}) {
  const first = TABS.find((tab) => tab.id === initialTab)?.id ?? "general";
  const [current, setCurrent] = useState<TabId>(first);
  // A tab is built on first visit (text boxes size themselves only when visible) and then kept.
  const [visited, setVisited] = useState<TabId[]>([first]);
  const [dirty, setDirty] = useState<Partial<Record<TabId, boolean>>>({});
  // Files uploaded and not yet saved, deleted when the owner leaves without saving.
  const uploads = useSessionUploads();
  useUnsavedChangesGuard(Object.values(dirty).some(Boolean), { onDiscard: () => uploads.discardAll() });
  useEffect(() => () => void uploads.discardAll(), [uploads]);

  const report = useMemo(
    () =>
      Object.fromEntries(
        TABS.map(({ id }) => [id, (value: boolean) => setDirty((d) => (Boolean(d[id]) === value ? d : { ...d, [id]: value }))]),
      ) as Record<TabId, (value: boolean) => void>,
    [],
  );
  const open = useCallback((id: string) => {
    setCurrent(id as TabId);
    setVisited((list) => (list.includes(id as TabId) ? list : [...list, id as TabId]));
  }, []);

  const content = (id: TabId) => {
    const props: TabProps = { settings, versions, onDirty: report[id] };
    switch (id) {
      case "general":
        return <GeneralTab {...props} />;
      case "hero":
        return <HeroTab onDirty={report.hero} uploads={uploads} />;
      case "about":
        return <AboutTab onDirty={report.about} uploads={uploads} />;
      case "grade":
        return <GradeTab onDirty={report.grade} uploads={uploads} />;
      case "contact":
        return <ContactTab {...props} />;
      case "numbers":
        return <NumbersTab {...props} />;
      case "skills":
        return <SkillsTab {...props} />;
      case "crafts":
        return <CraftsTab {...props} />;
      case "experience":
        return <ExperienceTab {...props} />;
      case "texts":
        return <TextsTab {...props} catalog={catalog} />;
    }
  };

  return (
    <>
      <PageHeader number="09" eyebrow="System" title="Site settings" description="The words, numbers and links on your site. Each tab saves on its own." />
      <Tabs
        label="Settings"
        value={current}
        onChange={open}
        tabs={TABS.map(({ id, label }) => ({
          id,
          label: (
            <span className="flex items-center gap-2 whitespace-nowrap">
              {label}
              {dirty[id] && <span role="img" aria-label="unsaved changes" className="h-1.5 w-1.5 rounded-full bg-[#FFC15C]" />}
            </span>
          ),
          content: visited.includes(id) ? content(id) : null,
        }))}
      />
    </>
  );
}
