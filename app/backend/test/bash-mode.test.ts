// Bash mode's place in a chat (bash-mode.ts, session.ts): a quit ends every `!` command and starts nothing for
// their ends, and Change folder waits for your command, in the foreground or the background. Real commands in a
// pty (bang.ts), a fake SDK.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Transcripts } from '../src/transcripts.ts';
import { Publisher } from '../src/publisher.ts';
import { Sessions } from '../src/sessions.ts';
import { openStore } from '../src/store.ts';
import { emit, fakeQuery, until } from './support/fake-query.ts';
import { ownPid } from './support/procs.ts';
import type { Client } from '../src/server.ts';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';

const SID = '0f0f0f0f-1111-4222-8333-444444444444';
const ID1 = '0f0f0f0f-1111-4222-8333-000000000001';
const ID2 = '0f0f0f0f-1111-4222-8333-000000000002';
const RESULT = { type: 'result', subtype: 'success', is_error: false, terminal_reason: 'completed' };
const WORKING = 'Claude is still working in this chat. Try again once it stops.';
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const gone = (pid: number) => { try { process.kill(pid, 0); return false; } catch { return true; } };

function setup() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'plumie-bash-mode-')));
  const claudeDir = path.join(root, 'claude');
  const cwd = path.join(root, 'scratch'), other = path.join(root, 'other');
  fs.mkdirSync(path.join(claudeDir, 'projects'), { recursive: true });
  fs.mkdirSync(cwd, { recursive: true });
  fs.mkdirSync(other, { recursive: true });
  const c: Client = { send: () => {}, close: () => {}, buffered: () => 0 };
  const store = openStore(path.join(root, 'state'), { minIntervalMs: 0 });
  store.state.open.push({ id: SID, cwd, openedAt: 1, closedAt: null });
  const transcripts = new Transcripts({ claudeDir, home: root, pollMs: 0, watch: false });
  const publisher = new Publisher({ transcripts, clients: () => new Set([c]), home: root, recheckMs: 0 });
  const inputs: SDKUserMessage[] = [];
  const q = fakeQuery({ onInput: (_, m) => { inputs.push(m); } });
  const sessions = new Sessions({ store, transcripts, publisher, sdk: q.sdk, home: root });
  sessions.start();
  return { sessions, s: sessions.get(SID)!, cwd, other, inputs, q };
}

// A command that writes its shell's pid to `name` in the folder, then waits for a `stop` file there.
const waits = (name: string) => `echo $$ > ${name}; while [ ! -f stop ]; do sleep 0.05; done`;
async function pidOf(cwd: string, name: string): Promise<number> {
  const file = path.join(cwd, name);
  await until(() => fs.existsSync(file) && /^\d+\n$/.test(fs.readFileSync(file, 'utf8')), 5000, name);
  const pid = Number(fs.readFileSync(file, 'utf8'));
  await ownPid(pid);
  return pid;
}

test('bash mode: quit ends your ! commands, in the foreground and the background, and their ends start no process', async () => {
  const t = setup();
  assert.equal(t.s.runBang(waits('bg.pid'), ID1).ok, true);
  const bg = await pidOf(t.cwd, 'bg.pid');
  assert.equal(t.s.backgroundBang(ID1).ok, true);
  assert.equal(t.s.runBang(waits('fg.pid'), ID2).ok, true);
  const fg = await pidOf(t.cwd, 'fg.pid');
  t.sessions.stop();
  await until(() => gone(bg) && gone(fg), 5000, 'both commands to end');
  await tick(100); // their ends had the time to reach the chat
  assert.equal(t.q.calls.length, 0, 'no process starts for their output');
  assert.equal(t.inputs.length, 0);
  assert.equal(t.s.start(), 'This chat is closed.', 'a stopped chat starts none');
});

test('bash mode: Change folder waits for your ! command, in the foreground and the background, and goes once it ended', async () => {
  const t = setup();
  assert.equal(t.s.moveRefusal(), '', 'an idle chat moves');
  assert.equal(t.s.runBang(waits('a.pid'), ID1).ok, true);
  const pid = await pidOf(t.cwd, 'a.pid');
  assert.equal(t.s.moveRefusal(), WORKING, 'a foreground command runs');
  assert.deepEqual(await t.sessions.continueSession(SID, t.other), { ok: false, error: WORKING });
  assert.equal(t.q.calls.length, 0, 'nothing forked while it runs in the old folder');
  assert.equal(t.s.backgroundBang(ID1).ok, true);
  assert.equal(t.s.moveRefusal(), WORKING, 'one in the background runs in the old folder too');
  fs.writeFileSync(path.join(t.cwd, 'stop'), '');
  await until(() => gone(pid) && t.q.calls.length === 1, 5000, 'its end to start Claude\'s turn');
  assert.equal(t.s.moveRefusal(), WORKING, 'Claude works on its output');
  emit(t.q.calls[0], { type: 'system', subtype: 'init', session_id: SID });
  emit(t.q.calls[0], RESULT);
  await until(() => !t.s.working, 5000, 'the turn\'s end');
  assert.equal(t.s.moveRefusal(), '', 'free to move once it all ended');
  assert.deepEqual(await t.sessions.continueSession(SID, t.other), { ok: true, sid: SID });
  await until(() => t.q.calls.length === 2, 5000, 'the fork');
  assert.deepEqual([t.q.calls[1].options.forkSession, t.q.calls[1].options.cwd], [true, t.other]);
  t.sessions.stop();
});
