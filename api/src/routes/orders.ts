import { Hono } from 'hono';
import { orderInputSchema, priceShaft, quoteInputSchema, validateShaft, LABELS, type ShaftConfig } from '@cardanic/shared';
import { type Env, fail, ok, parseBody } from '../context.ts';
import { loadSettings } from '../settings.ts';

const round2 = (n: number) => Math.round(n * 100) / 100;

export const shaftTitle = (cfg: ShaftConfig) =>
  `Custom ${LABELS.construction[cfg.construction].toLowerCase()} driveshaft — ${LABELS.material[cfg.material]} Ø${cfg.odMm} × ${cfg.lengthMm} mm`;

type StoredItem = { kind: 'product' | 'custom'; slug?: string; name: string; qty: number; unitPriceEur: number; lineTotalEur: number; config?: ShaftConfig; image?: string };

export const orders = new Hono<Env>()
  .post('/orders', async (c) => {
    const { sql } = c.var.deps;
    const input = await parseBody(c, orderInputSchema);
    const settings = await loadSettings(sql);

    const slugs = [...new Set(input.items.flatMap((i) => (i.slug ? [i.slug] : [])))];
    const products = slugs.length
      ? await sql`select slug, name, price_eur::float as price_eur, images from products where active and slug = any(${slugs})`
      : [];
    const bySlug = new Map(products.map((p) => [p.slug as string, p]));

    const items: StoredItem[] = input.items.map((i) => {
      if (i.slug) {
        const p = bySlug.get(i.slug);
        if (!p) throw fail(400, 'unknown_product', `Unknown product: ${i.slug}`);
        const unit = Number(p.price_eur);
        return { kind: 'product', slug: i.slug, name: p.name, qty: i.qty, unitPriceEur: unit, lineTotalEur: round2(unit * i.qty), image: p.images?.[0]?.src };
      }
      const cfg = i.config as ShaftConfig;
      const errors = validateShaft(cfg).filter((x) => x.level === 'error');
      if (errors.length) throw fail(400, 'invalid_config', errors[0]!.message);
      const unit = priceShaft(cfg, settings.pricing).totalEur;
      return { kind: 'custom', name: shaftTitle(cfg), qty: i.qty, unitPriceEur: unit, lineTotalEur: round2(unit * i.qty), config: cfg };
    });

    const subtotal = round2(items.reduce((s, i) => s + i.lineTotalEur, 0));
    const shipping = Number(settings.shipping_zones[input.shippingZone] ?? 0);
    const total = round2(subtotal + shipping);
    const hasCustom = items.some((i) => i.kind === 'custom');
    const status = hasCustom ? 'engineering_review' : 'paid';
    const userId = c.var.user?.id ?? null;

    const [{ n }] = await sql`select nextval('order_seq')::int as n`;
    const now = c.var.deps.now?.() ?? new Date();
    const number = `CDN-${now.getUTCFullYear()}-${String(n).padStart(5, '0')}`;
    const payment = { method: input.paymentMethod, simulated: true, ref: `SIM-${crypto.randomUUID().slice(0, 8).toUpperCase()}` };

    const [order] = await sql`
      insert into orders (number, user_id, email, status, items, subtotal, shipping, total, currency, shipping_address, payment, notes)
      values (${number}, ${userId}, ${input.email}, ${status}, ${JSON.stringify(items)}::jsonb, ${subtotal}, ${shipping}, ${total},
              ${input.currency}, ${JSON.stringify({ ...input.address, zone: input.shippingZone })}::jsonb, ${JSON.stringify(payment)}::jsonb, ${input.notes ?? null})
      returning id`;
    const events: [string, string][] = [
      ['pending', 'Order received'],
      ['paid', `Payment confirmed (${input.paymentMethod.toUpperCase()}, simulated)`],
    ];
    if (hasCustom) events.push(['engineering_review', 'Custom spec sent to engineering for verification']);
    await sql.transaction(events.map(([s, note]) => sql`insert into order_events (order_id, status, note) values (${order.id}, ${s}, ${note})`));

    return ok(c, { number, status, subtotal, shipping, total, currency: input.currency, items }, 201);
  })
  .get('/orders/track', async (c) => {
    const number = (c.req.query('number') ?? '').trim().toUpperCase();
    const email = (c.req.query('email') ?? '').trim();
    if (!number || !email) throw fail(400, 'validation_error', 'Order number and email are required.');
    const rows = await c.var.deps.sql`
      select id, number, status, items, subtotal::float, shipping::float, total::float, currency, created_at
      from orders where number = ${number} and email = ${email}`;
    if (!rows.length) throw fail(404, 'not_found', 'No order matches that number and email.');
    const o = rows[0];
    const events = await c.var.deps.sql`select status, note, created_at from order_events where order_id = ${o.id} order by created_at, id`;
    const { id: _id, ...rest } = o;
    return ok(c, { ...rest, events });
  })
  .post('/quotes', async (c) => {
    const q = await parseBody(c, quoteInputSchema);
    const [row] = await c.var.deps.sql`
      insert into quotes (name, email, phone, vehicle, spec, message)
      values (${q.name}, ${q.email}, ${q.phone ?? null}, ${q.vehicle ?? null}, ${q.spec ? JSON.stringify(q.spec) : null}::jsonb, ${q.message})
      returning id, created_at`;
    return ok(c, row, 201);
  });
