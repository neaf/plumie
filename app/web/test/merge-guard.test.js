// The merge guard (dev/merge-guard.mjs, docs/Merge guard.md) on a throwaway repository: a hand-resolved merge that
// drops a line one side added fails with the file and line; a merge that keeps it, or that both sides changed, passes.
// A plain commit that puts back what the commit before it replaced fails, unless its message names that commit.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const guard = join(dirname(fileURLToPath(import.meta.url)), "..", "dev", "merge-guard.mjs");
const root = mkdtempSync(join(tmpdir(), "plumie-merge-guard-test."));
after(() => rmSync(root, { recursive: true, force: true }));
// the fixture repositories' commits never read the user's git config (signing, hooks)
const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: gitEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const run = (cwd, ...a) => {
  const r = spawnSync(process.execPath, [guard, ...a], { cwd, env: gitEnv, encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
};
let n = 0;
const lines = (...l) => l.join("\n") + "\n";

// a repository whose main has notes.txt; `feature` adds a line after "two", main rewrites "three" next to it,
// so the merge conflicts
function repo() {
  const dir = join(root, `r${n++}`);
  mkdirSync(dir);
  git(dir, "init", "-q", "-b", "main");
  writeFileSync(join(dir, "notes.txt"), lines("one", "two", "three", "four"));
  git(dir, "add", "-A"); git(dir, "commit", "-qm", "base");
  git(dir, "checkout", "-qb", "feature");
  writeFileSync(join(dir, "notes.txt"), lines("one", "two", "the feature's line", "three", "four"));
  git(dir, "commit", "-qam", "Feature: a line of its own");
  git(dir, "checkout", "-q", "main");
  writeFileSync(join(dir, "notes.txt"), lines("one", "two", "three, rewritten on main", "four"));
  git(dir, "commit", "-qam", "Main: three rewritten");
  return dir;
}
// merges feature into main and resolves the conflict to `text`, committed (with `message`) or left in progress
function merge(dir, text, { commit = true, message = "Merge branch 'feature'" } = {}) {
  spawnSync("git", ["merge", "--no-ff", "--no-commit", "feature"], { cwd: dir, env: gitEnv });
  writeFileSync(join(dir, "notes.txt"), text);
  git(dir, "add", "notes.txt");
  if (commit) git(dir, "commit", "-qm", message);
}

test("merge guard: a resolution that drops the line a side added fails, naming the file, line and commit", () => {
  const dir = repo();
  merge(dir, lines("one", "two", "three, rewritten on main", "four"));
  const r = run(dir);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^merge: fail \([0-9a-f]{7}: 1 line lost\)$/m);
  assert.match(r.out, /^ {2}notes\.txt:3 {2}the feature's line {2}\(added in [0-9a-f]{7} Feature: a line of its own\)$/m);
});

test("merge guard: a resolution that keeps both sides' lines passes", () => {
  const dir = repo();
  merge(dir, lines("one", "two", "the feature's line", "three, rewritten on main", "four"));
  const r = run(dir);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^merge: pass \([0-9a-f]{7}: 1 files, no line lost\)$/m);
});

test("merge guard: the merge in progress is checked from the index", () => {
  const dir = repo();
  merge(dir, lines("one", "two", "three, rewritten on main", "four"), { commit: false });
  const r = run(dir);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^merge: fail \(the merge in progress: 1 line lost\)$/m);
});

test("merge guard: a line the merge edits (a number changed) is changed, not lost", () => {
  const dir = repo();
  merge(dir, lines("one", "two", "the feature's line, renumbered", "three, rewritten on main", "four"));
  assert.equal(run(dir).code, 0);
});

test("merge guard: a line both sides changed resolves either way", () => {
  const dir = join(root, `r${n++}`);
  mkdirSync(dir);
  git(dir, "init", "-q", "-b", "main");
  writeFileSync(join(dir, "a.txt"), lines("keep", "the shared line, first version", "end"));
  git(dir, "add", "-A"); git(dir, "commit", "-qm", "base");
  git(dir, "checkout", "-qb", "feature");
  writeFileSync(join(dir, "a.txt"), lines("keep", "the shared line, the feature's version", "end"));
  git(dir, "commit", "-qam", "feature's edit");
  git(dir, "checkout", "-q", "main");
  writeFileSync(join(dir, "a.txt"), lines("keep", "the shared line, main's version", "end"));
  git(dir, "commit", "-qam", "main's edit");
  spawnSync("git", ["merge", "--no-ff", "--no-commit", "feature"], { cwd: dir, env: gitEnv });
  writeFileSync(join(dir, "a.txt"), lines("keep", "the shared line, main's version", "end"));
  git(dir, "add", "a.txt"); git(dir, "commit", "-qm", "merge");
  assert.equal(run(dir).code, 0);
});

