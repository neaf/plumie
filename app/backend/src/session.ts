// One open session: a state machine over at most one SDK process (sdk.ts SessionProcess). Its parts are objects
// it holds: the queued messages (outbox.ts), the stream preview (stream-preview.ts), the idle end and the
// scheduled tasks (idle.ts), the model and the permission mode (chat-settings.ts), the `!` commands
// (bash-mode.ts), a terminal that holds it (takeover.ts) and the turn controls (controls.ts).
//   idle        no process; the next message starts one (resumed by id)
//   starting    the last terminal check runs (cli-terminals.ts `confirm`); messages wait in the queue
//   running     the process takes messages
//   ending      the idle end closed its input; messages wait for the next process
//   yielded     a terminal's Claude Code holds it (one writer): read-only, a message waits to take it back
//   takingOver  that terminal's CLI is being ended, then your message goes
// Every message to the process goes through `input`. Messages sent while a card waits are held
// behind it (cards.ts) and go once the last card is answered, or back to the box when the turn ends.
// Every end of a process runs `teardown`.
import { randomUUID } from 'node:crypto';
import { APP } from './identity.ts';
import type { SlashCommand } from '@anthropic-ai/claude-agent-sdk';
import { SessionProcess, pluginErrorsOf } from './sdk.ts';
import { imageError, imagesIn, userContent } from './prompt-content.ts';
import type { Content, Cron, Image, InterruptResult, McpControl, MenuSource, Plugin, PluginError, Returned, Sdk, StartOptions } from './sdk.ts';
import type { Append } from './bundle.ts';
import type { McpSdkServerConfigWithInstance } from '@anthropic-ai/claude-agent-sdk';
import { cardOf } from './own-tools.ts';
import { agentDoneNote } from './claude-jsonl.ts';
import { SessionStatus, queuesBehind } from './status.ts';
import type { Running, StatusEntry, Timer } from './status.ts';
import type { Terminal } from './cli-terminals.ts';
import { Cards } from './cards.ts';
import type { CardAnswer } from './cards.ts';
import type { Transcripts } from './transcripts.ts';
import type { Publisher } from './publisher.ts';
import type { Item } from './transcript-types.ts';
import type { Store } from './store.ts';
import type { Log } from './log.ts';
import { movedContext } from './claude-jsonl.ts';
import type { Terms } from './terms.ts';
import { UUID } from './session-types.ts';
import type { By, Context, Input, Phase, Prompt, Reach, SendResult, TerminalSource } from './session-types.ts';
import { Outbox } from './outbox.ts';
import { StreamPusher } from './stream-preview.ts';
import { Idle } from './idle.ts';
import type { IdleClass } from './idle.ts';
import { ChatSettings } from './chat-settings.ts';
import { BashMode } from './bash-mode.ts';
import { Takeover } from './takeover.ts';
import { Controls } from './controls.ts';

// What makes a chat a peer chat (notePeer): a cross-session message came in (a user message or result whose origin is
// `peer` with no `senderTaskId`, which only an in-process subagent's message has: sdk.d.ts SDKMessageOrigin), it
// called ListAgents, or you or a session woke it (wake).
function peerOrigin(m: { origin?: unknown; message?: unknown; [k: string]: unknown }): boolean {
  const o = (m.origin ?? (m.message as { origin?: unknown } | undefined)?.origin) as { kind?: unknown; senderTaskId?: unknown } | undefined;
  return o?.kind === 'peer' && o.senderTaskId === undefined;
}
export const TERMINAL_HOLDS = 'A terminal holds this chat: other sessions reach it while that terminal runs it.';
const YIELD_INTERRUPT_MS = 3000; // a yield waits this long for the interrupt before it ends the process

// How a start comes: for a message or a wake (`send`), or the scripted SDK's start with no message and no folder
// check (dev/scripted-sdk.ts startIdle: no CLI runs).
export type StartWhy = 'send' | 'scripted';

// What the next start does, asked for before the process could start: `move` forks into another folder once the
// ending process exited (moveTo), `wake` starts one with no message then (wake), `fork` makes the next process a
// fork into the folder the chat just moved to (continueIn).
type Next = { kind: 'move'; cwd: string } | { kind: 'wake' } | { kind: 'fork' } | null;

// How a process ends: by itself (`exit`), a terminal took the chat (`yield`), or with the chat's work: Close
// (`close`) and quit (`stop`).
type Teardown = 'exit' | 'yield' | 'close' | 'stop';

export type SessionDeps = {
  store: Store;
  transcripts: Transcripts; // its transcript: facts and what runs by it
  publisher: Publisher; // what pages see of it
  log: Log;
  sdk: Sdk;
  terminals: TerminalSource | null;
  now: () => number;
  timer?: Timer;
  idleMs: number;
  defaultMode?: string | null; // a new chat's start mode, in place of the identity's (tests)
  // Which idle end applies to it now (resources.ts through sessions.ts); 'view' without it.
  idleClass?: (sid: string) => IdleClass;
  // One of its Bash calls started or ended (the SDK's tool_use and tool_result): detached.ts scans soon.
  onBash?: (sid: string) => void;
  tilde: (p: string) => string;
  isDir: (abs: string) => boolean; // its folder is there (paths.ts isDir; the scripted SDK pretends its home's are)
  // A new session's own folder inside `parent`, made when its first message starts the process (folders.ts makeDated).
  newFolder?: (parent: string) => { abs: string } | { error: string };
  onTurnEnded?: (sid: string) => void;
  onWaiting?: (sid: string) => void;
  onCommands?: (sid: string, commands: SlashCommand[]) => void;
  // Its sign-in expired, or works again (status.ts signed out): main.ts records it (events.ts).
  onSignedOut?: (s: Session, signedOut: boolean) => void;
  // The process reports another id (init of a new session, a reset): sessions.ts moves the record (rekeyTo).
  rekey: (s: Session, newId: string, why: 'init' | 'reset' | 'moved') => void;
  // It became a peer chat (notePeer): sessions.ts stores it in state.json `peers`.
  onPeer?: (s: Session) => void;
  // A new chat's title before its first message (rename): the writer's stored text (writer.ts WrittenText).
  seedTitle?: (sid: string, title: string) => void;
  // Plumie's tools for agents (agent-tools.ts): a fresh server for each process, given the
  // session's id as it is when a tool is called.
  tools?: (caller: () => string) => Record<string, McpSdkServerConfigWithInstance>;
  terms?: Terms; // the terminals of the `!` runs (terms.ts)
  // The bundled harness (bundle.ts) for each process start, resume and fork included: the plugin and the text
  // appended to the prompt, built afresh each time for the session's folder (its decided conflicts, assess.ts).
  // None without a bundle.
  harness?: (cwd: string) => Harness;
  // Its plugin didn't load whole (init.plugin_errors of that plugin): sessions.ts toasts it once per daemon.
  onPluginErrors?: (errors: PluginError[]) => void;
};

export type Harness = { plugin: Plugin; append: Append };

