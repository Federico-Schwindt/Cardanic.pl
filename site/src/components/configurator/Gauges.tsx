import { formatInt } from '../../lib/format.ts';
/** Critical speed arc gauge and power/torque rating meters for the summary bar. */

const fmt = formatInt;

/** Arc from 0 to 2x shaft rpm. The safe zone starts at 1.15x; the needle shows the estimated critical speed. */
export function CriticalGauge({ nc, shaftRpm, size = 76 }: { nc: number; shaftRpm: number; size?: number }) {
  const margin = nc / Math.max(shaftRpm, 1);
  const ok = margin >= 1.15;
  const frac = Math.max(0.02, Math.min(1, margin / 2));
  const r = 30;
  const C = Math.PI * r; // half circle
  const limit = 1.15 / 2;
  const a = Math.PI * (1 - limit);
  return (
    <div class="flex items-center gap-2.5" title={`Estimated first critical speed ${fmt(nc)} rpm at ${fmt(shaftRpm)} rpm max shaft speed`}>
      <svg viewBox="0 0 76 44" width={size} height={(size * 44) / 76} aria-hidden="true" class="shrink-0 overflow-visible">
        <path d="M8 38 A30 30 0 0 1 68 38" stroke="rgb(236 236 232 / 0.12)" stroke-width="6" fill="none" stroke-linecap="butt" />
        <path
          d="M8 38 A30 30 0 0 1 68 38"
          stroke={ok ? '#ff5b14' : '#f2b33d'}
          stroke-width="6"
          fill="none"
          stroke-dasharray={`${C}`}
          stroke-dashoffset={`${C * (1 - frac)}`}
          class="cfg-arc"
        />
        <line x1={38 + 24 * Math.cos(a)} y1={38 - 24 * Math.sin(a)} x2={38 + 36 * Math.cos(a)} y2={38 - 36 * Math.sin(a)} stroke="#ececE8" stroke-width="1.5" />
      </svg>
      <div class="min-w-0 leading-tight">
        <p class="hud-label">Critical speed</p>
        <p class={`mono text-sm font-semibold tabular-nums ${ok ? 'text-bone' : 'text-warn'}`}>{fmt(nc)} rpm</p>
        <p class="mono text-[0.66rem] text-dim">×{margin.toFixed(2)} vs {fmt(shaftRpm)}</p>
      </div>
    </div>
  );
}

/** Horizontal load meter: target vs rated capacity. */
export function RatingMeter({ label, target, rating, unit }: { label: string; target: number | undefined; rating: number; unit: string }) {
  const load = target !== undefined && rating > 0 ? target / rating : 0;
  const over = load > 1;
  const pct = Math.min(1, load) * 100;
  return (
    <div class="grid min-w-0 gap-1" title={`${label}: ${target === undefined ? 'not set' : `${fmt(target)} ${unit}`} of ${fmt(rating)} ${unit} rated`}>
      <div class="flex items-baseline justify-between gap-2">
        <span class="hud-label">{label}</span>
        <span class={`mono whitespace-nowrap text-[0.7rem] tabular-nums ${over ? 'text-warn' : 'text-bone'}`}>
          {target === undefined ? <span class="text-dim">not set</span> : fmt(target)}
          <span class="text-dim">
            {' / '}
            {rating ? fmt(rating) : 'n/a'} {unit}
          </span>
        </span>
      </div>
      <div class="relative h-1.5 overflow-hidden rounded-[1px] bg-bone/10">
        <div class={`cfg-bar absolute inset-y-0 left-0 ${over ? 'bg-warn' : 'bg-signal'}`} style={{ width: `${pct}%` }} />
        {[0.25, 0.5, 0.75].map((t) => (
          <span class="absolute inset-y-0 w-px bg-ink/70" style={{ left: `${t * 100}%` }} />
        ))}
      </div>
    </div>
  );
}
