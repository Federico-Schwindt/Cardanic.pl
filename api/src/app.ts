import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { type Deps, type Env, readAuth } from './context.ts';
import { catalog } from './routes/catalog.ts';
import { orders } from './routes/orders.ts';
import { auth, me } from './routes/auth.ts';
import { admin } from './routes/admin.ts';

export function createApp(deps: Deps) {
  const app = new Hono<Env>().basePath('/api');

  app.use(
    '*',
    cors({
      origin: (origin) => (deps.allowedOrigins.includes(origin) ? origin : null),
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['content-type', 'authorization'],
      maxAge: 86400,
    }),
  );
  app.use('*', async (c, next) => {
    c.set('deps', deps);
    await next();
  });
  app.use('*', readAuth);

  app.get('/health', (c) => c.json({ ok: true, data: { status: 'up' } }));
  app.route('/', catalog);
  app.route('/', orders);
  app.route('/', auth);
  app.route('/', me);
  app.route('/', admin);

  app.notFound((c) => c.json({ ok: false, error: { code: 'not_found', message: 'Route not found.' } }, 404));
  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      const r = err.getResponse();
      return c.newResponse(r.body, r.status as 400, { 'content-type': 'application/json' });
    }
    console.error(err);
    return c.json({ ok: false, error: { code: 'server_error', message: 'Something went wrong.' } }, 500);
  });
  return app;
}
