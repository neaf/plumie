// A run's terminal (terms.ts): the kept raw stream and its frames are bounded and cut clean, and only a run with
// a pty sets the size the next run starts with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Terms, RAW_KEEP, TERM_FRAME_MAX, DEFAULT_SIZE } from '../src/terms.ts';
import type { TermPart } from '../src/terms.ts';

const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));
// a raw stream of colour escapes, a link (OSC 8) and emoji, so a careless cut lands inside one
const LINE = '\x1b[38;5;208m😀 orange\x1b[0m \x1b]8;;https://example.test/x\x07link\x1b]8;;\x07\r\n';
// where in LINE a token starts (an escape sequence, a character): the only places a cut may start
const STARTS = new Set([...LINE.matchAll(/\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07]*\x07|[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S]/g)].map((m) => m.index));
const onBoundary = (at: number, what: string) => assert.ok(STARTS.has(at % LINE.length), `${what} starts inside a token, at ${at % LINE.length} of the line`);

test('terms: the kept stream is cut to its last part on a character and escape boundary', () => {
  const terms = new Terms({ tickMs: 1000 });
  for (let shift = 0; shift < LINE.length; shift++) {
    const t = terms.open(`k${shift}`, null);
    t.push(LINE.repeat(Math.ceil((RAW_KEEP * 1.3) / LINE.length)).slice(shift));
    const s = t.snapshot();
    assert.ok(s.data.length <= RAW_KEEP * 1.25 && s.data.length >= RAW_KEEP - LINE.length, `kept ${s.data.length}`);
    assert.equal(s.to - s.from, s.data.length);
    onBoundary(s.from + shift, `the kept part after a shift of ${shift}`);
    t.end();
  }
});

test('terms: a run that writes more in a tick than a frame holds gives one frame of its last part, as a gap', async () => {
  const terms = new Terms({ tickMs: 20 });
  const parts: TermPart[] = [];
  terms.onPart((p) => parts.push(p));
  const t = terms.open('g1', { write: () => {}, resize: () => {} });
  const chunk = LINE.repeat(Math.ceil(65_536 / LINE.length));
  for (let i = 0; i < 40; i++) t.push(chunk); // about 2.6 MB in one tick
  await settle(60);
  assert.equal(parts.length, 1);
  assert.equal(parts[0].gap, true);
  assert.ok(parts[0].data.length <= TERM_FRAME_MAX);
  assert.equal(parts[0].to, 40 * chunk.length);
  assert.equal(parts[0].to - parts[0].from, parts[0].data.length);
  onBoundary(parts[0].from, 'the frame');
  t.push('more');
  await settle(60);
  assert.deepEqual(parts.slice(1).map((p) => [p.data, p.gap ?? false]), [['more', false]], 'a tick that holds what came is no gap');
  t.end();
});

test('terms: resizing a read-only view leaves the size the next run starts with', () => {
  const terms = new Terms();
  const sizes: number[][] = [];
  terms.open('ro', null);
  assert.equal(terms.resize('ro', 200, 60), false);
  assert.deepEqual(terms.size, DEFAULT_SIZE, 'a view without a pty sets no size');
  terms.open('pty', { write: () => {}, resize: (c, r) => sizes.push([c, r]) });
  assert.equal(terms.resize('pty', 120, 40), true);
  assert.deepEqual(terms.size, { cols: 120, rows: 40 });
  assert.deepEqual(sizes, [[120, 40]]);
  assert.equal(terms.resize('ro', 30, 10), false);
  assert.deepEqual(terms.size, { cols: 120, rows: 40 });
});
