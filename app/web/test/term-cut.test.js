// Where a terminal's raw stream is cut (raw-cut.js), for the backend's kept stream and frames and the page's
// stream: never inside a character or an escape sequence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cutStart, keepLast } from "../js/raw-cut.js";

test("a stream that fits is kept whole", () => {
  assert.equal(cutStart("abc", 3), 0);
  assert.equal(keepLast("abc", 10), "abc");
});

test("a cut inside an escape sequence moves past its end", () => {
  const s = "xx\x1b[38;5;208mcolour";
  for (let keep = "colour".length + 1; keep < s.length - 2; keep++) assert.equal(keepLast(s, keep), "colour", `keep ${keep}`);
  assert.equal(keepLast("ab\x1b]0;a title\x07rest", 10), "rest", "an OSC ended by BEL");
  assert.equal(keepLast("ab\x1b]8;;https://x.test\x1b\\link", 8), "link", "an OSC ended by ESC \\");
  assert.equal(keepLast("ab\x1bMline", 5), "line", "ESC and one byte");
  assert.equal(keepLast("ab\x1b[31mred", 8), "\x1b[31mred", "a cut on the ESC itself stays");
});

test("a cut inside a character moves past it", () => {
  assert.equal(keepLast("a😀b", 2), "b");
  assert.equal(keepLast("a😀b", 3), "😀b");
});

test("a sequence the stream hasn't ended yet is kept from its start, so what comes ends it", () => {
  assert.equal(keepLast("abcdef\x1b[38;5", 3), "\x1b[38;5");
  assert.equal(keepLast("abcdef\x1b]0;tit", 2), "\x1b]0;tit");
});

test("a malformed sequence doesn't hold the cut: it moves to where it stops", () => {
  assert.equal(keepLast("ab\x1b[12\nnext", 6), "\nnext");
});
