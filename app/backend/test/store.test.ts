import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore, defaultState, ReviewedMarks, REVIEWED_MAX, CLOSED_KEPT, PER_SESSION, capRecord, pruneClosed } from '../src/store.ts';
import { APP } from '../src/identity.ts';
import { fullName } from '../src/own-tools.ts';

const tmp = () => mkdtempSync(join(tmpdir(), 'plumie-store-'));
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

test('defaults when there is no state file', () => {
  const dir = tmp();
  const s = openStore(dir);
  assert.deepEqual(s.state, defaultState());
  assert.equal(s.state.settings.writerModel, 'haiku');
  assert.equal(existsSync(join(dir, 'state.json')), false);
});

test('a partial state file is filled with defaults', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ version: 1, reviewed: ['a1'], settings: { writerModel: 'sonnet' }, layout: 7 }));
  const s = openStore(dir);
  assert.deepEqual(s.state.reviewed, ['a1']);
  assert.equal(s.state.settings.writerModel, 'sonnet');
  assert.deepEqual(s.state.layout, { groups: [], others: [] });
  assert.deepEqual(s.state.open, []);
});

test('the reviewed marks an open-items build kept in `items` come back as reviewed marks; `items` is not written', () => {
  const dir = tmp();
  const items = { carried: ['agent-old'], lists: { 'session:x': { items: [
    { id: 'Y1', kind: 'review', agent: 'agent-done', closed: { how: 'done', at: 1, note: 'marked reviewed', by: 'agent' } },
    { id: 'Y2', kind: 'review', agent: 'agent-open' },
  ] } } };
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ version: 1, reviewed: ['agent-old'], items }));
  const s = openStore(dir);
  assert.deepEqual(s.state.reviewed, ['agent-old', 'agent-done']);
  s.changed();
  s.flush();
  assert.equal('items' in JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')), false);
});

test('an older version\'s sign-in refresh commands load and are dropped', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ version: 1, refresh: { '/work/alpha': 'bin/sign-in' }, refreshCommand: '/work/beta/bin/sign-in' }));
  const s = openStore(dir);
  s.changed();
  s.flush();
  const written = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));
  assert.deepEqual(['refresh' in written, 'refreshCommand' in written], [false, false]);
});

test('an older newSessionCwd setting loads and is dropped (R3.3: New session asks)', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'state.json'), JSON.stringify({ version: 1, settings: { newSessionCwd: '~/work', writerModel: 'haiku' } }));
  const s = openStore(dir).state;
  assert.equal('newSessionCwd' in s.settings, false);
  assert.equal(s.settings.writerModel, 'haiku');
});

test('a corrupt state file is kept aside, not overwritten', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'state.json'), '{not json');
  const s = openStore(dir);
  assert.deepEqual(s.state, defaultState());
  assert.ok(readdirSync(dir).some((f) => f.startsWith('state.json.bad-')));
});

test('a state file that cannot be read fails the start with a log line, and stays where it is', () => {
  const dir = tmp();
  mkdirSync(join(dir, 'state.json')); // reads give EISDIR, as EACCES or EMFILE would give an error of their own
  const logged: [string, unknown][] = [];
  assert.throws(() => openStore(dir, { log: (ev, f) => logged.push([ev, f]) }), /state\.json could not be read \(EISDIR\)/);
  assert.deepEqual(logged, [['store.unreadable', { code: 'EISDIR' }]]);
  assert.deepEqual(readdirSync(dir), ['state.json'], 'nothing set aside');
});

// on a fake clock (setTimeout and Date): a loaded machine's late timer can't pass the interval for it
test('writes atomically, debounced, and reloads', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const dir = tmp();
  const s = openStore(dir, { minIntervalMs: 50 });
  s.state.reviewed.push('r1');
  s.changed();
  s.state.reviewed.push('r2');
  s.changed();
  assert.equal(existsSync(join(dir, 'state.json')), false, 'not written synchronously');
  t.mock.timers.tick(0);
  const first = JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'));
  assert.deepEqual(first.reviewed, ['r1', 'r2']);
  // A second change within the interval waits for it.
  s.state.reviewed.push('r3');
  s.changed();
  t.mock.timers.tick(49);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).reviewed, ['r1', 'r2']);
  t.mock.timers.tick(1);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).reviewed, ['r1', 'r2', 'r3']);
  // No temp file is left behind.
  assert.deepEqual(readdirSync(dir), ['state.json']);
  assert.deepEqual(openStore(dir).state.reviewed, ['r1', 'r2', 'r3']);
});

test('flush writes at once', () => {
  const dir = tmp();
  const s = openStore(dir);
  s.state.settings.writerModel = 'opus';
  s.changed();
  s.flush();
  assert.equal(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).settings.writerModel, 'opus');
});

