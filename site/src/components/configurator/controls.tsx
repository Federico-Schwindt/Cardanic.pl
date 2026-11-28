import type { ComponentChildren } from 'preact';
import { createContext } from 'preact';
import { useContext, useEffect, useId, useRef, useState } from 'preact/hooks';
import { parseNumberDraft, rangeText, type ShaftConfig, type ShaftIssue } from '@cardanic/shared';
import { Icon } from '../ui/Icon.tsx';
import { Money } from '../cart/Money.tsx';

/* ------------------------------------------------------------------ invalid drafts */

/**
 * Number fields holding an invalid draft register here; the configurator refuses to navigate (and the action bar
 * asks for the fix) until they are corrected. `changed` lets the configurator re-render when the set changes.
 */
export type DraftEntry = { focus: () => void; alive: () => boolean; label: string };
export type DraftRegistry = { entries: Map<string, DraftEntry>; changed: () => void };
export const newDraftRegistry = (changed: () => void = () => {}): DraftRegistry => ({ entries: new Map(), changed });
/** First invalid draft that is still on the page. */
export const firstDraft = (reg: DraftRegistry): DraftEntry | undefined => {
  for (const [k, d] of reg.entries) {
    if (d.alive()) return d;
    reg.entries.delete(k);
  }
  return undefined;
};
export const DraftContext = createContext<DraftRegistry | null>(null);

/** Radio group name for the option cards inside a CardGrid. */
const GroupName = createContext<string>('');

/* ------------------------------------------------------------------ layout */

export function Group({ title, help, children, aside, id }: { title: string; help?: ComponentChildren; children: ComponentChildren; aside?: ComponentChildren; id?: string }) {
  const hid = useId();
  return (
    <section class="grid gap-3" aria-labelledby={hid} id={id}>
      <div class="flex min-h-6 items-end justify-between gap-4">
        <h3 id={hid} class="field-label">
          {title}
        </h3>
        {aside}
      </div>
      {children}
      {help && <p class="text-[0.8rem] leading-relaxed text-dim">{help}</p>}
    </section>
  );
}

/** Collapsible block: a heading button with the current choice as its summary. */
export function Disclosure({
  title,
  summary,
  open,
  onToggle,
  status,
  children,
  id,
}: {
  title: string;
  summary?: ComponentChildren;
  open: boolean;
  onToggle: () => void;
  status?: 'error' | 'warn';
  children: ComponentChildren;
  id: string;
}) {
  return (
    <section class="border-t border-line first:border-t-0" id={`cfg-sec-${id}`}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`cfg-sec-${id}-body`}
          onClick={onToggle}
          class="flex min-h-14 w-full items-center gap-3 py-3 text-left transition-colors hover:text-signal"
        >
          <span class="grid min-w-0 flex-1 gap-0.5">
            <span class="flex items-center gap-2 text-[0.95rem] font-semibold text-bone">
              {title}
              {status && (
                <span class={status === 'error' ? 'text-err' : 'text-warn'}>
                  <Icon name={status === 'error' ? 'warning' : 'info'} size={16} />
                  <span class="sr-only">{status === 'error' ? ', needs a fix' : ', has a note'}</span>
                </span>
              )}
            </span>
            {summary && <span class="truncate text-[0.8rem] text-mute">{summary}</span>}
          </span>
          <span class={`shrink-0 text-mute transition-transform duration-200 ${open ? 'rotate-180' : ''}`}>
            <Icon name="caret-down" size={18} />
          </span>
        </button>
      </h3>
      {/* bodies stay mounted while closed, so a half-typed value is never lost by folding its section */}
      <div id={`cfg-sec-${id}-body`} hidden={!open} class="grid gap-7 pb-7 pt-1">
        {children}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ segmented (native radios) */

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
  const name = useId();
  return (
    <fieldset class="cfg-seg flex flex-wrap gap-1 rounded-[2px] border border-line bg-ink-2 p-1">
      <legend class="sr-only">{label}</legend>
      {options.map((o) => {
        const off = disabled?.(o);
        const on = value === o;
        return (
          <label
            title={typeof off === 'string' ? off : undefined}
            class={`cfg-opt relative grid min-h-11 min-w-0 flex-1 cursor-pointer place-content-center rounded-[2px] px-3 text-center transition-colors duration-200 ${size === 'sm' ? 'py-1.5 text-[0.82rem]' : 'py-2 text-sm'} ${
              off ? 'cursor-not-allowed opacity-40' : ''
            } ${on ? 'bg-bone text-ink' : 'text-mute hover:bg-ink-4 hover:text-bone'}`}
          >
            <input type="radio" class="sr-only" name={name} checked={on} disabled={Boolean(off)} onChange={() => onChange(o)} />
            <span class="block whitespace-nowrap font-semibold tabular-nums">{fmt ? fmt(o) : String(o)}</span>
            {sub && <span class={`mono block text-[0.64rem] tracking-wide ${on ? 'text-ink/70' : 'text-dim'}`}>{sub(o)}</span>}
            {typeof off === 'string' && <span class="sr-only">, {off}</span>}
          </label>
        );
      })}
    </fieldset>
  );
}

