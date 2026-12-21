// The merge guard (dev/merge-guard.mjs, docs/Merge guard.md) on a throwaway repository: a hand-resolved merge that
// drops a line one side added fails with the file and line; a merge that keeps it, or that both sides changed, passes.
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

test("merge guard: not a merge passes; --range checks each merge in it, --last the newest", () => {
  const dir = repo();
  assert.deepEqual(run(dir), { code: 0, out: "merge: pass (not a merge)\n" });
  const before = git(dir, "rev-parse", "HEAD");
  merge(dir, lines("one", "two", "three, rewritten on main", "four"));
  writeFileSync(join(dir, "later.txt"), "after the merge\n");
  git(dir, "add", "-A"); git(dir, "commit", "-qm", "a commit after the merge");
  assert.equal(run(dir).out, "merge: pass (not a merge)\n", "HEAD is no merge");
  const range = run(dir, "--range", `${before}..HEAD`);
  assert.equal(range.code, 1);
  assert.match(range.out, /^merge: fail \(1 of 1 merges lose lines\)$/m);
  assert.match(run(dir, "--last", "5").out, /notes\.txt:3/);
  assert.equal(run(dir, "--range", "HEAD..HEAD").out, "merge: pass (no merges)\n");
  assert.equal(run(dir, "--last", "x").code, 2);
});
