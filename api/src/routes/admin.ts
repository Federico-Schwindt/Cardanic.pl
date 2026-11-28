import { Hono } from 'hono';
import { z } from 'zod';
import { orderStatusSchema, productSchema, type PricingRules } from '@cardanic/shared';
import { resetDemo } from '@cardanic/db';
import { type Env, fail, ok, parseBody, requireRole } from '../context.ts';
import { PRODUCT_COLUMNS } from './catalog.ts';

const PUBLISH_COOLDOWN_S = 600;

const pricingSchema = z.object({
  base: z.record(z.number().min(0)),
  tubePerMeter: z.record(z.number().min(0)),
  odMultiplier: z.record(z.number().min(0)),
  wallMultiplier: z.record(z.number().min(0)),
  joints: z.record(z.number().min(0)),
  ends: z.record(z.number().min(0)),
  supports: z.record(z.number().min(0)),
  power: z.record(z.number().min(0)),
});

const productWrite = (sql: Env['Variables']['deps']['sql'], p: z.infer<typeof productSchema>, slug?: string) =>
  slug
    ? sql`update products set sku=${p.sku}, name=${p.name}, category=${p.category}, short=${p.short}, description_md=${p.description_md},
            price_eur=${p.price_eur}, price_from=${p.price_from}, pieces=${p.pieces}, tube_material=${p.tube_material}, tube_od_mm=${p.tube_od_mm},
            power_rating_hp=${p.power_rating_hp}, torque_nm=${p.torque_nm}, oe_numbers=${p.oe_numbers}, images=${JSON.stringify(p.images)}::jsonb,
            fitments=${p.fitments}, configurable=${p.configurable}, lead_time_days=${p.lead_time_days}, featured=${p.featured}, active=${p.active},
            sort=${p.sort}, slug=${p.slug}, updated_at=now() where slug=${slug} returning slug`
    : sql`insert into products (slug, sku, name, category, short, description_md, price_eur, price_from, pieces, tube_material, tube_od_mm,
            power_rating_hp, torque_nm, oe_numbers, images, fitments, configurable, lead_time_days, featured, active, sort)
          values (${p.slug}, ${p.sku}, ${p.name}, ${p.category}, ${p.short}, ${p.description_md}, ${p.price_eur}, ${p.price_from}, ${p.pieces},
            ${p.tube_material}, ${p.tube_od_mm}, ${p.power_rating_hp}, ${p.torque_nm}, ${p.oe_numbers}, ${JSON.stringify(p.images)}::jsonb,
            ${p.fitments}, ${p.configurable}, ${p.lead_time_days}, ${p.featured}, ${p.active}, ${p.sort}) returning slug`;

