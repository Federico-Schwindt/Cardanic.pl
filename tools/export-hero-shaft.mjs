// Exports the configurator's own 3D shaft for the hero render in Blender (blender/scene_build.py).
//   node tools/export-hero-shaft.mjs            (needs the site dev server on http://localhost:4321)
// -> blender/assets/shaft/hero_shaft.glb + hero_shaft.json (stations along the shaft, metres from its middle)
// The build is the G80 xDrive two-piece of the configurator preset, in satin black chromoly so the welds, the balance
// plates and the white label show. Its length is the distance between the gearbox and diff flanges of the scene.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'blender/assets/shaft');
// puppeteer-core is shared with the capture scripts (see D:/cdn-video/capture/lib.mjs); set PUPPETEER_DIR to move it
const puppeteer = createRequire((process.env.PUPPETEER_DIR ?? 'D:/cdn-shots') + '/')('puppeteer-core');
const BASE = process.env.CDN_BASE || 'http://localhost:4321/Cardanic.pl';

export const HERO_BUILD = {
  construction: 'two_piece',
  lengthMm: Number(process.env.HERO_LENGTH_MM ?? 1488),
  material: 'chromoly',
  odMm: 76.2,
  wallMm: 3.0,
  finish: 'satin_black',
  frontJoint: 'cv',
  frontEnd: 'cv_flange',
  centerJoint: 'ujoint_1410',
  rearJoint: 'cv',
  rearEnd: 'cv_flange',
  centerSupport: 'cardanic_pu95',
  slip: 'cv_plunge',
  slipTravelMm: 20,
  powerHp: 1000,
  extras: ['hardware_kit'],
};
const cfgParam = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.evaluateOnNewDocument(() => {
  try {
    sessionStorage.removeItem('cdn-cfg-draft');
    localStorage.removeItem('cdn-vehicle');
  } catch {}
});
await page.goto(`${BASE}/custom?cfg=${cfgParam(HERO_BUILD)}`, { waitUntil: 'networkidle0', timeout: 120000 });
await page.waitForFunction(() => !!window.__cfgScene && window.__cfgScene.info().compiled, { timeout: 60000 });
// every part file has loaded and the layout has settled
await new Promise((r) => setTimeout(r, 7000));
const { glb, layout } = await page.evaluate(() => window.__cfgScene.exportGlb());
await browser.close();

mkdirSync(out, { recursive: true });
const bytes = Buffer.from(glb, 'base64');
writeFileSync(path.join(out, 'hero_shaft.glb'), bytes);
writeFileSync(path.join(out, 'hero_shaft.json'), JSON.stringify({ build: HERO_BUILD, layout }, null, 1));
console.log(`hero_shaft.glb ${(bytes.length / 1e6).toFixed(1)} MB, length ${layout.L} m, bearing at ${layout.ranges.centers.map((c) => c.bearing.toFixed(3))}`);
