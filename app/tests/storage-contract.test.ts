import assert from 'node:assert/strict';
import test from 'node:test';

import * as storage from '../src/lib/storage';

test('storage adapter exposes object download for AI processing', () => {
  assert.equal(typeof storage.getObject, 'function');
});
