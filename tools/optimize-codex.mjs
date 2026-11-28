// Codex studio images -> responsive AVIF/WebP + images.json entries.
//   pack/<name>.png (1600x1200, composed with bleed/padding: NOT trimmed) -> "pack/<name>"
//   row/<name>.png  (2400x900 category rows)                              -> "row/<name>"
//   ctx/<name>.jpg  (1600x2000 real photos, 4:5)                          -> "ctx/<name>"
// node tools/optimize-codex.mjs
import sharp from 'sharp';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const src = path.join(root, 'tools/codex-img/out');
const idxPath = path.join(root, 'site/src/data/images.json');
const idx = JSON.parse(await readFile(idxPath, 'utf8'));

// rejected after visual QA (fragmented / not the product)
const REJECT = new Set(['pack/ujoint-1']);
// composed too small or off-centre: trim and refit into the canvas with even padding
const REFIT = { 'pack/vw-golf-7r-2': 0.9, 'row/services': 0.92 };
const WIDTHS = { pack: [480, 800, 1200], row: [640, 1200, 1800], ctx: [480, 900, 1400] };

async function refit(file, scale) {
  const m = await sharp(file).metadata();
  const t = await sharp(file).trim({ threshold: 4 }).png().toBuffer();
  const fitted = await sharp(t)
    .resize({ width: Math.round(m.width * scale), height: Math.round(m.height * scale), fit: 'inside' })
    .png()
    .toBuffer();
  return sharp({ create: { width: m.width, height: m.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: fitted, gravity: 'center' }])
    .png()
    .toBuffer();
}

let n = 0;
for (const kind of ['pack', 'row', 'ctx']) {
  const dir = path.join(src, kind);
  const out = path.join(root, 'site/public/img', kind);
  await mkdir(out, { recursive: true });
  for (const f of (await readdir(dir).catch(() => [])).filter((x) => /\.(png|jpe?g)$/.test(x))) {
    const name = f.replace(/\.(png|jpe?g)$/, '');
    const key = `${kind}/${name}`;
    if (REJECT.has(key)) {
      delete idx[key];
      continue;
    }
    const file = path.join(dir, f);
    const input = REFIT[key] ? await refit(file, REFIT[key]) : await sharp(file).toBuffer();
    const meta = await sharp(input).metadata();
    const widths = WIDTHS[kind].filter((w) => w <= meta.width);
    for (const w of widths) {
      const img = sharp(input).resize({ width: w });
      await img.clone().avif({ quality: kind === 'ctx' ? 55 : 58, effort: 5 }).toFile(path.join(out, `${name}-${w}.avif`));
      await img.clone().webp({ quality: 80, alphaQuality: 90 }).toFile(path.join(out, `${name}-${w}.webp`));
    }
    idx[key] = { ratio: Math.round((meta.height / meta.width) * 1000) / 1000, widths };
    n++;
  }
}
await writeFile(idxPath, JSON.stringify(idx, null, 1));
console.log('codex images', n);
