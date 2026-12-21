// The performance and memory budgets (docs/Page checks.md "Budgets"): each measures one figure on generated
// transcripts (test/support/big-transcript.ts) and prints one line, `budget <name>: <value> (bound <b>)`, and
// fails above its bound. Off by default: they take about a minute and want a quiet machine.
// PLUMIE_BUDGETS=1 runs them (app/check.sh passes it on and prints the lines).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import vm from 'node:vm';
import { Tailer } from '../src/tail.ts';
import { Transcript } from '../src/transcript.ts';
import { Transcripts } from '../src/transcripts.ts';
import { Publisher } from '../src/publisher.ts';
import { Sessions } from '../src/sessions.ts';
import { openStore } from '../src/store.ts';
import { FileRefs } from '../src/file-refs.ts';
import { MadeFiles } from '../src/made-files.ts';
import { Thumbs } from '../src/thumbs.ts';
import type { Client } from '../src/server.ts';
import type { SDKSessionInfo } from '@anthropic-ai/claude-agent-sdk';
import { fakeQuery } from './support/fake-query.ts';
import { BUDGET_CWD, growMain, projectDir, uuid, writeChats, writeHelpers, writeLong } from './support/big-transcript.ts';
import { connectPage, fixtureCopy, scripted, startDaemon, tmp, waitFor } from './daemon-harness.ts';
import type { Msg } from './daemon-harness.ts';
import { SCRIPT_FILE, seedState } from '../dev/scripted-sdk.ts';

const ON = process.env.PLUMIE_BUDGETS === '1';
const skip = ON ? false : 'PLUMIE_BUDGETS=1 runs the budgets';
const MB = 1 << 20;
const HOME = '/Users/fixture';
const S1 = '11111111-0000-4000-8000-000000000001';

// The bounds, each the requirement's number where it gives one, else about twice the value measured on
// 2026-12-21 (load 6 to 8) with room for a busy machine. The phase that improves a figure tightens its bound.
const BOUNDS = {
  '50 MB parse': 2000, // ms, NFR-02 (measured 171 to 194)
  'heap per 55 MB session': 60, // MB (measured 26)
  'state.json write': 10, // ms (measured 1.7 to 1.8)
  'map entries after 200 chats': 0, // entries; the requirement is none left (measured 0 once an opened Open list row leaves)
  'flush on 140 helpers': 1, // ms (measured 0.46 after the fan-out work, load 15)
  'fs calls per second, 20 chats': 100, // calls (measured 48)
  'daemon start to ready': 20_000, // ms, NFR-16: the shell's wait (measured 366 to 418)
  'ack gap during a 55 MB open': 500, // ms (measured 66 to 77)
  'stream bytes for a 20 kB reply': 60, // kB (measured 23 with appends; 393 when each frame carried the whole text)
};

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
// the live heap, not garbage (the test runner starts Node without --expose-gc)
function gc(): void {
  v8.setFlagsFromString('--expose-gc');
  (vm.runInNewContext('gc') as () => void)();
}

// One line per budget, with the machine's load; above its bound, the budget fails
function budget(name: keyof typeof BOUNDS, value: number, unit: string): void {
  const bound = BOUNDS[name];
  console.log(`budget ${name}: ${value} ${unit} (bound ${bound} ${unit}, load ${round(os.loadavg()[0])})`);
  assert.ok(value <= bound, `${name}: ${value} ${unit} is over its bound of ${bound} ${unit}`);
}

// A file read as transcripts.ts reads it: the tailer's records into one Transcript
function readInto(file: string): Transcript {
  const t = new Transcript({ home: HOME });
  new Tailer(file, { onRecords: (r, s) => t.pushAll(r, s), pollMs: 0, watch: false }).check();
  return t;
}

let root = '', claude = '', file50 = '', file55 = '';
const BIG = uuid(1, 'b16b');
before(() => {
  if (!ON) return;
  root = tmp('budgets');
  claude = path.join(root, 'claude');
  file50 = writeLong(claude, uuid(50, 'b16b'), 50 * MB);
  file55 = writeLong(path.join(root, 'spare'), BIG, 55 * MB);
});
after(() => { if (root) fs.rmSync(root, { recursive: true, force: true }); });

test('budget: a 50 MB transcript parses in time (NFR-02)', { skip }, () => {
  const ms: number[] = [];
  for (let i = 0; i < 2; i++) {
    const t0 = performance.now();
    const t = readInto(file50);
    ms.push(performance.now() - t0);
    assert.ok(t.total > 1000);
  }
  budget('50 MB parse', Math.round(Math.min(...ms)), 'ms');
});

