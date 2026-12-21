// The page's state per chat outside the store (state.js perChat): it follows a new chat's real id and goes when the
// chat closes. A key of one chat is its id, or the id then "|" or ":" and more; another chat's keys, one whose id
// starts the same included, stay as they are.
import { test } from "node:test";
import assert from "node:assert/strict";
import { perChat, rekeyChat, dropChat, rekeyIn, dropIn } from "../js/state.js";

const A = "new-1", B = "new-12";

test("rekeyIn moves a chat's keys in a Map, a Set and an object, and no other chat's", () => {
  const m = new Map([[A, 1], [`${A}|x`, 2], [B, 3], [`${B}|x`, 4]]);
  const s = new Set([`${A}|v|step`, `${B}|v|step`, "other"]);
  const o = { [`${A}:r1`]: { qi: 1 }, [`${B}:r1`]: { qi: 2 } };
  rekeyIn(m, A, "real"); rekeyIn(s, A, "real"); rekeyIn(o, A, "real");
  assert.deepEqual([...m].sort(), [["new-12", 3], ["new-12|x", 4], ["real", 1], ["real|x", 2]]);
  assert.deepEqual([...s].sort(), ["new-12|v|step", "other", "real|v|step"]);
  assert.deepEqual(o, { "real:r1": { qi: 1 }, "new-12:r1": { qi: 2 } });
});

test("dropIn removes a chat's keys, and hands each value over first", () => {
  const m = new Map([[`${A}|a`, "t1"], [`${A}|b`, "t2"], [B, "t3"]]), seen = [];
  dropIn(m, A, v => seen.push(v));
  assert.deepEqual([...m.keys()], [B]);
  assert.deepEqual(seen, ["t1", "t2"]);
  const o = { [A]: 1, [`${B}:r`]: 2 }; dropIn(o, A);
  assert.deepEqual(o, { [`${B}:r`]: 2 });
});

test("rekeyChat and dropChat reach every module that registered", () => {
  const calls = [];
  perChat({ rekey: (f, t) => calls.push(["rekey", f, t]), drop: sid => calls.push(["drop", sid]) });
  perChat({ drop: sid => calls.push(["drop2", sid]) }); // a module may keep nothing to move
  rekeyChat(A, "real"); dropChat("real");
  assert.deepEqual(calls, [["rekey", A, "real"], ["drop", "real"], ["drop2", "real"]]);
});
