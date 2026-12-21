// One conversation file's background work (docs/Claude Code transcripts.md, "Background work"): its shells and
// monitors, the output file each names, a monitor's events, the foreground Bash uses that can move to the
// background, and the last BASH_KEPT Bash calls for detached.ts. Ends come from the task ledger.
// It also takes the SDK's word that a foreground Bash or Agent went to the background (task_started,
// background_tasks_changed).
import type { ReadCore, TaskLedger } from './task-ledger.ts';
import { msOf } from './task-ledger.ts';
import type { ToolUse } from './claude-jsonl.ts';
import { cutAt } from './step-display.ts';
import type { TranscriptTools } from './transcript-tools.ts';
import type { Background, BashCall, OutEvent } from './transcript-types.ts';

// What background moves change elsewhere: a step recomputed (transcript.ts refreshTool), and whether a helper's
// file holds a shell or monitor of that id (transcript-agents.ts).
export interface Moves {
  refresh(tid: string): void;
  subHolds(tid: string): boolean;
}

const BASH_KEPT = 200;
// A monitor's events kept per task: the newest, at most this many and this many bytes of text (each event's
// text is cut at 4,000 characters). A chatty monitor over 30 min stays inside both.
export const MAX_EVENTS = 20000;
export const MAX_EVENT_BYTES = 4 * 1024 * 1024;

// A monitor's events, oldest first: a ring that drops the oldest past the count or byte budget.
export class EventRing {
  private list: OutEvent[] = [];
  private head = 0;
  private bytes = 0;
  private next = 0;

  private maxEvents: number;
  private maxBytes: number;

  constructor(maxEvents = MAX_EVENTS, maxBytes = MAX_EVENT_BYTES) {
    this.maxEvents = maxEvents;
    this.maxBytes = maxBytes;
  }

  push(ts: string | null, text: string): void {
    this.list.push({ n: this.next++, ts, text });
    this.bytes += Buffer.byteLength(text);
    while (this.size > 1 && (this.size > this.maxEvents || this.bytes > this.maxBytes)) {
      this.bytes -= Buffer.byteLength(this.list[this.head].text);
      this.head++;
    }
    // drop the dropped ones at once now and then, not on every event
    if (this.head > 1024 && this.head * 2 > this.list.length) {
      this.list = this.list.slice(this.head);
      this.head = 0;
    }
  }

  get size(): number { return this.list.length - this.head; }
  get byteSize(): number { return this.bytes; }

  all(): OutEvent[] {
    return this.list.slice(this.head);
  }
}

type FgBash = Pick<Background, 'description' | 'command' | 'timeout' | 'start'>;
type Call = { description: string; command: string; start: string | null; end: string | null };

// What the file says: a new one when the file is rewritten (TranscriptBackground.reset).
class FileWork {
  bg = new Map<string, Background>();
  changed = new Set<string>();
  fgBash = new Map<string, FgBash>(); // foreground Bash uses, in case one moves to the background
  // Every Bash use, foreground or not (the last BASH_KEPT), with its result's time: detached.ts ties what one left running to it.
  bash = new Map<string, Call>();
  outFiles = new Map<string, string>(); // tool_use id -> a background shell's output file (its result, or its end notification)
  events = new Map<string, EventRing>(); // task id -> a monitor's events
}

export class TranscriptBackground {
  private f = new FileWork();
  // A shell or monitor was added: the main conversation links a helper's to that helper (transcript-agents.ts).
  onAdd: ((tid: string) => void) | null = null;

  private core: ReadCore;
  private ledger: TaskLedger;
  private tools: TranscriptTools;
  private moves: Moves;

  constructor(core: ReadCore, ledger: TaskLedger, tools: TranscriptTools, moves: Moves) {
    this.core = core;
    this.ledger = ledger;
    this.tools = tools;
    this.moves = moves;
  }

  reset(): void {
    this.f = new FileWork();
  }

  get(tid: string): Background | undefined { return this.f.bg.get(tid); }
  has(tid: string): boolean { return this.f.bg.has(tid); }
  own(): Background[] { return [...this.f.bg.values()]; }

  mark(tid: string): void {
    this.f.changed.add(tid);
    this.core.touch();
  }