test('a failed write keeps the state dirty and is tried again; the file is 0600', async () => {
  const dir = tmp();
  const lines: string[] = [];
  const s = openStore(dir, { minIntervalMs: 30, log: (e, f) => lines.push(`${e} ${f?.code ?? ''}`.trim()) });
  const blocker = join(dir, `state.json.tmp-${process.pid}`);
  mkdirSync(blocker); // the temp file can't be written while a folder holds its name
  s.state.settings.writerModel = 'opus';
  s.changed();
  s.flush();
  assert.equal(existsSync(join(dir, 'state.json')), false);
  await wait(80);
  assert.deepEqual(lines, ['store.new', 'store.writeFailed EISDIR'], 'logged once, though tried again');
  rmSync(blocker, { recursive: true });
  await wait(80);
  assert.equal(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).settings.writerModel, 'opus', 'written on a retry, no change needed');
  assert.equal(lines.at(-1), 'store.writeOk');
  assert.equal(statSync(join(dir, 'state.json')).mode & 0o777, 0o600);
  mkdirSync(blocker);
  s.state.settings.writerModel = 'sonnet';
  s.changed();
  s.close(); // a stop's last write fails: nothing stays armed to hold the process
  rmSync(blocker, { recursive: true });
  await wait(80);
  assert.equal(JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')).settings.writerModel, 'opus');
});

test('every map entry is checked on load; a wrong one is dropped', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'state.json'), JSON.stringify({
    version: 1,
    models: { a: { model: 'opus', effort: 'high' }, b: { model: 'sonnet', effort: null }, c: { model: 3 }, d: 'opus', e: { model: 'haiku', effort: 7 } },
    rules: { a: ['Bash(ls:*)'], b: ['x', 2], c: 'x' },
    answers: { t1: 'Yes', t2: { no: 1 } },
    plans: { t1: 'The plan', t2: null },
    status: { a: { status: 'idle', at: 5 }, b: { status: 'busy' }, c: { status: 1, at: 5 }, d: null },
    ended: { a: 5, b: '5', c: Infinity },
    endedFailed: { a: true, b: 'yes' },
    written: {
      a: { title: 'Ship it', now: 'Waiting', at: 9, history: [{ title: 'Ship', at: 1 }, { title: 2, at: 2 }] },
      b: { title: 'No time' }, c: { at: 3, title: 4 }, d: { at: 4, history: 'x' },
    },
    reviewed: Array.from({ length: REVIEWED_MAX + 5 }, (_, i) => `agent-${i}`),
  }));
  const st = openStore(dir).state;
  assert.deepEqual(st.models, { a: { model: 'opus', effort: 'high' }, b: { model: 'sonnet', effort: null }, e: { model: 'haiku' } });
  assert.deepEqual(st.rules, { a: ['Bash(ls:*)'] });
  assert.deepEqual(st.answers, { t1: 'Yes' });
  assert.deepEqual(st.plans, { t1: 'The plan' });
  assert.deepEqual(st.status, { a: { status: 'idle', at: 5 } });
  assert.deepEqual(st.ended, { a: 5 });
  assert.deepEqual(st.endedFailed, { a: true });
  assert.deepEqual(st.written, {
    a: { at: 9, title: 'Ship it', now: 'Waiting', history: [{ title: 'Ship', at: 1 }] },
    c: { at: 3 }, d: { at: 4, history: [] },
  });
  // reviewed marks: the newest REVIEWED_MAX kept
  assert.equal(st.reviewed.length, REVIEWED_MAX);
  assert.equal(st.reviewed[0], 'agent-5');
  assert.equal(st.reviewed.at(-1), `agent-${REVIEWED_MAX + 4}`);
});

test('a state.json written under the predecessor\'s name: its own-tool rules and its own-rule choice load under today\'s', () => {
  const dir = tmp();
  const decision = (choice: string, more: object = {}) => ({ choice, ours: 'Use plain words.', theirs: 'Be terse.', scope: 'user', at: 5, ...more });
  writeFileSync(join(dir, 'state.json'), JSON.stringify({
    version: 1,
    rules: { a: ['mcp__synopia__start_session', 'mcp__plumie__start_session', 'mcp__synopia__wake_session', 'mcp__calendar__list', 'Bash(ls:*)'] },
    harness: { decisions: { k1: decision('synopia'), k2: decision('plumie'), k3: decision('mine'), k4: decision('merged', { text: 'Plain and short.' }), k5: decision('other') } },
  }));
  const st = openStore(dir).state;
  assert.deepEqual(st.rules, { a: [fullName('start_session'), fullName('wake_session'), 'mcp__calendar__list', 'Bash(ls:*)'] }, 'one rule per tool, a connection\'s and the CLI\'s as they are');
  assert.deepEqual(Object.fromEntries(Object.entries(st.harness.decisions).map(([k, d]) => [k, d.choice])), { k1: APP.id, k2: APP.id, k3: 'mine', k4: 'merged' });
  assert.equal(st.harness.decisions.k4.text, 'Plain and short.');
});

