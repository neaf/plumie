// What the page shows of a chat's status, derived in one place: `session.state` (light, tone, word, mark,
// the command the main turn waits on, background counts), the Dock badge count and the quit-check sentence.
// Pure: every clock reading comes in as `now`, and nothing here arms a timer (publisher.ts arms the flush for
// a command that reaches COMMAND_MS). The page renders `session.state` and decides nothing about status itself.
import type { Retry, Status, StatusDetail } from './status.ts';
import type { Item } from './transcript-types.ts';

//   light    red: needs you (signed out too). green: a turn runs and can be interrupted (thinking, running a
//            command, compacting, retrying, no updates). amber: your turn (idle, stopped, failed), idle with
//            background work too.
//   tone     the state word's colour: red for needs you, amber for retrying, grey for no updates and for resting,
//            else the light.
//   word     "Needs you", "Needs you, sign-in expired", "Thinking", "Running a command", "Waiting", "Idle" (a report
//            unread), "Your turn", "Stopped", "Failed", or the turn's phase ("No updates", "Retrying, attempt 4 of
//            10", "Compacting"). A `!` command waiting for input changes none of these: only its own row says so.
//   mark     the chat mark's key (marks.js): `k_shell` while a command runs, `s_agent` (the still agent mark) while
//            resting. It shows what the agent does, never a queue: queued messages are in the words only.
//   command  the Bash step the main turn waits on, once it has run COMMAND_MS (commandOf); null otherwise.
//   background  how many of Claude's background jobs run (backgroundOf), whatever the status.
//   resting  the main turn is over and background work runs or a job is scheduled, with the writer saying the
//            user waits on it, or a finished job's report waits.
//   stopped  stopped by you: the status `stopped`, or your turn after an Esc Esc interrupt the transcript shows
//            (the latest item is a `stop` interrupt marker, claude-jsonl.ts `Interrupt`; a turned-down tool is not one).
//   needsYou what the chat waits on: the oldest request's kind, the question or plan another process asks, or
//            `signin`; null when it waits on nothing.
//   review   finished "For review: …" helpers not marked reviewed.
//   ready    files a step created that no page has opened or marked read since, still there (made-files.ts).
//   driven   the status comes from Plumie's own process: not the transcript alone (`external`), nor a terminal
//            that holds the chat. Only then are Esc Esc, b b and bash mode offered.
export type Light = 'red' | 'amber' | 'green';
export type Needs = 'question' | 'permission' | 'plan' | 'signin';
// id: its step's item id (the expanded step's state line takes the shell mark too); since: when the command
// started (ms); obj: its description or command; agent: the foreground helper that runs it.
export type Command = { id: string; since: number; obj: string; agent?: string };
export type SessionState = {
  status: Status; since: number; detail: StatusDetail;
  light: Light; tone: Light | 'grey'; word: string; mark: string;
  command: Command | null; background: number; resting: boolean;
  stopped: boolean; needsYou: Needs | null; review: number; ready: number; driven: boolean;
};
export type StateFacts = {
  pending: Needs[]; // the chat's requests' kinds, oldest first
  ask: { kind: 'question' | 'plan' } | null; // a card another process waits on
  interrupted: boolean; // the latest item (titles aside) is a `stop` interrupt marker
  command?: Command | null; // the command the main turn waits on, past COMMAND_MS (commandOf)
  background?: { running: number; report: boolean }; // Claude's background work (backgroundOf)
  scheduled?: number; // the process's scheduled jobs (session.ts setCrons), counted like background work for Waiting
  waiting?: boolean; // the writer's answer: the user waits on something running to come back (writer.ts)
  review: number;
  ready?: number; // files created and not opened (made-files.ts)
  driven: boolean;
};

const LIGHT: Record<Status, Light> = {
  waiting: 'red', signedout: 'red', busy: 'green', compacting: 'green', retrying: 'green', stale: 'green',
  idle: 'amber', stopped: 'amber', failed: 'amber',
};
const PHASE: Partial<Record<Status, { word: string; mark: string }>> = {
  stale: { word: 'No updates', mark: 'stale' },
  retrying: { word: 'Retrying', mark: 'ratelimit' },
  compacting: { word: 'Compacting', mark: 'compact' },
};
const NEEDS_WORD: Partial<Record<Needs, string>> = { signin: 'Needs you, sign-in expired' };
// "Retrying, attempt 4 of 10"
const retryWord = (r: Retry | undefined): string => !r || !r.attempt ? 'Retrying' : `Retrying, attempt ${r.attempt}${r.max ? ` of ${r.max}` : ''}`;

