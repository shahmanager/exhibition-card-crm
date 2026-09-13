import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

/**
 * Wiring guards: the bridge must reuse the existing pipeline and retry
 * machinery instead of growing a parallel path. These pin the call sites so
 * a refactor cannot silently drop the forward.
 */
test('processed leads forward to BOP360 without touching processing status', async () => {
  const pipeline = await readFile(new URL('../src/lib/ai/pipeline.ts', import.meta.url), 'utf8');
  assert.match(pipeline, /forwardLeadToBop360\(leadId\)/);
  assert.match(pipeline, /if \(isUsable\)/);
  // The forward never assigns processingStatus: a bridge outage must not
  // flip a DONE lead to FAILED.
  const hookStart = pipeline.indexOf('forwardLeadToBop360(leadId)');
  const hookEnd = pipeline.indexOf('return {', hookStart);
  assert.doesNotMatch(pipeline.slice(hookStart, hookEnd), /processingStatus/);
});

test('a dedicated bridge retry route reuses the same forward function', async () => {
  const route = await readFile(
    new URL('../src/app/api/leads/[id]/bop360-retry/route.ts', import.meta.url),
    'utf8',
  );
  assert.match(route, /requireManager/);
  assert.match(route, /forwardLeadToBop360/);
  assert.match(route, /processingStatus !== 'DONE'/);
});

test('bridge credentials are server-only env, never NEXT_PUBLIC', async () => {
  const config = await readFile(new URL('../src/lib/bop360/config.ts', import.meta.url), 'utf8');
  assert.match(config, /BOP360_COLLECTOR_SESSION_ID/);
  const codeLines = config.split('\n').filter((line) => !line.trim().startsWith('*') && !line.trim().startsWith('//'));
  assert.doesNotMatch(codeLines.join('\n'), /NEXT_PUBLIC_\w+\s*[,}=)]/);
  const forward = await readFile(new URL('../src/lib/bop360/forward.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(forward, /NEXT_PUBLIC/);
  assert.match(forward, /x-collector-session/);
});

test('the bridge migration is additive with a stated rollback', async () => {
  const migration = await readFile(new URL('../migrations/0002_bop360_sync.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE bop360_sync/);
  assert.match(migration, /Rollback/);
  const statements = migration.split('\n').filter((line) => !line.trim().startsWith('--'));
  assert.doesNotMatch(statements.join('\n'), /ALTER TABLE leads/);
  assert.doesNotMatch(statements.join('\n'), /DROP TABLE/);
});

test('sync recording uses atomic upsert and preserves retryability', async () => {
  const forward = await readFile(new URL('../src/lib/bop360/forward.ts', import.meta.url), 'utf8');
  assert.match(forward, /onConflictDoUpdate/);
  assert.match(forward, /attempts: sql.*\+ 1/);
  assert.doesNotMatch(forward, /const existing = await db\.select/);
  assert.match(forward, /lastError: row\.status === 'FAILED' \? \(row\.error \?\? bop360Sync\.lastError\) : null/);
});