test('written compact: one line, no indent', () => {
  const dir = tmp();
  const s = openStore(dir);
  s.state.reviewed.push('r1');
  s.changed();
  s.flush();
  const text = readFileSync(join(dir, 'state.json'), 'utf8');
  assert.equal(text.split('\n').length, 2, 'one line and the final newline');
  assert.deepEqual(JSON.parse(text).reviewed, ['r1']);
});

test('capRecord: the newest kept, a key set again moves last, the oldest go past the cap', () => {
  const rec: Record<string, string> = { t0: 'a', t1: 'b' };
  for (let i = 2; i < 6; i++) capRecord(rec, `t${i}`, String(i), 4);
  assert.deepEqual(Object.keys(rec), ['t2', 't3', 't4', 't5']);
  capRecord(rec, 't3', 'again', 4);
  capRecord(rec, 't6', '6', 4);
  assert.deepEqual(rec, { t4: '4', t5: '5', t3: 'again', t6: '6' });
});

test('pruneClosed: the newest CLOSED_KEPT closed chats stay; the rest, and ids neither open nor drafts, go', () => {
  const st = defaultState();
  for (let i = 0; i < CLOSED_KEPT + 2; i++) {
    const id = `c${i}`;
    st.open.push({ id, cwd: '/w', openedAt: 0, closedAt: CLOSED_KEPT + 2 - i }); // c0 closed last
    for (const k of PER_SESSION) (st[k] as Record<string, unknown>)[id] = k === 'status' ? { status: 'idle', at: 1 } : 1;
  }
  st.open.push({ id: 'open1', cwd: '/w', openedAt: 0, closedAt: null });
  st.drafts.push({ id: 'new-d', cwd: '/w', newFolderIn: '', openedAt: 0 });
  st.written['open1'] = { at: 1 };
  st.written['new-d'] = { at: 1 };
  st.written['new-live'] = { at: 1 };
  st.written['new-gone'] = { at: 1 };
  assert.equal(pruneClosed(st, (id) => id === 'new-live'), true);
  assert.equal(st.open.length, CLOSED_KEPT + 1);
  assert.equal(st.open.some((e) => e.id === `c${CLOSED_KEPT + 1}`), false, 'the one closed first goes');
  for (const k of PER_SESSION) assert.equal(`c${CLOSED_KEPT}` in st[k], false, k);
  assert.deepEqual(['open1', 'new-d', 'new-live', 'new-gone', 'c0'].map((id) => id in st.written), [true, true, true, false, true]);
  assert.equal(pruneClosed(st, (id) => id === 'new-live'), false, 'nothing more');
});

// One writer per state.json section (docs/architecture.md, "State ownership"): an assignment to an entry, or a
// delete of one, appears only in its owner's files. store.ts loads, moves and prunes them all.
test('ownership: each per-session section of state.json is written by its owner only', () => {
  const src = join(import.meta.dirname, '..', 'src');
  const owners: Record<string, string[]> = {
    written: ['writer.ts'], peers: ['sessions.ts'], wake: ['sessions.ts'], status: ['session.ts'], ended: ['session.ts'],
    endedFailed: ['session.ts'], models: ['chat-settings.ts'], rules: ['cards.ts'], answers: ['cards.ts'], plans: ['cards.ts'],
    ui: ['ui-state.ts'], layout: ['layout.ts'], harness: ['assess.ts'],
  };
  const files = readdirSync(src).filter((f) => f.endsWith('.ts') && f !== 'store.ts');
  for (const [field, own] of Object.entries(owners)) {
    // `….written[x] = …`, `delete ….written[x]`, `….wake = …`, `….written.x = …`, but not a comparison
    const write = new RegExp(`(delete\\s+[\\w.]*\\b(state|st)\\.${field}\\b|\\b(state|st)\\.${field}(\\[[^\\]]+\\]|\\.\\w+)?\\s*=(?!=))`);
    const writers = files.filter((f) => readFileSync(join(src, f), 'utf8').split('\n').some((l) => !l.trim().startsWith('//') && write.test(l)));
    assert.deepEqual(writers.filter((f) => !own.includes(f)), [], `${field}: written outside ${own.join(', ')}`);
  }
});

test('reviewed marks: a new mark past REVIEWED_MAX drops the oldest', () => {
  const s = openStore(tmp(), { minIntervalMs: 0 });
  const marks = new ReviewedMarks(s);
  for (let i = 0; i < REVIEWED_MAX; i++) marks.mark(`a${i}`);
  assert.equal(marks.mark('a5'), false, 'marked already');
  assert.equal(marks.mark('new'), true);
  assert.equal(s.state.reviewed.length, REVIEWED_MAX);
  assert.equal(marks.has('a0'), false);
  assert.equal(marks.has('a1'), true);
  assert.equal(marks.has('new'), true);
  s.close();
});
