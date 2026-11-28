import { useState } from 'preact/hooks';
import { addLine } from '../../stores/cart.ts';
import { Icon } from '../ui/Icon.tsx';

type Props = { slug: string; name: string; priceEur: number; image?: string; meta?: string; priceFrom?: boolean; configurable?: boolean; base: string };

export default function AddToCart({ slug, name, priceEur, image, meta, priceFrom, configurable, base }: Props) {
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  if (priceFrom && configurable) {
    return (
      <div class="flex flex-wrap gap-3" data-main-atc>
        <a href={`${base}/custom?from=${slug}`} class="btn btn-primary flex-1 sm:flex-none">
          Configure this shaft
        </a>
      </div>
    );
  }
  return (
    <div class="flex flex-wrap items-center gap-3" data-main-atc>
      <div class="inline-flex h-12 items-center border border-line-strong">
        <button type="button" class="inline-flex h-full w-11 items-center justify-center text-mute hover:text-bone" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">
          <Icon name="minus" size={16} />
        </button>
        <span class="mono w-8 text-center" aria-live="polite">
          {qty}
        </span>
        <button type="button" class="inline-flex h-full w-11 items-center justify-center text-mute hover:text-bone" onClick={() => setQty((q) => Math.min(20, q + 1))} aria-label="Increase quantity">
          <Icon name="plus" size={16} />
        </button>
      </div>
      <button
        type="button"
        class="btn btn-primary min-w-[200px] flex-1"
        onClick={() => {
          addLine({ key: `p:${slug}`, slug, name, unitPriceEur: priceEur, image, meta }, qty);
          setAdded(true);
          setTimeout(() => setAdded(false), 1800);
        }}
      >
        {added ? (
          <>
            <Icon name="check" size={18} /> Added
          </>
        ) : (
          'Add to cart'
        )}
      </button>
      {configurable && (
        <a href={`${base}/custom?from=${slug}`} class="btn btn-ghost">
          Custom length
        </a>
      )}
    </div>
  );
}
