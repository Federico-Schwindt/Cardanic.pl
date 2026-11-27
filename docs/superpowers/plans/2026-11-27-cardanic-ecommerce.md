# Cardanic E-commerce Demo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a hidden concept-demo e-commerce site for Cardanic (static Astro on GitHub Pages) backed by a single Vercel function API on Neon, with configurator, simulated checkout, accounts, tracking, admin and a scroll-scrubbed Blender hero.

**Architecture:** npm-workspaces monorepo. `packages/shared` holds the pricing engine + zod schemas used by both the browser and the API. `api/` is one Vercel catch-all function (Hono) — Vercel Hobby allows max 12 functions, so everything routes through `api/api/[[...route]].ts`. `site/` is Astro 5 static output; catalog is pulled from Neon at build time (fallback: `db/seed-data.json`).

**Tech Stack:** Astro 5, React 19 islands, Tailwind CSS 4, nanostores, GSAP ScrollTrigger + Lenis, Hono 4, @neondatabase/serverless, jose, bcryptjs, zod, vitest, sharp, Blender 5.3 (Cycles HIP).

**Spec:** `docs/superpowers/specs/2026-11-27-cardanic-ecommerce-design.md`

## Global Constraints

- Neon connection string ONLY in Vercel env, GitHub secret `DATABASE_URL`, local git-ignored `.env`. Never in `site/` bundle or committed files.
- Every page: `<meta name="robots" content="noindex,nofollow">`; `robots.txt` = `Disallow: /`; visible "Concept demo" marker.
- Astro `site: 'https://federico-schwindt.github.io'`, `base: '/Cardanic.pl'` (from env `SITE_BASE`, default `/Cardanic.pl`).
- API base URL from `PUBLIC_API_URL` (build env). CORS allowlist from `ALLOWED_ORIGINS`.
- Auth: Bearer JWT (HS256, `JWT_SECRET`, 7 days), roles `customer | admin | owner`.
- Server recomputes every price; client totals are display-only.
- Only facts from spec §1. Renders from `D:\UDS3Dimages\renders\_nuevos_r4val` carry `reference: true` → badge "Reference image".
- Accent `#FF5B14`; background `#0B0B0C`/`#17181A`; no Inter; no gradients/glassmorphism/emoji icons.
- Perf: home JS ≤ 60 KB gz before hero frames; poster ≤ 120 KB; CLS < 0.02.
- Contact: `+48 669 111 317` (WhatsApp `https://wa.me/48669111317`), `info@cardanic.pl`.

## Review Focus

1. Tampered cart (client sends lower price / unknown product / negative qty) → API rejects or recomputes; order total equals server price. Test in Task 3.
2. Configurator impossible combos (aluminium 63.5 mm, length 5000 mm, two-piece without support) → zod rejects / UI shows error; never NaN prices. Test in Task 1.
3. Tracking with wrong email for a real order number → 404, no data leak. Test in Task 3.
4. Site built with no `DATABASE_URL` (local / fork) → falls back to seed JSON and still builds. Test in Task 5.
5. Demo admin hitting "Publish" repeatedly → cooldown 600 s returns 429; customer token on admin routes → 403. Test in Task 3.

---

### Task 1: Monorepo scaffold + shared pricing engine

**Files:** Create `package.json` (workspaces `packages/*`, `api`, `site`), `.gitignore`, `.nvmrc` (22), `packages/shared/{package.json,tsconfig.json,src/index.ts,src/pricing.ts,src/schemas.ts,src/critical-speed.ts}`, `packages/shared/test/pricing.test.ts`.

