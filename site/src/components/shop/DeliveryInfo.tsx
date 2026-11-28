import { useStore } from '@nanostores/preact';
import { Icon } from '../ui/Icon.tsx';
import { Money } from '../cart/Money.tsx';
import { useHydrated } from '../../lib/hydrated.ts';
import { addWorkingDays, shortDate, ZONES, ZONE_SHORT, ZONE_TO } from '../../lib/delivery.ts';
import { $zone, validZone, type Zone } from '../../stores/prefs.ts';

type Props = { zones: Record<Zone, number>; lead: number; service?: boolean };

/** VAT and shipping line with a zone switch, plus the build lead time and an estimated ship date (weekends skipped). */
export default function DeliveryInfo({ zones, lead, service = false }: Props) {
  const hydrated = useHydrated();
  const stored = validZone(useStore($zone));
  const zone = hydrated ? stored : 'PL';
  const eta = hydrated ? shortDate(addWorkingDays(new Date(), lead)) : null;

  return (
    <div class="mt-2 grid gap-2 text-[0.82rem] text-mute">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p>
          incl. VAT · + <Money eur={zones[zone]} /> shipping {ZONE_TO[zone]}
        </p>
        <div class="inline-flex rounded-[2px] border border-line" role="radiogroup" aria-label="Shipping zone">
          {ZONES.map((z) => (
            <button
              type="button"
              role="radio"
              aria-checked={zone === z}
              onClick={() => $zone.set(z)}
              class={`h-7 px-2.5 text-[0.7rem] font-semibold transition-colors ${zone === z ? 'bg-bone text-ink' : 'text-mute hover:text-bone'}`}
            >
              {ZONE_SHORT[z]}
            </button>
          ))}
        </div>
      </div>
      <p class="flex items-center gap-2">
        <Icon name="clock" size={15} class="text-signal" />
        {service ? (
          <span>Turnaround about {lead} working days once your part arrives</span>
        ) : (
          <span>
            Built to order · ships in about {lead} working days{eta && <span class="text-bone"> (est. {eta})</span>}
          </span>
        )}
      </p>
    </div>
  );
}
