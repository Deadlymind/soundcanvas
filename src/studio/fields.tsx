"use client";
// The controls of the panels. Everything that slides also has a field to type in.
import { type ReactNode, useEffect, useId, useState } from "react";
import { keepArrows } from "@/ui/keep-arrows";
import { exactClock, readClock } from "@/ui/time";

const shown = (value: number, step: number) => String(Number(value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)));

/** A field for a number. What is typed counts when it is a number in range, and is put right on leaving. */
export function NumberField({ id, label, value, min, max, step = 1, unit, onChange, disabled = false }: { id?: string; label?: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void; disabled?: boolean }) {
  const [text, setText] = useState<string | null>(null);
  // A value from elsewhere, such as undo, replaces what is typed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the value changes, whatever the field shows
  useEffect(() => setText(null), [value]);
  const fit = (raw: string) => {
    const number = Number(raw.replace(",", "."));
    return raw.trim() === "" || !Number.isFinite(number) ? undefined : Math.max(min, Math.min(max, number));
  };
  return (
    <span className="number" data-unit={unit || undefined}>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        disabled={disabled}
        value={text ?? shown(value, step)}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setText(event.currentTarget.value)}
        onBlur={() => {
          const next = text === null ? undefined : fit(text);
          if (next !== undefined && next !== value) onChange(next);
          setText(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          event.stopPropagation();
          const by = (event.key === "ArrowUp" ? 1 : -1) * step * (event.shiftKey ? 10 : 1);
          onChange(Math.max(min, Math.min(max, Number((value + by).toFixed(3)))));
        }}
      />
      {unit ? (
        <span aria-hidden="true" translate="no">
          {unit}
        </span>
      ) : null}
    </span>
  );
}

/** A moment of the song, typed as "1:05.3" or "65.3". The arrow keys move it by a tenth. */
export function TimeField({ label, value, min = 0, max, onChange, hideLabel = false }: { label: string; value: number; min?: number; max: number; onChange: (value: number) => void; hideLabel?: boolean }) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a value from elsewhere, such as undo, replaces what is typed
  useEffect(() => setText(null), [value]);
  const give = (time: number) => {
    const next = Math.round(Math.max(min, Math.min(max, time)) * 100) / 100;
    if (Math.abs(next - value) > 0.004) onChange(next);
  };
  return (
    <div className="timefield">
      <label htmlFor={id} translate="no" className={hideLabel ? "hidden" : undefined}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        dir="ltr"
        inputMode="decimal"
        autoComplete="off"
        value={text ?? exactClock(value)}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setText(event.currentTarget.value)}
        onBlur={() => {
          const time = text === null ? undefined : readClock(text);
          if (time !== undefined) give(time);
          setText(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
          event.preventDefault();
          event.stopPropagation();
          give(value + (event.key === "ArrowUp" ? 0.1 : -0.1) * (event.shiftKey ? 10 : 1));
        }}
      />
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, unit, onChange, disabled = false }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="slider" data-off={disabled ? "" : undefined}>
      <label htmlFor={id} translate="no">
        {label}
      </label>
      <NumberField label={label} value={value} min={min} max={max} step={step} unit={unit} onChange={onChange} disabled={disabled} />
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onKeyDown={keepArrows} onChange={(event) => onChange(Number(event.currentTarget.value))} />
    </div>
  );
}

/** One of a few. All of them can be seen, so nothing has to be opened first. */
export function Choice<T extends string | number>({ label, value, options, onChange, hideLabel = false }: { label: string; value: T; options: readonly { value: T; label: ReactNode }[]; onChange: (value: T) => void; hideLabel?: boolean }) {
  const name = useId();
  return (
    <fieldset className="pick">
      <legend className={hideLabel ? "hidden" : undefined} translate="no">
        {label}
      </legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name} checked={value === option.value} onChange={() => onChange(option.value)} onKeyDown={keepArrows} />
            <span translate="no">{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="switch">
      <span translate="no">{label}</span>
      <input type="checkbox" role="switch" aria-checked={checked} checked={checked} onChange={(event) => onChange(event.currentTarget.checked)} />
    </label>
  );
}

export function TextField({ label, value, most, onChange }: { label: string; value: string; most: number; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="textfield">
      <label htmlFor={id} translate="no">
        {label}
      </label>
      <input id={id} type="text" dir="auto" maxLength={most} value={value} data-user-content="" onChange={(event) => onChange(event.currentTarget.value)} />
    </div>
  );
}

export function Group({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  const id = useId();
  return (
    <section className="group" aria-labelledby={id}>
      <h3 id={id} translate="no">
        {title}
      </h3>
      {note ? <p translate="no">{note}</p> : null}
      {children}
    </section>
  );
}
