// Claude Code records to items for one conversation (the main one or a subagent's): a reducer over
// the typed records of claude-jsonl.ts, which reads every raw field. Records arrive in file order,
// and a later record (a tool result, a task notification) updates an earlier item in place. Every
// item has a stable id; takeChanges() lists what changed since the last call.
// This module reduces user and assistant records, turns, titles and the pending ask; its parts hold the rest:
// task-ledger.ts (how tasks ended), transcript-tools.ts (step states), transcript-background.ts (shells and
// monitors) and transcript-agents.ts (helpers).
import os from 'node:os';
import type { JsonRecord, Span } from './tail.ts';
import { BANG_CAP, classify, isSettingCommand, reportText } from './claude-jsonl.ts';
import type { AssistantRecord, ClaudeRecord, TaskNote, ToolUse, UserRecord } from './claude-jsonl.ts';
import { bashPatchesOf, clip, cutAt, inputOf, patchOf, toolLine } from './step-display.ts';
import { imageRefs, parseRef } from './image-header.ts';
import { TaskLedger, msOf, tick } from './task-ledger.ts';
import type { Note, ReadCore } from './task-ledger.ts';
import { TranscriptTools } from './transcript-tools.ts';
import { TranscriptBackground } from './transcript-background.ts';
import { TranscriptAgents } from './transcript-agents.ts';
import { TranscriptTitles } from './transcript-titles.ts';
import type { Agent, Background, BashCall, BgOutput, Changes, Item, OutEvent, PendingAsk, WrittenTitle } from './transcript-types.ts';

const MAX_BANG_CMD = 4000;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

type ToolUseRef = { id: string; ts: string | null; name: string };

// What this module reads from a file's records: a new one when the file is rewritten (Transcript.reset),
// so a reset can't keep a stale field. The parts keep their own the same way.
class ReadState {
  items: Item[] = [];
  byId = new Map<string, Item>();
  seq = 0;
  changed = new Set<string>();
  metaChanged = false;
  customTitle: string | null = null;
  aiTitle: string | null = null;
  permissionMode: string | null = null;
  lastNonPlanMode: string | null = null;
  requestedModel: unknown = null;
  effort: unknown = null;
  firstTs: string | null = null;
  lastTs: string | null = null;
  prs: unknown[] = [];
  // The main thread's turn (docs/Claude Code transcripts.md#turn-ends): opened by a prompt you typed (a
  // user record, a slash command or a queued_command attachment), closed by system/turn_duration,
  // system/stop_hook_summary, an interrupt marker or the result of a permission request nobody answered,
  // or, for a session Plumie's own process drives, by the SDK's `result` (sdkResult): an SDK-driven CLI
  // writes no turn end without a Stop hook. An assistant record after a marker or that result opens it
  // again. status.ts reads it for a session no Plumie process drives.
  turnOpen = false;
  afterMarker = false;
  turnFrom: string | null = null; // when the open turn began: its "Worked for" counts from here
  replied = false; // Claude wrote in the main thread since the turn began
  // The request the CLI retries now: the main thread's latest record is a system/api_error (status.ts).
  apiError: { text: string; status: number | null; credential: boolean } | null = null;
  // The tool uses of the latest assistant message: every record of its `message.id` (one block per
  // record), or the one record when it has no id.
  message: { key: string; uses: ToolUseRef[] } = { key: '', uses: [] };
  lastYou: Item | null = null;
  lastBang: Item | null = null; // the bash-mode command whose output comes next
  lastErrors: string[] = []; // the error results of the record just read, if it held results
  span: Span | undefined; // of the record being pushed
  imageSpans = new Map<string, Span>(); // the line of each record that holds an image (by record id)
  peerNames = new Map<string, string>(); // a peer session's address (`uds:<socket>`) -> its name, from its messages here
  // A subagent's file: when its latest SubagentHandback got a result that isn't an error, and when it last
  // called any tool (docs/Claude Code transcripts.md, "A subagent left with work the CLI still lists").
  handback: string | null = null;
  handbackText = ''; // that SubagentHandback's `message`: its report
  handbackDrafts = new Map<string, string>(); // SubagentHandback tool_use id -> its `message`, until its result
  lastUseAt: string | null = null;
  // A turn a repeat "waiting" notification opened between turns: its text-only replies fold into that line.
  fold: { line: string; ids: string[] } | null = null;
  // f, f's interrupt route: the claude items of each message, and the aside that cut a message short.
  textsOf = new Map<string, string[]>();
  asideOf = new Map<string, string>();
}

export class Transcript {
  readonly sidechain: boolean;
  readonly home: string;
  // The reducer's revision: the clock's value at its latest change (task-ledger.ts tick).
  rev = tick();
  private r = new ReadState();
  private ledger = new TaskLedger();
  private tools: TranscriptTools;
  private bg: TranscriptBackground;
  private helpers: TranscriptAgents;
  private titles: TranscriptTitles;
  private planOf: (toolUseId: string) => string | undefined;

