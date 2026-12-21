// Server to page: the only module that sends a chat's frames. It sends `session` meta (with `state` from
// session-state.ts), `agents`, `background`, `pending` and `removed` to every page, and `items` and the `stream`
// preview only to the pages viewing that conversation: a reset with the last WINDOW items (or from the page's
// `from`) on `view`, then upserts of changed ids, and the WINDOW items before the oldest shown on `earlier`.
// `restore` and an action's `toast` go to the page that acted, when it is still connected. The output views
// (shells, monitors, `!` runs, terminals) are output-views.ts's.
// One flush per change batch, guarded: a change made while a flush runs (status.ts hears what runs and sets the
// status) marks the chat dirty and flushes again after, so the frames of one flush always go in this order:
// `session`, `agents`, `background`, `items`, then a look for more output. Each chat's flush has its own guard: one
// that throws keeps its batch for a retry and the other chats' flushes go on.
import os from 'node:os';
import { APP } from './identity.ts';
import { transcriptStatus } from './status.ts';
import type { Running, Status, StatusDetail, Timer } from './status.ts';
import { sessionState, badgeOf, commandOf, backgroundOf, lastWordsMs, needsOf, interruptedLast } from './session-state.ts';
import type { BadgeCounter, BadgeCounts, Command, SessionState, Thread } from './session-state.ts';
import type { Transcript } from './transcript.ts';
import type { Agent, Item, PendingAsk } from './transcript-types.ts';
import { Transcripts, WINDOW, effortOf } from './transcripts.ts';
import type { ReadChanges } from './transcripts.ts';
import type { Client } from './server.ts';
import { sentOnce, frameJson } from './server.ts';
import { displayPath } from './paths.ts';
import { resolveModel } from './session.ts';
import type { BangMeta, ModelChoice, QueuedMessage, ShownBang } from './session.ts';
import type { PendingRequest } from './cards.ts';
import type { Cron, Returned } from './sdk.ts';
import { VERSION } from '../../web/js/protocol.js';
import { outputSize, readOutput } from './task-output.ts';
import { FIND_READ } from './find.ts';
import type { FindSource } from './find.ts';
import type { Terms } from './terms.ts';
import type { DetachedMeta } from './detached.ts';
import type { Files } from './made-files.ts';
import type { Log } from './log.ts';
import { nullLog } from './log.ts';
import { OutputViews } from './output-views.ts';

export { WINDOW } from './transcripts.ts';
export const RECHECK_MS = 60_000;
// How soon a chat whose flush threw is flushed again, with the batch it kept.
export const RETRY_MS = 1000;

// A chat's permission mode as session.ts knows it: `now` its process's (or the one its next process starts in),
// `usual` the one a start without a mode takes in its folder, `offer` the modes its folder's settings allow.
export type ModeView = { now: string | null; usual: string | null; offer: string[] };

export type SessionMeta = {
  id: string; title: string; name: string; now: string; cwd: string; prs: unknown[];
  state: SessionState; model: unknown; effort: unknown;
  // The permission mode it runs in, or starts in at its next process (session.ts setMode), and the ones
  // "Change mode…" offers; null until known.
  mode: string | null; modes: string[];
  ask: PendingAsk | null; outbox: QueuedMessage[]; bang: ShownBang | null; bangs: BangMeta[];
  gone: boolean; // its folder was checked and isn't there
  crons: Cron[]; // its process's scheduled tasks (session.ts setCrons)
  detached: DetachedMeta[]; // the processes Claude left running past its Bash calls (detached.ts)
  mem: number | null; // its processes' memory in bytes, as shown (resources.ts); null with none
  files: { gone: string[] }; // the files Claude made that are gone (made-files.ts)
  newFolder: boolean; // a new chat whose own folder is made with its first message (session.ts newFolderIn)
  // Whether other chats reach it (session.ts Reach): 'awake' while its process runs, 'asleep' when Wake could
  // start one, '' neither; `peer`: it took part in cross-chat messaging.
  reach: '' | 'awake' | 'asleep';
  peer: boolean;
};

// What a chat shows that it owns itself (session.ts): its queued messages and its `!` run, and
// what it makes of the prompt and bash items that just landed (before the meta is built).
export type Shown = {
  outbox(): QueuedMessage[];
  bang(): ShownBang | null;
  bangs(): BangMeta[]; // its `!` runs for the background panel
  bangOutput(id: string): { cmd: string; out: string; err: string; running: boolean } | null; // one run's, for its shell view
  landed(items: Item[]): void;
  crons?(): Cron[]; // its process's scheduled tasks
  newFolder?(): boolean; // it waits for a folder of its own, made with its first message
  reach?(): '' | 'awake' | 'asleep'; // whether other chats reach it
  peer?(): boolean; // it took part in cross-chat messaging
};

