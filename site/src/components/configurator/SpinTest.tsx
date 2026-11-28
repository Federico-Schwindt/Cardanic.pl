import { CRITICAL_MARGIN, criticalSpeedRpm, shaftRpm, type NormalizedShaft } from '@cardanic/shared';
import { Icon } from '../ui/Icon.tsx';

export type SpinRange = { max: number; shaft: number; critical: number };

/** Slider range and the two reference speeds of a build, shaft rpm. */
export function spinRange(n: NormalizedShaft): SpinRange {
  const shaft = Math.round(shaftRpm(n) / 10) * 10;
  const critical = Math.round(criticalSpeedRpm(n) / 10) * 10;
  // the top of the range sits just past the critical speed, within 4,000 to 12,000 rpm
  const steps = Math.ceil((critical * 112) / (100 * 500));
  return { max: Math.min(12000, Math.max(4000, steps * 500)), shaft, critical };
}

type Props = {
  n: NormalizedShaft;
  /** asked speed, shaft rpm */
  rpm: number;
  onRpm: (rpm: number) => void;
  onClose: () => void;
  /** one slim row for a short stage (phones): speed, slider and stop */
  compact?: boolean;
};

const fmt = (value: number) => value.toLocaleString('en');

/** Stage controls of the spin test: runs the shaft through its speed in the car and up to its critical speed. */
export default function SpinTest({ n, rpm, onRpm, onClose, compact = false }: Props) {
  const { max, shaft, critical } = spinRange(n);
  const margin = critical / CRITICAL_MARGIN;
  const percent = (value: number) => Math.min(100, Math.max(0, (value / max) * 100));
  const safeEnd = percent(margin);
  const warnEnd = percent(critical);
  const references = [
    { label: 'In car', value: shaft },
    { label: 'Critical', value: critical },
  ];
  const ticks = references.filter(({ value }) => value >= 0 && value <= max);
  const presets = [{ label: 'Idle', value: 800 }, ...ticks];
  const closeTicks = Math.abs(shaft - critical) < max * 0.14;

  let tone = 'text-mute';
  let status =
    critical > max
      ? `No critical speed below ${fmt(max)} rpm.`
      : `Critical speed ${fmt(critical)} rpm, ${(critical / Math.max(shaft, 1)).toFixed(1)}x above the ${fmt(shaft)} rpm this shaft sees in the car.`;
  if (rpm >= critical) {
    tone = 'text-err';
    status = 'Past the critical speed: the tube bows and whips. The picture exaggerates it.';
  } else if (rpm >= margin) {
    tone = 'text-warn';
    status = `Inside the 15% safety margin of the critical speed (${fmt(critical)} rpm).`;
  }

  const stop = (
    <button type="button" aria-label="Stop spin test" onClick={onClose} class="grid h-11 w-11 shrink-0 place-items-center rounded-[2px] text-mute transition-colors hover:bg-bone/10 hover:text-bone">
      <Icon name="x" size={18} />
    </button>
  );
  const track = (
    <div class="relative h-11 min-w-0 flex-1">
      <div class="pointer-events-none absolute inset-x-2 top-1/2" aria-hidden="true">
        <div class="absolute inset-x-0 flex h-1 -translate-y-1/2 overflow-hidden rounded-[2px]">
          <span class="bg-ok/45" style={{ width: `${safeEnd}%` }} />
          <span class="bg-warn/50" style={{ width: `${warnEnd - safeEnd}%` }} />
          <span class="flex-1 bg-err/50" />
        </div>
        {ticks.map(({ label, value }) => {
          const at = percent(value);
          const align = at < 22 ? 'left-0' : at > 78 ? 'right-0' : 'left-0 -translate-x-1/2';
          // two ticks close together: one label above the track, the other below
          const side = label === 'Critical' && closeTicks && ticks.length === 2 ? 'bottom-full pb-1' : 'top-full pt-1';
          return (
            <span key={label} class="absolute h-2.5 w-px -translate-y-1/2 bg-bone/70" style={{ left: `${at}%` }}>
              {!compact && <span class={`mono absolute whitespace-nowrap text-[0.62rem] leading-none text-mute ${align} ${side}`}>{label}</span>}
            </span>
          );
        })}
      </div>
      <input
        type="range"
        min={0}
        max={max}
        step={10}
        value={rpm}
        aria-label="Shaft speed"
        aria-valuetext={`${fmt(rpm)} rpm`}
        onInput={(e) => onRpm(e.currentTarget.valueAsNumber)}
        class="relative h-full w-full cursor-pointer touch-pan-y appearance-none rounded-[2px] bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-[2px] [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-signal [&::-moz-range-track]:bg-transparent [&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-[2px] [&::-webkit-slider-thumb]:bg-signal"
      />
    </div>
  );
  const readout = (
    <p class={`mono whitespace-nowrap font-semibold tabular-nums ${compact ? 'text-sm' : 'text-xl'} ${tone === 'text-mute' ? 'text-bone' : tone}`}>
      {fmt(rpm)} <span class="text-[0.68rem] font-normal text-mute">rpm</span>
    </p>
  );

  if (compact)
    return (
      <section aria-label="Spin test" class="glass flex w-full min-w-0 items-center gap-2 rounded-[2px] pl-3 pr-0.5">
        {readout}
        {track}
        {stop}
        <p aria-live="polite" class="sr-only">
          {status}
        </p>
      </section>
    );

  return (
    <section aria-label="Spin test" class="glass w-full min-w-0 rounded-[2px] px-3 pb-2 pt-1">
      <div class="flex items-center gap-3">
        <h3 class="hud-label whitespace-nowrap">Spin test</h3>
        {readout}
        <div role="group" aria-label="Speed presets" class="ml-auto flex gap-0.5">
          {presets.map(({ label, value }) => (
            <button
              key={label}
              type="button"
              aria-pressed={rpm === value}
              onClick={() => onRpm(value)}
              class={`h-11 min-w-11 rounded-[2px] px-2 text-[0.78rem] font-semibold transition-colors ${rpm === value ? 'bg-bone text-ink' : 'text-mute hover:bg-bone/10 hover:text-bone'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {stop}
      </div>
      <div class="flex pb-2.5 pt-1.5">{track}</div>
      <p aria-live="polite" class={`text-[0.78rem] leading-snug ${tone}`}>
        {status}
      </p>
    </section>
  );
}
