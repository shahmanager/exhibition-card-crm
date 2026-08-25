/**
 * Database client.
 *
 * Owns: the single Drizzle instance every module queries through. Nothing else
 * constructs a connection — a second pool in a serverless function is how connection
 * limits get exhausted under load.
 *
 * Failure modes:
 *   - DATABASE_URL missing → throws at import time, deliberately. A server that starts
 *     without a database and fails on the first capture is worse than one that refuses
 *     to start at all.
 *   - Neon cold start → the first query after idle takes ~500ms while the compute
 *     resumes (docs/DECISIONS.md D3). This is normal, not an error. Do NOT wrap calls
 *     in a retry loop that reports it as a failure; you will mask real errors behind
 *     a delay everyone learns to ignore.
 */

import { drizzle } from 'drizzle-orm/neon-http';
import { neon } from '@neondatabase/serverless';
import * as schema from './schema';

const url = process.env.DATABASE_URL;

if (!url) {
  throw new Error(
    'DATABASE_URL is not set. Copy app/.env.example to app/.env.local and fill it in.',
  );
}

// Must be the POOLED connection string (…-pooler.…). Vercel functions are short-lived
// and a direct connection per invocation will exhaust Neon's limit during an
// exhibition, at exactly the moment nobody can debug it.
if (!url.includes('-pooler.')) {
  console.warn(
    '[db] DATABASE_URL does not look pooled. Use the Neon pooled string, or capture ' +
      'load will exhaust connections.',
  );
}

export const db = drizzle(neon(url), { schema });
export { schema };
