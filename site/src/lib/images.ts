import index from '../data/images.json';
import { asset } from './url.ts';

type Entry = { ratio: number; widths: number[] };
const IMAGES = index as Record<string, Entry>;

export type ImageSet = { avif: string; webp: string; fallback: string; width: number; height: number };

/** Responsive sources for an optimized image key like "products/bmw-m3-g80-1". */
export function imageSet(key: string): ImageSet {
  const e = IMAGES[key];
  if (!e) throw new Error(`Unknown image key: ${key}`);
  const src = (w: number, ext: string) => asset(`img/${key}-${w}.${ext}`);
  const largest = e.widths[e.widths.length - 1]!;
  return {
    avif: e.widths.map((w) => `${src(w, 'avif')} ${w}w`).join(', '),
    webp: e.widths.map((w) => `${src(w, 'webp')} ${w}w`).join(', '),
    fallback: src(e.widths[0]!, 'webp'),
    width: largest,
    height: Math.round(largest * e.ratio),
  };
}

export const hasImage = (key: string) => key in IMAGES;
