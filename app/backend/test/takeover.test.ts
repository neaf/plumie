// The terminal take-over (R3.2, 2026-11-24): Plumie yields to a terminal, and takes a session
// back from one, with fake terminals (cli-terminals.ts) and a fake CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Transcripts } from '../src/transcripts.ts';
import { Publisher } from '../src/publisher.ts';
import { Sessions } from '../src/sessions.ts';
import type { TerminalSource } from '../src/session-types.ts';
import { fakeQuery } from './support/fake-query.ts';
import type { Terminal } from '../src/cli-terminals.ts';
import { openStore } from '../src/store.ts';
import type { Client } from '../src/server.ts';
import type { SDKMessage, SDKSessionInfo } from '@anthropic-ai/claude-agent-sdk';

type Msg = { t: string; [k: string]: unknown };
const tick = () => new Promise((r) => setTimeout(r, 5));
const SID = '11111111-2222-4333-8444-555555555555';

// A terminal source whose terminals the test sets. `fresh` answers the last check before acting.
function fakeTerminals(events: string[]) {
  const held = new Map<string, Terminal>();
  const listeners: (() => void)[] = [];
  const r = {
    fresh: null as ((sid: string) => Terminal | null) | null,
    endOk: true,
    ends: [] as { pid: number; note: string; sid: string }[],
    gate: null as Promise<void> | null,
    set(t: Terminal | null, sid = SID) {
      if (t) held.set(sid, t); else held.delete(sid);
      for (const fn of listeners) fn();
    },
    source: {
      holder: (sid) => held.get(sid) ?? null,
      recheck: (sid: string): Terminal | null => { events.push('recheck'); return r.fresh ? r.fresh(sid) : held.get(sid) ?? null; },
      onChange: (fn) => { listeners.push(fn); },
      end: async (t, note, sid) => {
        events.push('end');
        r.ends.push({ pid: t.pid, note, sid });
        if (r.gate) await r.gate;
        if (!r.endOk) return false;
        held.delete(sid);
        return true;
      },
    } as TerminalSource,
  };
  return r;
}
const term = (status: string, pid = 54166): Terminal => ({ pid, sessionId: SID, procStart: 'Tue Nov 24 10:02:03 2026', cwd: '/tmp/x', status, statusUpdatedAt: 1 });

function setup(opts: { terminal?: Terminal | null; past?: SDKSessionInfo[] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'plumie-takeover-'));
  const claudeDir = path.join(root, 'claude');
  const cwd = path.join(root, 'scratch');
  fs.mkdirSync(path.join(claudeDir, 'projects'), { recursive: true });
  fs.mkdirSync(cwd, { recursive: true });
  const got: Msg[] = [];
  const c: Client = { send: (m) => got.push(JSON.parse(JSON.stringify(m))), close: () => {}, buffered: () => 0 };
  const store = openStore(path.join(root, 'state'), { minIntervalMs: 0 });
  store.state.open.push({ id: SID, cwd, openedAt: 1, closedAt: null });
  const transcripts = new Transcripts({ claudeDir, home: root, pollMs: 0, watch: false });
  const publisher = new Publisher({ transcripts, clients: () => new Set([c]), home: root, recheckMs: 0 });
  const events: string[] = [];
  const q = fakeQuery({ events, sessions: opts.past });
  const reg = fakeTerminals(events);
  if (opts.terminal) reg.set(opts.terminal);
  const renames: [string, string][] = []; // renameSession's calls
  const sessions = new Sessions({ store, transcripts, publisher, sdk: { ...q.sdk, rename: async (id, t) => { renames.push([id, t]); } }, home: root, terminals: reg.source });
  sessions.start();
  const last = () => [...got].reverse().find((m) => m.t === 'session' && m.id === SID) as { state: { status: string; detail: Record<string, unknown> }; outbox?: Record<string, unknown>[] } | undefined;
  const take = (t: string) => { const out = got.filter((m) => m.t === t); got.length = 0; return out; };
  return { sessions, q, reg, events, last, take, store, renames };
}

test('takeover: an idle terminal: the last check, the end (with the note), then the resume and the message', async () => {
  const { sessions, q, reg, events, last } = setup({ terminal: term('idle') });
  assert.equal(last()?.state.detail.terminal, 54166, 'read-only, with its pid');
  assert.equal(sessions.get(SID)!.send('hello').ok, true);
  await tick();
  assert.deepEqual(events, ['recheck', 'end', 'recheck', 'start'], 'checked again right before acting, and before the start');
  assert.match(reg.ends[0].note, new RegExp(`^Plumie took over this session at \\d\\d:\\d\\d\\. To continue here instead: claude --resume ${SID}\\n$`));
  assert.equal(q.calls[0].options.resume, SID);
  assert.equal(q.calls[0].inputs.length, 1);
  assert.equal(q.calls[0].inputs[0].message.content, 'hello');
  const s = last();
  assert.equal(s?.state.status, 'busy');
  assert.equal(s?.state.detail.terminal, undefined);
  assert.equal(s?.state.detail.takeover, undefined, 'the mark clears with the turn started: the page clears the box');
});