  // This file's background ids that changed since last asked.
  takeChanges(): string[] {
    const out = [...this.f.changed];
    this.f.changed.clear();
    return out;
  }

  // A shell or monitor from now, stopped at once when the process ended after it started.
  start(entry: Background): void {
    this.f.bg.set(entry.toolUseId, entry);
    this.stopIfEnded(entry.toolUseId);
    this.mark(entry.toolUseId);
    this.onAdd?.(entry.toolUseId);
  }

  // Running, with no notification, and started before the process ended: stopped.
  stopIfEnded(tid: string): void {
    const b = this.f.bg.get(tid);
    if (!b || b.status !== 'running' || this.ledger.noteOf(tid) || !this.ledger.endedBefore(b.start)) return;
    b.status = 'stopped';
    b.end = this.ledger.ended;
    this.mark(tid);
  }

  // Its notification says how it ended.
  noted(tid: string): void {
    const b = this.f.bg.get(tid), note = this.ledger.noteOf(tid);
    if (b && note && (b.status !== note.status || b.end !== note.end || b.summary !== note.summary)) {
      Object.assign(b, note);
      this.mark(tid);
    }
  }

  // A task id for a tool use: in the ledger, and on its shell or monitor.
  setTask(tid: string, task: string): void {
    if (!this.ledger.setTask(tid, task)) return;
    const b = this.f.bg.get(tid);
    if (!b) return;
    b.taskId = task;
    this.mark(tid);
  }

  // A tool's result landed at `ts` (`ok`: not an error): its Bash call ends, the output file it names, and a shell or
  // monitor started in the background runs from its result, not its tool use: a permission card or check can hold
  // the tool use first (docs/Claude Code transcripts.md#quirk-a-background-shell-starts-at-its-result).
  result(tid: string, ts: string | null, outputFile: string, ok: boolean): void {
    this.bashResult(tid, ts);
    if (outputFile) this.setOutFile(tid, outputFile);
    const sb = this.f.bg.get(tid);
    if (sb && ok && ts && (this.tools.background(tid) || sb.kind === 'monitor') && sb.start && Date.parse(ts) > Date.parse(sb.start)) {
      sb.start = ts;
      this.mark(tid);
    }
    this.f.fgBash.delete(tid); // over: it can't move to the background now
  }

  // A task started, as the SDK's task_started says: its task id (background_tasks_changed lists these), and for a
  // foreground Bash or Agent the sign that b, b can move it (docs/Claude Code
  // transcripts.md#quirk-subagent-shells-have-no-task-id-in-sdk-sessions).
  taskStarted(tid: string, task: string): void {
    const ledger = this.ledger;
    if (!tid || !task || ledger.sdkTasks.has(tid)) return;
    ledger.sdkTasks.set(tid, task);
    if (!ledger.taskIds.has(tid)) this.setTask(tid, task);
    if (this.moves.subHolds(tid)) this.mark(tid);
    this.moves.refresh(tid); // a foreground step can go to the background from now (`fg`)
  }

  // f, f: the main conversation's running foreground Bash and Agent steps by tool use id.
  // `ready`: its task_started came, so backgroundTasks(id) moves it; `early`: not yet (the 2 s gap).
  foreground(): { ready: string[]; early: string[] } {
    const ready: string[] = [], early: string[] = [];
    for (const it of this.core.items()) {
      if (it.k !== 'tool' || it.state !== 'running' || !(it.name === 'Bash' || it.name === 'Agent' || it.name === 'Task')) continue;
      if (it.fg) ready.push(it.id);
      else if (!this.ledger.sdkTasks.has(it.id) && !this.tools.background(it.id) && !this.f.bg.has(it.id)) early.push(it.id);
    }
    return { ready, early };
  }

  // The SDK's background_tasks_changed: the whole set of the process's live background tasks (task
  // ids; the caller leaves ambient ones out). A foreground Bash or Agent that joins it went to the
  // background (b, b or Ctrl+B): at once a running shell, or an Agent that runs until its
  // notification, under its tool use id, so the transcript's own result later adds nothing. A task
  // that leaves it with no notification yet reads as completed until one says how it ended.
  backgroundTasks(taskIds: string[], at: string): void {
    const ledger = this.ledger, now = new Set(taskIds);
    const byTask = new Map([...ledger.taskIds].map(([tid, task]) => [task, tid]));
    for (const task of ledger.live) {
      const tid = byTask.get(task);
      if (now.has(task) || !tid || ledger.notified(tid)) continue;
      ledger.gone.set(tid, { status: 'completed', summary: '', end: at });
      this.moves.refresh(tid);
    }
    ledger.live = now;
    for (const task of now) {
      const tid = byTask.get(task);
      if (tid) this.toBackground(tid);
    }
  }

