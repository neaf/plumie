// The helpers (subagents) of one main conversation (docs/Claude Code transcripts.md, "Subagents"): each one's
// meta and own conversation, whether it runs (notifications, waiting, resumed by SendMessage, a finished meta,
// left over, the process's end), its report recovered from its hand-back, its shells and monitors, and the
// finished "For review: …" ones carried over a /clear. `agents()` and `background()` are cached per revision.
import type { JsonRecord } from './tail.ts';
import { agentMetaOf } from './claude-jsonl.ts';
import type { AgentMeta } from './claude-jsonl.ts';
import { clip, cutAt } from './step-display.ts';
import { msOf } from './task-ledger.ts';
import type { Note, ReadCore, TaskLedger } from './task-ledger.ts';
import type { TranscriptBackground } from './transcript-background.ts';
import type { TranscriptTools } from './transcript-tools.ts';
import type { Agent, Background, BashCall, BgOutput, Item, OutEvent, PendingAsk } from './transcript-types.ts';

// Records in an ended subagent's file this long after its end notification: it was woken again. Its last
// record comes a few ms before the notification (docs/Claude Code transcripts.md#a-subagent-resumed-by-sendmessage).
const WOKE_MS = 2000;

// What a helper's own conversation (its Transcript) gives the main one.
export interface HelperFile {
  readonly firstTs: string | null;
  readonly lastTs: string | null;
  readonly handback: string | null;
  readonly handbackText: string;
  readonly lastUseAt: string | null;
  readonly total: number;
  readonly items: Item[];
  readonly rev: number;
  get(id: string): Item | undefined;
  background(): Background[];
  getBackground(id: string): Background | undefined;
  bashCalls(): BashCall[];
  takeBackgroundChanges(): string[];
  setOver(over: boolean): void;
  pendingAsk(): PendingAsk | null;
  outFileOf(id: string): string | undefined;
  eventsOf(taskId: string): OutEvent[] | undefined;
  hasEvents(taskId: string): boolean;
  onBackground(fn: ((tid: string) => void) | null): void;
}

type Link = { meta: AgentMeta | null; sub: HelperFile | null };
type Recovered = { agent: string; toolUseId: string; description: string; text: string };
type Leftover = { agent: string; since: string; quiet: string; tasks: Background[] };

// What the main file says of its helpers: a new one when the file is rewritten (TranscriptAgents.reset).
class FileAgents {
  resumes = new Map<string, string>(); // agent id -> when a SendMessage last resumed it (its result's `resumedAgentId`)
  // agent id -> where its report came from; `handback`: recovered from its own file (recover), none here
  reportKind = new Map<string, 'message' | 'result' | 'handback'>();
  reportAt = new Map<string, string>(); // agent id -> when its own report message landed here
  changed = new Set<string>();
}

export class TranscriptAgents {
  private f = new FileAgents();
  // Kept over a rewrite, not read from the file:
  private links = new Map<string, Link>();
  private byTool = new Map<string, string[]>(); // Agent tool_use id -> the helpers whose meta names it, in link order
  private subWork = new Map<string, Set<string>>(); // a helper's shell or monitor (tool_use id) -> the helpers holding it
  // Subagents whose leftover shells and monitors have no process in the session's tree (leftovers.ts), and
  // when that was found: they read as done while leftoverOf still holds.
  private leftover = new Map<string, string>();
  // The finished "For review: …" subagents of the conversation before a /clear, as they were then
  // (Transcripts.rekey): the new id's file has none of them.
  private carried = new Map<string, Agent>();
  private cache: { rev: number; list: Agent[]; byId: Map<string, Agent> } | null = null;
  private bgCache: { rev: number; list: Background[] } | null = null;

  private core: ReadCore;
  private ledger: TaskLedger;
  private tools: TranscriptTools;
  private bg: TranscriptBackground;
  private refresh: (tid: string) => void;

  // `refresh`: the main conversation's step of a tool id, recomputed (transcript.ts refreshTool).
  constructor(core: ReadCore, ledger: TaskLedger, tools: TranscriptTools, bg: TranscriptBackground, refresh: (tid: string) => void) {
    this.core = core;
    this.ledger = ledger;
    this.tools = tools;
    this.bg = bg;
    this.refresh = refresh;
  }

  reset(): void {
    this.f = new FileAgents();
  }

  private mark(aid: string): void {
    this.f.changed.add(aid);
    this.core.touch();
  }

