import { beforeAll, describe, expect, it } from 'vitest';
import { neon } from '@neondatabase/serverless';
import seed from '../seed-data.json' with { type: 'json' };
import { migrate, resetDemo, ensureStaffUsers } from '../reset.ts';

process.loadEnvFile(new URL('../../.env', import.meta.url));
const sql = neon(process.env.DATABASE_URL!);

describe('demo database', () => {
  beforeAll(async () => {
    await migrate(process.env.DATABASE_URL!);
    await resetDemo(sql);
    await ensureStaffUsers(sql, { ownerEmail: 'owner-test@cardanic.demo', ownerPassword: 'x'.repeat(16), adminEmail: 'admin-test@cardanic.demo', adminPassword: 'y'.repeat(16) });
  }, 60_000);

  it('seeds every catalog product and vehicle', async () => {
    const [p] = await sql`select count(*)::int as n from products`;
    const [v] = await sql`select count(*)::int as n from vehicles`;
    expect(p.n).toBe(seed.products.length);
    expect(v.n).toBe(seed.vehicles.length);
  });

  it('stores pricing rules and shipping zones in settings', async () => {
    const rows = await sql`select key from settings order by key`;
    expect(rows.map((r) => r.key)).toEqual(expect.arrayContaining(['pricing', 'eur_pln_rate', 'shipping_zones']));
  });

  it('finds a product by OE number', async () => {
    const rows = await sql`select slug from products where ${'8Y0521101Y'} = any(oe_numbers)`;
    expect(rows[0]?.slug).toBe('audi-rs3-8y-two-piece');
  });

  it('reset removes customers and orders but keeps owner and admin', async () => {
    await sql`insert into users (email, password_hash, name, role) values ('cust-test@cardanic.demo', 'x', 'Test', 'customer') on conflict do nothing`;
    await sql`insert into orders (number, email, items, subtotal, shipping, total, shipping_address, payment) values ('TEST-1', 'cust-test@cardanic.demo', '[]', 0, 0, 0, '{}', '{}')`;
    await resetDemo(sql);
    const [c] = await sql`select count(*)::int as n from users where role = 'customer'`;
    const [o] = await sql`select count(*)::int as n from orders`;
    const staff = await sql`select role from users where role in ('owner','admin')`;
    expect(c.n).toBe(0);
    expect(o.n).toBe(0);
    expect(staff.length).toBeGreaterThanOrEqual(2);
  }, 60_000);
});
