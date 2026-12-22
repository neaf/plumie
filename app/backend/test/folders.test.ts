// folders.ts (R3.3, R3.13, FR-SES-02): gone checks stat only the paths named (protected ones only when chosen),
// and create is one mkdir -p.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Folders, expand, isProtected, realIo } from '../src/folders.ts';
import type { FolderIo } from '../src/folders.ts';

const HOME = '/Users/demo';

// The real disk calls, counted: what a test may assert reads and writes on.
function counted(io: FolderIo = realIo) {
  const calls: [string, string][] = [];
  const c: FolderIo = {
    stat: (p) => { calls.push(['stat', p]); return io.stat(p); },
    mkdir: (p) => { calls.push(['mkdir', p]); return io.mkdir(p); },
  };
  return { io: c, calls };
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'plumie-folders-'));

test('expand: ~ and ~/… under home, absolute paths as they are, nothing relative', () => {
  assert.equal(expand('~', HOME), HOME);
  assert.equal(expand('~/dev/demo-app/', HOME), `${HOME}/dev/demo-app`);
  assert.equal(expand(' /tmp/x/../y ', HOME), '/tmp/y');
  assert.equal(expand('dev/x', HOME), null);
  assert.equal(expand('', HOME), null);
});

test('isProtected: the folders macOS asks about, and other volumes', () => {
  for (const p of ['Desktop', 'Documents/notes', 'Downloads', 'Pictures/x', 'Music', 'Movies', 'Library/Mobile Documents/x']) assert.equal(isProtected(`${HOME}/${p}`, HOME), true, p);
  assert.equal(isProtected('/Volumes/backup/x', HOME), true);
  for (const p of [`${HOME}/dev/demo-app`, `${HOME}/DocumentsOld`, HOME, '/tmp/x']) assert.equal(isProtected(p, HOME), false, p);
});

test('check: one stat per path named; inside a protected folder only when chosen', async () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, 'dev', 'demo-app'), { recursive: true });
  const { io, calls } = counted();
  const f = new Folders(home, io);
  const r = await f.check(['~/dev/demo-app', '~/dev/gone', '~/Documents/notes', 'relative']);
  assert.deepEqual(r, [{ path: '~/dev/demo-app', gone: false }, { path: '~/dev/gone', gone: true }]);
  assert.deepEqual(calls.map((c) => c[1]), [path.join(home, 'dev/demo-app'), path.join(home, 'dev/gone')], 'Documents is left for when you choose it');
  calls.length = 0;
  assert.deepEqual(await f.check(['~/Documents/notes'], true), [{ path: '~/Documents/notes', gone: true }]);
  assert.equal(calls.length, 1);
});

test('makeDated: the minute\'s name, then " 2", " 3"; with 99 taken it says so', () => {
  const home = tmp();
  const f = new Folders(home);
  const at = new Date(2026, 11, 3, 14, 5).getTime();
  const parent = path.join(home, 'Plumie');
  assert.deepEqual(f.makeDated(parent, at), { abs: path.join(parent, '2026-12-03 14.05') });
  assert.deepEqual(f.makeDated(parent, at), { abs: path.join(parent, '2026-12-03 14.05 2') });
  for (let i = 3; i < 100; i++) fs.mkdirSync(path.join(parent, `2026-12-03 14.05 ${i}`));
  const full = f.makeDated(parent, at);
  assert.ok('error' in full && /99 new folders from this minute/.test(full.error), JSON.stringify(full));
  fs.writeFileSync(path.join(home, 'file'), '');
  const bad = f.makeDated(path.join(home, 'file'), at);
  assert.ok('error' in bad && /couldn't make a new folder/.test(bad.error), JSON.stringify(bad));
});

test('ready: an existing folder, refused when missing; create runs one mkdir -p of that path', async () => {
  const home = tmp();
  const { io, calls } = counted();
  const f = new Folders(home, io);
  const miss = await f.ready('~/dev/new-app', false);
  assert.ok('error' in miss && /no folder ~\/dev\/new-app/.test(miss.error), JSON.stringify(miss));
  assert.ok(!calls.some((c) => c[0] === 'mkdir'), 'nothing made without create');
  calls.length = 0;
  const r = await f.ready('~/dev/new-app', true);
  assert.deepEqual(r, { abs: path.join(home, 'dev/new-app') });
  assert.deepEqual(calls.filter((c) => c[0] === 'mkdir'), [['mkdir', path.join(home, 'dev/new-app')]]);
  assert.equal(fs.statSync(path.join(home, 'dev/new-app')).isDirectory(), true);
  assert.ok('error' in (await f.ready('dev/x', true)), 'a relative path is refused, nothing made');
});