export class Session {
  cwd: string; // absolute; another only when it continues in another folder (continueIn)
  gone = false; // its folder was checked and isn't there
  // a placeholder with no folder yet: the folder its own new folder is made in, with its first message ('' for none)
  newFolderIn = '';
  readonly status: SessionStatus;
  readonly cards: Cards;
  private sid: string; // its id: only rekeyTo changes it
  private isNew: boolean; // a placeholder: no conversation yet (rekeyTo ends it)
  private renamed = ''; // a placeholder's title from a rename, the custom title its first process writes
  private d: SessionDeps;
  private state: Phase = 'idle';
  private proc: SessionProcess | null = null;
  private queue: Input[] = []; // sent while it starts or ends: the next process takes them, in order
  private held: Prompt[] = []; // sent while a card waits
  private recoveredSent = new Set<string>(); // agent ids whose recovered report went to Claude (recoveredNotes)
  private stream: StreamPusher;
  private idle: Idle;
  private outbox: Outbox; // the messages the page shows queued, until they land
  private settings: ChatSettings;
  private bash: BashMode;
  private takeover: Takeover;
  private controls: Controls;
  private peer = false; // it took part in cross-session messaging (notePeer; state.json `peers`)
  private next: Next = null;
  private bashIds = new Set<string>(); // its Bash calls' tool use ids, until their result
  private interrupting = false; // an interrupt is on its way: held messages go back to the box
  private contextOnly = false; // the process took only bash mode's context: its init starts no turn
  private wasSignedOut = false; // what onSignedOut last said
  private ownEnd = 0; // when a process of ours last ended (0: none yet), for feedRunning
  private askId = ''; // the tool use id of the question or plan another process asks
  private closed = false;

  constructor(id: string, cwd: string, placeholder: boolean, init: StatusEntry | null, d: SessionDeps) {
    this.sid = id;
    this.cwd = cwd;
    this.isNew = placeholder;
    this.d = d;
    this.status = new SessionStatus(init, (e) => this.statusChanged(e), d.now, { timer: d.timer });
    this.stream = new StreamPusher((text) => d.publisher.setStream(this.id, text));
    this.outbox = new Outbox({
      changed: () => d.publisher.changed(this.id),
      turnRuns: () => queuesBehind(this.status.status),
      turnAt: () => this.status.at,
      now: d.now,
      timer: d.timer,
    });
    this.idle = new Idle({
      idleMs: d.idleMs, now: d.now,
      cls: () => d.idleClass?.(this.id) ?? 'view',
      peer: () => this.peer,
      running: () => Boolean(this.proc),
      held: () => this.status.working || this.status.status === 'waiting',
      due: (cls) => this.idleDue(cls),
    });
    this.settings = new ChatSettings({
      id: () => this.id, placeholder: () => this.placeholder, cwd: () => this.cwd, proc: () => this.proc, closed: () => this.closed,
      terminalHolds: () => this.terminalHolds || (!this.proc && Boolean(d.terminals?.recheck(this.id))),
      store: d.store, transcripts: d.transcripts, publisher: d.publisher, log: d.log, sdk: d.sdk, defaultMode: d.defaultMode,
    });
    this.cards = new Cards({
      store: d.store,
      sid: () => this.id,
      show: (r) => { d.publisher.setPending(this.id, r); d.onWaiting?.(this.id); },
      clear: (rid) => { d.publisher.clearPending(this.id, rid); d.onWaiting?.(this.id); },
      count: (n) => this.status.setPending(n),
      drained: () => this.releaseHeld(),
      context: () => ({ cwd: d.tilde(this.cwd), modeBefore: this.settings.beforePlan || d.transcripts.facts(this.id)?.modeBeforePlan || 'auto' }),
      own: (name, input) => cardOf(name, input, d.tilde(this.cwd)), // Plumie's own tools word their card
      tilde: d.tilde,
      now: d.now,
    });
    this.bash = new BashMode({
      id: () => this.id, cwd: () => this.cwd, now: d.now, terms: d.terms, log: d.log, tilde: d.tilde,
      changed: () => d.publisher.changed(this.id),
      toast: (text, to) => this.toast(text, to),
      recentItems: () => d.transcripts.get(this.id)?.items.slice(-8) ?? [],
      refusal: () => {
        if (this.terminalHolds) return `A terminal holds this session (pid ${this.takeover.terminal?.pid ?? '?'}). Run the command there.`;
        // one writer: a turn another process runs would get the command's context in the middle of it
        if (!this.proc && this.status.externalTurn) return 'Another Claude Code process is running this session\'s turn. Run the command once it ends.';
        return '';
      },
      folderGone: () => this.checkFolder() || !this.cwd,
      terminalHolds: () => this.terminalHolds,
      idle: () => this.state === 'idle',
      start: () => this.start(),
      cardsWait: () => this.cards.size > 0,
      turnQueues: () => queuesBehind(this.status.status),
      input: (list) => this.input(list),
    });
    this.takeover = new Takeover({
      id: () => this.id, placeholder: () => this.placeholder, closed: () => this.closed,
      phase: () => this.state, setPhase: (p) => { this.state = p; },
      status: this.status, terminals: d.terminals, transcripts: d.transcripts, log: d.log, now: d.now,
      toast: (text, to) => this.toast(text, to),
      deliver: (m) => this.deliver(m),
      yieldTo: (t) => this.yieldTo(t),
      feedRunning: () => this.feedRunning(),
    });
    this.controls = new Controls({
      id: () => this.id, proc: () => this.proc, status: this.status, transcripts: d.transcripts, log: d.log, now: d.now,
      driven: () => Boolean(this.proc) && !this.proc!.done && this.state === 'running' && !this.terminalHolds,
      cards: () => this.cards.size,
      writing: () => this.stream.writing(),
      send: (text, images, uuid, by, now) => this.send(text, images, uuid, by, now),
    });
  }

  get id(): string {
    return this.sid;
  }

  // A new chat before its first process's init: no conversation, no stored record yet.
  get placeholder(): boolean {
    return this.isNew;
  }

  // The process reports another id (sessions.ts rekey moves the rest of the record): the chat takes it, and a new
  // chat becomes a stored one, its model choice and its status kept under the new id. Says what sessions.ts moves:
  // the old id and whether it was new.
  rekeyTo(id: string): { from: string; wasNew: boolean } {
    const from = this.sid, wasNew = this.isNew;
    this.sid = id;
    if (wasNew) {
      this.isNew = false;
      this.settings.stored();
    }
    this.d.store.state.status[id] = { status: this.status.status, at: this.status.at };
    this.d.store.changed();
    return { from, wasNew };
  }

  get phase(): Phase {
    return this.state;
  }

