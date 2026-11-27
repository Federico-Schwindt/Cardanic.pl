import type { Context, MiddlewareHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { SignJWT, jwtVerify } from 'jose';
import type { ZodType } from 'zod';
import type { Sql } from '@cardanic/db';

export type Role = 'customer' | 'admin' | 'owner';
export type AuthUser = { id: string; email: string; name: string; role: Role };

export type Deps = {
  sql: Sql;
  jwtSecret: string;
  allowedOrigins: string[];
  dispatch?: () => Promise<void>;
  now?: () => Date;
};

export type Env = { Variables: { deps: Deps; user?: AuthUser } };

export const fail = (status: 400 | 401 | 403 | 404 | 409 | 429 | 500, code: string, message: string) =>
  new HTTPException(status, { res: Response.json({ ok: false, error: { code, message } }, { status }) });

export const ok = <T>(c: Context, data: T, status: 200 | 201 = 200) => c.json({ ok: true as const, data }, status);

export async function parseBody<T>(c: Context, schema: ZodType<T>): Promise<T> {
  const raw = await c.req.json().catch(() => {
    throw fail(400, 'invalid_json', 'Request body must be JSON.');
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw fail(400, 'validation_error', `${first?.path.join('.') || 'body'}: ${first?.message ?? 'invalid'}`);
  }
  return parsed.data;
}

const key = (secret: string) => new TextEncoder().encode(secret);

export const signToken = (secret: string, user: AuthUser) =>
  new SignJWT({ email: user.email, name: user.name, role: user.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(key(secret));

/** Reads an optional Bearer token; sets c.var.user when valid. */
export const readAuth: MiddlewareHandler<Env> = async (c, next) => {
  const header = c.req.header('authorization');
  if (header?.startsWith('Bearer ')) {
    try {
      const { payload } = await jwtVerify(header.slice(7), key(c.var.deps.jwtSecret));
      c.set('user', { id: payload.sub!, email: String(payload.email), name: String(payload.name), role: payload.role as Role });
    } catch {
      /* invalid/expired token → anonymous */
    }
  }
  await next();
};

export const requireRole =
  (...roles: Role[]): MiddlewareHandler<Env> =>
  async (c, next) => {
    const user = c.var.user;
    if (!user) throw fail(401, 'unauthorized', 'Sign in required.');
    if (roles.length && !roles.includes(user.role)) throw fail(403, 'forbidden', 'Not allowed.');
    await next();
  };
