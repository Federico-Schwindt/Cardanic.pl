import { handle } from '@hono/node-server/vercel';
import { appFromEnv } from './env-app.ts';

export const config = { api: { bodyParser: false } };
export default handle(appFromEnv());