export type PublisherOptions = {
  transcripts: Transcripts;
  clients: () => Set<Client>;
  home?: string; // for `~` in paths; the fixtures use their own
  // A turn running by the transcript alone ends after QUIET_MS without a change: the chats whose state can
  // change with time alone are flushed this often to notice. 0 turns it off (tests).
  recheckMs?: number;
  // How often a shown shell's output file is looked at for more; 0 turns it off (tests).
  outputMs?: number;
  // Where the CLI keeps running shells' output files (task-output.ts tasksRoot); tests use their own.
  tasksRoot?: string;
  // The title and Now line Claude wrote for a chat, and whether you wait on what runs (state.json `written`).
  written?: (sid: string) => { title?: string; now?: string; waiting?: boolean } | undefined;
  // settings.model: what a chat with no choice and no model in its transcript starts with.
  defaultModel?: () => string | undefined;
  // Whether a helper's deliverable was marked reviewed (state.json `reviewed`).
  reviewed?: (agentId: string) => boolean;
  // The Dock badge's count: each chat's share is set whenever its state is worked out.
  badge?: BadgeCounter;
  // What runs by the transcript changed: helpers and forks, the main turn and its ask.
  onRunning?: (sid: string, r: Running) => void;
  // A background shell, monitor or helper of the chat stopped running.
  onWorkEnded?: (sid: string) => void;
  // The sidebar's layout (layout.ts), for the `session` frame of an id that changed.
  layout?: () => unknown;
  // The terminals of the runs Plumie holds a pty for (terms.ts): a page that shows one gets `term` frames.
  terms?: Terms;
  // A chat's detached processes (detached.ts); their views are terminals in `terms`.
  detached?: (sid: string) => DetachedMeta[];
  // A chat's memory as shown (resources.ts), null with no process.
  mem?: (sid: string) => number | null;
  // The files Claude made in a chat (made-files.ts): the created ones not opened yet, and the gone ones.
  files?: (sid: string, items: Item[], cwd: string) => Files;
  // What the Dock badge counts per chat (session-state.ts badgeOf; main.ts --badge); BADGE_DEFAULT without it.
  badgeCounts?: BadgeCounts;
  log?: Log;
  // The clock and the one-shot timer (tests pass fake ones).
  now?: () => number;
  timer?: Timer;
};

// What `hello` carries besides the chats and their cards (main.ts gathers it).
export type Hello = { code: string; layout: unknown; menu: unknown; ui: unknown; update: boolean };

// A page's view of a conversation (`agent` null for the main one). A page that shows an output instead has
// its view in output-views.ts; a page has one or the other.
type Sub = { sid: string; agent: string | null; from: number };
type Pub = {
  id: string;
  status: Status | null; statusAt: number; statusDetail: StatusDetail; // set by session.ts; null: from the transcript
  choice: ModelChoice | null; pending: PendingRequest[]; held: string[]; stream: string | null;
  mode: ModeView | null; // set by session.ts; the transcript's mode shows between `now` and `usual`
  sent: string; // the last `session` frame sent, as JSON
  ran: string; // the last Running given to onRunning
  working: Set<string>; // background work and helpers seen running, to tell when one ends
  since: Map<string, number>; // tool use id -> when a running tool started, from the SDK's tool_progress
  cancelCmd: (() => void) | null; cmdDue: number; // a flush when the step the main turn waits on has run COMMAND_MS
  timed: boolean; // its state can change with time alone: the recheck flushes it
  carry: ReadChanges | null; // the batch of a flush that threw, flushed again with the next one
  failing: boolean; // its last flush threw (logged once until one works)
  cancelRetry: (() => void) | null;
  shown: Shown | null;
  queued: boolean;
  gone: boolean;
};

const realTimer: Timer = (fn, ms) => {
  const t = setTimeout(fn, ms);
  t.unref?.();
  return () => clearTimeout(t);
};

export class Publisher {
  private opts: PublisherOptions;
  private transcripts: Transcripts;
  private home: string;
  private log: Log;
  private now: () => number;
  private timer: Timer;
  private pubs = new Map<string, Pub>();
  private subs = new Map<Client, Sub>();
  private outputs: OutputViews;
  private flushing = false;
  private stopped = false;
  private dirty = new Set<string>();
  private recheck: NodeJS.Timeout | null = null;

  constructor(opts: PublisherOptions) {
    this.opts = opts;
    this.transcripts = opts.transcripts;
    this.home = opts.home ?? os.homedir();
    this.log = opts.log ?? nullLog;
    this.now = opts.now ?? Date.now;
    this.timer = opts.timer ?? realTimer;
    this.outputs = new OutputViews({
      transcripts: opts.transcripts, clients: opts.clients, terms: opts.terms, outputMs: opts.outputMs, tasksRoot: opts.tasksRoot,
      own: (sid, id) => this.pubs.get(sid)?.shown?.bangOutput(id) ?? null,
    });
    this.transcripts.listen({
      changed: (sid) => this.changed(sid),
      closed: (sid) => this.closed(sid),
      rekeyed: (from, to) => this.rekeyed(from, to),
    });
    const every = opts.recheckMs ?? RECHECK_MS;
    if (every > 0) {
      this.recheck = setInterval(() => this.recheckTimed(), every);
      this.recheck.unref?.();
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.recheck) clearInterval(this.recheck);
    this.recheck = null;
    this.outputs.stop();
    for (const p of this.pubs.values()) { this.armCommand(p, null); p.cancelRetry?.(); p.cancelRetry = null; }
  }

  // ---------- sending ----------

  // To every page, turned into JSON once for all of them.
  broadcast(msg: object): void {
    const frame = sentOnce(msg);
    for (const c of this.opts.clients()) c.send(frame);
  }

