import { Pool, type NeonQueryFunction } from '@neondatabase/serverless';
import bcrypt from 'bcryptjs';
import { readFile } from 'node:fs/promises';
import { DEFAULT_PRICING, productSchema } from '@cardanic/shared';
import seed from './seed-data.json' with { type: 'json' };

export type Sql = NeonQueryFunction<false, false>;

/** Runs schema.sql (idempotent). Uses a websocket Pool because the HTTP driver can't run multi-statement scripts. */
export async function migrate(databaseUrl: string): Promise<void> {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await pool.query(schema);
  } finally {
    await pool.end();
  }
}

const productRows = () => seed.products.map((p) => productSchema.parse(p));

/** Wipes demo activity (orders, quotes, customers, garages) and restores the seed catalog + settings. Owner/admin users survive. */
export async function resetDemo(sql: Sql): Promise<void> {
  const products = productRows();
  const queries = [
    sql`truncate order_events, orders, quotes, garage, login_attempts restart identity cascade`,
    sql`delete from users where role = 'customer'`,
    sql`alter sequence order_seq restart with 1`,
    sql`truncate products, vehicles restart identity`,
    ...seed.vehicles.map(
      (v) => sql`insert into vehicles (slug, make, model, generation, years, drivetrain)
                 values (${v.slug}, ${v.make}, ${v.model}, ${v.generation}, ${v.years}, ${v.drivetrain})`,
    ),
    ...products.map(
      (p) => sql`insert into products (slug, sku, name, category, short, description_md, price_eur, price_from, pieces,
                   tube_material, tube_od_mm, power_rating_hp, torque_nm, oe_numbers, images, fitments, configurable,
                   lead_time_days, featured, active, sort)
                 values (${p.slug}, ${p.sku}, ${p.name}, ${p.category}, ${p.short}, ${p.description_md}, ${p.price_eur},
                   ${p.price_from}, ${p.pieces}, ${p.tube_material}, ${p.tube_od_mm}, ${p.power_rating_hp}, ${p.torque_nm},
                   ${p.oe_numbers}, ${JSON.stringify(p.images)}::jsonb, ${p.fitments}, ${p.configurable},
                   ${p.lead_time_days}, ${p.featured}, ${p.active}, ${p.sort})`,
    ),
    sql`insert into settings (key, value) values ('pricing', ${JSON.stringify(DEFAULT_PRICING)}::jsonb)
        on conflict (key) do update set value = excluded.value`,
    sql`insert into settings (key, value) values ('eur_pln_rate', ${JSON.stringify(seed.settings.eur_pln_rate)}::jsonb)
        on conflict (key) do update set value = excluded.value`,
    sql`insert into settings (key, value) values ('shipping_zones', ${JSON.stringify(seed.settings.shipping_zones)}::jsonb)
        on conflict (key) do update set value = excluded.value`,
  ];
  await sql.transaction(queries);
}

export type StaffCredentials = { ownerEmail: string; ownerPassword: string; adminEmail: string; adminPassword: string };

/** Creates the owner and the shareable demo admin if no user with that role exists yet. Returns which were created. */
export async function ensureStaffUsers(sql: Sql, c: StaffCredentials): Promise<{ owner: boolean; admin: boolean }> {
  const created = { owner: false, admin: false };
  for (const [role, email, password] of [
    ['owner', c.ownerEmail, c.ownerPassword],
    ['admin', c.adminEmail, c.adminPassword],
  ] as const) {
    const existing = await sql`select 1 from users where role = ${role} limit 1`;
    if (existing.length) continue;
    const hash = await bcrypt.hash(password, 10);
    await sql`insert into users (email, password_hash, name, role) values (${email}, ${hash}, ${role === 'owner' ? 'Owner' : 'Cardanic Demo Admin'}, ${role})`;
    created[role] = true;
  }
  return created;
}
