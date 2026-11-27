import { useMemo, useState } from 'preact/hooks';
import { Icon } from '../ui/Icon.tsx';

type Vehicle = { slug: string; make: string; model: string; generation: string; years: string };

export default function VehicleFinder({ vehicles, base }: { vehicles: Vehicle[]; base: string }) {
  const makes = useMemo(() => [...new Set(vehicles.map((v) => v.make))].sort(), [vehicles]);
  const [make, setMake] = useState('');
  const [slug, setSlug] = useState('');
  const [oe, setOe] = useState('');
  const models = vehicles.filter((v) => v.make === make);

  const go = (e: Event) => {
    e.preventDefault();
    const q = new URLSearchParams();
    if (oe.trim()) q.set('q', oe.trim());
    else if (slug) q.set('vehicle', slug);
    else if (make) q.set('make', make);
    location.href = `${base}/shop${q.size ? `?${q}` : ''}`;
  };

  return (
    <form onSubmit={go} class="grid gap-4 md:grid-cols-[1fr_1.3fr_auto_1.3fr_auto] md:items-end">
      <div class="field">
        <label for="vf-make">Make</label>
        <select id="vf-make" class="input" value={make} onChange={(e) => (setMake((e.target as HTMLSelectElement).value), setSlug(''))}>
          <option value="">Any make</option>
          {makes.map((m) => (
            <option value={m}>{m}</option>
          ))}
        </select>
      </div>
      <div class="field">
        <label for="vf-model">Model</label>
        <select id="vf-model" class="input" value={slug} disabled={!make} onChange={(e) => setSlug((e.target as HTMLSelectElement).value)}>
          <option value="">{make ? 'Any model' : 'Choose a make first'}</option>
          {models.map((v) => (
            <option value={v.slug}>
              {v.model} {v.generation} {v.years ? `(${v.years})` : ''}
            </option>
          ))}
        </select>
      </div>
      <p class="hidden pb-3.5 text-center text-xs uppercase tracking-[0.08em] text-dim md:block">or</p>
      <div class="field">
        <label for="vf-oe">OE number</label>
        <input id="vf-oe" class="input mono" placeholder="e.g. 26108834586" value={oe} onInput={(e) => setOe((e.target as HTMLInputElement).value)} autocomplete="off" />
      </div>
      <button type="submit" class="btn btn-primary h-[2.875rem]">
        <Icon name="search" size={18} /> Show parts
      </button>
    </form>
  );
}
