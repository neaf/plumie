// made-files.ts: the files a session's steps made, ready until a page reads them, and gone once not where Claude
// left them. Invented paths; existence is a stub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MadeFiles, madeOf } from '../src/made-files.ts';
import type { Item, Patch } from '../src/transcript-types.ts';

const patch = (abs: string, created: boolean): Patch => ({ file: abs, abs, add: 1, del: 0, created, cut: false, hunks: [] });
const items = (): Item[] => [
  { id: 'u1', k: 'you', ts: null, text: 'Make a flyer' },
  { id: 't1', k: 'tool', ts: null, name: 'Write', patch: patch('/w/chat/flyer.html', true) },
  { id: 't2', k: 'tool', ts: null, name: 'Edit', patch: patch('/w/chat/list.txt', false) },
  { id: 't3', k: 'tool', ts: null, name: 'Bash', patches: [patch('/w/chat/a.png', true), patch('/w/Desktop/b.png', true)] },
];
const tick = () => new Promise((ok) => setTimeout(ok, 5));

function made(there: Set<string>) {
  const marks = new Set<string>(), changed: string[] = [];
  const m = new MadeFiles({ home: '/h', isRead: (k) => marks.has(k), markRead: (k) => (marks.has(k) ? false : (marks.add(k), true)), changed: (sid) => changed.push(sid), exists: async (p) => there.has(p) });
  return { m, marks, changed };
}

test('madeOf: each step\'s files, created or changed, keyed by the step', () => {
  assert.deepEqual(madeOf(items()).map((x) => [x.key, x.created]), [
    ['file:t1|/w/chat/flyer.html', true], ['file:t2|/w/chat/list.txt', false], ['file:t3|/w/chat/a.png', true], ['file:t3|/w/Desktop/b.png', true],
  ]);
});

test('ready: the created files only; a read clears one, once', async () => {
  const { m, changed } = made(new Set(['/w/chat/flyer.html', '/w/chat/list.txt', '/w/chat/a.png', '/w/Desktop/b.png']));
  assert.deepEqual(m.files('s1', items(), '/w/chat'), { ready: ['/w/chat/flyer.html', '/w/chat/a.png', '/w/Desktop/b.png'], gone: [] });
  await tick();
  assert.deepEqual(changed, [], 'all there as assumed: nothing to send again');
  assert.equal(m.read(items(), '/w/chat/flyer.html'), true);
  assert.equal(m.read(items(), '/w/chat/flyer.html'), false);
  assert.equal(m.read(items(), '/w/chat/list.txt'), false, 'a changed file was never ready');
  assert.deepEqual(m.files('s1', items(), '/w/chat').ready, ['/w/chat/a.png', '/w/Desktop/b.png']);
  // made again by a later step: new again
  const again = [...items(), { id: 't4', k: 'tool', ts: null, name: 'Write', patch: patch('/w/chat/flyer.html', true) } as Item];
  assert.deepEqual(m.files('s1', again, '/w/chat').ready.sort(), ['/w/Desktop/b.png', '/w/chat/a.png', '/w/chat/flyer.html']);
});

test('gone: a file not there reads gone and stops counting; put back, it counts again after a recheck', async () => {
  const there = new Set(['/w/chat/flyer.html', '/w/chat/list.txt', '/w/Desktop/b.png']);
  const { m, changed } = made(there);
  m.files('s1', items(), '/w/chat');
  await tick();
  assert.deepEqual(changed, ['s1']);
  assert.deepEqual(m.files('s1', items(), '/w/chat'), { ready: ['/w/chat/flyer.html', '/w/Desktop/b.png'], gone: ['/w/chat/a.png'] });
  there.add('/w/chat/a.png'); there.delete('/w/chat/list.txt');
  m.recheck('s1', items(), '/w/chat');
  await tick();
  assert.deepEqual(m.files('s1', items(), '/w/chat'), { ready: ['/w/chat/flyer.html', '/w/chat/a.png', '/w/Desktop/b.png'], gone: ['/w/chat/list.txt'] });
});

test('a file in a folder macOS protects is not looked at unless the chat works there', async () => {
  const asked: string[] = [];
  const m = new MadeFiles({ home: '/h', isRead: () => false, markRead: () => true, changed: () => {}, exists: async (p) => { asked.push(p); return false; } });
  const list: Item[] = [{ id: 't1', k: 'tool', ts: null, name: 'Write', patch: patch('/h/Documents/x.txt', true) }];
  m.files('s1', list, '/h/work/chat');
  await tick();
  assert.deepEqual(asked, []);
  assert.deepEqual(m.files('s1', list, '/h/work/chat'), { ready: ['/h/Documents/x.txt'], gone: [] });
  m.recheck('s2', list, '/h/Documents');
  await tick();
  assert.deepEqual(asked, ['/h/Documents/x.txt']);
});

test('a check that throws settles: the file counts as there, and the next look tries again', async () => {
  let calls = 0;
  const m = new MadeFiles({ home: '/h', isRead: () => false, markRead: () => true, changed: () => {}, exists: async () => { calls++; throw new Error('no'); } });
  m.files('s1', items(), '/w/chat');
  await tick();
  assert.deepEqual(m.files('s1', items(), '/w/chat').gone, []);
  m.recheck('s1', items(), '/w/chat');
  await tick();
  assert.equal(calls, 8, 'each file looked at twice, none left waiting');
});

test('the list is built again only when the transcript\'s revision or items change', () => {
  const list = items();
  const p = list[1] as Item & { patch: Patch };
  const { m } = made(new Set());
  assert.deepEqual(m.files('s1', list, '/w/chat', 1).ready, ['/w/chat/flyer.html', '/w/chat/a.png', '/w/Desktop/b.png']);
  p.patch = patch('/w/chat/other.html', true); // changed in place, as a step's result lands
  assert.deepEqual(m.files('s1', list, '/w/chat', 1).ready, ['/w/chat/flyer.html', '/w/chat/a.png', '/w/Desktop/b.png'], 'same revision: the kept list');
  assert.deepEqual(m.files('s1', list, '/w/chat', 2).ready, ['/w/chat/other.html', '/w/chat/a.png', '/w/Desktop/b.png'], 'a new revision: built again');
});

test('forget and rekey: a closed chat keeps nothing, and a look on its way tells no one', async () => {
  const { m, changed } = made(new Set());
  m.files('s1', items(), '/w/chat');
  m.files('s2', items(), '/w/chat');
  m.forget('s1');
  m.rekey('s2', 's3');
  await tick();
  assert.deepEqual(changed, ['s3'], 'the gone files are told under the new id only');
  assert.deepEqual(m.files('s3', items(), '/w/chat').gone.length, 4);
  m.forget('s3');
  assert.equal(m.size, 0);
});
