// A chat's queued messages (outbox.ts): landing by uuid, the drop after the turn stopped on the chat's own clock,
// and give-back of the right one of two equal texts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OUTBOX_GRACE_MS, Outbox } from '../src/outbox.ts';
import type { Item } from '../src/transcript-types.ts';

const A = 'aaaaaaaa-0000-4000-8000-00000000000a', B = 'bbbbbbbb-0000-4000-8000-00000000000b';

// A fake clock far from the real one (as the scripted SDK's can be), and timers that fire when the test says.
function setup() {
  let now = 1_000_000, runs = false, at = now, changed = 0;
  const due: { fn: () => void; ms: number; off: boolean }[] = [];
  const box = new Outbox({
    changed: () => { changed++; },
    turnRuns: () => runs,
    turnAt: () => at,
    now: () => now,
    timer: (fn, ms) => { const t = { fn, ms, off: false }; due.push(t); return () => { t.off = true; }; },
  });
  const fire = () => { const live = due.splice(0).filter((t) => !t.off); for (const t of live) t.fn(); return live.map((t) => t.ms); };
  return {
    box, fire,
    set: (o: { now?: number; runs?: boolean; at?: number }) => { now = o.now ?? now; runs = o.runs ?? runs; at = o.at ?? at; },
    changed: () => changed,
    ids: () => box.shown().map((q) => q.id),
  };
}

test('outbox: two equal texts, the one given back by its uuid leaves; one without a uuid goes by its text', () => {
  const { box, ids } = setup();
  box.sent(A, 'same', 0, [], true);
  box.sent(B, 'same', 0, [], true);
  box.sent(A, 'same', 0, [], true); // the same uuid again: kept once
  assert.deepEqual(ids(), [A, B]);
  assert.equal(box.giveBack([{ text: 'same', images: [], uuid: B }]), true);
  assert.deepEqual(ids(), [A], 'the second one left, not the first');
  assert.equal(box.giveBack([{ text: 'same', images: [], uuid: B }]), false, 'gone already');
  assert.equal(box.giveBack([{ text: 'same', images: [] }]), true);
  assert.deepEqual(ids(), []);
});

test('outbox: an unlanded message drops OUTBOX_GRACE_MS after the turn stopped, on the chat\'s clock', () => {
  const t = setup();
  t.set({ runs: true });
  t.box.sent(A, 'queued one', 0, [], true);
  t.set({ runs: false, at: 1_000_000 });
  t.box.statusChanged();
  t.set({ now: 1_000_000 + 1000 }); // a timer that fires early: the grace hasn't passed on the chat's clock
  assert.deepEqual(t.fire(), [OUTBOX_GRACE_MS]);
  assert.deepEqual(t.ids(), [A], 'kept: only 1 s since the turn stopped');
  t.set({ now: 1_000_000 + OUTBOX_GRACE_MS });
  assert.deepEqual(t.fire(), [OUTBOX_GRACE_MS], 'armed again while one waits');
  assert.deepEqual(t.ids(), [], 'dropped after the grace');
});

test('outbox: a message lands by its uuid, shows landed for one flush, then leaves', () => {
  const t = setup();
  t.box.sent(A, 'hello', 0, [], false);
  const item = { k: 'you', id: A, text: 'hello', ts: new Date(1_000_000).toISOString() } as Item;
  t.box.settle([item]);
  assert.deepEqual(t.box.shown().map((q) => q.landed), [A]);
  t.box.settle([]);
  assert.deepEqual(t.ids(), [], 'the next flush drops it');
  const before = t.changed();
  t.fire();
  assert.equal(t.changed(), before + 1, 'the landed timer flushes once');
  t.box.stop();
  t.box.sent(B, 'after', 0, [], true);
  t.set({ runs: false });
  t.box.statusChanged();
  assert.deepEqual(t.fire(), [], 'no timer after stop');
});
