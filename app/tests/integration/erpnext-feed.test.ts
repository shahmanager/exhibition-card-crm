import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { registerHooks } from 'node:module';
import test from 'node:test';

type D1Result = { success: true; results: unknown[]; meta: { changes: number } };

// A small D1 surface backed by Node 24's real SQLite engine. Drizzle still compiles
// and executes the production queries; only the Cloudflare transport is replaced.
class D1Sqlite {
  constructor(readonly sqlite: DatabaseSync) {}
  prepare(query: string) {
    let values: unknown[] = [];
    const statement = this.sqlite.prepare(query);
    const bound = {
      bind: (...args: unknown[]) => { values = args; return bound; },
      async run(): Promise<D1Result> {
        const result = statement.run(...values as never[]);
        return { success: true, results: [], meta: { changes: Number(result.changes) } };
      },
      async all(): Promise<D1Result> {
        return { success: true, results: statement.all(...values as never[]), meta: { changes: 0 } };
      },
      async first<T = Record<string, unknown>>(column?: string): Promise<T | null> {
        const row = statement.get(...values as never[]) as Record<string, unknown> | undefined;
        return row ? (column ? row[column] as T : row as T) : null;
      },
      raw: async () => statement.all(...values as never[]).map((row) => Object.values(row as object)),
    };
    return bound;
  }
  async batch(statements: ReturnType<D1Sqlite['prepare']>[]) {
    const output = [];
    for (const statement of statements) output.push(await statement.run());
    return output;
  }
  async exec(query: string) { this.sqlite.exec(query); return { count: 0, duration: 0 }; }
}

