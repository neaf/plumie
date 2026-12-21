// Process facts from macOS, all async through child.ts: nothing here blocks the event loop but the crash exit's
// one listing. `ps` runs as `/bin/ps -o <field>= -p <pid>` under `LC_ALL=C TZ=UTC`; see docs/macOS.md#ps.
// Each probe tells a failure (timeout, spawn error: `null`) from "no such process" (`''` or 0), so a
// caller can try again instead of remembering a transient failure as a fact.
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { runChild } from './child.ts';

export const PS = '/bin/ps';
export const PS_TIMEOUT_MS = 2000;
const C_ENV = { LC_ALL: 'C', TZ: 'UTC' };

export type PsOptions = { bin?: string; timeoutMs?: number };

// One `ps` field of one process: its text (trimmed), '' when no such process, null when `ps` failed.
export async function ps(field: 'lstart' | 'tty' | 'ppid', pid: number, o: PsOptions = {}): Promise<string | null> {
  const out = await listing(o.bin ?? PS, ['-o', `${field}=`, '-p', String(pid)], o.timeoutMs ?? PS_TIMEOUT_MS);
  return out === null ? null : out.trim();
}

// A process's start time as `ps -o lstart=` prints it in the C locale and UTC
// ("Tue Nov  4 10:00:00 2026": a single-digit day is padded). '' no such process, null unknown.
// Kept as printed: the shell compares daemon.json's copy as a string (docs/Daemon files.md).
export const procStart = (pid: number, o?: PsOptions) => ps('lstart', pid, o);

// Two start strings for one moment: runs of spaces don't matter (the CLI's pid file and `ps` pad differently).
export function sameStart(a: string, b: string): boolean {
  const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
  return squash(a) !== '' && squash(a) === squash(b);
}

// The controlling terminal (`ttys004`, `??` for none), '' no such process, null unknown.
export const ttyOf = (pid: number, o?: PsOptions) => ps('tty', pid, o);

// The parent pid, 0 no such process, null unknown.
export async function parentOf(pid: number, o?: PsOptions): Promise<number | null> {
  const out = await ps('ppid', pid, o);
  return out === null ? null : Number(out) || 0;
}

// Alive: signal 0 reaches it, or it exists under another user (EPERM).
export function alive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

// One process; throws when it can't be signalled (gone, or not ours).
export function signal(pid: number, sig: NodeJS.Signals): void {
  process.kill(pid, sig);
}

// A whole process group (a child started `detached` leads its own); quiet when it is gone.
export function signalGroup(pid: number, sig: NodeJS.Signals): void {
  try {
    process.kill(-pid, sig);
  } catch {
    /* already gone */
  }
}

// ---------- the process table: one listing shared by every reader ----------

export const LSOF = '/usr/sbin/lsof';
const LIST_MAX = 64 * 1024 * 1024; // a listing with every environment is about 0.5 MB for 300 processes

// One run of a listing tool: its stdout, '' when it exits 1 with nothing on stdout (nothing matched),
// null on a timeout, a spawn error, any other exit or output past LIST_MAX (a listing cut short would miss processes).
async function listing(bin: string, args: string[], timeoutMs: number): Promise<string | null> {
  const r = await runChild(bin, args, { env: C_ENV, timeoutMs, maxBytes: LIST_MAX });
  if (r.error || r.timedOut || r.cut) return null;
  if (r.code === 0) return r.out;
  return r.code === 1 && r.out.trim() === '' ? '' : null;
}

// A process of this user as the tree listing gives it: `stat` is `ps -o stat=` (its first letter the state:
// `T` stopped, `Z` a zombie, docs/macOS.md "Process trees"), `start` its lstart as printed.
export type Row = { pid: number; ppid: number; stat: string; start: string };
// A row of the process table: also `pgid`, its process group (a Bash call's shell leads one, and what it starts
// stays in it, docs/macOS.md), and `command`, its arguments as `ps` shows them (a byte it can't print as `\ooo`, unvis).
export type ProcRow = Row & { pgid: number; command: string };
// A process of the environment listing: `env` whether `ps -E` showed its environment (it shows none for a shell,
// docs/macOS.md); `value` what `NAME=` is set to in it, null when unset or hidden.
export type Proc = { pid: number; ppid: number; pgid: number; start: string; command: string; env: boolean; value: string | null };
export type ListOptions = { bin?: string; timeoutMs?: number; uid?: number };