test('budget: the heap one open 55 MB session holds (NFR-03)', { skip }, () => {
  gc();
  const was = process.memoryUsage().heapUsed;
  const t = readInto(file55);
  gc();
  const grew = process.memoryUsage().heapUsed - was;
  assert.ok(t.total > 1000);
  budget('heap per 55 MB session', Math.round(grew / MB), 'MB');
});

test('budget: state.json writes in time with 500 chats and 10 drafts (NFR-05)', { skip }, (t) => {
  const store = openStore(path.join(root, 'store'), { minIntervalMs: 0 });
  const st = store.state;
  for (let i = 0; i < 500; i++) {
    const id = uuid(i, '5a7e');
    st.open.push({ id, cwd: `${BUDGET_CWD}/${i % 20}`, openedAt: i, closedAt: i < 490 ? i + 1 : null });
    st.status[id] = { status: 'idle', at: i };
    st.ended[id] = i;
    st.written[id] = { title: `Chat ${i}`, now: 'Waiting for the next step', at: i, history: Array.from({ length: 5 }, (_, h) => ({ title: `Chat ${i} take ${h}`, at: h })) };
    st.ui.sessions[id] = { scroll: { '': { id: `a${i}-4`, top: 0 } as never }, steps: [`|toolu_b${i}`], folds: [`|run:toolu_b${i}#0`] };
  }
  for (let d = 0; d < 10; d++) {
    const id = `new-${d}`;
    st.drafts.push({ id, cwd: BUDGET_CWD, newFolderIn: '', openedAt: d });
    st.ui.sessions[id] = { draft: { text: 'A draft that goes on for a while. '.repeat(60), cursor: [0, 0], images: [] } };
  }
  const ms: number[] = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    store.changed();
    store.flush();
    ms.push(performance.now() - t0);
  }
  t.diagnostic(`${fs.statSync(store.path).size} bytes`);
  store.close();
  budget('state.json write', round(median(ms)), 'ms');
});

test('budget: no backend map grows with 200 chats opened and closed (NFR-04)', { skip }, async (t) => {
  const dir = path.join(root, 'maps'), cl = path.join(dir, 'claude');
  const ids = writeChats(cl, 200);
  const past: SDKSessionInfo[] = ids.map((id, i) => ({ sessionId: id, summary: `Chat ${i}`, lastModified: 1_000_000 + i, fileSize: 1000, cwd: BUDGET_CWD }));
  const c: Client = { send: () => {}, close: () => {}, buffered: () => 0 };
  const store = openStore(path.join(dir, 'state'), { minIntervalMs: 0 });
  let sessions: Sessions | null = null;
  const transcripts = new Transcripts({ claudeDir: cl, home: dir, pollMs: 0, watch: false, onAssistant: (sid, mid, types) => sessions?.landed(sid, mid, types) });
  // the per-chat caches, wired as main.ts wires them
  const madeFiles = new MadeFiles({ home: dir, isRead: () => false, changed: () => {}, exists: async () => true });
  const fileRefs = new FileRefs({ home: dir }), thumbs = new Thumbs(async () => null);
  const publisher = new Publisher({ transcripts, clients: () => new Set([c]), home: dir, recheckMs: 0, onRunning: (sid, r) => sessions?.runningChanged(sid, r), layout: () => sessions?.layout.get(),
    files: (sid, items, cwd) => madeFiles.files(sid, items, cwd, transcripts.get(sid)?.rev) });
  transcripts.listen({
    closed: (sid) => { fileRefs.forget(sid); madeFiles.forget(sid); thumbs.forget(sid); },
    rekeyed: (from, to) => { fileRefs.rekey(from, to); madeFiles.rekey(from, to); thumbs.forget(from); },
  });
  sessions = new Sessions({ store, transcripts, publisher, sdk: fakeQuery({ sessions: past }).sdk, home: dir });
  t.after(() => { sessions?.stop(); transcripts.stop(); publisher.stop(); });
  for (const id of ids) {
    await sessions.searchRecent('', id); // as the page finds a chat by its id: the Open list holds only the newest
    assert.equal((await sessions.openSession(id)).ok, true);
    publisher.view(c, id, null);
    await transcripts.poll();
    await fileRefs.resolve(id, BUDGET_CWD, [import.meta.filename]);
    madeFiles.files(id, transcripts.get(id)?.items ?? [], BUDGET_CWD);
    assert.equal(sessions.close(id).ok, true);
  }
  // the maps the backend keeps per chat, by owner (private fields, read for the count only)
  const size = (o: object, k: string) => ((o as Record<string, unknown>)[k] as Map<unknown, unknown> | Set<unknown>).size;
  const maps = {
    'sessions.live': size(sessions, 'live'), 'sessions.aliases': size(sessions, 'aliases'), 'sessions.recent': size(sessions, 'recent'),
    'sessions.idWaits': size(sessions, 'idWaits'), 'transcripts.live': size(transcripts, 'live'), 'publisher.pubs': size(publisher, 'pubs'),
    'publisher.subs': size(publisher, 'subs'), 'publisher.dirty': size(publisher, 'dirty'), 'ui.sessions': Object.keys(store.state.ui.sessions).length,
    'fileRefs': fileRefs.size, 'madeFiles': madeFiles.size, 'thumbs': thumbs.size,
  };
  t.diagnostic(JSON.stringify(maps));
  budget('map entries after 200 chats', Object.values(maps).reduce((a, b) => a + b, 0), 'entries');
});

