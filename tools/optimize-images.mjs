// Usage: node tools/optimize-images.mjs  — reads tools/image-map.json, writes site/public/img/**
import sharp from 'sharp';
import { readFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const map = JSON.parse(await readFile(path.join(root, 'tools/image-map.json'), 'utf8'));
const WIDTHS = [480, 960, 1600];
let total = 0;
for (const item of map) {
  const src = item.src.startsWith('ig:') ? path.join(root, 'tools/ig/raw', item.src.slice(3) + '.jpg') : item.src;
  const outDir = path.join(root, 'site/public/img', item.dir);
  await mkdir(outDir, { recursive: true });
  const meta = await sharp(src).metadata();
  item.widths = [];
  const targets = [...new Set([...WIDTHS.filter((w) => w < meta.width), Math.min(meta.width, 1600)])].sort((a, b) => a - b);
  for (const w of targets) {
    item.widths.push(w);
    const base = sharp(src).rotate().resize({ width: Math.min(w, meta.width), withoutEnlargement: true });
    const avif = path.join(outDir, `${item.name}-${w}.avif`);
    const webp = path.join(outDir, `${item.name}-${w}.webp`);
    await base.clone().avif({ quality: 52, effort: 5 }).toFile(avif);
    await base.clone().webp({ quality: 74 }).toFile(webp);
    total += (await stat(avif)).size + (await stat(webp)).size;
  }
  const h = Math.round((meta.height / meta.width) * 1000) / 1000;
  item.ratio = h;
}
const out = path.join(root, 'site/src/data/images.json');
await mkdir(path.dirname(out), { recursive: true });
const index = Object.fromEntries(map.map((m) => [`${m.dir}/${m.name}`, { ratio: m.ratio, widths: m.widths }]));
await (await import('node:fs/promises')).writeFile(out, JSON.stringify(index, null, 1));
console.log('images', map.length, 'bytes', total);