const LSTART = String.raw`\w{3}\s+\w{3}\s+\d{1,2}\s+\d\d:\d\d:\d\d\s+\d{4}`;
const ENV_LINE = /^\s*(\d+) (.*)$/;
const TABLE_LINE = new RegExp(String.raw`^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(${LSTART})(?:\s+(.*))?$`);
const ROW_LINE = new RegExp(String.raw`^\s*(\d+)\s+(\d+)\s+(\S+)\s+(${LSTART})\s*$`);
const uidOf = (uid?: number) => String(uid ?? process.getuid?.() ?? 0);
export const tableArgs = (uid?: number) => ['-wwx', '-U', uidOf(uid), '-o', 'pid=,ppid=,pgid=,stat=,lstart=,command='];
const treeArgs = (uid?: number) => ['-x', '-U', uidOf(uid), '-o', 'pid=,ppid=,stat=,lstart='];

export function parseTable(out: string): ProcRow[] {
  const rows: ProcRow[] = [];
  for (const l of out.split('\n')) {
    const m = TABLE_LINE.exec(l);
    if (m) rows.push({ pid: Number(m[1]), ppid: Number(m[2]), pgid: Number(m[3]), stat: m[4], start: m[5], command: m[6] ?? '' });
  }
  return rows;
}

export function parseRows(out: string): Row[] {
  const rows: Row[] = [];
  for (const l of out.split('\n')) {
    const m = ROW_LINE.exec(l);
    if (m) rows.push({ pid: Number(m[1]), ppid: Number(m[2]), stat: m[3], start: m[4] });
  }
  return rows;
}

export type TableOptions = ListOptions & {
  run?: (args: string[]) => Promise<string | null>; // one listing's stdout (tests); default `ps` through child.ts
  now?: () => number;
};

// Every process of this user, from one `ps -wwx -U <uid> -o pid=,ppid=,pgid=,stat=,lstart=,command=`, shared:
// resources.ts, detached.ts, leftovers.ts and reap.ts each ask for a listing no older than they can use, and a
// listing started within that age (finished or still running) serves them all (docs/macOS.md "The process table").
export class ProcTable {
  private o: TableOptions;
  private last: { at: number; rows: ProcRow[] } | null = null;
  private flight: { at: number; p: Promise<ProcRow[] | null> } | null = null;
  listings = 0; // `ps` runs so far (tests count them)

  constructor(o: TableOptions = {}) {
    this.o = o;
  }

  private now(): number {
    return (this.o.now ?? Date.now)();
  }

  // A listing started at most `maxAgeMs` ago, or a new one; null when it failed (unknown: not kept, asked again).
  snapshot(maxAgeMs = 0): Promise<ProcRow[] | null> {
    const since = this.now() - maxAgeMs;
    if (this.flight && this.flight.at >= since) return this.flight.p;
    if (this.last && this.last.at >= since) return Promise.resolve(this.last.rows);
    const at = this.now();
    this.listings++;
    const run = this.o.run ?? ((args) => listing(this.o.bin ?? PS, args, this.o.timeoutMs ?? PS_TIMEOUT_MS));
    const p = run(tableArgs(this.o.uid)).then((out) => {
      const rows = out === null ? null : parseTable(out);
      if (rows && (!this.last || this.last.at <= at)) this.last = { at, rows };
      return rows;
    }).finally(() => { if (this.flight?.p === p) this.flight = null; });
    this.flight = { at, p };
    return p;
  }

