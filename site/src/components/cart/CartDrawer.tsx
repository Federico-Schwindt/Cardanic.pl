import { useEffect, useRef } from 'preact/hooks';
import { useStore } from '@nanostores/preact';
import { Icon } from '../ui/Icon.tsx';
import { $cart, $cartOpen, $cartSubtotal, removeLine, setQty } from '../../stores/cart.ts';
import { Money } from './Money.tsx';

export default function CartDrawer({ base }: { base: string }) {
  const open = useStore($cartOpen);
  const lines = useStore($cart);
  const subtotal = useStore($cartSubtotal);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && $cartOpen.set(false);
    document.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    panel.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = '';
    };
  }, [open]);

  return (
    <div class={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
      <div
        class={`absolute inset-0 bg-ink/70 transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
        onClick={() => $cartOpen.set(false)}
      />
      <aside
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Cart"
        class={`absolute right-0 top-0 flex h-full w-full max-w-[440px] flex-col border-l border-line bg-ink-2 outline-none transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${open ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <header class="flex h-16 items-center justify-between border-b border-line px-5">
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
          </div>
        ) : (
          <>
            <ul class="flex-1 overflow-y-auto px-5">
              {lines.map((l) => (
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
              ))}
            </ul>
            <footer class="border-t border-line p-5">
              <div class="flex items-baseline justify-between">
                <span class="text-sm text-mute">Subtotal</span>
                <span class="text-xl font-semibold">
                  <Money eur={subtotal} />
                </span>
              </div>
              <p class="mt-1 text-xs text-dim">Shipping is calculated at checkout. Custom shafts are verified by our engineers before production.</p>
              <a href={`${base}/checkout`} class="btn btn-primary mt-4 w-full">
                Checkout
              </a>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}
