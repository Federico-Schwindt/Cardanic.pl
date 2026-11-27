import { serve } from '@hono/node-server';
import { appFromEnv } from './env-app.ts';

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: appFromEnv().fetch, port });
console.log(`API on http://localhost:${port}/api`);
