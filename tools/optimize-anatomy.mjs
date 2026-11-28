// Anatomy layer PNGs (Blender, transparent) -> WebP with alpha; hero_34 -> responsive AVIF/WebP + images.json.
// node tools/optimize-anatomy.mjs
import sharp from 'sharp';
import { readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, 'site/public/img/anatomy');
const metaPath = path.join(root, 'site/src/data/anatomy.json');
const meta = JSON.parse(await readFile(metaPath, 'utf8'));
for (const l of meta.layers) {
  const png = path.join(root, 'site/public', l.file.replace(/\.webp$/, '.png'));
  const webpRel = l.file.replace(/\.png$/, '.webp');
  await sharp(png).resize({ width: 1800 }).webp({ quality: 82, alphaQuality: 95, effort: 5 }).toFile(path.join(root, 'site/public', webpRel));
  await rm(png, { force: true });
  l.file = webpRel;
}
await rm(path.join(dir, 'full.png'), { force: true });
const hero = path.join(dir, 'hero_34.png');
const trimmed = await sharp(hero).trim({ threshold: 2 }).png().toBuffer();
const tm = await sharp(trimmed).metadata();
const widths = [640, 1200, Math.min(1800, tm.width)];
for (const w of widths) {
  await sharp(trimmed).resize({ width: w }).avif({ quality: 60, effort: 5 }).toFile(path.join(dir, `hero_34-${w}.avif`));
  await sharp(trimmed).resize({ width: w }).webp({ quality: 82, alphaQuality: 95 }).toFile(path.join(dir, `hero_34-${w}.webp`));
}
await rm(hero, { force: true });
const idxPath = path.join(root, 'site/src/data/images.json');
const idx = JSON.parse(await readFile(idxPath, 'utf8'));
idx['anatomy/hero_34'] = { ratio: Math.round((tm.height / tm.width) * 1000) / 1000, widths };
await writeFile(idxPath, JSON.stringify(idx, null, 1));
await writeFile(metaPath, JSON.stringify(meta, null, 1));
console.log('anatomy layers', meta.layers.length, 'hero widths', widths);
