"use client";

// Field wires the label, hint and error to whatever control it wraps:
//
//   <Field label="Title" required error={errors.title?.[0]}>
//     <Input value={title} onChange={(e) => setTitle(e.target.value)} />
//   </Field>

import { createContext, useContext, useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";

interface FieldContextValue {
  id: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/** Attributes a control should spread; explicit props still win. */
export function useFieldProps(props: {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: InputHTMLAttributes<HTMLInputElement>["aria-invalid"];
  required?: boolean;
}) {
  const field = useContext(FieldContext);
  return {
    id: props.id ?? field?.id,
    "aria-describedby": props["aria-describedby"] ?? field?.describedBy,
    "aria-invalid": props["aria-invalid"] ?? (field?.invalid || undefined),
    required: props.required ?? (field?.required || undefined),
  };
}

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  /** For controls that are not a single input (tag input, segmented control, swatches). */
  group?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({ label, hint, error, required = false, group, className, children }: FieldProps) {
  const id = useId();
  const describedBy = cx(Boolean(hint) && `${id}-hint`, Boolean(error) && `${id}-error`) || undefined;
  const Label = group ? "span" : "label";
  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error), required }}>
      <div className={cx("flex min-w-0 flex-col gap-2", className)} role={group ? "group" : undefined} aria-labelledby={group ? `${id}-label` : undefined}>
        <Label id={`${id}-label`} htmlFor={group ? undefined : id} className="text-[13px] text-muted">
          {label}
          {required && (
            <span aria-hidden="true" className="ml-1 text-orange">
              *
            </span>
          )}
        </Label>
        {children}
        {hint && (
          <p id={`${id}-hint`} className="m-0 text-[12.5px] leading-snug text-mono">
            {hint}
          </p>
        )}
        <p id={`${id}-error`} aria-live="polite" className={cx("m-0 text-[13px] leading-snug text-danger", !error && "sr-only")}>
          {error}
        </p>
      </div>
    </FieldContext.Provider>
  );
}
