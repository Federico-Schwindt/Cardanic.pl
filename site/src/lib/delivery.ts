import type { Zone } from '../stores/prefs.ts';

export const ZONES: Zone[] = ['PL', 'EU', 'WORLD'];
export const ZONE_SHORT: Record<Zone, string> = { PL: 'PL', EU: 'EU', WORLD: 'Worldwide' };
export const ZONE_LABEL: Record<Zone, string> = { PL: 'Poland', EU: 'European Union', WORLD: 'Rest of the world' };
export const ZONE_TO: Record<Zone, string> = { PL: 'to Poland', EU: 'within the EU', WORLD: 'worldwide' };

/** Adds working days (Mon to Fri) to a date, counting from the next day. */
export function addWorkingDays(from: Date, days: number): Date {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let left = Math.max(0, Math.round(days));
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    const w = d.getDay();
    if (w !== 0 && w !== 6) left--;
  }
  return d;
}

export const shortDate = (d: Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(d);

export const normOe = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** True for a single token that looks like an OE part number (26108834586, 8Y0 521 101 Y), not a model name like "RS3". */
export function isOeLike(q: string): boolean {
  const t = q.trim();
  if (!t || /\s{2,}/.test(t)) return false;
  const n = normOe(t);
  const digits = (n.match(/\d/g) ?? []).length;
  return n.length >= 6 && digits >= 4 && digits / n.length >= 0.5;
}

export type VehicleLike = { make: string; model: string; generation: string; years: string };
/** "BMW M3 G80 (2021+)", the label format stored in `cdn-vehicle`. */
export const vehicleText = (v: VehicleLike) => `${v.make} ${v.model}${v.generation ? ` ${v.generation}` : ''}${v.years ? ` (${v.years})` : ''}`;