**Interfaces — Produces:**
- `type ShaftConfig = { construction:'one_piece'|'two_piece'; lengthMm:number; material:'steel'|'chromoly'|'aluminium'|'carbon'; odMm:63.5|76.2|89|101.6; wallMm:1.65|2.1|3.0; frontJoint:JointType; rearJoint:JointType; frontEnd:EndType; rearEnd:EndType; centerSupport?:'oem_rubber'|'cardanic_pu'|'jxb'; powerHp:500|750|1000|1500; maxRpm:number; vehicle?:string; oe?:string; notes?:string }`
- `JointType = 'ujoint_1310'|'ujoint_1350'|'ujoint_1410'|'cv'|'flex_disc'`, `EndType = 'flange'|'slip_yoke'|'weld_yoke'`
- `shaftConfigSchema` (zod), `PricingRules` type + `DEFAULT_PRICING`
- `priceShaft(cfg, rules=DEFAULT_PRICING): { lines:{label:string; eur:number}[]; totalEur:number }`
- `criticalSpeedRpm(cfg): number`, `validateShaft(cfg): { level:'warn'|'error'; code:string; message:string }[]`
- `cartItemSchema`, `orderInputSchema`, `quoteInputSchema`, `registerSchema`, `loginSchema`, `productSchema`
- `orderStatus` enum: `pending|paid|engineering_review|in_production|balancing|shipped|delivered|cancelled`

**DEFAULT_PRICING (EUR):** base one_piece 220, two_piece 380 · tube €/m steel 110, chromoly 170, aluminium 190, carbon 520 · OD mult 63.5→1.0, 76.2→1.15, 89→1.3, 101.6→1.5 · wall mult 1.65→0.95, 2.1→1.0, 3.0→1.2 (carbon always 1.0) · joints 1310 45, 1350 65, 1410 95, cv 180, flex_disc 120; two-piece adds center joint = rear joint price · ends flange 60, slip_yoke 110, weld_yoke 40 · support oem_rubber 60, cardanic_pu 149, jxb 289 · power 500→0, 750→120, 1000→260, 1500→480 · balancing line 0 ("included").
**Rules:** aluminium forbids 63.5 (error); wall 1.65 forbidden for power ≥ 1000 (error); length 300–2200 else error; two_piece requires centerSupport (error); max HP by material/OD — steel {63.5:500,76.2:750,89:1000,101.6:1500}, chromoly one tier higher (cap 1500), aluminium {76.2:500,89:750,101.6:1000}, carbon {76.2:1000,89:1500,101.6:1500} → warn `power_exceeds_rating`; Nc < 1.15·maxRpm → warn `critical_speed`.
**Critical speed:** `Nc = 4.705e6 * sqrt(D² + d²) / L²` (inches; d = D − 2·wall), material factor steel/chromoly/aluminium 1.0, carbon 1.6; two-piece uses L = 0.55·length.

- [ ] Step 1: Write failing tests: one-piece steel 1400/76.2/2.1, 1350 joints, flange+slip_yoke, 500 HP → total 697.10 (220 + 177.10 + 130 + 170); two-piece chromoly 1700/89/3.0, 1410 joints, flange+slip_yoke, cardanic_pu, 1000 HP → total 1694.84 (380 + 450.84 + 285 + 170 + 149 + 260); `criticalSpeedRpm` for the first config ≈ 6392 ±1%; aluminium+63.5 → error `od_not_allowed`; length 5000 → schema fails; two_piece without support → error `support_required`; no NaN for any enum combination (loop all combos, assert finite).
- [ ] Step 2: `npm test -w packages/shared` → FAIL.
- [ ] Step 3: Implement files above.
- [ ] Step 4: Tests PASS.
- [ ] Step 5: `git init`, commit `feat(shared): pricing engine and schemas`.

### Task 2: Database schema + seed

**Files:** `db/schema.sql`, `db/seed-data.json` (products, vehicles, settings), `db/seed.ts`, `db/reset.ts` (exports `resetDemo(sql)` reused by API), `db/package.json`.

**Interfaces — Produces:** tables per spec §5 + `order_seq` sequence; `settings` keys `pricing` (= DEFAULT_PRICING), `eur_pln_rate` (4.27), `shipping_zones` (`{PL:25, EU:60, WORLD:140}`), `publish_last_at`. `resetDemo(sql): Promise<void>` truncates orders/order_events/quotes/garage/login_attempts and users except roles owner/admin, then upserts seed products/vehicles/settings. Seed writes generated `OWNER_EMAIL/OWNER_PASSWORD/ADMIN_EMAIL/ADMIN_PASSWORD` to `.env.local` (git-ignored) if absent.
Seed products: 24 items from spec §8 with slugs like `bmw-m3-g80-m4-g82-xdrive-two-piece`, OE numbers from spec §1, images `[{src:'img/products/<file>', alt, reference}]`.

