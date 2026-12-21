// Checks of findings the audits could not settle by reading: each pins what the code does today. One that
// reproduces a fault is a `todo` naming the phase of the rearchitecture plan that fixes it; that phase makes
// it a plain test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { connect as tcp } from 'node:net';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { WebSocket } from 'ws';
import { Transcripts } from '../src/transcripts.ts';
import { Publisher } from '../src/publisher.ts';
import { BundleWatch } from '../src/bundle.ts';
import { startServer } from '../src/server.ts';
import type { Client } from '../src/server.ts';

const HOME = '/Users/fixture';
const TOKEN = 'k'.repeat(64);
const scratch = (what: string) => fs.mkdtempSync(path.join(os.tmpdir(), `plumie-k-${what}-`));
const line = (o: object) => JSON.stringify(o) + '\n';
const you = (i: number) => line({ type: 'user', uuid: `u${i}`, timestamp: `2026-11-20T10:00:0${i}.000Z`, message: { role: 'user', content: `prompt ${i}` } });

// K1: a CLI that fails to start (a missing file) through the SDK's process hook with cliSpawner: the SDK
// listens for the child's `error` itself, so nothing reaches `uncaughtException` (which would end the daemon).
// In a child process of its own, so a throw there can't touch this run.
test('K1: a CLI spawn that fails reaches no uncaughtException', async () => {
  const dir = scratch('spawn');
  const probe = path.join(dir, 'probe.mjs');
  fs.writeFileSync(probe, `
const [sdk, ours] = process.argv.slice(2);
const { query } = await import(sdk);
const { cliSpawner } = await import(ours);
let uncaught = null, spawned = false, ended = '';
process.on('uncaughtException', (e) => { uncaught = String(e?.code ?? e); });
const start = cliSpawner(() => {}, () => {}, () => {});
const ac = new AbortController();
setTimeout(() => ac.abort(), 8000).unref();
try {
  for await (const m of query({ prompt: 'x', options: { cwd: process.cwd(), abortController: ac,
    spawnClaudeCodeProcess: (o) => { spawned = true; return start({ ...o, command: '/nonexistent/plumie-k1/claude' }); } } })) void m;
  ended = 'ended';
} catch { ended = 'threw'; }
await new Promise((r) => setTimeout(r, 200));
console.log(JSON.stringify({ spawned, uncaught, ended }));
`);
  const sdk = import.meta.resolve('@anthropic-ai/claude-agent-sdk');
  const ours = pathToFileURL(path.join(import.meta.dirname, '..', 'src', 'sdk.ts')).href;
  const out = await new Promise<string>((ok, fail) => execFile(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', probe, sdk, ours],
    { cwd: dir, timeout: 20_000 }, (err, stdout) => (err ? fail(err) : ok(stdout))));
  const r = JSON.parse(out.trim().split('\n').at(-1) ?? '{}');
  assert.equal(r.spawned, true, 'the SDK called the hook');
  assert.equal(r.uncaught, null, 'no uncaught exception');
  assert.equal(r.ended, 'threw', 'the query ends with an error');
  fs.rmSync(dir, { recursive: true, force: true });
});