  // The newest revision of this conversation and its helpers' files: the caches hold while it does.
  private rev(): number {
    let rev = this.core.rev;
    for (const a of this.links.values()) if (a.sub && a.sub.rev > rev) rev = a.sub.rev;
    return rev;
  }

  // Links a subagent. `meta` is its .meta.json (null until it arrives), `sub` its own conversation.
  set(id: string, meta: JsonRecord | null | undefined, sub?: HelperFile | null): void {
    const a = this.links.get(id) ?? { meta: null, sub: null };
    if (meta !== undefined) a.meta = meta ? agentMetaOf(meta) : null;
    if (sub !== undefined && sub !== a.sub) {
      a.sub?.onBackground(null);
      a.sub = sub;
      if (sub) {
        sub.onBackground((tid) => this.holds(tid, id));
        for (const b of sub.background()) this.holds(b.toolUseId, id);
      }
    }
    this.links.set(id, a);
    if (meta !== undefined) this.relink();
    this.mark(id);
  }

  private holds(tid: string, aid: string): void {
    const set = this.subWork.get(tid) ?? new Set<string>();
    set.add(aid);
    this.subWork.set(tid, set);
  }

  private relink(): void {
    this.byTool.clear();
    for (const [aid, a] of this.links) {
      const tid = a.meta?.toolUseId;
      if (tid) this.byTool.set(tid, [...(this.byTool.get(tid) ?? []), aid]);
    }
  }

  // A shell or monitor of a helper's file, by its tool use id.
  subHolds(tid: string): boolean {
    for (const aid of this.subWork.get(tid) ?? []) if (this.links.get(aid)?.sub?.getBackground(tid)) return true;
    return false;
  }

  // A step of the main file changed: the helper it launched, and a helper's shell or monitor notified here.
  toolChanged(tid: string): void {
    for (const aid of this.byTool.get(tid) ?? []) this.mark(aid);
    if (!this.bg.has(tid) && this.subHolds(tid)) this.bg.mark(tid);
  }

  // The Agent tool_use id of one of this conversation's subagents (from its launch result or its meta).
  toolOfAgent(agentId: string): string | null {
    if (!agentId) return null;
    const meta = this.links.get(agentId)?.meta;
    if (meta && meta.toolUseId) return meta.toolUseId;
    for (const [tid, task] of this.ledger.taskIds) {
      const it = this.core.item(tid);
      if (task === agentId && it && (it.name === 'Agent' || it.name === 'Task')) return tid;
    }
    return null;
  }

  // The subagent whose Agent tool use this is, by its meta.
  agentOfTool(tid: string): string | null {
    return (tid && this.byTool.get(tid)?.[0]) || null;
  }

  private toolOf(aid: string): string {
    return this.links.get(aid)?.meta?.toolUseId ?? '';
  }

  // A SendMessage woke it at `ts`.
  resumed(aid: string, ts: string): void {
    this.f.resumes.set(aid, ts);
    this.mark(aid);
  }

  // Its own report message landed here.
  reported(aid: string, ts: string | null): void {
    this.f.reportKind.set(aid, 'message');
    if (ts) this.f.reportAt.set(aid, ts);
    this.mark(aid);
  }

  // A notification's <result> is its report, unless one came already (a recovered one gives way to it).
  takesResult(aid: string): boolean {
    if ((this.f.reportKind.get(aid) ?? 'handback') !== 'handback') return false;
    this.f.reportKind.set(aid, 'result');
    return true;
  }

  // The process ended: each subagent's step and the subagent itself.
  processEnded(): void {
    for (const [aid, a] of this.links) {
      const tid = a.meta?.toolUseId;
      if (tid) this.refresh(tid);
      this.mark(aid);
    }
  }

  // Each subagent over or not by this conversation's rule (its own open steps, and its Agent step here), then the
  // ids of the shells and monitors that changed: this file's, the subagents' own, and all of a changed subagent's
  // (they end with it), and the subagents that changed.
  takeChanges(): { background: string[]; agents: string[] } {
    for (const [aid, a] of this.links) {
      const over = !this.agentRunning(aid), tid = a.meta?.toolUseId;
      a.sub?.setOver(over);
      if (over && tid && this.core.item(tid)?.state === 'running') this.refresh(tid);
      if (over) this.recover(aid);
    }
    const bg = new Set(this.bg.takeChanges());
    for (const [aid, a] of this.links) {
      if (!a.sub) continue;
      for (const id of a.sub.takeBackgroundChanges()) bg.add(id);
      if (this.f.changed.has(aid)) for (const b of a.sub.background()) bg.add(b.toolUseId);
    }
    const agents = [...this.f.changed];
    this.f.changed.clear();
    return { background: [...bg], agents };
  }

