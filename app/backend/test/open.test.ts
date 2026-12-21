import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planOpen, openTarget, OPEN } from '../src/open.ts';

const dir = mkdtempSync(join(tmpdir(), 'plumie-open-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const file = (name: string, mode = 0o644): string => {
  const p = join(dir, name);
  writeFileSync(p, 'x');
  chmodSync(p, mode);
  return p;
};

test('open: a plain file is opened', () => {
  const txt = file('notes.txt');
  assert.deepEqual(planOpen({ path: txt }), { ok: true, how: 'open', args: [txt] });
  const html = file('report.html');
  assert.deepEqual(planOpen({ path: html }), { ok: true, how: 'open', args: [html] });
  // office documents and more image kinds open in their usual app
  for (const name of ['price-list.pdf', 'note.docx', 'takings.xlsx', 'photo.heic']) assert.equal((planOpen({ path: file(name) }) as { how: string }).how, 'open', name);
});

test('open: reveal selects any file in Finder, a document too', () => {
  const txt = file('flyer.txt');
  assert.deepEqual(planOpen({ path: txt, reveal: true }), { ok: true, how: 'reveal', args: ['-R', txt] });
  assert.equal(planOpen({ path: join(dir, 'gone.txt'), reveal: true }).ok, false);
});

test('open: scripts, executables and app bundles are revealed, not opened', () => {
  const sh = file('run.sh');
  assert.deepEqual(planOpen({ path: sh }), { ok: true, how: 'reveal', args: ['-R', sh] });
  const bin = file('tool', 0o755);
  assert.deepEqual(planOpen({ path: bin }), { ok: true, how: 'reveal', args: ['-R', bin] });
  const app = join(dir, 'Thing.app');
  mkdirSync(app);
  assert.deepEqual(planOpen({ path: app }), { ok: true, how: 'reveal', args: ['-R', app] });
  for (const ext of ['.command', '.pkg', '.dmg', '.workflow', '.terminal', '.tool']) {
    const p = file('x' + ext);
    assert.equal((planOpen({ path: p }) as { how: string }).how, 'reveal', ext);
  }
  // a folder is revealed too: bundles are folders
  const folder = join(dir, 'folder');
  mkdirSync(folder);
  assert.equal((planOpen({ path: folder }) as { how: string }).how, 'reveal');
});

test('open: a chat\'s folder opens in Finder, but a bundle is only revealed, by its name or its contents', () => {
  const dated = join(dir, '2026-12-03 14.05'); // ".05" to extname: not a bundle kind
  mkdirSync(dated);
  assert.deepEqual(planOpen({ path: dated, folder: true }), { ok: true, how: 'open', args: [dated] });
  for (const name of ['Thing.app', 'Tool.APP', 'x.prefPane', 'x.bundle', 'x.pkg']) {
    const p = join(dir, `folder-${name}`);
    mkdirSync(p);
    assert.deepEqual(planOpen({ path: p, folder: true }), { ok: true, how: 'reveal', args: ['-R', p] }, name);
  }
  const plain = join(dir, 'Looks plain');
  mkdirSync(join(plain, 'Contents'), { recursive: true });
  writeFileSync(join(plain, 'Contents', 'Info.plist'), '<plist/>');
  assert.equal((planOpen({ path: plain, folder: true }) as { how: string }).how, 'reveal', 'a bundle without its extension');
  const link = join(dir, 'chat-link');
  const app = join(dir, 'Linked.app');
  mkdirSync(app);
  symlinkSync(app, link);
  assert.equal((planOpen({ path: link, folder: true }) as { how: string }).how, 'reveal', 'a link to a bundle');
});

test('open: an allow-list, so whatever is not a document or media is revealed (M2)', () => {
  for (const ext of ['.fileloc', '.jar', '.webloc', '.inetloc', '.mobileconfig', '.scpt', '.py', '.plist', '']) {
    const p = file('thing' + ext);
    assert.equal((planOpen({ path: p }) as { how: string }).how, 'reveal', ext || 'no extension');
  }
  for (const name of ['x.prefPane', 'x.saver', 'x.bundle']) {
    const p = join(dir, name);
    mkdirSync(p);
    assert.equal((planOpen({ path: p }) as { how: string }).how, 'reveal', name);
  }
  for (const ext of ['.md', '.PDF', '.png', '.jpeg', '.svg', '.webp', '.csv', '.json', '.log', '.htm', '.ts', '.swift']) {
    const p = file('doc' + ext);
    assert.equal((planOpen({ path: p }) as { how: string }).how, 'open', ext);
  }
  // a document name with an execute bit, or a document name linking to something else, is revealed
  assert.equal((planOpen({ path: file('run.txt', 0o755) }) as { how: string }).how, 'reveal');
  const loc = file('target.fileloc');
  const link = join(dir, 'innocent.txt');
  symlinkSync(loc, link);
  assert.equal((planOpen({ path: link }) as { how: string }).how, 'reveal');
});

test('open: relative or missing paths and non-http URLs are refused', () => {
  assert.equal(planOpen({ path: 'notes.txt' }).ok, false);
  assert.equal(planOpen({ path: join(dir, 'gone.txt') }).ok, false);
  assert.equal(planOpen({}).ok, false);
  assert.equal(planOpen({ url: 'file:///etc/passwd' }).ok, false);
  assert.equal(planOpen({ url: 'javascript:alert(1)' }).ok, false);
  assert.equal(planOpen({ url: 'not a url' }).ok, false);
  assert.deepEqual(planOpen({ url: 'https://example.com/a b' }), { ok: true, how: 'url', args: ['https://example.com/a%20b'] });
});

test('openTarget runs /usr/bin/open with argv only, and dry-run runs nothing', () => {
  const calls: [string, string[]][] = [];
  const exec = (f: string, a: string[], done: (e: Error | null) => void) => { calls.push([f, a]); done(null); };
  const sh = file('dry.sh');
  openTarget({ path: sh }, { exec });
  assert.deepEqual(calls, [[OPEN, ['-R', sh]]]);
  const events: string[] = [];
  const plan = openTarget({ path: sh }, { exec, dryRun: true, log: (e, f) => events.push(`${e} ${f?.how}`) });
  assert.equal(calls.length, 1);
  assert.deepEqual([plan.ok && plan.how, events], ['reveal', ['open reveal']]);
  const errors: string[] = [];
  openTarget({ path: 'relative' }, { exec, onError: (t) => errors.push(t) });
  assert.equal(calls.length, 1);
  assert.equal(errors.length, 1);
});
