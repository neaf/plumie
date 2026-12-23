// The end of a process tree Plumie started: a session's Claude Code with its tool calls' shells and everything
// under them, and the command of a `!` run in its pty. The CLI starts each Bash tool command as a session leader
// with its own process group (docs/Claude Code terminals.md "Process groups of a session's process"), so no one
// group holds the tree: it is walked by parent pid (the process table, macos.ts) and taken while its root still
// lives, so a child the root leaves behind is still known by pid and start once launchd adopts it. Then:
// - SIGCONT to each process in state T (stopped: SIGSTOP, Ctrl-Z, SIGTTIN), which acts on no SIGTERM
//   until it is continued (docs/macOS.md "Process trees");
// - SIGTERM to every process, leaves first (jest's workers before jest, jest before yarn, yarn before the
//   shell), so no parent sees a child die and starts another;
// - every POLL_MS a `kill(pid, 0)` per member that is left, and a listing every LIST_POLL_MS (a zombie still
//   answers signal 0, a pid used again is another process);
// - after GRACE_MS, SIGKILL to each that is still there with the same start, and to what it started meanwhile.
// What left the tree before it was taken (a `nohup … &` whose Bash call ended: a detached run, detached.ts)
// is not in it, and stays. The one owner of the ends in flight: the daemon waits for them (`settled`)
// before it exits. Logs nothing itself; callers log counts.
import { alive as isAlive, procRowsSync, procTable, sameStart, signal as sendSignal } from './macos.ts';
import type { Row } from './macos.ts';

export const GRACE_MS = 3000;
const POLL_MS = 100;
const LIST_POLL_MS = 1000;
const TAKE_TRIES = 3;

// A member of a tree, with its depth below the root (the root is 0).
export type Member = Row & { depth: number };
// What one end did: `n` processes in the tree, `continued` of them were stopped, `killed` needed SIGKILL.
export type Ended = { n: number; continued: number; killed: number };

export type ReapIo = {
  list?: (maxAgeMs: number) => Promise<Row[] | null>;
  listSync?: () => Row[] | null;
  alive?: (pid: number) => boolean;
  signal?: (pid: number, sig: NodeJS.Signals) => void;
  sleep?: (ms: number) => Promise<void>;
};

const stopped = (r: Row) => r.stat.startsWith('T');
const zombie = (r: Row) => r.stat.startsWith('Z');

// Each parent's children in a listing, in listing order: built once, for any number of trees of it.
export function kidsOf<R extends { pid: number; ppid: number }>(rows: R[]): Map<number, R[]> {
  const kids = new Map<number, R[]>();
  for (const r of rows) {
    if (r.pid === r.ppid) continue;
    const l = kids.get(r.ppid);
    if (l) l.push(r);
    else kids.set(r.ppid, [r]);
  }
  return kids;
}

// `root` and everything below it in a listing, the root first; [] when the root isn't in it. Without
// `withRoot`, its descendants only. Any listing with pid and parent; `kids` from kidsOf when one listing
// serves several roots.
export function treeOf<R extends { pid: number; ppid: number } = Row>(rows: R[], root: number, withRoot = true, kids: Map<number, R[]> = kidsOf(rows)): (R & { depth: number })[] {
  const top = rows.find((r) => r.pid === root);
  if (!top) return [];
  const out: (R & { depth: number })[] = [{ ...top, depth: 0 }];
  const seen = new Set([root]);
  for (let i = 0; i < out.length; i++) {
    for (const c of kids.get(out[i].pid) ?? []) {
      if (seen.has(c.pid)) continue;
      seen.add(c.pid);
      out.push({ ...c, depth: out[i].depth + 1 });
    }
  }
  return withRoot ? out : out.slice(1);
}

export class Reaper {
  private io: Required<ReapIo>;
  private graceMs: number;
  private inFlight = new Set<Promise<unknown>>();
  private roots = new Set<number>();

