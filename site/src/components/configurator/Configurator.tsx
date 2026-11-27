import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  LABELS, MATERIALS, ODS, WALLS, JOINTS, ENDS, SUPPORTS, POWERS, priceShaft, criticalSpeedRpm, validateShaft, ratedHp,
  type PricingRules, type ShaftConfig,
} from '@cardanic/shared';
import { ShaftDrawing } from './ShaftDrawing.tsx';
import { Money } from '../cart/Money.tsx';
import { Icon } from '../ui/Icon.tsx';
import { addLine, configKey } from '../../stores/cart.ts';
import { api, ApiError } from '../../lib/api.ts';

const DEFAULT: ShaftConfig = {
  construction: 'one_piece', lengthMm: 1400, material: 'steel', odMm: 76.2, wallMm: 2.1, frontJoint: 'ujoint_1350',
  rearJoint: 'ujoint_1350', frontEnd: 'flange', rearEnd: 'slip_yoke', powerHp: 750, maxRpm: 7000,
};
const PRESETS: Record<string, Partial<ShaftConfig>> = {
  'custom-two-piece-driveshaft': { construction: 'two_piece', lengthMm: 1700, material: 'chromoly', odMm: 89, wallMm: 3.0, frontJoint: 'flex_disc', rearJoint: 'ujoint_1350', centerSupport: 'cardanic_pu', powerHp: 1000, maxRpm: 7500 },
  'aluminium-one-piece-driveshaft': { material: 'aluminium', odMm: 101.6, wallMm: 3.0, powerHp: 750, lengthMm: 1450 },
  'bmw-e36-one-piece-driveshaft': { material: 'chromoly', odMm: 89, wallMm: 3.0, powerHp: 1000, lengthMm: 1380, frontJoint: 'flex_disc', maxRpm: 7800 },
};