  // Shown: its transcript tails, and its status, terminal, choice and process end are set.
  open(): void {
    const { transcripts, publisher, store } = this.d;
    transcripts.open(this.id, { cwd: this.cwd });
    publisher.attach(this.id, { outbox: () => this.outbox.shown(), bang: () => this.bash.shown, bangs: () => this.bash.list(), bangOutput: (id) => this.bash.output(id), landed: (items) => this.landedItems(items), crons: () => this.idle.crons, newFolder: () => this.placeholder && !this.cwd && !!this.newFolderIn, reach: () => this.reach, peer: () => this.peer });
    this.peer = !this.placeholder && store.state.peers[this.id] !== undefined;
    const t = this.placeholder ? null : this.d.terminals?.holder(this.id) ?? null;
    if (t) {
      this.takeover.took(t); // read-only from the start
      this.state = 'yielded';
    }
    this.settings.opened(); // goes with the status, in one frame
    publisher.setStatus(this.id, this.status.status, this.status.at, this.status.detail);
    publisher.setChoice(this.id, this.settings.choiceOf() ?? null);
    this.settings.readSettings();
    this.feedRunning(); // working while its subagents or forks, or a turn of another process, run
    this.askId = transcripts.running(this.id).ask?.toolUseId ?? ''; // an ask already there at open is no change
    const ended = store.state.ended[this.id];
    if (ended) transcripts.processEnded(this.id, ended, store.state.endedFailed[this.id] === true);
  }

  get working(): boolean {
    return Boolean(this.proc) && this.status.working;
  }

  // Its process owes a turn it hasn't started yet (status.ts settling): a background subagent's report.
  get settling(): boolean {
    return Boolean(this.proc) && this.status.settling;
  }

  get hasProcess(): boolean {
    return Boolean(this.proc);
  }

  // Whether other sessions can reach it now (Reach): a process of ours runs, or one could start with no message.
  get reach(): Reach {
    if (this.takeover.holds) return '';
    if (this.state === 'running' || this.state === 'starting') return 'awake';
    return this.placeholder ? '' : 'asleep';
  }

  // It took part in cross-session messaging (notePeer), so its process has only the forced idle end.
  get isPeer(): boolean {
    return this.peer;
  }

  // A cross-session message came in, it called ListAgents, or it was woken: a peer chat from now on. sessions.ts
  // keeps it in state.json `peers` (its one writer: a new chat's goes in with its id), so a restart knows.
  private notePeer(why: string): void {
    if (this.peer) return;
    this.peer = true;
    this.d.log('session.peer', { sid: this.id, why });
    this.d.publisher.changed(this.id);
    this.idle.changed(); // its idle end is held from now on
    this.d.onPeer?.(this);
  }

  // Wake: its process starts with no message, so other sessions reach it again (ListAgents lists it by name and
  // SendMessage reaches it: docs/Agent SDK.md, "Reachable by other sessions"). It is a peer chat from now on. A
  // process already running or starting is fine as it is; one ending starts again at its exit, unless a folder move
  // starts the next one there.
  wake(): SendResult {
    if (this.closed) return { ok: false, error: 'This chat is closed.' };
    if (this.placeholder) return { ok: false, error: 'This chat has no conversation yet: send its first message.' };
    if (this.takeover.holds) return { ok: false, error: TERMINAL_HOLDS };
    if (this.state === 'running' || this.state === 'starting') { this.notePeer('wake'); return { ok: true, sid: this.id }; }
    if (this.state === 'ending') {
      this.notePeer('wake');
      if (this.next?.kind !== 'move') this.next = { kind: 'wake' };
      return { ok: true, sid: this.id };
    }
    if (this.state !== 'idle') return { ok: false, error: TERMINAL_HOLDS };
    const why = this.start();
    if (why) return { ok: false, error: why === 'terminal' ? TERMINAL_HOLDS : why };
    this.notePeer('wake');
    this.d.log('session.wake', { sid: this.id });
    this.d.publisher.changed(this.id);
    return { ok: true, sid: this.id };
  }

  // A terminal holds it, or a message of yours waits to take it back: a send stays in the box.
  get terminalHolds(): boolean {
    return this.takeover.holds;
  }

  menuSource(): MenuSource | null {
    return this.proc?.menuSource() ?? null;
  }

  // The MCP control calls of its running process (mcp.ts), else null.
  mcpControl(): McpControl | null {
    return this.proc?.mcpControl() ?? null;
  }

  // ---------- sending ----------

  // `uuid`: the page's id for the message; the page shows it at once (queued while a turn runs).
  // `by`: the page that sent it.
  send(text: string, images: Image[] = [], uuid?: string, by: By = null, now = false): SendResult {
    const bad = imageError(images);
    if (bad) return { ok: false, error: bad };
    const content: Content = userContent(text, images); // the text, then the images whose tags it holds
    if (typeof content === 'string' && !text.trim()) return { ok: false, error: 'Nothing to send.' };
    const m: Prompt = { kind: 'prompt', content, uuid: uuid && UUID.test(uuid) ? uuid : randomUUID(), text, images: imagesIn(text, images), by, ...(now ? { now } : {}) };
    if (this.takeover.terminal) return this.takeover.queue(m);
    const queues = queuesBehind(this.status.status); // a turn runs: it shows queued until it lands
    const r = this.deliver(m);
    if (r.ok && uuid && !this.terminalHolds && !this.held.includes(m)) this.outbox.sent(uuid, text, images.length, sentImages(content), queues);
    return r;
  }

  // The message goes to Claude: into the running process, behind a card, or a new process.
  private deliver(m: Prompt): SendResult {
    if (this.state === 'idle') {
      const why = this.start();
      if (why === 'terminal' && m.inBox) return this.takeover.queue(m); // another CLI at the last check: wait for it
      if (why === 'terminal') return this.refusedText([m]);
      if (why) return { ok: false, error: why };
    }
    if (this.cards.size) { // queued behind the card, pushed once it is answered
      this.held.push(m);
      this.d.publisher.setHeld(this.id, this.held.map((h) => h.text));
      this.d.log('sessions.held', { sid: this.id });
      return { ok: true, sid: this.id };
    }
    this.input([m]);
    return { ok: true, sid: this.id };
  }

  // The one way into the process. Starting or ending: kept for the next process, in order.
  private input(list: Input[]): void {
    if (!list.length) return;
    const prompt = list.some((m) => m.kind !== 'context'); // a turn: yours, or a `!` command's end
    if (prompt && !this.status.working) list = [...this.recoveredNotes(), ...list];
    if (prompt) list = [...this.bash.takeNotes(), ...list]; // the lines for commands you typed into go with it
    if (this.state === 'starting' || this.state === 'ending') {
      this.queue.push(...list);
      if (prompt && this.state === 'ending') { this.idle.clear(); this.status.turnStarted(); } // shown working meanwhile
      this.d.log('sessions.queued', { sid: this.id, state: this.state, n: list.length });
      return;
    }
    const proc = this.proc;
    if (!proc) return;
    const refused: Input[] = []; // its input ended under us: kept for the next process, as while ending
    for (const m of list) {
      const took = m.kind === 'prompt' ? proc.push(m.content, m.uuid, m.images, m.now)
        : m.kind === 'bang' ? proc.pushBang(m.text, m.uuid) : proc.pushQuiet(m.text, m.uuid);
      if (!took) refused.push(m);
    }
    if (refused.length) { this.queue.push(...refused); this.d.log('sessions.queued', { sid: this.id, state: 'ended', n: refused.length }); }
    if (prompt) {
      this.contextOnly = false;
      this.idle.clear();
      this.status.turnStarted();
    }
    this.d.log('sessions.send', { sid: this.id, n: list.length, prompt });
  }

