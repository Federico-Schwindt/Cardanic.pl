import { neon } from '@neondatabase/serverless';
import { randomBytes } from 'node:crypto';
import { appendFile, readFile } from 'node:fs/promises';
import { ensureStaffUsers, migrate, resetDemo } from './reset.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL missing (put it in the repo-root .env)');

const envLocal = new URL('../.env.local', import.meta.url);
const existing = await readFile(envLocal, 'utf8').catch(() => '');
const get = (k: string) => existing.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1];
const pw = () => randomBytes(9).toString('base64url');

const creds = {
  ownerEmail: get('OWNER_EMAIL') ?? 'owner@cardanic.demo',
  ownerPassword: get('OWNER_PASSWORD') ?? pw(),
  adminEmail: get('ADMIN_EMAIL') ?? 'admin@cardanic.demo',
  adminPassword: get('ADMIN_PASSWORD') ?? pw(),
};

await migrate(url);
const sql = neon(url);
await resetDemo(sql);
const created = await ensureStaffUsers(sql, creds);

if (!get('OWNER_EMAIL')) {
  await appendFile(
    envLocal,
    `OWNER_EMAIL=${creds.ownerEmail}\nOWNER_PASSWORD=${creds.ownerPassword}\nADMIN_EMAIL=${creds.adminEmail}\nADMIN_PASSWORD=${creds.adminPassword}\n`,
  );
}
console.log('seeded', { created, credentialsFile: '.env.local' });
