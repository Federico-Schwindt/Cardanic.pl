import type { ComponentChildren } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';
import type { ShaftIssue } from '@cardanic/shared';
import { Icon } from '../ui/Icon.tsx';
import { Money } from '../cart/Money.tsx';

/* ------------------------------------------------------------------ layout */

export function Group({ title, help, children, aside }: { title: string; help?: ComponentChildren; children: ComponentChildren; aside?: ComponentChildren }) {
  const id = useId();
  return (
    <section class="grid gap-3" aria-labelledby={id}>
      <div class="flex items-end justify-between gap-4">
        <h3 id={id} class="field-label">
          {title}
        </h3>
        {aside}
      </div>
      {children}
      {help && <p class="text-[0.8rem] leading-relaxed text-dim">{help}</p>}
    </section>
  );
}

/* ------------------------------------------------------------------ segmented */

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  fmt,
  sub,
  disabled,
  size = 'md',
}: {
  label: string;
  value: T | undefined;
  options: readonly T[];
  onChange: (v: T) => void;
  fmt?: (v: T) => ComponentChildren;
  sub?: (v: T) => ComponentChildren;
  disabled?: (v: T) => boolean | string;
  size?: 'sm' | 'md';
}) {
  return (
    <div role="radiogroup" aria-label={label} class="cfg-seg flex flex-wrap gap-1 rounded-[2px] border border-line bg-ink-2 p-1">
      {options.map((o) => {
        const off = disabled?.(o);
        const on = value === o;
        return (
          <button
            type="button"
            role="radio"
            aria-checked={on}
            disabled={Boolean(off)}
            title={typeof off === 'string' ? off : undefined}
            onClick={() => onChange(o)}
            class={`relative min-w-0 flex-1 rounded-[2px] px-3 text-center transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-30 ${size === 'sm' ? 'py-1.5 text-[0.8rem]' : 'py-2 text-sm'} ${
              on ? 'bg-bone text-ink' : 'text-mute hover:bg-ink-4 hover:text-bone'
            }`}
          >
            <span class="block whitespace-nowrap font-semibold tabular-nums">{fmt ? fmt(o) : String(o)}</span>
            {sub && <span class={`mono block text-[0.62rem] tracking-wide ${on ? 'text-ink/60' : 'text-dim'}`}>{sub(o)}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ option cards */

export function Delta({ eur }: { eur: number | undefined }) {
  if (eur === undefined) return null;
  if (Math.abs(eur) < 0.005) return <span class="mono text-[0.68rem] text-dim">incl.</span>;
  return (
    <span class={`mono whitespace-nowrap text-[0.68rem] ${eur < 0 ? 'text-ok' : 'text-mute'}`}>
      {eur > 0 ? '+' : '-'}
      <Money eur={Math.abs(eur)} />
    </span>
  );
}

export function OptionCard({
  selected,
  disabled,
  title,
  sub,
  delta,
  media,
  onClick,
  badge,
  role = 'radio',
}: {
  selected: boolean;
  disabled?: boolean | string;
  title: ComponentChildren;
  sub?: ComponentChildren;
  delta?: number;
  media?: ComponentChildren;
  onClick: () => void;
  badge?: ComponentChildren;
  role?: 'radio' | 'checkbox';
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      disabled={Boolean(disabled)}
      title={typeof disabled === 'string' ? disabled : undefined}
      onClick={onClick}
      class={`cfg-card group relative grid min-h-[5.25rem] content-start gap-1.5 rounded-[2px] border p-3 text-left transition-[border-color,background-color,transform] duration-200 disabled:cursor-not-allowed disabled:opacity-35 ${
        selected ? 'border-signal bg-signal/[0.07]' : 'border-line-strong bg-ink-2 hover:border-bone/50 hover:bg-ink-3'
      }`}
    >
      <span class="flex items-start justify-between gap-2">
        {media && <span class={`shrink-0 transition-colors ${selected ? 'text-bone' : 'text-mute group-hover:text-bone'}`}>{media}</span>}
        <span class="ml-auto flex flex-col items-end gap-1">
          {badge}
          <Delta eur={delta} />
        </span>
      </span>
      <span class="text-sm font-semibold leading-snug text-bone">{title}</span>
      {sub && <span class="text-[0.76rem] leading-snug text-mute">{sub}</span>}
      <span aria-hidden="true" class={`cfg-tick absolute right-0 top-0 h-0 w-0 border-l-[14px] border-t-[14px] border-l-transparent ${selected ? 'border-t-signal' : 'border-t-transparent'}`} />
    </button>
  );
}

export function CardGrid({ children, cols = 2, label }: { children: ComponentChildren; cols?: 2 | 3 | 4; label: string }) {
  const c = cols === 4 ? 'grid-cols-2 sm:grid-cols-4' : cols === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 min-[420px]:grid-cols-2';
  return (
    <div role="radiogroup" aria-label={label} class={`grid gap-2 ${c}`}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ numbers */

export function NumberInput({
  value,
  min,
  max,
  step = 1,
  onCommit,
  label,
  unit,
  placeholder,
  width = 'w-24',
  decimals = 0,
}: {
  value: number | undefined;
  min: number;
  max: number;
  step?: number;
  onCommit: (v: number | undefined) => void;
  label: string;
  unit?: string;
  placeholder?: string;
  width?: string;
  decimals?: number;
}) {
  const show = (v: number | undefined) => (v === undefined ? '' : decimals ? v.toFixed(decimals) : String(v));
  const [draft, setDraft] = useState(show(value));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setDraft(show(value));
    setBad(false);
  }, [value]);
  const commit = (raw: string) => {
    if (raw.trim() === '') {
      if (placeholder !== undefined) onCommit(undefined);
      else setDraft(show(value));
      setBad(false);
      return;
    }
    const v = Number(raw.replace(',', '.'));
    if (!Number.isFinite(v) || v < min || v > max) {
      setBad(true);
      return;
    }
    setBad(false);
    onCommit(decimals ? Math.round(v * 10 ** decimals) / 10 ** decimals : Math.round(v / step) * step);
  };
  return (
    <span class="inline-flex items-center gap-1.5">
      <input
        type="text"
        inputMode={decimals ? 'decimal' : 'numeric'}
        aria-label={label}
        aria-invalid={bad}
        placeholder={placeholder}
        value={draft}
        onInput={(e) => {
          const raw = (e.target as HTMLInputElement).value;
          setDraft(raw);
          const v = Number(raw.replace(',', '.'));
          if (raw.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) {
            setBad(false);
            onCommit(decimals ? Math.round(v * 10 ** decimals) / 10 ** decimals : Math.round(v / step) * step);
          }
        }}
        onBlur={(e) => commit((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)}
        class={`input mono h-9 ${width} px-2.5 text-right text-sm ${bad ? 'border-err' : ''}`}
      />
      {unit && <span class="text-xs text-dim">{unit}</span>}
    </span>
  );
}

export function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  help,
  placeholder,
  marks,
  decimals = 0,
  aside,
}: {
  label: string;
  value: number | undefined;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number | undefined) => void;
  help?: ComponentChildren;
  placeholder?: string;
  marks?: { at: number; label: string }[];
  decimals?: number;
  aside?: ComponentChildren;
}) {
  const id = useId();
  const v = value ?? min;
  const pct = ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100;
  return (
    <div class="grid gap-2.5">
      <div class="flex items-center justify-between gap-3">
        <label for={id} class="field-label">
          {label}
        </label>
        <span class="flex items-center gap-2">
          {aside}
          <NumberInput value={value} min={min} max={max} step={step} onCommit={onChange} label={`${label} value`} unit={unit} placeholder={placeholder} decimals={decimals} />
        </span>
      </div>
      <div class="relative">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={v}
          aria-valuetext={value === undefined ? 'not set' : `${value}${unit ? ` ${unit}` : ''}`}
          onInput={(e) => onChange(Number((e.target as HTMLInputElement).value))}
          class={`cfg-range w-full ${value === undefined ? 'cfg-range-unset' : ''}`}
          style={{ '--p': `${pct}%` }}
        />
        {marks && (
          <div class="pointer-events-none relative mt-1 h-4">
            {marks.map((m) => (
              <span class="mono absolute -translate-x-1/2 text-[0.6rem] text-dim" style={{ left: `${((m.at - min) / (max - min)) * 100}%` }}>
                {m.label}
              </span>
            ))}
          </div>
        )}
      </div>
      {help && <p class="text-[0.8rem] leading-relaxed text-dim">{help}</p>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, sub }: { checked: boolean; onChange: (v: boolean) => void; label: ComponentChildren; sub?: ComponentChildren }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      class={`flex w-full items-center justify-between gap-4 rounded-[2px] border p-3 text-left transition-colors ${checked ? 'border-signal/60 bg-signal/[0.06]' : 'border-line-strong bg-ink-2 hover:border-bone/40'}`}
    >
      <span class="grid gap-0.5">
        <span class="text-sm font-semibold">{label}</span>
        {sub && <span class="text-[0.76rem] text-mute">{sub}</span>}
      </span>
      <span class={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? 'bg-signal' : 'bg-ink-4'}`}>
        <span class={`absolute top-0.5 h-4 w-4 rounded-full bg-bone shadow transition-transform duration-200 ${checked ? 'translate-x-[1.1rem]' : 'translate-x-0.5'}`} />
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ issues */

export type QuickFix = { label: string; run: () => void };

export function IssueList({ issues, fixes, compact = false }: { issues: ShaftIssue[]; fixes?: (code: string) => QuickFix | undefined; compact?: boolean }) {
  if (!issues.length) return null;
  return (
    <ul class="grid gap-2" aria-live="polite">
      {issues.map((i) => {
        const fix = fixes?.(i.code);
        const err = i.level === 'error';
        return (
          <li class={`flex items-start gap-3 rounded-[2px] border-l-2 bg-ink-2 p-3 text-[0.82rem] leading-snug ${err ? 'border-err text-bone' : 'border-warn text-bone/90'}`}>
            <span class={`mt-px ${err ? 'text-err' : 'text-warn'}`}>
              <Icon name={err ? 'warning' : 'info'} size={16} />
            </span>
            <span class="grid flex-1 gap-1.5">
              <span>
                {!compact && <span class={`mono mr-2 text-[0.62rem] uppercase tracking-[0.14em] ${err ? 'text-err' : 'text-warn'}`}>{err ? 'Fix' : 'Note'}</span>}
                {i.message}
              </span>
              {fix && (
                <button type="button" onClick={fix.run} class="justify-self-start text-[0.78rem] font-semibold text-signal underline decoration-signal/40 underline-offset-4 hover:decoration-signal">
                  {fix.label}
                </button>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
