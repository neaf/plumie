// New folders, chosen folders, renames and groups (generic capabilities a client asks for; Synopia's chats use them):
// folders.ts makeDated, newSession's `newFolder`, `first` and no folder, chooseFolder, continueSession's `newFolder`, rename,
// the layout's intoGroup and removeGroup, `open` of a folder itself, and the page's `ui.folders` list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Transcripts } from '../src/transcripts.ts';
import { Publisher } from '../src/publisher.ts';
import { Sessions } from '../src/sessions.ts';
import { Folders, datedName } from '../src/folders.ts';
import { first, intoGroup, removeGroup } from '../src/layout.ts';
import { planOpen } from '../src/open.ts';
import { normalizeUi, FOLDERS_MAX } from '../src/ui-state.ts';
import { fakeQuery } from './support/fake-query.ts';
import { openStore } from '../src/store.ts';
import type { Client } from '../src/server.ts';

const tick = () => new Promise((r) => setTimeout(r, 5));
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'synopia-newfolder-'));
const AT = new Date(2026, 11, 3, 14, 5).getTime();

function setup() {
  const root = scratch();
  const claudeDir = path.join(root, 'claude'), stateDir = path.join(root, 'state'), home = path.join(root, 'home');
  fs.mkdirSync(path.join(claudeDir, 'projects'), { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  const c: Client = { send: () => {}, close: () => {}, buffered: () => 0 };
  const store = openStore(stateDir, { minIntervalMs: 0 });
  let sessions: Sessions | null = null;
  const transcripts = new Transcripts({ claudeDir, home, pollMs: 0, watch: false });
  const publisher = new Publisher({ transcripts, clients: () => new Set([c]), home, recheckMs: 0, layout: () => sessions?.layout.get() });
  const q = fakeQuery({ sessions: [] });
  const renames: [string, string][] = [];
  sessions = new Sessions({ store, transcripts, publisher, sdk: { ...q.sdk, rename: async (id, t) => { renames.push([id, t]); } }, home, now: () => AT });
  return { root, home, store, sessions, q, publisher, renames };
}

test('folders: a dated folder is named by the minute, made with the folder above it, numbered when taken', () => {
  const home = scratch(), f = new Folders(home), parent = path.join(home, 'Chats');
  assert.equal(datedName(new Date(2026, 0, 2, 3, 4)), '2026-01-02 03.04');
  const a = f.makeDated(parent, AT);
  assert.ok('abs' in a && a.abs === path.join(parent, '2026-12-03 14.05') && fs.statSync(a.abs).isDirectory());
  const b = f.makeDated(parent, AT);
  assert.ok('abs' in b && b.abs.endsWith('2026-12-03 14.05 2'));
  fs.rmSync(parent, { recursive: true });
  assert.ok('abs' in f.makeDated(parent, AT), 'the folder above is made again');
});

test('sessions: a new session with newFolder has no folder until its first message, which makes one; first goes first', async () => {
  const { sessions, q, home, store } = setup();
  store.state.layout = { groups: [], others: [] };
  const other = sessions.newSession(os.tmpdir());
  const r = await sessions.newSessionIn('~/Chats', false, { newFolder: true, first: true });
  assert.ok(r.ok);
  const sid = r.ok ? r.sid : '';
  assert.deepEqual(sessions.layout.get().others, [sid, other]);
  assert.equal(sessions.get(sid)!.cwd, '');
  assert.equal(sessions.get(sid)!.send('hello').ok, true);
  await tick();
  assert.equal(q.calls[0].options.cwd, path.join(home, 'Chats', '2026-12-03 14.05'));
  assert.ok(fs.statSync(q.calls[0].options.cwd as string).isDirectory());
  assert.equal((await sessions.chooseFolder(sid, os.tmpdir())).ok, false, 'its folder can\'t change after the first message');
});

test('sessions: a new session with no folder refuses to start until one is chosen, and is never given one', async () => {
  const { sessions, q, home, publisher } = setup();
  const r = await sessions.newSessionIn('', false, { first: true });
  assert.ok(r.ok);
  const sid = r.ok ? r.sid : '';
  const s = sessions.get(sid)!;
  assert.equal(s.cwd, '');
  assert.equal(s.newFolderIn, '');
  assert.equal(publisher.meta(sid)?.newFolder, false);
  const sent = s.send('hello');
  assert.equal(sent.ok, false);
  assert.match(sent.ok ? '' : sent.error ?? '', /Select a folder/);
  await tick();
  assert.equal(q.calls.length, 0, 'no process started');
  assert.deepEqual(fs.readdirSync(home), [], 'no folder made');
  assert.deepEqual(await sessions.chooseFolder(sid, '~/Chats', true), { ok: true, sid });
  assert.equal(publisher.meta(sid)?.newFolder, true);
});

test('sessions: chooseFolder before the first message: a folder that is there, or back to a new folder of its own', async () => {
  const { sessions, home } = setup();
  const r = await sessions.newSessionIn('~/Chats', false, { newFolder: true });
  const sid = r.ok ? r.sid : '';
  const book = path.join(home, 'Book club');
  fs.mkdirSync(book);
  assert.equal((await sessions.chooseFolder(sid, '~/nowhere')).ok, false, 'a missing folder is refused');
  assert.deepEqual(await sessions.chooseFolder(sid, '~/Book club'), { ok: true, sid });
  assert.equal(sessions.get(sid)!.cwd, book);
  assert.deepEqual(await sessions.chooseFolder(sid, '~/Chats', true), { ok: true, sid });
  assert.equal(sessions.get(sid)!.cwd, '');
  assert.equal(sessions.get(sid)!.newFolderIn, path.join(home, 'Chats'));
});

test('sessions: a new session is kept from its folder\'s pick (drafts): open again after a restart, gone with its close', async () => {
  const { sessions, store, root, home } = setup();
  store.state.layout = { groups: [], others: [] };
  const book = path.join(home, 'Book club');
  fs.mkdirSync(book);
  const a = await sessions.newSessionIn('', false, { first: true }), b = await sessions.newSessionIn('', false, { first: true });
  const A = a.ok ? a.sid : '', B = b.ok ? b.sid : '';
  assert.deepEqual(store.state.drafts, [], 'no folder yet: nothing kept');
  assert.deepEqual(await sessions.chooseFolder(A, '~/Book club'), { ok: true, sid: A });
  assert.deepEqual(await sessions.chooseFolder(B, '~/Chats', true), { ok: true, sid: B });
  assert.deepEqual(store.state.drafts.map((d: { id: string; cwd: string; newFolderIn: string }) => [d.id, d.cwd, d.newFolderIn]), [[A, book, ''], [B, '', path.join(home, 'Chats')]]);
  assert.deepEqual(store.state.open, [], 'not an open session with an id');
  store.flush();
  // a restart on the same state folder: both open again, as they were, in their places
  const again = openStore(path.join(root, 'state'), { minIntervalMs: 0 });
  const transcripts = new Transcripts({ claudeDir: path.join(root, 'claude'), home, pollMs: 0, watch: false });
  let next: Sessions | null = null;
  const publisher = new Publisher({ transcripts, clients: () => new Set(), home, recheckMs: 0, layout: () => next?.layout.get() });
  next = new Sessions({ store: again, transcripts, publisher, sdk: fakeQuery({ sessions: [] }).sdk, home, now: () => AT });
  next.start();
  assert.equal(next.get(A)?.placeholder, true);
  assert.equal(next.get(A)?.cwd, book);
  assert.equal(next.get(B)?.newFolderIn, path.join(home, 'Chats'));
  assert.equal(publisher.meta(B)?.newFolder, true);
  assert.deepEqual(next.layout.get().others, [B, A]);
  // Close chat: nothing of it stays
  assert.ok(next.close(A).ok);
  assert.deepEqual(again.state.drafts.map((d) => d.id), [B]);
  assert.ok(!next.layout.get().others.includes(A));
});

test('sessions: rename before the first message waits for the process; after, it goes through renameSession', async () => {
  const { sessions, q, store, renames } = setup();
  const r = await sessions.newSessionIn('~/Chats', false, { newFolder: true });
  const sid = r.ok ? r.sid : '';
  assert.deepEqual(await sessions.rename(sid, '  Garden club notes  '), { ok: true, sid });
  assert.equal(store.state.written[sid]?.title, 'Garden club notes', 'shown at once');
  assert.equal((await sessions.rename(sid, '   ')).ok, false, 'a name is needed');
  sessions.get(sid)!.send('hello');
  await tick();
  assert.equal(q.calls[0].options.title, 'Garden club notes', 'the CLI writes it as the custom title');
  assert.deepEqual(renames, []);
});

test('layout: first, into a group by start order (newest first), and remove group', () => {
  const start: Record<string, number> = { a: 1, b: 2, c: 3, d: 4 };
  const at = (id: string) => start[id] ?? 0;
  const l = { groups: [{ id: 'g1', name: 'Holidays', ids: ['c', 'a'] }], others: ['d', 'b'] };
  assert.deepEqual(first(l, 'n').others, ['n', 'd', 'b']);
  const moved = intoGroup(l, 'b', 'g1', at);
  assert.deepEqual(typeof moved !== 'string' && moved.groups[0].ids, ['c', 'b', 'a'], 'between the newer and the older');
  assert.deepEqual(typeof moved !== 'string' && moved.others, ['d']);
  assert.equal(intoGroup(l, 'b', 'gone', at), 'That group is gone.');
  assert.deepEqual(removeGroup(l, 'g1', at), { groups: [], others: ['d', 'c', 'b', 'a'] }, 'its sessions go to Not in a group, in start order');
});

test('open: a folder opened as itself; a plain folder path is shown in Finder', () => {
  const dir = scratch();
  assert.deepEqual(planOpen({ path: dir, folder: true }), { ok: true, how: 'open', args: [dir] });
  assert.deepEqual(planOpen({ path: dir }), { ok: true, how: 'reveal', args: ['-R', dir] });
});

test('ui state: the page\'s folder list is kept as strings, once each, at most FOLDERS_MAX', () => {
  const u = normalizeUi({ folders: ['~/a', '~/a', 7, '/b', ...Array.from({ length: 200 }, (_, i) => `/x${i}`)] });
  assert.deepEqual(u.folders?.slice(0, 3), ['~/a', '/b', '/x0']);
  assert.equal(u.folders?.length, FOLDERS_MAX);
});
