/** Parsing for typed number fields: a draft is either empty, a valid value, or invalid with the allowed range. */

export type DraftOptions = { min: number; max: number; step?: number; decimals?: number; unit?: string };
export type DraftResult = { kind: 'empty' } | { kind: 'ok'; value: number } | { kind: 'invalid'; message: string };

const plain = (v: number, decimals = 0) => (decimals ? v.toFixed(decimals).replace(/\.?0+$/, '') : String(Math.round(v)));

/** "Enter 300 to 2200 mm": no thousands separators, so the hint can be typed back as shown. */
export const rangeText = (o: DraftOptions) => `Enter ${plain(o.min, o.decimals)} to ${plain(o.max, o.decimals)}${o.unit ? ` ${o.unit}` : ''}`;

/**
 * Reads a signed decimal measurement with a point or comma. Checks the inclusive bounds before rounding,
 * then clamps the rounded value to those bounds.
 */
export function parseNumberDraft(raw: string, o: DraftOptions): DraftResult {
  const t = raw.trim();
  if (!t) return { kind: 'empty' };
  if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) return { kind: 'invalid', message: rangeText(o) };
  const decimal = t.replace(',', '.');
  const v = Number(decimal);
  if (!Number.isFinite(v) || v < o.min || v > o.max) return { kind: 'invalid', message: rangeText(o) };
  const step = o.step ?? 1;
  // Shift the typed decimal before converting to binary so a tie like 1.005 rounds to 1.01.
  const rounded = o.decimals ? Math.round(Number(`${decimal}e${o.decimals}`)) / 10 ** o.decimals : Math.round(v / step) * step;
  return { kind: 'ok', value: Math.min(o.max, Math.max(o.min, rounded)) };
}
