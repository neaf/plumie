import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ProcTable, alive, descendsFrom, parentOf, parseTable, procStart, procTable, ps, sameStart, tableArgs, ttyOf } from '../src/macos.ts';
import { Resources } from '../src/resources.ts';
import { Leftovers } from '../src/leftovers.ts';
import { Detached } from '../src/detached.ts';

// A stand-in for /bin/ps: a shell script that prints `out`, exits `code`, or hangs.
function fakePs(body: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plumie-ps-'));
  const bin = path.join(dir, 'ps');
  fs.writeFileSync(bin, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return bin;
}
const deadPid = () => spawnSync(process.execPath, ['-e', '0']).pid as number;

test('ps: this process has a start time in the C locale, a single-digit day padded', async () => {
  const s = await procStart(process.pid);
  assert.match(s ?? '', /^\w{3} \w{3} [ \d]\d \d\d:\d\d:\d\d \d{4}$/);
  const padded = fakePs('echo "Wed Nov  4 10:00:00 2026"');
  assert.equal(await procStart(1, { bin: padded }), 'Wed Nov  4 10:00:00 2026', 'kept as printed');
  assert.equal(sameStart('Wed Nov  4 10:00:00 2026', 'Wed Nov 4 10:00:00 2026'), true, 'spacing aside');
  assert.equal(sameStart('Wed Nov  4 10:00:00 2026', 'Wed Nov  4 11:00:00 2026'), false);
  assert.equal(sameStart('', ''), false, 'an empty start never matches');
});

test('ps: no such process is empty, a failure is null', async () => {
  assert.equal(await procStart(deadPid()), '');
  assert.equal(await ttyOf(deadPid()), '');
  assert.equal(await parentOf(deadPid()), 0);
  assert.equal(await ps('lstart', 1, { bin: fakePs('sleep 5'), timeoutMs: 100 }), null, 'a timeout');
  assert.equal(await ps('lstart', 1, { bin: path.join(os.tmpdir(), 'plumie-no-such-ps') }), null, 'no binary');
  assert.equal(await ps('lstart', 1, { bin: fakePs('echo oops >&2; exit 2') }), null, 'another exit code');
  assert.equal(await parentOf(1, { bin: fakePs('sleep 5'), timeoutMs: 100 }), null);
});

test('ps: tty and parent of this process', async () => {
  assert.equal(await parentOf(process.pid), process.ppid);
  assert.equal(typeof await ttyOf(process.pid), 'string');
  assert.equal(await ttyOf(1, { bin: fakePs('echo "??"') }), '??');
});

test('alive: this process yes, a finished one and bad pids no', () => {
  assert.equal(alive(process.pid), true);
  assert.equal(alive(deadPid()), false);
  assert.equal(alive(0), false);
  assert.equal(alive(-1), false);
  assert.equal(alive(1.5), false);
});

test('descendsFrom: walks parents, at most depth, null when a step fails', async () => {
  const parents = new Map([[40, 30], [30, 20], [20, 10], [10, 1]]);
  const parent = async (p: number) => parents.get(p) ?? 0;
  assert.equal(await descendsFrom(40, 20, 8, parent), true);
  assert.equal(await descendsFrom(40, 40, 8, parent), true, 'itself');
  assert.equal(await descendsFrom(40, 99, 8, parent), false);
  assert.equal(await descendsFrom(40, 10, 2, parent), false, 'beyond the depth');
  assert.equal(await descendsFrom(40, 10, 8, async (p) => (p === 30 ? null : parents.get(p) ?? 0)), null);
});

// ---------- the process table ----------

const LINES = [
  '    1     0     1 Ss   Mon Nov 30 08:00:00 2026     /sbin/launchd',
  '  100     1   100 S    Mon Nov 30 12:00:00 2026     claude --resume',
  '  101   100   101 Ss   Mon Nov  2 12:00:01 2026     /bin/zsh -c eval \'sleep 9\' < /dev/null',
  '  102   101   101 Z    Mon Nov 30 12:00:02 2026     ',
  'noise',
].join('\n') + '\n';

test('process table: pid, parent, group, state, start and arguments; a zombie has no arguments', () => {
  assert.deepEqual(parseTable(LINES), [
    { pid: 1, ppid: 0, pgid: 1, stat: 'Ss', start: 'Mon Nov 30 08:00:00 2026', command: '/sbin/launchd' },
    { pid: 100, ppid: 1, pgid: 100, stat: 'S', start: 'Mon Nov 30 12:00:00 2026', command: 'claude --resume' },
    { pid: 101, ppid: 100, pgid: 101, stat: 'Ss', start: 'Mon Nov  2 12:00:01 2026', command: '/bin/zsh -c eval \'sleep 9\' < /dev/null' },
    { pid: 102, ppid: 101, pgid: 101, stat: 'Z', start: 'Mon Nov 30 12:00:02 2026', command: '' },
  ]);
  assert.deepEqual(tableArgs(501), ['-wwx', '-U', '501', '-o', 'pid=,ppid=,pgid=,stat=,lstart=,command=']);
});

// A table whose `ps` is a function: counts its runs, answers when told.
function fakeTable(out: () => string | null = () => LINES) {
  let now = 1_000_000;
  const env: string[] = [];
  const t = new ProcTable({
    now: () => now,
    run: async (args) => { if (args[0] === '-wwxE') env.push(args.join(' ')); await new Promise((r) => setTimeout(r, 5)); return args[0] === '-wwxE' ? '  100 claude --resume PLUMIE_SESSION=x\n' : out(); },
  });
  return { t, env, later: (ms: number) => { now += ms; } };
}

test('process table: a listing within the asked age serves, in flight or done; older or failed ones are listed again', async () => {
  const f = fakeTable();
  const [a, b] = await Promise.all([f.t.snapshot(1000), f.t.snapshot(0)]);
  assert.equal(f.t.listings, 1, 'asked in the same moment: one listing');
  assert.equal(a, b);
  f.later(500);
  assert.equal(await f.t.snapshot(1000), a, 'half a second old serves a reader that takes a second');
  assert.equal(f.t.listings, 1);
  await f.t.snapshot(100);
  assert.equal(f.t.listings, 2, 'too old for this one');
  let fail = true;
  const g = fakeTable(() => (fail ? null : LINES));
  assert.equal(await g.t.snapshot(5000), null);
  fail = false;
  assert.equal((await g.t.snapshot(5000))?.length, 4, 'a failure is not kept');
  assert.equal(g.t.listings, 2);
});

test('process table: one listing per tick serves resources, leftovers and the detached scan', async () => {
  const f = fakeTable();
  const calls: number[] = [];
  const resources = new Resources({ stateDir: os.tmpdir(), treeMs: 0, memMs: 0, table: f.t, roots: () => [{ sid: 's', pids: [100] }], background: async (pid) => { calls.push(pid); return true; } });
  const set: (number | null)[] = [];
  const left = { agent: 'a1', since: '2026-11-30T12:00:00.000Z', quiet: '2026-11-30T12:00:00.000Z', tasks: [{ toolUseId: 't', taskId: null, kind: 'shell' as const, description: '', command: 'sleep 9', timeout: null, persistent: false, start: '2026-11-30T12:00:01.000Z', status: 'running' as const, summary: '', end: null, agentId: 'a1' }] };
  const leftovers = new Leftovers({ ids: () => ['s'], leftovers: () => [left], set: (_s, _a, at) => set.push(at), root: () => 100, table: f.t, everyMs: 0 });
  const detached = new Detached({ table: f.t, scanMs: 0, fileMs: 0 });
  for (let tick = 0; tick < 3; tick++) {
    await Promise.all([detached.scan(), resources.walk(), leftovers.check()]);
    f.later(5000);
  }
  assert.equal(f.t.listings, 3, 'three ticks, three readers each: one table listing per tick');
  assert.equal(f.env.length, 3, 'and the detached scan\'s environment listing');
  assert.deepEqual([...new Set(calls)].sort(), [100, 101], 'resources read the tree from it');
  assert.deepEqual(set, [null, null, null], 'leftovers found the task\'s shell in it');
});

test('process table: the real ps lists this process with its arguments', async () => {
  const rows = await procTable.snapshot(0);
  const me = rows?.find((r) => r.pid === process.pid);
  assert.ok(me, 'this process is listed');
  assert.equal(me.ppid, process.ppid);
  assert.ok(me.command.includes('node') || me.command.includes(process.execPath), me.command);
});
