import { Hono } from 'hono';
import { criticalSpeedRpm, priceShaft, shaftConfigSchema, validateShaft } from '@cardanic/shared';
import { type Env, fail, ok, parseBody } from '../context.ts';
import { loadSettings } from '../settings.ts';

export const PRODUCT_COLUMNS = `slug, sku, name, category, short, description_md, price_eur::float as price_eur, price_from, pieces,
  tube_material, tube_od_mm::float as tube_od_mm, power_rating_hp, torque_nm, oe_numbers, images, fitments, configurable,
  lead_time_days, featured, active, sort`;

export const catalog = new Hono<Env>()
  .get('/products', async (c) => {
    const rows = await c.var.deps.sql.query(`select ${PRODUCT_COLUMNS} from products where active order by sort, name`);
    return ok(c, rows);
  })
  .get('/products/:slug', async (c) => {
    const rows = await c.var.deps.sql.query(`select ${PRODUCT_COLUMNS} from products where active and slug = $1`, [c.req.param('slug')]);
    if (!rows.length) throw fail(404, 'not_found', 'Product not found.');
    return ok(c, rows[0]);
  })
  .get('/vehicles', async (c) => {
    const rows = await c.var.deps.sql`select slug, make, model, generation, years, drivetrain from vehicles order by make, model, generation`;
    return ok(c, rows);
  })
  .get('/search', async (c) => {
    const q = (c.req.query('oe') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (q.length < 3) return ok(c, []);
    const rows = await c.var.deps.sql.query(
      `select ${PRODUCT_COLUMNS} from products
       where active and exists (select 1 from unnest(oe_numbers) o where regexp_replace(upper(o), '[^A-Z0-9]', '', 'g') like '%' || $1 || '%')
       order by sort`,
      [q],
    );
    return ok(c, rows);
  })
  .get('/settings', async (c) => ok(c, await loadSettings(c.var.deps.sql)))
  .post('/price', async (c) => {
    const cfg = await parseBody(c, shaftConfigSchema);
    const { pricing } = await loadSettings(c.var.deps.sql);
    return ok(c, { ...priceShaft(cfg, pricing), issues: validateShaft(cfg), criticalSpeedRpm: Math.round(criticalSpeedRpm(cfg)) });
  });
