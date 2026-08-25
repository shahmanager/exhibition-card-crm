import assert from 'node:assert/strict';
import test from 'node:test';

import { clearCardDeskBrowserState } from '../src/lib/auth/login-browser-state';

test('successful login removes stale CardDesk service workers and caches', async () => {
  const unregistered: string[] = [];
  const deleted: string[] = [];
  await clearCardDeskBrowserState({
    serviceWorker: {
      getRegistrations: async () => [
        { unregister: async () => { unregistered.push('one'); return true; } },
        { unregister: async () => { unregistered.push('two'); return true; } },
      ],
    },
    cacheStorage: {
      keys: async () => ['carddesk-shell-v1', 'unrelated-cache'],
      delete: async (key) => { deleted.push(key); return true; },
    },
  });

  assert.deepEqual(unregistered, ['one', 'two']);
  assert.deepEqual(deleted, ['carddesk-shell-v1']);
});
