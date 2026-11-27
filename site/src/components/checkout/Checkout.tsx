import { useState } from 'preact/hooks';
import { useStore } from '@nanostores/preact';
import { $cart, $cartSubtotal, clearCart } from '../../stores/cart.ts';
import { $currency, $session } from '../../stores/session.ts';
import { Money } from '../cart/Money.tsx';
import { Icon } from '../ui/Icon.tsx';
import { api, ApiError } from '../../lib/api.ts';

type Zone = 'PL' | 'EU' | 'WORLD';
const ZONE_LABEL: Record<Zone, string> = { PL: 'Poland', EU: 'European Union', WORLD: 'Rest of the world' };
const METHODS = [
  { id: 'card', label: 'Card' },
  { id: 'blik', label: 'BLIK' },
  { id: 'p24', label: 'Przelewy24' },
] as const;

export default function Checkout({ zones, base }: { zones: Record<Zone, number>; base: string }) {
  const lines = useStore($cart);
  const subtotal = useStore($cartSubtotal);
  const session = useStore($session);
  const currency = useStore($currency);
  const [zone, setZone] = useState<Zone>('PL');
  const [method, setMethod] = useState<(typeof METHODS)[number]['id']>('card');
  const [state, setState] = useState<'idle' | 'paying' | 'error'>('idle');
  const [error, setError] = useState('');
  const [f, setF] = useState({
    email: session?.user.email ?? '', name: session?.user.name ?? '', company: '', line1: '', city: '', postcode: '', country: 'Poland', phone: '', notes: '',
  });
  const up = (k: keyof typeof f) => (e: Event) => {
    const v = (e.target as HTMLInputElement).value;
    setF((prev) => ({ ...prev, [k]: v }));
  };
  const shipping = zones[zone];
  const hasCustom = lines.some((l) => l.config);

  if (!lines.length) {
    return (
      <div class="py-24">
        <p class="display-md text-3xl">Your cart is empty.</p>
        <a href={`${base}/shop`} class="btn btn-primary mt-8">Shop</a>
      </div>
    );
  }

  const submit = async (e: Event) => {
    e.preventDefault();
    setState('paying');
    setError('');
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
          notes: f.notes || undefined,
          address: { name: f.name, company: f.company || undefined, line1: f.line1, city: f.city, postcode: f.postcode, country: f.country, phone: f.phone || undefined },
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
    <form onSubmit={submit} class="grid gap-12 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
      <div class="grid content-start gap-10">
        <p class="rounded-[2px] border border-line bg-ink-2 p-4 text-sm text-mute">
          Concept demo: payment is simulated and no card is charged. Use test details; real personal data is not needed.
        </p>

        <fieldset class="grid gap-4">
          <legend class="display-md mb-2 text-xl">Contact</legend>
          <div class="field"><label for="co-email">Email</label><input id="co-email" type="email" required class="input" value={f.email} onInput={up('email')} autocomplete="email" /></div>
        </fieldset>

        <fieldset class="grid gap-4">
          <legend class="display-md mb-2 text-xl">Shipping</legend>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="field"><label for="co-name">Full name</label><input id="co-name" required minLength={2} class="input" value={f.name} onInput={up('name')} autocomplete="name" /></div>
            <div class="field"><label for="co-company">Company (optional)</label><input id="co-company" class="input" value={f.company} onInput={up('company')} autocomplete="organization" /></div>
          </div>
          <div class="field"><label for="co-line1">Street and number</label><input id="co-line1" required minLength={2} class="input" value={f.line1} onInput={up('line1')} autocomplete="address-line1" /></div>
          <div class="grid gap-4 sm:grid-cols-3">
            <div class="field"><label for="co-pc">Postcode</label><input id="co-pc" required minLength={2} class="input" value={f.postcode} onInput={up('postcode')} autocomplete="postal-code" /></div>
            <div class="field"><label for="co-city">City</label><input id="co-city" required class="input" value={f.city} onInput={up('city')} autocomplete="address-level2" /></div>
            <div class="field"><label for="co-country">Country</label><input id="co-country" required minLength={2} class="input" value={f.country} onInput={up('country')} autocomplete="country-name" /></div>
          </div>
          <div class="field"><label for="co-phone">Phone (optional)</label><input id="co-phone" class="input" value={f.phone} onInput={up('phone')} autocomplete="tel" /></div>
          <div class="grid gap-2">
            <span class="field-label">Delivery zone</span>
            <div class="grid gap-2 sm:grid-cols-3">
              {(Object.keys(ZONE_LABEL) as Zone[]).map((z) => (
                <label class={`flex cursor-pointer items-center justify-between gap-3 rounded-[2px] border p-3 text-sm ${zone === z ? 'border-signal' : 'border-line-strong'}`}>
                  <span class="flex items-center gap-2"><input type="radio" name="zone" class="accent-[#ff5b14]" checked={zone === z} onChange={() => setZone(z)} /> {ZONE_LABEL[z]}</span>
                  <span class="mono text-xs"><Money eur={zones[z]} /></span>
                </label>
              ))}
            </div>
          </div>
        </fieldset>

        <fieldset class="grid gap-4">
          <legend class="display-md mb-2 text-xl">Payment</legend>
          <div class="grid grid-cols-3 gap-2" role="radiogroup">
            {METHODS.map((m) => (
              <button type="button" role="radio" aria-checked={method === m.id} onClick={() => setMethod(m.id)}
                class={`h-12 rounded-[2px] border text-sm font-semibold ${method === m.id ? 'border-signal bg-signal/10' : 'border-line-strong text-mute'}`}>{m.label}</button>
            ))}
          </div>
          {method === 'card' && <p class="text-sm text-mute">A card form from the payment provider would open here. In this demo the payment is approved automatically.</p>}
          {method === 'blik' && <p class="text-sm text-mute">You would confirm a 6-digit BLIK code in your banking app. In this demo the payment is approved automatically.</p>}
          {method === 'p24' && <p class="text-sm text-mute">You would be redirected to your bank via Przelewy24. In this demo the payment is approved automatically.</p>}
          <div class="field"><label for="co-notes">Order notes (optional)</label><textarea id="co-notes" class="input" value={f.notes} onInput={up('notes')} /></div>
        </fieldset>
      </div>

      <aside class="lg:sticky lg:top-28 lg:self-start">
        <div class="rounded-[2px] border border-line bg-ink-2 p-6">
          <h2 class="display-md text-xl">Order summary</h2>
          <ul class="mt-5 divide-y divide-line">
            {lines.map((l) => (
              <li class="flex justify-between gap-4 py-3 text-sm">
                <span>
                  <span class="font-semibold">{l.qty} × {l.name}</span>
                  {l.meta && <span class="mono mt-1 block text-[0.7rem] text-mute">{l.meta}</span>}
                </span>
                <span class="mono shrink-0"><Money eur={l.unitPriceEur * l.qty} /></span>
              </li>
            ))}
          </ul>
          <dl class="mt-4 grid gap-2 border-t border-line pt-4 text-sm">
            <div class="flex justify-between"><dt class="text-mute">Subtotal</dt><dd class="mono"><Money eur={subtotal} /></dd></div>
            <div class="flex justify-between"><dt class="text-mute">Shipping ({ZONE_LABEL[zone]})</dt><dd class="mono"><Money eur={shipping} /></dd></div>
            <div class="flex items-baseline justify-between border-t border-line pt-3"><dt>Total</dt><dd class="text-2xl font-semibold"><Money eur={subtotal + shipping} /></dd></div>
          </dl>
          {hasCustom && <p class="mt-3 flex gap-2 text-xs text-mute"><Icon name="wrench" size={16} /> Custom shafts go to engineering review before production. Prices are re-checked by the server.</p>}
          {state === 'error' && <p class="field-error mt-4">{error}</p>}
          <button type="submit" class="btn btn-primary mt-6 w-full" disabled={state === 'paying'}>
            <Icon name="lock" size={18} /> {state === 'paying' ? 'Processing payment...' : 'Pay now'}
          </button>
        </div>
      </aside>
    </form>
  );
}
