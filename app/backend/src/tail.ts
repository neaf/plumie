// Byte-offset tailing of one JSONL file, and a watcher for a session's subagents folder.
// It reads from the last offset, keeps the partial last line, skips bad JSON, and starts again on a
// shrink, an inode change or a rewrite in place, triggered by fs.watch plus a poll. A rewrite in
// place (the same size, or grown) shows as changed bytes at the start or the end of what was read
// so far; a bare touch reads nothing (docs/Claude Code transcripts.md#quirk-plan-approval-rewrites-the-file).
// Watch events come in bursts (each write fires on the file and its folder): one read follows a burst.
import fs from 'node:fs';
import path from 'node:path';

export type JsonRecord = Record<string, unknown>;
// Where a record's line sits in the file (bytes, without its newline), so it can be read again.
export type Span = { offset: number; length: number };

export type TailOptions = {
  onRecords: (records: JsonRecord[], spans: Span[]) => void;
  onReset?: () => void;
  pollMs?: number; // default 1000; 0 turns the timer off (tests call check())
  watch?: boolean; // default true
  chunkBytes?: number;
};

const NL = 0x0a;
const CHUNK = 4 << 20;
const SIG_BYTES = 4096; // how much of the file's start and end tells a rewrite from a touch
// start() reads a backlog this big per event-loop turn, so a large transcript never holds up the
// sockets (or the ready line) for the whole file.
export const SLICE_BYTES = 4 << 20;
// How long a watch event waits for the rest of its burst before the read.
export const WATCH_SETTLE_MS = 20;

// One read buffer per size for every tailer: a read and its parse are synchronous, and feed()
// copies what it keeps, so the buffer is free again when check() returns.
const buffers = new Map<number, Buffer>();
const bufferOf = (n: number): Buffer => {
  let b = buffers.get(n);
  if (!b) buffers.set(n, (b = Buffer.allocUnsafe(n)));
  return b;
};

export class Tailer {
  readonly path: string;
  offset = 0;
  private opts: TailOptions;
  private partial: Buffer | null = null;
  private ino = -1;
  private size = -1;
  private mtimeMs = -1;
  private sig: Buffer | null = null; // the first and last SIG_BYTES read, as of the last read
  private timer: NodeJS.Timeout | null = null;
  private watchers: fs.FSWatcher[] = [];
  private watchedIno = -1;
  private slicing = false;
  private stopped = false;
  private settle: NodeJS.Timeout | null = null;
  private afterSlices: (() => void)[] = [];

  constructor(file: string, opts: TailOptions) {
    this.path = file;
    this.opts = opts;
  }