export const admin = new Hono<Env>()
  .use('/admin/*', requireRole('admin', 'owner'))
  .get('/admin/stats', async (c) => {
    const { sql } = c.var.deps;
    const [s] = await sql`
      select (select count(*)::int from orders) as orders,
             (select coalesce(sum(total),0)::float from orders where status <> 'cancelled') as revenue,
             (select count(*)::int from orders where status = 'engineering_review') as in_review,
             (select count(*)::int from quotes where status = 'new') as new_quotes,
             (select count(*)::int from products where active) as products,
             (select count(*)::int from users where role = 'customer') as customers`;
    return ok(c, s);
  })
  .get('/admin/products', async (c) => ok(c, await c.var.deps.sql.query(`select ${PRODUCT_COLUMNS} from products order by sort, name`)))
  .post('/admin/products', async (c) => {
    const p = await parseBody(c, productSchema);
    const dupe = await c.var.deps.sql`select 1 from products where slug = ${p.slug}`;
    if (dupe.length) throw fail(409, 'slug_taken', 'A product with this slug exists.');
    return ok(c, (await productWrite(c.var.deps.sql, p))[0], 201);
  })
  .put('/admin/products/:slug', async (c) => {
    const p = await parseBody(c, productSchema);
    const rows = await productWrite(c.var.deps.sql, p, c.req.param('slug'));
    if (!rows.length) throw fail(404, 'not_found', 'Product not found.');
    return ok(c, rows[0]);
  })
  .delete('/admin/products/:slug', async (c) => {
    await c.var.deps.sql`delete from products where slug = ${c.req.param('slug')}`;
    return ok(c, { deleted: true });
  })
  .get('/admin/orders', async (c) => {
    const rows = await c.var.deps.sql`
      select number, email::text, status, total::float, currency, created_at, jsonb_array_length(items) as item_count
      from orders order by created_at desc limit 200`;
    return ok(c, rows);
  })
  .get('/admin/orders/:number', async (c) => {
    const { sql } = c.var.deps;
    const rows = await sql`select id, number, email::text, status, items, subtotal::float, shipping::float, total::float, currency,
                                  shipping_address, payment, notes, created_at from orders where number = ${c.req.param('number')}`;
    if (!rows.length) throw fail(404, 'not_found', 'Order not found.');
    const { id, ...order } = rows[0];
    const events = await sql`select status, note, created_at from order_events where order_id = ${id} order by created_at, id`;
    return ok(c, { ...order, events });
  })
  .patch('/admin/orders/:number', async (c) => {
    const { sql } = c.var.deps;
    const body = await parseBody(c, z.object({ status: orderStatusSchema, note: z.string().max(500).optional() }));
    const rows = await sql`update orders set status = ${body.status} where number = ${c.req.param('number')} returning id`;
    if (!rows.length) throw fail(404, 'not_found', 'Order not found.');
    await sql`insert into order_events (order_id, status, note) values (${rows[0].id}, ${body.status}, ${body.note ?? null})`;
    return ok(c, { number: c.req.param('number'), status: body.status });
  })
  .get('/admin/quotes', async (c) => ok(c, await c.var.deps.sql`select id, name, email::text, phone, vehicle, spec, message, status, created_at from quotes order by created_at desc limit 200`))
  .patch('/admin/quotes/:id', async (c) => {
    const body = await parseBody(c, z.object({ status: z.enum(['new', 'replied', 'closed']) }));
    await c.var.deps.sql`update quotes set status = ${body.status} where id = ${Number(c.req.param('id'))}`;
    return ok(c, { id: Number(c.req.param('id')), status: body.status });
  })
  .get('/admin/pricing', async (c) => {
    const [row] = await c.var.deps.sql`select value from settings where key = 'pricing'`;
    return ok(c, row?.value as PricingRules);
  })
  .put('/admin/pricing', async (c) => {
    const rules = await parseBody(c, pricingSchema);
    await c.var.deps.sql`insert into settings (key, value) values ('pricing', ${JSON.stringify(rules)}::jsonb)
                         on conflict (key) do update set value = excluded.value`;
    return ok(c, rules);
  })
  .post('/admin/publish', async (c) => {
    const { sql, dispatch } = c.var.deps;
    if (!dispatch) throw fail(500, 'not_configured', 'Publishing is not configured on this server (GITHUB_DISPATCH_TOKEN).');
    const now = c.var.deps.now?.() ?? new Date();
    // Claim the slot atomically: only succeeds when the last publish is older than the cooldown.
    const claimed = await sql`
      insert into settings (key, value) values ('publish_last_at', to_jsonb(${now.toISOString()}::text))
      on conflict (key) do update set value = excluded.value
      where (settings.value #>> '{}')::timestamptz < ${now.toISOString()}::timestamptz - make_interval(secs => ${PUBLISH_COOLDOWN_S})
      returning key`;
    if (!claimed.length) throw fail(429, 'cooldown', 'Catalog was published less than 10 minutes ago.');
    await dispatch();
    return ok(c, { publishedAt: now.toISOString(), nextAllowedAt: new Date(now.getTime() + PUBLISH_COOLDOWN_S * 1000).toISOString() });
  })
  .post('/admin/reset', async (c) => {
    await resetDemo(c.var.deps.sql);
    await c.var.deps.sql`delete from settings where key = 'publish_last_at'`;
    return ok(c, { reset: true });
  });