  // A reply to the page that asked (`recent`, `preview`, `menu`, an action's `ack`, ...).
  reply(client: Client, msg: object): void {
    client.send(msg);
  }

  // The first frame a page gets once its token is taken (server.ts): everything it shows, with the
  // protocol version (a page of another version reloads) and the daemon's code hash.
  hello(client: Client, rest: Hello): void {
    client.send({ t: 'hello', v: VERSION, code: rest.code, sessions: this.sessions(), pending: this.pending(), layout: rest.layout, menu: rest.menu, ui: rest.ui, update: rest.update });
  }

  // A chat started `sid` (agent-tools.ts start_session): a page viewing `from` switches to it.
  started(sid: string, from: string): void {
    this.broadcast({ t: 'started', sid, from });
  }

  // The sidebar's layout, whole, after it changed (layout.ts).
  layout(layout: unknown): void {
    this.broadcast({ t: 'layout', layout });
  }

  // A toast to the page that acted, or to every page when none did or it is gone.
  toast(text: string, to?: Client | null): void {
    this.toActing({ t: 'toast', text }, to);
  }

  // Messages that didn't go, back to the message box of the page that sent them:
  // their texts, and `images` (each `{mediaType, data, n?}`) when they carried pasted ones.
  restore(sid: string, back: Returned[], to?: Client | null): void {
    if (!back.length) return;
    const texts = back.map((b) => b.text).filter((t) => t.trim());
    const images = back.flatMap((b) => b.images).map((im) => ({ mediaType: im.mediaType, data: im.data, ...(im.n !== undefined ? { n: im.n } : {}) }));
    this.toActing({ t: 'restore', sid, texts, ...(images.length ? { images } : {}) }, to);
  }

  private toActing(msg: object, to?: Client | null): void {
    if (to && this.opts.clients().has(to)) to.send(msg);
    else this.broadcast(msg);
  }

  // ---------- what chats set ----------

  // The chat's own state (session.ts) joins its meta.
  attach(sid: string, shown: Shown): void {
    const p = this.pub(sid);
    if (p) p.shown = shown;
  }

  // detail: the queued count and the retry of status.ts, for the page's words.
  setStatus(sid: string, status: Status, at = this.now(), detail: StatusDetail = {}): void {
    const p = this.pub(sid);
    if (!p) return;
    p.status = status;
    p.statusAt = at;
    p.statusDetail = detail;
    this.changed(sid);
  }

  // Its folder is gone, or back (session.ts checkFolder).
  setGone(sid: string, gone: boolean): void {
    const p = this.pub(sid);
    if (!p) return;
    p.gone = gone;
    this.changed(sid);
  }

  // The model and effort you chose (session.ts), shown over the transcript's.
  setChoice(sid: string, choice: ModelChoice | null): void {
    const p = this.pub(sid);
    if (!p) return;
    p.choice = choice;
    this.changed(sid);
  }

  // The permission mode as the chat knows it (session.ts): its process's, or the one its next process starts in.
  // `quiet`: kept for the next frame, none sent for it alone.
  setMode(sid: string, mode: ModeView | null, quiet = false): void {
    const p = this.pub(sid);
    if (!p) return;
    p.mode = mode;
    if (!quiet) this.changed(sid);
  }

  setPending(sid: string, request: PendingRequest): void {
    const p = this.pub(sid);
    if (!p) return;
    p.pending = [...p.pending.filter((r) => r.id !== request.id), request];
    this.broadcast({ t: 'pending', sid, request });
    this.queue(sid); // needs you, and on what: after the card count reaches the status (cards.ts)
  }

  clearPending(sid: string, id: string): void {
    const p = this.pub(sid);
    if (!p || !p.pending.some((r) => r.id === id)) return;
    p.pending = p.pending.filter((r) => r.id !== id);
    this.broadcast({ t: 'pending', sid, cleared: id });
    this.queue(sid);
  }

  // The streaming preview: its text goes to the pages viewing the main conversation, which get the current
  // text when they start viewing it; its clear goes to every page, so none keeps an old preview (hello carries
  // each chat's).
  setStream(sid: string, text: string | null): void {
    const p = this.pub(sid);
    if (!p) return;
    p.stream = text;
    if (text === null) { this.broadcast({ t: 'stream', sid, clear: true }); return; }
    const frame = sentOnce({ t: 'stream', sid, text });
    for (const [client, sub] of this.liveSubs()) if (sub.sid === sid && sub.agent === null) client.send(frame);
  }

  // The messages sent while a card waits, held behind it ("Queued until you answer the card above").
  setHeld(sid: string, texts: string[]): void {
    const p = this.pub(sid);
    if (!p) return;
    p.held = texts;
    this.broadcast({ t: 'session', id: sid, held: texts });
  }

  // The SDK's tool_progress for a running tool of a chat Plumie drives (main or helper). It carries only the
  // elapsed seconds (sdk.d.ts SDKToolProgressMessage, no output), so the tool's start is now minus those. Kept
  // once per tool, until the tool ends: the page's timer counts from it, so later ones change nothing. The tool's
  // item goes again to the pages that show it, with `since` (ISO). The chat's state goes again too: a running
  // command's time counts from it.
  toolProgress(sid: string, toolUseId: string, elapsedSeconds: number, now = this.now()): void {
    const p = this.pub(sid);
    if (!p || p.since.has(toolUseId) || !Number.isFinite(elapsedSeconds) || elapsedSeconds < 0) return;
    p.since.set(toolUseId, now - Math.round(elapsedSeconds * 1000));
    for (const [client, sub] of this.liveSubs()) {
      if (sub.sid !== sid) continue;
      const t = this.transcripts.get(sid, sub.agent);
      if (t) this.sendUpserts(client, sub, t, [toolUseId]);
    }
    this.changed(sid); // a command's time counts from here (session-state.ts commandOf)
  }

