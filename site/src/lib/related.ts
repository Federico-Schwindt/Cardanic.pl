import type { Product } from '@cardanic/shared';
import type { Vehicle } from './catalog.ts';

const shares = (a: Product, b: Product) => a.fitments.some((f) => b.fitments.includes(f));

/**
 * Add-ons for a product, grounded in the catalog only: supports and components listed for the same car,
 * plus parts the product copy explicitly recommends combining it with ("Combine with a reinforced rear flex disc").
 */
export function addonsFor(p: Product, all: Product[]): Product[] {
  if (p.category !== 'driveshaft') return [];
  const out = all.filter((x) => x.slug !== p.slug && (x.category === 'center_support' || x.category === 'component') && shares(p, x));
  const pairing = p.description_md.match(/\b(?:combine|pair)\b[^.]*?\bwith\b[^.]*/i)?.[0] ?? '';
  if (/flex disc|guibo/i.test(pairing)) out.push(...all.filter((x) => x.category === 'component' && /flex disc|guibo/i.test(x.name)));
  if (/cent(?:er|re) support/i.test(pairing)) out.push(...all.filter((x) => x.category === 'center_support' && shares(p, x)));
  return [...new Map(out.filter((x) => x.slug !== p.slug).map((x) => [x.slug, x])).values()];
}

/** Related parts: same car first, then the same category for the same make, then the same category. */
export function relatedFor(p: Product, all: Product[], vehicles: Vehicle[], exclude: string[] = [], n = 4): Product[] {
  const make = new Map(vehicles.map((v) => [v.slug, v.make]));
  const makesOf = (x: Product) => new Set(x.fitments.map((f) => make.get(f)).filter(Boolean));
  const mine = makesOf(p);
  const sameMake = (x: Product) => [...makesOf(x)].some((m) => mine.has(m));
  return all
    .filter((x) => x.slug !== p.slug && !exclude.includes(x.slug))
    .map((x) => {
      let s = 0;
      if (shares(p, x)) s += 100;
      if (x.category === p.category && sameMake(x)) s += 50;
      else if (sameMake(x)) s += 20;
      if (x.category === p.category) s += 10;
      return { x, s };
    })
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || a.x.sort - b.x.sort)
    .slice(0, n)
    .map((r) => r.x);
}

/** Thumbnail key for small UI (cart, cross-sell): first real photo, else the first image. */
export const thumbOf = (p: Product) => (p.images.find((i) => !i.reference) ?? p.images[0])?.src;