export function sessionState(e: { status: Status; at: number; detail?: StatusDetail }, f: StateFacts): SessionState {
  const status = e.status, detail = e.detail ?? {};
  const needsYou: Needs | null = f.pending[0] ?? (status === 'waiting' ? (f.ask?.kind ?? 'permission') : status === 'signedout' ? 'signin' : null);
  const light: Light = needsYou ? 'red' : LIGHT[status];
  const phase = light === 'red' ? undefined : PHASE[status];
  const stopped = light === 'amber' && !phase && status !== 'failed' && (status === 'stopped' || f.interrupted);
  // a command runs: only while the main turn itself runs, with no phase of its own
  const command = light === 'green' && status === 'busy' ? f.command ?? null : null;
  const running = f.background?.running ?? 0;
  // something runs or is scheduled: a scheduled job counts like background work
  const live = running > 0 || (f.scheduled ?? 0) > 0;
  // the main turn over: that work runs and the writer says you wait on it, or its report waits
  const resting = light === 'amber' && status === 'idle' && !stopped && (live ? f.waiting === true : f.background?.report === true);
  const word = phase ? (status === 'retrying' ? retryWord(detail.retry) : phase.word) : light === 'red' ? (NEEDS_WORD[needsYou as Needs] ?? 'Needs you')
    : light === 'green' ? (command ? 'Running a command' : 'Thinking')
      : resting ? (live ? 'Waiting' : 'Idle')
        : status === 'failed' ? 'Failed' : stopped ? 'Stopped' : 'Your turn';
  const tone: Light | 'grey' = light === 'red' ? 'red' : status === 'retrying' ? 'amber' : status === 'stale' || resting ? 'grey' : light;
  const mark = light === 'red' ? 'pause' : phase ? phase.mark : light === 'green' ? (command ? 'k_shell' : 'work')
    : resting ? 's_agent' : status === 'failed' ? 'failed' : 'stopped';
  return { status, since: e.at, detail, light, tone, word, mark, command, background: running, resting, stopped, needsYou, review: f.review, ready: f.ready ?? 0, driven: f.driven };
}

// The page's kinds for a request: a plan, a permission, else a question.
export function needsOf(kind: string): Needs {
  return kind === 'plan' ? 'plan' : kind === 'permission' ? 'permission' : 'question';
}

// Stopped by you: the latest item (a retitle after Esc Esc aside) is the `stop` interrupt marker.
// claude-jsonl.ts sets `interrupted` for that marker only; a turned-down tool is `turnedDown`.
export function interruptedLast(items: Item[]): boolean {
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].k === 'title') continue;
    return items[i].k === 'you' && items[i].interrupted === true;
  }
  return false;
}

// ---------- what runs: the command the main turn waits on, and the background work ----------
// 3 s: a quicker step keeps the arc, so a turn of short git calls doesn't swap the mark.
export const COMMAND_MS = 3000;
// A thread as commandOf reads it: its items, and the foreground helper a tool use id started (its thread and name).
export type Thread = { items: Item[]; child: (toolUseId: string) => { thread: Thread; name: string } | null };

// The step a thread waits on: its newest step that isn't background work, while that step runs.
export function waitedStep(items: Item[]): Item | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.k === 'tool' && !it.bg) return it.state === 'running' ? it : null;
  }
  return null;
}

// The Bash step the main turn waits on: its own newest running step, or, when that is a foreground helper, the
// one that helper waits on, at any depth. `since`: when a step started (the SDK's tool_progress, else its
// tool_use). Gives the command once it has run COMMAND_MS, and `due`, when a younger one reaches it (ms).
export function commandOf(main: Thread, since: (it: Item) => number | null, now: number): { command: Command | null; due: number | null } {
  let thread: Thread | null = main;
  let agent: string | undefined;
  for (let depth = 0; thread && depth < 8; depth++) {
    const step = waitedStep(thread.items);
    if (!step) break;
    if (step.name === 'Bash') {
      const at = since(step);
      if (at === null) break;
      if (now - at < COMMAND_MS) return { command: null, due: at + COMMAND_MS };
      return { command: { id: step.id, since: at, obj: step.obj ?? '', ...(agent ? { agent } : {}) }, due: null };
    }
    if (step.name !== 'Agent' && step.name !== 'Task') break;
    const child = thread.child(step.toolUseId ?? step.id);
    thread = child?.thread ?? null;
    agent = child?.name;
  }
  return { command: null, due: null };
}

// 60 s: a job that ended with a report keeps the chat idle this long at most while Claude hasn't written since.
// The CLI wakes Claude at once to read it, so a longer wait means it never will (its process went away).
export const REPORT_MS = 60_000;
type Job = { running: boolean; stopped: boolean; end: string | null };
// Claude's background work: how many jobs run that the Main conversation card counts (a helper's own shells,
// monitors and helpers count under it, not here), and whether a job ended, not stopped, after Claude's last words
// or step (`lastMs`) and less than REPORT_MS ago: its report waits to be read.
export function backgroundOf(agents: (Job & { id: string; parent?: string })[], shells: (Job & { agentId?: string })[], lastMs: number | null, now: number): { running: number; report: boolean } {
  const runs = new Set(agents.filter((a) => a.running).map((a) => a.id));
  const top = (parent: string | undefined) => !parent || !runs.has(parent);
  const running = agents.filter((a) => a.running && top(a.parent)).length + shells.filter((b) => b.running && top(b.agentId)).length;
  const waits = (j: Job) => {
    const end = msOf(j.end);
    return !j.running && !j.stopped && end !== null && (lastMs === null || end > lastMs) && now - end < REPORT_MS;
  };
  return { running, report: agents.some(waits) || shells.some(waits) };
}

