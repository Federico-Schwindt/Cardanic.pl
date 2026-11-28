import { useEffect, useRef } from 'preact/hooks';
import { useStore } from '@nanostores/preact';
import { leadTimeDays } from '@cardanic/shared';
import { Icon } from '../ui/Icon.tsx';
import { $cart, $cartOpen, $cartSubtotal, addLine, removeLine, setQty, type CartLine } from '../../stores/cart.ts';
import { $zone, validZone, type Zone } from '../../stores/prefs.ts';
import { $cartCatalog } from '../../stores/catalog.ts';
import { ZONES, ZONE_SHORT, ZONE_TO } from '../../lib/delivery.ts';
import { waLink } from '../../lib/url.ts';
import { Money } from './Money.tsx';

/** Compact catalog row passed by the layout (no descriptions) for lead times and add-on suggestions. */
export type CartProduct = {
  slug: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  from: boolean;
  image?: string;
  lead: number;
  /** Vehicle slugs the product is listed for. */
  fit: string[];
  addons: string[];
};

type Props = { base: string; catalog?: CartProduct[]; zones?: Record<Zone, number>; waText?: string };

function leadLine(l: CartLine, p: CartProduct | undefined): string | null {
  if (l.config) {
    const { max } = leadTimeDays(l.config);
    return `Built to order · engineer check, then ships in ~${max} working days`;
  }
  if (!p) return null;
  if (p.category === 'service') return `Turnaround ~${p.lead} working days once your part arrives`;
  return `Built to order · ships in ~${p.lead} working days`;
}