  // "Mark reviewed" (the caller stores it): the helper's line and its chat's count change.
  reviewed(agentId: string): void {
    for (const sid of this.transcripts.ids()) {
      const a = this.transcripts.get(sid)?.getAgent(agentId);
      if (!a) continue;
      this.broadcast({ t: 'agents', sid, upsert: this.agentsOut([a]) });
      this.changed(sid);
    }
  }

  // ---------- what pages ask ----------

  // `view` from a page: it now watches this conversation, and gets it from the start. `from` is the
  // oldest item the page had loaded for it (its earlier items, ui.js): one reset from that item to
  // the end, so the page renders once. Without it, or when it is gone or within the last WINDOW,
  // the last WINDOW items. With `bg`, an output view instead (output-views.ts).
  view(client: Client, sid: string, agent: string | null, from?: string | null, bg?: string | null): Promise<void> | void {
    if (bg) {
      this.subs.delete(client);
      return this.outputs.view(client, sid, bg, from);
    }
    this.outputs.leave(client);
    const sub: Sub = { sid, agent: agent || null, from: 0 };
    this.subs.set(client, sub);
    this.sendReset(client, sub, from);
    const text = this.pubs.get(sid)?.stream ?? null;
    if (sub.agent === null && text !== null) client.send({ t: 'stream', sid, text });
  }

  // `earlier` from a page: the WINDOW items before `before` (the oldest item it shows), sent with
  // `prepend`. The page's window grows to them, so later upserts of those items reach it too.
  // A reply only for the conversation the page views, and only while `before` is still in it
  // (after a rewrite the page gets a reset instead). Returns how many items went out.
  earlier(client: Client, sid: string, agent: string | null, before: string): number {
    const sub = this.subs.get(client);
    if (!sub || sub.sid !== sid || sub.agent !== (agent || null)) return 0;
    const t = this.transcripts.get(sub.sid, sub.agent);
    if (!t) return 0;
    const end = t.items.findIndex((i) => i.id === before);
    if (end < 0) return 0;
    const start = Math.max(0, end - WINDOW);
    sub.from = Math.min(sub.from, start);
    const upsert = this.dress(sid, t.items.slice(start, end));
    client.send({ t: 'items', sid: sub.sid, agent: sub.agent, upsert, total: t.total, reset: false, prepend: true });
    return upsert.length;
  }

  // `earlierOutput` from a page: the part before `before` of the output it shows.
  earlierOutput(client: Client, sid: string, bg: string, before: number): Promise<void> {
    return this.outputs.earlier(client, sid, bg, before);
  }

  // `toolOutput` from a page: the full result of one tool (transcripts.ts reads it again). A toast
  // when the file is gone or was rewritten.
  async toolOutput(client: Client, sid: string, agent: string | null, toolUseId: string): Promise<boolean> {
    const text = await this.transcripts.resultText(sid, agent, toolUseId);
    if (text === null) {
      client.send({ t: 'toast', text: `${APP.name} couldn't read that result again: the transcript file is gone or was rewritten.` });
      return false;
    }
    client.send({ t: 'toolOutput', sid, agent: agent || null, toolUseId, text });
    return true;
  }

  // What `find` searches in a view (find.ts): a conversation's items (`view` a helper's id, null for the
  // main one), else a `!` run's output, a monitor's events, or a shell's output file's last FIND_READ bytes.
  async findSource(sid: string, view: string | null): Promise<FindSource | null> {
    const t = this.transcripts.get(sid, view);
    if (t) return { items: t.items };
    if (view === null) return null;
    const own = this.pubs.get(sid)?.shown?.bangOutput(view);
    if (own) return { id: view, text: own.err ? `${own.out}\n${own.err}` : own.out };
    const o = this.transcripts.outputOf(sid, view);
    if (!o) return null;
    if (o.kind === 'monitor') return { id: view, text: o.events.map((e) => e.text).join('\n') };
    if (!o.file) return { id: view, text: '' };
    const size = await outputSize(o.file);
    const part = size < 0 ? null : await readOutput(o.file, Math.max(0, size - FIND_READ), size, true);
    return { id: view, text: part ? part.text : '' };
  }

  // ---------- what others read ----------
  // Reads build what they return and change nothing: no timer is armed by a read.

  meta(id: string): SessionMeta | undefined {
    const p = this.pub(id);
    return p && this.build(p).meta;
  }

  // The chats part of `hello`: meta, status, helpers, background work and the stream preview.
  sessions(): object[] {
    return this.transcripts.ids().map((id) => {
      const p = this.pub(id) as Pub;
      const t = this.transcripts.get(id) as Transcript;
      return { ...this.build(p).meta, agents: this.agentsOut(t.agents()), background: t.background(), stream: p.stream, held: p.held };
    });
  }

