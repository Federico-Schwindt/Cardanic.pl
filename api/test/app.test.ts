import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { neon } from '@neondatabase/serverless';
import { createApp } from '../src/app.ts';

process.loadEnvFile(new URL('../../.env', import.meta.url));
const sql = neon(process.env.DATABASE_URL!);
let dispatched = 0;
const app = createApp({
  sql,
  jwtSecret: 'test-secret-test-secret-test-secret',
  allowedOrigins: ['http://localhost:4321'],
  dispatch: async () => {
    dispatched++;
  },
});

const TEST_EMAIL = `test_${Date.now()}@cardanic.demo`;
const json = (body: unknown, headers: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body),
});
const address = { name: 'Test Buyer', line1: 'Street 1', city: 'Kraków', postcode: '30-001', country: 'Poland' };

let customerToken = '';
let adminToken = '';

beforeAll(async () => {
  const reg = await app.request('/api/auth/register', json({ email: TEST_EMAIL, password: 'longpassword1', name: 'Test User' }));
  customerToken = (await reg.json()).data.token;
  // Test-only admin user, removed in afterAll
  const bcrypt = (await import('bcryptjs')).default;
  const hash = await bcrypt.hash('adminpassword1', 4);
  await sql`insert into users (email, password_hash, name, role) values (${'admin_' + TEST_EMAIL}, ${hash}, 'Test Admin', 'admin')`;
  const login = await app.request('/api/auth/login', json({ email: 'admin_' + TEST_EMAIL, password: 'adminpassword1' }));
  adminToken = (await login.json()).data.token;
  await sql`delete from settings where key = 'publish_last_at'`;
}, 60_000);

afterAll(async () => {
  await sql`delete from orders where email like 'test_%@cardanic.demo'`;
  await sql`delete from quotes where email like 'test_%@cardanic.demo'`;
  await sql`delete from users where email like ${'%' + TEST_EMAIL}`;
  await sql`delete from settings where key = 'publish_last_at'`;
});

describe('catalog', () => {
  it('lists active products', async () => {
    const r = await app.request('/api/products');
    const body = await r.json();
    expect(r.status).toBe(200);
    expect(body.data.length).toBeGreaterThan(20);
  });

  it('finds a product by OE number ignoring spaces and case', async () => {
    const r = await app.request('/api/search?oe=8y0%20521101y');
    const body = await r.json();
    expect(body.data.map((p: { slug: string }) => p.slug)).toContain('audi-rs3-8y-two-piece');
  });

  it('prices a shaft server-side', async () => {
    const cfg = {
      construction: 'one_piece', lengthMm: 1400, material: 'steel', odMm: 76.2, wallMm: 2.1,
      frontJoint: 'ujoint_1350', rearJoint: 'ujoint_1350', frontEnd: 'flange', rearEnd: 'slip_yoke', powerHp: 500, maxRpm: 7000,
    };
    const r = await app.request('/api/price', json(cfg));
    const body = await r.json();
    expect(body.data.totalEur).toBeCloseTo(697.1, 2);
  });
});