  // A helper's report recovered from its own file (Transcript.recovered: its process ended before the turn that brings
  // it) goes to Claude as the CLI's own notification would, as context that joins your next message (docs/Agent
  // SDK.md, "A recovered report"); between turns only, never into a running one. Once its record lands, the
  // transcript has the report and lists it no more; sent once per session object meanwhile.
  private recoveredNotes(): Context[] {
    const out: Context[] = [];
    for (const r of this.d.transcripts.recovered(this.id)) {
      if (this.recoveredSent.has(r.agent)) continue;
      this.recoveredSent.add(r.agent);
      out.push({ kind: 'context', text: agentDoneNote(r), uuid: randomUUID() });
    }
    if (out.length) this.d.log('session.recovered', { sid: this.id, n: out.length });
    return out;
  }

  // No card waits any more, or the turn ended: the messages held behind the cards go to Claude.
  private releaseHeld(): void {
    if (this.cards.size || this.interrupting || !this.proc || this.proc.done || this.state !== 'running' || !(this.held.length || this.bash.hasHeld)) return;
    const held: Input[] = [...this.bash.takeHeld(), ...this.held.splice(0)];
    this.d.publisher.setHeld(this.id, []);
    this.input(held);
    this.d.log('sessions.released', { sid: this.id, n: held.length });
  }

  // The turn ended with requests or held messages left (an interrupt, the process ending): the
  // requests end and the held messages go back to the message box. A held `!` command's end goes to
  // Claude as context with no turn, as one the interrupt cancelled (quietBangs).
  private endCards(): void {
    this.cards.abortAll();
    const held = this.held.splice(0);
    if (held.length) this.d.publisher.setHeld(this.id, []);
    this.giveBack(held);
    this.quietBangs(this.bash.takeHeld());
  }

  // `!` command ends that won't run as a turn (an interrupt cancelled them, or the turn ended on the card
  // they waited behind): Claude still gets them, with no turn, and sees them with your next message.
  private quietBangs(list: { text: string; uuid: string }[]): void {
    if (!list.length) return;
    this.input(list.map((b) => ({ kind: 'context', text: b.text, uuid: randomUUID() })));
    this.d.log('bang.quiet', { sid: this.id, n: list.length });
  }

  // Prompts that didn't go, back to the box of the page that sent each (and out of the outbox).
  private giveBack(prompts: Prompt[]): void {
    const by = new Map<By, Returned[]>();
    for (const m of prompts) {
      if (!m.text.trim() && !m.images.length) continue;
      const list = by.get(m.by ?? null) ?? [];
      list.push({ text: m.text, images: m.images, uuid: m.uuid });
      by.set(m.by ?? null, list);
    }
    for (const [to, back] of by) this.restore(back, to);
  }

  // Messages back to the box, with their images (an image-only one too), and out of the outbox by their uuid.
  private restore(back: Returned[], to: By): void {
    if (!back.length) return;
    if (this.outbox.giveBack(back)) this.d.publisher.changed(this.id);
    this.d.publisher.restore(this.id, back, to);
  }

  private toast(text: string, to: By = null): void {
    this.d.publisher.toast(text, to);
  }

  // Prompts that can't go because a terminal holds the session: back to the box (a take-over's
  // stays there, waiting), with the reason.
  private refusedText(list: Input[]): SendResult {
    const back: Prompt[] = [];
    for (const m of list) {
      if (m.kind !== 'prompt') continue;
      if (m.inBox) this.takeover.queue(m);
      else back.push(m);
    }
    this.giveBack(back);
    return { ok: false, error: `A terminal holds this session (pid ${this.takeover.terminal?.pid ?? '?'}). Send again to bring it back.` };
  }

  // ---------- bash mode (bash-mode.ts) ----------

  runBang(cmd: string, uuid?: string, by: By = null): SendResult {
    return this.bash.run(cmd, uuid, by);
  }

  stopBang(id: string): SendResult {
    return this.bash.stop(id);
  }

  backgroundBang(id: string): SendResult {
    return this.bash.background(id);
  }

  // The turn ended: the lines for commands you typed into go in as context, before any held message.
  private flushNotes(): void {
    if (this.cards.size || !this.proc || this.proc.done) return;
    this.input(this.bash.takeNotes());
  }

  // ---------- its folder ----------

  // One stat of its folder (the session was chosen: opened, shown or sent to). True when it is gone;
  // the page then shows the gone line instead of the message field.
  checkFolder(): boolean {
    this.setGone(Boolean(this.cwd) && !this.d.isDir(this.cwd)); // no folder known (a record without one): not gone
    return this.gone;
  }

  private setGone(gone: boolean): void {
    if (this.gone === gone) return;
    this.gone = gone;
    this.d.publisher.setGone(this.id, gone);
  }

  // A new session before its first message: the folder it will work in (absolute), or with `newFolder` the folder
  // its own new folder will be made in. It can't change once the first message went.
  chooseFolder(abs: string, newFolder = false): SendResult {
    if (!this.placeholder || this.state !== 'idle' || this.proc) return { ok: false, error: 'This session\'s folder can\'t change after its first message.' };
    this.cwd = newFolder ? '' : abs;
    this.newFolderIn = newFolder ? abs : '';
    this.d.transcripts.moveCwd(this.id, this.cwd);
    this.setGone(false);
    this.d.publisher.changed(this.id);
    return { ok: true, sid: this.id };
  }

  // Rename: a custom title, which the written titles never replace. Before the first message it waits for the
  // process, which writes it (Options.title). Otherwise renameSession appends the custom-title at once, our process
  // running or not, mid-turn too: nothing goes to Claude. A process of ours keeps its old name in memory, which
  // nothing shown reads (`claude --resume` and listSessions read the file, a resume starts with it, the process never
  // writes it back; docs/Claude Code transcripts.md, "A session's name"). A session another Claude Code holds (a
  // terminal) is refused, so nothing writes under it: a /rename there renames both. The transcript's custom-title
  // record brings the new name to the pages.
  async rename(title: string): Promise<SendResult> {
    const t = title.replace(/\s+/g, ' ').trim().slice(0, 200); // one line
    if (!t) return { ok: false, error: 'A session needs a name.' };
    if (this.placeholder) {
      this.renamed = t;
      this.d.seedTitle?.(this.id, t);
      this.d.publisher.changed(this.id);
      return { ok: true, sid: this.id };
    }
    if (!this.proc && (this.terminalHolds || this.d.terminals?.recheck(this.id))) { // our process holds it: no terminal can
      return { ok: false, error: `This chat is open in a terminal. Rename it there with /rename and the new name, and ${APP.name} shows it too.` };
    }
    if (!this.d.sdk.rename) return { ok: false, error: `${APP.name} can't rename sessions here.` };
    try {
      await this.d.sdk.rename(this.id, t, this.cwd ? { dir: this.cwd } : undefined);
    } catch {
      this.d.log('session.renameFailed', { sid: this.id });
      return { ok: false, error: `${APP.name} couldn't rename this session.` };
    }
    return { ok: true, sid: this.id };
  }