export default function CartDrawer({ base, catalog = [], zones, waText }: Props) {
  const open = useStore($cartOpen);
  const lines = useStore($cart);
  const subtotal = useStore($cartSubtotal);
  const zone = validZone(useStore($zone));
  const panel = useRef<HTMLDivElement>(null);
  const bySlug = new Map(catalog.map((p) => [p.slug, p]));

  useEffect(() => $cartCatalog.set(catalog), [catalog]);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-cart-open', open);
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && $cartOpen.set(false);
    document.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    panel.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
      document.documentElement.removeAttribute('data-cart-open');
    };
  }, [open]);

  const inCart = new Set(lines.map((l) => l.slug).filter(Boolean));
  const addon = lines
    .flatMap((l) => (l.slug ? (bySlug.get(l.slug)?.addons ?? []) : []))
    .map((s) => bySlug.get(s))
    .find((p): p is CartProduct => Boolean(p) && !inCart.has(p!.slug));
  const shipping = zones?.[zone];
  const waCart = waLink(
    lines.length
      ? `Hi Cardanic, a question about my cart: ${lines.map((l) => `${l.qty} x ${l.name}${l.slug && bySlug.get(l.slug) ? ` (${bySlug.get(l.slug)!.sku})` : ''}`).join('; ')}. `
      : (waText ?? 'Hi Cardanic, a question: '),
  );

  return (
    <div class={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
      <div
        class={`absolute inset-0 bg-ink/70 transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
        onClick={() => $cartOpen.set(false)}
      />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Cart"
        class={`absolute right-0 top-0 flex h-full w-full max-w-[440px] flex-col border-l border-line bg-ink-2 outline-none transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${open ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <header class="flex h-16 shrink-0 items-center justify-between border-b border-line px-5">
          <h2 class="display-md text-lg">Cart</h2>
          <button type="button" class="inline-flex h-10 w-10 items-center justify-center text-mute hover:text-bone" onClick={() => $cartOpen.set(false)} aria-label="Close cart">
            <Icon name="x" size={22} />
          </button>
        </header>

        {lines.length === 0 ? (
          <div class="flex flex-1 flex-col items-start justify-center gap-5 px-6">
            <p class="display-md text-2xl">Nothing in here yet.</p>
            <p class="max-w-[32ch] text-mute">Find the shaft for your car, or spec a custom one by length, tube and joints.</p>
            <div class="flex gap-2">
              <a class="btn btn-primary" href={`${base}/shop`}>Shop</a>
              <a class="btn btn-ghost" href={`${base}/custom`}>Build custom</a>
            </div>
            <a href={waCart} target="_blank" rel="noopener" class="inline-flex items-center gap-2 text-sm text-mute hover:text-bone">
              <Icon name="whatsapp" size={17} /> Questions? WhatsApp
            </a>
          </div>
        ) : (
          <>
            <div class="flex-1 overflow-y-auto px-5">
              <ul>
                {lines.map((l) => {
                  const lead = leadLine(l, l.slug ? bySlug.get(l.slug) : undefined);
                  return (
                    <li key={l.key} class="grid grid-cols-[72px_1fr] gap-4 border-b border-line py-5">
                      <div class="h-[72px] w-[72px] overflow-hidden rounded-[2px] bg-ink-3">
                        {l.image ? (
                          <img src={`${base}/img/${l.image}-480.webp`} alt="" class="h-full w-full object-cover" loading="lazy" />
                        ) : (
                          <div class="flex h-full items-center justify-center">
                            <span class="mono text-[0.6rem] text-signal">CUSTOM</span>
                          </div>
                        )}
                      </div>
                      <div class="min-w-0">
                        <div class="flex items-start justify-between gap-3">
                          <p class="text-sm font-semibold leading-snug">{l.name}</p>
                          <button type="button" onClick={() => removeLine(l.key)} class="text-dim hover:text-err" aria-label={`Remove ${l.name}`}>
                            <Icon name="trash" size={17} />
                          </button>
                        </div>
                        {l.meta && <p class="mono mt-1 text-[0.7rem] leading-relaxed text-mute">{l.meta}</p>}
                        {lead && (
                          <p class="mt-1 flex items-center gap-1.5 text-[0.72rem] text-mute">
                            <Icon name="clock" size={13} /> {lead}
                          </p>
                        )}
                        <div class="mt-3 flex items-center justify-between">
                          <div class="inline-flex items-center border border-line-strong">
                            <button type="button" class="inline-flex h-8 w-8 items-center justify-center text-mute hover:text-bone" onClick={() => setQty(l.key, l.qty - 1)} aria-label="Decrease quantity">
                              <Icon name="minus" size={14} />
                            </button>
                            <span class="mono w-8 text-center text-sm">{l.qty}</span>
                            <button type="button" class="inline-flex h-8 w-8 items-center justify-center text-mute hover:text-bone" onClick={() => setQty(l.key, l.qty + 1)} aria-label="Increase quantity">
                              <Icon name="plus" size={14} />
                            </button>
                          </div>
                          <span class="text-sm font-semibold">
                            <Money eur={l.unitPriceEur * l.qty} />
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {addon && (
                <div class="my-5 rounded-[2px] border border-line bg-ink-3/60 p-3">
                  <p class="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-dim">Often fitted together</p>
                  <div class="mt-2 grid grid-cols-[48px_1fr_auto] items-center gap-3">
                    <a href={`${base}/p/${addon.slug}`} class="h-12 w-12 overflow-hidden rounded-[2px] bg-ink-4">
                      {addon.image && <img src={`${base}/img/${addon.image}-480.webp`} alt="" class="h-full w-full object-cover" loading="lazy" />}
                    </a>
                    <a href={`${base}/p/${addon.slug}`} class="min-w-0 text-sm leading-snug hover:text-signal">
                      <span class="block truncate font-semibold">{addon.name}</span>
                      <span class="text-xs text-mute">
                        <Money eur={addon.price} from={addon.from} />
                      </span>
                    </a>
                    {addon.from ? (
                      <a href={`${base}/p/${addon.slug}`} class="btn btn-ghost h-9 px-3 text-xs">View</a>
                    ) : (
                      <button
                        type="button"
                        class="btn btn-ghost h-9 px-3 text-xs"
                        onClick={() => addLine({ key: `p:${addon.slug}`, slug: addon.slug, name: addon.name, unitPriceEur: addon.price, image: addon.image })}
                        aria-label={`Add ${addon.name} to cart`}
                      >
                        <Icon name="plus" size={14} /> Add
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            <footer class="shrink-0 border-t border-line p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              <div class="flex items-baseline justify-between">
                <span class="text-sm text-mute">Subtotal</span>
                <span class="text-xl font-semibold">
                  <Money eur={subtotal} />
                </span>
              </div>
              {shipping !== undefined && (
                <div class="mt-2 flex items-center justify-between gap-3 text-sm">
                  <span class="text-mute">
                    Shipping {ZONE_TO[zone]} <span class="mono text-bone"><Money eur={shipping} /></span>
                  </span>
                  <div class="inline-flex rounded-[2px] border border-line" role="radiogroup" aria-label="Shipping zone">
                    {ZONES.map((z) => (
                      <button
                        type="button"
                        role="radio"
                        aria-checked={zone === z}
                        onClick={() => $zone.set(z)}
                        class={`h-7 px-2 text-[0.68rem] font-semibold transition-colors ${zone === z ? 'bg-bone text-ink' : 'text-mute hover:text-bone'}`}
                      >
                        {ZONE_SHORT[z]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <p class="mt-2 text-xs text-dim">Final shipping is set by your country at checkout. Custom shafts are checked by our engineers before production.</p>
              <a href={`${base}/checkout`} class="btn btn-primary mt-4 w-full">
                Checkout
              </a>
              <a href={waCart} target="_blank" rel="noopener" class="mt-3 flex items-center justify-center gap-2 text-sm text-mute hover:text-bone">
                <Icon name="whatsapp" size={17} /> Questions? WhatsApp
              </a>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