  pending(): { sid: string; request: PendingRequest }[] {
    return this.transcripts.ids().flatMap((sid) => (this.pubs.get(sid)?.pending ?? []).map((request) => ({ sid, request })));
  }

  // For the writer: the transcript's work lines (transcripts.ts), the scheduled jobs, then the cards waiting on you, ours
  // or the one another process asks, so the Now line says so. Undefined when it isn't open.
  work(id: string): string[] | undefined {
    const out = this.transcripts.work(id);
    const p = this.pub(id);
    if (!out || !p) return undefined;
    const cut = (v: unknown) => String(v ?? '').split('\n')[0].slice(0, 80);
    // the scheduled jobs, which count like background work for Waiting
    for (const c of p.shown?.crons?.() ?? []) out.push(`scheduled job “${cut(c.prompt)}”: ${c.recurring ? 'recurring' : 'once'}, cron ${cut(c.schedule)}`);
    // the detached runs that still run, by their Bash call's name (detached.ts)
    for (const d of this.opts.detached?.(id) ?? []) if (d.end === null) out.push(`detached process “${cut(d.description || d.cmd)}”: running`);
    for (const r of p.pending) {
      const input = (r.input && typeof r.input === 'object' ? r.input : {}) as Record<string, unknown>;
      const qs = Array.isArray(input.questions) ? input.questions as { question?: unknown }[] : [];
      out.push(r.kind === 'question' ? `card waiting for you: question “${cut(qs[0]?.question)}”${qs.length > 1 ? ` and ${qs.length - 1} more` : ''}`
        : r.kind === 'plan' ? 'card waiting for you: approve the plan or ask for changes'
          : `card waiting for you: allow ${cut(r.toolName)} “${cut(input.description || input.command || input.file_path || r.title)}”`);
    }
    const ask = this.askOf(p, this.transcripts.running(p.id));
    if (ask) {
      out.push(ask.kind === 'plan' ? 'card waiting for you: approve the plan or ask for changes'
        : `card waiting for you: question “${cut(ask.qs?.[0]?.q)}”${(ask.qs?.length ?? 0) > 1 ? ` and ${ask.qs!.length - 1} more` : ''}`);
    }
    return out;
  }

  // ---------- the flush ----------

  // Something a chat shows changed: its frames go now, or right after the flush that runs.
  changed(sid: string): void {
    this.dirty.add(sid);
    if (this.flushing) return;
    this.flushing = true;
    try {
      while (this.dirty.size) {
        const [next] = this.dirty;
        this.dirty.delete(next);
        try {
          this.flush(next);
        } catch (e) {
          this.flushFailed(next, e);
        }
      }
    } finally {
      this.flushing = false;
    }
  }

  // A flush after the current task (a card's count reaches the status first).
  private queue(sid: string): void {
    const p = this.pubs.get(sid);
    if (!p || p.queued) return;
    p.queued = true;
    queueMicrotask(() => {
      p.queued = false;
      this.changed(p.id);
    });
  }

  // The 60 s look: only the chats whose state can change with time alone (a turn by the transcript that goes
  // quiet, an ask that goes stale, a report that stops waiting, a monitor past its timeout).
  private recheckTimed(): void {
    for (const id of this.transcripts.ids()) {
      const p = this.pubs.get(id);
      if (!p || p.timed) this.changed(id);
    }
  }

  // A flush that threw: its batch stays in `carry` and goes with a flush after RETRY_MS (or the next change);
  // logged once until a flush of that chat works again.
  private flushFailed(sid: string, e: unknown): void {
    const p = this.pubs.get(sid);
    if (!p) return;
    if (!p.failing) this.log('publisher.flushFailed', { error: String((e as Error)?.name ?? 'error') });
    p.failing = true;
    if (this.stopped || p.cancelRetry) return;
    p.cancelRetry = this.timer(() => { p.cancelRetry = null; if (this.pubs.get(p.id) === p) this.changed(p.id); }, RETRY_MS);
  }

  private flush(sid: string): void {
    const p = this.pub(sid);
    const t = this.transcripts.get(sid);
    if (!p || !t) return;
    const ch = mergeChanges(p.carry, this.transcripts.takeChanges(sid));
    if (!ch) return;
    p.carry = ch; // kept until this flush ends: one that throws loses nothing
    // What landed: the chat settles its queued messages and its `!` run against the new items.
    const ids = new Set(ch.items);
    p.shown?.landed(ids.size ? t.items.slice(-ids.size - 8).filter((i) => ids.has(i.id)) : []);
    this.trimSince(p, t, ch);
    // What runs by the transcript first: the status it sets is in this flush's meta.
    const ran = this.transcripts.running(sid);
    const ranKey = `${ran.agents}:${ran.turn}:${ran.ask?.toolUseId ?? ''}:${ran.apiError?.text ?? ''}`;
    if (ranKey !== p.ran) {
      p.ran = ranKey;
      this.opts.onRunning?.(sid, ran);
    }
    if (this.pubs.get(sid) !== p) return; // closed or moved meanwhile
    this.sendMeta(p);
    if (ch.agents.length) {
      this.broadcast({ t: 'agents', sid, upsert: this.agentsOut(ch.agents.map((id) => t.getAgent(id)).filter((a): a is Agent => Boolean(a))) });
    }
    if (ch.background.length) {
      this.broadcast({ t: 'background', sid, upsert: ch.background.map((id) => t.getBackground(id)).filter(Boolean) });
    }
    this.sendItems(sid, t, ch);
    this.outputs.changed(sid);
    // A shell, monitor or helper that was running ended (often between turns): the writer
    // looks again, as after a turn, so the Now line doesn't keep saying it runs.
    let ended = false;
    const track = (key: string, running: boolean) => {
      if (running) p.working.add(key);
      else if (p.working.delete(key)) ended = true;
    };
    for (const id of ch.background) { const b = t.getBackground(id); if (b) track(`b:${id}`, b.status === 'running'); }
    for (const id of ch.agents) { const a = t.getAgent(id); if (a) track(`a:${id}`, a.running); }
    // after a rewrite, work the transcript no longer has ended too
    if (ch.reset) {
      for (const key of p.working) {
        const gone = key.startsWith('a:') ? !t.getAgent(key.slice(2)) : !t.getBackground(key.slice(2));
        if (gone) { p.working.delete(key); ended = true; }
      }
    }
    p.carry = null;
    p.failing = false;
    if (ended) this.opts.onWorkEnded?.(sid);
  }