/* ------------------------------------------------------------------ option cards (native radios / checkboxes) */

export function Delta({ eur }: { eur: number | undefined }) {
  if (eur === undefined) return null;
  if (Math.abs(eur) < 0.005) return <span class="mono text-[0.7rem] text-dim">incl.</span>;
  return (
    <span class={`mono whitespace-nowrap text-[0.7rem] ${eur < 0 ? 'text-ok' : 'text-mute'}`}>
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
  const name = useContext(GroupName);
  return (
    <label
      class={`cfg-card group relative grid min-h-[5.25rem] content-start gap-1.5 rounded-[2px] border p-3 text-left transition-[border-color,background-color,transform] duration-200 ${
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
      } ${selected ? 'border-signal bg-signal/[0.07]' : 'border-line-strong bg-ink-2 hover:border-bone/50 hover:bg-ink-3'}`}
    >
      <input type={role} class="sr-only" name={role === 'radio' ? name || undefined : undefined} checked={selected} disabled={Boolean(disabled)} onChange={onClick} />
      <span class="flex items-start justify-between gap-2">
        {media && <span class={`shrink-0 transition-colors ${selected ? 'text-bone' : 'text-mute group-hover:text-bone'}`}>{media}</span>}
        <span class="ml-auto pr-2">
          <Delta eur={delta} />
        </span>
      </span>
      <span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold leading-snug text-bone">
        {title}
        {badge}
      </span>
      {typeof disabled === 'string' ? <span class="text-[0.76rem] leading-snug text-warn">{disabled}</span> : sub && <span class="text-[0.78rem] leading-snug text-mute">{sub}</span>}
      <span aria-hidden="true" class={`cfg-tick absolute right-0 top-0 h-0 w-0 border-l-[14px] border-t-[14px] border-l-transparent ${selected ? 'border-t-signal' : 'border-t-transparent'}`} />
    </label>
  );
}

export function CardGrid({ children, cols = 2, label }: { children: ComponentChildren; cols?: 2 | 3 | 4; label: string }) {
  const name = useId();
  const c = cols === 4 ? 'grid-cols-2 sm:grid-cols-4' : cols === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 min-[420px]:grid-cols-2';
  return (
    <fieldset class="min-w-0">
      <legend class="sr-only">{label}</legend>
      <GroupName.Provider value={name}>
        <div class={`grid gap-2 ${c}`}>{children}</div>
      </GroupName.Provider>
    </fieldset>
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
  id,
}: {
  value: number | undefined;
  min: number;
  max: number;
  step?: number;
  /** `final` is false for live values while typing and true once the entry is finished (blur or Enter). */
  onCommit: (v: number | undefined, final?: boolean) => void;
  label: string;
  unit?: string;
  placeholder?: string;
  width?: string;
  decimals?: number;
  id?: string;
}) {
  const reg = useContext(DraftContext);
  const key = useId();
  const errId = `${key}-err`;
  const ref = useRef<HTMLInputElement>(null);
  const show = (v: number | undefined) => (v === undefined ? '' : decimals ? v.toFixed(decimals) : String(v));
  const [draft, setDraft] = useState(show(value));
  const [error, setError] = useState<string | null>(null);
  const opts = { min, max, step, decimals, unit };

  const name = label.replace(/ value$/, '');
  const clear = () => {
    if (reg?.entries.delete(key)) reg.changed();
    setError(null);
  };
  const markInvalid = (message: string, visible: boolean) => {
    const had = reg?.entries.has(key);
    reg?.entries.set(key, {
      label: name,
      alive: () => Boolean(ref.current?.isConnected),
      focus: () => {
        setError(message);
        // a field inside a folded section: open the section first
        const body = ref.current?.closest('[hidden]') as HTMLElement | null;
        const go = () => {
          ref.current?.focus();
          ref.current?.select();
        };
        if (body?.id) {
          (document.querySelector(`[aria-controls="${body.id}"]`) as HTMLElement | null)?.click();
          setTimeout(go, 60);
        } else go();
      },
    });
    if (reg && !had) reg.changed();
    if (visible) setError(message);
  };

  // outside changes (presets, fixes, the slider) replace the draft; while the user types, the draft is left alone so
  // "0.8" is not reformatted to "0.80" before the next digit arrives (it is tidied on blur)
  useEffect(() => {
    if (typeof document !== 'undefined' && document.activeElement === ref.current) return;
    setDraft(show(value));
    clear();
  }, [value]);
  useEffect(
    () => () => {
      if (reg?.entries.delete(key)) reg.changed();
    },
    [],
  );

  /** Typing: valid values apply live; invalid ones are kept as a draft and block navigation (shown on blur). */
  const onInput = (raw: string) => {
    setDraft(raw);
    const r = parseNumberDraft(raw, opts);
    if (r.kind === 'ok') {
      clear();
      if (r.value !== value) onCommit(r.value, false);
    } else if (r.kind === 'empty') {
      if (placeholder !== undefined) clear();
      else markInvalid(rangeText(opts), false);
    } else markInvalid(r.message, false);
  };

  const commit = (raw: string) => {
    const r = parseNumberDraft(raw, opts);
    if (r.kind === 'empty') {
      if (placeholder === undefined) return markInvalid(rangeText(opts), true); // required: keep it empty and say what fits
      clear();
      onCommit(undefined, true);
      return;
    }
    if (r.kind === 'invalid') return markInvalid(r.message, true);
    clear();
    setDraft(show(r.value));
    onCommit(r.value, true); // always: a finished entry is final even when the live value already applied it
  };

  return (
    <span class="inline-grid justify-items-end gap-1">
      <span class="inline-flex items-center gap-1.5">
        <input
          ref={ref}
          id={id}
          type="text"
          inputMode={decimals ? 'decimal' : 'numeric'}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          placeholder={placeholder}
          value={draft}
          onInput={(e) => onInput((e.target as HTMLInputElement).value)}
          onBlur={(e) => commit((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)}
          class={`input mono h-11 ${width} px-2.5 text-right text-sm ${error ? '!border-err' : ''}`}
        />
        {unit && <span class="text-xs text-mute">{unit}</span>}
      </span>
      {error && (
        <span id={errId} role="alert" class="text-right text-[0.76rem] font-medium text-err">
          {error}
        </span>
      )}
    </span>
  );
}

export function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  inputStep,
  unit,
  onChange,
  help,
  placeholder,
  marks,
  decimals = 0,
  aside,
  id,
}: {
  label: string;
  value: number | undefined;
  min: number;
  max: number;
  step?: number;
  /** Rounding for typed values (defaults to the slider step). */
  inputStep?: number;
  unit?: string;
  /** `final` is false only for live values while typing in the number field. */
  onChange: (v: number | undefined, final?: boolean) => void;
  help?: ComponentChildren;
  placeholder?: string;
  marks?: { at: number; label: string }[];
  decimals?: number;
  aside?: ComponentChildren;
  id?: string;
}) {
  const rid = useId();
  const v = value ?? min;
  const pct = ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100;
  return (
    <div class="grid gap-1.5" id={id}>
      <div class="flex items-start justify-between gap-3">
        <label for={rid} class="field-label min-h-11 pt-3.5">
          {label}
        </label>
        <span class="flex items-start gap-2">
          {aside}
          <NumberInput value={value} min={min} max={max} step={inputStep ?? step} onCommit={onChange} label={`${label} value`} unit={unit} placeholder={placeholder} decimals={decimals} />
        </span>
      </div>
      <div class="relative">
        <input
          id={rid}
          type="range"
          min={min}
          max={max}
          step={step}
          value={v}
          aria-valuetext={value === undefined ? 'not set' : `${value}${unit ? ` ${unit}` : ''}`}
          onInput={(e) => onChange(Number((e.target as HTMLInputElement).value), true)}
          class={`cfg-range w-full ${value === undefined ? 'cfg-range-unset' : ''}`}
          style={{ '--p': `${pct}%` }}
        />
        {marks && (
          <div class="pointer-events-none relative -mt-1 h-4" aria-hidden="true">
            {marks.map((m) => (
              <span class="mono absolute -translate-x-1/2 text-[0.64rem] text-dim" style={{ left: `${((m.at - min) / (max - min)) * 100}%` }}>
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
      class={`flex min-h-14 w-full items-center justify-between gap-4 rounded-[2px] border p-3 text-left transition-colors ${checked ? 'border-signal/60 bg-signal/[0.06]' : 'border-line-strong bg-ink-2 hover:border-bone/40'}`}
    >
      <span class="grid gap-0.5">
        <span class="text-sm font-semibold">{label}</span>
        {sub && <span class="text-[0.78rem] text-mute">{sub}</span>}
      </span>
      <span class={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-signal' : 'bg-ink-4'}`}>
        <span class={`absolute top-1 h-4 w-4 rounded-full bg-bone shadow transition-transform duration-200 ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
      </span>
    </button>
  );
}

/** Text-style button with a 44 px hit area. */
export function LinkButton({ onClick, children, class: cls = '' }: { onClick: () => void; children: ComponentChildren; class?: string }) {
  return (
    <button type="button" onClick={onClick} class={`inline-flex min-h-11 items-center gap-1.5 text-[0.8rem] font-semibold text-mute underline decoration-line-strong underline-offset-4 transition-colors hover:text-bone ${cls}`}>
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ issues */

/** A one-click fix: the patch is previewed with its price change before it is applied. */
export type QuickFix = { label: string; patch: Partial<ShaftConfig> };
export type FixContext = { fixes: (code: string) => QuickFix[]; apply: (patch: Partial<ShaftConfig>) => void; delta: (patch: Partial<ShaftConfig>) => number };

function FixButton({ fix, ctx }: { fix: QuickFix; ctx: FixContext }) {
  const d = ctx.delta(fix.patch);
  return (
    <button
      type="button"
      data-fix
      onClick={() => ctx.apply(fix.patch)}
      class="inline-flex min-h-11 items-center gap-2 rounded-[2px] border border-signal/50 px-3 text-[0.8rem] font-semibold text-bone transition-colors hover:border-signal hover:bg-signal/10"
    >
      {fix.label}
      <span class={`mono text-[0.72rem] font-normal ${d < -0.005 ? 'text-ok' : 'text-mute'}`}>
        {Math.abs(d) < 0.005 ? 'no price change' : (
          <>
            {d > 0 ? '+' : '-'}
            <Money eur={Math.abs(d)} />
          </>
        )}
      </span>
    </button>
  );
}

export function IssueList({ issues, ctx, compact = false }: { issues: ShaftIssue[]; ctx?: FixContext; compact?: boolean }) {
  if (!issues.length) return null;
  return (
    <ul class="grid gap-2">
      {issues.map((i) => {
        const fixes = ctx?.fixes(i.code) ?? [];
        const err = i.level === 'error';
        return (
          <li class={`flex items-start gap-3 rounded-[2px] border-l-2 bg-ink-2 p-3 text-[0.84rem] leading-snug ${err ? 'border-err text-bone' : 'border-warn text-bone/90'}`} data-issue={i.code}>
            <span class={`mt-px ${err ? 'text-err' : 'text-warn'}`}>
              <Icon name={err ? 'warning' : 'info'} size={16} />
            </span>
            <span class="grid flex-1 gap-2">
              <span>
                <span class={`text-[0.76rem] font-semibold ${compact ? 'mr-1' : 'mr-2'} ${err ? 'text-err' : 'text-warn'}`}>{err ? 'Fix' : 'Note'}</span>
                {i.message}
              </span>
              {ctx && fixes.length > 0 && (
                <span class="flex flex-wrap gap-2">
                  {fixes.map((f) => (
                    <FixButton fix={f} ctx={ctx} />
                  ))}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
