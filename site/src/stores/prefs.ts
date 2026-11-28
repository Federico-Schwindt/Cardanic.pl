import { persistentAtom } from './persist.ts';

/** The visitor's car, shared with the home finder: localStorage `cdn-vehicle` = {"slug":"bmw-m3-g80","label":"BMW M3 G80 (2021+)"}. */
export type SavedVehicle = { slug: string; label: string };
export type Zone = 'PL' | 'EU' | 'WORLD';

export const $vehicle = persistentAtom<SavedVehicle | null>('cdn-vehicle', null);

/** Shipping zone picked on the product page or in the cart; checkout derives it from the country instead. */
export const $zone = persistentAtom<Zone>('cdn-zone', 'PL');

export const validVehicle = (v: unknown): SavedVehicle | null =>
  v && typeof v === 'object' && typeof (v as SavedVehicle).slug === 'string' && typeof (v as SavedVehicle).label === 'string' ? (v as SavedVehicle) : null;

export const saveVehicle = (v: SavedVehicle) => {
  const cur = validVehicle($vehicle.get());
  if (cur?.slug !== v.slug || cur.label !== v.label) $vehicle.set({ slug: v.slug, label: v.label });
};

export const validZone = (z: unknown): Zone => (z === 'EU' || z === 'WORLD' ? z : 'PL');