  constructor(io: ReapIo = {}, graceMs = GRACE_MS) {
    this.io = {
      list: io.list ?? ((maxAgeMs) => procTable.snapshot(maxAgeMs)),
      listSync: io.listSync ?? procRowsSync,
      alive: io.alive ?? isAlive,
      signal: io.signal ?? ((pid, sig) => { try { sendSignal(pid, sig); } catch { /* gone */ } }),
      sleep: io.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))), // an end in flight holds the process up
    };
    this.graceMs = graceMs;
  }

  // The tree under `root` now (the root first), [] when it is gone or `ps` failed TAKE_TRIES times. A failed
  // listing (a `ps` past its timeout on a busy machine) is asked again: without a tree a stop signals nothing.
  async take(root: number | null, withRoot = true): Promise<Member[]> {
    if (!root || root <= 1) return [];
    for (let tries = 1; ; tries++) {
      const rows = await this.io.list(0);
      if (rows) return treeOf(rows, root, withRoot);
      if (tries >= TAKE_TRIES) return [];
      await this.io.sleep(POLL_MS);
    }
  }

  // SIGCONT to the stopped members, so a SIGTERM to come (or their own exit, when their parent ends them) acts.
  continueStopped(members: Member[]): number {
    const t = members.filter(stopped);
    for (const m of t) this.io.signal(m.pid, 'SIGCONT');
    return t.length;
  }

  // Ends a taken tree as above. `graceMs` overrides the default for one end.
  end(members: Member[], graceMs = this.graceMs): Promise<Ended> {
    return this.track(this.ending(members, graceMs));
  }

  // Takes the tree under `root` and ends it.
  endTree(root: number | null, graceMs = this.graceMs): Promise<Ended> {
    return this.track(this.take(root).then((t) => this.ending(t, graceMs)));
  }

  // An end the daemon waits for before it exits (`settled`).
  track<T>(p: Promise<T>): Promise<T> {
    this.inFlight.add(p);
    void p.finally(() => this.inFlight.delete(p)).catch(() => {});
    return p;
  }

  // Every end in flight is over (the daemon's last wait before it exits).
  async settled(): Promise<void> {
    while (this.inFlight.size) await Promise.allSettled([...this.inFlight]);
  }

  // The roots of the trees that live now (a session's Claude Code, a pty's command), for the crash exit.
  own(pid: number): void { if (pid > 1) this.roots.add(pid); }
  disown(pid: number): void { this.roots.delete(pid); }

  // The crash exit: no time to wait, so one blocking listing, then SIGCONT and SIGTERM to every owned tree,
  // leaves first; a backend that starts next ends a Claude Code left over (orphans.ts). Returns how many
  // processes were signalled.
  endAllSync(): number {
    if (!this.roots.size) return 0;
    const rows = this.io.listSync();
    if (!rows) return 0;
    const t = [...this.roots].flatMap((root) => treeOf(rows, root)).filter((m) => !zombie(m));
    this.continueStopped(t);
    for (const m of leavesFirst(t)) this.io.signal(m.pid, 'SIGTERM');
    return t.length;
  }

  private async ending(taken: Member[], graceMs: number): Promise<Ended> {
    if (!taken.length) return { n: 0, continued: 0, killed: 0 };
    // checked again first: a member that ended since it was taken may have given its pid to another process
    const now = await this.io.list(0);
    const members = now ? still(now, taken) : taken.filter((m) => !zombie(m));
    if (!members.length) return { n: 0, continued: 0, killed: 0 };
    const continued = this.continueStopped(members);
    for (const m of leavesFirst(members)) this.io.signal(m.pid, 'SIGTERM');
    let left = members;
    for (let waited = 0, listed = 0; left.length && waited < graceMs;) {
      const step = Math.min(POLL_MS, graceMs - waited);
      await this.io.sleep(step);
      waited += step;
      left = left.filter((m) => this.io.alive(m.pid));
      if (left.length && waited - listed >= LIST_POLL_MS) {
        listed = waited;
        const rows = await this.io.list(POLL_MS); // a listing another end took this moment serves too
        if (rows) left = still(rows, left);
      }
    }
    if (!left.length) return { n: members.length, continued, killed: 0 };
    // what is still there, and anything it started since the tree was taken
    const rows = await this.io.list(0);
    const last = rows ? still(rows, left) : left;
    const more = rows ? last.flatMap((m) => treeOf(rows, m.pid, false)) : [];
    const doomed = [...new Map([...last, ...more].map((m) => [m.pid, m])).values()].filter((m) => !zombie(m));
    for (const m of leavesFirst(doomed)) this.io.signal(m.pid, 'SIGKILL');
    return { n: members.length, continued, killed: last.length };
  }
}

// Deepest first; among equals, the later found.
function leavesFirst(members: Member[]): Member[] {
  return members.map((m, i) => ({ m, i })).sort((a, b) => b.m.depth - a.m.depth || b.i - a.i).map((x) => x.m);
}

// The members a new listing still has, by pid and start, zombies left out.
function still(rows: Row[], members: Member[]): Member[] {
  const by = new Map(rows.map((r) => [r.pid, r]));
  return members.flatMap((m) => {
    const r = by.get(m.pid);
    return r && !zombie(r) && sameStart(r.start, m.start) ? [{ ...m, stat: r.stat }] : [];
  });
}

// The daemon's: every session's process and `!` run ends through it.
export const reaper = new Reaper();