test('budget: a flush on a session with 140 helpers (NFR-07)', { skip }, async (t) => {
  const dir = path.join(root, 'helpers'), cl = path.join(dir, 'claude'), id = uuid(140, 'he1b');
  writeHelpers(cl, id, 140);
  const c: Client = { send: () => {}, close: () => {}, buffered: () => 0 };
  const transcripts = new Transcripts({ claudeDir: cl, home: dir, pollMs: 0, watch: false });
  const publisher = new Publisher({ transcripts, clients: () => new Set([c]), home: dir, recheckMs: 0 });
  t.after(() => { transcripts.stop(); publisher.stop(); });
  const p = publisher as unknown as { flush: (sid: string) => void };
  const flush = p.flush.bind(publisher), ms: number[] = [];
  p.flush = (sid) => { const t0 = performance.now(); flush(sid); ms.push(performance.now() - t0); };
  transcripts.open(id);
  await transcripts.poll();
  publisher.view(c, id, null);
  assert.equal(transcripts.get(id)?.agents().length, 140);
  ms.length = 0;
  for (let n = 0; n < 20; n++) {
    growMain(cl, id, n);
    await transcripts.poll();
    await new Promise((ok) => setImmediate(ok));
  }
  assert.ok(ms.length >= 20, `${ms.length} flushes`);
  budget('flush on 140 helpers', round(median(ms), 2), 'ms');
});

test('budget: file-system calls per second with 20 open chats (NFR-09)', { skip }, async (t) => {
  const dir = path.join(root, 'polls'), cl = path.join(dir, 'claude');
  const ids = writeChats(cl, 20, 2);
  const transcripts = new Transcripts({ claudeDir: cl, home: dir, pollMs: 0, watch: false });
  t.after(() => transcripts.stop());
  for (const id of ids) transcripts.open(id);
  await transcripts.poll();
  // the ticks a second apart, as in use: a folder listed within moments of its last change is listed again
  // (tail.ts SubagentWatcher), which back-to-back ticks right after writing the files would always be
  await new Promise((ok) => setTimeout(ok, 100));
  await transcripts.poll();
  // every fs function the reading can call, counted (the one fs object tail.ts and transcripts.ts import)
  const calls = new Map<string, number>(), undo: (() => void)[] = [];
  const wrap = (o: Record<string, unknown>, prefix: string) => {
    for (const k of Object.keys(o)) {
      const f = o[k];
      if (typeof f !== 'function' || /^[A-Z]/.test(k) || k === 'promises') continue;
      o[k] = function (this: unknown, ...a: unknown[]) { calls.set(prefix + k, (calls.get(prefix + k) ?? 0) + 1); return (f as (...x: unknown[]) => unknown).apply(this, a); };
      undo.push(() => { o[k] = f; });
    }
  };
  wrap(fs as unknown as Record<string, unknown>, '');
  wrap(fs.promises as unknown as Record<string, unknown>, 'promises.');
  const POLLS = 10;
  try {
    for (let i = 0; i < POLLS; i++) await transcripts.poll();
  } finally {
    for (const u of undo) u();
  }
  t.diagnostic(JSON.stringify(Object.fromEntries(calls)));
  // one poll a second (Transcripts' default pollMs)
  const perSecond = [...calls.values()].reduce((a, b) => a + b, 0) / POLLS;
  budget('fs calls per second, 20 chats', round(perSecond), 'calls');
});

test('budget: daemon start to ready (NFR-16)', { skip }, async () => {
  const ms: number[] = [];
  for (let i = 0; i < 2; i++) {
    const t0 = performance.now();
    const d = await startDaemon([...scripted(), '--no-parent']);
    ms.push(performance.now() - t0);
    await d.stop();
  }
  budget('daemon start to ready', Math.round(Math.min(...ms)), 'ms');
});

