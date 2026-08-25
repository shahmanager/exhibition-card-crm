import type { Config } from 'drizzle-kit';

// DATABASE_URL must be the POOLED Neon string. Vercel functions are short-lived and
// will exhaust direct connections under any real capture load (docs/DECISIONS.md D3).
export default {
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL! },
} satisfies Config;
