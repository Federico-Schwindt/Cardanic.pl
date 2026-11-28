import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../ui/Icon.tsx';
import { isOeLike, normOe, vehicleText } from '../../lib/delivery.ts';
import type { ProductOpt, VehicleOpt } from './state.ts';

/** One search box for the car or the OE number of the original shaft, backed by the catalog vehicle list and OE numbers. */

export type PickResult = { vehicle?: VehicleOpt; oe?: string; product?: ProductOpt; drive?: string };
type Option = { id: string; title: string; sub: string; pick: PickResult };

const MAX = 8;

function search(q: string, vehicles: VehicleOpt[], products: ProductOpt[]): Option[] {
  const t = q.trim();
  if (!t) return [];
  const out: Option[] = [];
  const nq = normOe(t);
  if (nq.length >= 5) {
    for (const p of products) {
      const oe = p.oe.find((o) => normOe(o).includes(nq));
      if (!oe) continue;
      for (const slug of p.fit) {
        const v = vehicles.find((x) => x.slug === slug);
        if (v && !out.some((o) => o.id === `oe-${slug}`)) out.push({ id: `oe-${slug}`, title: `OE ${oe}`, sub: `${vehicleText(v)} · ${p.name}`, pick: { vehicle: v, oe, product: p } });
      }
    }
  }
  const words = t.toLowerCase().split(/\s+/).filter(Boolean);
  for (const v of vehicles) {
    const hay = `${v.make} ${v.model} ${v.generation} ${v.years} ${v.slug}`.toLowerCase();
    if (words.every((w) => hay.includes(w))) out.push({ id: `v-${v.slug}`, title: vehicleText(v), sub: v.drivetrain, pick: { vehicle: v } });
  }
  if (!out.length && isOeLike(t)) out.push({ id: 'oe-raw', title: `Use OE ${t.toUpperCase()}`, sub: 'No catalog match. We check the drawing for this number.', pick: { oe: t.toUpperCase() } });
  return out.slice(0, MAX);
}

export function VehiclePicker({
  vehicles,
  products,
  saved,
  onPick,
  onManual,
}: {
  vehicles: VehicleOpt[];
  products: ProductOpt[];
  saved?: VehicleOpt;
  onPick: (r: PickResult) => void;
  onManual: () => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => search(q, vehicles, products), [q, vehicles, products]);
  const showList = open && results.length > 0;
  useEffect(() => setActive(0), [q]);

  const choose = (o: Option) => {
    onPick(o.pick);
    setQ('');
    setOpen(false);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter' && showList) {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div class="grid gap-2.5">
      <label for={id} class="field-label">
        Find your car or original part (OE) number
      </label>
      <div class="relative">
        <span class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute">
          <Icon name="search" size={16} />
        </span>
        <input
          ref={inputRef}
          id={id}
          type="search"
          {...({ role: 'combobox' } as Record<string, string>)}
          autocomplete="off"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList ? `${id}-${results[active]?.id}` : undefined}
          class="input h-12 pl-10"
          placeholder="BMW M3 G80, Golf R or 26108834586"
          value={q}
          onInput={(e) => {
            setQ((e.target as HTMLInputElement).value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKey}
        />
        {showList && (
          <ul id={listId} role="listbox" aria-label="Matching cars" class="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-auto rounded-[2px] border border-line-strong bg-ink-2 py-1 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.8)]">
            {results.map((o, i) => (
              <li
                id={`${id}-${o.id}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
                class={`grid min-h-11 cursor-pointer gap-0.5 px-3.5 py-2 ${i === active ? 'bg-ink-4' : ''}`}
              >
                <span class="text-sm font-semibold text-bone">{o.title}</span>
                <span class="text-[0.76rem] text-mute">{o.sub}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {q.trim().length >= 2 && !results.length && (
        <p class="text-[0.8rem] text-mute">
          No match in our list.{' '}
          <button type="button" class="min-h-11 font-semibold text-bone underline underline-offset-4" onClick={onManual}>
            Enter the car yourself
          </button>
        </p>
      )}
      {saved && !q && (
        <button type="button" onClick={() => onPick({ vehicle: saved })} class="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-[2px] border border-line-strong bg-ink-2 px-3 text-[0.82rem] transition-colors hover:border-bone/50">
          <Icon name="car-profile" size={16} class="text-signal" />
          Use my car: <span class="font-semibold">{vehicleText(saved)}</span>
        </button>
      )}
    </div>
  );
}
