// The stream preview (stream-preview.ts): the text built from the SDK's deltas, its 50 ms throttle, and the frames
// the publisher sends for it: appends from the length a page has, the whole text when it changed otherwise or a page
// starts viewing, and the page's state (state.js applyStream) rebuilding the same text from them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { STREAM_MS, StreamPreview, StreamPusher } from '../src/stream-preview.ts';
import { Transcripts } from '../src/transcripts.ts';
import { Publisher } from '../src/publisher.ts';
import type { Client } from '../src/server.ts';
import { applyStream, store } from '../../web/js/state.js';
import { SERVER, problem } from '../../web/js/protocol.js';

type Msg = { t: string; [k: string]: unknown };
const SID = '12121212-0000-4000-8000-000000000012';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function client(): Client & { got: Msg[] } {
  const got: Msg[] = [];
  return { got, send: (m) => got.push(JSON.parse(JSON.stringify(m))), close: () => {}, buffered: () => 0 };
}

function publisher() {
  const claudeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plumie-stream-'));
  fs.mkdirSync(path.join(claudeDir, 'projects'), { recursive: true });
  const clients = new Set<Client>();
  const transcripts = new Transcripts({ claudeDir, home: claudeDir, pollMs: 0, watch: false });
  const pub = new Publisher({ transcripts, clients: () => clients, home: claudeDir, recheckMs: 0, outputMs: 0 });
  transcripts.open(SID, { cwd: claudeDir });
  const stop = () => { transcripts.stop(); pub.stop(); };
  return { clients, pub, stop };
}

test('stream preview: thinking blocks are not shown, and land by type', () => {
  const p = new StreamPreview();
  const e = (event: object) => p.event({ event, parent_tool_use_id: null });
  e({ type: 'message_start', message: { id: 'm' } });
  e({ type: 'content_block_start', index: 0, content_block: { type: 'thinking' } });
  e({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } });
  assert.equal(e({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'A' } }), true);
  assert.equal(p.text(), 'A');
  assert.equal(p.land('m', ['thinking']), false);
  assert.equal(p.text(), 'A');
  assert.equal(p.land('m', ['text']), true);
  assert.equal(p.text(), null);
});

test('stream pusher: at most one push per 50 ms while deltas come, at once when a block lands or it clears', async () => {
  const pushed: (string | null)[] = [];
  const s = new StreamPusher((t) => pushed.push(t));
  const ev = (event: object) => s.event({ event, parent_tool_use_id: null });
  ev({ type: 'message_start', message: { id: 'm1' } });
  ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  for (const t of ['a', 'b', 'c']) ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } });
  assert.deepEqual(pushed, [], 'nothing before the throttle');
  await wait(STREAM_MS + 30);
  assert.deepEqual(pushed, ['abc'], 'one push for three deltas');
  ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'd' } });
  s.land('m1', ['text']);
  assert.deepEqual(pushed, ['abc', null], 'the landed block goes at once');
  await wait(STREAM_MS + 30);
  assert.deepEqual(pushed, ['abc', null], 'and the throttled push with it');
  s.clear();
  assert.deepEqual(pushed, ['abc', null], 'nothing to clear: no push');
  ev({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: 'e' } });
  s.stop();
  await wait(STREAM_MS + 30);
  assert.deepEqual(pushed, ['abc', null], 'no push after stop');
});

test('stream frames: appends from the page\'s length, the whole text on view or when it changed otherwise; the page rebuilds it', () => {
  const { clients, pub, stop } = publisher();
  const viewer = client(), late = client(), other = client();
  for (const c of [viewer, late, other]) clients.add(c);
  pub.view(viewer, SID, null);
  pub.view(other, SID, 'some-helper'); // views a helper: no stream text
  pub.setStream(SID, 'Hel');
  pub.setStream(SID, 'Hello');
  pub.setStream(SID, 'Hello'); // the same text: nothing goes
  pub.view(late, SID, null);
  pub.setStream(SID, 'Hello world');
  pub.setStream(SID, 'world'); // a block landed: not a growth of what was sent
  const frames = (c: { got: Msg[] }) => c.got.filter((m) => m.t === 'stream').map((m) => [m.text, m.from]);
  assert.deepEqual(frames(viewer), [['Hel', 0], ['lo', 3], [' world', 5], ['world', 0]]);
  assert.deepEqual(frames(late), [['Hello', 0], [' world', 5], ['world', 0]], 'a page that starts viewing gets the whole text');
  assert.deepEqual(frames(other), []);
  for (const m of viewer.got.filter((x) => x.t === 'stream')) assert.equal(problem(SERVER, m, true), null, JSON.stringify(m));

  // the page: appends at its own length, a whole text from 0, and an append it can't place is left out
  store.sessions.set(SID, { id: SID, stream: null } as never);
  const shown: (string | null)[] = [];
  for (const m of viewer.got.filter((x) => x.t === 'stream')) { applyStream(m); shown.push(store.sessions.get(SID).stream); }
  assert.deepEqual(shown, ['Hel', 'Hello', 'Hello world', 'world']);
  assert.equal(applyStream({ t: 'stream', sid: SID, text: 'x', from: 99 }), null, 'an append past its length changes nothing');
  assert.equal(store.sessions.get(SID).stream, 'world');
  applyStream({ t: 'stream', sid: SID, clear: true });
  assert.equal(store.sessions.get(SID).stream, null);
  assert.equal(applyStream({ t: 'stream', sid: SID, text: 'late', from: 4 }), null, 'an append after a clear waits for the whole text');
  store.sessions.delete(SID);
  stop();
});

test('stream frames: the bytes sent for a long reply grow with its length, not its square', () => {
  const { clients, pub, stop } = publisher();
  const viewer = client();
  clients.add(viewer);
  pub.view(viewer, SID, null);
  const sent = (n: number) => {
    viewer.got.length = 0;
    let text = '';
    for (let i = 0; i < n; i++) { text += 'a streamed word '.repeat(6); pub.setStream(SID, text); }
    pub.setStream(SID, null);
    return { bytes: viewer.got.reduce((sum, m) => sum + JSON.stringify(m).length, 0), length: text.length };
  };
  const short = sent(50), long = sent(200);
  assert.ok(long.bytes < short.bytes * 4 * 1.2, `${short.bytes} bytes for ${short.length} characters, ${long.bytes} for ${long.length}`);
  assert.ok(long.bytes < long.length * 3,`${long.bytes} bytes for ${long.length} characters`);
  stop();
});
