import { migrate } from './reset.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL missing (put it in the repo-root .env)');
await migrate(url);
console.log('schema applied');
