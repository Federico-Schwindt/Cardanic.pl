// Transparent product cutouts (Codex output) -> trimmed AVIF/WebP with alpha + images.json "cut/<name>" entries.
// node tools/optimize-cutouts.mjs [tools/cutout/out]
import sharp from 'sharp';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const src = path.resolve(root, process.argv[2] ?? 'tools/cutout/out');
const out = path.join(root, 'site/public/img/cut');
await mkdir(out, { recursive: true });
const idxPath = path.join(root, 'site/src/data/images.json');
const idx = JSON.parse(await readFile(idxPath, 'utf8'));
// fragmented or partial cutouts: keep the original photo for these
const SKIP = new Set(['jxb-3', 'flanges-2', 'custom-one-1', 'vw-golf-7r-1', 'custom-two-1', 'ujoint-1']);
let n = 0;
for (const f of (await readdir(src)).filter((x) => x.endsWith('.png'))) {
  const name = f.replace(/\.png$/, '');
  if (SKIP.has(name)) continue;
  const meta = await sharp(path.join(src, f)).metadata();
  if (!meta.hasAlpha) continue; // Codex left it unchanged (car photo etc.)
  const trimmed = await sharp(path.join(src, f)).trim({ threshold: 4 }).png().toBuffer();
  const tm = await sharp(trimmed).metadata();
  const widths = [...new Set([480, 960, 1440].filter((w) => w < tm.width).concat(Math.min(tm.width, 1440)))].sort((a, b) => a - b);
  for (const w of widths) {
    const img = sharp(trimmed).resize({ width: w });
    await img.clone().avif({ quality: 58, effort: 5 }).toFile(path.join(out, `${name}-${w}.avif`));
    await img.clone().webp({ quality: 80, alphaQuality: 90 }).toFile(path.join(out, `${name}-${w}.webp`));
  }
  idx[`cut/${name}`] = { ratio: Math.round((tm.height / tm.width) * 1000) / 1000, widths };
  n++;
}
await writeFile(idxPath, JSON.stringify(idx, null, 1));
console.log('cutouts', n);
