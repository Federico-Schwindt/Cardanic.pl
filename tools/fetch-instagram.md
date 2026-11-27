# Instagram imagery

Source: public posts of @cardanic_pl, collected 2026-11-27 from the logged-in browser (Federico authorised using their Instagram photos for this concept demo).

- `tools/ig/manifest.json` — post id, type, caption (alt) and CDN url at time of capture (urls expire).
- Raw downloads land in `tools/ig/raw/` (git-ignored).
- `tools/image-map.json` maps product/build image names → source; `node tools/optimize-images.mjs` writes AVIF/WebP to `site/public/img/**` and `site/src/data/images.json`.
- Renders from `D:\UDS3Dimages\renders\_nuevos_r4val` are marked `reference: true` and shown with a "Reference image" badge.
