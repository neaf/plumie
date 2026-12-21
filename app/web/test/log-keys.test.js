// log-keys.js: the log's block keys, built and read in one place (transcript.js, ui-state.js, find.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { key, EARLIER, STREAM, LIVE, QUEUE, notAnchor, regroups, isYours, itemOf, foundIn, seenAt, splitSeen } from "../js/log-keys.js";

test("an item's block key is its kind and its id; the other blocks have fixed names", () => {
  assert.equal(key.you("u1"), "you:u1");
  assert.equal(key.peer("p1"), "peer:p1");
  assert.equal(key.done(key.ans("q1")), "done:ans:q1", "a turn opened by a card keeps the card's key");
  assert.equal(key.held(2, 14), "held:2:14");
  assert.deepEqual([EARLIER, STREAM, LIVE, QUEUE], ["earlier", "stream", "live", "queue"]);
});

test("find reads the item a whole block holds, a message from another chat's too", () => {
  for (const k of ["you", "bang", "ans", "peer"]) assert.equal(foundIn(key[k]("x1")), "x1", k);
  assert.equal(foundIn("c1"), "c1", "Claude's reply is keyed by its id");
  assert.equal(foundIn(key.run("t1")), "run:t1", "a run of steps holds several items: its rows carry their ids");
  assert.equal(foundIn("report:a1"), "report:a1", "an id with a colon of its own stays whole");
});

test("the anchor and what you saw skip the blocks that are no item", () => {
  for (const k of [EARLIER, STREAM, LIVE, QUEUE, key.day("u1"), key.held(0, 3)]) assert.ok(notAnchor(k), k);
  for (const k of [key.you("u1"), "c1", key.run("t1"), key.peer("p1")]) assert.ok(!notAnchor(k), k);
  assert.deepEqual([EARLIER, key.day("u1"), QUEUE, LIVE].map(regroups), [true, true, true, false]);
  assert.ok(isYours(key.you("u1")) && isYours(key.bang("b1")) && !isYours(key.peer("p1")) && !isYours("c1"));
});

test("a block's item for its time: without the duplicate's #n, then without its kind", () => {
  assert.deepEqual(itemOf("you:u1#2"), ["you:u1", "u1"]);
  assert.deepEqual(itemOf("report:a1"), ["report:a1", "report:a1"]);
  assert.deepEqual(itemOf(key.files("t1")), ["files:t1", "t1"]);
});

test("a seen value in a run's output: its block and how far in", () => {
  assert.equal(seenAt(key.run("t1"), 120), "run:t1@120");
  assert.deepEqual(splitSeen("run:t1@120"), { key: "run:t1", at: 120 });
  assert.deepEqual(splitSeen("c1"), { key: "c1", at: null });
});