test('takeover: a busy terminal: the message waits, and goes once it is idle', async () => {
  const { sessions, q, reg, last } = setup({ terminal: term('busy') });
  assert.equal(sessions.get(SID)!.send('first').ok, true);
  assert.equal(last()?.state.detail.takeover, 'waiting');
  reg.set(term('waiting'));
  await tick();
  assert.equal(reg.ends.length, 0, 'not while it waits on you');
  assert.equal(sessions.get(SID)!.send('second').ok, true, 'a newer message replaces it');
  reg.set(term('idle'));
  await tick();
  assert.equal(reg.ends.length, 1);
  assert.equal(q.calls.length, 1);
  assert.deepEqual(q.calls[0].inputs.map((m) => m.message.content), ['second']);
});

test('takeover: an edit or Esc cancels the wait', async () => {
  const { sessions, q, reg, last } = setup({ terminal: term('busy') });
  sessions.get(SID)!.send('hello');
  sessions.get(SID)!.cancelTakeover();
  assert.equal(last()?.state.detail.takeover, undefined);
  assert.equal(last()?.state.detail.terminal, 54166);
  reg.set(term('idle'));
  await tick();
  assert.equal(reg.ends.length, 0);
  assert.equal(q.calls.length, 0);
});

test('takeover: the race: the CLI is busy at the last check, so it waits again', async () => {
  const { sessions, q, reg, last } = setup({ terminal: term('idle') });
  reg.fresh = () => term('busy');
  sessions.get(SID)!.send('hello');
  await tick();
  assert.equal(reg.ends.length, 0, 'never ended');
  assert.equal(last()?.state.detail.takeover, 'waiting');
  reg.fresh = null;
  reg.set(term('idle'));
  await tick();
  assert.equal(reg.ends.length, 1);
  assert.equal(q.calls.length, 1);
});

test("takeover: a CLI that won't exit keeps your message in the box, with a toast", async () => {
  const { sessions, q, reg, last, take } = setup({ terminal: term('idle') });
  reg.endOk = false;
  take('toast');
  sessions.get(SID)!.send('hello');
  await tick();
  assert.equal(q.calls.length, 0);
  assert.equal(last()?.state.detail.takeover, undefined);
  assert.equal(last()?.state.detail.terminal, 54166, 'still the terminal’s');
  assert.match(String(take('toast')[0]?.text), /didn't exit.*still in the box/);
});

test('takeover: the CLI exits by itself while the message waits: it goes', async () => {
  const { sessions, q, reg } = setup({ terminal: term('busy') });
  sessions.get(SID)!.send('hello');
  reg.set(null);
  await tick();
  assert.equal(reg.ends.length, 0, 'nothing to end');
  assert.equal(q.calls.length, 1);
  assert.equal(q.calls[0].inputs[0].message.content, 'hello');
});

test('yield: a terminal appears: the turn is interrupted, the process ends, read-only, then Plumie’s again', async () => {
  const { sessions, q, reg, events, last } = setup();
  sessions.get(SID)!.send('working');
  await tick();
  assert.equal(q.calls.length, 1);
  events.length = 0;
  reg.set(term('busy'));
  await tick();
  assert.deepEqual(events, ['interrupt', 'close'], 'interrupt, then end');
  assert.equal(last()?.state.detail.terminal, 54166);
  assert.notEqual(last()?.state.status, 'failed', 'a yield is no failure');
  // while it holds the session, a message waits instead of reaching a process
  sessions.get(SID)!.send('mine');
  assert.equal(q.calls.length, 1);
  sessions.get(SID)!.cancelTakeover();
  reg.set(null);
  await tick();
  assert.equal(last()?.state.detail.terminal, undefined, 'its own again');
  assert.equal(q.calls.length, 1, 'quietly: nothing starts');
});

test('yield: an idle process just ends (no interrupt)', async () => {
  const { sessions, q, reg, events } = setup();
  sessions.get(SID)!.send('x');
  await tick();
  q.calls[0].out.push({ type: 'result', subtype: 'success', is_error: false } as unknown as SDKMessage);
  await tick();
  events.length = 0;
  reg.set(term('idle'));
  await tick();
  assert.deepEqual(events, ['close']);
});

test('yield: a terminal that takes the chat while a folder move waits for the exit drops the move', async () => {
  const { sessions, q, reg } = setup();
  const s = sessions.get(SID)!;
  const from = s.cwd, other = path.join(path.dirname(from), 'other');
  fs.mkdirSync(other);
  s.send('x');
  await tick();
  q.calls[0].out.push({ type: 'result', subtype: 'success', is_error: false } as unknown as SDKMessage);
  await tick();
  q.calls[0].exit = new Promise(() => {}); // the process stays in its end until the yield closes it
  assert.deepEqual(s.moveTo(other), { ok: true, sid: SID });
  assert.equal(s.phase, 'ending');
  reg.set(term('busy'));
  await tick();
  assert.equal(s.phase, 'yielded');
  reg.set(null);
  await tick();
  assert.equal(s.phase, 'idle', 'its own again');
  assert.equal(s.send('again').ok, true);
  await tick();
  assert.equal(q.calls.length, 2);
  assert.deepEqual([q.calls[1].options.resume, Boolean(q.calls[1].options.forkSession), q.calls[1].options.cwd], [SID, false, from], 'a plain resume in its own folder');
  q.calls[1].out.end(); // that process ends: no move to the old target follows
  await tick();
  await tick();
  assert.equal(q.calls.length, 2, 'no fork into the folder asked for before the yield');
  assert.equal(s.cwd, from);
});

test('one writer: a start the last check refuses keeps the message', async () => {
  const { sessions, q, reg, take } = setup();
  reg.fresh = () => term('busy', 777); // the scan hadn't seen it yet
  take('restore');
  const r = sessions.get(SID)!.send('hello');
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /terminal holds this session \(pid 777\)/);
  assert.equal(q.calls.length, 0);
  assert.deepEqual(take('restore').map((m) => m.texts), [['hello']], 'back in the box');
});

