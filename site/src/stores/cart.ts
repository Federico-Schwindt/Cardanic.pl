import { atom, computed } from 'nanostores';
import type { ShaftConfig } from '@cardanic/shared';
import { persistentAtom } from './persist.ts';

export type CartLine = {
  key: string;
  slug?: string;
  config?: ShaftConfig;
  name: string;
  meta?: string;
  image?: string;
  unitPriceEur: number;
  qty: number;
};

export const $cart = persistentAtom<CartLine[]>('cdn-cart-v1', []);
export const $cartOpen = atom(false);

export const $cartCount = computed($cart, (lines) => lines.reduce((n, l) => n + l.qty, 0));
export const $cartSubtotal = computed($cart, (lines) => Math.round(lines.reduce((s, l) => s + l.unitPriceEur * l.qty, 0) * 100) / 100);

/** Stable key so the same custom spec added twice stacks instead of duplicating. */
export const configKey = (cfg: ShaftConfig) =>
  'custom:' +
  [cfg.construction, cfg.lengthMm, cfg.material, cfg.odMm, cfg.wallMm, cfg.frontJoint, cfg.rearJoint, cfg.frontEnd, cfg.rearEnd, cfg.centerSupport ?? '-', cfg.powerHp, cfg.maxRpm, cfg.vehicle ?? '', cfg.oe ?? ''].join('|');

export function addLine(line: Omit<CartLine, 'qty'>, qty = 1) {
  const lines = $cart.get();
  const existing = lines.find((l) => l.key === line.key);
  $cart.set(existing ? lines.map((l) => (l.key === line.key ? { ...l, qty: Math.min(20, l.qty + qty) } : l)) : [...lines, { ...line, qty }]);
  $cartOpen.set(true);
}

export function setQty(key: string, qty: number) {
  if (qty < 1) return removeLine(key);
  $cart.set($cart.get().map((l) => (l.key === key ? { ...l, qty: Math.min(20, qty) } : l)));
}

export const removeLine = (key: string) => $cart.set($cart.get().filter((l) => l.key !== key));
export const clearCart = () => $cart.set([]);