  // The `session` frame, when it differs from the last one sent; the badge share and the command timer with it.
  private sendMeta(p: Pub): void {
    const { meta, due, timed } = this.build(p);
    this.armCommand(p, due);
    p.timed = timed;
    this.opts.badge?.set(p.id, badgeOf(meta.state, this.opts.badgeCounts));
    const frame = sentOnce({ t: 'session', ...meta });
    const text = frameJson(frame);
    if (text === p.sent) return;
    p.sent = text;
    this.broadcast(frame);
  }

  private sendItems(sid: string, t: Transcript, ch: ReadChanges): void {
    // the shell view of Claude's foreground Bash: its step is a main item, sent as it changes
    if (!ch.reset) {
      for (const [client, bg] of this.outputs.shown(sid)) {
        if (ch.items.includes(bg)) this.sendUpserts(client, { sid, agent: null, from: 0 }, t, [bg]);
      }
    }
    for (const [client, sub] of this.liveSubs()) {
      if (sub.sid !== sid) continue;
      if (sub.agent === null) {
        if (ch.reset) this.sendReset(client, sub);
        else this.sendUpserts(client, sub, t, ch.items);
        continue;
      }
      const child = this.transcripts.get(sid, sub.agent), c = ch.children.get(sub.agent);
      if (!child || !c) continue;
      if (c.reset) this.sendReset(client, sub);
      else this.sendUpserts(client, sub, child, c.items);
    }
  }

  // A tool's start goes when it stops running; after a rewrite of the chat or a helper, so does one the
  // transcripts no longer have.
  private trimSince(p: Pub, t: Transcript, ch: ReadChanges): void {
    if (!p.since.size) return;
    const ends = (i: Item | null | undefined) => !!i && (i.k !== 'tool' || i.state !== 'running');
    if (ch.reset || [...ch.children.values()].some((c) => c.reset)) {
      const threads = [t, ...t.agents().map((a) => this.transcripts.get(p.id, a.id)).filter((x): x is Transcript => !!x)];
      for (const id of p.since.keys()) {
        const i = threads.map((tr) => tr.get(id)).find(Boolean);
        if (!i || ends(i)) p.since.delete(id);
      }
      return;
    }
    const check = (tr: Transcript | null, ids: string[]) => {
      for (const id of ids) if (p.since.has(id) && ends(tr?.get(id))) p.since.delete(id);
    };
    check(t, ch.items);
    for (const [aid, c] of ch.children) check(this.transcripts.get(p.id, aid), c.items);
  }

  // ---------- the reading set's events ----------

  private closed(id: string): void {
    const p = this.pubs.get(id);
    if (p) { this.armCommand(p, null); p.cancelRetry?.(); }
    this.pubs.delete(id);
    this.dirty.delete(id);
    this.opts.badge?.drop(id);
    for (const [c, sub] of this.subs) if (sub.sid === id) this.subs.delete(c);
    this.outputs.closed(id);
    this.broadcast({ t: 'removed', id });
  }

  // The whole record moves (status, cards, held messages, the stream preview, the choice, the work
  // seen running, the chat's own state); the reading started again (transcripts.ts). The pages
  // viewing it move, and `session` goes with `replaces` once, with the layout that has the new id
  // (layout.ts), so the sidebar keeps the row in its place.
  private rekeyed(from: string, to: string): void {
    const p = this.pubs.get(from);
    this.pubs.delete(from);
    this.dirty.delete(from);
    this.opts.badge?.drop(from);
    const next = p ?? this.pub(to);
    if (!next) return;
    next.id = to;
    next.ran = '';
    this.pubs.set(to, next);
    const { meta, due, timed } = this.build(next);
    this.armCommand(next, due);
    next.timed = timed;
    next.sent = frameJson(sentOnce({ t: 'session', ...meta }));
    this.opts.badge?.set(to, badgeOf(meta.state, this.opts.badgeCounts));
    const layout = this.opts.layout?.();
    this.broadcast({ t: 'session', replaces: from, ...meta, ...(layout ? { layout } : {}) });
    for (const [client, sub] of this.liveSubs()) {
      if (sub.sid !== from) continue;
      sub.sid = to;
      sub.agent = null;
      this.sendReset(client, sub);
    }
    this.outputs.rekeyed(from, to);
  }