// The daemon's answers while a 55 MB transcript is read, with a reply streaming and its result arriving in
// another chat; then the bytes one 20 kB streamed reply sends
test('budget: acks while a 55 MB transcript opens, and a streamed reply\'s bytes (NFR-01, NFR-06)', { skip }, async (t) => {
  const cl = fixtureCopy(), stateDir = tmp('state');
  const scriptFile = path.join(cl, SCRIPT_FILE), script = JSON.parse(fs.readFileSync(scriptFile, 'utf8'));
  const REPLY = 20_000, DELTAS = 200, piece = 'a streamed word '.repeat(Math.ceil(REPLY / DELTAS / 16)).slice(0, REPLY / DELTAS);
  const ev = (event: object) => ({ message: { type: 'stream_event', parent_tool_use_id: null, event } });
  script.sessions[S1].onSend = [
    { message: { type: 'system', subtype: 'session_state_changed', state: 'running' } },
    ev({ type: 'message_start', message: { id: 'msg_budget' } }),
    ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
    ...Array.from({ length: DELTAS }, () => ({ after: 10, ...ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: piece } }) })),
    { message: { type: 'result', subtype: 'success', is_error: false, result: '', duration_ms: 2000, num_turns: 1 } },
    { message: { type: 'system', subtype: 'session_state_changed', state: 'idle' } },
  ];
  fs.writeFileSync(scriptFile, JSON.stringify(script));
  // the fixture's chats, and the big one open with no file yet: the backend looks for it at each poll
  seedState(stateDir, cl, script);
  const state = JSON.parse(fs.readFileSync(path.join(stateDir, 'state.json'), 'utf8'));
  state.open.push({ id: BIG, cwd: BUDGET_CWD, openedAt: 1, closedAt: null });
  fs.writeFileSync(path.join(stateDir, 'state.json'), JSON.stringify(state));
  const d = await startDaemon([...scripted(cl), '--no-parent'], { stateDir });
  t.after(() => d.stop());
  const big = await connectPage(d.info), chat = await connectPage(d.info);
  t.after(() => Promise.all([big.close(), chat.close()]));
  big.send({ t: 'view', sid: BIG, agent: null });
  chat.send({ t: 'view', sid: S1, agent: null });
  await big.next('items', (m) => m.sid === BIG);

  // pings: a cheap request every 10 ms, its answer timed
  const sent: number[] = [], gaps: number[] = [];
  let firstItems = 0, lastItems = 0, total = 0;
  big.ws.on('message', (data) => {
    const m = JSON.parse(String(data)) as Msg;
    if (m.t === 'events' && sent.length) gaps.push(performance.now() - (sent.shift() as number));
    if (m.t === 'items' && m.sid === BIG && (m.upsert as unknown[]).length) { lastItems = performance.now(); firstItems ||= lastItems; total = m.total as number; }
  });
  const pinger = setInterval(() => { sent.push(performance.now()); big.send({ t: 'events' }); }, 10);
  const placed = performance.now();
  try {
    fs.renameSync(file55, path.join(projectDir(cl), `${BIG}.jsonl`));
    await waitFor(() => lastItems > 0, 60_000, 'the big transcript\'s first items');
    // a message to another chat while it reads: its ack, its stream and its result
    const at = performance.now(), from = chat.frames.length;
    chat.send({ t: 'send', id: 'budget-send', sid: S1, text: 'Write it out.' });
    const ack = await chat.next('ack', (m) => m.id === 'budget-send', 60_000, from);
    assert.equal(ack.ok, true);
    gaps.push(performance.now() - at);
    await waitFor(() => lastItems > 0 && performance.now() - lastItems > 1500, 120_000, 'the big transcript read');
  } finally {
    clearInterval(pinger);
  }
  t.diagnostic(`${gaps.length} answers; items from ${Math.round(firstItems - placed)} ms to ${Math.round(lastItems - placed)} ms after the file appeared, ${total} items`);
  assert.ok(gaps.length > 20, `${gaps.length} answers`);
  budget('ack gap during a 55 MB open', Math.round(Math.max(...gaps)), 'ms');

  // the stream on its own: a quiet chat, one 20 kB reply, the stream frames' bytes until it clears
  await chat.next('stream', (m) => m.sid === S1 && m.clear === true, 30_000);
  let bytes = 0, frames = 0, cleared = false;
  chat.ws.on('message', (data) => {
    const m = JSON.parse(String(data)) as Msg;
    if (m.t !== 'stream' || m.sid !== S1) return;
    if (m.clear) { cleared = true; return; }
    bytes += Buffer.byteLength(String(data));
    frames++;
  });
  chat.send({ t: 'send', id: 'budget-send-2', sid: S1, text: 'Again.' });
  await waitFor(() => cleared, 60_000, 'the reply\'s end');
  t.diagnostic(`${frames} stream frames`);
  budget('stream bytes for a 20 kB reply', Math.round(bytes / 1000), 'kB');
});
