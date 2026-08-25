import assert from 'node:assert/strict';
import test from 'node:test';

import { clientModules } from '../src/lib/vantage/client';
import { buildFollowupPrompt, parseFollowupDraft } from '../src/lib/vantage/followup';

test('client manifest keeps outbound communication approval-gated', () => {
  const modules = clientModules({ GOAL2_FOLLOWUP_ENABLED: 'true', CLIENT_CATALOG: 'Pump A' });
  assert.equal(modules.capture.enabled, true);
  assert.equal(modules.followupDrafts.enabled, true);
  assert.equal(modules.outboundEmail.enabled, false);
  assert.equal(modules.policy.approvalRequired, true);
});

test('follow-up parser returns the frozen CardDesk response shape', () => {
  assert.deepEqual(parseFollowupDraft(JSON.stringify({
    whatsapp: 'Hello Rahul',
    email: { subject: 'Pump discussion', body: 'Hello Rahul, here are the details.' },
  })), {
    whatsapp: 'Hello Rahul',
    email: { subject: 'Pump discussion', body: 'Hello Rahul, here are the details.' },
  });
  assert.throws(() => parseFollowupDraft('{"whatsapp":7}'));
});

test('follow-up prompt uses supplied client catalogue and conversation context', () => {
  const prompt = buildFollowupPrompt({
    visitorName: 'Rahul', companyName: 'Acme Pumps', interest: '5HP pump',
    timeline: 'this month', summary: 'Needs lower downtime', catalog: 'Pump A — faster service',
    businessOutcomes: 'reduce downtime', clientName: 'Demo Industrials',
  });
  assert.match(prompt, /Pump A/);
  assert.match(prompt, /Needs lower downtime/);
  assert.match(prompt, /Do not claim that external research was performed/);
});