  // Resumed after its latest end: when its new run began, else null. A SendMessage result after that end names
  // it (`resumedAgentId`), or its file got records well after it (WOKE_MS). The meta keeps `finished: true`
  // through a resume, so that flag can't tell (docs/Claude Code transcripts.md#a-subagent-resumed-by-sendmessage).
  // The run ends at its next notification.
  resumedAt(aid: string): string | null {
    const end = this.ledger.lastEnd(this.toolOf(aid)), at = this.f.resumes.get(aid) ?? null;
    const endMs = msOf(end?.end), atMs = msOf(at);
    if (!end) return at; // a resume before any end was seen: its meta said finished, the notification lags
    if (endMs === null) return null;
    if (atMs !== null && atMs > endMs) return at;
    const last = msOf(this.links.get(aid)?.sub?.lastTs);
    return last !== null && last - endMs > WOKE_MS ? end.end : null;
  }

  // The end of an earlier run of the subagent, one it was resumed after, that a shell or monitor of its
  // own started in; undefined for one of its latest run.
  private endedRunOf(aid: string, b: Background): Note | undefined {
    const from = msOf(b.start);
    if (from === null) return undefined;
    const ends = this.ledger.endsOf(this.toolOf(aid));
    const resumed = msOf(this.f.resumes.get(aid)), back = this.resumedAt(aid);
    for (let i = 0; i < ends.length; i++) {
      const at = msOf(ends[i].end);
      if (at === null || at < from) continue;
      // the run it started in ended here; was the subagent resumed after?
      return i < ends.length - 1 || back || (resumed !== null && resumed > at) ? ends[i] : undefined;
    }
    return undefined;
  }

  // A subagent's own shells or monitors with no end yet (a notification in either file, or the SDK's).
  private ownRunning(aid: string): boolean {
    const sub = this.links.get(aid)?.sub;
    return Boolean(sub && sub.background().some((b) => b.status === 'running' && !this.ledger.noteOf(b.toolUseId) && !this.endedRunOf(aid, b)));
  }

  // The subagent's file has records after `at`: it woke (its own work ended, or a message came).
  private wokeAfter(aid: string, at: string | null): boolean {
    const last = msOf(this.links.get(aid)?.sub?.lastTs), from = msOf(at);
    return last !== null && from !== null && last > from;
  }

  // Its turn ended with its own background work running: its latest notification says it waits and it
  // hasn't woken since.
  private idleWaiting(aid: string): boolean {
    const note = this.ledger.noteOf(this.toolOf(aid));
    return Boolean(note?.waiting) && !this.wokeAfter(aid, note?.end ?? null);
  }

  // Running when `finished` isn't true, its Agent tool has no (final) result and no task
  // notification arrived. A background Agent's launch result isn't final: it ends with the notification.
  // A subagent waiting on its own background work runs too (the CLI marks it `finished` and notifies
  // "waiting"): while that work runs, or once it woke after the notification, until a later one ends it.
  // Resumed after an end (resumedAt), it runs again until its next notification or the process's end.
  // Done once it handed its report back and its leftover work has no process (leftoverOf, setLeftover).
  agentRunning(id: string): boolean {
    const a = this.links.get(id);
    if (!a) return false;
    if (this.leftover.has(id) && this.leftoverOf(id)) return false;
    const tid = a.meta?.toolUseId ?? '';
    const note = this.ledger.noteOf(tid);
    // Its meta says finished and no notification of it ever came: over, whatever its last record, its process
    // alive or not (docs/Claude Code transcripts.md "A subagent that ended without a word"). A resume
    // and "waiting" both follow a notification.
    if (a.meta?.finished && !note) return false;
    const back = this.resumedAt(id);
    if (back) return !this.ledger.endedBefore(back);
    if (note && !note.waiting) return false;
    if (this.endedAgent(id)) return false;
    if (note) return this.ownRunning(id) || this.wokeAfter(id, note.end);
    if (!tid) return true;
    const res = this.tools.result(tid);
    if (res === undefined) return true;
    return !res && this.tools.background(tid);
  }

