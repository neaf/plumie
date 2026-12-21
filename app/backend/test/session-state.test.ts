import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { needsOf, interruptedLast, commandOf, COMMAND_MS } from '../src/session-state.ts';
import type { Thread } from '../src/session-state.ts';
import type { Item } from '../src/transcript-types.ts';

// The derivation is pure: every clock reading comes in as an argument, and nothing here arms a timer
// (publisher.ts arms the flush for a command that reaches COMMAND_MS).
test('session-state: no clock and no timer of its own', () => {
  const src = fs.readFileSync(path.join(import.meta.dirname, '..', 'src', 'session-state.ts'), 'utf8').replace(/\/\/.*$/gm, '');
  for (const word of ['Date.now', 'setTimeout', 'setInterval', 'performance.now']) assert.ok(!src.includes(word), word);
});

test('session-state: the page\'s kind of a request', () => {
  assert.deepEqual(['plan', 'permission', 'question', 'anything'].map(needsOf), ['plan', 'permission', 'question', 'question']);
});

test('session-state: stopped by you is the latest item\'s stop marker, a retitle after it aside', () => {
  const you = (interrupted?: boolean) => ({ id: 'u', k: 'you', text: '', ...(interrupted ? { interrupted } : {}) }) as unknown as Item;
  const title = { id: 't', k: 'title' } as unknown as Item;
  assert.equal(interruptedLast([you(true), title]), true);
  assert.equal(interruptedLast([you(true), you()]), false);
  assert.equal(interruptedLast([]), false);
});

test('session-state: commandOf gives the due time of a younger command and arms nothing', () => {
  const step = { id: 'toolu_x', k: 'tool', name: 'Bash', state: 'running', obj: 'Build', ts: '2026-11-20T10:00:00.000Z' } as unknown as Item;
  const main: Thread = { items: [step], child: () => null };
  const at = Date.parse('2026-11-20T10:00:00.000Z');
  const since = (it: Item) => Date.parse(it.ts as string);
  assert.deepEqual(commandOf(main, since, at + 1000), { command: null, due: at + COMMAND_MS });
  assert.deepEqual(commandOf(main, since, at + COMMAND_MS), { command: { id: 'toolu_x', since: at, obj: 'Build' }, due: null });
});
