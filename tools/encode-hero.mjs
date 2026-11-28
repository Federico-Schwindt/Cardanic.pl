// Encode the Blender hero frames for the web.
//   node tools/encode-hero.mjs [blender/renders/full] [--sequence]
// Writes, for the hero that plays the film by itself (HERO_MODE 'video' in site/src/components/home/Hero.astro):
//   site/public/hero/film-1080.mp4 and film-720.mp4 (H.264, plays everywhere), film-1080-av1.mp4 and film-720-av1.mp4
//   (AV1, about a third smaller, used where the device decodes it in hardware),
//   site/public/img/hero/poster-{900,1600}.{avif,webp} (the first picture: the LCP image), site/public/hero/manifest.json.
// With --sequence it also writes the stills of the scroll-scrubbed hero (HERO_MODE 'scroll'):
//   site/public/hero/desktop/f_####.webp (1920 px, every frame) and site/public/hero/mobile/f_####.webp (1080 px, every 2nd).
// Needs ffmpeg on the PATH.
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, rm, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const sequence = args.includes('--sequence');
const src = path.resolve(root, args.find((a) => !a.startsWith('--')) ?? 'blender/renders/full');
const hero = path.join(root, 'site/public/hero');
const outD = path.join(hero, 'desktop');
const outM = path.join(hero, 'mobile');
const frames = (await readdir(src)).filter((f) => /^f_\d{4}\.png$/.test(f)).sort();
if (!frames.length) throw new Error(`no frames in ${src}`);
frames.forEach((f, i) => {
  if (f !== `f_${String(i + 1).padStart(4, '0')}.png`) throw new Error(`frame ${i + 1} is missing in ${src} (found ${f})`);
});
const FPS = 24;
const first = path.join(src, frames[0]);
const meta = await sharp(first).metadata();
await mkdir(hero, { recursive: true });

// ---------------------------------------------------------------- the film
// Dark studio pictures band easily: a low CRF, adaptive quantisation biased to the dark (aq-mode 3) and a keyframe
// every second (so "replay" and seeking are instant). bt709 is tagged, so every browser shows the same tones.
const film = (name, width, codec) => {
  const out = path.join(hero, name);
  const vf = `scale=${width}:-2:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p`;
  const video =
    codec === 'av1'
      ? ['-c:v', 'libsvtav1', '-preset', '4', '-crf', '27', '-svtav1-params', 'tune=0:scd=0', '-g', String(FPS)]
      : ['-c:v', 'libx264', '-preset', 'slower', '-crf', '20', '-profile:v', 'high', '-x264-params', 'aq-mode=3:aq-strength=0.9', '-g', String(FPS), '-keyint_min', String(FPS)];
  execFileSync(
    'ffmpeg',
    ['-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(FPS), '-start_number', '1', '-i', path.join(src, 'f_%04d.png'), '-frames:v', String(frames.length),
      '-vf', vf, ...video, '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-an', '-movflags', '+faststart', out],
    { stdio: 'inherit' },
  );
  return out;
};
const duration = frames.length / FPS;
const variant = async (width) => {
  const height = Math.round((width * meta.height) / meta.width / 2) * 2;
  const tag = String(height);
  const h264 = await stat(film(`film-${tag}.mp4`, width, 'h264'));
  const av1 = await stat(film(`film-${tag}-av1.mp4`, width, 'av1'));
  console.log(`film ${width} x ${height}: H.264 ${(h264.size / 1e6).toFixed(2)} MB, AV1 ${(av1.size / 1e6).toFixed(2)} MB`);
  return { h264: `film-${tag}.mp4`, av1: `film-${tag}-av1.mp4`, width, height, bitrate: Math.round((av1.size * 8) / duration) };
};
const video = { fps: FPS, frames: frames.length, desktop: await variant(Math.min(1920, meta.width)), mobile: await variant(Math.min(1280, meta.width)) };

// ---------------------------------------------------------------- the stills of the scrubbed hero (optional)
await rm(outD, { recursive: true, force: true });
await rm(outM, { recursive: true, force: true });
const DESKTOP_W = 1920;
const MOBILE_W = 1080;
let nM = 0;
if (sequence) {
  await mkdir(outD, { recursive: true });
  await mkdir(outM, { recursive: true });
  let bytesD = 0;
  let bytesM = 0;
  const queue = [...frames.entries()];
  const worker = async () => {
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
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`stills ${frames.length}: desktop ${(bytesD / 1e6).toFixed(1)} MB, mobile ${nM} frames ${(bytesM / 1e6).toFixed(1)} MB`);
}

// ---------------------------------------------------------------- poster = first picture, the LCP image before the film starts
const posterDir = path.join(root, 'site/public/img/hero');
await mkdir(posterDir, { recursive: true });
for (const w of [900, 1600]) {
  await sharp(first).resize({ width: w }).avif({ quality: 58, effort: 6 }).toFile(path.join(posterDir, `poster-${w}.avif`));
  await sharp(first).resize({ width: w }).webp({ quality: 70 }).toFile(path.join(posterDir, `poster-${w}.webp`));
}
const idxPath = path.join(root, 'site/src/data/images.json');
const idx = JSON.parse(await readFile(idxPath, 'utf8'));
idx['hero/poster'] = { ratio: Math.round((meta.height / meta.width) * 1000) / 1000, widths: [900, 1600] };
await writeFile(idxPath, JSON.stringify(idx, null, 1));

const dWidth = Math.min(DESKTOP_W, meta.width);
const manifest = {
  desktop: { count: sequence ? frames.length : 0, width: dWidth, height: Math.round((dWidth * meta.height) / meta.width) },
  mobile: { count: nM, width: MOBILE_W, height: Math.round((MOBILE_W * meta.height) / meta.width), step: 2 },
  video,
};
await writeFile(path.join(hero, 'manifest.json'), JSON.stringify(manifest));
console.log(`manifest: ${frames.length} frames, ${duration.toFixed(2)} s at ${FPS} fps`);