  // A subagent that had not finished when the session's process ended (it started before then).
  private endedAgent(id: string): boolean {
    const a = this.links.get(id);
    if (!a || this.ledger.endedMs === null) return false;
    const back = this.resumedAt(id);
    if (back) return this.ledger.endedBefore(back);
    const tid = a.meta?.toolUseId ?? '';
    const note = this.ledger.notified(tid);
    if (note && !note.waiting) return false;
    if (a.meta?.finished && !note) return false;
    const res = tid ? this.tools.result(tid) : undefined;
    if (res !== undefined && !(res === false && this.tools.background(tid))) return false; // its result came: finished
    return this.ledger.endedBefore((tid && this.core.item(tid)?.ts) || a.sub?.firstTs);
  }

  // When the subagent handed its report back (its SubagentHandback's result that isn't an error, else its
  // report message here), if it called no tool and wasn't resumed since; else null.
  private handedBack(aid: string): string | null {
    const sub = this.links.get(aid)?.sub;
    const at = sub?.handback ?? this.f.reportAt.get(aid) ?? null, ms = msOf(at);
    if (ms === null) return null;
    const use = msOf(sub?.lastUseAt), resumed = msOf(this.f.resumes.get(aid));
    if ((use !== null && use > ms) || (resumed !== null && resumed > ms)) return null;
    return at;
  }

  // A background subagent of this conversation handed its report back, but the process ended before the turn that
  // brings it here (docs/Claude Code transcripts.md, "A subagent its process ended before its report turn"): its
  // own SubagentHandback's message is its report, the same item a report gets. Only once that process is gone (its
  // end after the handback, or the resumed CLI's `stopped` notification after it): until then the CLI's own report
  // is still on its way. Its own report or a notification's <result> later replaces it in place.
  private recover(aid: string): void {
    const a = this.links.get(aid), tid = a?.meta?.toolUseId ?? '';
    const text = a?.sub?.handbackText.trim() ?? '';
    if (!text || this.f.reportKind.has(aid) || !tid || !this.tools.background(tid)) return;
    const tool = this.core.item(tid);
    if (!tool || (tool.name !== 'Agent' && tool.name !== 'Task')) return;
    const at = this.handedBack(aid), ms = msOf(at);
    if (!at || ms === null) return;
    const note = this.ledger.noteOf(tid);
    if (!this.ledger.endedBefore(at) && !(note?.status === 'stopped' && (msOf(note.end) ?? 0) > ms)) return;
    this.f.reportKind.set(aid, 'handback');
    this.mark(aid);
    this.core.put({ id: `report:${aid}`, k: 'report', ts: at, agent: aid, text: clip(text, 3000) });
  }

  // The reports recover() took from the subagents' own files that Claude hasn't had yet: session.ts sends each as
  // the CLI's <task-notification> before your next message (recoveredNote), and once that lands here it is the
  // report's own record.
  recovered(): Recovered[] {
    const out: Recovered[] = [];
    for (const [aid, kind] of this.f.reportKind) {
      const a = this.links.get(aid);
      if (kind !== 'handback' || !a?.meta?.toolUseId || !a.sub) continue;
      out.push({ agent: aid, toolUseId: a.meta.toolUseId, description: a.meta.description, text: a.sub.handbackText.trim() });
    }
    return out;
  }

  // A subagent left with work the CLI still lists (docs/Claude Code transcripts.md, "A subagent left with work
  // the CLI still lists"): it handed its report back, its latest notification says "waiting", and
  // shells or monitors of its own have no end. Its report time and those tasks; null otherwise.
  leftoverOf(aid: string): { since: string; tasks: Background[] } | null {
    const a = this.links.get(aid);
    if (!a?.sub || !this.ledger.noteOf(a.meta?.toolUseId ?? '')?.waiting) return null;
    const since = this.handedBack(aid);
    if (!since) return null;
    const tasks = a.sub.background().filter((b) => b.status === 'running' && !this.ledger.noteOf(b.toolUseId) && !this.endedRunOf(aid, b));
    return tasks.length ? { since, tasks } : null;
  }

  // Every subagent left so (leftovers.ts reads them): with `quiet`, when anything of it last happened (its
  // report, or a monitor event of its tasks in either file), for the fallback when no process can be matched.
  leftovers(): Leftover[] {
    const out: Leftover[] = [];
    for (const aid of [...this.links.keys()].sort()) {
      const l = this.leftoverOf(aid);
      if (!l) continue;
      let quiet = l.since;
      for (const b of l.tasks) {
        const ev = b.taskId ? this.outputOf(b.toolUseId)?.events.at(-1)?.ts : null;
        if (ev && (msOf(ev) ?? 0) > (msOf(quiet) ?? 0)) quiet = ev;
      }
      out.push({ agent: aid, since: l.since, quiet, tasks: l.tasks });
    }
    return out;
  }

