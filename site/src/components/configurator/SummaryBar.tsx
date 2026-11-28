import { useEffect, useRef, useState } from 'preact/hooks';
import { Money } from '../cart/Money.tsx';
import { Icon } from '../ui/Icon.tsx';
import { CriticalGauge, RatingMeter } from './Gauges.tsx';

/** Eases a number toward its target (~300 ms) so the total ticks instead of jumping. */
export function useTween(value: number, ms = 320) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const raf = useRef(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const a = from.current;
    cancelAnimationFrame(raf.current);
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * e;
      from.current = v;
      setShown(k >= 1 ? value : Math.round(v * 100) / 100);
      if (k < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value]);
  return shown;
}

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
};

export function SummaryBar({ s, onAdd, added, onReview, onReviewStep }: { s: Summary; onAdd: () => void; added: boolean; onReview: () => void; onReviewStep: boolean }) {
  const total = useTween(s.totalEur);
  return (
    <div class="glass grid items-center gap-x-6 gap-y-3 rounded-[2px] px-4 py-3 xl:grid-cols-[auto_minmax(0,1fr)_auto] xl:px-5">
      <div class="flex items-end justify-between gap-6 xl:block">
        <div>
          <p class="hud-label">Your build</p>
          <p class="text-[1.65rem] font-semibold leading-tight tracking-tight">
            <Money eur={total} />
          </p>
        </div>
        <p class="mono flex items-center gap-1.5 pb-1 text-[0.7rem] text-mute xl:pb-0">
          <Icon name="clock" size={14} />
          {s.lead.min} to {s.lead.max} working days
        </p>
      </div>
      <div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-5 border-line xl:border-l xl:pl-6">
        <CriticalGauge nc={s.nc} shaftRpm={s.shaftRpm} />
        <div class="grid gap-2.5">
          <RatingMeter label="Power" target={s.powerHp} rating={s.ratingHp} unit="HP" />
          <RatingMeter label="Torque" target={s.torqueNm} rating={s.ratingNm} unit="Nm" />
        </div>
      </div>
      <div class="flex items-center gap-2">
        {s.errors > 0 ? (
          <button type="button" class="btn btn-ghost w-full xl:w-auto" onClick={onReview}>
            <Icon name="warning" size={18} class="text-err" /> {s.errors} to fix
          </button>
        ) : onReviewStep ? (
          <button type="button" class="btn btn-primary w-full xl:w-auto" onClick={onAdd}>
            <Icon name={added ? 'check' : 'bag'} size={18} /> {added ? 'Added' : 'Add to cart'}
          </button>
        ) : (
          <button type="button" class="btn btn-primary w-full xl:w-auto" onClick={onReview}>
            Review build <Icon name="arrow-right" size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
