import assert from 'node:assert/strict';
import test from 'node:test';

import { NextRequest } from 'next/server';

import { middleware } from '../src/middleware';

test('a protected route with a session cookie is allowed through without a Worker self-request', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error('middleware must not authenticate through a public self-request');
  };

  try {
    const request = new NextRequest('https://carddesk.example/dashboard', {
      headers: { cookie: 'session=valid-session-token' },
    });

    const response = await middleware(request);

    assert.equal(response.headers.get('location'), null);
    assert.equal(response.headers.get('x-middleware-next'), '1');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a protected route without a session cookie still returns to login', async () => {
  const request = new NextRequest('https://carddesk.example/capture');

  const response = await middleware(request);

  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://carddesk.example/login?next=%2Fcapture');
});
