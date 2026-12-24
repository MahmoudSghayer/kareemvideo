"use client";

// Skills, crafts and the experience timeline: lists that are added to, removed from and dragged.
import { Field, IconButton, Input, Panel, SegmentedControl, Select, SortableList, TagInput } from "@/components/admin/ui";
import type { SiteSettings } from "@/lib/content/types";
import { AddButton, Bilingual, RemoveButton, ROW, SaveBar, useSettingsForm, type TabProps } from "./common";
import { fromSceneForm, keyed, newId, reorderBy, toSceneForm, unkeyed, withLayout, type Keyed, type SceneForm } from "./model";

type Meter = Keyed<SiteSettings["skills"]["meters"][number]>;

const toSkills = (skills: SiteSettings["skills"]) => ({ meters: keyed(skills.meters, "meter"), aiTools: skills.aiTools });
const fromSkills = (form: ReturnType<typeof toSkills>) => ({ meters: unkeyed(form.meters), aiTools: form.aiTools });

export function SkillsTab(props: TabProps) {
  const state = useSettingsForm("skills", props, toSkills, fromSkills);
  const { form, setForm, error } = state;
  const setMeters = (change: (meters: Meter[]) => Meter[]) => setForm((f) => ({ ...f, meters: change(f.meters) }));
  const patch = (id: string, change: Partial<Meter>) => setMeters((list) => list.map((m) => (m.id === id ? { ...m, ...change } : m)));
  return (
    <div className="flex flex-col gap-6">
      <Panel eyebrow="Up to 12" title="Skill meters">
        <SortableList
          items={form.meters}
          getLabel={(m) => m.name || "new skill"}
          onReorder={(ids) => setMeters((list) => reorderBy(list, ids))}
          className="flex flex-col gap-3"
          renderItem={(meter, { handle }) => {
            const at = form.meters.findIndex((m) => m.id === meter.id);
            return (
              <div data-meter="" className={ROW}>
                {handle}
                <div className="grid min-w-0 flex-1 gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] md:items-end">
                  <Field label="Skill" error={error(`meters.${at}.name`)}>
                    <Input value={meter.name} maxLength={60} onChange={(e) => patch(meter.id, { name: e.target.value })} />
                  </Field>
                  <Field label={`Level · ${meter.value}%`} error={error(`meters.${at}.value`)}>
                    <Input type="range" min={0} max={100} value={meter.value} onChange={(e) => patch(meter.id, { value: Number(e.target.value) })} className="!px-3 accent-[#FF6A2C]" />
                  </Field>
                  <SegmentedControl
                    label={`Colour of ${meter.name}`}
                    value={meter.tone}
                    onChange={(tone) => patch(meter.id, { tone })}
                    options={[
                      { value: "orange", label: "Orange" },
                      { value: "teal", label: "Teal" },
                    ]}
                  />
                </div>
                <RemoveButton label={`Remove ${meter.name || "skill"}`} onClick={() => setMeters((list) => list.filter((m) => m.id !== meter.id))} />
              </div>
            );
          }}
        />
        <AddButton disabled={form.meters.length >= 12} onClick={() => setMeters((list) => [...list, { id: newId(), name: "", value: 80, tone: "orange" }])}>
          Add a skill
        </AddButton>
      </Panel>
      <Panel eyebrow="Chips under the meters" title="AI tools">
        <Field label="Tools" group error={error("aiTools")} hint="Press Enter to add one.">
          <TagInput value={form.aiTools} onChange={(aiTools) => setForm((f) => ({ ...f, aiTools }))} maxTags={30} maxLength={40} placeholder="Add a tool" />
        </Field>
      </Panel>
      <SaveBar state={state} />
    </div>
  );
}

const toCrafts = (crafts: SiteSettings["crafts"]) => keyed(crafts, "craft");

export function CraftsTab(props: TabProps) {
  const state = useSettingsForm("crafts", props, toCrafts, unkeyed);
  const { form, setForm, error } = state;
  return (
    <div className="flex flex-col gap-6">
      <Panel eyebrow="Up to 30" title="Craft chips">
        <SortableList
          items={form}
          getLabel={(c) => c.en || "new craft"}
          onReorder={(ids) => setForm((list) => reorderBy(list, ids))}
          className="flex flex-col gap-3"
          renderItem={(craft, { handle }) => {
            const at = form.findIndex((c) => c.id === craft.id);
            return (
              <div data-craft="" className={ROW}>
                {handle}
                <Bilingual
                  label="Craft"
                  value={craft}
                  maxLength={80}
                  errors={{ en: error(`${at}.en`), ar: error(`${at}.ar`) }}
                  onChange={(next) => setForm((list) => list.map((c) => (c.id === craft.id ? { ...c, ...next } : c)))}
                />
                <RemoveButton label={`Remove ${craft.en || "craft"}`} onClick={() => setForm((list) => list.filter((c) => c.id !== craft.id))} />
              </div>
            );
          }}
        />
        <AddButton disabled={form.length >= 30} onClick={() => setForm((list) => [...list, { id: newId(), en: "", ar: "" }])}>
          Add a craft
        </AddButton>
      </Panel>
      <SaveBar state={state} />
    </div>
  );
}