  // Its folder is gone: it goes on in `abs` as a fork (docs/Agent SDK.md, "Resume and fork in another
  // folder"). The process starts now, resuming it with forkSession in the new folder, and takes one context
  // line that starts no turn (the transcript shows "Continued in …"). Its system/init brings the fork's id,
  // which takes this session's place (sessions.ts rekey); the old id stays a past session.
  // `chosen`: the user moved it from a folder that is still there (moveTo).
  continueIn(abs: string, chosen = false): SendResult {
    if (this.placeholder) return { ok: false, error: 'This session has nothing to continue yet.' };
    if (this.terminalHolds) return { ok: false, error: `A terminal holds this session (pid ${this.takeover.terminal?.pid ?? '?'}).` };
    if (this.state !== 'idle') return { ok: false, error: 'This session is still running. Try again once it stops.' };
    const from = this.cwd;
    this.cwd = abs;
    this.next = { kind: 'fork' };
    this.d.transcripts.moveCwd(this.id, abs);
    this.setGone(false);
    const why = this.start();
    if (why) { // as it was
      this.cwd = from;
      this.next = null;
      this.d.transcripts.moveCwd(this.id, from);
      this.checkFolder();
      return { ok: false, error: why === 'terminal' ? 'A terminal holds this session.' : why };
    }
    this.input([{ kind: 'context', text: movedContext(this.d.tilde(abs), abs, this.d.tilde(from), chosen), uuid: randomUUID() }]);
    this.d.log('session.continue', { sid: this.id, chosen });
    return { ok: true, sid: this.id };
  }

  // Change folder (`/cd`): a chat whose folder is still there goes on in `abs` the way a chat whose folder is gone
  // does (continueIn, a fork), since a Claude Code session's folder can't change in place and the CLI's own `/cd`
  // isn't available through the SDK (docs/Agent SDK.md, "No /cd through the SDK"). A process idle between turns ends
  // first, and the fork starts at its exit (onExit). Refused before the first message (chooseFolder does that),
  // while a terminal holds it, as rename is, and while Claude or your `!` command works.
  moveRefusal(abs = ''): string {
    if (this.placeholder) return 'This session has nothing to continue yet.';
    if (this.terminalHolds || (!this.proc && this.d.terminals?.recheck(this.id))) return `This chat is open in a terminal. Change its folder there, or bring it back to ${APP.name} first.`;
    if (abs && abs === this.cwd) return `This chat already works in ${this.d.tilde(abs)}.`;
    if (this.status.working || this.settling || this.d.transcripts.facts(this.id)?.working || this.bash.running) return 'Claude is still working in this chat. Try again once it stops.';
    if (this.proc && this.state !== 'running') return 'This chat is starting or stopping. Try again in a moment.';
    return '';
  }
  moveTo(abs: string): SendResult {
    const why = this.moveRefusal(abs);
    if (why) return { ok: false, error: why };
    if (!this.proc) return this.continueIn(abs, true);
    this.next = { kind: 'move', cwd: abs };
    this.idle.clear();
    this.state = 'ending';
    this.proc.end();
    this.d.log('session.moveNext', { sid: this.id });
    this.d.publisher.changed(this.id);
    return { ok: true, sid: this.id };
  }

  // ---------- the process ----------

  // Starts the process, or says why not: '' (starting), 'terminal' (a live terminal holds it at the
  // last check; one writer), else the error for the toast. A closed or stopped chat starts none. Only the scripted
  // SDK calls it from outside, with `scripted`: no folder is checked or made, as no CLI runs.
  start(why: StartWhy = 'send'): string {
    if (this.closed) return 'This chat is closed.';
    const anyFolder = why === 'scripted';
    // a new session asked for a folder of its own: made now, with its first message (`newFolderIn`)
    if (!anyFolder && this.placeholder && !this.cwd && this.newFolderIn && this.d.newFolder) {
      const made = this.d.newFolder(this.newFolderIn);
      if ('error' in made) return made.error;
      this.cwd = made.abs;
      this.d.transcripts.moveCwd(this.id, made.abs);
      this.d.publisher.changed(this.id);
      this.d.log('session.newFolder', { sid: this.id });
    }
    // a new session with no folder chosen: refused, never given one
    if (!anyFolder && this.placeholder && !this.cwd && !this.newFolderIn) {
      this.d.log('session.noFolder', { sid: this.id });
      return 'Select a folder for this chat first.';
    }
    if (!anyFolder && (this.checkFolder() || !this.cwd)) {
      this.status.failed();
      this.d.log('session.noFolder', { sid: this.id });
      return `Folder ${this.d.tilde(this.cwd)} no longer exists`;
    }
    const terminals = this.placeholder ? null : this.d.terminals;
    const held = terminals?.recheck(this.id) ?? null;
    if (held) {
      this.yieldTo(held);
      this.d.log('session.refused', { sid: this.id, pid: held.pid });
      return 'terminal';
    }
    this.state = 'starting';
    const confirm = terminals?.confirm?.(this.id);
    if (!confirm) this.launch();
    else void confirm.then((t) => this.confirmed(t));
    return '';
  }

  // The start check's answer. A terminal took the session at the last moment: what waited goes back.
  private confirmed(t: Terminal | null): void {
    if (this.closed || this.state !== 'starting') return; // closed, or yielded meanwhile
    if (!t) { this.launch(); return; }
    this.d.log('session.refused', { sid: this.id, pid: t.pid, late: true });
    const waiting = this.queue.splice(0);
    this.state = 'idle';
    this.yieldTo(t);
    const r = this.refusedText(waiting);
    const sent = waiting.find((m): m is Prompt => m.kind === 'prompt' && !m.inBox);
    if (!r.ok && sent) this.toast(r.error, sent.by);
  }

  private launch(): void {
    const harness = this.d.harness?.(this.cwd) ?? null;
    const start = this.startOptions(harness);
    const proc: SessionProcess = new SessionProcess(start, {
      onMessage: (m) => {
        if (this.proc !== proc) return;
        this.status.observe(m); // signed out, no updates, rate limited, compacting, queued (status.ts)
        if (harness && m.type === 'system' && m.subtype === 'init') this.pluginLoaded(m, harness.plugin);
        this.onMessage(m as Msg);
      },
      onPush: (uuid) => this.status.pushed(uuid),
      onCrons: (crons) => { if (this.proc === proc) this.setCrons(crons); },
      // a message the session couldn't take: logged, and the process reads on
      onError: (where, e, m) => this.d.log('session.messageFailed', { sid: this.id, where, type: (m as Msg | undefined)?.type ?? null, error: String((e as Error)?.name ?? 'error') }),
      onExit: (error, ended) => this.onExit(proc, error, ended),
      canUseTool: (name, input, o) => {
        this.d.log('session.ask', { sid: this.id, tool: name, agent: Boolean(o.agentID) });
        return this.cards.park(name, input, o);
      },
    }, this.d.sdk.query);
    this.proc = proc;
    if (this.next?.kind === 'fork') this.next = null; // asked once: the fork's own id comes with its system/init
    this.state = 'running';
    this.contextOnly = true; // until a prompt goes in
    this.feedRunning(); // our process drives it now: the transcript's open turn is ours
    this.d.log('session.start', { sid: this.id, resume: Boolean(start.resume), model: start.model ?? null, mode: start.mode ?? null });
    // the parts of the append, never its text
    if (harness) this.d.log('harness.append', { sid: this.id, names: true, rules: harness.append.rules ? 'used' : 'skipped', decisions: harness.append.decisions });
    this.idle.arm(); // a prompt clears it; context alone starts no turn that would
    this.input(this.queue.splice(0));
    this.settings.readSettings(); // for the list, and the next start
    this.d.publisher.changed(this.id); // reachable by other sessions now (reach)
  }