  // `answerOf`: the card answer Plumie stored for a tool use ("Allow once", "Denied: …"), shown as
  // your turn before the tool. The JSONL holds no text for an allowed permission.
  // `planOf`: the plan text an answered plan card showed; the JSONL's ExitPlanMode input can be an
  // older revision (the CLI reads the plan file when it asks).
  // `titlesOf`: the writer's title history, placed among the records by time (title items).
  constructor(opts: { sidechain?: boolean; home?: string; answerOf?: (toolUseId: string) => string | undefined; planOf?: (toolUseId: string) => string | undefined; titlesOf?: () => WrittenTitle[] | undefined } = {}) {
    this.sidechain = opts.sidechain ?? false;
    this.home = opts.home ?? os.homedir();
    const answerOf = opts.answerOf ?? (() => undefined);
    this.planOf = opts.planOf ?? (() => undefined);
    const self = this;
    const core: ReadCore = {
      sidechain: this.sidechain,
      home: this.home,
      items: () => this.r.items,
      item: (id) => this.r.byId.get(id),
      changed: (id) => { this.r.changed.add(id); this.touch(); },
      put: (item) => this.put(item),
      get rev() { return self.rev; },
      touch: () => this.touch(),
    };
    const refresh = (tid: string) => this.refreshTool(tid);
    this.tools = new TranscriptTools(core, this.ledger, {
      hasBackground: (tid) => this.bg.has(tid),
      agentOver: (tid) => { const aid = this.helpers.agentOfTool(tid); return aid !== null && !this.helpers.agentRunning(aid); },
      answerOf,
      planOf: (tid) => this.planOf(tid),
    });
    this.bg = new TranscriptBackground(core, this.ledger, this.tools, { refresh, subHolds: (tid) => this.helpers.subHolds(tid) });
    this.helpers = new TranscriptAgents(core, this.ledger, this.tools, this.bg, refresh);
    this.titles = new TranscriptTitles(core, opts.titlesOf ?? (() => undefined));
  }

  private touch(): void {
    this.rev = tick();
  }

  get items(): Item[] { return this.r.items; }
  get customTitle(): string | null { return this.r.customTitle; }
  get aiTitle(): string | null { return this.r.aiTitle; }
  get permissionMode(): string | null { return this.r.permissionMode; }
  get lastNonPlanMode(): string | null { return this.r.lastNonPlanMode; }
  get requestedModel(): unknown { return this.r.requestedModel; }
  get effort(): unknown { return this.r.effort; }
  get firstTs(): string | null { return this.r.firstTs; }
  get lastTs(): string | null { return this.r.lastTs; }
  get apiError(): { text: string; status: number | null; credential: boolean } | null { return this.r.apiError; }
  get handback(): string | null { return this.r.handback; }
  get handbackText(): string { return this.r.handbackText; }
  get lastUseAt(): string | null { return this.r.lastUseAt; }

  get title(): string | null {
    return this.r.customTitle || this.r.aiTitle;
  }

  get prs(): unknown[] {
    return this.r.prs.slice(-4);
  }

  get total(): number {
    return this.r.items.length;
  }

  get(id: string): Item | undefined {
    return this.r.byId.get(id);
  }

  // The last `last` items, for a first view.
  view(last = 160): { items: Item[]; total: number } {
    return { items: this.r.items.slice(-last), total: this.r.items.length };
  }

  // Back to empty, for a file that was rewritten (docs/Claude Code transcripts.md#quirk-plan-approval-rewrites-the-file).
  // Subagent links, the process end and what the SDK said are kept: they don't come from the file.
  reset(): void {
    this.r = new ReadState();
    this.r.metaChanged = true;
    this.ledger.reset();
    this.tools.reset();
    this.bg.reset();
    this.helpers.reset();
    this.titles.reset();
    this.touch();
  }

  // This subagent's conversation is over (its main conversation says so), or runs again: its steps with no
  // result read stopped while it is over.
  setOver(over: boolean): void {
    if (this.tools.over === over) return;
    this.tools.over = over;
    for (const [tid, it] of this.r.byId) if (it.k === 'tool' && !this.tools.hasResult(tid)) this.refreshTool(tid);
    this.touch();
  }

  takeChanges(): Changes {
    const r = this.r;
    this.titles.placeWritten(Infinity); // the writer's newest titles come after every record read so far
    const { background, agents } = this.helpers.takeChanges();
    const out = { items: [...r.changed], background, agents, meta: r.metaChanged };
    r.changed.clear();
    r.metaChanged = false;
    return out;
  }

  // spans: where each record's line sits in the file (Tailer), so a tool's full result can be read again.
  pushAll(records: JsonRecord[], spans?: Span[]): void {
    records.forEach((d, i) => this.push(d, spans?.[i]));
  }