- [ ] Step 1: Run `node db/seed.ts --check` against Neon expecting "tables missing".
- [ ] Step 2: Write schema + seed; run `npm run db:migrate && npm run db:seed`.
- [ ] Step 3: Verify `select count(*) from products` = 24, `users` has owner+admin.
- [ ] Step 4: Commit `feat(db): schema and demo seed`.

### Task 3: API (single Hono function on Vercel)

**Files:** `api/package.json`, `api/vercel.json`, `api/api/[[...route]].ts`, `api/src/{app.ts,db.ts,auth.ts,cors.ts,routes/catalog.ts,routes/orders.ts,routes/auth.ts,routes/me.ts,routes/admin.ts}`, `api/test/app.test.ts`.

**Interfaces — Consumes:** shared schemas/pricing; `resetDemo`. **Produces (all under `/api`):** routes exactly as spec §5 table plus `POST /api/admin/reset`. Response shape `{ ok:true, data }` / `{ ok:false, error:{code,message} }`. `createApp(deps:{ sql: SqlFn; now?:()=>Date; dispatch?:()=>Promise<void> }): Hono` so tests inject a fake/real sql.

- [ ] Step 1: Failing tests (vitest, real Neon via `.env`, rows prefixed `test_` and cleaned up): order with tampered `unitPriceEur` → stored total equals server price; unknown slug → 400 `unknown_product`; qty 0/-1 → 400; track with wrong email → 404; customer token on `/api/admin/orders` → 403; second `/api/admin/publish` within 600 s → 429; register→login→`/api/me` round trip; CORS preflight from non-allowed origin gets no `Access-Control-Allow-Origin`.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS.
- [ ] Step 5: Commit `feat(api): hono api on vercel`.

### Task 4: Assets

**Files:** `tools/fetch-instagram.md` (what was taken), `tools/optimize-images.mjs`, output `site/public/img/products/*.{avif,webp}` (widths 480/960/1600), `site/public/img/builds/*`, `site/public/img/brand/logo.svg`, `site/public/hero/poster.avif` (from `blobid0.webp` until Blender lands).

- [ ] Download post images from @cardanic_pl via the logged-in Chrome tab (user-authorised), map each to a product/build in `db/seed-data.json`.
- [ ] Copy needed renders from `_nuevos_r4val`, flag `reference: true`.
- [ ] Run optimizer; verify total `img/products` < 15 MB and each 960 w file < 120 KB.
- [ ] Commit `feat(assets): product and build imagery`.

### Task 5: Site foundation

**Files:** `site/{package.json,astro.config.mjs,tsconfig.json}`, `site/src/styles/global.css` (Tailwind 4 `@theme` tokens), `site/src/layouts/Base.astro`, `site/src/components/{Header,Footer,DemoBar,Picture,UpgradeLabel,Button,WhatsAppLink}.astro`, `site/src/lib/{catalog.ts,api.ts,format.ts,i18n/en.ts}`, `site/src/stores/{cart.ts,auth.ts,currency.ts}`, `site/public/robots.txt`.

**Interfaces — Produces:** `getCatalog(): Promise<{products:Product[]; vehicles:Vehicle[]; settings:Settings}>` (Neon if `DATABASE_URL`, else `db/seed-data.json`); `api<T>(path, {method, body, auth}): Promise<T>`; `formatMoney(eur, currency, rate)`; stores `$cart` (items `{key, slug?, config?, qty, unitPriceEur, name}`), `$auth` (`{token, user}`), `$currency` (`'EUR'|'PLN'`); `<UpgradeLabel title car oe />` sticker component; `t(key)` i18n.

- [ ] Test: `site/test/catalog.test.ts` — with `DATABASE_URL` unset, `getCatalog()` returns 24 products from seed JSON.
- [ ] Build `npm run build -w site` passes; output contains robots meta on every page.
- [ ] Load `design-taste-frontend` skill before writing UI. Commit `feat(site): foundation`.

