// diag-copy.js (P7.9): "Copy what happened" words the backend's events (events.ts) and the page's own lines
import "./stub-dom.js";
import { test } from "node:test";
import assert from "node:assert/strict";
const { diagText, HOW } = await import("../js/diag-copy.js");

test("diag text: versions, the hint, every line oldest first with its folder's name and raw error", () => {
  const at = h => new Date(2026, 0, 2, h, 0, 0).getTime();
  const text = diagText({ app: "0.3.0", claude: "2.7.1", os: "15.2", events: [
    { at: at(14), folder: "Holiday photos", kind: "signedout", raw: "authentication_failed" },
    { at: at(13), folder: "Garden party", kind: "mcp", name: "Calendar", status: "failed", raw: "connection closed (code -32000)" },
    { at: at(15), folder: "Garden party", kind: "mcp", name: "Docs", action: "login", fail: "timeout", raw: null },
    { at: at(16), folder: "", kind: "claude", found: false },
  ] }, [{ at: at(13) + 1000, folder: "Garden party", what: "step looked in Calendar (list events), failed" }]);
  assert.equal(text, [
    "Plumie 0.3.0, Claude Code 2.7.1, macOS 15.2", HOW,
    '13:00:00 folder "Garden party": connection Calendar not working', "  raw: connection closed (code -32000)",
    '13:00:01 folder "Garden party": step looked in Calendar (list events), failed',
    '14:00:00 folder "Holiday photos": message not answered, signed out of Claude', "  raw: authentication_failed",
    '15:00:00 folder "Garden party": connection Docs: couldn\'t sign in to (the sign-in didn\'t finish in time)',
    "16:00:00 Claude Code not found",
  ].join("\n") + "\n");
});

test("diag text: Claude Code missing in the head line", () => {
  assert.match(diagText({ app: "1", claude: null, os: null, events: [] }), /^Plumie 1, Claude Code not found\n/);
});
