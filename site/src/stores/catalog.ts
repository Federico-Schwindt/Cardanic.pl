import { atom } from 'nanostores';
import type { CartProduct } from '../components/cart/CartDrawer.tsx';

/** Compact catalog published by the cart drawer (rendered on every page) so other islands, like checkout, can read fitments. */
export const $cartCatalog = atom<CartProduct[]>([]);