  // Where an image block sits: its record's line in this conversation's file and the path inside it.
  imageAt(ref: string): { span: Span; recordId: string; path: number[] } | null {
    const p = parseRef(ref);
    const span = p && this.r.imageSpans.get(p.recordId);
    return p && span ? { span, ...p } : null;
  }

  // Where the record holding a tool's result sits in this conversation's file.
  resultSpan(toolUseId: string): Span | undefined {
    return this.tools.f.outSpans.get(toolUseId);
  }

  push(d: JsonRecord, span?: Span): void {
    this.reduce(classify(d), span);
    this.touch();
  }

  private reduce(rec: ClaudeRecord, span?: Span): void {
    const r = this.r;
    r.span = span;
    r.seq++;
    const ts = rec.ts;
    if (ts) {
      r.firstTs ??= ts;
      r.lastTs = ts;
      const ms = msOf(ts);
      if (ms !== null) this.titles.placeWritten(ms);
    }
    this.titles.record(rec.kind);
    // A subagent's record inside the main file (sidechain) is the subagent's, not this thread's.
    const foreign = rec.sidechain && !this.sidechain;
    if (!foreign && (rec.kind === 'user' || rec.kind === 'assistant' || rec.kind === 'turn-end' || rec.kind === 'queued')) r.apiError = null; // the retry is over
    switch (rec.kind) {
      case 'ai-title':
        r.aiTitle = rec.title || null;
        r.metaChanged = true;
        this.titles.retitle('ai', rec.title, rec.uuid || `title@${r.seq}`, ts);
        return;
      case 'custom-title':
        // An empty one removes your rename.
        this.titles.release();
        r.customTitle = rec.title || null;
        r.metaChanged = true;
        this.titles.retitle('you', rec.title, rec.uuid || `title@${r.seq}`, ts);
        return;
      case 'pr-link':
        if (rec.pr != null && !r.prs.includes(rec.pr)) {
          r.prs.push(rec.pr);
          r.metaChanged = true;
        }
        return;
      case 'permission-mode':
        this.noteMode(rec.mode);
        return;
      case 'turn-end':
        if (!foreign) this.turnEnd(rec.by, rec.durationMs, rec.sidechain, ts);
        return;
      case 'queued':
        if (foreign) return;
        {
          const idle = !r.turnOpen;
          if (idle) this.opened(ts); // taken in after the turn ended: it begins the next one
          r.turnOpen = true; // written when a turn takes it in
          r.afterMarker = false;
          if (rec.user) { this.noteMode(rec.user.mode); this.user(rec.user, rec.uuid || `attachment@${r.seq}`, true, idle); }
        }
        return;
      case 'user':
        if (!rec.sidechain) this.noteMode(rec.mode);
        if (!foreign) this.user(rec, rec.uuid || `user@${r.seq}`);
        return;
      case 'assistant':
        if (!foreign) this.assistant(rec, rec.uuid || `assistant@${r.seq}`);
        return;
      case 'api-error':
        if (!foreign) r.apiError = { text: rec.text, status: rec.status, credential: rec.credential };
        return;
      case 'other':
        return;
    }
  }

  // The session's permission mode by its records: a `permission-mode` record, or the `permissionMode` a prompt's
  // record carries (docs/Claude Code transcripts.md, "Permission mode"); the last one wins.
  private noteMode(mode: string): void {
    const r = this.r;
    if (!mode || mode === r.permissionMode) return;
    r.permissionMode = mode;
    if (mode !== 'plan') r.lastNonPlanMode = mode;
    r.metaChanged = true;
  }

  // turn_duration or stop_hook_summary (docs/Claude Code transcripts.md#turn-ends).
  private turnEnd(by: 'turn_duration' | 'stop_hook_summary', durationMs: number | null, sidechain: boolean, ts: string | null): void {
    const r = this.r;
    const you = r.lastYou;
    if (by === 'turn_duration') {
      this.closeTurn();
      if (you && durationMs !== null) {
        you.workedMs = durationMs;
        r.changed.add(you.id);
      }
      return;
    }
    // An SDK-driven CLI writes stop_hook_summary only when a Stop hook ran, and turn_duration hardly
    // ever: the time from the turn's start to it stands in, and a turn_duration after it (the
    // interactive CLI writes one right after) wins.
    this.closeTurn(sidechain ? null : ts);
  }

  // The SDK's `result` for the main turn of the process Plumie drives (session.ts, through
  // Transcripts.sdkResult) at `at` (ISO): the turn's end, as a turn-end record would be. Nothing when
  // the turn already has its time (a turn-end record came first) or ended on an interrupt marker. A turn
  // a `!` command started leaves turnOpen as it was (a CLI's own `!` starts none), so it isn't the guard.
  sdkResult(at: string): void {
    if (this.sidechain) return;
    this.closeTurn(this.r.replied ? at : null); // a local command Claude never answered: no "Worked for"
    this.touch();
  }