test('the Open list marks a session a terminal holds', async () => {
  const other = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const { sessions, reg } = setup({ past: [{ sessionId: other, summary: 'x', lastModified: 5, cwd: '/tmp', fileSize: 1 } as SDKSessionInfo] });
  reg.set({ ...term('idle', 999), sessionId: other }, other);
  const rows = await sessions.listRecent();
  assert.equal(rows[0].terminal, 999);
});

// A rename is immediate and never goes to Claude (Plumie decisions 37 and 48; docs/Claude Code transcripts.md,
// "A session's name").
test('rename: mid-turn, the title is written at once, on one line, and nothing goes to the process', async () => {
  const { sessions, q, renames, last } = setup();
  sessions.get(SID)!.send('hello');
  await tick();
  assert.equal(q.calls.length, 1);
  assert.deepEqual(await sessions.rename(SID, '  Garden club\nnotes '), { ok: true, sid: SID });
  assert.deepEqual(renames, [[SID, 'Garden club notes']], 'written at once, while the turn runs');
  await tick();
  assert.deepEqual(q.calls[0].inputs.map((m) => m.message.content), ['hello'], 'nothing goes to the process, now or later');
  assert.deepEqual(last()?.outbox ?? [], [], 'nothing queued');
  assert.equal(q.calls.length, 1, 'no turn or process started');
});

test('rename: with no process, renameSession appends the custom title; no process starts', async () => {
  const { sessions, q, renames, events } = setup();
  assert.deepEqual(await sessions.rename(SID, 'Garden club notes'), { ok: true, sid: SID });
  assert.deepEqual(renames, [[SID, 'Garden club notes']]);
  assert.equal(q.calls.length, 0);
  assert.deepEqual(events, ['recheck'], 'the files read again right before writing');
});

test('mode: a terminal holds it: refused in plain words, nothing stored, the terminal kept', async () => {
  const { sessions, q, reg } = setup({ terminal: term('idle') });
  const r = await sessions.get(SID)!.setMode('plan');
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.error, /open in a terminal\. Change its mode there with Shift\+Tab/);
  assert.equal(q.calls.length, 0);
  assert.equal(reg.ends.length, 0, 'not taken over');
  reg.set(null);
  reg.fresh = () => term('idle'); // a terminal that opened it since the last scan
  assert.equal((await sessions.get(SID)!.setMode('plan')).ok, false);
  reg.fresh = null;
  assert.equal(sessions.get(SID)!.send('hello').ok, true);
  await tick();
  assert.equal(q.calls.at(-1)?.options.permissionMode, 'auto', 'no mode was stored: the next start takes the new-chat mode');
});

test('rename: a terminal holds it: refused, nothing written, the terminal kept', async () => {
  const { sessions, q, reg, renames } = setup({ terminal: term('idle') });
  const r = await sessions.rename(SID, 'Garden club notes');
  assert.equal(r.ok, false);
  assert.match(r.ok ? '' : r.error, /open in a terminal\. Rename it there with \/rename/);
  assert.deepEqual(renames, []);
  assert.equal(q.calls.length, 0);
  assert.equal(reg.ends.length, 0, 'not taken over');
  reg.set(null);
  reg.fresh = () => term('idle'); // a terminal that opened it since the last scan
  assert.equal((await sessions.rename(SID, 'Garden club notes')).ok, false);
  assert.deepEqual(renames, []);
});
