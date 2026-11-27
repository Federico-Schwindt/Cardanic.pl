import { useStore } from '@nanostores/preact';
import { Icon } from '../ui/Icon.tsx';
import { useHydrated } from '../../lib/hydrated.ts';
import { $cartCount, $cartOpen } from '../../stores/cart.ts';
import { $currency, $session } from '../../stores/session.ts';

export default function HeaderActions({ base }: { base: string }) {
  const hydrated = useHydrated();
  const count = useStore($cartCount) * (hydrated ? 1 : 0);
  const currency = hydrated ? useStore($currency) : (useStore($currency), 'EUR');
  const session = hydrated ? useStore($session) : (useStore($session), null);
  const initials = session?.user.name
    ?.split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div class="flex items-center gap-1">
      <button
        type="button"
        onClick={() => $currency.set(currency === 'EUR' ? 'PLN' : 'EUR')}
        class="mono hidden h-10 rounded-[2px] px-2.5 text-xs text-mute transition-colors hover:text-bone sm:inline-flex sm:items-center"
        aria-label={`Show prices in ${currency === 'EUR' ? 'PLN' : 'EUR'}`}
      >
        <span class={currency === 'EUR' ? 'text-bone' : ''}>EUR</span>
        <span class="mx-1 text-dim">/</span>
        <span class={currency === 'PLN' ? 'text-bone' : ''}>PLN</span>
      </button>
      <a href={`${base}/track`} class="hidden h-10 w-10 items-center justify-center text-mute transition-colors hover:text-bone md:inline-flex" aria-label="Track an order">
        <Icon name="package" size={21} />
      </a>
      <a
        href={`${base}/account`}
        class="inline-flex h-10 w-10 items-center justify-center text-mute transition-colors hover:text-bone"
        aria-label={session ? `Account: ${session.user.name}` : 'Sign in'}
      >
        {initials ? (
          <span class="mono inline-flex h-7 w-7 items-center justify-center rounded-full border border-line-strong text-[0.65rem] text-bone">{initials}</span>
        ) : (
          <Icon name="user" size={22} />
        )}
      </a>
      <button
        type="button"
        onClick={() => $cartOpen.set(true)}
        class="relative inline-flex h-10 items-center gap-2 rounded-[2px] pl-2 pr-1 text-bone"
        aria-label={`Open cart, ${count} item${count === 1 ? '' : 's'}`}
      >
        <Icon name="bag" size={22} />
        <span
          class={`mono inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[0.68rem] font-semibold transition-colors ${count ? 'bg-signal text-ink' : 'bg-ink-4 text-mute'}`}
        >
          {count}
        </span>
      </button>
    </div>
  );
}