  // The turn ends (docs/Claude Code transcripts.md#turn-ends). With `at`, the latest prompt of yours
  // gets the turn's time, from the turn's start to `at` (the page's "Worked for"), unless it has one
  // or was a stop.
  private closeTurn(at: string | null = null): void {
    const r = this.r;
    r.turnOpen = false;
    r.afterMarker = false;
    r.fold = null;
    const you = r.lastYou;
    if (at === null || this.sidechain || !you || you.workedMs !== undefined || you.interrupted) return;
    const from = msOf(r.turnFrom ?? you.ts), to = msOf(at);
    if (from !== null && to !== null && to >= from) {
      you.workedMs = to - from;
      r.changed.add(you.id);
    }
  }

  // A turn begins at `ts`.
  private opened(ts: string | null): void {
    this.r.turnFrom = ts;
    this.r.replied = false;
  }

  // `idle`: a queued record that a turn took in after the one before had ended (it begins the next one).
  private user(u: UserRecord, uuid: string, queued = false, idle = false): void {
    const r = this.r, t = this.tools.f;
    const kind = u.body.kind; // the CLI's caveat (meta) and a command's output (system) keep a held rename line
    if (kind !== 'notification') r.fold = null; // anything else said in a folded turn shows
    if (this.titles.held && kind !== 'meta' && kind !== 'system' && kind !== 'command') this.titles.release();
    const tu = u.toolUse;
    if (tu && tu.toolUseId) {
      const tid = tu.toolUseId;
      // An Agent launched in the background returns at once: its launch result isn't the end.
      if (tu.asyncLaunched) t.bgTool.set(tid, true);
      // A foreground Bash moved to the background while it ran (Ctrl+B, a timeout, or a message
      // sent during it) returns a backgroundTaskId too (17 such results seen): a background shell from then.
      const fg = this.bg.fg(tid);
      if (fg && tu.backgroundTaskId && !this.bg.has(tid)) {
        this.bg.start({ ...fg, toolUseId: tid, taskId: null, kind: 'shell', persistent: false, status: 'running', summary: '', end: null });
      }
      if (tu.taskId) this.bg.setTask(tid, tu.taskId);
      // A SendMessage woke a subagent that had ended: it runs again (agentRunning).
      if (tu.resumedAgentId && u.ts) this.helpers.resumed(tu.resumedAgentId, u.ts);
      if (tu.edit) {
        t.patches.set(tid, patchOf(tu.edit, this.home));
        this.refreshTool(tid);
      }
      if (tu.bashEdit) {
        t.bashPatches.set(tid, bashPatchesOf(tu.bashEdit, this.home));
        this.refreshTool(tid);
      }
    }
    if (u.results.length) {
      const errors: string[] = [];
      for (const res of u.results) {
        const tid = res.toolUseId;
        if (this.tools.landed(res, uuid, u.ts, r.span, res === u.results[0] && tu?.interrupted === true) && r.span) r.imageSpans.set(uuid, r.span);
        this.bg.result(tid, u.ts, res.outputFile, !res.isError);
        if (!res.isError && u.ts && r.byId.get(tid)?.name === 'SubagentHandback') { // its report went back
          r.handback = u.ts;
          r.handbackText = r.handbackDrafts.get(tid) ?? '';
        }
        if (res.taskId && !this.ledger.taskIds.has(tid)) this.bg.setTask(tid, res.taskId); // a subagent's shell or monitor: only its text names it
        if (res.isError) errors.push(tid);
        this.refreshTool(tid);
      }
      r.lastErrors = errors;
      // A permission request nobody answered (the asking process went away): the turn ends with it,
      // as with an interrupt marker, until Claude writes again (docs/Claude Code transcripts.md).
      if (u.unanswered) {
        r.turnOpen = false;
        r.afterMarker = true;
      }
    }
    let body = u.body, text = u.text;
    if (body.kind === 'results' || body.kind === 'meta') return;
    // Bash mode, as the CLI records it: a `<bash-input>` record, then one with its output, or
    // one record with both, several commands, or the next prompt after them (docs/Claude Code
    // transcripts.md, "Bash mode records"). Each command is an item of its own, in place; the record's
    // uuid goes to its only command, or to the prompt after them. One a running turn took in from its
    // queue is `queued` (the turn goes on through it). One Plumie sent as a turn (not `context`) counts
    // the turn's time from it, as your prompt does.
    if (body.kind === 'bash-input') {
      const { runs, then } = body;
      for (let n = 0; n < runs.length; n++) {
        const out = runs[n].out;
        r.lastBang = this.put({ id: n || then ? `${uuid}:bang${n}` : uuid, k: 'bang', ts: u.ts, cmd: clip(runs[n].cmd, MAX_BANG_CMD),
          ...(out ? { sh: { ...out, out: clip(out.out, BANG_CAP), err: clip(out.err, BANG_CAP) } } : {}), ...(queued ? { queued } : {}) });
      }
      if (!then && !queued && !body.context && r.lastBang && runs.length === 1) {
        r.afterMarker = false;
        r.lastErrors = [];
        r.lastYou = r.lastBang;
        this.opened(u.ts);
      }
      if (!then) return;
      text = body.rest;
      body = then;
    }
    if (body.kind === 'bash-output') {
      const b = r.lastBang;
      if (body.out && b && !b.sh) {
        b.sh = { ...body.out, out: clip(body.out.out, BANG_CAP), err: clip(body.out.err, BANG_CAP) };
        r.changed.add(b.id);
      }
      return;
    }
    // Plumie continued it in another folder: a quiet line in place, not a turn
    if (body.kind === 'moved') {
      this.put({ id: uuid, k: 'moved', ts: u.ts, cwd: body.to });
      return;
    }
    // An older version resumed a turn the credentials failed: a quiet line that opens Claude's turn
    if (body.kind === 'resumed') {
      this.prompt(this.put({ id: uuid, k: 'resumed', ts: u.ts }), u.ts);
      return;
    }
    // A scheduled task fired: its prompt opens Claude's turn as yours would, shown as the task's line, not as
    // your message (docs/Claude Code transcripts.md, "A scheduled task's turn")
    if (body.kind === 'scheduled') {
      this.prompt(this.put({ id: uuid, k: 'sched', ts: u.ts, text: clip(text) }), u.ts);
      return;
    }
    // A message from another Claude session: it opens Claude's turn as your prompt does (a running turn
    // that took it in goes on through it), shown as that session's message, not your band and not a helper's report
    if (body.kind === 'peer') {
      if (body.from && body.name) r.peerNames.set(body.from, body.name);
      this.prompt(this.put({ id: uuid, k: 'peer', ts: u.ts, text: clip(body.text), from: cutAt(body.name, 80),
        ...(body.session ? { fromSession: cutAt(body.session, 120) } : {}), ...(queued ? { queued } : {}) }), u.ts, queued);
      return;
    }
    const turnIdle = queued ? idle : !r.turnOpen;
    for (const n of u.notes) {
      const line = this.note(n, u.ts);
      // a repeat of a subagent's "waiting" that opens a turn: Claude's text-only reply to it folds into the line
      if (line && body.kind === 'notification' && turnIdle) r.fold = { line, ids: [] };
    }
    if (body.kind === 'notification' || body.kind === 'system') return;
    if (body.kind === 'report') {
      // A message from one of this session's own subagents is its report: one per subagent, in
      // place of the <result> one. Messages from other sessions stay one item each.
      const agent = body.agent;
      const own = Boolean(agent && this.helpers.toolOfAgent(agent));
      if (own && agent) this.helpers.reported(agent, u.ts);
      this.put({ id: own ? `report:${agent}` : uuid, k: 'report', ts: u.ts, agent, text: clip(body.text.trim(), 3000) });
      return;
    }
    if (body.kind === 'command') {
      const rename = /^\/rename(\s|$)/.test(body.text);
      if (!rename) this.titles.release();
      r.lastYou = this.put({ id: uuid, k: 'you', ts: u.ts, text: body.text, ...(isSettingCommand(body.text) ? { setting: true } : {}) });
      r.turnOpen = true;
      r.afterMarker = false;
      this.opened(u.ts);
      this.titles.release(); // the line a /rename caused comes after it
      return;
    }
    const images = u.images.length;
    const item: Item = { id: uuid, k: 'you', ts: u.ts, text: clip(text), images, ...(queued ? { queued } : {}) };
    if (images) {
      item.imgs = imageRefs(uuid, u.images);
      if (r.span) r.imageSpans.set(uuid, r.span);
    }
    if (body.kind === 'interrupt') {
      // Stopped by you, or a tool you turned down (Claude carries on after it).
      if (body.interrupt === 'stop') item.interrupted = true;
      else item.turnedDown = true;
      // The CLI writes the tools the interrupt cut short as error results just before this marker.
      for (const tid of r.lastErrors) {
        t.interrupted.add(tid);
        this.refreshTool(tid);
      }
      // Either marker ends the turn for now (a later assistant record means Claude carried on).
      r.turnOpen = false;
      r.afterMarker = true;
      r.lastErrors = [];
      const put = this.put(item);
      // A turned-down tool is not a prompt: the turn's time still counts from yours.
      if (body.interrupt === 'stop') r.lastYou = put;
      return;
    }
    // Any other prompt you typed opens a turn (one the running turn took in goes on through it).
    this.prompt(this.put(item), u.ts, queued);
  }

