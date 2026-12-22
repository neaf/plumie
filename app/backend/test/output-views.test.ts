import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OutputViews, APPEND_BUDGET } from '../src/output-views.ts';
import type { OwnOutput } from '../src/output-views.ts';
import type { Client } from '../src/server.ts';
import type { Transcripts } from '../src/transcripts.ts';
import { Terms } from '../src/terms.ts';

type Msg = { t: string; [k: string]: unknown };
function page(behind = () => 0): Client & { got: Msg[]; take: () => Msg[] } {
  const got: Msg[] = [];
  return { got, send: (m) => got.push(JSON.parse(JSON.stringify(m))), close: () => {}, buffered: behind, take: () => got.splice(0) };
}
const tick = () => new Promise((r) => setImmediate(r));
const noTranscripts = { outputOf: () => null } as unknown as Transcripts;

function views(own: Map<string, OwnOutput>, clients: Set<Client>, terms?: Terms) {
  return new OutputViews({ transcripts: noTranscripts, clients: () => clients, terms, outputMs: 0, own: (_sid, id) => own.get(id) ?? null, sendSoft: 100 });
}

test('a `!` run: one reset, then appends while what was sent is its start; a reset when stderr changes or the text is rewritten', async () => {
  const own = new Map<string, OwnOutput>([['run1', { cmd: 'ls', out: 'a\n', err: '', running: true }]]);
  const c = page();
  const v = views(own, new Set([c]));
  await v.view(c, 's1', 'run1');
  assert.deepEqual(c.take().map((m) => [m.text, m.from, m.to, m.reset ?? false]), [['a\n', 0, 2, true]]);
  own.set('run1', { cmd: 'ls', out: 'a\nb\n', err: '', running: true });
  v.changed('s1');
  await tick(); await tick();
  assert.deepEqual(c.take().map((m) => [m.text, m.from, m.to, m.reset ?? false]), [['b\n', 2, 4, false]], 'only what came');
  v.changed('s1');
  await tick(); await tick();
  assert.deepEqual(c.take(), [], 'nothing new: nothing sent');
  own.set('run1', { cmd: 'ls', out: 'a\nb\n', err: 'oops\n', running: true });
  v.changed('s1');
  await tick(); await tick();
  assert.deepEqual(c.take().map((m) => [m.text, m.err, m.reset]), [['a\nb\n', 'oops\n', true]]);
  own.set('run1', { cmd: 'ls', out: 'A\nb\nc\n', err: 'oops\n', running: true });
  v.changed('s1');
  await tick(); await tick();
  assert.deepEqual(c.take().map((m) => [m.text, m.reset]), [['A\nb\nc\n', true]], 'a rewritten start: all of it again');
  v.stop();
});

test('appends to a page that does not read wait and go as one; past the budget, one reset in their place', async () => {
  const terms = new Terms();
  terms.open('run2', null);
  let behind = 1000;
  const c = page(() => behind);
  const v = views(new Map(), new Set([c]), terms);
  await v.view(c, 's1', 'run2');
  assert.equal(c.take()[0].reset, true);
  terms.emit({ id: 'run2', data: 'a', from: 0, to: 1, live: true });
  terms.emit({ id: 'run2', data: 'b', from: 1, to: 2, live: true });
  await tick(); await tick();
  assert.deepEqual(c.take(), [], 'the page is behind: nothing sent');
  behind = 0;
  await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual(c.take().map((m) => [m.data, m.from, m.to, m.reset ?? false]), [['ab', 0, 2, false]], 'one frame with both');
  behind = 1000;
  const big = 'x'.repeat(APPEND_BUDGET);
  terms.emit({ id: 'run2', data: big, from: 2, to: 2 + big.length, live: true });
  terms.emit({ id: 'run2', data: 'y', from: 2 + big.length, to: 3 + big.length, live: true });
  await tick(); await tick();
  behind = 0;
  await new Promise((r) => setTimeout(r, 150));
  const got = c.take();
  assert.deepEqual(got.map((m) => m.reset), [true], 'one reset, no append');
  v.stop();
});

test('a terminal part after a gap goes as a reset, only once the page reads, with what came after it', async () => {
  const terms = new Terms();
  terms.open('run5', null);
  let behind = 1000;
  const c = page(() => behind);
  const v = views(new Map(), new Set([c]), terms);
  await v.view(c, 's1', 'run5');
  c.take();
  terms.emit({ id: 'run5', data: 'a', from: 0, to: 1, live: true });
  terms.emit({ id: 'run5', data: 'tail', from: 500, to: 504, live: true, gap: true });
  terms.emit({ id: 'run5', data: '!', from: 504, to: 505, live: true });
  await tick(); await tick();
  assert.deepEqual(c.take(), [], 'the page is behind: no reset goes either');
  behind = 0;
  await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual(c.take().map((m) => [m.data, m.from, m.to, m.reset ?? false, 'gap' in m]), [['tail!', 500, 505, true, false]]);
  v.stop();
});

test('appends that come in one tick go as one frame', async () => {
  const terms = new Terms();
  terms.open('run3', null);
  const c = page();
  const v = views(new Map(), new Set([c]), terms);
  await v.view(c, 's1', 'run3');
  c.take();
  for (let i = 0; i < 5; i++) terms.emit({ id: 'run3', data: String(i), from: i, to: i + 1, live: i < 4 });
  await tick(); await tick();
  assert.deepEqual(c.take().map((m) => [m.data, m.from, m.to, m.live]), [['01234', 0, 5, false]]);
  v.stop();
});

test('the 1 s look runs only while a page shows a view, and stops when its chat closes', async () => {
  const own = new Map<string, OwnOutput>([['run4', { cmd: 'ls', out: '', err: '', running: true }]]);
  const c = page();
  const v = new OutputViews({ transcripts: noTranscripts, clients: () => new Set([c]), outputMs: 1000, own: (_s, id) => own.get(id) ?? null });
  type Inner = { timer: NodeJS.Timeout | null };
  await v.view(c, 's1', 'run4');
  assert.ok((v as unknown as Inner).timer, 'armed');
  v.closed('s1');
  assert.equal((v as unknown as Inner).timer, null, 'gone with the chat');
  v.stop();
});

test('a read that fails is logged by its error name, sends nothing, and the next look is served', async () => {
  const own = new Map<string, OwnOutput>([['run5', { cmd: 'ls', out: 'a\n', err: '', running: true }]]);
  let fail = false;
  const lines: [string, unknown][] = [];
  const c = page();
  const v = new OutputViews({
    transcripts: noTranscripts, clients: () => new Set([c]), outputMs: 0, sendSoft: 100,
    own: (_s, id) => { if (fail) throw new RangeError('unreadable'); return own.get(id) ?? null; },
    log: (ev, f) => lines.push([ev, f]),
  });
  await v.view(c, 's1', 'run5');
  c.take();
  fail = true;
  v.changed('s1');
  await tick(); await tick();
  assert.deepEqual(c.take(), []);
  assert.deepEqual(lines, [['output.readFailed', { sid: 's1', error: 'RangeError' }]]);
  fail = false;
  own.set('run5', { cmd: 'ls', out: 'a\nb\n', err: '', running: true });
  v.changed('s1');
  await tick(); await tick();
  assert.deepEqual(c.take().map((m) => m.text), ['b\n']);
  v.stop();
});