function Seg<T extends string | number>({ label, value, options, onChange, fmt, disabled }: { label: string; value: T; options: readonly T[]; onChange: (v: T) => void; fmt?: (v: T) => string; disabled?: (v: T) => boolean }) {
  return (
    <fieldset class="grid gap-2">
      <legend class="field-label mb-2">{label}</legend>
      <div class="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const off = disabled?.(o);
          return (
            <button
              type="button"
              disabled={off}
              onClick={() => onChange(o)}
              aria-pressed={value === o}
              class={`h-10 rounded-[2px] border px-3.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${value === o ? 'border-signal bg-signal/10 text-bone' : 'border-line-strong text-mute hover:border-bone hover:text-bone'}`}
            >
              {fmt ? fmt(o) : String(o)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Sel<T extends string>({ id, label, value, options, onChange, fmt }: { id: string; label: string; value: T; options: readonly T[]; onChange: (v: T) => void; fmt: (v: T) => string }) {
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <select id={id} class="input" value={value} onChange={(e) => onChange((e.target as HTMLSelectElement).value as T)}>
        {options.map((o) => (
          <option value={o}>{fmt(o)}</option>
        ))}
      </select>
    </div>
  );
}

export default function Configurator({ pricing, base, preset }: { pricing: PricingRules; base: string; preset?: string }) {
  const [cfg, setCfg] = useState<ShaftConfig>({ ...DEFAULT, ...(PRESETS[preset ?? ''] ?? {}) });
  // URL presets are applied after hydration so server and client markup match
  useEffect(() => {
    const from = new URLSearchParams(location.search).get('from') ?? '';
    if (!preset && PRESETS[from]) setCfg({ ...DEFAULT, ...PRESETS[from] });
  }, []);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quote, setQuote] = useState({ name: '', email: '', phone: '', message: '' });
  const [quoteState, setQuoteState] = useState<'idle' | 'sending' | 'sent' | string>('idle');
  const [added, setAdded] = useState(false);
  const set = <K extends keyof ShaftConfig>(k: K, v: ShaftConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));

  const price = useMemo(() => priceShaft(cfg, pricing), [cfg, pricing]);
  const issues = useMemo(() => validateShaft(cfg), [cfg]);
  const nc = useMemo(() => Math.round(criticalSpeedRpm(cfg)), [cfg]);
  const errors = issues.filter((i) => i.level === 'error');
  const margin = nc / cfg.maxRpm;
  const rating = ratedHp(cfg.material, cfg.odMm);

  const add = () => {
    const meta = `${LABELS.material[cfg.material]} Ø${cfg.odMm}×${cfg.wallMm} · ${cfg.lengthMm} mm · ${cfg.powerHp}HP${cfg.construction === 'two_piece' ? ' · two-piece' : ''}`;
    addLine({ key: configKey(cfg), config: cfg, name: `Custom ${cfg.construction === 'two_piece' ? 'two-piece' : 'one-piece'} driveshaft`, meta, unitPriceEur: price.totalEur });
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  const sendQuote = async (e: Event) => {
    e.preventDefault();
    setQuoteState('sending');
    try {
      await api('/quotes', { body: { ...quote, phone: quote.phone || undefined, vehicle: cfg.vehicle || undefined, spec: cfg } });
      setQuoteState('sent');
    } catch (err) {
      setQuoteState(err instanceof ApiError ? err.message : 'Could not send. Try WhatsApp instead.');
    }
  };

  return (
    <div class="grid gap-12 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
      <form class="grid content-start gap-9" onSubmit={(e) => e.preventDefault()}>
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="field">
            <label for="c-veh">Vehicle (optional)</label>
            <input id="c-veh" class="input" placeholder="BMW M3 G80 xDrive" value={cfg.vehicle ?? ''} onInput={(e) => set('vehicle', (e.target as HTMLInputElement).value)} />
          </div>
          <div class="field">
            <label for="c-oe">OE number (optional)</label>
            <input id="c-oe" class="input mono" placeholder="26108834586" value={cfg.oe ?? ''} onInput={(e) => set('oe', (e.target as HTMLInputElement).value)} />
          </div>
        </div>

        <Seg label="Construction" value={cfg.construction} options={['one_piece', 'two_piece'] as const} fmt={(v) => LABELS.construction[v]}
          onChange={(v) => setCfg((c) => ({ ...c, construction: v, centerSupport: v === 'two_piece' ? c.centerSupport ?? 'cardanic_pu' : undefined }))} />

        <div class="grid gap-3">
          <div class="flex items-baseline justify-between">
            <label for="c-len" class="field-label">Overall length</label>
            <div class="flex items-baseline gap-2">
              <input type="number" min={300} max={2200} step={1} value={cfg.lengthMm} aria-label="Length in millimetres"
                class="input mono h-9 w-24 text-right" onInput={(e) => { const v = Number((e.target as HTMLInputElement).value); if (v >= 300 && v <= 2200) set('lengthMm', Math.round(v)); }} />
              <span class="text-sm text-mute">mm</span>
            </div>
          </div>
          <input id="c-len" type="range" min={300} max={2200} step={5} value={cfg.lengthMm} onInput={(e) => set('lengthMm', Number((e.target as HTMLInputElement).value))} class="w-full accent-[#ff5b14]" />
          <p class="text-xs text-dim">Measured flange face to flange face (or to the slip yoke seat).</p>
        </div>

        <Seg label="Tube material" value={cfg.material} options={MATERIALS} fmt={(v) => LABELS.material[v]} onChange={(v) => set('material', v)} />
        <div class="grid gap-9 sm:grid-cols-2">
          <Seg label="Tube OD (mm)" value={cfg.odMm} options={ODS} onChange={(v) => set('odMm', v)} disabled={(v) => ratedHp(cfg.material, v) === undefined} />
          <Seg label="Wall (mm)" value={cfg.wallMm} options={WALLS} fmt={(v) => v.toFixed(2).replace(/0$/, '')} onChange={(v) => set('wallMm', v)} />
        </div>

        <div class="grid gap-4 sm:grid-cols-2">
          <Sel id="c-fj" label="Front joint" value={cfg.frontJoint} options={JOINTS} fmt={(v) => LABELS.joint[v]} onChange={(v) => set('frontJoint', v)} />
          <Sel id="c-rj" label="Rear joint" value={cfg.rearJoint} options={JOINTS.filter((j) => j !== 'flex_disc')} fmt={(v) => LABELS.joint[v]} onChange={(v) => set('rearJoint', v)} />
          <Sel id="c-fe" label="Front end" value={cfg.frontEnd} options={ENDS} fmt={(v) => LABELS.end[v]} onChange={(v) => set('frontEnd', v)} />
          <Sel id="c-re" label="Rear end" value={cfg.rearEnd} options={ENDS} fmt={(v) => LABELS.end[v]} onChange={(v) => set('rearEnd', v)} />
        </div>

        {cfg.construction === 'two_piece' && (
          <Seg label="Center support" value={cfg.centerSupport ?? 'cardanic_pu'} options={SUPPORTS} fmt={(v) => LABELS.support[v]} onChange={(v) => set('centerSupport', v)} />
        )}

        <div class="grid gap-9 sm:grid-cols-[1.4fr_1fr]">
          <Seg label="Power target" value={cfg.powerHp} options={POWERS} fmt={(v) => (v === 500 ? '≤500 HP' : `${v}HP+`)} onChange={(v) => set('powerHp', v)} />
          <div class="field">
            <label for="c-rpm">Max engine RPM</label>
            <input id="c-rpm" type="number" class="input mono" min={3000} max={12000} step={100} value={cfg.maxRpm}
              onInput={(e) => { const v = Number((e.target as HTMLInputElement).value); if (v >= 3000 && v <= 12000) set('maxRpm', v); }} />
          </div>
        </div>
      </form>

      <aside class="lg:sticky lg:top-28 lg:self-start">
        <div class="rounded-[2px] border border-line bg-ink-2 p-4 md:p-6">
          <ShaftDrawing cfg={cfg} class="w-full" />
          <div class="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-[2px] border border-line bg-line text-center">
            <div class="bg-ink p-3">
              <p class="text-[0.68rem] text-dim">Critical speed</p>
              <p class={`mono mt-1 text-sm ${margin < 1.15 ? 'text-warn' : 'text-bone'}`}>{nc.toLocaleString('en')} rpm</p>
            </div>
            <div class="bg-ink p-3">
              <p class="text-[0.68rem] text-dim">Safety margin</p>
              <p class={`mono mt-1 text-sm ${margin < 1.15 ? 'text-warn' : 'text-ok'}`}>×{margin.toFixed(2)}</p>
            </div>
            <div class="bg-ink p-3">
              <p class="text-[0.68rem] text-dim">Tube rating</p>
              <p class={`mono mt-1 text-sm ${rating !== undefined && cfg.powerHp > rating ? 'text-warn' : 'text-bone'}`}>{rating ? `${rating} HP` : 'n/a'}</p>
            </div>
          </div>
        </div>

        {issues.length > 0 && (
          <ul class="mt-4 grid gap-2" aria-live="polite">
            {issues.map((i) => (
              <li class={`flex gap-3 rounded-[2px] border p-3 text-sm ${i.level === 'error' ? 'border-err/40 text-err' : 'border-warn/40 text-warn'}`}>
                <Icon name="warning" size={18} /> <span>{i.message}</span>
              </li>
            ))}
          </ul>
        )}

        <div class="mt-6 rounded-[2px] border border-line p-5">
          <ul class="grid gap-2 text-sm">
            {price.lines.map((l) => (
              <li class="flex justify-between gap-6">
                <span class="text-mute">{l.label}</span>
                <span class="mono shrink-0">{l.eur === 0 ? 'included' : <Money eur={l.eur} />}</span>
              </li>
            ))}
          </ul>
          <div class="mt-4 flex items-baseline justify-between border-t border-line pt-4">
            <span class="text-sm text-mute">Total</span>
            <span class="text-3xl font-semibold"><Money eur={price.totalEur} /></span>
          </div>
          <p class="mt-1 text-xs text-dim">Estimate. Our engineers verify every custom spec before production.</p>
          <div class="mt-5 flex flex-wrap gap-3">
            <button type="button" class="btn btn-primary" disabled={errors.length > 0} onClick={add}>
              {added ? <><Icon name="check" size={18} /> Added to cart</> : 'Add to cart'}
            </button>
            <button type="button" class="btn btn-ghost" onClick={() => setQuoteOpen(!quoteOpen)}>Request a quote</button>
          </div>
        </div>

        {quoteOpen && (
          <form class="mt-4 grid gap-4 rounded-[2px] border border-line p-5" onSubmit={sendQuote}>
            {quoteState === 'sent' ? (
              <p class="text-ok">Thanks. Your spec was sent; we reply by email within one working day.</p>
            ) : (
              <>
                <div class="grid gap-4 sm:grid-cols-2">
                  <div class="field"><label for="q-name">Name</label><input id="q-name" class="input" required minLength={2} value={quote.name} onInput={(e) => setQuote((prev) => ({ ...prev, name: (e.target as HTMLInputElement).value }))} /></div>
                  <div class="field"><label for="q-email">Email</label><input id="q-email" type="email" class="input" required value={quote.email} onInput={(e) => setQuote((prev) => ({ ...prev, email: (e.target as HTMLInputElement).value }))} /></div>
                </div>
                <div class="field"><label for="q-msg">Notes</label><textarea id="q-msg" class="input" required minLength={5} placeholder="Gearbox, diff, current power, how the car is used..." value={quote.message} onInput={(e) => setQuote((prev) => ({ ...prev, message: (e.target as HTMLTextAreaElement).value }))} /></div>
                <p class="text-xs text-dim">Concept demo: requests are stored for the demo only. No real personal data needed.</p>
                {quoteState !== 'idle' && quoteState !== 'sending' && <p class="field-error">{quoteState}</p>}
                <button type="submit" class="btn btn-primary justify-self-start" disabled={quoteState === 'sending'}>{quoteState === 'sending' ? 'Sending...' : 'Send spec'}</button>
              </>
            )}
          </form>
        )}
      </aside>
    </div>
  );
}