const toScenes = (experience: SiteSettings["experience"]) => experience.scenes.map(toSceneForm);
const fromScenes = (scenes: SceneForm[]) => ({ scenes: scenes.map(fromSceneForm) });

export function ExperienceTab(props: TabProps) {
  const state = useSettingsForm("experience", props, toScenes, fromScenes);
  const { form, setForm, error } = state;
  const patch = (id: string, change: (scene: SceneForm) => SceneForm) => setForm((list) => list.map((s) => (s.id === id ? change(s) : s)));
  const add = () =>
    setForm((list) => [
      ...list,
      {
        id: `scene-${Date.now().toString(36)}`,
        period: "",
        tone: "orange",
        layout: "bullets",
        title: { en: "", ar: "" },
        subtitle: { en: "", ar: "" },
        body: [{ id: newId(), en: "", ar: "" }],
      },
    ]);
  return (
    <div className="flex flex-col gap-6">
      <SortableList
        items={form}
        getLabel={(s) => s.title.en || "new scene"}
        onReorder={(ids) => setForm((list) => reorderBy(list, ids))}
        className="flex flex-col gap-5"
        renderItem={(scene, { handle, index }) => {
          const at = `scenes.${index}`;
          const paragraph = scene.layout === "paragraph";
          return (
            <Panel data-scene={scene.id} className="!gap-4">
              <div className="flex items-center gap-2">
                {handle}
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-mono text-[11px] uppercase tracking-[.2em] text-mono">Scene {String(index + 1).padStart(2, "0")}</span>
                  <span className="truncate font-anton text-[22px] uppercase leading-none text-ink">{scene.title.en || "Untitled"}</span>
                </span>
                <RemoveButton label={`Remove scene ${scene.title.en || index + 1}`} onClick={() => setForm((list) => list.filter((s) => s.id !== scene.id))} />
              </div>
              <Bilingual
                label="Period"
                value={{ en: scene.period, ar: scene.periodAr ?? "" }}
                maxLength={40}
                placeholder={{ en: "2024 — PRESENT", ar: "2024 — الآن" }}
                errors={{ en: error(`${at}.period`), ar: error(`${at}.periodAr`) }}
                onChange={({ en, ar }) => patch(scene.id, (s) => ({ ...s, period: en, periodAr: ar }))}
              />
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="Colour">
                  <Select
                    value={scene.tone}
                    onChange={(e) => patch(scene.id, (s) => ({ ...s, tone: e.target.value as SceneForm["tone"] }))}
                    options={[
                      { value: "orange", label: "Orange" },
                      { value: "teal", label: "Teal" },
                      { value: "grey", label: "Grey" },
                    ]}
                  />
                </Field>
                <Field label="Layout" error={error(`${at}.body`)}>
                  <Select
                    value={scene.layout}
                    onChange={(e) => patch(scene.id, (s) => withLayout(s, e.target.value as SceneForm["layout"]))}
                    options={[
                      { value: "bullets", label: "Bullet points" },
                      { value: "paragraph", label: "Paragraph" },
                      { value: "chips", label: "Chips" },
                    ]}
                  />
                </Field>
              </div>
              <Bilingual label="Title" value={scene.title} maxLength={140} errors={{ en: error(`${at}.title.en`), ar: error(`${at}.title.ar`) }} onChange={(title) => patch(scene.id, (s) => ({ ...s, title }))} />
              <Bilingual label="Subtitle (optional)" value={scene.subtitle} maxLength={200} errors={{ en: error(`${at}.subtitle.en`), ar: error(`${at}.subtitle.ar`) }} onChange={(subtitle) => patch(scene.id, (s) => ({ ...s, subtitle }))} />
              <div className="flex flex-col gap-3 border-t border-white/[.07] pt-4">
                {scene.body.map((entry, i) => (
                  <div key={entry.id} className="flex items-start gap-2">
                    <Bilingual
                      label={paragraph ? "Paragraph" : `${scene.layout === "chips" ? "Chip" : "Bullet"} ${i + 1}`}
                      value={entry}
                      maxLength={1000}
                      multiline={scene.layout !== "chips"}
                      errors={{ en: error(`${at}.body.${i}.en`), ar: error(`${at}.body.${i}.ar`) }}
                      onChange={(next) => patch(scene.id, (s) => ({ ...s, body: s.body.map((b) => (b.id === entry.id ? { ...b, ...next } : b)) }))}
                    />
                    {!paragraph && (
                      <IconButton icon="close" label={`Remove entry ${i + 1}`} className="mt-7" onClick={() => patch(scene.id, (s) => ({ ...s, body: s.body.filter((b) => b.id !== entry.id) }))} />
                    )}
                  </div>
                ))}
                {!paragraph && (
                  <AddButton disabled={scene.body.length >= 30} onClick={() => patch(scene.id, (s) => ({ ...s, body: [...s.body, { id: newId(), en: "", ar: "" }] }))}>
                    Add {scene.layout === "chips" ? "a chip" : "a bullet"}
                  </AddButton>
                )}
              </div>
            </Panel>
          );
        }}
      />
      <AddButton disabled={form.length >= 12} onClick={add}>
        Add a scene
      </AddButton>
      <SaveBar state={state} />
    </div>
  );
}