  // ---------- helpers ----------

  private pub(sid: string): Pub | undefined {
    let p = this.pubs.get(sid);
    if (p || !this.transcripts.has(sid)) return p;
    p = {
      id: sid, status: null, statusAt: 0, statusDetail: {}, choice: null, pending: [], held: [], stream: null, mode: null,
      sent: '', ran: '', working: new Set(), since: new Map(), cancelCmd: null, cmdDue: 0, timed: true,
      carry: null, failing: false, cancelRetry: null, shown: null, queued: false, gone: false,
    };
    this.pubs.set(sid, p);
    return p;
  }

  // The question or plan another process asks, which the page shows read-only. Only while it is what makes the
  // chat need you: not with a request of ours, nor for an ask our own process left behind (status.ts gives that
  // no waiting, and the page reads "Not answered").
  private askOf(p: Pub, ran: Running): PendingAsk | null {
    const status: Status = p.status ?? transcriptStatus(ran);
    return status === 'waiting' && !p.pending.length ? ran.ask ?? null : null;
  }

  // The chat's meta; `due`: when the command the main turn waits on reaches COMMAND_MS (the caller arms the
  // flush); `timed`: its state can change with time alone.
  private build(p: Pub): { meta: SessionMeta; due: number | null; timed: boolean } {
    const t = this.transcripts.get(p.id) as Transcript;
    const now = this.now();
    const first = t.items.find((i) => i.k === 'you')?.text ?? '';
    const w = this.opts.written?.(p.id);
    const ran = this.transcripts.running(p.id);
    const status: Status = p.status ?? transcriptStatus(ran);
    const agents = t.agents();
    let statusAt = p.statusAt;
    if (!p.status) {
      statusAt = this.transcripts.lastAt(p.id);
      // your turn after background helpers: its age counts from when the last one finished
      for (const a of agents) if (a.end && !a.running) statusAt = Math.max(statusAt, Date.parse(a.end) || 0);
      if (ran.ask?.since) statusAt = ran.ask.since;
    }
    const ask = this.askOf(p, ran);
    // your rename, then Claude's title, then the CLI's ai-title, then the first prompt
    const title = t.customTitle || w?.title || t.aiTitle || first.split('\n')[0].slice(0, 80) || 'New session';
    const files = this.opts.files?.(p.id, t.items, this.transcripts.cwdOf(p.id)) ?? { ready: [], gone: [] };
    // the chat's own mode, else the transcript's last, else the one a start without one takes (sdk.ts ModeSettings)
    const mode = p.mode?.now ?? t.permissionMode ?? p.mode?.usual ?? null;
    const modes = p.mode?.offer ?? [];
    const { command, due } = this.commandOf(p, t, agents, now);
    const crons = p.shown?.crons?.() ?? [];
    // From the transcript until a chat sets it: working while helpers or forks run, else your turn, or the main
    // turn runs in another process (status.ts transcriptStatus). The page shows what session-state.ts makes of it.
    const state = sessionState({ status, at: statusAt, detail: p.statusDetail }, {
      pending: p.pending.map((r) => needsOf(r.kind)),
      ask,
      interrupted: interruptedLast(t.items),
      command,
      background: this.backgroundOf(t, agents, now),
      scheduled: crons.length, // counted like background work for Waiting
      waiting: w?.waiting === true, // the writer's answer
      review: agents.filter((a) => a.finished && this.toReview(a)).length,
      ready: files.ready.length, // the files Claude created that are still there and not marked read, for `--badge ready` (made-files.ts)
      // a status from Plumie's own process, not the transcript alone nor a terminal that holds it
      driven: p.status !== null && !p.statusDetail.terminal && !p.statusDetail.external,
    });
    const meta: SessionMeta = {
      id: p.id,
      title,
      // The CLI's own name for it (its ai-title), shown small in the header so you recognise its terminal tab;
      // only while another process (a terminal) holds it, not in a chat Plumie runs, which has no tab, and left
      // out while it is the title itself.
      name: t.aiTitle && t.aiTitle !== title && (p.statusDetail.terminal || p.statusDetail.external) ? t.aiTitle : '',
      now: w?.now ?? '',
      cwd: displayPath(this.transcripts.cwdOf(p.id), this.home),
      prs: t.prs,
      state,
      ask,
      ...resolveModel(p.choice, { model: typeof t.requestedModel === 'string' ? t.requestedModel : null, effort: effortOf(t.effort) }, this.opts.defaultModel?.()),
      mode, modes: mode && modes.length && !modes.includes(mode) ? [...modes, mode] : modes,
      outbox: p.shown?.outbox() ?? [],
      bang: p.shown?.bang() ?? null,
      bangs: p.shown?.bangs() ?? [],
      gone: p.gone,
      crons,
      detached: (this.opts.detached?.(p.id) ?? []).map((d) => (d.path ? { ...d, path: displayPath(d.path, this.home) } : d)),
      mem: this.opts.mem?.(p.id) ?? null,
      files: { gone: files.gone },
      newFolder: p.shown?.newFolder?.() ?? false,
      reach: p.shown?.reach?.() ?? '',
      peer: p.shown?.peer?.() ?? false,
    };
    const timed = p.status === null || state.light === 'green' || state.background > 0 || state.resting
      || ran.turn || ran.agents > 0 || !!ran.ask;
    return { meta, due, timed };
  }

