import type { Zone } from '../stores/prefs.ts';

export const EU_COUNTRIES = [
  'Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czechia', 'Denmark', 'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Hungary',
  'Ireland', 'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'Netherlands', 'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden',
] as const;

export const WORLD_COUNTRIES = [
  'United Kingdom', 'Norway', 'Switzerland', 'Iceland', 'Ukraine', 'Turkey', 'United States', 'Canada', 'Mexico', 'United Arab Emirates', 'Saudi Arabia',
  'Qatar', 'Kuwait', 'Israel', 'Australia', 'New Zealand', 'Japan', 'South Korea', 'South Africa',
] as const;

export const OTHER = 'Other';

/** Shipping zone for a country name from the checkout select (anything outside Poland and the EU ships worldwide). */
export function zoneFor(country: string): Zone {
  if (country === 'Poland') return 'PL';
  if ((EU_COUNTRIES as readonly string[]).includes(country)) return 'EU';
  return 'WORLD';
}