  // leftovers.ts found no process for any of a leftover subagent's tasks (`at`, ISO), or one again (null).
  // True when that changed what shows.
  setLeftover(aid: string, at: string | null): boolean {
    if ((at !== null) === this.leftover.has(aid)) return false;
    if (at === null) this.leftover.delete(aid);
    else this.leftover.set(aid, at);
    this.mark(aid);
    return true;
  }

  // Takes in the deliverables a /clear left behind (above); their parent stays only when it came too.
  carry(list: Agent[]): void {
    const ids = new Set(list.map((a) => a.id));
    for (const a of list) {
      if (this.links.has(a.id)) continue;
      const { parent, ...rest } = a;
      this.carried.set(a.id, parent && ids.has(parent) ? a : rest);
    }
  }

  agents(): Agent[] {
    const rev = this.rev();
    if (this.cache?.rev === rev) return this.cache.list;
    const carried = [...this.carried.keys()].filter((id) => !this.links.has(id));
    const list = [...this.links.keys(), ...carried].sort().map((id) => this.agentOf(id) as Agent);
    this.cache = { rev, list, byId: new Map(list.map((a) => [a.id, a])) };
    return list;
  }

  getAgent(id: string): Agent | undefined {
    return this.cache?.rev === this.rev() ? this.cache.byId.get(id) : this.agentOf(id);
  }

  private agentOf(id: string): Agent | undefined {
    const a = this.links.get(id);
    if (!a) return this.carried.get(id);
    const meta = a.meta;
    const description = meta?.description ?? '';
    const running = this.agentRunning(id);
    const note = this.ledger.noteOf(meta?.toolUseId ?? '');
    // resumed, the end before says nothing about this run
    const status = note && !note.waiting && !this.resumedAt(id) ? note.status : '';
    return {
      id, type: meta?.agentType || 'subagent', fork: meta?.isFork ?? false, description,
      toolUseId: meta?.toolUseId || null, model: meta?.model ?? null, depth: meta?.spawnDepth ?? 1,
      finished: !running, running, review: /^for review:/i.test(description),
      // the meta's stop flag, like `finished`, may outlive a resume: the run's own notification says then
      stopped: !running && ((meta?.stoppedByUser === true && !this.f.resumes.has(id)) || status === 'stopped' || status === 'killed' || (!status && this.endedAgent(id))),
      waiting: running && this.idleWaiting(id),
      // a background subagent over with no report and no word of its end (its meta says finished)
      ...(!running && meta?.finished && !note && meta.toolUseId && this.tools.background(meta.toolUseId) && !this.f.reportKind.has(id) && !this.endedAgent(id) ? { noReport: true } : {}),
      start: a.sub?.firstTs ?? null, end: a.sub?.lastTs ?? null, total: a.sub?.total ?? 0,
      prompt: cutAt((a.sub?.items.find((i) => i.k === 'you')?.text ?? '').trim().split('\n')[0], 200),
      ...this.parentOf(id, meta?.toolUseId ?? ''),
    };
  }

  // The subagent that started this one (its Agent step is in that subagent's own file), none for the main
  // conversation's: the sidebar and the panel nest it under its parent.
  private parentOf(id: string, tid: string): { parent?: string } {
    if (!tid || this.core.item(tid)) return {};
    for (const [aid, a] of this.links) if (aid !== id && a.sub?.get(tid)) return { parent: aid };
    return {};
  }

  // The main thread's shells and monitors, then each subagent's, tagged with its id.
  background(): Background[] {
    const rev = this.rev();
    if (this.bgCache?.rev === rev) return this.bgCache.list;
    const list = this.bg.own();
    for (const aid of [...this.links.keys()].sort()) {
      const sub = this.links.get(aid)?.sub;
      if (sub) for (const b of sub.background()) list.push(this.subBackground(aid, sub, b));
    }
    this.bgCache = { rev, list };
    return list;
  }

  getBackground(id: string): Background | undefined {
    const own = this.bg.get(id);
    if (own) return own;
    for (const aid of this.subWork.get(id) ?? []) {
      const sub = this.links.get(aid)?.sub, b = sub?.getBackground(id);
      if (b && sub) return this.subBackground(aid, sub, b);
    }
    return undefined;
  }

