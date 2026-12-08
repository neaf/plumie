// Task output (R7.2): byte windows of a shell's output file in whole lines and whole characters, and a
// monitor's events cut the same way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readOutput, outputTail, outputBefore, outputSize, eventTail, eventsFrom, eventsBefore, findTaskFile, OUTPUT_WINDOW, EVENT_WINDOW } from '../src/task-output.ts';

const tmp = (body: string | Buffer) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'synopia-task-output-')), 'b1.output');
  fs.writeFileSync(f, body);
  return f;
};

test('a short file reads whole; a gone one is null and size -1', async () => {
  const f = tmp('one\ntwo\n');
  assert.deepEqual(await outputTail(f), { text: 'one\ntwo\n', from: 0, to: 8, total: 8 });
  assert.equal(await outputTail(f + '.gone'), null);
  assert.equal(await outputSize(f + '.gone'), -1);
});

test('a long file: the last window in whole lines, then the window before it, down to the start', async () => {
  const lines = Array.from({ length: 20000 }, (_, i) => `line ${i}`).join('\n') + '\n';
  const f = tmp(lines), size = Buffer.byteLength(lines);
  const tail = await outputTail(f);
  assert.ok(tail && tail.to === size && tail.total === size && size - tail.from <= OUTPUT_WINDOW);
  assert.match(tail.text, /^line \d+\n/, 'starts on a whole line');
  assert.equal(lines.slice(tail.from), tail.text);
  let before = tail.from, pages = 0, text = tail.text;
  while (before > 0) {
    const p = await outputBefore(f, before);
    assert.ok(p && p.to === before);
    text = p.text + text; before = p.from; pages++;
  }
  assert.equal(text, lines, 'the pages join into the whole file');
  assert.ok(pages >= 2);
  const again = await outputTail(f, lines.indexOf('line 100\n'));
  assert.equal(again?.from, lines.indexOf('line 100\n'), 'from a line start the page had loaded: kept as is');
});

test('a character cut at the end waits for the next read', async () => {
  const f = tmp(Buffer.concat([Buffer.from('ok '), Buffer.from('é').subarray(0, 1)]));
  assert.deepEqual(await readOutput(f, 0, 10), { text: 'ok ', from: 0, to: 3, total: 4 });
  fs.appendFileSync(f, Buffer.from('é').subarray(1));
  assert.deepEqual(await readOutput(f, 3, 10), { text: 'é', from: 3, to: 5, total: 5 });
});

test('monitor events: the last window, what came since, the window before', () => {
  const events = Array.from({ length: EVENT_WINDOW + 20 }, (_, n) => ({ n, ts: null, text: `e${n}` }));
  const tail = eventTail(events);
  assert.deepEqual([tail.from, tail.to, tail.total], [20, EVENT_WINDOW + 20, EVENT_WINDOW + 20]);
  assert.equal(tail.text.split('\n')[0], 'e20');
  assert.deepEqual(eventsFrom(events, EVENT_WINDOW + 18), { text: `e${EVENT_WINDOW + 18}\ne${EVENT_WINDOW + 19}`, from: EVENT_WINDOW + 18, to: EVENT_WINDOW + 20, total: EVENT_WINDOW + 20 });
  const before = eventsBefore(events, 20);
  assert.deepEqual([before.from, before.to, before.text.split('\n').length], [0, 20, 20]);
  assert.deepEqual(eventTail([], null), { text: '', from: 0, to: 0, total: 0 });
  assert.equal(eventTail(events, 5).from, 5, 'from an earlier event the page had loaded');
});

test("a running shell's output file, found by its session and task id under any project folder (decision 41)", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'plumie-tasks-'));
  const sid = 'aaaaaaaa-0000-4000-8000-00000000f00d', other = 'bbbbbbbb-0000-4000-8000-000000000000';
  fs.mkdirSync(path.join(root, '-tmp-other', other, 'tasks'), { recursive: true });
  fs.mkdirSync(path.join(root, '-tmp-demo', sid, 'tasks'), { recursive: true });
  const file = path.join(root, '-tmp-demo', sid, 'tasks', 'bx1y2z.output');
  fs.writeFileSync(file, 'line 1\n');
  assert.equal(await findTaskFile(sid, 'bx1y2z', root), file);
  assert.equal(await findTaskFile(sid, 'bnope', root), null, 'no such task');
  assert.equal(await findTaskFile(other, 'bx1y2z', root), null, "another session's folder");
  assert.equal(await findTaskFile(sid, '../bx1y2z', root), null, 'an id that is no task id reads nothing');
  assert.equal(await findTaskFile(sid, 'bx1y2z', path.join(root, 'gone')), null, 'no root');
  fs.rmSync(file); // the CLI removes it when the command ends
  assert.equal(await findTaskFile(sid, 'bx1y2z', root), null);
});
