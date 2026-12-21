// child.ts: every child command settles. A spawn that fails, a timeout (SIGTERM, then SIGKILL), a child that
// ignores SIGTERM, a grandchild that holds stdout open after its parent exited, the per-stream cap. Every process
// here is one this test starts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runChild } from '../src/child.ts';
import { ownPid, endOwned } from './support/procs.ts';

test('child: output, exit code and stderr', async () => {
  const r = await runChild('/bin/sh', ['-c', 'printf out; printf err >&2; exit 3']);
  assert.deepEqual(r, { code: 3, signal: null, out: 'out', err: 'err', error: null, timedOut: false, cut: false });
  const i = await runChild('/bin/cat', [], { input: 'given\n' });
  assert.equal(i.out, 'given\n', 'stdin written and closed');
});

test('child: a spawn that fails resolves with its error', async () => {
  const r = await runChild(path.join(os.tmpdir(), 'plumie-no-such-binary'), []);
  assert.equal(r.code, null);
  assert.match(r.error ?? '', /ENOENT/);
});

test('child: past its timeout SIGTERM, and SIGKILL to one that ignores it', async () => {
  const t0 = Date.now();
  const a = await runChild('/bin/sleep', ['30'], { timeoutMs: 100, graceMs: 200 });
  assert.deepEqual([a.timedOut, a.signal], [true, 'SIGTERM']);
  const b = await runChild(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1e6)'], { timeoutMs: 300, graceMs: 200 });
  assert.deepEqual([b.timedOut, b.signal], [true, 'SIGKILL']);
  assert.ok(Date.now() - t0 < 5000);
});

test('child: a grandchild holding stdout open does not hold the result', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plumie-child-'));
  const pidFile = path.join(dir, 'pid');
  const t0 = Date.now();
  const r = await runChild('/bin/sh', ['-c', `sleep 30 & echo $! > '${pidFile}'; echo started`], { graceMs: 200 });
  await ownPid(Number(fs.readFileSync(pidFile, 'utf8')));
  assert.deepEqual([r.code, r.out], [0, 'started\n']);
  assert.ok(Date.now() - t0 < 3000, 'settled a grace after the exit');
  await endOwned();
});

test('child: each stream keeps at most maxBytes, checked per chunk', async () => {
  const r = await runChild('/bin/sh', ['-c', 'head -c 300000 /dev/zero | tr "\\0" a'], { maxBytes: 1000 });
  assert.equal(r.out.length, 1000);
  assert.equal(r.cut, true);
  assert.equal(r.code, 0);
});