  // init.plugin_errors of the bundled plugin: logged with counts, and sessions.ts toasts the first.
  private pluginLoaded(init: object, plugin: Plugin): void {
    const errors = pluginErrorsOf(init, plugin);
    if (!errors.length) return;
    this.d.log('harness.pluginErrors', { sid: this.id, n: errors.length });
    this.d.onPluginErrors?.(errors);
  }

  private startOptions(harness: Harness | null): StartOptions {
    const fork = this.next?.kind === 'fork' && !this.placeholder;
    // a new session's or a fork's id, chosen here so its processes carry the id it will have (detached.ts)
    const fresh = this.placeholder || fork ? randomUUID() : undefined;
    return {
      cwd: this.cwd,
      resume: this.placeholder ? undefined : this.id,
      fork,
      sessionId: fresh,
      mark: fresh ?? this.id,
      ...this.settings.startOptions(this.d.store.state.settings.model),
      allowedTools: this.cards.rules(),
      mcpServers: this.d.tools?.(() => this.id),
      ...(this.placeholder && this.renamed ? { title: this.renamed } : {}), // renamed before its first message
      ...(harness ? { plugin: harness.plugin, append: harness.append.text } : {}),
    };
  }

  private onExit(proc: SessionProcess, error: Error | null, ended: boolean): void {
    if (this.proc !== proc) return; // closed, yielded or quit: no failure
    const failed = !ended;
    this.d.log('session.exit', { sid: this.id, ended, error: Boolean(error) });
    this.teardown('exit', failed);
    if (failed) {
      const tail = proc.stderrTail();
      const why = tail.length ? tail[tail.length - 1] : error?.message || 'it exited';
      this.toast(`Claude stopped unexpectedly: ${why.slice(0, 300)}`);
    }
    this.d.publisher.changed(this.id); // other sessions no longer reach it (reach)
    // Messages sent while it was ending start the next process (resumed), in order; a wake then starts one with none.
    const queued = this.queue.splice(0);
    const next = this.next;
    this.next = null;
    if (this.closed) return;
    if (next?.kind === 'move') { // Change folder: the fork starts now, and what was sent meanwhile goes to it
      const r = this.continueIn(next.cwd, true);
      if (r.ok) { if (queued.length) this.input(queued); return; }
      this.toast(r.error ?? 'This chat couldn\'t move to that folder.');
    }
    if (!queued.length && next?.kind === 'wake') { this.wake(); return; }
    if (!queued.length) return;
    const why = this.start();
    if (why) {
      this.giveBack(queued.filter((m): m is Prompt => m.kind === 'prompt'));
      return;
    }
    this.input(queued);
  }

  // The one list of what ends with a process: its idle timer, stream preview, scheduled tasks, mode, cards and held
  // messages, the end time stored. A yield drops a pending move or wake (a fork asked for stays: the folder moved
  // with it); its exit leaves the next start to onExit. Close and quit also end the chat's `!` commands, cards (Close
  // its rules too) and queued messages, and nothing starts after them (start refuses a closed chat).
  private teardown(kind: Teardown, failed = false): void {
    const proc = this.proc;
    this.proc = null; // its exit is no failure from here
    if (kind !== 'yield') this.state = 'idle';
    if (kind === 'yield' ? this.next?.kind !== 'fork' : kind !== 'exit') this.next = null;
    this.idle.clear();
    if (kind === 'close' || kind === 'stop') {
      this.closed = true;
      this.outbox.stop();
      this.stream.stop();
      this.queue = [];
      this.held = [];
      this.bash.end();
      this.cards.close(kind === 'stop'); // quit keeps its rules for the next backend
      if (proc) {
        this.closeProc(proc);
        this.ended();
      }
      return;
    }
    this.stream.clear();
    this.setCrons([]); // they fire only while a process runs (a resume brings CronCreate's back; its next Stop lists them)
    if (kind === 'exit') this.settings.ended();
    if (!proc) return;
    this.ownEnd = this.d.now();
    this.ended(failed);
    this.endCards();
    this.status.processEnded(failed);
  }

  // A Bash call's start (an assistant message's tool_use named Bash) or its end (a user message's tool_result for
  // it), its subagents' too (sdk.d.ts SDKAssistantMessage, SDKUserMessage): what it left running is found soon.
  private noteBash(m: Msg): void {
    if (!this.d.onBash || (m.type !== 'assistant' && m.type !== 'user')) return;
    const content = (m.message as { content?: unknown } | undefined)?.content;
    if (!Array.isArray(content)) return;
    let seen = false;
    for (const b of content as { type?: unknown; name?: unknown; id?: unknown; tool_use_id?: unknown }[]) {
      if (b?.type === 'tool_use' && b.name === 'Bash' && typeof b.id === 'string') { this.bashIds.add(b.id); seen = true; }
      if (b?.type === 'tool_result' && typeof b.tool_use_id === 'string' && this.bashIds.delete(b.tool_use_id)) seen = true;
    }
    if (seen) this.d.onBash(this.id);
  }