describe('orders', () => {
  it('ignores a tampered client price and stores the server price', async () => {
    const r = await app.request(
      '/api/orders',
      json({ email: TEST_EMAIL, items: [{ slug: 'cardanic-pu-center-support-bmw', qty: 2, unitPriceEur: 1 }], shippingZone: 'PL', address, paymentMethod: 'blik' }),
    );
    const body = await r.json();
    expect(r.status).toBe(201);
    const [row] = await sql`select total, subtotal, shipping from orders where number = ${body.data.number}`;
    expect(Number(row.subtotal)).toBe(298);
    expect(Number(row.total)).toBe(298 + 25);
  });

  it('rejects an unknown product', async () => {
    const r = await app.request(
      '/api/orders',
      json({ email: TEST_EMAIL, items: [{ slug: 'does-not-exist', qty: 1 }], shippingZone: 'EU', address, paymentMethod: 'card' }),
    );
    expect(r.status).toBe(400);
    expect((await r.json()).error.code).toBe('unknown_product');
  });

  it('rejects zero quantity', async () => {
    const r = await app.request(
      '/api/orders',
      json({ email: TEST_EMAIL, items: [{ slug: 'cardanic-pu-center-support-bmw', qty: 0 }], shippingZone: 'EU', address, paymentMethod: 'card' }),
    );
    expect(r.status).toBe(400);
  });

  it('puts custom shafts into engineering review', async () => {
    const config = {
      construction: 'two_piece', lengthMm: 1700, material: 'chromoly', odMm: 89, wallMm: 3.0, frontJoint: 'ujoint_1410',
      rearJoint: 'ujoint_1410', frontEnd: 'flange', rearEnd: 'slip_yoke', centerSupport: 'cardanic_pu', powerHp: 1000, maxRpm: 7500,
    };
    const r = await app.request('/api/orders', json({ email: TEST_EMAIL, items: [{ config, qty: 1 }], shippingZone: 'WORLD', address, paymentMethod: 'p24' }));
    const body = await r.json();
    expect(body.data.status).toBe('engineering_review');
    expect(body.data.total).toBeCloseTo(1694.84 + 140, 2);
  });

  it('tracks an order only with the matching email', async () => {
    const r = await app.request(
      '/api/orders',
      json({ email: TEST_EMAIL, items: [{ slug: 'dynamic-balancing', qty: 1 }], shippingZone: 'PL', address, paymentMethod: 'card' }),
    );
    const { number } = (await r.json()).data;
    const ok = await app.request(`/api/orders/track?number=${number}&email=${encodeURIComponent(TEST_EMAIL.toUpperCase())}`);
    expect(ok.status).toBe(200);
    expect((await ok.json()).data.events.length).toBeGreaterThan(0);
    const bad = await app.request(`/api/orders/track?number=${number}&email=someone@else.com`);
    expect(bad.status).toBe(404);
  });

  it('lists the signed-in customer orders', async () => {
    await app.request(
      '/api/orders',
      json({ email: TEST_EMAIL, items: [{ slug: 'flex-disc-guibo', qty: 1 }], shippingZone: 'PL', address, paymentMethod: 'card' }, { authorization: `Bearer ${customerToken}` }),
    );
    const r = await app.request('/api/me/orders', { headers: { authorization: `Bearer ${customerToken}` } });
    expect((await r.json()).data.length).toBeGreaterThanOrEqual(1);
  });
});

describe('auth and roles', () => {
  it('returns the current user for a valid token', async () => {
    const r = await app.request('/api/me', { headers: { authorization: `Bearer ${customerToken}` } });
    expect((await r.json()).data.email).toBe(TEST_EMAIL);
  });

  it('rejects a wrong password', async () => {
    const r = await app.request('/api/auth/login', json({ email: TEST_EMAIL, password: 'nope-nope' }));
    expect(r.status).toBe(401);
  });

  it('refuses admin routes to customers', async () => {
    const r = await app.request('/api/admin/orders', { headers: { authorization: `Bearer ${customerToken}` } });
    expect(r.status).toBe(403);
  });

  it('refuses admin routes without a token', async () => {
    const r = await app.request('/api/admin/orders');
    expect(r.status).toBe(401);
  });

  it('lets admins update order status and records an event', async () => {
    const r = await app.request(
      '/api/orders',
      json({ email: TEST_EMAIL, items: [{ slug: 'dynamic-balancing', qty: 1 }], shippingZone: 'PL', address, paymentMethod: 'card' }),
    );
    const { number } = (await r.json()).data;
    const p = await app.request(`/api/admin/orders/${number}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'shipped', note: 'DPD 123' }),
    });
    expect(p.status).toBe(200);
    const t = await app.request(`/api/orders/track?number=${number}&email=${encodeURIComponent(TEST_EMAIL)}`);
    const body = (await t.json()).data;
    expect(body.status).toBe('shipped');
    expect(body.events.at(-1).note).toBe('DPD 123');
  });

  it('rate-limits catalog publishing to once per 10 minutes', async () => {
    const h = { method: 'POST', headers: { authorization: `Bearer ${adminToken}` } };
    const first = await app.request('/api/admin/publish', h);
    const second = await app.request('/api/admin/publish', h);
    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(dispatched).toBe(1);
  });
});

describe('cors', () => {
  it('allows the configured origin', async () => {
    const r = await app.request('/api/products', { headers: { origin: 'http://localhost:4321' } });
    expect(r.headers.get('access-control-allow-origin')).toBe('http://localhost:4321');
  });

  it('does not allow other origins', async () => {
    const r = await app.request('/api/products', { headers: { origin: 'https://evil.example' } });
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
  });
});