  // A prompt opens Claude's turn at `ts`; one a running turn took in (`queued`) goes on through it.
  private prompt(item: Item, ts: string | null, queued = false): void {
    const r = this.r;
    r.turnOpen = true;
    r.afterMarker = false;
    r.lastErrors = [];
    r.lastYou = item;
    if (!queued) this.opened(ts);
  }

  // One task notification: the task it ends, and a subagent's last message as its report. A subagent's
  // "waiting" shows as one quiet line per subagent with a count; returns that line's id for a repeat of it.
  private note(n: TaskNote, ts: string | null): string | null {
    const r = this.r;
    // A subagent woken again after its first end notifies by task id only, or with the tool use id of
    // what woke it (a SendMessage): its own Agent tool use wins.
    const tid = (n.taskId ? this.helpers.toolOfAgent(n.taskId) : null) ?? n.toolUseId;
    if (n.event !== null && n.taskId) this.bg.event(n.taskId, ts, clip(n.event, 4000)); // a monitor's output lines, by its task id
    if (tid && n.outputFile) this.bg.setOutFile(tid, n.outputFile);
    if (!tid) return null; // a monitor's event: it keeps running
    if (n.taskId) this.bg.setTask(tid, n.taskId);
    const end: Note = { status: n.status ?? 'completed', summary: n.summary ?? '', end: ts, ...(n.waiting ? { waiting: true } : {}) };
    this.ledger.setNote(tid, end);
    // A subagent's last message comes back as <result>: its report, unless it sent one itself. While it
    // waits on its own background work that message isn't its report yet.
    const tool = r.byId.get(tid);
    const agentStep = Boolean(tool && (tool.name === 'Agent' || tool.name === 'Task'));
    // (a recovered report gives way to it: the delivered one, or the CLI's own after all)
    if (n.result !== null && !n.waiting && n.taskId && agentStep && this.helpers.takesResult(n.taskId)) {
      this.put({ id: `report:${n.taskId}`, k: 'report', ts, agent: n.taskId, text: clip(reportText(n.result).trim(), 3000) });
    }
    this.refreshTool(tid);
    if (!n.waiting || !n.taskId || !agentStep) return null;
    const id = `waitnote:${n.taskId}`, was = r.byId.get(id);
    this.put({ id, k: 'waitnote', ts: was?.ts ?? ts, agent: n.taskId, text: clip((n.summary ?? '').trim(), 300), n: (was?.n ?? 0) + 1, last: ts });
    return was ? id : null;
  }

