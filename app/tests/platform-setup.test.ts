/**
 * The platform layer: connector registry, resolved status, setup readiness, signup
 * validation.
 *
 * The cases that matter here are the disagreements — a client who asked for a connector
 * we have not built, a stored CONNECTED with no credential behind it, a checklist that
 * would otherwise tick itself green. Every one of those is a way for the product to lie
 * to a paying client about its own state, which is the failure this codebase has already
 * paid for once (docs/LEARNING_LOG.md, the "session expired" login bug).
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { CONNECTION_KINDS } from '../src/lib/db/platform';
import { CONNECTORS, connector, type Connector } from '../src/lib/connections/registry';
import { resolveConnections, resolveStatus, type ConnectionRowLike } from '../src/lib/connections/status';
import { assessReadiness, type ReadinessInput } from '../src/lib/onboarding/readiness';
import { isEmail, validateSignup, MIN_PASSWORD_LENGTH } from '../src/lib/auth/signup';

const APP_DIR = join(import.meta.dirname, '..');

/**
 * Source with comments removed — block, line, and SQL.
 *
 * The `--` case is not hypothetical: the first run of the guard below failed against a
 * correct migration because its own header comment explains that the rollback is a DROP
 * TABLE. That is L-015 in a new language, and it is why every source guard in this
 * codebase strips comments before matching.
 */
function code(path: string): string {
  return readFileSync(join(APP_DIR, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/^\s*--.*$/gm, '');
}

const always = () => true;

function row(over: Partial<ConnectionRowLike> & Pick<ConnectionRowLike, 'kind'>): ConnectionRowLike {
  return { status: 'REQUESTED', displayName: null, lastSyncAt: null, lastError: null, ...over };
}

// ── Registry ─────────────────────────────────────────────────────────────────────

test('the registry, the drizzle enum and the migration CHECK all name the same kinds', () => {
  const registryKinds = CONNECTORS.map((c) => c.kind).sort();
  assert.deepEqual(registryKinds, [...CONNECTION_KINDS].sort());

  // The CHECK constraint is the one that actually rejects a bad write, and it lives in
  // SQL where TypeScript cannot see it. Comments are stripped first: an earlier guard in
  // this codebase passed against a fixed file because the explanatory comment contained
  // the very string it was forbidding (L-015).
  const migration = code('migrations/0003_platform_onboarding.sql');
  const check = migration.match(/kind TEXT NOT NULL CHECK\(kind IN \(([^)]*)\)\)/s);
  assert.ok(check, 'migration 0003 must constrain connections.kind');
  const sqlKinds = check[1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean).sort();
  assert.deepEqual(sqlKinds, registryKinds);
});

test('every connector states what happens without it', () => {
  // A connector that only lists what it unlocks is a sales page. The client needs to
  // know what the product does in the meantime, because "in the meantime" is where they
  // will actually be living for the first few weeks.
  for (const c of CONNECTORS) {
    assert.ok(c.withoutIt.length > 30, `${c.kind} needs an honest "without it"`);
    assert.ok(c.needs.length > 0, `${c.kind} must say what we need`);
    assert.ok(c.unlocks.length > 0, `${c.kind} must say what it unlocks`);
  }
});

test('no connector carries a credential value, only the name of one', () => {
  // The whole security posture of migration 0003 rests on this. A registry entry that
  // held a token would put it in the client bundle.
  const source = code('src/lib/connections/registry.ts');
  assert.equal(/process\.env/.test(source), false, 'the registry must not read the environment');
  for (const c of CONNECTORS) {
    if (c.secretEnv) assert.match(c.secretEnv, /^[A-Z][A-Z0-9_]+$/, `${c.kind} secretEnv must be a variable name`);
  }
});

test('the connections table stores no secret column', () => {
  const migration = code('migrations/0003_platform_onboarding.sql');
  for (const forbidden of ['token TEXT', 'password TEXT', 'api_key TEXT', 'secret TEXT']) {
    assert.equal(migration.includes(forbidden), false, `connections must not have ${forbidden}`);
  }
});

test('migration 0003 alters nothing that already exists', () => {
  // The same promise migration 0002 makes. A single ALTER here would turn a safe
  // additive deploy into one that needs a maintenance window on a live database.
  const migration = code('migrations/0003_platform_onboarding.sql');
  assert.equal(/\bALTER\s+TABLE\b/i.test(migration), false);
  assert.equal(/\bDROP\s+TABLE\b/i.test(migration), false);
});

// ── Resolved status ──────────────────────────────────────────────────────────────

test('no row means not connected, and nothing is broken by that', () => {
  const resolved = resolveConnections([], always);
  assert.equal(resolved.length, CONNECTORS.length);
  assert.ok(resolved.every((c) => c.status === 'NOT_CONNECTED'));
  assert.ok(resolved.every((c) => !c.live));
});