  // Every process with what `name` is set to in its environment as it was at its exec: an environment listing,
  // `ps -wwxE -U <uid> -o pid=,command=` (each process's arguments, then its environment, space-separated), and
  // the table, taken no earlier than it (docs/macOS.md "Processes by an environment variable"). The variable
  // is looked for only in what follows a process's arguments. A process in only one of the two has no
  // environment. Only the detached scan and the orphans at start need it. null when a run failed.
  async withEnv(name: string): Promise<Proc[] | null> {
    const t0 = this.now();
    const run = this.o.run ?? ((args) => listing(this.o.bin ?? PS, args, this.o.timeoutMs ?? PS_TIMEOUT_MS));
    const env = await run(['-wwxE', '-U', uidOf(this.o.uid), '-o', 'pid=,command=']);
    if (env === null) return null;
    const plain = await this.snapshot(this.now() - t0);
    if (plain === null) return null;
    const lines = new Map<number, string>();
    for (const l of env.split('\n')) {
      const m = ENV_LINE.exec(l);
      if (m) lines.set(Number(m[1]), m[2]);
    }
    const re = new RegExp(`(?:^|\\s)${name.replace(/[^\w]/g, '')}=(\\S+)`);
    return plain.map(({ pid, ppid, pgid, start, command }) => {
      const full = lines.get(pid);
      const rest = full !== undefined && full.startsWith(command) ? full.slice(command.length) : '';
      return { pid, ppid, pgid, start, command, env: rest.trim() !== '', value: re.exec(rest)?.[1] ?? null };
    });
  }
}

// The daemon's one table.
export const procTable = new ProcTable();

// `procTable.withEnv`, or with another `ps` (tests).
export function procsWithEnv(name: string, o?: ListOptions): Promise<Proc[] | null> {
  return (o ? new ProcTable(o) : procTable).withEnv(name);
}

// The tree listing, blocking: only for the crash exit, which has no event loop left to wait on.
export function procRowsSync(): Row[] | null {
  try {
    return parseRows(execFileSync(PS, treeArgs(), { env: C_ENV, encoding: 'utf8', timeout: PS_TIMEOUT_MS, maxBuffer: LIST_MAX }));
  } catch {
    return null;
  }
}

// A start as `ps -o lstart=` prints it under `TZ=UTC` ("Mon Nov 30 12:35:29 2026"), in ms; NaN when it isn't one.
export function startMs(lstart: string): number {
  const p = lstart.trim().split(/\s+/);
  return p.length === 5 ? Date.parse(`${p[1]} ${p[2]} ${p[4]} ${p[3]} UTC`) : NaN;
}

// `ps` shows a byte it can't print as `\` and three octal digits (vis(3)): the text with them as the bytes.
export function unvis(s: string): string {
  return s.replace(/\\([0-3][0-7]{2})/g, (_, o: string) => String.fromCharCode(parseInt(o, 8)));
}

// Where a process's stdout goes (`lsof -p <pid> -a -d 1 -Ftn`): a file by its path, /dev/null, a pipe, a
// terminal, another kind, or none open. null: unknown (no such process, lsof failed).
export type Stdout = { kind: 'file' | 'null' | 'pipe' | 'tty' | 'other' | 'none'; path: string };
export async function stdoutOf(pid: number, o: { bin?: string; timeoutMs?: number } = {}): Promise<Stdout | null> {
  const out = await listing(o.bin ?? LSOF, ['-p', String(pid), '-a', '-d', '1', '-Ftn'], o.timeoutMs ?? PS_TIMEOUT_MS);
  if (out === null || out === '') return null; // lsof exits 1 for no such process
  return parseStdout(out);
}

// lsof's field output: `p<pid>`, then for the descriptor `f1`, `t<type>` (REG, CHR, PIPE, unix, …), `n<name>`.
export function parseStdout(out: string): Stdout {
  const f: Record<string, string> = {};
  for (const l of out.split('\n')) if (l.length > 1 && 'ftn'.includes(l[0])) f[l[0]] = l.slice(1);
  if (f.f !== '1') return { kind: 'none', path: '' };
  const t = f.t ?? '', n = f.n ?? '';
  if (t === 'REG') return { kind: 'file', path: n };
  if (t === 'CHR' && n === '/dev/null') return { kind: 'null', path: n };
  if (t === 'CHR' && n.startsWith('/dev/tty')) return { kind: 'tty', path: n };
  if (t === 'PIPE' || t === 'FIFO') return { kind: 'pipe', path: '' };
  return { kind: 'other', path: n };
}

// ---------- memory and priority of processes (resources.ts) ----------

export const FOOTPRINT = '/usr/bin/footprint';
export const TASKPOLICY = '/usr/sbin/taskpolicy';
const FOOTPRINT_TIMEOUT_MS = 5000;

