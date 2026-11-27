import { computed } from 'nanostores';
import type { Currency } from '@cardanic/shared';
import { persistentAtom } from './persist.ts';

export type SessionUser = { id: string; email: string; name: string; role: 'customer' | 'admin' | 'owner' };
export type Session = { token: string; user: SessionUser } | null;

export const $session = persistentAtom<Session>('cdn-session-v1', null);
export const $isStaff = computed($session, (s) => s?.user.role === 'admin' || s?.user.role === 'owner');
export const signOut = () => $session.set(null);

export const $currency = persistentAtom<Currency>('cdn-currency', 'EUR');

/** EUR→PLN rate injected by the layout at build time. */
export const eurPlnRate = () => (typeof window !== 'undefined' && (window as unknown as { CDN?: { rate: number } }).CDN?.rate) || 4.27;
