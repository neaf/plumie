// A row's status word and mark (row-state.js, R8.2, Plumie P8.2, decision 30) from the backend's session state
// (status.ts sessionState): Synopia's state, mark and details, in Plumie's words; Synopia's "Your turn" and "Idle" show
// Synopia's mark and no word (decision 27).
import "./stub-dom.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { rowState } from "../js/row-state.js";

// a finished turn as sessionState gives it, with `over` on top; one shown message so the chat isn't empty
const idle = { status: "idle", since: Date.now() - 60_000, detail: {}, light: "amber", tone: "amber", word: "Your turn", mark: "stopped", command: null, background: 0, resting: false, stopped: false, needsYou: null, review: 0, ready: 0, driven: true };
const chat = over => ({ id: "row-state-test", title: "A chat", items: [{ k: "you", id: "u1", text: "hello" }], state: { ...idle, ...over } });
const row = over => (({ word, mark, tone }) => ({ word, mark, tone }))(rowState(chat(over)));
const text = over => rowState(chat(over)).text.replace(/<[^>]+>/g, "");
const WAITING = { word: "Waiting for Claude", mark: "s_agent", tone: "grey" };
// a finished turn shows no word and no age, with Synopia's still mark (P8.2, decision 27, 2026-12-04: "I lost idle
// status indicators"): the grey square, or the still agent ring while a report waits
const QUIET = { word: "", mark: "stopped", tone: "amber" };
const QUIET_RING = { word: "", mark: "s_agent", tone: "grey" };

test("a helper running after the turn ended is Waiting for Claude, before the writer answers or when it says no", () => {
  assert.deepEqual(row({ background: 1 }), WAITING);
  assert.equal(text({ background: 1 }), "Waiting for Claude"); // no age
  assert.deepEqual(row({ background: 2, resting: false, word: "Your turn" }), WAITING);
  assert.deepEqual(row({ background: 1, resting: true, word: "Waiting", tone: "grey", mark: "s_agent" }), WAITING);
});

test("a scheduled task alone is not Waiting for Claude, whatever the writer says", () => {
  assert.deepEqual(row({ background: 0, resting: true, word: "Waiting", tone: "grey", mark: "s_agent" }), QUIET_RING);
});

test("Synopia's Your turn and Idle show Synopia's still mark, no word and no age", () => {
  assert.deepEqual(row({}), QUIET);
  assert.equal(text({}), "");
  // a report Claude hasn't read yet
  assert.deepEqual(row({ resting: true, word: "Idle", tone: "grey", mark: "s_agent" }), QUIET_RING);
});

test("an empty chat has no mark (it has no row)", () => {
  assert.equal(rowState({ id: "new-1", title: "", items: [], total: 0, state: { ...idle } }).mark, null);
});

test("a running turn has Synopia's mark and details in Plumie's words", () => {
  const busy = { status: "busy", light: "green", tone: "green", word: "Thinking", mark: "work" };
  assert.deepEqual(row(busy), { word: "Thinking", mark: "work", tone: "green" });
  assert.equal(row({ ...busy, background: 1 }).word, "Thinking"); // a running turn keeps its word while helpers run
  assert.equal(text({ ...busy, detail: { queued: 2 } }), "Thinking, 2 queued");
  const cmd = { ...busy, word: "Running a command", mark: "k_shell", command: { id: "t1", since: Date.now() - 134_000, obj: "Run the tests" } };
  assert.deepEqual(row(cmd), { word: "Running a command", mark: "k_shell", tone: "green" });
  assert.match(text({ ...cmd, detail: { queued: 1 } }), /^Running a command, 2m 1\ds, 1 queued$/);
  assert.deepEqual(row({ status: "compacting", light: "green", tone: "green", word: "Compacting", mark: "compact" }), { word: "Tidying up a long chat", mark: "compact", tone: "green" });
  const retry = { status: "retrying", light: "green", tone: "amber", word: "Retrying, attempt 4 of 10", mark: "ratelimit", detail: { retry: { attempt: 4, max: 10, at: Date.now() + 3_000, text: "" } } };
  assert.deepEqual(row(retry), { word: "Trying again (4 of 10)", mark: "ratelimit", tone: "amber" });
  assert.match(text(retry), /^Trying again \(4 of 10\) in \ds$/);
  assert.match(text({ status: "stale", light: "green", tone: "grey", word: "No updates", mark: "stale", since: Date.now() - 16 * 60_000 }), /^No sign of progress for 16/);
});

test("a stop, a failure and an ask keep their own words and ages", () => {
  assert.deepEqual(row({ status: "stopped", stopped: true, word: "Stopped", mark: "stopped" }), { word: "Stopped", mark: "stopped", tone: "amber" });
  assert.match(text({ status: "stopped", stopped: true }), /^Stopped, /);
  assert.equal(row({ status: "failed", word: "Failed", mark: "failed", background: 1 }).word, "Failed");
  assert.deepEqual(row({ status: "waiting", light: "red", tone: "red", word: "Needs you", mark: "pause", needsYou: "permission" }), { word: "Needs you", mark: "pause", tone: "red" });
  assert.deepEqual(row({ status: "signedout", light: "red", tone: "red", needsYou: "signin", mark: "pause" }), { word: "Signed out", mark: "pause", tone: "red" });
});
