// report-replies.js: which of Claude's messages is its reply to a helper's report (P3.20, decision 55), on invented
// item sequences in the page's shape.
import { test } from "node:test";
import assert from "node:assert/strict";
import { reportReplies, lineCount } from "../js/report-replies.js";

let n = 0;
const at = () => new Date(Date.UTC(2026, 11, 10, 14, 30, n++)).toISOString();
const you = (id, more = {}) => ({ id, k: "you", ts: at(), text: "Go on.", ...more });
const report = agent => ({ id: `report:${agent}`, k: "report", ts: at(), agent, text: "Done, as briefed." });
const step = id => ({ id, k: "tool", name: "Bash", state: "done", ts: at() });
const LONG = "The mock-up is ready.\nOpen prototype/settings.html.\nOne choice is yours: where Sign out sits.";
const said = (id, text = LONG) => ({ id, k: "claude", ts: at(), text });
const state = (r, id) => r.of.get(id)?.state;

test("a line counts per 100 characters, blank lines not at all", () => {
  assert.equal(lineCount("one\n\n  \ntwo"), 2);
  assert.equal(lineCount("x".repeat(250)), 3);
  assert.equal(lineCount(""), 0);
});

test("the reply at once: Claude's message right under the report", () => {
  const r = reportReplies([you("u1"), report("a1"), said("c1")], false);
  assert.deepEqual({ ...r.of.get("report:a1"), ts: undefined }, { state: "replied", id: "c1", ts: undefined });
  assert.deepEqual(r.reports.get("c1").map(x => x.id), ["report:a1"]);
});

test("steps first, then the reply", () => {
  const r = reportReplies([report("a1"), step("t1"), step("t2"), said("c1")], true);
  assert.equal(r.of.get("report:a1").id, "c1");
  assert.equal(state(r, "report:a1"), "replied", "replied even while the turn goes on");
});

test("short notes while Claude works don't count; the long message after them is the reply", () => {
  const items = [report("a1"), said("c1", "Report's in, merging now."), step("t1")];
  assert.equal(state(reportReplies(items, true), "report:a1"), "reading", "still working: no reply yet");
  const r = reportReplies([...items, said("c2", "Merged.\nThe suite passes."), step("t2"), said("c3")], true);
  assert.equal(r.of.get("report:a1").id, "c3");
  assert.ok(!r.reports.has("c1") && !r.reports.has("c2"));
});

test("with no long message, the one that ends the turn is the reply", () => {
  const items = [report("a1"), said("c1", "Merged."), step("t1"), said("c2", "All green.")];
  assert.equal(reportReplies(items, false).of.get("report:a1").id, "c2", "the session idle: its last message");
  assert.equal(reportReplies([...items, you("u2"), said("c3")], false).of.get("report:a1").id, "c2", "your next prompt ends the turn");
});

test("your message between the report and Claude's: it answers you, so the report has no reply", () => {
  const queued = reportReplies([report("a1"), you("u2", { queued: true }), step("t1"), said("c1")], true);
  assert.equal(state(queued, "report:a1"), "none", "taken in from the queue while Claude works");
  assert.ok(!queued.reports.has("c1"), "no line over Claude's message");
  const typed = reportReplies([report("a1"), you("u2"), said("c1")], false);
  assert.equal(state(typed, "report:a1"), "none", "typed as the report came");
  assert.equal(state(reportReplies([report("a1"), said("c1", "On it."), you("u2", { queued: true }), said("c2")], true), "report:a1"), "none", "after a short note too");
});

test("one reply covers two reports that came before it", () => {
  const r = reportReplies([report("a1"), report("a2"), step("t1"), said("c1")], false);
  assert.equal(r.of.get("report:a1").id, "c1");
  assert.equal(r.of.get("report:a2").id, "c1");
  assert.deepEqual(r.reports.get("c1").map(x => x.agent), ["a1", "a2"]);
});

test("a report after the reply waits for its own", () => {
  const r = reportReplies([report("a1"), said("c1"), report("a2"), step("t1")], true);
  assert.equal(r.of.get("report:a1").id, "c1");
  assert.equal(state(r, "report:a2"), "reading");
  assert.deepEqual(r.reports.get("c1").map(x => x.agent), ["a1"]);
});

test("no reply: the turn ended with no message after the report", () => {
  assert.equal(state(reportReplies([report("a1"), step("t1")], false), "report:a1"), "none", "the session idle");
  assert.equal(state(reportReplies([report("a1"), step("t1"), you("u2"), said("c1")], false), "report:a1"), "none", "your next prompt came first");
  assert.equal(state(reportReplies([report("a1"), step("t1")], true), "report:a1"), "reading", "while Claude works it may still come");
});

test("a plan and a reply folded into a waiting line aren't messages", () => {
  const r = reportReplies([report("a1"), said("plan:t9"), { ...said("c1"), folded: true }, said("c2")], false);
  assert.equal(r.of.get("report:a1").id, "c2");
});