  // Items as the pages get them: a running tool whose start is known carries it as `since`.
  private dress(sid: string, items: Item[]): Item[] {
    const since = this.pubs.get(sid)?.since;
    if (!since?.size) return items;
    return items.map((i) => {
      const at = i.k === 'tool' && i.state === 'running' ? since.get(i.id) : undefined;
      return at === undefined ? i : { ...i, since: new Date(at).toISOString() } as Item;
    });
  }

  private sendReset(client: Client, sub: Sub, from?: string | null): void {
    const t = this.transcripts.get(sub.sid, sub.agent);
    const at = t && from ? t.items.findIndex((i) => i.id === from) : -1;
    const v = !t ? { items: [], total: 0 }
      : at >= 0 && at < t.items.length - WINDOW ? { items: t.items.slice(at), total: t.items.length } : t.view(WINDOW);
    sub.from = v.total - v.items.length;
    client.send({ t: 'items', sid: sub.sid, agent: sub.agent, upsert: this.dress(sub.sid, v.items), total: v.total, reset: true });
  }

  private sendUpserts(client: Client, sub: Sub, t: Transcript, changed: string[]): void {
    if (!changed.length) return;
    const ids = new Set(changed);
    const upsert: Item[] = this.dress(sub.sid, t.items.slice(sub.from).filter((i) => ids.has(i.id)));
    if (upsert.length) client.send({ t: 'items', sid: sub.sid, agent: sub.agent, upsert, total: t.total, reset: false });
  }

  // Subscriptions of pages still connected; a closed page's subscription goes.
  private liveSubs(): [Client, Sub][] {
    const clients = this.opts.clients();
    for (const c of this.subs.keys()) if (!clients.has(c)) this.subs.delete(c);
    return [...this.subs];
  }

  // The command the main turn waits on (session-state.ts commandOf): its own Bash step, or a foreground helper's,
  // once it has run COMMAND_MS; `due` when a younger one gets there.
  private commandOf(p: Pub, t: Transcript, agents: Agent[], now: number): { command: Command | null; due: number | null } {
    const threadOf = (tr: Transcript): Thread => ({
      items: tr.items,
      child: (tid) => {
        const a = agents.find((x) => x.toolUseId === tid);
        const sub = a && this.transcripts.get(p.id, a.id);
        return a && sub ? { thread: threadOf(sub), name: a.description } : null;
      },
    });
    const since = (it: Item) => p.since.get(it.id) ?? (it.ts ? Date.parse(it.ts) || null : null);
    return commandOf(threadOf(t), since, now);
  }

  private armCommand(p: Pub, due: number | null): void {
    if (due !== null && p.cancelCmd && p.cmdDue === due) return;
    p.cancelCmd?.();
    p.cancelCmd = null;
    p.cmdDue = due ?? 0;
    if (due === null || this.stopped) return;
    p.cancelCmd = this.timer(() => { p.cancelCmd = null; this.changed(p.id); }, Math.max(0, due - this.now()) + 50);
  }

  // Claude's background work (session-state.ts backgroundOf): what runs, as the Main conversation card counts it,
  // and whether a job's report waits for Claude to read it. A monitor past its timeout has timed out (runs.js bgState).
  private backgroundOf(t: Transcript, agents: Agent[], now: number): { running: number; report: boolean } {
    const jobs = agents.map((a) => ({ id: a.id, running: a.running, stopped: a.stopped, end: a.end, ...(a.parent ? { parent: a.parent } : {}) }));
    const shells = t.background().map((b) => {
      const out = b.kind === 'monitor' && typeof b.timeout === 'number' && b.timeout > 0 && !b.persistent && b.start && Date.parse(b.start) + b.timeout < now;
      return { running: b.status === 'running' && !out, stopped: b.status === 'killed' || b.status === 'stopped', end: b.end, ...(b.agentId ? { agentId: b.agentId } : {}) };
    });
    return backgroundOf(jobs, shells, lastWordsMs(t.items), now);
  }

  // A "For review: …" helper not marked reviewed yet.
  private toReview(a: Agent): boolean {
    return a.review && !this.opts.reviewed?.(a.id);
  }

  // Helpers as the pages get them: `review` is true while the deliverable waits to be reviewed.
  private agentsOut(list: Agent[]): Agent[] {
    return list.map((a) => (a.review && !this.toReview(a) ? { ...a, review: false } : a));
  }
}

// Two batches of a chat's changes as one (a kept batch of a flush that threw, and the next).
function mergeChanges(a: ReadChanges | null, b: ReadChanges | null): ReadChanges | null {
  if (!a) return b;
  if (!b) return a;
  const union = (x: string[], y: string[]) => [...new Set([...x, ...y])];
  const children = new Map(a.children);
  for (const [aid, c] of b.children) {
    const was = children.get(aid);
    children.set(aid, was ? { items: union(was.items, c.items), reset: was.reset || c.reset } : c);
  }
  return { items: union(a.items, b.items), agents: union(a.agents, b.agents), background: union(a.background, b.background), reset: a.reset || b.reset, children };
}