test('a stored CONNECTED with no credential reports as requested, never as working', () => {
  // The lie this module exists to prevent: a row says connected, the environment has no
  // key, and the client is told their data is flowing while nothing syncs at all.
  //
  // Driven through `resolveStatus` with a fabricated connector rather than through the
  // registry, because no shipped connector is yet both AVAILABLE and secret-bearing —
  // the first version of this test silently fell back to CATALOGUE, which needs no
  // secret, and therefore asserted nothing. It becomes reachable through the registry
  // the moment Tally's sync lands, which is precisely when it must already be guarded.
  const built: Connector = { ...CONNECTORS[0], readiness: 'AVAILABLE', secretEnv: 'TEST_SECRET' };
  assert.equal(resolveStatus(built, row({ kind: built.kind, status: 'CONNECTED' }), false), 'NEEDS_CREDENTIAL');
  assert.equal(resolveStatus(built, row({ kind: built.kind, status: 'CONNECTED' }), true), 'CONNECTED');
  // And a failing sync with the credential present is an error, not a missing key.
  assert.equal(resolveStatus(built, row({ kind: built.kind, status: 'ERROR' }), true), 'ERROR');
});

test('asking for a connector we have not built says so rather than blaming the client', () => {
  const planned = CONNECTORS.find((c) => c.readiness === 'PLANNED')!;
  const resolved = resolveConnections([row({ kind: planned.kind, status: 'CONNECTED' })], always);
  const found = resolved.find((c) => c.connector.kind === planned.kind)!;
  assert.equal(found.status, 'NOT_BUILT');
  assert.match(found.nextStep, /not available yet/);
});

test('a built connector with its credential and a good sync is connected', () => {
  const built = CONNECTORS.find((c) => c.readiness === 'AVAILABLE')!;
  const resolved = resolveConnections([row({ kind: built.kind, status: 'CONNECTED' })], always);
  const found = resolved.find((c) => c.connector.kind === built.kind)!;
  assert.equal(found.status, 'CONNECTED');
  assert.equal(found.live, true);
});

test('paused outranks everything — a client who stopped it stays stopped', () => {
  const built = CONNECTORS.find((c) => c.readiness === 'AVAILABLE')!;
  const resolved = resolveConnections([row({ kind: built.kind, status: 'PAUSED' })], always);
  assert.equal(resolved.find((c) => c.connector.kind === built.kind)!.status, 'PAUSED');
});

test('every resolved status carries a next step naming who acts', () => {
  const resolved = resolveConnections(
    CONNECTORS.map((c) => row({ kind: c.kind, status: 'ERROR' })),
    always,
  );
  for (const c of resolved) {
    assert.ok(c.nextStep.length > 10, `${c.connector.kind} must say what happens next`);
  }
});

test('connector() refuses an unknown kind rather than returning undefined', () => {
  assert.throws(() => connector('NOPE' as never), /Unknown connector/);
});

// ── Readiness ────────────────────────────────────────────────────────────────────

const EMPTY: ReadinessInput = {
  userCount: 1,
  partyCount: 0,
  productCount: 0,
  orderCount: 0,
  liveConnectorCount: 0,
  leadCount: 0,
};

test('a brand new workspace is not ready, and says what to do first', () => {
  const r = assessReadiness(EMPTY);
  assert.equal(r.ready, false);
  assert.equal(r.doneCount, 0);
  assert.equal(r.next?.id, 'customers');
  // It must still tell them something they can do today, or the first screen a paying
  // client sees is a list of things that do not work.
  assert.match(r.usableToday, /Card capture works right now/);
});

test('the signup user alone does not count as having added a team', () => {
  assert.equal(assessReadiness(EMPTY).steps.find((s) => s.id === 'team')!.done, false);
  assert.equal(assessReadiness({ ...EMPTY, userCount: 2 }).steps.find((s) => s.id === 'team')!.done, true);
});

test('customers without orders is not ready — reorder timing has no other source', () => {
  const r = assessReadiness({ ...EMPTY, partyCount: 40 });
  assert.equal(r.ready, false);
  assert.equal(r.next?.id, 'orders');
  assert.match(r.usableToday, /will not be guessed/);
});

test('both blocking steps done makes the workspace ready, optional steps or not', () => {
  const r = assessReadiness({ ...EMPTY, partyCount: 40, orderCount: 300 });
  assert.equal(r.ready, true);
  // Optional steps are still outstanding, so `next` must keep pointing somewhere.
  assert.ok(r.next);
  assert.equal(r.next!.blocking, false);
});

test('a fully set up workspace has nothing left to point at', () => {
  const r = assessReadiness({
    userCount: 5,
    partyCount: 40,
    productCount: 60,
    orderCount: 300,
    liveConnectorCount: 2,
    leadCount: 12,
  });
  assert.equal(r.ready, true);
  assert.equal(r.next, null);
  assert.equal(r.doneCount, r.steps.length);
});

