import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { requestIp } from '../src/app/api/auth/helpers';

test('authentication trusts Cloudflare client IP before spoofable forwarding headers', () => {
  const request = new Request('https://carddesk.test/login', {
    headers: { 'cf-connecting-ip': '203.0.113.10', 'x-forwarded-for': '198.51.100.5' },
  });
  assert.equal(requestIp(request), '203.0.113.10');
});

test('browser responses receive compatibility-safe security headers', async () => {
  const config = await readFile(new URL('../next.config.ts', import.meta.url), 'utf8');

  assert.match(config, /poweredByHeader:\s*false/);
  assert.match(config, /Content-Security-Policy/);
  assert.match(config, /frame-ancestors 'none'/);
  assert.match(config, /X-Frame-Options/);
  assert.match(config, /X-Content-Type-Options/);
  assert.match(config, /Referrer-Policy/);
  assert.match(config, /Permissions-Policy/);
});

test('Cloudflare-backed login and capture limits fail open to avoid an exhibition outage', async () => {
  const [wrangler, limiter, helpers, signin, uploads, leads] = await Promise.all([
    readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'),
    readFile(new URL('../src/lib/security/rate-limit.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/app/api/auth/helpers.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/app/api/auth/signin/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/app/api/uploads/sign/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/app/api/leads/route.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(wrangler, /AUTH_RATE_LIMITER/);
  assert.match(wrangler, /CAPTURE_RATE_LIMITER/);
  assert.match(limiter, /return true/);
  assert.match(helpers, /await.*AUTH_RATE_LIMITER/s);
  assert.match(signin, /await checkRateLimit/);
  assert.match(uploads, /CAPTURE_RATE_LIMITER/);
  assert.match(leads, /CAPTURE_RATE_LIMITER/);
});

test('lead creation accepts only its organisation-owned signed media keys', async () => {
  const route = await readFile(new URL('../src/app/api/leads/route.ts', import.meta.url), 'utf8');

  assert.match(route, /expectedStorageKey/);
  assert.match(route, /session\.orgId/);
  assert.match(route, /clientLeadId/);
  assert.match(route, /storageKey.*does not match/i);
  assert.match(route, /assets\.length === 0/);
});

test('AI processing never fetches user-supplied absolute URLs', async () => {
  const pipeline = await readFile(new URL('../src/lib/ai/pipeline.ts', import.meta.url), 'utf8');

  assert.doesNotMatch(pipeline, /storageKey\.startsWith\(['"]http/);
  assert.doesNotMatch(pipeline, /fetch\(storageKey\)/);
});

test('stored photos retain no automatic expiration', async () => {
  const storage = await readFile(new URL('../src/lib/storage/r2.ts', import.meta.url), 'utf8');

  assert.doesNotMatch(storage, /expirationTtl/);
  assert.match(storage, /media\(\)\.put/);
});
