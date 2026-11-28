import type { Currency } from '@cardanic/shared';

const fmt = new Map<string, Intl.NumberFormat>();

export function formatMoney(eur: number, currency: Currency = 'EUR', rate = 4.27): string {
  const value = currency === 'PLN' ? eur * rate : eur;
  const whole = Number.isInteger(Math.round(value * 100) / 100);
  // building a formatter is slow and prices are formatted on every keystroke: two per currency are kept
  const key = `${currency}:${whole}`;
  let f = fmt.get(key);
  if (!f) {
    f = new Intl.NumberFormat(currency === 'PLN' ? 'pl-PL' : 'en-IE', { style: 'currency', currency, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
    fmt.set(key, f);
  }
  return f.format(value);
}

const integers = new Intl.NumberFormat('en');
/** Whole number with thousands separators (1,350): the shared formatter of the configurator's readouts. */
export const formatInt = (n: number) => integers.format(Math.round(n));

export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

export const STATUS_LABEL: Record<string, string> = {
  pending: 'Order received',
  paid: 'Paid',
  engineering_review: 'Engineering review',
  in_production: 'In production',
  balancing: 'Balancing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const CATEGORY_LABEL: Record<string, string> = {
  driveshaft: 'Driveshafts',
  center_support: 'Center supports',
  component: 'Components',
  service: 'Services',
};
