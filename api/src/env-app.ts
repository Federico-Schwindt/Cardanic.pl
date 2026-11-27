import { neon } from '@neondatabase/serverless';
import { createApp } from './app.ts';

/** Builds the app from environment variables (Vercel + local dev). */
export function appFromEnv() {
  const url = process.env.DATABASE_URL;
  const secret = process.env.JWT_SECRET;
  if (!url || !secret) throw new Error('DATABASE_URL and JWT_SECRET are required');
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const repo = process.env.GITHUB_REPO ?? 'Federico-Schwindt/Cardanic.pl';
  return createApp({
    sql: neon(url),
    jwtSecret: secret,
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    dispatch: token
      ? async () => {
          const r = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
            method: 'POST',
            headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'cardanic-api' },
            body: JSON.stringify({ event_type: 'publish-catalog' }),
          });
          if (!r.ok) throw new Error(`GitHub dispatch failed: ${r.status}`);
        }
      : undefined,
  });
}