  private onMessage(m: Msg): void {
    const { transcripts, publisher, log } = this.d;
    this.noteBash(m);
    if ((m.type === 'user' || m.type === 'result') && peerOrigin(m)) this.notePeer('message');
    else if (m.type === 'assistant' && toolNames(m).includes('ListAgents')) this.notePeer('listAgents');
    if (m.type === 'system' && m.subtype === 'init') {
      if (typeof m.session_id === 'string' && m.session_id && m.session_id !== this.id) this.d.rekey(this, m.session_id, this.placeholder ? 'init' : 'moved');
      if (typeof m.permissionMode === 'string') this.settings.reported(m.permissionMode, true); // the mode it started in
      // a process started only for bash mode's context runs no turn, unless a scheduled task fired (its turn has no
      // message of ours: docs/Agent SDK.md, "Scheduled tasks")
      if (!this.contextOnly || this.idle.crons.length) this.status.turnStarted();
    } else if (m.type === 'system' && m.subtype === 'session_state_changed') {
      this.status.stateChanged(String(m.state));
    } else if (m.type === 'system' && m.subtype === 'status' && typeof m.permissionMode === 'string') {
      log('session.mode', { sid: this.id, mode: m.permissionMode }); // after setMode, a plan approval (back to the mode before), or a model switch
      this.settings.reported(m.permissionMode, false);
    } else if (m.type === 'system' && m.subtype === 'task_notification' && typeof m.tool_use_id === 'string') {
      // A task ended. The CLI writes its notification to the JSONL only when a turn runs, so
      // between turns this is the only sign that it ended (docs/Agent SDK.md, "Task notifications").
      log('session.task', { sid: this.id, status: String(m.status) });
      transcripts.taskEnded(this.id, m.tool_use_id, String(m.status), typeof m.summary === 'string' ? m.summary : '', typeof m.task_id === 'string' ? m.task_id : '');
    } else if (m.type === 'system' && m.subtype === 'task_started' && typeof m.tool_use_id === 'string' && typeof m.task_id === 'string') {
      // A subagent's shell or monitor: its file has no task id when the SDK drives the CLI (docs/Agent SDK.md).
      transcripts.taskStarted(this.id, m.tool_use_id, m.task_id);
    } else if (m.type === 'system' && m.subtype === 'background_tasks_changed' && Array.isArray(m.tasks)) {
      // The whole live set (b, b moves steps into it): running or ended at once. Ambient tasks aren't work.
      const ids = (m.tasks as { task_id?: unknown; ambient?: unknown }[]).filter((t) => t && typeof t.task_id === 'string' && t.ambient !== true).map((t) => t.task_id as string);
      log('session.bgTasks', { sid: this.id, n: ids.length });
      transcripts.backgroundTasks(this.id, ids);
    } else if (m.type === 'tool_progress' && typeof m.tool_use_id === 'string' && typeof m.elapsed_time_seconds === 'number') {
      // A running tool's elapsed time, no output (sdk.d.ts SDKToolProgressMessage): its expanded step's timer.
      publisher.toolProgress(this.id, m.tool_use_id, m.elapsed_time_seconds);
    } else if (m.type === 'system' && m.subtype === 'commands_changed' && Array.isArray(m.commands)) {
      this.d.onCommands?.(this.id, m.commands as SlashCommand[]);
    } else if (m.type === 'conversation_reset' && typeof m.new_conversation_id === 'string') {
      this.stream.clear();
      this.d.rekey(this, m.new_conversation_id, 'reset');
    } else if (m.type === 'stream_event') {
      this.stream.event(m as unknown as { event: unknown; parent_tool_use_id: string | null });
    } else if (m.type === 'result') {
      this.stream.clear();
      // the main turn's end: the SDK-driven CLI writes none to the transcript without a Stop hook
      // (docs/Claude Code transcripts.md#turn-ends), so the "Worked for" time comes from here
      transcripts.sdkResult(this.id, this.d.now());
      // what ends a turn, or keeps it working (`queued`), in the log: a turn left Thinking is told from it
      const origin = (m.origin as { kind?: unknown } | undefined)?.kind;
      log('session.result', { sid: this.id, subtype: String(m.subtype), queued: typeof m.queued_turn_count === 'number' ? m.queued_turn_count : -1, origin: typeof origin === 'string' ? origin : '-' });
      this.status.result({ subtype: String(m.subtype), is_error: m.is_error === true, terminal_reason: typeof m.terminal_reason === 'string' ? m.terminal_reason : undefined, text: typeof m.result === 'string' ? m.result : undefined, queued: typeof m.queued_turn_count === 'number' ? m.queued_turn_count : undefined });
      this.d.onTurnEnded?.(this.id);
      this.flushNotes(); // the lines for commands you typed into that ended during it
      this.releaseHeld(); // held behind a card that is gone: they are the next turn
    }
  }

  // The process ended (close, idle end, quit, failure, yield): what ran inside it stopped. Stored,
  // so the transcript reads the same after a restart or a reopen. `failed`: a tool it left without a
  // result reads as failed, not stopped.
  private ended(failed = false): void {
    const at = this.d.now();
    if (!this.placeholder) {
      const st = this.d.store.state;
      st.ended[this.id] = at;
      if (failed) st.endedFailed[this.id] = true;
      else delete st.endedFailed[this.id];
      this.d.store.changed();
    }
    this.d.transcripts.processEnded(this.id, at, failed);
  }

  private statusChanged(e: StatusEntry): void {
    const { publisher, store } = this.d;
    publisher.setStatus(this.id, e.status, e.at, e.detail);
    const out = this.status.signedOutNow;
    if (out !== this.wasSignedOut) {
      this.wasSignedOut = out;
      this.d.onSignedOut?.(this, out);
    }
    // the turn stopped with messages still queued: they go once they've had time to land
    this.outbox.statusChanged();
    const kept = store.state.status[this.id];
    if (!this.placeholder && (kept?.status !== e.status || kept?.at !== e.at)) {
      store.state.status[this.id] = { status: e.status, at: e.at };
      store.changed();
    }
    if (this.status.working || e.status === 'waiting') this.idle.clear();
    else this.idle.arm();
  }

  // The process's scheduled tasks (idle.ts keeps them; the idle end waits while any is scheduled).
  private setCrons(crons: Cron[]): void {
    if (!this.idle.setCrons(crons)) return;
    this.d.log('session.crons', { sid: this.id, n: crons.length });
    this.d.publisher.changed(this.id);
  }

  // Its scheduled tasks (idle.ts holds them): read by the tests only; the page gets them through `crons`.
  get scheduled(): Cron[] {
    return this.idle.crons;
  }

  // The idle time is up (idle.ts). Still at work in the transcript, or owing the turn for a background subagent's
  // report (status.ts settling): armed again; else its process ends.
  private idleDue(cls: IdleClass): void {
    if (!this.proc || this.state !== 'running' || this.status.working) return;
    if (this.d.transcripts.facts(this.id)?.working || this.status.settling) { this.idle.arm(); return; }
    this.d.log('session.idleEnd', { sid: this.id, cls, peer: this.peer });
    this.state = 'ending';
    this.proc.end();
    this.d.publisher.changed(this.id); // other sessions no longer reach it (reach)
  }

  // Its idle class may have changed (the view moved, memory pressure began, ended or forces now): an armed idle
  // end counts the new time from the same start.
  idleChanged(): void {
    this.idle.changed();
  }

  // Its process's pid (sdk.ts, the spawned CLI), null with none or under a fake query: the root of its tree
  // for resources.ts.
  get pid(): number | null {
    return this.proc?.cliPid ?? null;
  }

  // The Claude Code whose tree holds the session's background work: Plumie's, else the terminal's that holds
  // it (leftovers.ts reads that tree, and never signals it).
  get workRoot(): number | null {
    return this.pid ?? this.takeover.terminal?.pid ?? null;
  }

  // ---------- controls ----------

