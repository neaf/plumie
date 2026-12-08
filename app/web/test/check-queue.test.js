// The machine-wide queue for heavy check runs (dev/check-queue.pl, dev/check-queue.sh; docs/Page checks.md "One heavy run
// at a time"): owners are bash runs that take the slot as run.sh does, on a queue folder and a git repository of their own.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dev = join(dirname(fileURLToPath(import.meta.url)), "..", "dev");
const root = mkdtempSync(join(tmpdir(), "plumie-queue-test."));
// the fixture repository's commits never read the user's git config (signing, hooks)
const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" };
const git = (cwd, ...a) => execFileSync("git", a, { cwd, env: gitEnv, encoding: "utf8" }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const owners = [];
after(() => { for (const p of owners) try { p.kill("SIGKILL"); } catch {} rmSync(root, { recursive: true, force: true }); });

// an owner: takes the slot as run.sh does, prints "held <s>", holds it until a line on its stdin; a TERM from a newer
// run of its branch prints the cancelled line and exits 75
const script = join(root, "owner.sh");
writeFileSync(script, `. "${dev}/check-queue.sh"
trap 'queueCancelled && exit $QUEUE_CANCELLED; exit 130' TERM
queueTake "$1" "$2" "$FIFO_DIR/fifo.$$" || exit 1
echo "held $QUEUE_WAITED"
read -r _
`);
let n = 0;
function setup() {
  const base = join(root, `case${++n}`);
  const queue = join(base, "queue"), repo = join(base, "repo");
  execFileSync("mkdir", ["-p", queue, repo]);
  git(repo, "init", "-q", "-b", "feat");
  git(repo, "commit", "-q", "--allow-empty", "-m", "c1");
  for (const b of ["other", "third"]) git(repo, "worktree", "add", "-q", "-b", b, join(base, b));
  const env = { ...gitEnv, PLUMIE_CHECK_QUEUE: queue, FIFO_DIR: base };
  const owner = (dir) => {
    const p = spawn("/bin/bash", [script, dir, "test run"], { env, stdio: ["pipe", "pipe", "pipe"] });
    p.out = ""; p.err = ""; p.code = undefined;
    p.stdout.on("data", (d) => (p.out += d)); p.stderr.on("data", (d) => (p.err += d));
    p.done = new Promise((r) => p.on("exit", (c) => r((p.code = c))));
    p.release = () => p.stdin.write("\n");
    owners.push(p);
    return p;
  };
  const status = () => execFileSync("perl", [join(dev, "check-queue.pl"), "status"], { env, encoding: "utf8" }).trim().split("\n");
  return { base, queue, repo, other: join(base, "other"), third: join(base, "third"), owner, status };
}
async function until(f, what) {
  for (const t = Date.now(); !f(); await sleep(50)) if (Date.now() - t > 20000) throw new Error(`timed out waiting for ${what}`);
}
const held = (p) => /^held \d+$/m.test(p.out);

test("one holds the slot, the others wait in arrival order, each told once whom it waits for", async () => {
  const s = setup();
  const a = s.owner(s.repo);
  await until(() => held(a), "a holds");
  assert.equal(a.err, "", "a free slot: no waiting line");
  const b = s.owner(s.other);
  await until(() => b.err, "b's waiting line");
  assert.match(b.err, new RegExp(`^waiting for the check run in repo, started \\d\\d:\\d\\d \\(pid ${a.pid}\\)\\n$`));
  const c = s.owner(s.third);
  await until(() => c.err, "c's waiting line");
  assert.match(c.err, /^waiting for the check run in repo, .*, 1 more ahead\n$/);
  const st = s.status();
  assert.equal(st.length, 3);
  assert.match(st[0], new RegExp(`^holds: repo \\(feat at [0-9a-f]{7}\\), test run, since \\d\\d:\\d\\d \\(pid ${a.pid}\\)$`));
  assert.match(st[1], new RegExp(`^waits: other \\(other at .*\\(pid ${b.pid}\\)$`));
  assert.match(st[2], new RegExp(`^waits: third \\(third at .*\\(pid ${c.pid}\\)$`));
  assert.ok(!held(b) && !held(c), "nobody else runs while a holds");

  a.release(); assert.equal(await a.done, 0);
  await until(() => held(b), "b gets the slot after a");
  assert.match(b.err, /\ngot the check slot after \d+ s\n$/);
  assert.ok(!held(c), "c, who came after b, still waits");
  b.release(); await b.done;
  await until(() => held(c), "c gets the slot after b");
  c.release(); await c.done;
  // the take process frees the slot a moment after its owner has exited
  await until(() => s.status()[0] === "queue: free", "the slot free after the last run");
});

test("a dead holder's slot is taken over: its owner and its take process SIGKILLed, or only files left behind", async () => {
  const s = setup();
  const a = s.owner(s.repo);
  await until(() => held(a), "a holds");
  const b = s.owner(s.other);
  await until(() => b.err, "b waits");
  const helper = Number(readFileSync(join(s.queue, "holder"), "utf8").split("\t")[1]);
  a.kill("SIGKILL"); process.kill(helper, "SIGKILL");
  await until(() => held(b), "b takes the dead holder's slot");
  b.release(); await b.done;
  await until(() => s.status()[0] === "queue: free", "b's take process gone");

  // a holder file and a waiting run's file from processes long gone, with no lock held: not shown, not waited for
  const gone = execFileSync("/bin/bash", ["-c", "sleep 0 & echo $!"], { encoding: "utf8" }).trim();
  const rec = (key) => [key, gone, gone, "old", s.repo, "feat", "0".repeat(40), "1", "dead run"].join("\t") + "\n";
  writeFileSync(join(s.queue, "holder"), rec("0000000001.000000"));
  writeFileSync(join(s.queue, "waiting", `0000000001.000000-${gone}`), rec("0000000001.000000"));
  assert.deepEqual(s.status(), ["queue: free"]);
  const c = s.owner(s.third);
  await until(() => held(c), "c holds at once");
  assert.equal(c.err, "");
  c.release(); await c.done;
});

test("a newer commit of the same branch cancels the holder and the waiting run; another branch only waits", async () => {
  const s = setup();
  const a = s.owner(s.repo);
  await until(() => held(a), "a (feat) holds");
  const b = s.owner(s.other);
  await until(() => b.err, "b (other) waits");
  assert.equal(a.code, undefined, "another branch never cancels the holder");

  git(s.repo, "commit", "-q", "--allow-empty", "-m", "c2");
  const c2 = git(s.repo, "rev-parse", "--short=7", "HEAD");
  const d = s.owner(s.repo);
  assert.equal(await a.done, 75);
  assert.equal(a.out.trim().split("\n").pop(), `cancelled: superseded by a run of feat at ${c2}`);
  await until(() => held(d), "d (feat, newer) takes the slot");
  assert.match(d.err, /^superseding the check run in repo \(feat at /);
  assert.ok(!held(b), "the cancelled holder's slot goes to its successor, not to the next in the queue");

  // the same branch's waiting run is replaced, keeping its place: at most one waits per branch
  git(s.other, "commit", "-q", "--allow-empty", "-m", "c3");
  const c3 = git(s.other, "rev-parse", "--short=7", "HEAD");
  const f = s.owner(s.other);
  assert.equal(await b.done, 75);
  assert.equal(b.out.trim(), `cancelled: superseded by a run of other at ${c3}`);
  await until(() => f.err, "f waits");
  const st = s.status();
  assert.equal(st.length, 2);
  assert.match(st[1], new RegExp(`^waits: other \\(other at ${c3}\\).*\\(pid ${f.pid}\\)$`));
  d.release(); await d.done;
  await until(() => held(f), "f runs after d");
  f.release(); await f.done;
});
