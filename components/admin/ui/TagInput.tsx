"use client";

// Chips with Enter or comma to add, Backspace on an empty field to remove.
//
//   <Field label="Tags" group><TagInput value={tags} onChange={setTags} maxTags={8} maxLength={24} /></Field>

import { useState, type KeyboardEvent } from "react";
import { cx } from "@/lib/admin/cx";
import { addTags } from "@/lib/admin/tags";
import { Icon } from "../icons";
import { useFieldProps } from "./Field";

export function TagInput({
  value,
  onChange,
  maxTags = 20,
  maxLength = 40,
  placeholder = "Add a tag",
  disabled,
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  maxTags?: number;
  maxLength?: number;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const field = useFieldProps({});
  const full = value.length >= maxTags;

  const commit = (raw: string) => {
    const next = addTags(value, raw, maxTags, maxLength);
    if (next.length !== value.length) onChange(next);
    setDraft("");
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      commit(draft);
    } else if (event.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  };

  return (
    <div className="ka-input ka-input-wrap flex min-h-12 flex-wrap items-center gap-2 rounded-[14px] px-2.5 py-2" aria-invalid={field["aria-invalid"]}>
      {value.map((tag) => (
        <span key={tag} className="inline-flex h-[30px] items-center gap-1 rounded-full border border-white/[.14] bg-white/[.04] pl-3 pr-0.5 text-[12.5px] text-ink">
          {tag}
          <button
            type="button"
            disabled={disabled}
            aria-label={`Remove ${tag}`}
            onClick={() => onChange(value.filter((t) => t !== tag))}
            className="relative flex h-7 w-7 before:absolute before:-inset-2 before:content-[''] items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-ink"
          >
            <Icon name="close" size={12} />
          </button>
        </span>
      ))}
      <input
        id={field.id}
        aria-describedby={field["aria-describedby"]}
        aria-label={placeholder}
        value={draft}
        disabled={disabled}
        // Not disabled at the limit: focus stays and Backspace can still remove a tag.
        readOnly={full}
        maxLength={maxLength}
        placeholder={full ? `Limit of ${maxTags} reached` : placeholder}
        onChange={(e) => (e.target.value.includes(",") ? commit(e.target.value) : setDraft(e.target.value))}
        onKeyDown={onKeyDown}
        onBlur={() => draft && commit(draft)}
        className={cx("h-8 min-w-[9ch] flex-1 bg-transparent px-1.5 font-archivo text-[16px] text-ink outline-none placeholder:text-mono focus-visible:outline-none lg:text-[14px]")}
      />
    </div>
  );
}