  // A foreground Bash or Agent of this file that is background work now; nothing for other tools.
  toBackground(tid: string): void {
    const fg = this.f.fgBash.get(tid);
    const it = this.core.item(tid);
    if (fg && !this.f.bg.has(tid)) {
      this.start({ ...fg, toolUseId: tid, taskId: this.ledger.taskIds.get(tid) ?? null, kind: 'shell', persistent: false, status: 'running', summary: '', end: null });
    } else if (it && (it.name === 'Agent' || it.name === 'Task') && !this.tools.background(tid)) {
      this.tools.f.bgTool.set(tid, true);
    } else return;
    this.moves.refresh(tid);
  }

  fg(tid: string): FgBash | undefined { return this.f.fgBash.get(tid); }

  // A Bash or Monitor tool use at `ts`: a Bash call kept for detached.ts; a shell or monitor started in the background,
  // or a foreground Bash that can move there (at once when the SDK's live set has it: it moved before this file was
  // read again).
  toolUse(b: ToolUse, tid: string, ts: string | null): void {
    const name = b.name, bash = this.f.bash, command = cutAt(b.command, 300);
    if (name === 'Bash' && !bash.has(tid)) {
      bash.set(tid, { description: b.description, command, start: ts, end: null });
      if (bash.size > BASH_KEPT) bash.delete(bash.keys().next().value as string);
    }
    if (name === 'Monitor' || (name === 'Bash' && b.background)) {
      this.start({
        toolUseId: tid, taskId: this.ledger.taskIds.get(tid) ?? null, kind: name === 'Monitor' ? 'monitor' : 'shell', description: b.description,
        command, timeout: b.timeoutMs, persistent: b.persistent,
        start: ts, status: 'running', summary: '', end: null,
      });
    } else if (name === 'Bash') {
      this.f.fgBash.set(tid, { description: b.description, command, timeout: b.timeout, start: ts });
      if (this.ledger.isLive(tid)) this.toBackground(tid);
    }
  }

  // Its result came at `ts` (none: its start stands in).
  private bashResult(tid: string, ts: string | null): void {
    const call = this.f.bash.get(tid);
    if (call && call.end === null) call.end = ts ?? call.start;
  }

  // This file's Bash calls: `start` its tool use's time (ms), `end` when it is over, null while it runs. A foreground
  // call is over at its result; one in the background (or moved there) when its shell ends; one with no result,
  // when the session's process ended after it.
  bashCalls(): BashCall[] {
    const out: BashCall[] = [];
    const endedMs = this.ledger.endedMs;
    for (const [id, c] of this.f.bash) {
      const start = msOf(c.start);
      if (start === null) continue;
      const bg = this.f.bg.get(id);
      let end: number | null;
      if (bg) {
        const note = this.ledger.noteOf(id);
        end = note && !note.waiting ? msOf(note.end) ?? start : bg.status !== 'running' ? msOf(bg.end) ?? start : null;
      } else end = c.end !== null ? msOf(c.end) ?? start : endedMs !== null && endedMs >= start ? endedMs : null;
      out.push({ id, description: c.description, command: c.command, start, end });
    }
    return out;
  }

  setOutFile(tid: string, file: string): void { this.f.outFiles.set(tid, file); }
  outFileOf(tid: string): string | undefined { return this.f.outFiles.get(tid); }

  // A monitor's output lines, by its task id (its view shows them).
  event(taskId: string, ts: string | null, text: string): void {
    const ring = this.f.events.get(taskId) ?? new EventRing();
    ring.push(ts, text);
    this.f.events.set(taskId, ring);
  }

  eventsOf(taskId: string): OutEvent[] | undefined {
    return this.f.events.get(taskId)?.all();
  }

  hasEvents(taskId: string): boolean {
    return this.f.events.has(taskId);
  }
}
