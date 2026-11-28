import { useState } from 'preact/hooks';
import type { ShaftIssue } from '@cardanic/shared';
import { Money } from '../cart/Money.tsx';
import { Icon } from '../ui/Icon.tsx';
import { CriticalGauge, RatingMeter } from './Gauges.tsx';

export type Summary = {
  totalEur: number;
  lead: { min: number; max: number };
  nc: number;
  shaftRpm: number;
  ratingHp: number;
  powerHp: number;
  torqueNm?: number;
  ratingNm: number;
  errors: number;
  warnings: number;
  /** Name of a field holding an invalid typed value, if any. */
  draft?: string;
};

/** `label` is the full action ("Next: Hardware"); phones show `short` over `sub` when both are given. */
export type PrimaryAction = { label: string; short?: string; sub?: string; onClick: () => void; icon?: 'arrow-right' | 'bag' | 'check' | 'warning'; tone?: 'primary' | 'fix' };

/**
 * Always-visible action bar: total, lead time, one named primary action, and an expandable row with the
 * critical speed gauge and the power and torque meters (never truncated).
 */
export function ActionBar({ s, primary, issues = [] }: { s: Summary; primary: PrimaryAction; issues?: ShaftIssue[] }) {
  const [open, setOpen] = useState(false);
  const margin = s.nc / Math.max(s.shaftRpm, 1);
  const status: 'error' | 'warn' | 'ok' = s.draft || s.errors ? 'error' : s.warnings || margin < 1.15 ? 'warn' : 'ok';
  const statusText = s.draft ? `Check ${s.draft}` : s.errors ? `${s.errors} to fix` : s.warnings ? `${s.warnings} ${s.warnings === 1 ? 'note' : 'notes'}` : 'Checks OK';
  return (
    <div class="cfg-actions border-t border-line bg-ink-2/95 backdrop-blur-md">
      <div id="cfg-checks" hidden={!open} class="border-b border-line px-4 py-3 lg:px-6">
        {open && (
          <div class="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-6">
            <CriticalGauge nc={s.nc} shaftRpm={s.shaftRpm} />
            <div class="grid gap-2.5">
              <RatingMeter label="Power" target={s.powerHp} rating={s.ratingHp} unit="HP" />
              <RatingMeter label="Torque" target={s.torqueNm} rating={s.ratingNm} unit="Nm" />
            </div>
            {(s.draft || issues.length > 0) && (
              <ul class="grid gap-1.5 sm:col-span-2">
                {s.draft && (
                  <li class="flex gap-2 text-[0.8rem] text-bone">
                    <span class="mt-0.5 text-err">
                      <Icon name="warning" size={14} />
                    </span>
                    The {s.draft} you typed is out of range. The price and checks still use the last valid value.
                  </li>
                )}
                {issues.map((i) => (
                  <li class="flex gap-2 text-[0.8rem] text-bone/90">
                    <span class={`mt-0.5 ${i.level === 'error' ? 'text-err' : 'text-warn'}`}>
                      <Icon name={i.level === 'error' ? 'warning' : 'info'} size={14} />
                    </span>
                    {i.message}
                  </li>
                ))}
              </ul>
            )}
            <p class="text-[0.76rem] text-mute sm:col-span-2">
              Critical speed {Math.round(s.nc).toLocaleString('en')} rpm, {margin.toFixed(2)} times your max shaft speed. We want at least 1.15. Ratings are guide values.
            </p>
          </div>
        )}
      </div>
      <div class="flex items-center gap-2 px-4 pb-[max(0.7rem,env(safe-area-inset-bottom))] pt-2.5 sm:gap-3 lg:px-6 lg:py-3">
        <div class="min-w-0 flex-1">
          <p class="text-[1.3rem] font-semibold leading-tight tracking-tight sm:text-[1.45rem]">
            <Money eur={s.totalEur} />
          </p>
          <p class="flex items-center gap-1.5 text-[0.74rem] text-mute">
            <Icon name="clock" size={13} />
            {s.lead.min} to {s.lead.max} working days
          </p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="cfg-checks"
          onClick={() => setOpen(!open)}
          class="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-[2px] border border-line-strong px-2.5 text-[0.8rem] font-semibold text-bone transition-colors hover:border-bone/60"
        >
          <span class={status === 'error' ? 'text-err' : status === 'warn' ? 'text-warn' : 'text-ok'}>
            <Icon name={status === 'ok' ? 'check' : status === 'error' ? 'warning' : 'gauge'} size={17} />
          </span>
          <span class="hidden min-[400px]:inline">{statusText}</span>
          <span class="sr-only min-[400px]:hidden">{statusText}. </span>
          <span class="sr-only">Show critical speed and ratings</span>
          <span class={`text-mute transition-transform ${open ? 'rotate-180' : ''}`}>
            <Icon name="caret-down" size={14} />
          </span>
        </button>
        <button
          type="button"
          data-cfg-primary
          aria-label={primary.short ? primary.label : undefined}
          class={`btn h-11 shrink-0 gap-2 px-4 text-[0.9rem] ${primary.tone === 'fix' ? 'btn-ghost border-err/70' : 'btn-primary'}`}
          onClick={primary.onClick}
        >
          {primary.icon === 'warning' && <Icon name="warning" size={17} class="text-err" />}
          {(primary.icon === 'bag' || primary.icon === 'check') && <Icon name={primary.icon} size={17} />}
          {primary.short && primary.sub ? (
            <>
              <span class="grid text-left leading-[1.1] sm:hidden" aria-hidden="true">
                <span>{primary.short}</span>
                <span class="text-[0.72rem] font-semibold">{primary.sub}</span>
              </span>
              <span class="hidden sm:inline">{primary.label}</span>
            </>
          ) : (
            <span>{primary.label}</span>
          )}
          {primary.icon === 'arrow-right' && <Icon name="arrow-right" size={17} />}
        </button>
      </div>
    </div>
  );
}
