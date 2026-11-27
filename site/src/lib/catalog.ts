import { DEFAULT_PRICING, productSchema, type PricingRules, type Product, type ShippingZone } from '@cardanic/shared';
import seed from '../../../db/seed-data.json';

export type Vehicle = { slug: string; make: string; model: string; generation: string; years: string; drivetrain: string };
export type Build = { title: string; spec: string; note: string; image: string };
export type Settings = { pricing: PricingRules; eur_pln_rate: number; shipping_zones: Record<ShippingZone, number> };
export type Catalog = { products: Product[]; vehicles: Vehicle[]; builds: Build[]; settings: Settings; source: 'neon' | 'seed' };

let cache: Promise<Catalog> | undefined;

async function fromNeon(url: string): Promise<Catalog> {
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(url);
  const [products, vehicles, settings] = await Promise.all([
    sql`select slug, sku, name, category, short, description_md, price_eur::float as price_eur, price_from, pieces, tube_material,
               tube_od_mm::float as tube_od_mm, power_rating_hp, torque_nm, oe_numbers, images, fitments, configurable,
               lead_time_days, featured, active, sort
        from products where active order by sort, name`,
    sql`select slug, make, model, generation, years, drivetrain from vehicles order by make, model, generation`,
    sql`select key, value from settings where key in ('pricing','eur_pln_rate','shipping_zones')`,
  ]);
  const s = Object.fromEntries(settings.map((r) => [r.key, r.value]));
  return {
    products: products.map((p) => productSchema.parse(p)),
    vehicles: vehicles as Vehicle[],
    builds: seed.builds,
    settings: {
      pricing: (s.pricing as PricingRules) ?? DEFAULT_PRICING,
      eur_pln_rate: Number(s.eur_pln_rate ?? seed.settings.eur_pln_rate),
      shipping_zones: (s.shipping_zones as Settings['shipping_zones']) ?? seed.settings.shipping_zones,
    },
    source: 'neon',
  };
}

function fromSeed(): Catalog {
  return {
    products: seed.products.map((p) => productSchema.parse(p)).filter((p) => p.active),
    vehicles: seed.vehicles,
    builds: seed.builds,
    settings: { pricing: DEFAULT_PRICING, eur_pln_rate: seed.settings.eur_pln_rate, shipping_zones: seed.settings.shipping_zones },
    source: 'seed',
  };
}

/** Build-time catalog: Neon when DATABASE_URL is set (GitHub Actions secret), otherwise the committed seed. */
export function getCatalog(): Promise<Catalog> {
  const url = process.env.DATABASE_URL;
  if (!url) return Promise.resolve(fromSeed());
  cache ??= fromNeon(url).catch((err) => {
    console.warn('[catalog] Neon unavailable, using seed:', err.message);
    return fromSeed();
  });
  return cache;
}

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Matches OE numbers (normalised) and name/fitment words. */
export function searchProducts(products: Product[], query: string): Product[] {
  const q = query.trim();
  if (!q) return [];
  const nq = norm(q);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const scored = products
    .map((p) => {
      const oeHit = nq.length >= 4 && p.oe_numbers.some((o) => norm(o).includes(nq));
      const hay = `${p.name} ${p.short} ${p.fitments.join(' ')} ${p.sku}`.toLowerCase();
      const wordHits = words.filter((w) => hay.includes(w)).length;
      const score = (oeHit ? 100 : 0) + (wordHits === words.length ? 10 + wordHits : 0);
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.p.sort - b.p.sort);
  return scored.map((x) => x.p);
}

export function vehicleTree(vehicles: Vehicle[]): Record<string, Vehicle[]> {
  const tree: Record<string, Vehicle[]> = {};
  for (const v of vehicles) (tree[v.make] ??= []).push(v);
  return tree;
}

export const vehicleLabel = (v: Vehicle) => `${v.model}${v.generation ? ` ${v.generation}` : ''}`;
