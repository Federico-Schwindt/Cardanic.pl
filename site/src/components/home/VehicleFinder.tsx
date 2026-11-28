import { useEffect, useMemo, useState } from 'preact/hooks';
import { Icon } from '../ui/Icon.tsx';

type Vehicle = { slug: string; make: string; model: string; generation: string; years: string };
type Props = {
  vehicles: Vehicle[];
  base: string;
  /** part counts keyed by vehicle slug and by `make:<Make>` */
  counts: Record<string, number>;
  total: number;
  chips?: { slug: string; label: string }[];
};

const KEY = 'cdn-vehicle';
const label = (v: Vehicle) => `${v.make} ${v.model} ${v.generation}${v.years ? ` (${v.years})` : ''}`;

export default function VehicleFinder({ vehicles, base, counts, total, chips = [] }: Props) {
  const makes = useMemo(() => [...new Set(vehicles.map((v) => v.make))].sort(), [vehicles]);
  const [tab, setTab] = useState<'car' | 'oe'>('car');
  const [make, setMake] = useState('');
  const [slug, setSlug] = useState('');
  const [oe, setOe] = useState('');
  const models = vehicles.filter((v) => v.make === make);

  // restore the car the visitor picked last time
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as { slug?: string } | null;
      const v = saved?.slug && vehicles.find((x) => x.slug === saved.slug);
      if (v) {
        setMake(v.make);
        setSlug(v.slug);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const save = (s: string) => {
    const v = vehicles.find((x) => x.slug === s);
    if (v) localStorage.setItem(KEY, JSON.stringify({ slug: v.slug, label: label(v) }));
  };
  const count = slug ? (counts[slug] ?? 0) : make ? (counts[`make:${make}`] ?? 0) : total;

  const go = (e: Event) => {
    e.preventDefault();
    const q = new URLSearchParams();
    if (tab === 'oe') {
      if (oe.trim()) q.set('q', oe.trim().replace(/\s+/g, ''));
    } else if (slug) {
      q.set('vehicle', slug);
      save(slug);
    } else if (make) q.set('make', make);
    location.href = `${base}/shop${q.size ? `?${q}` : ''}`;
  };

  const tabBtn = (id: 'car' | 'oe', text: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      class={`h-9 px-4 text-sm font-semibold transition-colors ${tab === id ? 'bg-bone text-ink' : 'text-mute hover:text-bone'}`}
    >
      {text}
    </button>
  );

  return (
    <div class="glass p-2">
      <div class="flex items-center justify-between gap-3 px-1 pt-1" role="tablist" aria-label="Search by">
        <div class="flex">{[tabBtn('car', 'By car'), tabBtn('oe', 'By OE number')]}</div>
        <span class="hidden pr-2 text-xs text-dim sm:block">{total} parts in stock range</span>
      </div>
      <form onSubmit={go} class="mt-2 grid gap-2 sm:grid-cols-[1fr_1.35fr_auto]">
        {tab === 'car' ? (
          <>
            <label class="sr-only" for="vf-make">Make</label>
            <select id="vf-make" class="input" value={make} onChange={(e) => (setMake((e.target as HTMLSelectElement).value), setSlug(''))}>
              <option value="">Make</option>
              {makes.map((m) => (
                <option value={m}>{m}</option>
              ))}
            </select>
            <label class="sr-only" for="vf-model">Model and generation</label>
            <select id="vf-model" class="input" value={slug} disabled={!make} onChange={(e) => setSlug((e.target as HTMLSelectElement).value)}>
              <option value="">{make ? 'Any model' : 'Model and generation'}</option>
              {models.map((v) => (
                <option value={v.slug}>
                  {v.model} {v.generation} {v.years ? `(${v.years})` : ''}
                </option>
              ))}
            </select>
          </>
        ) : (
          <>
            <label class="sr-only" for="vf-oe">OE number</label>
            <input
              id="vf-oe"
              class="input mono sm:col-span-2"
              placeholder="OE number from your shaft, e.g. 26108834586"
              value={oe}
              onInput={(e) => setOe((e.target as HTMLInputElement).value)}
              autocomplete="off"
              inputmode="text"
            />
          </>
        )}
        <button type="submit" class="btn btn-primary h-[2.875rem]">
          <Icon name="search" size={18} />
          {tab === 'oe' ? 'Find part' : count > 0 ? `Show ${count} part${count === 1 ? '' : 's'}` : 'See options'}
        </button>
      </form>
      {chips.length > 0 && (
        <div class="flex flex-wrap items-center gap-1.5 px-1 pb-1 pt-3">
          <span class="mr-1 text-xs text-dim">Popular</span>
          {chips.map((c) => (
            <a
              href={`${base}/shop?vehicle=${c.slug}`}
              onClick={() => save(c.slug)}
              class="mono border border-line-strong px-2.5 py-1 text-[0.72rem] text-mute transition-colors hover:border-bone hover:text-bone"
            >
              {c.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