  // A shell or monitor a subagent started lives in that subagent's file. Its notification can
  // land there (already in `b`) or in this file. With none, it runs while its subagent runs (a
  // subagent waiting on it runs). Once the subagent is over it ended with it: a background subagent
  // that notified "finished" had none of its own work running (the CLI says "waiting" then), so it
  // had ended; otherwise (a foreground subagent, stopped, failed, or the process ended) it was stopped.
  private subBackground(aid: string, sub: HelperFile, b0: Background): Background {
    const b: Background = { ...b0, taskId: b0.taskId ?? this.ledger.taskIds.get(b0.toolUseId) ?? null, agentId: aid };
    if (b.status !== 'running') return b;
    const note = this.ledger.noteOf(b.toolUseId);
    if (note) return Object.assign(b, note);
    const tid = this.toolOf(aid);
    // Started in a run of the subagent that ended before it was resumed: it ended with that run.
    const before = this.endedRunOf(aid, b);
    // Left over after its subagent handed its report back, with no process of it (leftovers.ts): ended, and
    // still stoppable, since the CLI's bookkeeping closes only at its stop.
    // Its end is unknown: the report's time stands in (its subagent needed it no longer), the time found once later.
    const left = this.leftover.get(aid), lo = left ? this.leftoverOf(aid) : null;
    if (!before && left && lo) {
      const end = (msOf(b.start) ?? 0) <= (msOf(lo.since) ?? 0) ? lo.since : left;
      return Object.assign(b, { status: 'ended', summary: 'Left over: no process of it runs', end, leftover: true });
    }
    if (!before && this.agentRunning(aid)) return b;
    const fin = before ?? this.ledger.noteOf(tid);
    const finished = Boolean(fin && !fin.waiting && fin.status === 'completed' && this.tools.background(tid) && (before || !this.endedAgent(aid)));
    const end = before ? before.end : sub.lastTs;
    if (finished) Object.assign(b, { status: 'completed', summary: 'Ended before its subagent finished', end: end ?? fin?.end ?? null });
    else Object.assign(b, { status: 'stopped', summary: 'Ended with its subagent', end: end ?? this.ledger.ended });
    return b;
  }

  // A shell's or monitor's output source, from this file and its subagents' (a subagent's monitor
  // can be notified in either).
  // A main-conversation foreground Bash still running with a task id (the SDK's task_started) is a `step`: its
  // output file exists only while it runs and nothing names it (docs/Claude Code transcripts.md, "Quirk: a
  // foreground Bash's output is named nowhere").
  outputOf(id: string): BgOutput | undefined {
    const b = this.getBackground(id);
    if (!b) {
      const it = this.core.item(id), task = this.ledger.taskIds.get(id) ?? null;
      return it && it.k === 'tool' && it.name === 'Bash' && it.state === 'running' && task ? { kind: 'shell', file: null, events: [], task, step: true } : undefined;
    }
    const reads: Pick<HelperFile, 'outFileOf' | 'eventsOf' | 'hasEvents'>[] = [this.bg, ...[...this.links.values()].flatMap((a) => (a.sub ? [a.sub] : []))];
    const file = reads.map((r) => r.outFileOf(id)).find(Boolean) ?? null;
    const task = b.kind === 'shell' ? b.taskId : null;
    const taskId = b.taskId;
    const events = taskId ? reads.flatMap((r) => r.eventsOf(taskId) ?? []) : [];
    if (reads.filter((r) => taskId && r.hasEvents(taskId)).length < 2) return { kind: b.kind, file, events, task };
    // both files have some: by time, counted again
    events.sort((x, y) => (x.ts ?? '').localeCompare(y.ts ?? ''));
    return { kind: b.kind, file, events: events.map((e, n) => ({ ...e, n })), task };
  }

  // The Bash calls of the main thread and its subagents (the last 200 of each file), for detached.ts.
  bashCalls(): BashCall[] {
    const out = this.bg.bashCalls();
    for (const a of this.links.values()) if (a.sub) out.push(...a.sub.bashCalls());
    return out;
  }

  // A question or plan a running subagent waits on, the first by id.
  pendingAsk(): PendingAsk | null {
    for (const [aid, a] of [...this.links].sort(([x], [y]) => (x < y ? -1 : 1))) {
      if (!a.sub || !this.agentRunning(aid)) continue;
      const sub = a.sub.pendingAsk();
      if (sub && !sub.agentId) return { ...sub, agentId: aid };
    }
    return null;
  }

  // The latest record time (ms) in a subagent's file, 0 when none has one.
  lastActivity(): number {
    let last = 0;
    for (const a of this.links.values()) last = Math.max(last, msOf(a.sub?.lastTs) ?? 0);
    return last;
  }
}