// Claude's last words or step in a thread (ms): where a report counts as read (backgroundOf).
export function lastWordsMs(items: Item[]): number | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.k !== 'claude' && it.k !== 'tool') continue;
    const ms = msOf(it.ts);
    if (ms !== null) return ms;
  }
  return null;
}

const msOf = (ts: string | null | undefined): number | null => {
  const ms = ts ? Date.parse(ts) : NaN;
  return Number.isNaN(ms) ? null : ms;
};

// ---------- the Dock badge ----------
// What the Dock badge counts, chosen by the client that starts the backend (main.ts --badge): `needs` (1 while a
// chat needs you), `review` (its deliverables to review), `ready` (its created files not opened yet).
export type BadgeCounts = { needs: boolean; review: boolean; ready: boolean };
export const BADGE_DEFAULT: BadgeCounts = { needs: true, review: true, ready: false };
// "needs,ready" to its counts; null for an empty list or an unknown word.
export function parseBadge(v: string): BadgeCounts | null {
  const words = v.split(',').map((w) => w.trim()).filter(Boolean);
  if (!words.length || words.some((w) => w !== 'needs' && w !== 'review' && w !== 'ready')) return null;
  return { needs: words.includes('needs'), review: words.includes('review'), ready: words.includes('ready') };
}

// What a chat adds to the Dock badge: by default 1 while it needs you, plus its deliverables to review.
// No updates, retrying, compacting, thinking, running a command and idle don't count; signed out needs you.
export const badgeOf = (s: SessionState, c: BadgeCounts = BADGE_DEFAULT): number =>
  (c.needs && s.needsYou ? 1 : 0) + (c.review ? s.review : 0) + (c.ready ? s.ready : 0);

// The Dock badge's count, kept as chats change: the shell polls it every 2 s and nothing is rebuilt
// per poll. `onChange` runs when the total moves (the `badge` log line).
export class BadgeCounter {
  private per = new Map<string, number>();
  private total = 0;
  private onChange: (n: number) => void;

  constructor(onChange: (n: number) => void = () => {}) {
    this.onChange = onChange;
  }

  get count(): number {
    return this.total;
  }

  set(sid: string, n: number): void {
    const was = this.per.get(sid) ?? 0;
    if (n > 0) this.per.set(sid, n);
    else this.per.delete(sid);
    if (n === was) return;
    this.total += n - was;
    this.onChange(this.total);
  }

  // A closed chat no longer counts.
  drop(sid: string): void {
    this.set(sid, 0);
  }
}

// ---------- the quit check ----------
// GET /api/quit-check, what "Stop All Work…" and "Restart Backend Now…" ask with: the running turns, the
// background work (one `{sid, kind}` each), `counts` per kind, and `summary`, the alert's sentence after its
// question ("2 sessions are working and 1 background shell will stop."), empty when nothing runs. The shell shows
// `summary` as it is and knows no kind: a new kind is counted and named here. `background` keeps the list shape
// an older shell decodes to ask first (docs/Daemon files.md).
export type QuitCheck = { running: string[]; background: { sid: string; kind: string }[]; counts: Record<string, number>; summary: string };

const KIND_WORDS: Record<string, [string, string]> = {
  subagent: ['subagent', 'subagents'],
  shell: ['background shell', 'background shells'],
  monitor: ['monitor', 'monitors'],
};

export function quitSummary(q: { running: string[]; background: { sid: string; kind: string }[] }): QuitCheck {
  const counts: Record<string, number> = {};
  for (const { kind } of q.background) counts[kind] = (counts[kind] ?? 0) + 1;
  const kinds = [...Object.keys(KIND_WORDS).filter((k) => counts[k]), ...Object.keys(counts).filter((k) => !KIND_WORDS[k]).sort()];
  const work = kinds.map((k) => {
    const n = counts[k];
    const [one, many] = KIND_WORDS[k] ?? [`background ${k}`, `background ${k}s`];
    return `${n} ${n === 1 ? one : many}`;
  });
  const n = q.running.length;
  const turns = n === 0 ? '' : n === 1 ? '1 session is working' : `${n} sessions are working`;
  const list = work.length > 1 ? `${work.slice(0, -1).join(', ')} and ${work.at(-1)}` : (work[0] ?? '');
  const summary = turns && list ? `${turns} and ${list} will stop.` : turns ? `${turns} and will stop.` : list ? `${list} will stop.` : '';
  return { running: q.running, background: q.background.map(({ sid, kind }) => ({ sid, kind })), counts, summary };
}
