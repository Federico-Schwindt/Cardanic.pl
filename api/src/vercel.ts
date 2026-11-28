// Vercel project env NODEJS_HELPERS=0 is required: with helpers on, Vercel pre-reads the request body and
// Hono's req.json() waits forever on POST (register, login, orders), ending in FUNCTION_INVOCATION_TIMEOUT.
import { handle } from '@hono/node-server/vercel';
import { appFromEnv } from './env-app.ts';

export const config = { api: { bodyParser: false } };
export default handle(appFromEnv());
