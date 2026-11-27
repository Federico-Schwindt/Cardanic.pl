# Cardanic.pl — E-commerce Demo Site · Design

**Date:** 2026-11-27 · **Owner:** Federico · **Language of site:** English first (i18n-ready for PL/DE later)
**Repo:** https://github.com/Federico-Schwindt/Cardanic.pl (public, empty) · **Hosting:** GitHub Pages (frontend) + Vercel Functions (API) · **DB:** Neon Postgres 18 (empty)

---

## 1. Intent and why

Federico is building a modern e-commerce site for **Cardanic** (CARDANIC – High Performance Driveline, Dawid Pasternak, Strażacka 51, 42-133 Bieżeń, Poland) to send to them as a **pitch / example**. Their current site (waly24.pl) is a demo with placeholder catalog, no prices and an empty cart, while their Instagram (@cardanic_pl, ~7k followers) shows a real, premium product line. The site must:

- Look like a top-tier automotive performance brand, **not AI-made**.
- Be **fast** above everything else.
- Be a **working shop**: catalog, custom driveshaft configurator with live pricing, cart, checkout (simulated payment), customer accounts, order tracking, admin panel.
- Have a **cinematic hero**: black BMW M3 Competition (G80) seen from the front; on scroll, the camera reveals the driveshaft. Built in Blender.
- Keep the backend simple — it is a demo, but it must genuinely work end to end.

### Business facts (source: Instagram + waly24.pl — use only these, invent nothing)
- Tagline: **1000HP+ / OEM+ SOLUTIONS · CUSTOM & REINFORCED DRIVESHAFTS** · "BUILT FOR PERFORMANCE. BUILT TO LAST." · "Drive without limits".
- Contact: **+48 669 111 317 (WhatsApp)** · **info@cardanic.pl** · Built in Poland · Worldwide shipping (PL / EU / international).
- Claims they make: 1000HP+, 2000Nm+ heavy duty, OEM+ fitment.
- Products/services: reinforced one-piece and two-piece driveshafts; own **polyurethane center support bearings** (orange PU); **JXB Performance** center supports (partner/distributor); components (flanges, joints, cross kits); **regeneration**, **dynamic balancing**, **custom** builds (swaps, drag, drift).
- Every shaft carries a white label: `CARDANIC · 1000HP+ UPGRADE · <car> · <OE numbers>` — this is a signature visual and must become a UI motif.
- Vehicles seen in posts: BMW M240i G42 xDrive, M3 G80 / M4 G82 xDrive (two-piece), X3M F97, M140i, 335i E92, E36 (drag 800HP+, drift); Audi RS3 8Y, S3 8P, TTRS 8J, RSQ3 F3; VW Golf 7R; Dodge Challenger/Charger 2015+; Ford Mustang S550; Mercedes G-Class W460; Ford F150; Chrysler Pacifica II; Ferrari GTC4Lusso (CV repair).
- Example OE numbers from posts: BMW X3M F97 `26107855835 / 26109504250 / 26108049443`, BMW M240i G42 `26108834586`, Audi RS3 8Y `8Y0521101Y`, Audi TTRS 8J `8J0521101S / 8J0521101AB`, Dodge `52123974AC…AJ`.

---

## 2. Goals, non-goals, anti-goals

**Goals**
1. Scroll-driven Blender hero (M3 G80 front → driveshaft reveal) that loads its first frame instantly.
2. Shop by **car** (make → model → generation) and by **OE number**.
3. **Custom driveshaft configurator**: customer enters length, tube material, tube OD, wall, joints, ends, construction, power target → live price + live technical drawing → add to cart.
4. Fixed-price products buyable directly; custom items buyable with "engineer verifies before production" notice; separate **Request a quote** path.
5. Simulated checkout that creates real orders in Neon, structured so Stripe can drop in later.
6. Customer accounts (register/login, order history, garage of saved cars).
7. Order tracking by order number + email (no account needed), with status timeline.
8. Admin panel for Cardanic: products CRUD, orders + status updates, quote requests, pricing rules.
9. Lighthouse mobile ≥ 95 performance on home/shop/product pages.

**Non-goals (this version)**
- Real payments (Stripe etc.), real shipping-rate APIs, transactional emails, PL/DE translations, inventory sync, 3D product viewer, file uploads.

**Anti-goals (failure even if it "works")**
- Template/AI look: purple/blue gradients, glassmorphism cards, emoji icons, centered-everything hero with generic "Unlock your potential" copy, stock-photo people, Inter + rounded cards everywhere.
- Slow hero (blocking multi-MB download before first paint), layout shift, janky scroll.
- Any database credential in the frontend or in the public repo.
- Invented facts: fake certifications, fake stats ("10,000 shafts built"), fake reviews. Real builds from Instagram (with car + HP numbers) replace testimonials.

