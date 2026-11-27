import { describe, expect, it } from 'vitest';
import { getCatalog, searchProducts, vehicleTree } from '../src/lib/catalog.ts';

describe('getCatalog', () => {
  it('falls back to the seed JSON when DATABASE_URL is not set', async () => {
    delete process.env.DATABASE_URL;
    const c = await getCatalog();
    expect(c.products.length).toBe(30);
    expect(c.vehicles.length).toBeGreaterThan(20);
    expect(c.settings.shipping_zones.EU).toBe(60);
    expect(c.settings.pricing.base.one_piece).toBe(220);
  });
});

describe('searchProducts', () => {
  it('finds the RS3 8Y shaft by OE number, ignoring spaces and case', async () => {
    const { products } = await getCatalog();
    const hits = searchProducts(products, '8y0 521101y');
    expect(hits[0]?.slug).toBe('audi-rs3-8y-two-piece');
  });

  it('finds products by vehicle words', async () => {
    const { products } = await getCatalog();
    const hits = searchProducts(products, 'golf 7r');
    expect(hits.map((p) => p.slug)).toContain('vw-golf-7r-audi-s3-8v-driveshaft');
  });

  it('returns nothing for an empty query', async () => {
    const { products } = await getCatalog();
    expect(searchProducts(products, '  ')).toEqual([]);
  });
});

describe('vehicleTree', () => {
  it('groups vehicles by make with models listed once', async () => {
    const { vehicles } = await getCatalog();
    const tree = vehicleTree(vehicles);
    expect(Object.keys(tree)).toContain('BMW');
    expect(tree.BMW!.some((v) => v.slug === 'bmw-m3-g80')).toBe(true);
  });
});
