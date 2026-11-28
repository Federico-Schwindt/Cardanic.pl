import { describe, expect, it } from 'vitest';
import { addWorkingDays, isOeLike, vehicleText } from '../src/lib/delivery.ts';
import { zoneFor } from '../src/lib/countries.ts';
import { addonsFor, relatedFor } from '../src/lib/related.ts';
import { getCatalog } from '../src/lib/catalog.ts';

describe('addWorkingDays', () => {
  it('skips weekends', () => {
    // Friday 27 Nov 2026 + 1 working day = Monday 30 Nov
    expect(addWorkingDays(new Date(2026, 10, 27), 1).getDate()).toBe(30);
    // Wednesday 25 Nov + 10 working days = Wednesday 9 Dec
    const d = addWorkingDays(new Date(2026, 10, 25), 10);
    expect([d.getMonth(), d.getDate()]).toEqual([11, 9]);
    // Saturday start counts from Monday
    expect(addWorkingDays(new Date(2026, 10, 28), 1).getDate()).toBe(30);
  });
});

describe('isOeLike', () => {
  it('tells OE numbers from model names', () => {
    expect(isOeLike('26108834586')).toBe(true);
    expect(isOeLike('8Y0 521 101 Y')).toBe(true);
    expect(isOeLike('52123974AC')).toBe(true);
    expect(isOeLike('RS3 8Y')).toBe(false);
    expect(isOeLike('M240i')).toBe(false);
    expect(isOeLike('flex disc')).toBe(false);
  });
});

describe('zoneFor', () => {
  it('maps countries to shipping zones', () => {
    expect(zoneFor('Poland')).toBe('PL');
    expect(zoneFor('Germany')).toBe('EU');
    expect(zoneFor('Norway')).toBe('WORLD');
    expect(zoneFor('Atlantis')).toBe('WORLD');
  });
});

describe('related and add-ons', () => {
  it('labels vehicles like the cdn-vehicle contract', async () => {
    const { vehicles } = await getCatalog();
    expect(vehicleText(vehicles.find((v) => v.slug === 'bmw-m3-g80')!)).toBe('BMW M3 G80 (2021+)');
  });

  it('only suggests add-ons grounded in fitment or product copy', async () => {
    const { products } = await getCatalog();
    const by = (s: string) => products.find((p) => p.slug === s)!;
    expect(addonsFor(by('audi-ttrs-8j-driveshaft'), products).map((p) => p.slug)).toContain('flex-disc-guibo');
    expect(addonsFor(by('flex-disc-guibo'), products)).toEqual([]);
  });

  it('ranks same-make parts first for related', async () => {
    const { products, vehicles } = await getCatalog();
    const g42 = products.find((p) => p.slug === 'bmw-m240i-g42-xdrive-two-piece')!;
    const rel = relatedFor(g42, products, vehicles);
    expect(rel).toHaveLength(4);
    expect(rel.every((p) => p.slug !== g42.slug)).toBe(true);
    expect(rel[0]!.name).toMatch(/^BMW/);
  });
});
