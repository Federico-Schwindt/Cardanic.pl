const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Prefixes a site path with the deploy base (GitHub Pages project path). */
export const url = (path = '') => `${BASE}/${path.replace(/^\//, '')}`;

/** Public asset under /public, e.g. asset('img/products/x-480.webp'). */
export const asset = (path: string) => url(path);

export const CONTACT = {
  phone: '+48 669 111 317',
  whatsapp: 'https://wa.me/48669111317',
  email: 'info@cardanic.pl',
  instagram: 'https://www.instagram.com/cardanic_pl/',
  address: 'Strażacka 51, 42-133 Bieżeń, Poland',
};

export const waLink = (text: string) => `${CONTACT.whatsapp}?text=${encodeURIComponent(text)}`;
