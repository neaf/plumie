// How tasks ended, for one conversation's reducer (transcript.ts) and its parts: the task notifications read
// from the file, the ends the SDK told of, the SDK's live set of background tasks and the session's process
// end. Background work (transcript-background.ts) and helpers (transcript-agents.ts) both read it.
import type { Item } from './transcript-types.ts';

// `waiting`: a subagent's "waiting on its own background work" (claude-jsonl.ts TaskNote), not its end
export type Note = { status: string; summary: string; end: string | null; waiting?: boolean };

export const msOf = (ts: string | null | undefined): number | null => {
  const n = ts ? Date.parse(ts) : NaN;
  return Number.isFinite(n) ? n : null;
};

// One clock for every reducer: a reducer's revision is the clock's value at its latest change, so the newest
// revision among a conversation and its helpers' files says whether anything of them changed.
let clock = 0;
export const tick = (): number => ++clock;

// What the parts read of the conversation they serve (transcript.ts): its items, where an item's change goes,
// and its revision, which `touch` moves on at every change (the helpers' list is cached by it).
export interface ReadCore {
  readonly sidechain: boolean;
  readonly home: string;
  items(): Item[];
  item(id: string): Item | undefined;
  changed(id: string): void;
  put(item: Item): Item;
  readonly rev: number;
  touch(): void;
}

// What the file says: a new one when the file is rewritten (TaskLedger.reset).
class FileNotes {
  notes = new Map<string, Note>(); // tool_use id -> its latest notification (the JSONL's or the SDK's)
  ends = new Map<string, Note[]>(); // tool_use id -> its end notifications that weren't "waiting", oldest first
  sdkEnd = new WeakSet<Note>(); // ends the SDK told of, until the JSONL's own note of them
  taskIds: Map<string, string>; // tool_use id -> the task id (background_tasks_changed lists these)

  // `sdkTasks`: the SDK's task_started ids, which a rewrite keeps.
  constructor(sdkTasks: Map<string, string>) {
    this.taskIds = new Map(sdkTasks);
  }
}

export class TaskLedger {
  private f: FileNotes;
  // Kept over a rewrite, not read from the file:
  // the session's process ended then (ISO, and as ms): work started before it can't still run.
  ended: string | null = null;
  endedMs: number | null = null;
  endedFailed = false; // that end was a process failure (else close, idle end or quit)
  readonly sdkTasks = new Map<string, string>(); // tool_use id -> task id, from the SDK's task_started
  // The SDK's background_tasks_changed level (task ids) for a Plumie-driven process, and the tasks
  // that left it before any notification said how they ended (a note wins).
  live = new Set<string>();
  readonly gone = new Map<string, Note>();

  constructor() {
    this.f = new FileNotes(this.sdkTasks);
  }

  reset(): void {
    this.f = new FileNotes(this.sdkTasks);
  }

  get taskIds(): Map<string, string> { return this.f.taskIds; }

  // The latest notification of a task, from the file or the SDK.
  notified(tid: string): Note | undefined {
    return this.f.notes.get(tid);
  }

  // How a task ended: its notification (the JSONL's or the SDK's), else its leaving the live set.
  noteOf(tid: string): Note | undefined {
    return this.f.notes.get(tid) ?? this.gone.get(tid);
  }

  // A notification (`sdk`: the SDK's). Only an end that isn't "waiting" counts as one of the task's ends.
  setNote(tid: string, note: Note, sdk = false): void {
    this.f.notes.set(tid, note);
    if (!note.waiting) this.addEnd(tid, note, sdk);
  }

  // One more end of a task. The SDK's note of an end gives way to the JSONL's of the same end.
  private addEnd(tid: string, note: Note, sdk: boolean): void {
    const list = this.f.ends.get(tid) ?? [];
    if (!sdk && this.f.sdkEnd.has(list.at(-1) as Note)) list.pop();
    list.push(note);
    if (sdk) this.f.sdkEnd.add(note);
    this.f.ends.set(tid, list);
  }

  endsOf(tid: string): Note[] {
    return this.f.ends.get(tid) ?? [];
  }

  // A task's latest end that wasn't "waiting" (a notification, or its leaving the SDK's live set).
  lastEnd(tid: string): Note | undefined {
    return this.f.ends.get(tid)?.at(-1) ?? this.gone.get(tid);
  }

  // A task id for a tool use; false when it had that one already.
  setTask(tid: string, task: string): boolean {
    if (this.f.taskIds.get(tid) === task) return false;
    this.f.taskIds.set(tid, task);
    return true;
  }

  isLive(tid: string): boolean {
    const task = this.f.taskIds.get(tid);
    return Boolean(task && this.live.has(task));
  }

  // The process ended at `at`; false when an end at or after it is known already.
  processEnded(at: string, failed: boolean): boolean {
    const ms = msOf(at);
    if (ms === null || (this.endedMs !== null && this.endedMs >= ms)) return false;
    this.ended = at;
    this.endedMs = ms;
    this.endedFailed = failed;
    this.live.clear(); // the level is per process: the next one starts empty
    return true;
  }

  // Started no later than the process ended (by time, not by text). No time: before.
  endedBefore(ts: string | null | undefined): boolean {
    if (this.endedMs === null) return false;
    const ms = msOf(ts);
    return ms === null || ms <= this.endedMs;
  }
}
