import { useEffect, useRef, useState } from 'preact/hooks';
import { useStore } from '@nanostores/preact';
import { $cart, $cartSubtotal, clearCart, type CartLine } from '../../stores/cart.ts';
import { $currency, $session } from '../../stores/session.ts';
import { $vehicle, $zone, validVehicle, validZone, type Zone } from '../../stores/prefs.ts';
import { $cartCatalog } from '../../stores/catalog.ts';
import type { CartProduct } from '../cart/CartDrawer.tsx';
import { EU_COUNTRIES, OTHER, WORLD_COUNTRIES, zoneFor } from '../../lib/countries.ts';
import { ZONE_LABEL } from '../../lib/delivery.ts';
import { waLink } from '../../lib/url.ts';
import { Money } from '../cart/Money.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, ApiError } from '../../lib/api.ts';

const METHODS = [
  { id: 'card', label: 'Card' },
  { id: 'blik', label: 'BLIK' },
  { id: 'p24', label: 'Przelewy24' },
] as const;
const NOTES_MAX = 1000;
const VEHICLE_MAX = 200;

/**
 * "BMW M240i G42 (2022+) · OE 26108834586" from the saved car and the OE numbers already in the cart.
 * The saved car is only used when it matches the cart: a part listed for it, or nothing car-specific in the cart.
 */
function vehiclePrefill(lines: CartLine[], catalog: CartProduct[]): string {
  const bySlug = new Map(catalog.map((p) => [p.slug, p]));
  const fits = lines.map((l) => (l.slug ? bySlug.get(l.slug)?.fit : undefined)).filter((f): f is string[] => Boolean(f?.length));
  const stored = validVehicle($vehicle.get());
  const saved = stored && (!fits.length || fits.some((f) => f.includes(stored.slug))) ? stored : null;
  const fromConfig = lines.map((l) => l.config?.vehicle).find(Boolean);
  const oes = [...new Set(lines.flatMap((l) => [l.config?.oe, l.meta?.match(/\bOE\s+([A-Z0-9 ]{4,})/i)?.[1]?.trim()]).filter(Boolean))];
  return [saved?.label ?? fromConfig, ...oes.map((o) => `OE ${o}`)].filter(Boolean).join(' · ').slice(0, VEHICLE_MAX);
}

function Summary({ lines, subtotal, shipping, zone }: { lines: CartLine[]; subtotal: number; shipping: number; zone: Zone }) {
  return (
    <>
      <ul class="divide-y divide-line">
        {lines.map((l) => (
          <li class="flex justify-between gap-4 py-3 text-sm">
            <span>
              <span class="font-semibold">
                {l.qty} × {l.name}
              </span>
              {l.meta && <span class="mono mt-1 block text-[0.7rem] text-mute">{l.meta}</span>}
            </span>
            <span class="mono shrink-0">
              <Money eur={l.unitPriceEur * l.qty} />
            </span>
          </li>
        ))}
      </ul>
      <dl class="mt-4 grid gap-2 border-t border-line pt-4 text-sm">
        <div class="flex justify-between">
          <dt class="text-mute">Subtotal</dt>
          <dd class="mono">
            <Money eur={subtotal} />
          </dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-mute">Shipping ({ZONE_LABEL[zone]})</dt>
          <dd class="mono">
            <Money eur={shipping} />
          </dd>
        </div>
        <div class="flex items-baseline justify-between border-t border-line pt-3">
          <dt>Total</dt>
          <dd class="text-2xl font-semibold">
            <Money eur={subtotal + shipping} />
          </dd>
        </div>
      </dl>
    </>
  );
}