  start(): this {
    this.catchUp();
    const pollMs = this.opts.pollMs ?? 1000;
    if (pollMs > 0) {
      this.timer = setInterval(() => this.check(), pollMs);
      this.timer.unref();
    }
    if (this.opts.watch ?? true) this.arm();
    return this;
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.settle) clearTimeout(this.settle);
    this.settle = null;
    for (const w of this.watchers) w.close();
    this.watchers = [];
    this.afterSlices = [];
  }

  // The file's mtime as of the last read (0 before one): no stat of its own.
  get mtime(): number {
    return Math.max(this.mtimeMs, 0);
  }

  // Runs `fn` once the backlog start() reads in slices is in: at once when there is none. A stopped tailer
  // never runs it.
  afterBacklog(fn: () => void): void {
    if (this.stopped) return;
    if (this.slicing) this.afterSlices.push(fn);
    else fn();
  }

  // The backlog, SLICE_BYTES per turn of the event loop. A small file is read at once, in start().
  private catchUp(): void {
    if (this.stopped) {
      this.slicing = false;
      return;
    }
    this.slicing = true;
    if (this.step(SLICE_BYTES).more) {
      setImmediate(() => this.catchUp());
      return;
    }
    this.slicing = false;
    const waiting = this.afterSlices;
    this.afterSlices = [];
    for (const fn of waiting) fn();
  }

  // Reads whatever is new, one slice now: more than a slice (a rewrite read again from 0, a large record) goes
  // on in slices as start()'s backlog does, and afterBacklog waits for them. Returns true when it read bytes or
  // reset. While a backlog is read in slices, the slices cover it.
  check(): boolean {
    if (this.slicing) return false;
    const r = this.step(SLICE_BYTES);
    if (r.more) {
      this.slicing = true;
      setImmediate(() => this.catchUp());
    }
    return r.changed;
  }

  private step(budget: number): { changed: boolean; more: boolean } {
    let more = false;
    let st: fs.Stats;
    try {
      st = fs.statSync(this.path);
    } catch {
      return { changed: false, more }; // not there (yet, or mid-replace): the next trigger tries again
    }
    let changed = false;
    let rewritten = st.ino !== this.ino || st.size < this.offset;
    if (!rewritten && st.size === this.offset && st.size === this.size && st.mtimeMs !== this.mtimeMs) {
      const sig = this.sigOf(st.size);
      if (sig && this.sig && sig.equals(this.sig)) this.mtimeMs = st.mtimeMs; // touched, same bytes
      else rewritten = true;
    } else if (!rewritten && this.sig && st.size > this.offset && this.size === this.offset) {
      // Grown: an append keeps the bytes read so far, a rewrite in place that grew doesn't.
      const sig = this.sigOf(this.offset);
      if (sig && !sig.equals(this.sig)) rewritten = true;
    }
    if (this.ino !== -1 && rewritten) {
      this.resetState();
      this.opts.onReset?.();
      changed = true;
    }
    this.ino = st.ino;
    if (st.size === this.offset && !rewritten) return { changed, more };
    let fd: number;
    try {
      fd = fs.openSync(this.path, 'r');
    } catch {
      return { changed, more };
    }
    try {
      const chunk = bufferOf(this.opts.chunkBytes ?? CHUNK);
      let got = 0;
      for (;;) {
        const n = fs.readSync(fd, chunk, 0, chunk.length, this.offset);
        if (n > 0) {
          this.offset += n;
          this.feed(chunk, n);
          changed = true;
          got += n;
          if (got < budget) continue;
        }
        const now = fs.fstatSync(fd);
        if (now.size > this.offset) {
          if (n > 0 && got >= budget) {
            more = true; // the slice is full: the rest comes next turn
            break;
          }
          continue; // written while we read
        }
        // At the end, also when a slice ends exactly there: what a later rewrite is told apart by.
        this.size = now.size;
        this.mtimeMs = now.mtimeMs;
        this.ino = now.ino;
        this.sig = this.sigOf(this.offset, fd);
        break;
      }
    } finally {
      fs.closeSync(fd);
    }
    if (this.watchers.length && this.ino !== this.watchedIno) this.arm();
    return { changed, more };
  }

  private resetState(): void {
    this.offset = 0;
    this.partial = null;
    this.size = -1;
    this.mtimeMs = -1;
    this.sig = null;
  }

  // The file's first and last SIG_BYTES up to `size` (both the whole file when it is small); null
  // when it can't be read.
  private sigOf(size: number, open?: number): Buffer | null {
    let fd = open;
    try {
      fd ??= fs.openSync(this.path, 'r');
      const n = Math.min(SIG_BYTES, size);
      const buf = Buffer.alloc(2 * n);
      if (fs.readSync(fd, buf, 0, n, 0) !== n || fs.readSync(fd, buf, n, n, size - n) !== n) return null;
      return buf;
    } catch {
      return null;
    } finally {
      if (open === undefined && fd !== undefined) fs.closeSync(fd);
    }
  }

  // `chunk` holds the n bytes read just before this.offset.
  private feed(chunk: Buffer, n: number): void {
    const out: JsonRecord[] = [];
    const spans: Span[] = [];
    const base = this.offset - n;
    let start = 0;
    // The search stays inside the n bytes read: the shared buffer holds an older read's bytes past them.
    const read = chunk.subarray(0, n);
    if (this.partial) {
      const nl = read.indexOf(NL);
      if (nl === -1) {
        this.partial = Buffer.concat([this.partial, chunk.subarray(0, n)]);
        return;
      }
      this.parse(Buffer.concat([this.partial, chunk.subarray(0, nl)]), 0, this.partial.length + nl, base - this.partial.length, out, spans);
      this.partial = null;
      start = nl + 1;
    }
    for (;;) {
      const nl = read.indexOf(NL, start);
      if (nl === -1) break;
      this.parse(chunk, start, nl, base + start, out, spans);
      start = nl + 1;
    }
    if (start < n) this.partial = Buffer.from(chunk.subarray(start, n));
    if (out.length) this.opts.onRecords(out, spans);
  }

  // at: the file offset of buf[start].
  private parse(buf: Buffer, start: number, end: number, at: number, out: JsonRecord[], spans: Span[]): void {
    if (end <= start) return;
    const text = buf.toString('utf8', start, end);
    if (!text.trim()) return;
    try {
      const v = JSON.parse(text);
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        out.push(v);
        spans.push({ offset: at, length: end - start });
      }
    } catch { /* a bad line is skipped */ }
  }

  private arm(): void {
    for (const w of this.watchers) w.close();
    this.watchers = [];
    const onEvent = () => {
      if (this.settle || this.stopped) return;
      this.settle = setTimeout(() => {
        this.settle = null;
        this.check();
      }, WATCH_SETTLE_MS);
      this.settle.unref?.();
    };
    for (const target of [this.path, path.dirname(this.path)]) {
      try {
        const w = fs.watch(target, { persistent: false }, onEvent);
        w.on('error', () => {});
        this.watchers.push(w);
      } catch {
        // missing file: the folder watch and the poll pick it up
      }
    }
    this.watchedIno = this.ino;
  }
}

export type SubagentEvents = {
  onAgent: (agentId: string, file: string) => void;
  onMeta: (agentId: string, meta: JsonRecord) => void;
  // After every scan (its poll, or a write in either folder): the caller reads its subagents'
  // files then, so they need no timer or watch of their own.
  onScan?: () => void;
};