---

## 3. Constraints

- **GitHub Pages is static and the repo is public** → the Neon connection string lives only in Vercel env vars and GitHub Actions secrets. The password was pasted in chat; Federico should rotate it in Neon and the new one goes straight into Vercel/GitHub secrets.
- Pages URL: `https://federico-schwindt.github.io/Cardanic.pl/` → Astro `base: '/Cardanic.pl'` (switchable to a custom domain later).
- Cross-origin (github.io ↔ vercel.app): third-party cookies are unreliable → auth uses **Bearer JWT** in `Authorization` header, token kept in `localStorage`. CORS allowlist: the Pages origin + localhost.
- Hardware for rendering: Blender 5.3 at `D:\Blender\`, AMD RX 7600 (Cycles HIP works), Blender MCP add-on installed (`%APPDATA%\Blender Foundation\Blender\5.3\extensions\user_default\mcp`).
- Tools available: Node 22+, npm, Python 3.11, gh CLI (account with admin on the repo), Codex CLI (image generation only for realistic gaps), Chrome extension (Instagram is open and logged in).
- Vercel CLI not installed; Federico will run `vercel login` when asked. Sketchfab download needs Federico logged in (Chrome) or an API token.

---

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | **Astro static site on GitHub Pages + React islands for interactive parts + Vercel Functions API + Neon; catalog pre-rendered at build from Neon** | Fastest pages (pure HTML, tiny JS), best SEO, honours "GitHub Pages" hosting; needs a rebuild when products change (automated via admin → GitHub `repository_dispatch`). | **Chosen** |
| B | Next.js full-stack on Vercel | Simplest auth/API in one place, but moves the frontend off GitHub Pages, which Federico asked for; heavier client JS. | Rejected |
| C | Vite React SPA on GitHub Pages fetching everything at runtime | No rebuilds needed, but blank-shell first paint, worse SEO and speed — conflicts with "fast above everything". | Rejected |

Federico's decisions (from Q&A): **online payment + quote + custom dimensions configurator** · **Vercel Functions** for API · **free G80 model / Blender / Codex** for hero · **estimated market prices** · **simulated checkout** · **scroll-controlled hero** · extras: **admin panel, customer accounts, order tracking** · **Federico logs in** to Vercel/Stripe-type accounts when needed · **hidden concept demo (noindex)** · **Cardanic gets demo admin access** · **no deadline, hero + shop in parallel** · **stays on Federico's accounts** (see §12).

---

## 5. Architecture

```
GitHub Pages (static Astro build)            Vercel (cardanic-api)                 Neon Postgres
┌─────────────────────────────┐   HTTPS   ┌──────────────────────────────┐  SQL  ┌──────────────┐
│ HTML pages (home, shop,     │ ────────▶ │ /api/* Node functions         │ ────▶ │ users        │
│ product, builds, info)      │  Bearer   │ zod validation, jose JWT,     │       │ vehicles     │
│ React islands: cart,        │   JWT     │ bcryptjs, shared pricing lib  │       │ products …   │
│ configurator, checkout,     │           │ CORS allowlist                │       │ orders …     │
│ account, admin, tracking    │           └──────────────────────────────┘       └──────────────┘
└─────────────────────────────┘                     │ repository_dispatch (admin "Publish")
          ▲  GitHub Actions: build reads Neon (secret) → static pages ◀───────────┘
```

### Repo layout (monorepo, npm workspaces)
```
/site        Astro app (GitHub Pages)
/api         Vercel project (functions in /api/api/*.ts, vercel.json)
/packages/shared  pricing engine, zod schemas, types (used by site + api)
/db          schema.sql, seed.ts (products, vehicles, admin user), migrations
/blender     scene scripts (.py), render settings, notes; renders exported to /site/public/hero/
/docs        specs, plans
```

### Frontend stack (builder's call within these lines)
- **Astro 5**, static output, `@astrojs/react` islands, **Tailwind CSS v4**, Astro `<Image>` (AVIF/WebP, responsive srcset).
- State: nanostores (cart, auth, currency) persisted in localStorage.
- Motion: **GSAP ScrollTrigger** for the hero canvas scrub + **Lenis** smooth scroll (disabled under `prefers-reduced-motion`). Small CSS/Motion One transitions elsewhere.
- Fonts self-hosted, variable: an **expanded grotesk for display** (e.g. Archivo / Archivo Expanded) + a **mono for specs, OE numbers, labels** (e.g. Geist Mono / JetBrains Mono). No Inter.

### API (Vercel Functions, Node runtime)
| Method | Route | Auth | Purpose |
|---|---|---|---|
| GET | `/api/products`, `/api/products/:slug` | – | Catalog (also used by build) |
| GET | `/api/vehicles` | – | Make/model/generation tree |
| GET | `/api/search?oe=` | – | OE number lookup |
| POST | `/api/price` | – | Configurator price (server-side, same engine as client) |
| POST | `/api/orders` | optional | Create order (simulated payment). **Server recomputes all prices.** |
| GET | `/api/orders/track?number=&email=` | – | Status + timeline |
| POST | `/api/quotes` | optional | Quote request |
| POST | `/api/auth/register`, `/api/auth/login` | – | Returns JWT (7 days) |
| GET | `/api/me`, `/api/me/orders`; CRUD `/api/me/garage` | customer | Account |
| CRUD | `/api/admin/products`, `/api/admin/vehicles` | admin | Catalog management |
| GET/PATCH | `/api/admin/orders`, `/api/admin/quotes` | admin | Status changes add `order_events` rows |
| GET/PUT | `/api/admin/pricing` | admin | Pricing rules JSON |
| POST | `/api/admin/publish` | admin | Triggers GitHub `repository_dispatch` → site rebuild |

Env vars (Vercel): `DATABASE_URL`, `JWT_SECRET`, `ALLOWED_ORIGINS`, `GITHUB_DISPATCH_TOKEN` (fine-grained, this repo only). GitHub secret: `DATABASE_URL` (build-time read).
Basic protections: zod on every input, bcrypt cost 10, login rate-limit per IP (in-DB counter), admin role check, parameterised SQL only.

### Data model (Neon)
```
users(id uuid pk, email citext unique, password_hash, name, role 'customer'|'admin'|'owner', created_at)
vehicles(id, make, model, generation, years, drivetrain, slug)
products(id, slug unique, sku, name, category 'driveshaft'|'center_support'|'component'|'service',
         short, description_md, price_eur numeric, pieces smallint null, tube_material, tube_od_mm,
         power_rating_hp, torque_nm, oe_numbers text[], images jsonb [{src, alt, reference:boolean}],
         configurable boolean, lead_time_days, active boolean, sort, created_at, updated_at)
product_fitments(product_id, vehicle_id)
garage(id, user_id, vehicle_id null, label, notes)
orders(id, number 'CDN-2026-00001', user_id null, email, status
       'pending'|'paid'|'engineering_review'|'in_production'|'balancing'|'shipped'|'delivered'|'cancelled',
       items jsonb (snapshot incl. configurator spec), subtotal, shipping, total, currency,
       shipping_address jsonb, payment jsonb {method, simulated:true, ref}, created_at)
order_events(id, order_id, status, note, created_at)
quotes(id, email, name, phone, vehicle text, spec jsonb, message, status 'new'|'replied'|'closed', created_at)
settings(key pk, value jsonb)   -- 'pricing', 'eur_pln_rate', 'shipping_zones'
login_attempts(ip, window_start, count)
```

---

## 6. Pages and UX

**Visual direction — "engineering workshop".** Near-black graphite (#0B0B0C → #17181A), steel greys, brushed-aluminium photography from their workshop (their photos are shot on a perforated tool wall and steel bench — lean into it). **One accent: Cardanic PU orange** (≈ #FF5B14, matched to their polyurethane supports), used sparingly for CTAs, active states, dimension lines. Technical-drawing details (hairline grids, dimension arrows, mono labels). The white **"1000HP+ UPGRADE" label** becomes a recurring component (product badges, order confirmation, section markers). Expanded uppercase display type, tight tracking; generous whitespace; asymmetric editorial layouts. Builder must load the `design-taste-frontend` skill (and `industrial-brutalist-ui` for spec tables/admin) before UI work.

| Route | Content |
|---|---|
| `/` Home | ① Scroll hero (canvas sequence, headline "1000HP+ / OEM+" + CTA "Find your driveshaft" / "Build custom") ② Vehicle finder (make → model → generation) + OE search ③ Featured products ④ Configurator teaser with live animated drawing ⑤ Process: Measure → Engineer → Build → Balance → Ship ⑥ Real builds from Instagram (car, HP/Nm, tuner handle) ⑦ PU support + JXB Performance partner block ⑧ Built in Poland / Worldwide shipping ⑨ FAQ ⑩ Contact (WhatsApp deep link, email) |
| `/shop` | Filters: make, model, category, power rating, pieces; OE search; sort. Static list + client-side filtering (catalog JSON inlined at build). |
| `/p/[slug]` | Gallery (IG photos first; renders show a **"Reference image"** tag), price, specs table (mono), fitment list, OE numbers (copyable), lead time, add to cart, "Ask on WhatsApp" (prefilled with product + OE). |
| `/custom` | Configurator (see §7). |
| Cart drawer + `/checkout` | Contact → shipping (zones PL / EU / World, flat rates from settings) → payment (simulated card / BLIK / Przelewy24 UI) → `/order/[number]` confirmation. Guest checkout allowed; account optional. |
| `/track` | Order number + email → timeline of `order_events`. |
| `/account` | Login/register, order history, garage (saved cars → quick filter in shop). |
| `/admin` | Login (admin role). Products table + edit form (images by URL/path, OE numbers, fitments), orders list + detail + status change, quotes inbox, pricing rules form, "Publish catalog" button. Client-rendered island, `noindex`. |
| `/builds`, `/about`, `/contact`, `/shipping`, `/terms`, `/privacy`, `/credits` | `/credits` holds CC-BY attribution for the 3D car model. |

Currency: EUR default, PLN toggle (rate from `settings`). All copy in English, strings in `/site/src/i18n/en.ts`.

---

## 7. Custom driveshaft configurator

Inputs (with validation and sensible defaults):
- **Vehicle** (optional, from vehicles tree) + OE number reference (optional).
- **Construction:** one-piece / two-piece. Two-piece adds **center support:** OEM-style rubber / Cardanic PU / JXB Performance.
- **Overall length:** 300–2200 mm (two-piece: length of each section or total + split point).
- **Tube material:** Steel (DOM) / Chromoly 4130 / Aluminium 6061-T6 / Carbon fibre.
- **Tube OD:** 63.5 / 76.2 / 89 / 101.6 mm; **wall:** 1.65 / 2.1 / 3.0 mm (material-dependent).
- **Joints:** U-joint 1310 / 1350 / 1410 · CV joint · flex disc (guibo) front.
- **Ends:** flange (bolt pattern field) / slip yoke (spline count field) / weld-on yoke.
- **Power target:** ≤500 / 750 / 1000 / 1500+ HP and max engine RPM.

Outputs, live:
- **Price** (EUR/PLN) with line breakdown: base (construction) + length × rate(material, OD, wall) + joints + ends + center support + power-tier reinforcement + dynamic balancing (always included).
- **Technical drawing (SVG)** of the shaft that redraws as values change: tube, joints, center support, dimension lines with mm values, label sticker.
- **Critical speed estimate** using the standard formula (Nc ≈ 4.705×10⁶ × √(D² + d²) / L², inches, steel; material factor for Al/carbon) and a warning when Nc < 1.15 × max shaft RPM or when the power target exceeds the material/OD rating. Shown as "engineering estimate".
- Actions: **Add to cart** (order gets status `engineering_review` first) or **Request quote**.

Pricing rules live in `settings.pricing` (JSON) and are editable in admin; the same `packages/shared/pricing.ts` runs in the browser and in `/api/price` + `/api/orders` (server is authoritative). Builder sets the initial numbers so typical results land in realistic market ranges (e.g. one-piece steel ~€550–900, two-piece reinforced 1000HP+ ~€1,100–1,800, carbon ~€1,600–2,600).

---

## 8. Catalog seed (estimated prices, flagged as demo in admin only)

~20–30 products built from the Instagram posts and the render library:
- Upgraded driveshafts (1000HP+): BMW M240i G42 xDrive, M3 G80 / M4 G82 xDrive two-piece, X3M F97, M140i; Audi RS3 8Y two-piece, S3 8P, TTRS 8J, RSQ3 F3; VW Golf 7R; Mercedes G W460 lighter/stronger shaft; BMW E36 one-piece (drag/drift).
- Center supports: Cardanic PU support (BMW, Dodge Challenger/Charger 2015+, Mustang S550 with upgraded yoke), JXB Performance supports.
- Components: U-joints/cross kits, flanges, CV joints.
- Services: regeneration, dynamic balancing, CV repair (priced "from").
OE numbers as listed in §1 where known. Vehicles table seeded with the makes/models above.

Images: **Instagram post images first** (Federico authorised downloading them) — saved to `/site/src/assets/products/`, optimised. Where no IG photo fits, use renders from `D:\UDS3Dimages\renders\_nuevos_r4val\*.jpg` (41 files) with `reference: true` → UI badge "Reference image". Codex CLI image generation only for realistic gaps, never for products.

---

## 9. Hero animation (Blender)

- **Car model:** free Sketchfab G80, **CC Attribution** (best candidate: "BMW M3 Competition G80" by SLBofficial, uid `0550ac4d2a3846b3bb75370eb8ef84c1`, 1.63M faces; backups `a9027a26b7ee4da4b564d939b6c27559`, `f505ef3d13a249989dae2100c6ded5d4`). Attribution on `/credits` and in HTML comment. License plates blank or "CARDANIC".
- **Look:** Black Sapphire metallic paint (flakes + clearcoat), dark studio with wet-concrete reflective floor, rim/strip lights, subtle haze; orange accent light echoing the brand.
- **Shot (~6–7 s, 24 fps ≈ 150–170 frames):** ① Low front hero shot, headlights on (frame 1 = poster/LCP image). ② Camera arcs to front-3/4 and lowers to sill height. ③ Body shader cross-fades to an X-ray look (fresnel/wire, dark glass) while the **two-piece driveshaft** stays fully lit and solid in the tunnel. ④ Camera pushes in along the shaft and settles on the **orange PU center support + "1000HP+ UPGRADE" label**.
- **Driveshaft asset:** built to G80 xDrive two-piece proportions, using the existing driveshaft GLB/studio.blend parts in `D:\UDS3Dimages\out\*` where useful, with Cardanic label decal and orange PU support.
- **Render:** Cycles HIP on RX 7600, denoise, 1920×1080; test frames shown to Federico before the full render (est. 2–4 h).
- **Delivery:** frame sequences in AVIF/WebP — desktop 1600 px wide, mobile 900 px (fewer frames) — plus the poster. Canvas scrub via ScrollTrigger; frames stream in after LCP; `prefers-reduced-motion` and slow connections (`navigator.connection.saveData`) get the poster only. Budget: poster ≤ 120 KB, full desktop sequence ≤ 6 MB.
- **Fallback** if the 3D result is not good enough: `D:\Websites\cardanic.pl\blobid0.webp` as a static hero (note: it is an M3 Touring race car, rear 3/4).

---

## 10. Deployment & ops

- **Pages:** GitHub Actions workflow `deploy-site.yml` on push to `main` and on `repository_dispatch: publish-catalog` → `npm ci` → build (reads Neon via secret) → deploy to Pages.
- **API:** Vercel project rooted at `/api`; Federico runs `vercel login`, builder links and sets env vars.
- **DB:** `db/schema.sql` + `db/seed.ts` run once from local (connection string from a local `.env`, git-ignored). Admin user credentials generated by seed and written to local `.env.local` / printed once — never committed.
- `.gitignore` covers `.env*`, `node_modules`, Blender caches and raw renders.

## 11. Performance budget
LCP < 2.0 s on 4G mobile (poster AVIF preloaded), CLS < 0.02, home JS ≤ 60 KB gz before hero frames, product pages ≤ 40 KB gz, fonts subset + `font-display: swap`, images lazy below the fold, no third-party scripts.

## 12. Demo mode, audience and delivery (decided by Federico)

- **Hidden concept demo.** Looks and works like the real shop, but: `<meta name="robots" content="noindex,nofollow">` on every page + `robots.txt` disallow all, no sitemap submission; a discreet **"Concept demo"** marker (thin top bar or footer badge, designed in, not a banner ad) linking to a short note "Concept store prepared for Cardanic — orders and payments are simulated". Checkout, register and quote forms show a one-line notice that no real order/payment is made and real personal data is not required; `/privacy` and `/terms` are written as demo placeholders. SEO-ready structure (meta, OG, schema.org Product) is still built so indexing is a one-line switch later.
- **Cardanic will try it themselves, including admin.** Seed creates two accounts: `owner` (Federico) and a shareable `admin` demo account (credentials generated by seed, kept in local git-ignored `.env.local`, shared by Federico privately). Admin panel gets **"Reset demo data"** (truncates orders/quotes/users except owner+admin, re-runs product seed) — plus a daily Vercel Cron reset (builder's call on the hour). **"Publish catalog"** is guarded: role `owner` or `admin`, cooldown 10 min stored in `settings`, token is fine-grained (this repo, `contents: read` + `actions`/dispatch only).
- **No deadline: hero and shop in parallel.** The static `blobid0.webp` hero ships first so the site is always presentable; the Blender sequence replaces it when approved.
- **Stays on Federico's accounts** (GitHub, Vercel, Neon). No handover work now; base path and CORS are config values so a later move to `cardanic.pl` is cheap.

## 13. Left to the builder
Exact font pair within the stated direction, all copywriting (confident, technical, short — Cardanic's own voice), exact pricing numbers within the ranges, admin UI details, component breakdown, test strategy, Blender lighting specifics.