  private assistant(a: AssistantRecord, uuid: string): void {
    const r = this.r;
    const ts = a.ts;
    r.lastErrors = [];
    if (a.requestedModel !== undefined) r.requestedModel = a.requestedModel;
    if (a.effort !== undefined) r.effort = a.effort;
    if (r.afterMarker) r.turnOpen = true;
    r.afterMarker = false;
    r.replied = true;
    // One block per record: the latest message's tool uses span all records of its id.
    const key = a.messageId || `record:${uuid}`;
    if (r.message.key !== key) {
      // the thread moved on: a tool use of the message before with no result never gets one now
      const before = r.message.uses.filter((u) => !this.tools.hasResult(u.id));
      r.message = { key, uses: [] };
      for (const u of before) {
        this.tools.f.passed.add(u.id);
        this.refreshTool(u.id);
      }
    }
    for (const b of a.blocks) {
      if (b.type === 'text') {
        if (!b.text.trim()) continue;
        const id = `${uuid}:${b.index}`, aside = r.asideOf.get(key), fold = r.fold;
        this.put({ id, k: 'claude', ts, text: clip(b.text), ...(aside ? { aside } : {}), ...(fold ? { folded: fold.line } : {}) });
        if (fold && !fold.ids.includes(id)) fold.ids.push(id);
        if (a.messageId) r.textsOf.set(key, [...(r.textsOf.get(key) ?? []).filter((x) => x !== id), id]);
        continue;
      }
      if (b.type !== 'tool_use') continue;
      this.unfold(); // the turn did something: what it said shows
      r.lastUseAt = ts ?? r.lastUseAt;
      const tid = b.id || `${uuid}:${b.index}`;
      r.message.uses.push({ id: tid, ts, name: b.name });
      this.toolUse(b, tid, ts);
    }
  }

  // A folded turn used a tool: its replies show after all, and the rest of it is not folded.
  private unfold(): void {
    const fold = this.r.fold;
    if (!fold) return;
    this.r.fold = null;
    for (const id of fold.ids) {
      const it = this.r.byId.get(id);
      if (it?.folded) {
        delete it.folded;
        this.r.changed.add(id);
      }
    }
  }

