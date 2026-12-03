// events.ts: the recent events for a client's diagnostic text: names, states and scrubbed raw errors, the
// folder's name only, the last MAX_EVENTS. Invented values only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Events, MAX_EVENTS } from '../src/events.ts';
import { scrub } from '../src/mcp.ts';

test('events: the versions, then each event with the folder\'s name only', () => {
  const e = new Events({ about: () => ({ app: '0.3.0', claude: '2.7.1', os: '15.2' }), now: () => 1000 });
  e.mcp({ cwd: '/Users/someone/work/Garden party', name: 'calendar', status: 'failed', raw: 'connection closed (code -32000)' });
  e.mcp({ cwd: '/x/Garden party', name: 'docs', action: 'login', kind: 'timeout', raw: null });
  e.signedOut('/x/Holiday photos', 'Auth failed, token=abc123');
  e.claude(true); // no change: not kept
  e.claude(false);
  assert.deepEqual(e.frame(), {
    t: 'events', app: '0.3.0', claude: '2.7.1', os: '15.2',
    events: [
      { at: 1000, folder: 'Garden party', kind: 'mcp', name: 'calendar', status: 'failed', raw: 'connection closed (code -32000)' },
      { at: 1000, folder: 'Garden party', kind: 'mcp', name: 'docs', action: 'login', fail: 'timeout', raw: null },
      { at: 1000, folder: 'Holiday photos', kind: 'signedout', raw: 'Auth failed, token=…' },
      { at: 1000, folder: '', kind: 'claude', found: false },
    ],
  });
  assert.ok(!JSON.stringify(e.frame()).includes('/Users/'));
});

test('events: old ones drop', () => {
  const e = new Events({ about: () => ({ app: '1', claude: null, os: null }) });
  for (let i = 0; i < MAX_EVENTS + 5; i++) e.mcp({ cwd: '/x', name: `s${i}`, status: 'failed', raw: null });
  const list = (e.frame() as { events: { name: string }[] }).events;
  assert.equal(list.length, MAX_EVENTS);
  assert.equal(list[0].name, 's5');
});

test('events: scrub drops secrets and URL queries, and joins lines', () => {
  assert.equal(scrub('Authorization: Bearer abc.def\nat https://a.test/cb?code=xyz#s'), 'Authorization: Bearer … at https://a.test/cb');
  assert.equal(scrub('token=abcd1234 key sk-ant-api03-ABCDEFGHIJKL'), 'token=… key …');
  assert.equal(scrub(`id ${'a'.repeat(40)} end`), 'id … end');
});
