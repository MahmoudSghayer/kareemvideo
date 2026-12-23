"use client";

// <Input />, <Textarea /> (grows with its content), <Select />, <PasswordInput /> (show/hide).
// All pick up id, error and hint wiring from a surrounding <Field>.

import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cx } from "@/lib/admin/cx";
import { Icon, type IconName } from "../icons";
import { useFieldProps } from "./Field";

// 16px on phones stops iOS zooming into the field.
const CONTROL = "ka-input h-12 rounded-[14px] px-4 font-archivo text-[16px] lg:text-[15px]";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { icon?: IconName; pill?: boolean }>(
  function Input({ className, icon, pill, ...props }, ref) {
    const field = useFieldProps(props);
    const input = <input ref={ref} {...props} {...field} className={cx(CONTROL, pill && "!rounded-full", icon && "pl-12", className)} />;
    if (!icon) return input;
    return (
      <span className="relative flex w-full">
        <Icon name={icon} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-mono" />
        {input}
      </span>
    );
  },
);

export interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Used in the toggle's accessible name: "Show access code". */
  revealLabel: string;
  large?: boolean;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  { className, revealLabel, large, disabled, ...props },
  ref,
) {
  const [shown, setShown] = useState(false);
  const field = useFieldProps(props);
  return (
    <span className="relative flex w-full">
      <input
        ref={ref}
        {...props}
        {...field}
        disabled={disabled}
        type={shown ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cx(CONTROL, "tracking-[.12em] placeholder:tracking-normal", large ? "!h-[58px] !rounded-full pl-6 pr-16" : "pr-14", className)}
      />
      {disabled ? (
        <Icon name="lock" className="absolute right-5 top-1/2 -translate-y-1/2 text-mono" />
      ) : (
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={`${shown ? "Hide" : "Show"} ${revealLabel}`}
          aria-pressed={shown}
          className={cx(
            "absolute top-1/2 flex -translate-y-1/2 items-center justify-center rounded-full text-mono transition-colors hover:text-ink",
            large ? "right-2 h-11 w-11 bg-white/[.05] text-body" : "right-0.5 h-11 w-11",
          )}
        >
          <Icon name={shown ? "eyeOff" : "eye"} size={19} />
        </button>
      )}
    </span>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, rows = 3, onInput, ...props },
  ref,
) {
  const inner = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => inner.current!, []);
  const field = useFieldProps(props);
  const grow = () => {
    const el = inner.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  };
  useLayoutEffect(grow, [props.value]);
  return (
    <textarea
      ref={inner}
      rows={rows}
      {...props}
      {...field}
      onInput={(event) => {
        grow();
        onInput?.(event);
      }}
      className={cx("ka-input resize-none overflow-hidden rounded-[14px] px-4 py-3.5 font-archivo text-[16px] leading-relaxed lg:text-[15px]", className)}
    />
  );
});

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { options?: SelectOption[]; pill?: boolean }>(
  function Select({ className, options, pill, children, ...props }, ref) {
    const field = useFieldProps(props);
    return (
      <span className={cx("relative flex", pill ? "w-auto" : "w-full")}>
        <select ref={ref} {...props} {...field} className={cx(CONTROL, "cursor-pointer appearance-none pr-11", pill && "!rounded-full !pl-5", className)}>
          {options?.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
          {children}
        </select>
        <Icon name="chevronDown" size={16} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted" />
      </span>
    );
  },
);
