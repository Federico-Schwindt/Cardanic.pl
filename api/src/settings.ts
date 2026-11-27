import { DEFAULT_PRICING, type PricingRules, type ShippingZone } from '@cardanic/shared';
import type { Sql } from '@cardanic/db';

export type PublicSettings = { pricing: PricingRules; eur_pln_rate: number; shipping_zones: Record<ShippingZone, number> };

export async function loadSettings(sql: Sql): Promise<PublicSettings> {
  const rows = await sql`select key, value from settings where key in ('pricing','eur_pln_rate','shipping_zones')`;
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    pricing: (map.pricing as PricingRules) ?? DEFAULT_PRICING,
    eur_pln_rate: Number(map.eur_pln_rate ?? 4.27),
    shipping_zones: (map.shipping_zones as Record<ShippingZone, number>) ?? { PL: 25, EU: 60, WORLD: 140 },
  };
}
