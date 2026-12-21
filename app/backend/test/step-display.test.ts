// How a step reads (step-display.ts): previews, cuts that keep whole characters, diff lines capped in bytes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clip, cutAt, cutBytes, inputOf, patchOf, previewOf, toolLine, MAX_DIFF_LINE_BYTES } from '../src/step-display.ts';

test('previewOf: 20 lines, 4 KB at most, the count of all lines', () => {
  assert.deepEqual(previewOf(''), { text: '', lines: 0, cut: false });
  assert.deepEqual(previewOf('one\ntwo\n'), { text: 'one\ntwo', lines: 2, cut: false });
  const lines = Array.from({ length: 25 }, (_, i) => `l${i}`);
  assert.deepEqual(previewOf(lines.join('\n')), { text: lines.slice(0, 20).join('\n'), lines: 25, cut: true });
  assert.deepEqual(previewOf(lines.slice(0, 20).join('\n')), { text: lines.slice(0, 20).join('\n'), lines: 20, cut: false });
  const wide = previewOf('é'.repeat(3000)); // 6000 bytes on one line
  assert.equal(wide.cut, true);
  assert.equal(wide.text, 'é'.repeat(2048), 'cut at a character, not inside one');
  assert.equal(wide.lines, 1);
});

test('previewOf keeps a replacement character the text itself ends with', () => {
  const text = 'a'.repeat(4093) + '�' + 'tail'; // the U+FFFD's 3 bytes end exactly at 4096
  assert.deepEqual(previewOf(text), { text: 'a'.repeat(4093) + '�', lines: 1, cut: true });
});

test('cutAt and clip never leave half of a surrogate pair', () => {
  assert.equal(cutAt('ab😀c', 3), 'ab', 'the emoji would be cut in two: it goes whole');
  assert.equal(cutAt('ab😀c', 4), 'ab😀');
  assert.equal(cutAt('short', 10), 'short');
  assert.equal(clip('short'), 'short');
  assert.equal(clip('x'.repeat(5) + '😀', 6), 'xxxxx\n\n[cut: message continues]');
  assert.equal(cutBytes('aé', 2), 'a', 'a byte cut backs off to the start of the character');
  assert.equal(cutBytes('aé', 3), 'aé');
});

test('toolLine and inputOf cut on whole characters', () => {
  assert.deepEqual(toolLine('Bash', { command: 'x'.repeat(119) + '😀' }, '/h'), ['Ran', 'x'.repeat(119)]);
  assert.equal(inputOf('Grep', { pattern: 'p'.repeat(299) + '😀' }), `pattern: ${'p'.repeat(299)}…`);
});

test('a diff line is kept to MAX_DIFF_LINE_BYTES, its counts whole', () => {
  const long = '+' + 'é'.repeat(5000); // one minified line, 10,001 bytes
  const p = patchOf({ filePath: '/w/a.min.js', created: true, hunks: [{ oldStart: 0, newStart: 1, lines: [long, '+short'] }] }, '/h');
  const [first, second] = p.hunks[0].lines;
  assert.ok(Buffer.byteLength(first) <= MAX_DIFF_LINE_BYTES + 3, `${Buffer.byteLength(first)} bytes`);
  assert.ok(first.startsWith('+é') && first.endsWith('…'));
  assert.ok(!first.includes('�'), 'no half character');
  assert.equal(second, '+short');
  assert.deepEqual([p.add, p.del, p.cut], [2, 0, false], 'the counts are the whole diff; only the line is cut');
});