// K2: cliRunner (mcp.ts) resolves on the child's `close`. A spawn that fails (here a missing file, as a missing
// /usr/bin/script would) emits `error` and then `close` on Node 22, so the runner's promise settles.
test('K2: a spawn that fails still emits close after error, so cliRunner settles', async () => {
  const p = spawn('/nonexistent/plumie-k2/script', ['-q', '/dev/null'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const seen: string[] = [];
  p.on('error', (e) => seen.push(`error ${(e as NodeJS.ErrnoException).code}`));
  const closed = new Promise<void>((ok) => p.on('close', () => { seen.push('close'); ok(); }));
  const late = new Promise<void>((ok) => setTimeout(ok, 3000).unref());
  await Promise.race([closed, late]);
  assert.deepEqual(seen, ['error ENOENT', 'close']);
});

// K3: the per-second look (`poll`, from a setInterval that drops its promise) finds a new session's file and
// attaches it. A throw there rejects poll's promise, which nobody handles: the daemon's `unhandledRejection`
// ends it. Fixed in Phase 12 (the look catches and logs).
test('K3: a throw while attaching a found transcript is caught, not an unhandled rejection', { todo: 'Phase 12' }, async () => {
  const dir = scratch('find');
  const sid = 'aaaaaaaa-0000-4000-8000-0000000000b3';
  fs.mkdirSync(path.join(dir, 'projects', '-tmp-x'), { recursive: true });
  const transcripts = new Transcripts({ claudeDir: dir, home: HOME, pollMs: 0, watch: false });
  transcripts.open(sid, { cwd: '/tmp/x' }); // no file yet: poll looks for it
  fs.writeFileSync(path.join(dir, 'projects', '-tmp-x', `${sid}.jsonl`), you(1));
  (transcripts as unknown as { attach: () => void }).attach = () => { throw new Error('attach failed'); };
  try {
    await assert.doesNotReject(transcripts.poll());
  } finally {
    transcripts.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// K4: a /clear carries a "For review" helper to the new id (publisher.test.ts "review: after a /clear").
// A page viewing that helper keeps its view across the new id (state.js applySession), but the backend moves
// the page's subscription to the main conversation: the page shows the helper, the frames are the main one's.
// Settled in Phase 17 (one owner for the view).
test('K4: after a /clear, a page viewing a carried helper and the backend agree on the view', { todo: 'Phase 17' }, () => {
  const old = 'cccccccc-0000-4000-8000-0000000000d1', next = 'cccccccc-0000-4000-8000-0000000000d2', aid = 'dddd0002';
  const dir = scratch('clear');
  const proj = path.join(dir, 'projects', '-tmp-x');
  fs.mkdirSync(path.join(proj, old, 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(proj, `${old}.jsonl`), you(1) + line({
    type: 'assistant', uuid: 'a2', timestamp: '2026-11-20T10:00:02.000Z',
    message: { id: 'msg_2', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_ag2', name: 'Agent', input: { description: 'For review: Write the changelog', prompt: 'made-up', run_in_background: true } }] },
  }));
  fs.writeFileSync(path.join(proj, old, 'subagents', `agent-${aid}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description: 'For review: Write the changelog', toolUseId: 'toolu_ag2', spawnDepth: 1, finished: true }));
  fs.writeFileSync(path.join(proj, old, 'subagents', `agent-${aid}.jsonl`), line({ type: 'user', uuid: `${aid}-u1`, timestamp: '2026-11-20T10:00:04.000Z', isSidechain: true, agentId: aid, sessionId: old, message: { role: 'user', content: 'Do the made-up thing.' } }));
  fs.writeFileSync(path.join(proj, `${next}.jsonl`), line({ type: 'user', uuid: 'c1', timestamp: '2026-11-20T10:01:00.000Z', sessionId: next, message: { role: 'user', content: '<command-name>/clear</command-name>\n<command-message>clear</command-message>\n<command-args></command-args>' } }));
  const got: { t: string; [k: string]: unknown }[] = [];
  const c: Client = { send: (m) => got.push(JSON.parse(JSON.stringify(m))), close: () => {}, buffered: () => 0 };
  const transcripts = new Transcripts({ claudeDir: dir, home: HOME, pollMs: 0, watch: false });
  const publisher = new Publisher({ transcripts, clients: () => new Set([c]), home: HOME, recheckMs: 0 });
  try {
    transcripts.open(old, { cwd: '/tmp/x' });
    transcripts.poll();
    publisher.view(c, old, aid);
    got.length = 0;
    transcripts.rekey(old, next, true); // a conversation_reset carries the deliverable
    transcripts.poll();
    assert.ok(transcripts.get(next, aid), 'the helper came along');
    const items = got.filter((m) => m.t === 'items' && m.sid === next);
    assert.ok(items.length, 'the page gets the new id\'s items');
    assert.equal(items.at(-1)?.agent, aid, 'the helper the page still shows');
  } finally {
    transcripts.stop(); publisher.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// K5: server.close() waits for each page's close, at most a second, on a timer that doesn't keep Node up. A
// page that never answers the close frame keeps its socket open, and an open socket keeps Node up, so the wait
// ends and the socket is cut off before close() returns.
test('K5: close() cuts off a page that never answers, then returns', async () => {
  const web = scratch('web');
  fs.writeFileSync(path.join(web, 'index.html'), '<p>k</p>');
  const server = await startServer({ port: 0, token: TOKEN, webRoot: web, quitCheck: () => ({ running: [], background: [], counts: {}, summary: '' }), onMessage: () => {}, log: () => {} });
  const host = new URL(server.origin).host;
  const s = tcp(server.port, '127.0.0.1');
  await once(s, 'connect');
  s.write(`GET /ws HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${server.origin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${Buffer.from('plumie-k5-key-16').toString('base64')}\r\n\r\n`);
  const [head] = await once(s, 'data') as [Buffer];
  assert.match(head.toString(), /^HTTP\/1\.1 101 /, 'upgraded');
  s.on('data', () => {}); // reads the close frame, never answers it
  const cut = new Promise<void>((ok) => s.once('close', () => ok()));
  const t0 = Date.now();
  await server.close();
  const took = Date.now() - t0;
  await Promise.race([cut, new Promise((_, no) => setTimeout(() => no(new Error('the socket stayed open')), 2000).unref())]);
  assert.ok(took >= 900 && took < 3000, `close() took ${took} ms`);
  fs.rmSync(web, { recursive: true, force: true });
});

// K9: BundleWatch stamps the agents folder, not its files (bundle.ts STAMPED), and the bundle keeps each
// agent's path, not its text. An agent file edited in place changes neither, so no reload comes. Phase 20.
test('K9: an in-place edit of a bundled agent file is seen by the bundle watch', { todo: 'Phase 20' }, async () => {
  const dir = path.join(scratch('bundle'), 'harness');
  fs.cpSync(path.join(import.meta.dirname, 'fixtures', 'harness'), dir, { recursive: true });
  const w = await BundleWatch.open(dir, () => {});
  assert.ok(w);
  try {
    const file = path.join(dir, 'build', 'agents', 'helper.md');
    fs.appendFileSync(file, '\nOne more invented line.\n');
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(file, later, later);
    assert.equal((await w.read()) || (await w.read()), true, 'the watch reloads');
  } finally {
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  }
});

// K10: Client.send (server.ts) returns at once on a socket that isn't open, so a publisher flush that sends to
// a page that just went away doesn't throw.
test('K10: send to a page whose socket closed, or is closing, does not throw', async () => {
  const web = scratch('web');
  fs.writeFileSync(path.join(web, 'index.html'), '<p>k</p>');
  let page: Client | null = null;
  const server = await startServer({ port: 0, token: TOKEN, webRoot: web, onAuthed: (c) => { page = c; }, quitCheck: () => ({ running: [], background: [], counts: {}, summary: '' }), onMessage: () => {}, log: () => {} });
  try {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, { origin: server.origin });
    await once(ws, 'open');
    ws.send(JSON.stringify({ t: 'auth', token: TOKEN }));
    for (let i = 0; i < 100 && !page; i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(page, 'authed');
    const p = page as Client;
    p.close();
    assert.doesNotThrow(() => p.send({ t: 'session', id: 'x' }), 'closing');
    ws.terminate();
    await once(ws, 'close');
    await new Promise((r) => setTimeout(r, 50));
    assert.doesNotThrow(() => p.send({ t: 'session', id: 'x' }), 'closed');
  } finally {
    await server.close();
    fs.rmSync(web, { recursive: true, force: true });
  }
});
