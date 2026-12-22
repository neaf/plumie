// The output views a page can show instead of a conversation: a background shell's or a running foreground
// Bash's output file, a monitor's events, a `!` run's output, and a terminal's raw stream (terms.ts). Each
// view opens with one reset (the last part, or from where the page's had begun), then gets appends: from the
// file's size or the event index, on each flush of its chat and on a 1 s look that runs only while a page shows
// a view. Reads run one after the other per page, in order.
// Appends wait for the end of the current tick and go as one frame, and only while the page reads its socket
// (server.ts SEND_SOFT): a page that doesn't read gets them merged, and once more than APPEND_BUDGET waits, one
// reset in their place when it reads again. So a chatty run costs a slow page a bounded amount, never the 64 MB
// cut-off (server.ts SEND_HARD).
import type { Client } from './server.ts';
import { SEND_SOFT } from './server.ts';
import type { Transcripts } from './transcripts.ts';
import { outputTail, outputBefore, outputSize, readOutput, eventTail, eventsFrom, eventsBefore, findTaskFile } from './task-output.ts';
import type { OutputPart } from './task-output.ts';
import type { Terms, TermPart } from './terms.ts';
import type { Log } from './log.ts';
import { nullLog } from './log.ts';

// The most text an append may hold, and the most that waits for a page that doesn't read: past it, a reset.
export const APPEND_BUDGET = 256 * 1024;
// How soon a page that didn't read its socket is looked at again for the appends that wait.
const BEHIND_RETRY_MS = 100;

// A `!` run's output as its chat keeps it (bash-mode.ts output).
export type OwnOutput = { cmd: string; out: string; err: string; running: boolean };

export type OutputViewsOptions = {
  transcripts: Transcripts;
  clients: () => Set<Client>;
  terms?: Terms;
  // How often a shown view is looked at for more; 0 turns it off (tests).
  outputMs?: number;
  // Where the CLI keeps running shells' output files (task-output.ts tasksRoot); tests use their own.
  tasksRoot?: string;
  // A `!` run's output, or null when the chat has no such run.
  own: (sid: string, id: string) => OwnOutput | null;
  // The bytes a page may have waiting before its appends wait too (server.ts SEND_SOFT; tests set small ones).
  sendSoft?: number;
  log?: Log;
};

type Frame = { t: 'output' | 'term'; [k: string]: unknown };

// One page's view. `out`: what the page has of a file's or monitor's output, [from, to). `own`: the `!` run's
// output last sent. `term`: a run with a terminal, whose raw stream goes as `term` frames.
type View = {
  sid: string; bg: string;
  out: { file: string | null; from: number; to: number } | null;
  own?: { out: string; err: string; running: boolean } | null;
  term?: boolean;
  monitor?: boolean;
  chain?: Promise<void>; more?: boolean; // its reads, one after the other; a look for more queued
  waiting?: Frame | null; // appends merged, not sent yet
  resetDue?: boolean; // more waited than APPEND_BUDGET: a reset goes in their place
  draining?: boolean;
};

