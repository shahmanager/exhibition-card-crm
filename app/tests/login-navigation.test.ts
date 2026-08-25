import assert from 'node:assert/strict';
import test from 'node:test';

import { loginDestination } from '../src/lib/auth/login-navigation';

test('manager and collector logins choose their correct fresh destination', () => {
  assert.equal(loginDestination(null, 'manager'), '/dashboard');
  assert.equal(loginDestination(null, 'collector'), '/capture');
});

test('login return paths stay local to CardDesk', () => {
  assert.equal(loginDestination('/capture', 'manager'), '/capture');
  assert.equal(loginDestination('//attacker.example', 'manager'), '/dashboard');
  assert.equal(loginDestination('https://attacker.example', 'collector'), '/capture');
});