export default function Checkout({ zones, base }: { zones: Record<Zone, number>; base: string }) {
  const lines = useStore($cart);
  const subtotal = useStore($cartSubtotal);
  const session = useStore($session);
  const currency = useStore($currency);
  const storedZone = validZone(useStore($zone));
  const [method, setMethod] = useState<(typeof METHODS)[number]['id']>('card');
  const [state, setState] = useState<'idle' | 'paying' | 'error'>('idle');
  const [error, setError] = useState('');
  const [f, setF] = useState(() => ({
    email: session?.user.email ?? '',
    name: session?.user.name ?? '',
    company: '',
    line1: '',
    city: '',
    postcode: '',
    // A zone picked earlier (product page, cart) other than Poland means we should ask for the country.
    country: validZone($zone.get()) === 'PL' ? 'Poland' : '',
    countryOther: '',
    phone: '',
    vehicle: vehiclePrefill($cart.get(), $cartCatalog.get()),
    notes: '',
  }));
  const vehicleTouched = useRef(false);
  const catalog = useStore($cartCatalog);
  // The cart drawer publishes the catalog after mount: refresh the prefill once it is there, unless the visitor typed already.
  useEffect(() => {
    if (!vehicleTouched.current && catalog.length) setF((prev) => ({ ...prev, vehicle: vehiclePrefill($cart.get(), catalog) }));
  }, [catalog]);
  const up = (k: keyof typeof f) => (e: Event) => {
    const v = (e.target as HTMLInputElement).value;
    if (k === 'vehicle') vehicleTouched.current = true;
    setF((prev) => ({ ...prev, [k]: v }));
  };
  const zone: Zone = f.country ? (f.country === OTHER ? 'WORLD' : zoneFor(f.country)) : storedZone;
  const shipping = zones[zone];
  const hasCustom = lines.some((l) => l.config);
  const items = lines.reduce((n, l) => n + l.qty, 0);

  if (!lines.length) {
    return (
      <div class="py-24">
        <p class="display-md text-3xl">Your cart is empty.</p>
        <a href={`${base}/shop`} class="btn btn-primary mt-8">
          Shop
        </a>
      </div>
    );
  }

  const onCountry = (e: Event) => {
    const country = (e.target as HTMLSelectElement).value;
    setF((prev) => ({ ...prev, country }));
    if (country) $zone.set(country === OTHER ? 'WORLD' : zoneFor(country));
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    setState('paying');
    setError('');
    // The order API has no vehicle field: the vehicle, VIN or OE travels in the order notes for the engineer check.
    const vehicle = f.vehicle.trim();
    const notes = [vehicle && `Vehicle / VIN / OE: ${vehicle}`, f.notes.trim()].filter(Boolean).join('\n').slice(0, NOTES_MAX);
    try {
      await new Promise((r) => setTimeout(r, 900)); // simulated payment provider round-trip
      const order = await api<{ number: string; status: string }>('/orders', {
        token: session?.token,
        body: {
          email: f.email,
          items: lines.map((l) => (l.config ? { config: l.config, qty: l.qty } : { slug: l.slug, qty: l.qty })),
          shippingZone: zone,
          currency,
          paymentMethod: method,
          notes: notes || undefined,
          address: {
            name: f.name,
            company: f.company || undefined,
            line1: f.line1,
            city: f.city,
            postcode: f.postcode,
            country: f.country === OTHER ? f.countryOther.trim() : f.country,
            phone: f.phone || undefined,
          },
        },
      });
      clearCart();
      location.href = `${base}/order?n=${encodeURIComponent(order.number)}&e=${encodeURIComponent(f.email)}`;
    } catch (err) {
      setState('error');
      setError(err instanceof ApiError ? err.message : 'Payment could not be completed.');
    }
  };

  return (
    <form onSubmit={submit} class="grid gap-10 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
      <details class="group rounded-[2px] border border-line bg-ink-2 lg:hidden">
        <summary class="flex cursor-pointer list-none items-center justify-between gap-4 p-4 [&::-webkit-details-marker]:hidden">
          <span class="flex items-center gap-2 text-sm">
            <Icon name="bag" size={18} class="text-mute" />
            <span>
              Order summary <span class="text-mute">({items} {items === 1 ? 'item' : 'items'})</span>
            </span>
            <span class="text-xs text-signal underline underline-offset-4 group-open:hidden">Show</span>
            <span class="hidden text-xs text-signal underline underline-offset-4 group-open:inline">Hide</span>
          </span>
          <span class="text-lg font-semibold">
            <Money eur={subtotal + shipping} />
          </span>
        </summary>
        <div class="border-t border-line px-4 pb-4">
          <Summary lines={lines} subtotal={subtotal} shipping={shipping} zone={zone} />
        </div>
      </details>

      <div class="grid content-start gap-10">
        <p class="rounded-[2px] border border-line bg-ink-2 p-4 text-sm text-mute">
          Concept demo: payment is simulated and no card is charged. Use test details; real personal data is not needed.
        </p>

        <fieldset class="grid gap-4">
          <legend class="display-md mb-2 text-xl">Contact</legend>
          <div class="field">
            <label for="co-email">Email</label>
            <input id="co-email" type="email" required class="input" value={f.email} onInput={up('email')} autocomplete="email" />
          </div>
          <div class="field">
            <label for="co-phone">
              WhatsApp / phone for build updates <span class="normal-case tracking-normal text-dim">(optional)</span>
            </label>
            <input id="co-phone" type="tel" class="input" value={f.phone} onInput={up('phone')} autocomplete="tel" placeholder="+48 600 000 000" maxLength={40} />
          </div>
        </fieldset>

        <fieldset class="grid gap-4">
          <legend class="display-md mb-2 text-xl">Your car</legend>
          <div class="field">
            <label for="co-vehicle">Vehicle / VIN / OE number</label>
            <input
              id="co-vehicle"
              class="input"
              value={f.vehicle}
              onInput={up('vehicle')}
              maxLength={VEHICLE_MAX}
              placeholder="e.g. BMW M240i G42 2022, or the OE number from your old shaft"
              autocomplete="off"
            />
            <p class="text-xs text-dim">Our engineer checks every order against your car before production.</p>
          </div>
        </fieldset>

        <fieldset class="grid gap-4">
          <legend class="display-md mb-2 text-xl">Shipping</legend>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="field">
              <label for="co-name">Full name</label>
              <input id="co-name" required minLength={2} class="input" value={f.name} onInput={up('name')} autocomplete="name" />
            </div>
            <div class="field">
              <label for="co-company">Company (optional)</label>
              <input id="co-company" class="input" value={f.company} onInput={up('company')} autocomplete="organization" />
            </div>
          </div>
          <div class="field">
            <label for="co-country">Country</label>
            <select id="co-country" required class="input" value={f.country} onChange={onCountry} autocomplete="country-name">
              <option value="" disabled>
                Choose your country
              </option>
              <option value="Poland">Poland</option>
              <optgroup label="European Union">
                {EU_COUNTRIES.map((c) => (
                  <option value={c}>{c}</option>
                ))}
              </optgroup>
              <optgroup label="Worldwide">
                {WORLD_COUNTRIES.map((c) => (
                  <option value={c}>{c}</option>
                ))}
              </optgroup>
              <option value={OTHER}>Other</option>
            </select>
          </div>
          {f.country === OTHER && (
            <div class="field">
              <label for="co-country-other">Country name</label>
              <input id="co-country-other" required minLength={2} maxLength={60} class="input" value={f.countryOther} onInput={up('countryOther')} />
            </div>
          )}
          <div class="field">
            <label for="co-line1">Street and number</label>
            <input id="co-line1" required minLength={2} class="input" value={f.line1} onInput={up('line1')} autocomplete="address-line1" />
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="field">
              <label for="co-pc">Postcode</label>
              <input id="co-pc" required minLength={2} class="input" value={f.postcode} onInput={up('postcode')} autocomplete="postal-code" />
            </div>
            <div class="field">
              <label for="co-city">City</label>
              <input id="co-city" required class="input" value={f.city} onInput={up('city')} autocomplete="address-level2" />
            </div>
          </div>
          <p class="flex items-center justify-between gap-3 rounded-[2px] border border-line px-3 py-2.5 text-sm" aria-live="polite">
            <span class="flex items-center gap-2 text-mute">
              <Icon name="truck" size={17} />
              {f.country ? <span>Delivery zone: {ZONE_LABEL[zone]}</span> : <span>Choose a country to set the delivery zone</span>}
            </span>
            <span class="mono">
              <Money eur={shipping} />
            </span>
          </p>
        </fieldset>

        <fieldset class="grid gap-4">
          <legend class="display-md mb-2 text-xl">Payment</legend>
          <div class="grid grid-cols-3 gap-2" role="radiogroup">
            {METHODS.map((m) => (
              <button
                type="button"
                role="radio"
                aria-checked={method === m.id}
                onClick={() => setMethod(m.id)}
                class={`h-12 rounded-[2px] border text-sm font-semibold ${method === m.id ? 'border-signal bg-signal/10' : 'border-line-strong text-mute'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {method === 'card' && <p class="text-sm text-mute">A card form from the payment provider would open here. In this demo the payment is approved automatically.</p>}
          {method === 'blik' && <p class="text-sm text-mute">You would confirm a 6-digit BLIK code in your banking app. In this demo the payment is approved automatically.</p>}
          {method === 'p24' && <p class="text-sm text-mute">You would be redirected to your bank via Przelewy24. In this demo the payment is approved automatically.</p>}
          <div class="field">
            <label for="co-notes">Order notes (optional)</label>
            <textarea id="co-notes" class="input" value={f.notes} onInput={up('notes')} maxLength={NOTES_MAX - VEHICLE_MAX - 30} />
          </div>
        </fieldset>
      </div>

      <aside class="lg:sticky lg:top-28 lg:self-start">
        <div class="rounded-[2px] border border-line bg-ink-2 p-6">
          <h2 class="display-md text-xl">Order summary</h2>
          <div class="mt-5 hidden lg:block">
            <Summary lines={lines} subtotal={subtotal} shipping={shipping} zone={zone} />
          </div>
          <dl class="mt-4 grid gap-2 text-sm lg:hidden">
            <div class="flex justify-between">
              <dt class="text-mute">Shipping ({ZONE_LABEL[zone]})</dt>
              <dd class="mono">
                <Money eur={shipping} />
              </dd>
            </div>
            <div class="flex items-baseline justify-between border-t border-line pt-3">
              <dt>Total</dt>
              <dd class="text-2xl font-semibold">
                <Money eur={subtotal + shipping} />
              </dd>
            </div>
          </dl>
          {hasCustom && (
            <p class="mt-3 flex gap-2 text-xs text-mute">
              <Icon name="wrench" size={16} /> Custom shafts go to engineering review before production. Prices are re-checked by the server.
            </p>
          )}
          {state === 'error' && <p class="field-error mt-4">{error}</p>}
          <button type="submit" class="btn btn-primary mt-6 w-full" disabled={state === 'paying'}>
            <Icon name="lock" size={18} /> {state === 'paying' ? 'Processing payment...' : 'Pay now'}
          </button>
          <p class="mt-3 text-center text-xs leading-relaxed text-mute">
            Payment is simulated in this demo · engineer check before production ·{' '}
            <a href={waLink('Hi Cardanic, a question about my order at checkout: ')} target="_blank" rel="noopener" class="underline decoration-line-strong underline-offset-4 hover:text-bone">
              reply on WhatsApp
            </a>
          </p>
        </div>
      </aside>
    </form>
  );
}