export class OutputViews {
  private opts: OutputViewsOptions;
  private views = new Map<Client, View>();
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(opts: OutputViewsOptions) {
    this.opts = opts;
    opts.terms?.onPart((p) => this.termPart(p));
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  // `view` with `bg`: the page shows a shell's or monitor's output, a `!` run or a terminal. `from`: where its
  // loaded output began, before a reload. A shell's file is the one its transcript names, else the one the CLI
  // writes while it runs, found by its task id (task-output.ts findTaskFile), so a running foreground Bash's
  // view streams its output too. `lost`: "none" when there is no file to read yet, "gone" when it can't be read.
  // Returns when the reset went (tests).
  view(client: Client, sid: string, bg: string, from?: string | null): Promise<void> {
    const v: View = { sid, bg, out: null };
    this.views.set(client, v);
    const term = this.opts.terms?.get(bg);
    if (term) v.term = true;
    // a detached process whose stdout isn't a file (detached.ts): an empty reset, which the page's view waits for
    // before it draws; a terminal opened later sends `term` parts
    else if (bg.startsWith('detached:')) v.term = true;
    else if (this.opts.own(sid, bg)) v.own = null;
    this.timers();
    const at = from && /^\d+$/.test(from) ? Number(from) : null;
    return this.run(client, v, () => this.reset(v, at));
  }

  // `earlierOutput` from a page: the part before `before` of the output it shows, as a prepend.
  earlier(client: Client, sid: string, bg: string, before: number): Promise<void> {
    const v = this.views.get(client);
    if (!v || v.sid !== sid || v.bg !== bg || !v.out) return Promise.resolve();
    return this.run(client, v, async () => {
      const o = this.opts.transcripts.outputOf(sid, bg), out = v.out;
      if (!o || !out) return null;
      const part = o.kind === 'monitor' ? eventsBefore(o.events, before) : out.file ? await outputBefore(out.file, before) : null;
      if (!part || part.to > out.from) return null;
      out.from = part.from;
      return outFrame(v, part, { prepend: true });
    });
  }

  // The page views a conversation now: its output view goes.
  leave(client: Client): void {
    if (this.views.delete(client)) this.timers();
  }

  // The pages showing an output view of the chat, with the view's id (a foreground Bash's view gets its step).
  shown(sid: string): [Client, string][] {
    return this.live().filter(([, v]) => v.sid === sid).map(([c, v]) => [c, v.bg]);
  }

  // A look for more output of each view of the chat (null: of every chat, the timer's).
  changed(sid: string | null): void {
    for (const [client, v] of this.live()) {
      if (v.term || (sid !== null && v.sid !== sid)) continue;
      if (v.own !== undefined) {
        void this.run(client, v, async () => this.ownFrame(v, false));
        continue;
      }
      if (v.more) continue;
      v.more = true;
      void this.run(client, v, async () => {
        v.more = false;
        return this.more(v);
      });
    }
  }

  closed(sid: string): void {
    for (const [c, v] of this.views) if (v.sid === sid) this.views.delete(c);
    this.timers();
  }

  // The chat has a new id; its reading started again (transcripts.ts): each view of it opens again.
  rekeyed(from: string, to: string): void {
    for (const [client, v] of this.live()) {
      if (v.sid !== from) continue;
      v.sid = to;
      void this.run(client, v, () => this.reset(v, null));
    }
  }

  // ---------- what a view gets ----------

  private async reset(v: View, from: number | null, found?: string): Promise<Frame | null> {
    const term = this.opts.terms?.get(v.bg);
    if (v.term && term) return { t: 'term', sid: v.sid, bg: v.bg, ...termFields(term.snapshot()), reset: true };
    const empty: OutputPart = { text: '', from: 0, to: 0, total: 0 };
    if (v.term) return outFrame(v, empty, { reset: true });
    if (v.own !== undefined) return this.ownFrame(v, true);
    const o = this.opts.transcripts.outputOf(v.sid, v.bg);
    if (!o) { v.out = { file: null, from: 0, to: 0 }; return outFrame(v, empty, { reset: true, lost: 'gone' }); }
    if (o.kind === 'monitor') {
      v.monitor = true;
      const part = eventTail(o.events, from);
      v.out = { file: null, from: part.from, to: part.to };
      return outFrame(v, part, { reset: true });
    }
    const file = o.file ?? found ?? (o.task ? await findTaskFile(v.sid, o.task, this.opts.tasksRoot) : null);
    v.out = { file: null, from: 0, to: 0 };
    if (!file) return outFrame(v, empty, { reset: true, lost: 'none' });
    const part = await outputTail(file, from);
    if (!part) return outFrame(v, empty, { reset: true, lost: 'gone' });
    v.out = { file, from: part.from, to: part.to };
    return outFrame(v, part, { reset: true });
  }

  private async more(v: View): Promise<Frame | null> {
    const o = this.opts.transcripts.outputOf(v.sid, v.bg), out = v.out;
    if (!o && out) return null; // none (a foreground step's view, until it moves): its reset said so once
    if (!o || !out) return this.reset(v, null);
    if (o.kind === 'monitor') {
      const part = eventsFrom(o.events, out.to);
      if (part.total < out.to) return this.reset(v, null); // the transcript was read again
      if (!part.text && part.to === out.to) return null;
      out.to = part.to;
      return outFrame(v, part, {});
    }
    if (o.file && o.file !== out.file) return this.reset(v, out.from);
    if (!out.file) { // none to read yet: looked for again by its task id, a frame only once found
      const found = o.task ? await findTaskFile(v.sid, o.task, this.opts.tasksRoot) : null;
      return found ? this.reset(v, null, found) : null;
    }
    const size = await outputSize(out.file);
    if (size < 0 || size < out.to) return this.reset(v, null); // gone, or written again from the start
    if (size === out.to) return null;
    if (size - out.to > APPEND_BUDGET) return this.reset(v, null); // more than an append holds: its last part
    const part = await readOutput(out.file, out.to, size);
    if (!part || part.to === out.to) return null;
    out.to = part.to;
    return outFrame(v, part, {});
  }

  // A `!` run's output: an append while what was sent is still its start, else a reset with all of it
  // (stdout as `text`, stderr as `err`). Its end goes as a reset too, so the page's view hears it at once.
  private ownFrame(v: View, reset: boolean): Frame | null {
    const o = this.opts.own(v.sid, v.bg);
    if (!o) return null;
    const was = v.own;
    const same = !!was && was.err === o.err && was.running === o.running;
    if (!reset && same && was.out === o.out) return null;
    v.own = { out: o.out, err: o.err, running: o.running };
    if (!reset && same && o.out.length > was.out.length && o.out.startsWith(was.out)) {
      return { t: 'output', sid: v.sid, bg: v.bg, text: o.out.slice(was.out.length), from: was.out.length, to: o.out.length, total: o.out.length };
    }
    return { t: 'output', sid: v.sid, bg: v.bg, text: o.out, err: o.err, from: 0, to: o.out.length, total: o.out.length, reset: true };
  }

  // What a terminal's pty wrote, to each page that shows it. A part after a gap (terms.ts TERM_FRAME_MAX) goes as
  // a reset with that part alone, and waits for the socket as an append does: a run that writes faster than a
  // page reads costs the page one frame of at most TERM_FRAME_MAX per tick, and nothing while it doesn't read.
  private termPart(p: TermPart): void {
    for (const [client, v] of this.live()) {
      if (v.term && v.bg === p.id) void this.run(client, v, async () => ({ t: 'term', sid: v.sid, bg: p.id, ...termFields(p), ...(p.gap ? { reset: true, gap: true } : {}) }));
    }
  }

  // ---------- sending ----------

  // One read of a page's view at a time, in order; its frame goes while the page still shows the view.
  private run(client: Client, v: View, job: () => Promise<Frame | null>): Promise<void> {
    v.chain = (v.chain ?? Promise.resolve()).then(job).then(
      (m) => { if (m && this.views.get(client) === v) this.deliver(client, v, m); },
      // a read that failed sends nothing; the next look tries again. The error's name only: never a path or text.
      (e) => { (this.opts.log ?? nullLog)('output.readFailed', { sid: v.sid, error: String((e as Error)?.name ?? 'error') }); },
    );
    return v.chain;
  }

  // A reset or a prepend goes at once (a reset makes every append that waits stale); an append waits for the tick's end.
  // A terminal's part after a gap is a reset that waits as an append does, and what comes after it merges into it.
  private deliver(client: Client, v: View, m: Frame): void {
    if (m.gap) {
      delete m.gap;
      v.waiting = m;
      v.resetDue = false;
      this.drainSoon(client, v, 0);
      return;
    }
    if (m.reset || m.prepend) {
      if (m.reset) { v.waiting = null; v.resetDue = false; }
      client.send(m);
      return;
    }
    if (v.resetDue) return;
    const merged = v.waiting ? merge(v.waiting, m, !!v.monitor) : m;
    if (!merged || sizeOf(merged) > APPEND_BUDGET) {
      v.waiting = null;
      v.resetDue = true;
    } else v.waiting = merged;
    this.drainSoon(client, v, 0);
  }

  private drainSoon(client: Client, v: View, ms: number): void {
    if (v.draining) return;
    v.draining = true;
    const go = () => { v.draining = false; this.drain(client, v); };
    if (ms === 0) setImmediate(go);
    else setTimeout(go, ms).unref?.();
  }

  private drain(client: Client, v: View): void {
    if (this.stopped || this.views.get(client) !== v || !this.opts.clients().has(client)) return;
    if (!v.waiting && !v.resetDue) return;
    if (client.buffered() > (this.opts.sendSoft ?? SEND_SOFT)) { this.drainSoon(client, v, BEHIND_RETRY_MS); return; }
    if (v.resetDue) {
      v.resetDue = false;
      v.waiting = null;
      void this.run(client, v, () => this.reset(v, null));
      return;
    }
    const m = v.waiting as Frame;
    v.waiting = null;
    client.send(m);
  }

  // Views of pages still connected; a closed page's view goes.
  private live(): [Client, View][] {
    const clients = this.opts.clients();
    for (const c of this.views.keys()) if (!clients.has(c)) this.views.delete(c);
    return [...this.views];
  }

  // The look for more runs only while a page shows a view that has one (a terminal's parts come by themselves).
  private timers(): void {
    const every = this.opts.outputMs ?? 1000;
    const want = !this.stopped && every > 0 && [...this.views.values()].some((v) => !v.term);
    if (want && !this.timer) {
      this.timer = setInterval(() => { this.changed(null); this.timers(); }, every);
      this.timer.unref?.();
    } else if (!want && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

function outFrame(v: View, part: OutputPart, how: { reset?: boolean; prepend?: boolean; lost?: string }): Frame {
  return { t: 'output', sid: v.sid, bg: v.bg, text: part.text, from: part.from, to: part.to, total: part.total, ...how };
}

const termFields = (p: TermPart) => ({ data: p.data, from: p.from, to: p.to, live: p.live });

// Two appends as one, as the page would apply them one after the other (bg-view.js applyOutput: a monitor's
// events are lines); null when the second doesn't start where the first ends.
function merge(a: Frame, b: Frame, monitor: boolean): Frame | null {
  if (a.t !== b.t || a.to !== b.from) return null;
  if (a.t === 'term') return { ...a, data: `${a.data as string}${b.data as string}`, to: b.to, live: b.live };
  const x = a.text as string, y = b.text as string;
  return { ...a, text: monitor && x && y ? `${x}\n${y}` : x + y, to: b.to, total: b.total };
}

const sizeOf = (m: Frame): number => ((m.t === 'term' ? m.data : m.text) as string).length;
