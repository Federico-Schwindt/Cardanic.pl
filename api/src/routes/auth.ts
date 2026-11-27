import { Hono } from 'hono';
import bcrypt from 'bcryptjs';
import { garageSchema, loginSchema, registerSchema } from '@cardanic/shared';
import { type AuthUser, type Env, fail, ok, parseBody, requireRole, signToken } from '../context.ts';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

const clientIp = (h: (k: string) => string | undefined) => (h('x-forwarded-for') ?? h('x-real-ip') ?? 'local').split(',')[0]!.trim();

export const auth = new Hono<Env>()
  .post('/auth/register', async (c) => {
    const { sql, jwtSecret } = c.var.deps;
    const input = await parseBody(c, registerSchema);
    const exists = await sql`select 1 from users where email = ${input.email}`;
    if (exists.length) throw fail(409, 'email_taken', 'An account with this email already exists.');
    const hash = await bcrypt.hash(input.password, 10);
    const [u] = await sql`insert into users (email, password_hash, name) values (${input.email}, ${hash}, ${input.name})
                          returning id, email::text, name, role`;
    const user = u as AuthUser;
    return ok(c, { token: await signToken(jwtSecret, user), user }, 201);
  })
  .post('/auth/login', async (c) => {
    const { sql, jwtSecret } = c.var.deps;
    const input = await parseBody(c, loginSchema);
    const ip = clientIp((k) => c.req.header(k));
    const windowStart = new Date(Math.floor(Date.now() / WINDOW_MS) * WINDOW_MS).toISOString();
    const [attempt] = await sql`
      insert into login_attempts (ip, window_start) values (${ip}, ${windowStart})
      on conflict (ip, window_start) do update set count = login_attempts.count + 1 returning count`;
    if (attempt.count > MAX_ATTEMPTS) throw fail(429, 'too_many_attempts', 'Too many attempts. Try again in 15 minutes.');

    const rows = await sql`select id, email::text, name, role, password_hash from users where email = ${input.email}`;
    const row = rows[0];
    if (!row || !(await bcrypt.compare(input.password, row.password_hash))) throw fail(401, 'invalid_credentials', 'Wrong email or password.');
    const user: AuthUser = { id: row.id, email: row.email, name: row.name, role: row.role };
    return ok(c, { token: await signToken(jwtSecret, user), user });
  });

export const me = new Hono<Env>()
  .use('/me/*', requireRole())
  .use('/me', requireRole())
  .get('/me', (c) => ok(c, c.var.user))
  .get('/me/orders', async (c) => {
    const u = c.var.user!;
    const rows = await c.var.deps.sql`
      select number, status, items, total::float, currency, created_at from orders
      where user_id = ${u.id} or email = ${u.email} order by created_at desc limit 50`;
    return ok(c, rows);
  })
  .get('/me/garage', async (c) => {
    const rows = await c.var.deps.sql`select id, label, vehicle_slug, notes, created_at from garage where user_id = ${c.var.user!.id} order by created_at`;
    return ok(c, rows);
  })
  .post('/me/garage', async (c) => {
    const g = await parseBody(c, garageSchema);
    const [row] = await c.var.deps.sql`
      insert into garage (user_id, label, vehicle_slug, notes) values (${c.var.user!.id}, ${g.label}, ${g.vehicle_slug ?? null}, ${g.notes ?? null})
      returning id, label, vehicle_slug, notes, created_at`;
    return ok(c, row, 201);
  })
  .delete('/me/garage/:id', async (c) => {
    await c.var.deps.sql`delete from garage where id = ${Number(c.req.param('id'))} and user_id = ${c.var.user!.id}`;
    return ok(c, { deleted: true });
  });