const manager = { user: { id: 'uat-manager', orgId: 'uat', name: 'Synthetic Manager', role: 'manager', active: true }, orgId: 'uat' };
let session: typeof manager | null = manager;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/lib/auth/session') {
      return { url: 'data:text/javascript,export%20async%20function%20getSession()%7Breturn%20globalThis.__erpFeedSession%7D', shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const token = 'synthetic-test-feed-token-0123456789abcdef';
process.env.ERPNEXT_FEED_TOKEN = token;
process.env.ERPNEXT_ORG_ID = 'uat';
process.env.ERPNEXT_EVENT_ID = 'show';
const sqlite = new DatabaseSync(':memory:');
const dbBinding = new D1Sqlite(sqlite);
Reflect.set(globalThis, Symbol.for('__cloudflare-context__'), { env: { DB: dbBinding } });
(globalThis as typeof globalThis & { __erpFeedSession?: unknown }).__erpFeedSession = session;

const setup = async () => {
  for (const migration of ['0001_initial.sql', '0003_erpnext_lead_outbox.sql']) {
    sqlite.exec(await readFile(new URL(`../../migrations/${migration}`, import.meta.url), 'utf8'));
  }
  sqlite.prepare('INSERT INTO orgs(id,name,created_at) VALUES(?,?,?)').run('uat', 'UAT Visitors', Date.now());
  sqlite.prepare('INSERT INTO orgs(id,name,created_at) VALUES(?,?,?)').run('other', 'Other UAT', Date.now());
  sqlite.prepare("INSERT INTO users(id,org_id,name,role,active,created_at) VALUES('uat-manager','uat','Synthetic Manager','manager',1,?)").run(Date.now());
  sqlite.prepare("INSERT INTO users(id,org_id,name,role,active,created_at) VALUES('booth','uat','Synthetic Collector','collector',1,?)").run(Date.now());
  sqlite.prepare("INSERT INTO events(id,org_id,name,starts_on,ends_on,is_active,created_at) VALUES('show','uat','UAT Visitors','2026-01-01','2026-12-31',1,?)").run(Date.now());
  sqlite.prepare("INSERT INTO events(id,org_id,name,starts_on,ends_on,is_active,created_at) VALUES('other-show','other','Other Show','2026-01-01','2026-12-31',1,?)").run(Date.now());
  const insert = sqlite.prepare(`INSERT INTO leads(id,org_id,event_id,client_lead_id,captured_by_id,captured_by_name,captured_at,
    full_name,company_name,primary_email,processing_status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  insert.run('lead-a', 'uat', 'show', 'uat-a', 'booth', 'Synthetic Collector', 1700000000000, 'Synthetic Visitor', 'UAT Visitors', 'visitor@example.test', 'DONE', Date.now(), 1700000000001);
  insert.run('lead-other', 'other', 'other-show', 'other-a', 'booth', 'Synthetic Collector', 1700000000000, 'Synthetic Visitor', 'UAT Visitors', 'visitor@example.test', 'DONE', Date.now(), 1700000000002);
};

const approvalReq = (revision: number) => new Request('http://local/api/leads/lead-a/erpnext-approve', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision, interest: 'Synthetic booth interest', note: 'Synthetic approval note' }),
});
const feedReq = (after = '0', auth = `Bearer ${token}`) => new Request(`http://local/api/erpnext/leads?after=${after}`, { headers: { authorization: auth } });

test('approved DONE lead reaches the scoped feed once; GET, retry, stale, denied, and no-media contracts hold', async () => {
  await setup();
  const { POST: approve, GET: approvalState } = await import('../../src/app/api/leads/[id]/erpnext-approve/route');
  const { GET: feed } = await import('../../src/app/api/erpnext/leads/route');
  const params = { params: Promise.resolve({ id: 'lead-a' }) };
  const initial = await approvalState(new Request('http://local/api/leads/lead-a/erpnext-approve'), params);
  assert.equal(initial.status, 200);
  assert.equal((await initial.json()).enabled, true);
  sqlite.exec("UPDATE leads SET processing_status='PROCESSING' WHERE id='lead-a'");
  assert.equal((await approve(approvalReq(1700000000001), params)).status, 409);
  assert.equal((await (await feed(feedReq())).json()).rows.length, 0);
  sqlite.exec("UPDATE leads SET processing_status='DONE' WHERE id='lead-a'");

  const approved = await approve(approvalReq(1700000000001), params);
  assert.equal(approved.status, 201);
  assert.equal((await approved.json()).approved, true);
  assert.equal((await approvalState(new Request('http://local/api/leads/lead-a/erpnext-approve'), params)).status, 200);
  assert.equal((await (await approvalState(new Request('http://local/api/leads/lead-a/erpnext-approve'), params)).json()).enabled, false);
  assert.equal((await (await approvalState(new Request('http://local/api/leads/lead-a/erpnext-approve'), params)).json()).approved, true);

  const page = await feed(feedReq());
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'no-store, private');
  const payload = await page.json();
  assert.equal(payload.orgId, 'uat');
  assert.equal(payload.eventId, 'show');
  assert.equal(payload.rows.length, 1);
  const row = payload.rows[0];
  assert.equal(row.clientLeadId, 'uat-a');
  assert.equal(row.fullName, 'Synthetic Visitor');
  assert.equal(row.primaryEmail, 'visitor@example.test');
  assert.equal(row.eventName, 'UAT Visitors');
  assert.equal(row.capturedById, 'booth');
  assert.equal('assets' in row, false);
  assert.equal('media' in row, false);
  assert.equal((await (await feed(feedReq('1'))).json()).rows.length, 0);
  assert.equal((await feed(feedReq('0', 'Bearer wrong'))).status, 401);
  assert.equal((await feed(feedReq('-1'))).status, 400);

  if (process.env.CARD_TEST_FIXTURE) await writeFile(process.env.CARD_TEST_FIXTURE, JSON.stringify(payload, null, 2), { mode: 0o600 });

  const replay = await approve(approvalReq(1700000000001), params);
  assert.equal(replay.status, 409);
  assert.equal((await approve(approvalReq(1700000000000), params)).status, 409);
  assert.equal((await approve(approvalReq(1700000000002), { params: Promise.resolve({ id: 'lead-other' }) })).status, 409);

  session = { ...manager, orgId: 'other', user: { ...manager.user, orgId: 'other' } };
  (globalThis as typeof globalThis & { __erpFeedSession?: unknown }).__erpFeedSession = session;
  assert.equal((await approve(approvalReq(1700000000002), { params: Promise.resolve({ id: 'lead-other' }) })).status, 409);
  session = { ...manager, user: { ...manager.user, role: 'collector' } };
  (globalThis as typeof globalThis & { __erpFeedSession?: unknown }).__erpFeedSession = session;
  assert.equal((await approve(approvalReq(1700000000001), params)).status, 403);

  sqlite.prepare("DELETE FROM leads WHERE id = 'lead-a'").run();
  assert.deepEqual((await (await feed(feedReq())).json()).rows, payload.rows);
  sqlite.close();
});
