import assert from 'node:assert/strict';
import test from 'node:test';

import {
  forwardLeadToBop360,
  postCaptureToBop360,
  type ForwardDeps,
} from '../src/lib/bop360/forward';
import type { MappableLead } from '../src/lib/bop360/mapping';

const LEAD: MappableLead & { orgId: string } = {
  orgId: 'org-1',
  clientLeadId: '44444444-4444-4444-8444-444444444444',
  capturedAt: new Date('2026-09-07T10:00:00.000Z'),
  capturedByName: 'Ramesh',
  noteTranscript: null,
  noteTranscriptEn: null,
  extraction: {
    fullName: 'Asha Shah',
    jobTitle: null,
    companyName: 'Acme Industries',
    phones: [],
    emails: [],
    website: null,
    addressFull: null,
    addresses: [],
    otherRelevantDetails: [],
    city: null,
    state: null,
    country: null,
    gstin: null,
    rawText: 'ACME',
    fieldConfidence: {},
  },
  insight: null,
  assets: [],
};

const ENV = {
  BOP360_API_BASE_URL: 'https://bop360.test',
  BOP360_EXHIBITION_ID: 'exh-1',
  BOP360_COLLECTOR_SESSION_ID: 'sess-1',
};

const withBridgeEnv = async (fn: () => Promise<void>) => {
  const saved = { ...process.env };
  Object.assign(process.env, ENV);
  try {
    await fn();
  } finally {
    for (const key of Object.keys(ENV)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
};

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const testDeps = (overrides: Partial<ForwardDeps> = {}) => {
  const recorded: Array<unknown> = [];
  const deps: ForwardDeps = {
    loadLead: async () => LEAD,
    postCapture: async () => jsonResponse(201, { captureId: 'cap-9', replayed: false }),
    recordSync: async (row) => {
      recorded.push(row);
    },
    ...overrides,
  };
  return { deps, recorded };
};

test('a first delivery records SENT with the BOP360 capture id', async () => {
  await withBridgeEnv(async () => {
    const { deps, recorded } = testDeps();
    const result = await forwardLeadToBop360('lead-1', deps);
    assert.equal(result.ok, true);
    assert.equal(result.status, 'SENT');
    assert.equal(result.captureId, 'cap-9');
    assert.deepEqual(recorded, [{ leadId: 'lead-1', status: 'SENT', captureId: 'cap-9', error: undefined }]);
  });
});

test('the wire call hits /vantage/v1/captures with the session header and the same UUID', async () => {
  const seen: Array<{ url: string; init: RequestInit }> = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    return jsonResponse(201, { captureId: 'cap-9', replayed: false });
  }) as typeof fetch;
  try {
    await postCaptureToBop360(
      { apiBaseUrl: 'https://bop360.test', exhibitionId: 'exh-1', collectorSessionId: 'sess-1', timeoutMs: 1000 },
      { captureUuid: '44444444-4444-4444-8444-444444444444' },
    );
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(seen[0].url, 'https://bop360.test/vantage/v1/captures');
  const headers = new Headers(seen[0].init.headers);
  assert.equal(headers.get('x-collector-session'), 'sess-1');
  assert.equal((JSON.parse(seen[0].init.body as string) as { captureUuid: string }).captureUuid, '44444444-4444-4444-8444-444444444444');
});

test('a replay returns the original capture and learns a LINKED row', async () => {
  await withBridgeEnv(async () => {
    const { deps, recorded } = testDeps({
      postCapture: async () =>
        jsonResponse(200, { captureId: 'cap-9', replayed: true, row: { crm_sync_status: 'LINKED' } }),
    });
    const result = await forwardLeadToBop360('lead-1', deps);
    assert.equal(result.ok, true);
    assert.equal(result.status, 'LINKED');
    assert.equal(result.replayed, true);
    assert.deepEqual(recorded, [{ leadId: 'lead-1', status: 'LINKED', captureId: 'cap-9', error: undefined }]);
  });
});

test('a refused capture is FAILED with a retryable reason, never thrown', async () => {
  await withBridgeEnv(async () => {
    const { deps } = testDeps({
      postCapture: async () => jsonResponse(403, { error: { code: 'UNAUTHORIZED', message: 'denied' } }),
    });
    const result = await forwardLeadToBop360('lead-1', deps);
    assert.equal(result.ok, false);
    assert.equal(result.status, 'FAILED');
    assert.match(result.error ?? '', /403/);
  });
});

test('an unreachable BOP360 is FAILED with a retryable reason, never thrown', async () => {
  await withBridgeEnv(async () => {
    const { deps } = testDeps({
      postCapture: async () => {
        throw new Error('fetch failed');
      },
    });
    const result = await forwardLeadToBop360('lead-1', deps);
    assert.equal(result.ok, false);
    assert.equal(result.status, 'FAILED');
    assert.match(result.error ?? '', /reach BOP360/);
  });
});

test('an unconfigured bridge skips without touching the network or sync rows', async () => {
  const saved = { ...process.env };
  delete process.env.BOP360_API_BASE_URL;
  delete process.env.BOP360_EXHIBITION_ID;
  delete process.env.BOP360_COLLECTOR_SESSION_ID;
  try {
    let posted = 0;
    const { deps, recorded } = testDeps({
      postCapture: async () => {
        posted += 1;
        throw new Error('must not be called');
      },
    });
    const result = await forwardLeadToBop360('lead-1', deps);
    assert.equal(result.skipped, true);
    assert.equal(posted, 0);
    assert.deepEqual(recorded, []);
  } finally {
    Object.assign(process.env, saved);
  }
});