// One run of a tool whose output Plumie doesn't read: its exit code, or null on a timeout, a signal or a spawn error.
async function exitOf(bin: string, args: string[], timeoutMs: number): Promise<number | null> {
  const r = await runChild(bin, args, { env: C_ENV, timeoutMs, maxBytes: 64 * 1024 });
  return r.error || r.timedOut || r.signal ? null : r.code;
}

// The physical footprint of each pid, in bytes (docs/macOS.md "Memory of a process"): one
// `footprint -j <file> -f bytes --pid <pid> …`, its JSON read from `file` (it can't write to stdout). `--pid`, never
// `-p`: `-p` takes a number that names no process as a partial process name. A pid that is gone or not this
// user's is left out (exit 0 with the others, 66 when none was found: an empty map). null when it failed.
export async function footprints(pids: number[], file: string, o: { bin?: string; timeoutMs?: number; read?: (file: string) => Promise<string> } = {}): Promise<Map<number, number> | null> {
  const out = new Map<number, number>();
  if (!pids.length) return out;
  const code = await exitOf(o.bin ?? FOOTPRINT, ['-j', file, '-f', 'bytes', ...pids.flatMap((p) => ['--pid', String(p)])], o.timeoutMs ?? FOOTPRINT_TIMEOUT_MS);
  if (code === 66) return out;
  if (code !== 0) return null;
  let text: string;
  try {
    text = await (o.read ?? ((f) => readFile(f, 'utf8')))(file);
  } catch {
    return null;
  }
  return parseFootprint(text);
}

// footprint's JSON: `processes: [{pid, footprint, …}]`, footprint in units of `bytes per unit` (1 with `-f bytes`).
// null when it isn't that shape.
export function parseFootprint(text: string): Map<number, number> | null {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  const o = j as { processes?: unknown; 'bytes per unit'?: unknown };
  if (!o || !Array.isArray(o.processes)) return null;
  const unit = typeof o['bytes per unit'] === 'number' && o['bytes per unit'] > 0 ? o['bytes per unit'] : 1;
  const out = new Map<number, number>();
  for (const p of o.processes as { pid?: unknown; footprint?: unknown }[]) {
    if (p && typeof p.pid === 'number' && typeof p.footprint === 'number') out.set(p.pid, p.footprint * unit);
  }
  return out;
}

// A running process into the background state (`taskpolicy -b -p <pid>`: lowest CPU priority, throttled disk and
// network I/O) or out of it (`-B`); per pid, its children keep theirs (docs/macOS.md "Background priority").
// true when it applied (again too: both are idempotent), false when the pid is gone or not ours (exit 70), null on a
// timeout or a spawn error.
export async function setBackground(pid: number, on: boolean, o: { bin?: string; timeoutMs?: number } = {}): Promise<boolean | null> {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  const code = await exitOf(o.bin ?? TASKPOLICY, [on ? '-b' : '-B', '-p', String(pid)], o.timeoutMs ?? PS_TIMEOUT_MS);
  return code === null ? null : code === 0;
}

// Whether `pid` is `ancestor` or below it, walking at most `depth` parents. null when a step failed.
export async function descendsFrom(
  pid: number, ancestor: number, depth: number, parent: (pid: number) => Promise<number | null> = parentOf,
): Promise<boolean | null> {
  let p = pid;
  for (let i = 0; i < depth && p > 1; i++) {
    if (p === ancestor) return true;
    const next = await parent(p);
    if (next === null) return null;
    p = next;
  }
  return false;
}

// The macOS version (`sw_vers -productVersion`, such as "15.2"), for the recent events' versions (events.ts). Asked once,
// at its first use, off the event loop; null until then or when it failed.
export const SW_VERS = '/usr/bin/sw_vers';
let osVersionSeen: string | null | undefined;
export function osVersion(): string | null {
  if (osVersionSeen === undefined) {
    osVersionSeen = null;
    void runChild(SW_VERS, ['-productVersion'], { timeoutMs: PS_TIMEOUT_MS, maxBytes: 1024 }).then((r) => { if (r.code === 0 && /^[\d.]+$/.test(r.out.trim())) osVersionSeen = r.out.trim(); });
  }
  return osVersionSeen;
}
