import assert from 'node:assert/strict';
import test from 'node:test';

import { getModelIds, getModelIdsForOperation } from '../src/lib/ai/client';

test('uses high-throughput stable models in configured fallback order', () => {
  const previousPrimary = process.env.GEMINI_MODEL_ID;
  const previousFallback = process.env.GEMINI_FALLBACK_MODEL_ID;
  process.env.GEMINI_MODEL_ID = 'gemini-3.5-flash-lite';
  process.env.GEMINI_FALLBACK_MODEL_ID = 'gemini-3.1-flash-lite';

  try {
    assert.deepEqual(getModelIds(), [
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
    ]);
  } finally {
    if (previousPrimary === undefined) delete process.env.GEMINI_MODEL_ID;
    else process.env.GEMINI_MODEL_ID = previousPrimary;
    if (previousFallback === undefined) delete process.env.GEMINI_FALLBACK_MODEL_ID;
    else process.env.GEMINI_FALLBACK_MODEL_ID = previousFallback;
  }
});

test('routes concurrent audio work to the secondary quota pool', () => {
  const previousPrimary = process.env.GEMINI_MODEL_ID;
  const previousFallback = process.env.GEMINI_FALLBACK_MODEL_ID;
  process.env.GEMINI_MODEL_ID = 'gemini-3.5-flash-lite';
  process.env.GEMINI_FALLBACK_MODEL_ID = 'gemini-3.1-flash-lite';

  try {
    assert.deepEqual(getModelIdsForOperation('extractCardImage'), [
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
    ]);
    assert.deepEqual(getModelIdsForOperation('transcribeAudioNote'), [
      'gemini-3.1-flash-lite',
      'gemini-3.5-flash-lite',
    ]);
  } finally {
    if (previousPrimary === undefined) delete process.env.GEMINI_MODEL_ID;
    else process.env.GEMINI_MODEL_ID = previousPrimary;
    if (previousFallback === undefined) delete process.env.GEMINI_FALLBACK_MODEL_ID;
    else process.env.GEMINI_FALLBACK_MODEL_ID = previousFallback;
  }
});

test('rejects preview model IDs', () => {
  const previousPrimary = process.env.GEMINI_MODEL_ID;
  process.env.GEMINI_MODEL_ID = 'gemini-3.1-pro-preview';
  try {
    assert.throws(() => getModelIds(), /preview models are not allowed/i);
  } finally {
    if (previousPrimary === undefined) delete process.env.GEMINI_MODEL_ID;
    else process.env.GEMINI_MODEL_ID = previousPrimary;
  }
});