  private toolUse(b: ToolUse, tid: string, ts: string | null): void {
    const r = this.r, t = this.tools.f;
    const name = b.name;
    t.bgTool.set(tid, b.background);
    if (b.edit && !t.results.has(tid)) t.inputEdits.set(tid, b.edit);
    if (name === 'SubagentHandback') r.handbackDrafts.set(tid, str(b.input.message));
    this.bg.toolUse(b, tid, ts);
    if (name === 'AskUserQuestion') {
      t.asks.add(tid);
      this.put({ id: tid, k: 'ask', ts, qs: b.questions, answer: null, state: 'pending' });
    } else {
      // The plan sits in the transcript as Claude's reply; the card holds only the decision.
      const plan = name === 'ExitPlanMode' ? this.planOf(tid) ?? b.plan : '';
      if (plan.trim()) this.put({ id: `plan:${tid}`, k: 'claude', ts, text: clip(plan) });
      const [verb, o] = toolLine(name, b.input, this.home);
      const item: Item = { id: tid, k: 'tool', ts, name, verb, obj: cutAt(o, 200), state: 'running' };
      // whom it went to; a reply to a peer session goes to its address, which its message here names
      if (name === 'SendMessage' && b.to !== null) item.to = cutAt(r.peerNames.get(b.to) ?? b.to, 80);
      if (name === 'Agent' || name === 'Task') item.toolUseId = tid;
      const input = inputOf(name, b.input);
      if (input) item.input = input;
      this.put(item);
    }
    this.refreshTool(tid);
  }

  // The session's process ended at `at` (close, idle end, quit, failure). Background shells,
  // monitors and subagents live inside it, so those started before then and still running read as
  // stopped. A notification that arrives later still wins. A foreground tool started before then
  // with no result reads as failed when the process failed (`failed`), else as stopped.
  processEnded(at: string, failed = false): void {
    if (!this.ledger.processEnded(at, failed)) return;
    for (const b of this.bg.own()) this.bg.stopIfEnded(b.toolUseId);
    for (const it of this.r.items) if (it.k === 'tool' && it.state === 'running') this.refreshTool(it.id);
    this.helpers.processEnded();
    this.touch();
  }

  // A task ended, as the SDK's task_notification says (`end` ISO): it reads as ended until the
  // JSONL's own notification lands, which wins.
  // A subagent resumed after an end is keyed by its task id (the agent id): its own Agent tool use wins.
  taskEnded(tid0: string, status: string, summary: string, end: string, taskId = ''): void {
    const tid = (taskId && this.helpers.toolOfAgent(taskId)) || tid0;
    const aid = taskId && tid !== tid0 ? taskId : this.helpers.agentOfTool(tid);
    if (this.ledger.notified(tid) && !(aid && this.helpers.resumedAt(aid))) return;
    this.ledger.setNote(tid, { status, summary, end }, true);
    this.refreshTool(tid);
    this.touch();
  }

  // The SDK's task_started, background_tasks_changed and the foreground steps they can move (transcript-background.ts).
  taskStarted(tid: string, task: string): void {
    this.bg.taskStarted(tid, task);
    this.touch();
  }

  backgroundTasks(taskIds: string[], at: string): void {
    this.bg.backgroundTasks(taskIds, at);
    this.touch();
  }

  foreground(): { ready: string[]; early: string[] } { return this.bg.foreground(); }

  // f, f's interrupt route: the live line as it was, kept as a still record at the end, naming the main step it
  // named then (the newest step of the turn's own, while it runs). `msg`: the message Claude was writing (the stream
  // preview's), whose text, landed or still to land, is greyed above it.
  setAside(at: string, msg: string | null): void {
    const r = this.r;
    const last = [...r.items].reverse().find((i) => i.k === 'tool' && !i.bg);
    const id = `aside:${at}`;
    this.put({ id, k: 'aside', ts: at, ...(last && last.state === 'running' ? { step: last.id } : {}) });
    if (msg) {
      r.asideOf.set(msg, id);
      for (const t of r.textsOf.get(msg) ?? []) {
        const it = r.byId.get(t);
        if (it) { it.aside = id; r.changed.add(t); }
      }
    }
    this.touch();
  }

  private put(item: Item): Item {
    const r = this.r;
    if (item.k === 'you') this.titles.prompted();
    const old = r.byId.get(item.id);
    if (old) {
      for (const key of Object.keys(old)) delete (old as Record<string, unknown>)[key];
      Object.assign(old, item);
      item = old;
    } else {
      r.items.push(item);
      r.byId.set(item.id, item);
    }
    r.changed.add(item.id);
    this.touch();
    return item;
  }

  // Everything a tool id feeds, through its explicit links: its step, its background entry, the helper it
  // launched and a helper's shell or monitor of that id.
  private refreshTool(tid: string): void {
    this.tools.refresh(tid);
    this.bg.noted(tid);
    this.helpers.toolChanged(tid);
  }