test("merge guard: a merge that names the path in Merge-guard-drops passes", () => {
  const dir = repo();
  merge(dir, lines("one", "two", "three, rewritten on main", "four"), { message: "Merge branch 'feature'\n\nMerge-guard-drops: notes.txt\n" });
  assert.equal(run(dir).code, 0);
});

test("merge guard: a plain commit passes; --range checks each commit in it, --last the newest", () => {
  const dir = repo();
  assert.match(run(dir).out, /^merge: pass \([0-9a-f]{7}: not a merge, takes back no recent commit\)\n$/);
  const before = git(dir, "rev-parse", "HEAD");
  merge(dir, lines("one", "two", "three, rewritten on main", "four"));
  writeFileSync(join(dir, "later.txt"), "after the merge\n");
  git(dir, "add", "-A"); git(dir, "commit", "-qm", "a commit after the merge");
  assert.equal(run(dir).code, 0, "HEAD is a plain commit that takes nothing back");
  const range = run(dir, "--range", `${before}..HEAD`);
  assert.equal(range.code, 1);
  assert.match(range.out, /^merge: fail \(1 of 3 commits lose lines\)$/m);
  assert.match(run(dir, "--last", "5").out, /notes\.txt:3/);
  assert.equal(run(dir, "--range", "HEAD..HEAD").out, "merge: pass (no commits)\n");
  assert.equal(run(dir, "--last", "x").code, 2);
});

// a repository whose last commit `Mark: a new mark` replaces the base's 4 ring lines with 12 bar lines; `then`
// writes the file the next commit leaves, committed with `message`
function plain(then, message) {
  const dir = join(root, `r${n++}`);
  mkdirSync(dir);
  git(dir, "init", "-q", "-b", "main");
  const head = ["the mark's file", "the frame"], tail = ["the end"];
  const rings = ["ring one", "ring two", "ring three", "ring four"];
  const bars = Array.from({ length: 12 }, (_, i) => `bar line ${i + 1}`);
  writeFileSync(join(dir, "mark.css"), lines(...head, ...rings, ...tail));
  git(dir, "add", "-A"); git(dir, "commit", "-qm", "Mark: rings");
  writeFileSync(join(dir, "mark.css"), lines(...head, ...bars, ...tail));
  git(dir, "commit", "-qam", "Mark: a new mark");
  const mark = git(dir, "rev-parse", "HEAD");
  writeFileSync(join(dir, "mark.css"), then({ head, rings, bars, tail }));
  writeFileSync(join(dir, "other.txt"), "the commit's own change\n");
  git(dir, "add", "-A"); git(dir, "commit", "-qm", message(mark));
  return dir;
}
const stale = ({ head, rings, tail }) => lines(...head, ...rings, ...tail);

test("merge guard: a plain commit that puts back the file its parent changed fails, naming that commit and the lines", () => {
  const dir = plain(stale, () => "Card: an unrelated change, from a stale copy");
  const r = run(dir);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^merge: fail \([0-9a-f]{7}: not a merge, takes back a recent commit\)$/m);
  assert.match(r.out, /^ {2}takes back [0-9a-f]{7} Mark: a new mark: removes 12 of the 12 lines it added, puts back 4 of the 4 it removed$/m);
  assert.match(r.out, /^ {2}mark\.css:3 {2}bar line 1$/m);
});

test("merge guard: a plain commit that names the commit it takes back passes (git revert's line, or Drops:)", () => {
  for (const message of [(h) => `Revert "Mark: a new mark"\n\nThis reverts commit ${h}.\n`, (h) => `Mark: rings again\n\nDrops: ${h.slice(0, 9)}\n`]) {
    const r = run(plain(stale, message));
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /takes back [0-9a-f]{7} as its message says\)$/m);
  }
});

test("merge guard: a plain commit that rewrites its parent's lines without putting the old ones back passes", () => {
  const dir = plain(({ head, tail }) => lines(...head, ...Array.from({ length: 12 }, (_, i) => `block ${i + 1}`), ...tail), () => "Mark: blocks instead of bars");
  assert.equal(run(dir).code, 0);
});
