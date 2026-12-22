// The terminals of the runs Plumie holds a pseudo-terminal for, your `!` commands (bang.ts), and the
// read-only views of a detached run's output file (detached.ts, no pty). The one owner of each run's raw stream: the
// bytes the pty gave, escape sequences and all, as a terminal emulator on the page draws them. The plain
// text that the transcript, the preview and Claude see is the run's own (pty.ts PlainText); this keeps the
// raw stream beside it, the last RAW_KEEP characters, with how far in it the kept part begins, and hands
// what comes to the pages that show the run (output-views.ts `term` frames). It also takes the page's keys
// and size for the run's pty. A run's terminal stays after its end until KEPT_ENDED newer ones ended.
// Nothing here is logged or stored (a sign-in's output can hold a code).
import { keepLast } from '../../web/js/raw-cut.js';

export const RAW_KEEP = 512 * 1024;
export const KEPT_ENDED = 20;
export const TERM_TICK_MS = 16; // what comes is handed on at most this often
// The most one tick hands on: a run that writes more in a tick (`yes`) gives its last part only, as a `gap`,
// so the work per tick stays bounded however fast it writes.
export const TERM_FRAME_MAX = 256 * 1024;
export const DEFAULT_SIZE = { cols: 100, rows: 30 };

export type TermPty = { write(data: string): void; resize(cols: number, rows: number): void };
// `from`: where `data` begins in the whole stream; `to`: its end (characters). `live`: the run runs. `gap`: more
// came since the last part than a tick hands on, so `data` doesn't follow it: a page draws it in place of what it had.
export type TermPart = { id: string; data: string; from: number; to: number; live: boolean; gap?: boolean };

export class Term {
  readonly id: string;
  live = true;
  private kept = '';
  private total = 0;
  private pty: TermPty | null;
  private hub: Terms;
  private pending = '';
  private gap = false; // pending lost its start: more came in this tick than one hands on
  private tick: NodeJS.Timeout | null = null;
  private typed = ''; // the last keys typed, for interrupted()
  // A key of yours reached the run while it ran: a `!` command you typed into is yours,
  // and its end wakes no one (bang.ts BangRun.typed). The view's size is no key.
  typedInto = false;

  constructor(id: string, pty: TermPty | null, hub: Terms) {
    this.id = id;
    this.pty = pty;
    this.hub = hub;
  }

  // what the pty wrote: the terminal's output (CRLF, escapes). Both cuts land on a character and an escape
  // sequence's boundary (raw-cut.js).
  push(chunk: string): void {
    if (!chunk) return;
    this.kept += chunk;
    this.total += chunk.length;
    if (this.kept.length > RAW_KEEP * 1.25) this.kept = keepLast(this.kept, RAW_KEEP);
    this.pending += chunk;
    if (this.pending.length > TERM_FRAME_MAX * 1.25) { this.pending = keepLast(this.pending, TERM_FRAME_MAX); this.gap = true; }
    if (!this.tick) {
      this.tick = setTimeout(() => this.flush(), this.hub.tickMs);
      this.tick.unref?.();
    }
  }

  // a stream that isn't the terminal (stderr on its own pipe): its line ends as the terminal's
  pushLines(chunk: string): void {
    this.push(chunk.replace(/\r?\n/g, '\r\n'));
  }

  // the whole kept part, for a page that opens the view
  snapshot(): TermPart {
    this.flushNow();
    return { id: this.id, data: this.kept, from: this.total - this.kept.length, to: this.total, live: this.live };
  }

  input(data: string): boolean {
    if (!this.live || !this.pty) return false;
    this.typed = (this.typed + data).slice(-16);
    if (data) this.typedInto = true;
    this.pty.write(data);
    return true;
  }

  resize(cols: number, rows: number): boolean {
    if (!this.live || !this.pty) return false;
    this.pty.resize(cols, rows);
    return true;
  }

  // Ctrl-C was typed last: an exit by SIGINT (130) after it reads as stopped by you
  ctrlC(): boolean {
    return this.typed.endsWith('\x03');
  }

  end(): void {
    if (!this.live) return;
    this.flushNow();
    this.live = false;
    this.pty = null;
    this.hub.ended(this);
  }

  private flushNow(): void {
    if (this.tick) { clearTimeout(this.tick); this.flush(); }
  }

  private flush(): void {
    this.tick = null;
    let data = this.pending, gap = this.gap;
    this.pending = '';
    this.gap = false;
    if (data.length > TERM_FRAME_MAX) { data = keepLast(data, TERM_FRAME_MAX); gap = true; }
    if (data) this.hub.emit({ id: this.id, data, from: this.total - data.length, to: this.total, live: this.live, ...(gap ? { gap } : {}) });
  }
}

export class Terms {
  readonly tickMs: number;
  size = { ...DEFAULT_SIZE }; // the size a page last gave a terminal: a new run starts with it
  private terms = new Map<string, Term>();
  private ends: string[] = [];
  private listeners = new Set<(p: TermPart) => void>();

  constructor(o: { tickMs?: number } = {}) {
    this.tickMs = o.tickMs ?? TERM_TICK_MS;
  }

  // A run's terminal, from its start; one with the same id is replaced.
  open(id: string, pty: TermPty | null): Term {
    const t = new Term(id, pty, this);
    this.terms.set(id, t);
    this.ends = this.ends.filter((x) => x !== id);
    return t;
  }

  get(id: string): Term | undefined {
    return this.terms.get(id);
  }

  // a page's keys and size, for the run it shows
  input(id: string, data: string): boolean {
    return this.terms.get(id)?.input(data) ?? false;
  }

  // only a run with a pty sets the size the next run starts with, never a read-only view
  resize(id: string, cols: number, rows: number): boolean {
    const t = this.terms.get(id);
    if (!t?.resize(cols, rows)) return false;
    this.size = { cols, rows };
    return true;
  }

  // what comes, for the pages (publisher.ts)
  onPart(f: (p: TermPart) => void): () => void {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }

  emit(p: TermPart): void {
    for (const f of this.listeners) f(p);
  }

  ended(t: Term): void {
    const { to } = t.snapshot();
    this.emit({ id: t.id, data: '', from: to, to, live: false });
    this.ends.push(t.id);
    while (this.ends.length > KEPT_ENDED) this.terms.delete(this.ends.shift() as string);
  }
}