  // Esc, Esc in the main view: stops the foreground turn; background work and your `!` command keep running
  // (perTaskStopAffordance; a run stops in its shell view). Messages the interrupt cancelled go back to the box. A
  // CLI without the cancel capability runs them afterwards, and the toast says so.
  async interrupt(by: By = null): Promise<void> {
    const proc = this.proc;
    if (!proc || !this.status.working) return;
    this.status.interrupted();
    this.interrupting = true;
    let r: InterruptResult;
    try {
      r = await proc.interrupt();
    } catch (e) {
      this.interrupting = false;
      this.status.interruptFailed(); // the next turn's result is its own, not "stopped"
      this.d.log('session.interruptFailed', { sid: this.id });
      this.toast(`${APP.name} couldn't interrupt Claude: ${String((e as Error)?.message ?? e).slice(0, 200)}`, by);
      return;
    }
    this.interrupting = false;
    this.d.log('session.interrupt', { sid: this.id, cancelQueued: r.cancelQueued, restored: r.restored.length, stillQueued: r.stillQueued });
    this.endCards();
    this.restore(r.restored, by);
    this.quietBangs(r.bangs ?? []);
    if (r.stillQueued) {
      const n = r.stillQueued;
      this.toast(`Interrupted. ${n === 1 ? 'Your queued message' : `${n} queued messages`} will still run: this Claude Code can't cancel ${n === 1 ? 'it' : 'them'}.`, by);
    }
  }

  // The model picker and Change mode… (chat-settings.ts).
  setModel(model: string, effort: string | null): Promise<SendResult> {
    return this.settings.setModel(model, effort);
  }

  setMode(mode: string): Promise<SendResult> {
    return this.settings.setMode(mode);
  }

  // b, b, Stop of a background shell, and f, f (controls.ts).
  background(): Promise<SendResult> {
    return this.controls.background();
  }

  stopTask(toolUseId: string): Promise<SendResult> {
    return this.controls.stopTask(toolUseId);
  }

  sendNow(draft: { text: string; images: Image[]; uuid?: string } | null, by: By = null): Promise<SendResult> {
    return this.controls.sendNow(draft, by);
  }

  // A card's answer settles its canUseTool request (cards.ts); held messages go after the last card.
  answer(requestId: string, answer: CardAnswer): SendResult {
    const r = this.cards.answer(requestId, answer);
    if ('error' in r) return { ok: false, error: r.error };
    this.d.log('sessions.answer', { sid: this.id, behavior: r.result.behavior, rules: r.rules.length });
    return { ok: true, sid: this.id };
  }

  // ---------- a terminal holds the session (takeover.ts) ----------

  // Esc or an edit in the box: the message no longer waits for the terminal.
  cancelTakeover(): SendResult {
    return this.takeover.cancel();
  }

  // The terminals changed (sessions.ts passes this session's holder).
  terminalChanged(t: Terminal | null): void {
    this.takeover.changed(t);
  }

  // A terminal took the session: its turn (if one runs) is interrupted, then its process ends.
  // Messages held behind a card or waiting for the process go back to the box.
  private yieldTo(t: Terminal): void {
    const already = this.takeover.took(t);
    const waiting = this.queue.splice(0);
    this.state = 'yielded';
    if (already) return;
    // the terminal's CLI sets the mode from here: its transcript says it when the chat comes back
    this.settings.yielded();
    const proc = this.proc, working = this.status.working;
    this.d.log('terminal.took', { sid: this.id, pid: t.pid, running: Boolean(proc) });
    this.giveBack(waiting.filter((m): m is Prompt => m.kind === 'prompt'));
    this.teardown('yield');
    if (!proc) return;
    this.feedRunning();
    void (async () => {
      if (working && !proc.done) {
        try {
          await Promise.race([proc.interrupt(), new Promise((r) => setTimeout(r, YIELD_INTERRUPT_MS))]);
        } catch { /* it ends below either way */ }
      }
      this.closeProc(proc);
    })();
  }

  // A process ends now with its whole tree (sdk.ts close, reap.ts); the counts are logged.
  private closeProc(proc: SessionProcess): void {
    void proc.close().then((r) => {
      if (r?.n) this.d.log('session.treeEnded', { sid: this.id, n: r.n, continued: r.continued, killed: r.killed });
    });
  }

  // ---------- from the transcripts ----------

  // What runs by the transcript changed: subagents and forks make it working, and so does a main turn another
  // process runs.
  runningChanged(r: Running): void {
    this.feedRunning(r);
    const ask = r.ask?.toolUseId ?? '';
    if (ask !== this.askId) { this.askId = ask; this.d.onWaiting?.(this.id); }
    this.takeover.try(); // the terminal's turn may have ended in its transcript
  }

  // The transcript's main turn counts only with no process of ours, and only for records written
  // after ours ended (an open turn our own process left behind is not someone else's). With no
  // process holding the session at all, what the transcript shows running ended with the process
  // that wrote it (after a restart, a crash, a terminal that quit): as of its last record.
  private feedRunning(r: Running = this.d.transcripts.running(this.id)): void {
    const { transcripts } = this.d;
    if (this.unheld() && (r.turn || r.agents > 0 || r.ask || transcripts.facts(this.id)?.working)) {
      const at = transcripts.lastAt(this.id);
      if (at > 0) {
        this.d.log('session.unheld', { sid: this.id });
        transcripts.processEnded(this.id, at);
        r = transcripts.running(this.id);
      }
    }
    this.status.setRunning(r, !this.proc && r.lastAt > this.ownEnd);
  }

  // No process holds the session: none of ours (nor one starting), and no other Claude Code (a
  // terminal's or any other) by a finished scan of the pid files (cli-terminals.ts `free`). Not
  // known counts as held.
  private unheld(): boolean {
    return !this.placeholder && !this.proc && this.state === 'idle' && !this.takeover.terminal && this.d.terminals?.free?.(this.id) === true;
  }

  // An assistant record of the main conversation landed: its preview block goes.
  landed(messageId: string, types: string[]): void {
    this.stream.land(messageId, types);
  }

  // GET /api/image with ref `queued:<id>:<n>`: a queued message's pasted image, while it is in the outbox.
  queuedImage(ref: string): { status: 200; type: string; body: Buffer } | { status: 404 } {
    return this.outbox.image(ref);
  }

  // Before each flush (publisher.ts), with the main items that just changed.
  private landedItems(items: Item[]): void {
    this.outbox.settle(items);
    this.bash.settle(items);
  }

  // ---------- the end ----------

  // Close: its process ends now, background work included, and its `!` commands, cards and "Always allow" rules go.
  // Returns whether a process ran.
  close(): boolean {
    const proc = this.proc;
    this.teardown('close');
    return Boolean(proc && !proc.done);
  }

  // Quit: the process ends now, and its `!` commands; its exit runs nothing (no toast, no next process).
  stop(): void {
    this.teardown('stop');
  }
}

type Msg = { type: string; subtype?: string; [k: string]: unknown };

// The tools an assistant message calls (its tool_use blocks' names).
function toolNames(m: Msg): string[] {
  const content = (m.message as { content?: unknown } | undefined)?.content;
  return Array.isArray(content) ? content.filter((b) => b?.type === 'tool_use' && typeof b.name === 'string').map((b) => b.name as string) : [];
}

// The images a prompt's content sends, in its order (userContent: the order of their tags).
function sentImages(content: Content): Image[] {
  if (typeof content === 'string') return [];
  return content.flatMap((b) => (b.type === 'image' && b.source.type === 'base64' ? [{ mediaType: b.source.media_type, data: b.source.data }] : []));
}