// A meta that says `finished` is looked at every SLOW_META_SCANS scans; one that doesn't, at every scan.
const SLOW_META_SCANS = 10;
// A folder listed within this long of its mtime may have changed again after the listing within the mtime's
// resolution (a few ms on Linux) and kept its stamp: the next scan lists it again.
const RACY_MS = 50;

type Meta = { file: string; stamp: string; finished: boolean; skip: number };

// Watches `<session>/subagents/`, which may be created after the session starts.
// Reports each `agent-<id>.jsonl` once and each `agent-<id>.meta.json` whenever it changes. The folder is
// listed only when its stamp changed (a file added or removed) or a watch event came. The CLI rewrites a meta
// in place, which leaves the folder's stamp as it was, so each known meta is stat'ed on its own
// (docs/Claude Code transcripts.md#quirk-subagent-meta-lags-or-is-half-written).
export class SubagentWatcher {
  readonly sessionDir: string;
  readonly dir: string;
  private events: SubagentEvents;
  private pollMs: number;
  private useWatch: boolean;
  private seen = new Set<string>();
  private metas = new Map<string, Meta>();
  private dirStamp = '';
  private listedAt = 0; // when the folder was last listed (ms)
  private watched = new Map<string, fs.FSWatcher>();
  private timer: NodeJS.Timeout | null = null;
  private settle: NodeJS.Timeout | null = null;

  constructor(sessionDir: string, events: SubagentEvents, opts: { pollMs?: number; watch?: boolean } = {}) {
    this.sessionDir = sessionDir;
    this.dir = path.join(sessionDir, 'subagents');
    this.events = events;
    this.pollMs = opts.pollMs ?? 1000;
    this.useWatch = opts.watch ?? true;
  }

  start(): this {
    this.scan();
    if (this.pollMs > 0) {
      this.timer = setInterval(() => this.scan(), this.pollMs);
      this.timer.unref();
    }
    return this;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.settle) clearTimeout(this.settle);
    this.settle = null;
    for (const w of this.watched.values()) w.close();
    this.watched.clear();
  }

  // `all`: list the folder and stat every meta whatever the stamps say (a watch event).
  scan(all = false): void {
    if (this.useWatch) {
      this.watch(this.sessionDir);
      this.watch(this.dir);
    }
    let st: fs.Stats;
    try {
      st = fs.statSync(this.dir);
    } catch {
      return;
    }
    const stamp = `${st.ino}:${st.mtimeMs}`;
    if (all || stamp !== this.dirStamp || this.listedAt - st.mtimeMs < RACY_MS) {
      const at = Date.now();
      if (!this.list()) return;
      this.dirStamp = stamp;
      this.listedAt = at;
      for (const [id, m] of this.metas) this.readMeta(id, m);
    } else {
      for (const [id, m] of this.metas) if (!m.finished || ++m.skip % SLOW_META_SCANS === 0) this.readMeta(id, m);
    }
    this.events.onScan?.();
  }

  // The folder's names: new subagents reported, metas noted. False when it can't be listed.
  private list(): boolean {
    let names: string[];
    try {
      names = fs.readdirSync(this.dir).sort();
    } catch {
      return false;
    }
    for (const name of names) {
      let m = /^agent-(.+)\.meta\.json$/.exec(name);
      if (m) {
        if (!this.metas.has(m[1])) this.metas.set(m[1], { file: path.join(this.dir, name), stamp: '', finished: false, skip: 0 });
        continue;
      }
      m = /^agent-(.+)\.jsonl$/.exec(name);
      if (m && !this.seen.has(m[1])) {
        this.seen.add(m[1]);
        this.events.onAgent(m[1], path.join(this.dir, name));
      }
    }
    return true;
  }

  private readMeta(id: string, m: Meta): void {
    let stamp: string;
    try {
      const st = fs.statSync(m.file);
      stamp = `${st.ino}:${st.size}:${st.mtimeMs}`;
    } catch {
      return;
    }
    if (m.stamp === stamp) return;
    let meta: unknown;
    try {
      meta = JSON.parse(fs.readFileSync(m.file, 'utf8'));
    } catch {
      return; // half written: the next scan tries again
    }
    m.stamp = stamp;
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return;
    m.finished = (meta as JsonRecord).finished === true;
    this.events.onMeta(id, meta as JsonRecord);
  }

  private watch(dir: string): void {
    if (this.watched.has(dir)) return;
    try {
      const w = fs.watch(dir, { persistent: false }, () => this.soon());
      w.on('error', () => {
        w.close();
        this.watched.delete(dir);
      });
      this.watched.set(dir, w);
    } catch {
      // not created yet
    }
  }

  // One scan after a burst of watch events.
  private soon(): void {
    if (this.settle) return;
    this.settle = setTimeout(() => {
      this.settle = null;
      this.scan(true);
    }, WATCH_SETTLE_MS);
    this.settle.unref?.();
  }
}
