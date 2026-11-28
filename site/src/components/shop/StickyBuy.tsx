import { useEffect, useState } from 'preact/hooks';
import { addLine } from '../../stores/cart.ts';
import { Icon } from '../ui/Icon.tsx';
import { Money } from '../cart/Money.tsx';

type Props = { slug: string; name: string; shortName: string; priceEur: number; priceFrom?: boolean; configurable?: boolean; image?: string; meta?: string; base: string };

const BODY_PAD = 'max-md:pb-[calc(4.5rem+env(safe-area-inset-bottom))]';

/** Mobile-only buy bar: slides up once the main Add to cart button has scrolled out above the viewport. */
export default function StickyBuy({ slug, name, shortName, priceEur, priceFrom, configurable, image, meta, base }: Props) {
  const [show, setShow] = useState(false);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    const target = document.querySelector('[data-main-atc]');
    if (!target) return;
    const io = new IntersectionObserver(([e]) => setShow(!e!.isIntersecting && e!.boundingClientRect.top < 0));
    io.observe(target);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-sticky-bar', show);
    document.body.classList.toggle(BODY_PAD, show);
    return () => {
      document.documentElement.removeAttribute('data-sticky-bar');
      document.body.classList.remove(BODY_PAD);
    };
  }, [show]);

  const configure = priceFrom && configurable;

  return (
    <div
      class={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ink-2/95 backdrop-blur-md transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] md:hidden ${show ? 'translate-y-0' : 'pointer-events-none translate-y-full'}`}
      aria-hidden={!show}
      {...(show ? {} : { inert: true })}
    >
      <div class="flex items-center gap-3 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-semibold leading-tight">{shortName}</p>
          <p class="mt-0.5 text-sm text-mute">
            <Money eur={priceEur} from={priceFrom} />
          </p>
        </div>
        {configure ? (
          <a href={`${base}/custom?from=${slug}`} class="btn btn-primary h-11 px-5 text-sm" tabIndex={show ? 0 : -1}>
            Configure
          </a>
        ) : (
          <button
            type="button"
            class="btn btn-primary h-11 min-w-[112px] px-5 text-sm"
            tabIndex={show ? 0 : -1}
            onClick={() => {
              addLine({ key: `p:${slug}`, slug, name, unitPriceEur: priceEur, image, meta }, 1);
              setAdded(true);
              setTimeout(() => setAdded(false), 1800);
            }}
            aria-label={`Add ${name} to cart`}
          >
            {added ? (
              <>
                <Icon name="check" size={16} /> Added
              </>
            ) : (
              'Add'
            )}
          </button>
        )}
      </div>
    </div>
  );
}
