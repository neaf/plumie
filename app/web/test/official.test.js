// official.js (P1.4): the official addresses, pinned
import { test } from "node:test";
import assert from "node:assert/strict";
import { OFFICIAL } from "../js/official.js";

test("official: the install, sign-in and connections pages of the Claude Code docs", () => {
  assert.deepEqual({ ...OFFICIAL }, {
    install: "https://code.claude.com/docs/en/setup",
    signIn: "https://code.claude.com/docs/en/authentication",
    connections: "https://code.claude.com/docs/en/mcp",
  });
  assert.ok(Object.isFrozen(OFFICIAL));
});
