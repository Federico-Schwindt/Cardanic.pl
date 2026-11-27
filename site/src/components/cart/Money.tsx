import { useStore } from '@nanostores/preact';
import { $currency, eurPlnRate } from '../../stores/session.ts';
import { formatMoney } from '../../lib/format.ts';
import { useHydrated } from '../../lib/hydrated.ts';

export function Money({ eur, from = false }: { eur: number; from?: boolean }) {
  const hydrated = useHydrated();
  const stored = useStore($currency);
  const currency = hydrated ? stored : 'EUR';
  return (
    <span class="tabular-nums">
      {from && <span class="text-mute">from </span>}
      {formatMoney(eur, currency, eurPlnRate())}
    </span>
  );
}
