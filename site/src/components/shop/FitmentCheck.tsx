import { useState } from 'preact/hooks';
import { useStore } from '@nanostores/preact';
import { Icon } from '../ui/Icon.tsx';
import { useHydrated } from '../../lib/hydrated.ts';
import { normOe } from '../../lib/delivery.ts';
import { waLink } from '../../lib/url.ts';
import { $vehicle, saveVehicle, validVehicle } from '../../stores/prefs.ts';

type Car = { slug: string; label: string; make: string };
type OeRow = { slug: string; name: string; oe: string[] };
type Props = {
  /** Cars this product is listed for, label "BMW M240i G42 (2022+)". */
  fits: Car[];
  /** Every car in the catalog, for "Check yours". */
  vehicles: Car[];
  oe: string[];
  /** Other products with OE numbers (normalised), so a wrong OE can point to the right part. */
  oeIndex: OeRow[];
  name: string;
  sku: string;
  base: string;
};

type Result =
  | { kind: 'fits'; text: string }
  | { kind: 'nofit-car'; car: Car }
  | { kind: 'nofit-oe-other'; oe: string; other: OeRow }
  | { kind: 'nofit-oe'; oe: string };

const chipLabel = (label: string) => label.replace(/\s\((.+)\)$/, ' $1');

export default function FitmentCheck({ fits, vehicles, oe, oeIndex, name, sku, base }: Props) {
  const hydrated = useHydrated();
  const stored = validVehicle(useStore($vehicle));
  const saved = hydrated ? stored : null;
  const [open, setOpen] = useState(false);
  const [carSlug, setCarSlug] = useState('');
  const [oeInput, setOeInput] = useState('');
  const [result, setResult] = useState<Result | null>(null);

  const fitSlugs = new Set(fits.map((f) => f.slug));
  const others = vehicles.filter((v) => !fitSlugs.has(v.slug));
  const savedFits = saved ? fitSlugs.has(saved.slug) : null;
  const firstOe = oe[0];

  const pickCar = (slug: string) => {
    setCarSlug(slug);
    const car = vehicles.find((v) => v.slug === slug);
    if (!car) return setResult(null);
    saveVehicle({ slug: car.slug, label: car.label });
    setResult(fitSlugs.has(slug) ? { kind: 'fits', text: `${car.label} is listed for this part.` } : { kind: 'nofit-car', car });
  };

  const checkOe = (e: Event) => {
    e.preventDefault();
    const n = normOe(oeInput);
    if (n.length < 4) return;
    const mine = oe.find((o) => normOe(o) === n) ?? oe.find((o) => normOe(o).includes(n) || n.includes(normOe(o)));
    if (mine) {
      if (fits.length === 1) {
        saveVehicle({ slug: fits[0]!.slug, label: fits[0]!.label });
        setCarSlug(fits[0]!.slug);
      }
      return setResult({ kind: 'fits', text: `OE ${mine} is the part this shaft replaces.` });
    }
    const other = oeIndex.find((r) => r.oe.some((o) => o === n || (n.length >= 6 && o.includes(n))));
    setResult(other ? { kind: 'nofit-oe-other', oe: oeInput.trim(), other } : { kind: 'nofit-oe', oe: oeInput.trim() });
  };

  const fitsText = fits.length ? `Fits ${chipLabel(fits[0]!.label)}${fits.length > 1 ? ` +${fits.length - 1} more` : ''}` : '';

  return (
    <div class="mt-4">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        {saved && savedFits !== null ? (
          <p
            class={`inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[2px] border px-2.5 py-1.5 text-[0.8rem] ${savedFits ? 'border-ok/40 bg-ok/10 text-bone' : 'border-warn/40 bg-warn/10 text-bone'}`}
          >
            <span class={savedFits ? 'text-ok' : 'text-warn'}>
              <Icon name={savedFits ? 'check' : 'warning'} size={15} />
            </span>
            {savedFits ? `Fits your ${chipLabel(saved.label)}` : `Not listed for your ${chipLabel(saved.label)}`}
            {firstOe && <span class="mono whitespace-nowrap text-[0.72rem] text-mute">· OE {firstOe}</span>}
          </p>
        ) : (
          (fitsText || firstOe) && (
            <p class="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[2px] border border-line bg-ink-3 px-2.5 py-1.5 text-[0.8rem] text-bone">
              <Icon name="car-profile" size={15} class="text-mute" />
              {fitsText}
              {firstOe && (
                <span class="mono whitespace-nowrap text-[0.72rem] text-mute">
                  {fitsText ? '· ' : ''}OE {firstOe}
                </span>
              )}
            </p>
          )
        )}
        {saved && savedFits === false && (
          <a href={`${base}/shop?vehicle=${encodeURIComponent(saved.slug)}`} class="text-[0.8rem] text-mute underline decoration-line-strong underline-offset-4 hover:text-bone">
            Parts for your car
          </a>
        )}
        <button
          type="button"
          class="text-[0.8rem] font-semibold text-signal underline decoration-signal/40 underline-offset-4 hover:decoration-signal"
          aria-expanded={open}
          aria-controls="fit-check"
          onClick={() => setOpen((o) => !o)}
        >
          {saved ? 'Check another car' : 'Check yours'}
        </button>
      </div>

      {open && (
        <div id="fit-check" class="mt-3 grid gap-3 rounded-[2px] border border-line bg-ink-2 p-4">
          <div class="field">
            <label for="fc-car">Your car</label>
            <select id="fc-car" class="input" value={carSlug} onChange={(e) => pickCar((e.target as HTMLSelectElement).value)}>
              <option value="">Choose your car</option>
              {fits.length > 0 && (
                <optgroup label="Listed for this part">
                  {fits.map((v) => (
                    <option value={v.slug}>{v.label}</option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Other cars">
                {others.map((v) => (
                  <option value={v.slug}>{v.label}</option>
                ))}
              </optgroup>
            </select>
          </div>
          <form class="field" onSubmit={checkOe}>
            <label for="fc-oe">Or your OE number</label>
            <div class="flex gap-2">
              <input
                id="fc-oe"
                class="input mono"
                placeholder={firstOe ? `e.g. ${firstOe}` : 'OE number from your old shaft'}
                value={oeInput}
                onInput={(e) => setOeInput((e.target as HTMLInputElement).value)}
                autocomplete="off"
              />
              <button type="submit" class="btn btn-ghost h-[2.875rem] shrink-0 px-4">
                Check
              </button>
            </div>
          </form>

          <div aria-live="polite">
            {result?.kind === 'fits' && (
              <p class="flex items-start gap-2 text-sm">
                <span class="mt-0.5 text-ok">
                  <Icon name="check" size={16} />
                </span>
                <span>
                  <strong class="font-semibold text-ok">Fits.</strong> {result.text}
                </span>
              </p>
            )}
            {result?.kind === 'nofit-car' && (
              <div class="grid gap-3 text-sm">
                <p class="flex items-start gap-2">
                  <span class="mt-0.5 text-warn">
                    <Icon name="warning" size={16} />
                  </span>
                  <span>
                    <strong class="font-semibold text-warn">Doesn't fit.</strong> This part is not listed for the {result.car.label}.
                  </span>
                </p>
                <div class="flex flex-wrap gap-2">
                  <a href={`${base}/shop?vehicle=${encodeURIComponent(result.car.slug)}`} class="btn btn-ghost h-10 px-4 text-sm">
                    Parts for the {result.car.label.replace(/\s\(.+\)$/, '')}
                  </a>
                  <a href={waLink(`Hi Cardanic, do you build a shaft for my ${result.car.label}? I was looking at ${name} (${sku}).`)} target="_blank" rel="noopener" class="btn btn-ghost h-10 px-4 text-sm">
                    <Icon name="whatsapp" size={16} /> Ask on WhatsApp
                  </a>
                </div>
              </div>
            )}
            {result?.kind === 'nofit-oe-other' && (
              <p class="flex items-start gap-2 text-sm">
                <span class="mt-0.5 text-warn">
                  <Icon name="warning" size={16} />
                </span>
                <span>
                  <strong class="font-semibold text-warn">Doesn't fit.</strong> OE {result.oe} matches{' '}
                  <a href={`${base}/p/${result.other.slug}`} class="underline decoration-line-strong underline-offset-4 hover:text-signal">
                    {result.other.name}
                  </a>
                  .
                </span>
              </p>
            )}
            {result?.kind === 'nofit-oe' && (
              <div class="grid gap-3 text-sm">
                <p class="flex items-start gap-2">
                  <span class="mt-0.5 text-warn">
                    <Icon name="warning" size={16} />
                  </span>
                  <span>
                    <strong class="font-semibold text-warn">Doesn't fit.</strong> OE {result.oe} is not listed for this part. We can build a shaft to that OE.
                  </span>
                </p>
                <div class="flex flex-wrap gap-2">
                  <a href={waLink(`Hi Cardanic, can you build a shaft for OE ${result.oe}?`)} target="_blank" rel="noopener" class="btn btn-ghost h-10 px-4 text-sm">
                    <Icon name="whatsapp" size={16} /> Send the OE on WhatsApp
                  </a>
                  <a href={`${base}/custom`} class="btn btn-ghost h-10 px-4 text-sm">
                    Configure a custom shaft
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