test('readiness is derived, so the same input always gives the same verdict', () => {
  const input = { ...EMPTY, partyCount: 3 };
  assert.deepEqual(assessReadiness(input), assessReadiness(input));
});

// ── Signup validation ────────────────────────────────────────────────────────────

const VALID = {
  orgName: 'Bright Office Products',
  fullName: 'Devam Shah',
  email: 'Devam@BOPSolutions.in',
  password: 'a-long-enough-one',
  accessCode: 'letmein-2026',
};

test('a good signup normalises the email and keeps the business name intact', () => {
  const v = validateSignup(VALID);
  assert.equal(v.email, 'devam@bopsolutions.in');
  assert.equal(v.orgName, 'Bright Office Products');
  assert.equal(v.city, null);
});

test('a real Indian business name is not rejected by a tidy-name rule', () => {
  // "M/s. Sharma & Co. (Unit II)" is a customer, not an attack. Any regex on org names
  // would have to let this through, so there is no regex.
  const v = validateSignup({ ...VALID, orgName: 'M/s. Sharma & Co. (Unit II)' });
  assert.equal(v.orgName, 'M/s. Sharma & Co. (Unit II)');
});

test('each missing field names itself rather than failing generically', () => {
  assert.throws(() => validateSignup({ ...VALID, orgName: '  ' }), /business name/i);
  assert.throws(() => validateSignup({ ...VALID, fullName: '' }), /your name/i);
  assert.throws(() => validateSignup({ ...VALID, email: 'not-an-email' }), /valid email/i);
});

test('a short password is refused with the required length stated', () => {
  assert.throws(
    () => validateSignup({ ...VALID, password: 'x'.repeat(MIN_PASSWORD_LENGTH - 1) }),
    new RegExp(String(MIN_PASSWORD_LENGTH)),
  );
});

test('a password at exactly the minimum is accepted', () => {
  const v = validateSignup({ ...VALID, password: 'x'.repeat(MIN_PASSWORD_LENGTH) });
  assert.equal(v.password.length, MIN_PASSWORD_LENGTH);
});

test('the password is never trimmed or truncated', () => {
  // Trimming a password silently changes a credential, and the user would then be unable
  // to sign in with the string they actually typed.
  const password = '  spaces  matter  ';
  assert.equal(validateSignup({ ...VALID, password }).password, password);
});

test('email shape: accepts what real addresses look like, rejects what cannot be one', () => {
  for (const good of ['a@b.co', 'devam+crm@bopsolutions.in', 'first.last@sub.domain.co.in']) {
    assert.equal(isEmail(good), true, good);
  }
  for (const bad of ['', 'plain', 'a@b', 'a@@b.co', 'a b@c.co', 'a@.co', 'a@b.']) {
    assert.equal(isEmail(bad), false, bad);
  }
});

test('signup is off unless an access code long enough to matter is configured', async () => {
  const before = process.env.SIGNUP_ACCESS_CODE;
  const { signupAccessCode } = await import('../src/lib/auth/signup');
  try {
    delete process.env.SIGNUP_ACCESS_CODE;
    assert.equal(signupAccessCode(), null, 'unset means off');
    process.env.SIGNUP_ACCESS_CODE = 'short';
    assert.equal(signupAccessCode(), null, 'a five-character code is not a gate');
    process.env.SIGNUP_ACCESS_CODE = '  letmein-2026  ';
    assert.equal(signupAccessCode(), 'letmein-2026');
  } finally {
    if (before === undefined) delete process.env.SIGNUP_ACCESS_CODE;
    else process.env.SIGNUP_ACCESS_CODE = before;
  }
});

test('the signup route is gated and answers 404, not 403, when disabled', () => {
  // A disabled module must not confirm its own existence (AGENTS.md). Asserted against
  // the source because the alternative is booting a Worker with a D1 binding.
  const source = code('src/app/api/auth/signup/route.ts');
  assert.match(source, /signupAccessCode\(\)/);
  assert.match(source, /'NOT_FOUND'/);
  assert.equal(/'FORBIDDEN'/.test(source), false);
  // And it must use a constant-time compare on the code itself.
  assert.match(source, /timingSafeEqual/);
});

test('signup creates a manager, never a collector', () => {
  const source = code('src/app/api/auth/signup/route.ts');
  assert.match(source, /role: 'manager'/);
  assert.equal(/role: 'collector'/.test(source), false);
});

test('the signup page is rendered per request, never frozen into the build', () => {
  // Caught by the build log: the route was marked ○ (static), which bakes the value of
  // SIGNUP_ACCESS_CODE at build time. A deployment built without the variable would then
  // answer 404 for ever, even after the secret was set on the Worker.
  const source = code('src/app/signup/page.tsx');
  assert.match(source, /export const dynamic = 'force-dynamic'/);
});
