import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  CollectorDenial,
  assertCollectorForExhibition,
  assertSessionUsable,
} from '../src/lib/auth/collector-scope';

const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const now = new Date('2026-09-03T10:00:00.000Z');
const live = new Date('2026-12-03T10:00:00.000Z');
const expired = new Date('2026-01-03T10:00:00.000Z');
const session = { userId: 'u1', orgId: 'o1', role: 'collector' as const, active: true };
const exhibition = { id: 'e1', orgId: 'o1' };

function denial(fn: () => unknown): CollectorDenial {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof CollectorDenial);
    return e;
  }
  assert.fail('expected a CollectorDenial');
}

test('an expired collector session is denied as unauthenticated', () => {
  assert.equal(denial(() => assertSessionUsable(session, { expiresAt: expired }, now)).code, 'UNAUTHENTICATED');
});

test('a revoked collector session is denied as unauthenticated', () => {
  assert.equal(denial(() => assertSessionUsable(null, null, now)).code, 'UNAUTHENTICATED');
  assert.equal(denial(() => assertSessionUsable(session, null, now)).code, 'UNAUTHENTICATED');
});

test('a disabled collector account is forbidden, not sent round the login loop', () => {
  assert.equal(
    denial(() => assertSessionUsable({ ...session, active: false }, { expiresAt: live }, now)).code,
    'FORBIDDEN',
  );
});

test('a collector bound to another exhibition is denied for the wrong exhibition', () => {
  assert.equal(
    denial(() => assertCollectorForExhibition(session, { expiresAt: live }, { id: 'e9', orgId: 'o9' }, now)).code,
    'FORBIDDEN',
  );
  assert.equal(
    denial(() => assertCollectorForExhibition(session, { expiresAt: live }, null, now)).code,
    'FORBIDDEN',
  );
});

test('a live collector session scoped to the exhibition passes', () => {
  assert.deepEqual(assertCollectorForExhibition(session, { expiresAt: live }, exhibition, now), session);
});

test('server guards deny by default with no open mode', async () => {
  const guard = await source('src/lib/api/guard.ts');
  assert.match(guard, /UNAUTHENTICATED/);
  assert.match(guard, /FORBIDDEN/);
  assert.match(guard, /deny-by-default/);
  const sessionLib = await source('src/lib/auth/session.ts');
  assert.match(sessionLib, /gt\(sessions\.expiresAt/);
  const leads = await source('src/app/api/leads/route.ts');
  assert.match(leads, /classifyReplay/);
  assert.match(leads, /clientLeadId is already in use/);
});