### Task 6: Home page + hero

**Files:** `site/src/pages/index.astro`, `site/src/components/home/{Hero.astro,HeroScrub.ts,VehicleFinder.tsx,Featured.astro,ConfiguratorTeaser.astro,Process.astro,Builds.astro,Partners.astro,Shipping.astro,Faq.astro,Contact.astro}`.

**Interfaces:** `HeroScrub(canvas, {frames:string[], posterSrc, mobileFrames})` — preloads poster, streams frames after `load`, scrubs via ScrollTrigger pin (300vh); skips frames when `prefers-reduced-motion` or `saveData`. Frames manifest `site/public/hero/manifest.json` `{desktop:{count,pattern}, mobile:{count,pattern}}`; empty manifest → poster only.

- [ ] Build passes; Lighthouse (local `astro preview`) mobile perf ≥ 95 with poster-only hero; CLS < 0.02. Commit.

### Task 7: Shop + product pages
**Files:** `site/src/pages/shop.astro`, `site/src/pages/p/[slug].astro`, `site/src/components/shop/{ShopFilters.tsx,ProductCard.astro,Gallery.tsx,SpecTable.astro,AddToCart.tsx}`.
- [ ] OE search: entering `8Y0521101Y` shows the Audi RS3 8Y product (test `site/test/search.test.ts` on `searchProducts(products, query)`). Build passes. Commit.

### Task 8: Configurator
**Files:** `site/src/pages/custom.astro`, `site/src/components/configurator/{Configurator.tsx,ShaftDrawing.tsx,PriceBreakdown.tsx,Field.tsx}`.
- [ ] `ShaftDrawing` renders dimension text equal to `lengthMm` and a center support only for two_piece (vitest + @testing-library/react). Errors from `validateShaft` disable Add to cart. Commit.

### Task 9: Cart, checkout, confirmation, tracking
**Files:** `site/src/components/cart/{CartDrawer.tsx,CartButton.tsx}`, `site/src/pages/{checkout.astro,order.astro,track.astro}`, `site/src/components/checkout/{Checkout.tsx,PaymentSim.tsx}`, `site/src/components/track/Track.tsx`.
- [ ] Simulated payment methods card/BLIK/Przelewy24; `POST /api/orders` → redirect `order?n=CDN-…&e=…`. Manual e2e against deployed API in Task 13. Commit.

### Task 10: Accounts
**Files:** `site/src/pages/account.astro`, `site/src/components/account/{AuthForm.tsx,Orders.tsx,Garage.tsx}`. Commit.

### Task 11: Admin
**Files:** `site/src/pages/admin.astro`, `site/src/components/admin/{AdminApp.tsx,ProductsTable.tsx,ProductForm.tsx,OrdersTable.tsx,OrderDetail.tsx,Quotes.tsx,PricingForm.tsx,DemoTools.tsx}`. Reset + Publish buttons call API. Commit.

### Task 12: Info pages
`site/src/pages/{builds,about,contact,shipping,terms,privacy,credits,404}.astro`. Credits: CC-BY attribution for the car model. Commit.

### Task 13: Blender hero
**Files:** `blender/{scene_build.py,materials.py,camera_anim.py,render.py,README.md}`; outputs `site/public/hero/{desktop,mobile}/f_####.webp`, `poster.avif`, `manifest.json`.
- [ ] Federico logs into Sketchfab → download model `0550ac4d2a3846b3bb75370eb8ef84c1` (glTF) to `blender/assets/` (git-ignored).
- [ ] Build scene, render 3 test frames (1, 80, 160) → show Federico.
- [ ] Full render, encode, update manifest, commit.

### Task 14: Deploy + verify
**Files:** `.github/workflows/deploy-site.yml` (push main + `repository_dispatch: publish-catalog`), `README.md`.
- [ ] Federico: `vercel login`. Link `api/`, set env, `vercel --prod`.
- [ ] Set GitHub secrets/vars (`DATABASE_URL`, `PUBLIC_API_URL`), enable Pages (Actions), push.
- [ ] Verify live: home loads, configurator adds to cart, checkout creates order, track finds it, admin login works, reset works.
