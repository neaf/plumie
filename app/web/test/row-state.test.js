// A row's status word and mark (row-state.js, Plumie P8.2) from the backend's session state (status.ts sessionState):
// Waiting for Claude follows what runs in the background, not the writer's answer nor a scheduled task.
import "./stub-dom.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { rowState } from "../js/row-state.js";

// a finished turn as sessionState gives it, with `over` on top; one shown message so the chat isn't empty
const idle = { status: "idle", since: Date.now() - 60_000, detail: {}, light: "amber", tone: "amber", word: "Your turn", mark: "stopped", command: null, background: 0, resting: false, stopped: false, needsYou: null, review: 0, ready: 0, driven: true };
const chat = over => ({ id: "row-state-test", title: "A chat", items: [{ k: "you", id: "u1", text: "hello" }], state: { ...idle, ...over } });
const row = over => (({ word, mark, tone }) => ({ word, mark, tone }))(rowState(chat(over)));
const WAITING = { word: "Waiting for Claude", mark: "s_agent", tone: "grey" };

test("a helper running after the turn ended is Waiting for Claude, before the writer answers or when it says no", () => {
  assert.deepEqual(row({ background: 1 }), WAITING);
  assert.equal(rowState(chat({ background: 1 })).text, "Waiting for Claude"); // no age
  assert.deepEqual(row({ background: 2, resting: false, word: "Your turn" }), WAITING);
  assert.deepEqual(row({ background: 1, resting: true, word: "Waiting", tone: "grey", mark: "s_agent" }), WAITING);
});

// a finished turn shows no word, no age and an empty mark box (P8.2, 2026-12-04: "Completely remove your turn indicator")
const QUIET = { word: "", mark: null, tone: "grey" };

test("the last helper ending leaves no word, no age and no mark", () => {
  assert.deepEqual(row({ background: 0 }), QUIET);
  assert.equal(rowState(chat({ background: 0 })).text, "");
  // a report Claude hasn't read yet (Synopia's "Idle") shows no word either
  assert.deepEqual(row({ background: 0, resting: true, word: "Idle" }), QUIET);
});

test("a scheduled task alone is not Waiting for Claude, whatever the writer says", () => {
  assert.deepEqual(row({ background: 0, resting: true, word: "Waiting", tone: "grey", mark: "s_agent" }), QUIET);
});

test("a stopped turn keeps its word, its age and the grey square", () => {
  const r = rowState(chat({ status: "stopped", stopped: true }));
  assert.equal(r.word, "Stopped");
  assert.equal(r.mark, "stopped");
  assert.match(r.text, /^Stopped, /);
});

test("a running turn, a stop, a failure and an ask keep their own words while helpers run", () => {
  assert.equal(row({ status: "busy", light: "green", background: 1 }).word, "Working");
  assert.equal(row({ status: "stopped", stopped: true, background: 1 }).word, "Stopped");
  assert.equal(row({ status: "failed", background: 1 }).word, "Failed");
  assert.equal(row({ status: "waiting", light: "red", needsYou: "permission", background: 1 }).word, "Needs you");
});