  // The main thread's shells and monitors, then each subagent's, tagged with its id.
  background(): Background[] { return this.helpers.background(); }
  getBackground(id: string): Background | undefined { return this.helpers.getBackground(id); }
  // A shell's or monitor's output source, from this file and its subagents' (transcript-agents.ts).
  outputOf(id: string): BgOutput | undefined { return this.helpers.outputOf(id); }
  // The Bash calls of the main thread and its subagents, for detached.ts (transcript-background.ts).
  bashCalls(): BashCall[] { return this.helpers.bashCalls(); }
  // This (subagent's) conversation's background ids that changed since last asked.
  takeBackgroundChanges(): string[] { return this.bg.takeChanges(); }
  outFileOf(id: string): string | undefined { return this.bg.outFileOf(id); }
  eventsOf(taskId: string): OutEvent[] | undefined { return this.bg.eventsOf(taskId); }
  hasEvents(taskId: string): boolean { return this.bg.hasEvents(taskId); }
  // A shell or monitor of this (subagent's) file was added: its main conversation links it to this subagent.
  onBackground(fn: ((tid: string) => void) | null): void { this.bg.onAdd = fn; }

  // Links a subagent to this (main) conversation. `meta` is its .meta.json (null until it
  // arrives), `sub` its own Transcript. Call again when either changes.
  setAgent(id: string, meta: JsonRecord | null | undefined, sub?: Transcript | null): void {
    this.helpers.set(id, meta, sub);
    this.touch();
  }

  agents(): Agent[] { return this.helpers.agents(); }
  getAgent(id: string): Agent | undefined { return this.helpers.getAgent(id); }
  agentRunning(id: string): boolean { return this.helpers.agentRunning(id); }
  recovered(): ReturnType<TranscriptAgents['recovered']> { return this.helpers.recovered(); }
  leftoverOf(aid: string): { since: string; tasks: Background[] } | null { return this.helpers.leftoverOf(aid); }
  leftovers(): ReturnType<TranscriptAgents['leftovers']> { return this.helpers.leftovers(); }
  setLeftover(aid: string, at: string | null): boolean { return this.helpers.setLeftover(aid, at); }

  // Takes in the deliverables a /clear left behind; their parent stays only when it came too.
  carry(list: Agent[]): void {
    this.helpers.carry(list);
    this.touch();
  }

  // The latest message's tool uses still waiting for a result (and the process didn't end after them).
  private waiting(): ToolUseRef[] {
    return this.r.message.uses.filter((u) => !this.tools.hasResult(u.id) && !this.ledger.endedBefore(u.ts));
  }

  // The main thread's turn runs (by the transcript alone): the latest assistant message has a
  // tool_use with no result yet (and the process didn't end after it), or a turn is open and the
  // transcript changed within `quietMs`, so a crashed process doesn't read as working for ever.
  // A question or plan with no result waits on you, not on work: it is pendingAsk's, and goes stale.
  turnRunning(now: number, quietMs: number): boolean {
    if (this.waiting().some((u) => u.name !== 'AskUserQuestion' && u.name !== 'ExitPlanMode')) return true;
    if (!this.r.turnOpen || this.ledger.endedBefore(this.r.lastTs)) return false;
    const last = msOf(this.r.lastTs);
    return last !== null && now - last < quietMs;
  }

  // A question or plan waiting for its answer: the latest assistant message of this thread
  // has an AskUserQuestion or ExitPlanMode with no result (and the process didn't end after it);
  // else the first running subagent's own. Null when none waits. With `now` and `staleMs`, also null
  // when no record here or in a subagent's file is younger than `staleMs`, nor the file itself
  // (`changedAt`, its mtime in ms): the process that asked is gone.
  pendingAsk(now?: number, staleMs?: number, changedAt?: () => number): PendingAsk | null {
    if (now !== undefined && staleMs !== undefined) {
      const last = Math.max(msOf(this.r.lastTs) ?? 0, this.helpers.lastActivity());
      if (last && now - last >= staleMs && now - (changedAt?.() ?? 0) >= staleMs) return null;
    }
    const u = this.waiting().find((x) => x.name === 'AskUserQuestion' || x.name === 'ExitPlanMode');
    if (u) {
      const since = msOf(u.ts) ?? 0;
      if (u.name === 'AskUserQuestion') return { kind: 'question', toolUseId: u.id, agentId: null, since, qs: this.r.byId.get(u.id)?.qs ?? [] };
      return { kind: 'plan', toolUseId: u.id, agentId: null, since, plan: this.r.byId.get(`plan:${u.id}`)?.text ?? '' };
    }
    return this.helpers.pendingAsk();
  }
}

// `<session>.jsonl` -> `<session>/`, the folder that holds `subagents/`.
export function sessionDirOf(transcriptPath: string): string {
  return transcriptPath.replace(/\.jsonl$/, '');
}
