import { getCloudflareContext } from '@opennextjs/cloudflare';
import { drizzle } from 'drizzle-orm/d1';
import type { AnyD1Database } from 'drizzle-orm/d1';
import * as schema from './schema';

interface CardMediaNamespace {
  put(key: string, value: ArrayBuffer | ArrayBufferView | ReadableStream, options?: { expirationTtl?: number; metadata?: object }): Promise<void>;
  delete(key: string): Promise<void>;
  get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>;
  getWithMetadata<Metadata>(key: string, type: 'arrayBuffer'): Promise<{ value: ArrayBuffer | null; metadata: Metadata | null }>;
}

declare global {
  interface CloudflareEnv {
    DB: AnyD1Database;
    CARD_MEDIA: CardMediaNamespace;
  }
}

function requestDb() {
  const { env } = getCloudflareContext();
  return drizzle(env.DB, { schema });
}

// Resolve the D1 binding lazily inside each request while preserving the existing
// `db.select()` module contract across the application.
export const db = new Proxy({} as ReturnType<typeof requestDb>, {
  get(_target, property) {
    const current = requestDb();
    const value = Reflect.get(current, property, current);
    return typeof value === 'function' ? value.bind(current) : value;
  },
});

export { schema };
