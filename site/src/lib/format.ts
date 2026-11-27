import type { Currency } from '@cardanic/shared';

const fmt = new Map<string, Intl.NumberFormat>();

export function formatMoney(eur: number, currency: Currency = 'EUR', rate = 4.27): string {
  const value = currency === 'PLN' ? eur * rate : eur;
  const key = currency;
  if (!fmt.has(key)) {
    fmt.set(key, new Intl.NumberFormat(currency === 'PLN' ? 'pl-PL' : 'en-IE', { style: 'currency', currency, maximumFractionDigits: value % 1 ? 2 : 0 }));
  }
  return new Intl.NumberFormat(currency === 'PLN' ? 'pl-PL' : 'en-IE', {
    style: 'currency',
    currency,
    minimumFractionDigits: Number.isInteger(Math.round(value * 100) / 100) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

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
