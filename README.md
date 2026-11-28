# Cardanic.pl concept store

Concept e-commerce demo prepared for **Cardanic** (high performance driveline, Poland): custom and reinforced driveshafts for 1000HP+ and OEM+ builds. Orders and payments are simulated; the site is `noindex`.

Live (GitHub Pages): https://federico-schwindt.github.io/Cardanic.pl/

## Stack
| Part | Tech | Where |
|---|---|---|
| Storefront | Astro 7 (static), Preact islands, Tailwind CSS 4, GSAP ScrollTrigger | `site/` → GitHub Pages (Actions) |
| API | Hono on one Vercel Node function, Neon serverless driver, jose JWT, bcryptjs, zod | `api/` → bundled to `api/deploy/api/index.mjs` |
| Shared | pricing engine, critical speed, zod schemas | `packages/shared/` |
| Database | Neon Postgres: products, vehicles, orders, order events, quotes, users, garage, settings | `db/schema.sql`, `db/seed.ts` |
| Hero film | Blender 5.3 Cycles: G80 + full drivetrain, x-ray scan wipe, spinning UDS driveshaft | `blender/` |
| Product cutouts | Codex CLI background removal on Cardanic photos | `tools/cutout/`, `tools/optimize-cutouts.mjs` |

## Local development
```bash
npm install
cp .env.example .env            # DATABASE_URL, JWT_SECRET, ALLOWED_ORIGINS
npm run db:seed                 # schema + demo catalog + owner/admin users (credentials -> .env.local)
npm run start -w api            # http://localhost:8787/api
npm run dev                     # http://localhost:4321/Cardanic.pl/
npm test                        # shared + db + api + site tests
```

## Deploy
- **Site**: push to `main` (or admin "Publish catalog" → `repository_dispatch`) runs `.github/workflows/deploy-site.yml`. Secrets/vars: `DATABASE_URL` (secret), `PUBLIC_API_URL` (variable, the Vercel URL).
- **API**: `npm run build -w api` then `cd api/deploy && vercel deploy --prod` with env `NODEJS_HELPERS=0` (required: otherwise Vercel consumes the POST body and register/login/orders hang until timeout), `DATABASE_URL`, `JWT_SECRET`, `ALLOWED_ORIGINS=https://federico-schwindt.github.io`, optional `GITHUB_DISPATCH_TOKEN` (fine-grained, this repo, Actions write) and `GITHUB_REPO`.

## Hero animation
1. `blender -b --factory-startup -P blender/scene_build.py`
2. `blender -b blender/cardanic_hero.blend -P blender/render.py -- --all --out blender/renders/full --samples 48 --skip-existing`
3. `node tools/encode-hero.mjs` → `site/public/hero/` (desktop 1600 w every frame, mobile 900 w every second frame) + poster.
4. Anatomy layers: `blender -b --factory-startup -P blender/render_exploded.py` then `node tools/optimize-anatomy.mjs`.

3D assets (CC-BY-4.0, see `/credits`): BMW M3 Competition G80 by SLB, 2JZ-GTE by autoNgraphic, TH400 by Jorma Rysky, Jaguar differential by peel-3d; HDRI Poly Haven (CC0). The driveshaft comes from Federico's UDS parametric pipeline (vendored in `blender/uds/pipeline`).

## Demo accounts
Created by the seed and written to `.env.local` (git-ignored): an owner account and a shareable admin account. The admin panel (`/admin`) can reset demo data and publish the catalog (10 min cooldown).
