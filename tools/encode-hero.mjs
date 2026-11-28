// Encode the Blender hero frames for the scroll scrub.
// node tools/encode-hero.mjs [blender/renders/full]
// -> site/public/hero/desktop/f_####.webp (1920 w, every frame), site/public/hero/mobile/f_####.webp (1080 w, every 2nd frame),
//    site/public/img/hero/poster-{900,1600}.{avif,webp}, site/public/hero/manifest.json, images.json entry "hero/poster".
import sharp from 'sharp';
import { mkdir, readdir, readFile, rm, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const src = path.resolve(root, process.argv[2] ?? 'blender/renders/full');
const outD = path.join(root, 'site/public/hero/desktop');
const outM = path.join(root, 'site/public/hero/mobile');
const frames = (await readdir(src)).filter((f) => /^f_\d{4}\.png$/.test(f)).sort();
if (!frames.length) throw new Error(`no frames in ${src}`);
await rm(outD, { recursive: true, force: true });
await rm(outM, { recursive: true, force: true });
await mkdir(outD, { recursive: true });
await mkdir(outM, { recursive: true });

// full HD frames at a quality where the weld ripples, the label text and the paint flake survive the compression
const DESKTOP_W = 1920;
const MOBILE_W = 1080;
let bytesD = 0;
let bytesM = 0;
let nM = 0;
const queue = [...frames.entries()];
async function worker() {
  while (queue.length) {
    const [i, f] = queue.shift();
    const file = path.join(src, f);
    const d = path.join(outD, `f_${String(i + 1).padStart(4, '0')}.webp`);
    await sharp(file).resize({ width: DESKTOP_W, withoutEnlargement: true }).webp({ quality: 80, effort: 5, smartSubsample: true }).toFile(d);
    bytesD += (await stat(d)).size;
    if (i % 2 === 0) {
      const m = path.join(outM, `f_${String(i / 2 + 1).padStart(4, '0')}.webp`);
      await sharp(file).resize({ width: MOBILE_W, withoutEnlargement: true }).webp({ quality: 74, effort: 5, smartSubsample: true }).toFile(m);
      bytesM += (await stat(m)).size;
      nM++;
    }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

// poster = first frame, also used as LCP image before the sequence streams in
const posterDir = path.join(root, 'site/public/img/hero');
await mkdir(posterDir, { recursive: true });
const first = path.join(src, frames[0]);
for (const w of [900, 1600]) {
  await sharp(first).resize({ width: w }).avif({ quality: 58, effort: 6 }).toFile(path.join(posterDir, `poster-${w}.avif`));
  await sharp(first).resize({ width: w }).webp({ quality: 70 }).toFile(path.join(posterDir, `poster-${w}.webp`));
}
const meta = await sharp(first).metadata();
const idxPath = path.join(root, 'site/src/data/images.json');
const idx = JSON.parse(await readFile(idxPath, 'utf8'));
idx['hero/poster'] = { ratio: Math.round((meta.height / meta.width) * 1000) / 1000, widths: [900, 1600] };
await writeFile(idxPath, JSON.stringify(idx, null, 1));

const manifest = {
  desktop: { count: frames.length, width: Math.min(DESKTOP_W, meta.width), height: Math.round((Math.min(DESKTOP_W, meta.width) * meta.height) / meta.width) },
  mobile: { count: nM, width: MOBILE_W, height: Math.round((MOBILE_W * meta.height) / meta.width), step: 2 },
};
await writeFile(path.join(root, 'site/public/hero/manifest.json'), JSON.stringify(manifest));
console.log(`frames ${frames.length}: desktop ${(bytesD / 1e6).toFixed(1)} MB, mobile ${nM} frames ${(bytesM / 1e6).toFixed(1)} MB`);
