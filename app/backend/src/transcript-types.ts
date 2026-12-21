// The shapes the transcript reducer (transcript.ts) builds and the page reads: items, patches, subagents,
// background work, the pending card. They are the wire format: the page reads these field names as they are
// (transcript.js, rail.js, state.js), so a field is renamed only with the page and a protocol VERSION bump.
// Types only.
import type { BashOutput, Denial, Question } from './claude-jsonl.ts';

export type { Question } from './claude-jsonl.ts';
export type Hunk = { o: number; n: number; lines: string[] };
// `bare`: a file a shell command changed with no diff in the record (bashEditDiff.changedFiles).
// `unnumbered`: a diff from the tool's input, with no line numbers (claude-jsonl.ts inputEditOf).
export type Patch = {
  file: string; abs: string; add: number; del: number; created: boolean; cut: boolean; hunks: Hunk[]; bare?: boolean; unnumbered?: true;
};
// A tool result's preview: its first PREVIEW_LINES lines, PREVIEW_BYTES at most; `lines` counts all
// of them, `cut` says the preview isn't all (the page asks for the rest with `toolOutput`).
// `at`: the result's time (its record's), where a foreground Bash's shell view ends its time (R7.2, 2026-11-26).
export type Output = { text: string; lines: number; cut: boolean; interrupted?: boolean; at?: string };
// An image block in a record (a pasted image in your prompt, or one in a tool's result): only where it
// is, never its bytes. `ref` is `<record id>:<block path>` (`3`, or `1.0` for a block in a tool_result's
// content); the page loads it from `GET /api/image`. `w` and `h` come from the image's header when cheap.
export type ImageRef = { ref: string; mediaType: string; w?: number; h?: number };
export type Item = {
  id: string; k: 'you' | 'claude' | 'tool' | 'report' | 'peer' | 'ask' | 'title' | 'bang' | 'moved' | 'resumed' | 'aside' | 'sched' | 'waitnote'; ts: string | null;
  // peer: a message from another Claude session (docs/Claude Code transcripts.md, "Messages between sessions"): its
  // `text`, the sender's name (`from`) and session id when its host gave one (`fromSession`); it opens Claude's turn
  // as your prompt does, or is `queued` when a running turn took it in.
  from?: string; fromSession?: string;
  // waitnote: a subagent's "is waiting on its own background work" notifications, one quiet line per subagent
  // (`agent`) at the first one, `n` of them, the latest at `last` (2026-12-01). claude: `folded` names the
  // waitnote line a text-only reply to a repeat of them folds into; the page doesn't show it.
  n?: number; last?: string | null; folded?: string;
  // aside: f, f interrupted the turn for your queued messages (R9.8, 2026-11-26): the live line as it was then, a
  // still record. `step`: the main step it named (a tool item's id), none while Claude only wrote or thought.
  // claude: `aside` is the id of the aside whose interrupted reply this text was, so it shows greyed above it.
  step?: string; aside?: string;
  cwd?: string; // moved: the folder the session continues in (R3.11), as the page shows it
  cmd?: string; sh?: BashOutput; // bang: a bash-mode command (`!`) and its output, from Plumie or the CLI (R5.13)
  title?: string; by?: 'claude' | 'you'; // title: the shown title changed to this, renamed by you (custom-title) or by Claude
  text?: string; images?: number; workedMs?: number; // you (workedMs also a bang that started a turn); sched: the fired task's prompt
  setting?: true; // you: a slash command that changes the session, not a message to Claude (SETTING_COMMAND, R5.5)
  queued?: boolean; // you, bang: a message a running turn took in from its queue (a `queued_command`), not a turn's start
  // you: an interrupt marker. `interrupted`: you stopped the turn; `turnedDown`: you turned a tool
  // down and Claude carries on (docs/Claude Code transcripts.md#interrupts).
  interrupted?: boolean; turnedDown?: boolean;
  imgs?: ImageRef[]; // you, tool: the images the prompt sent or the result holds (R5.13)
  agent?: string | null; // report
  name?: string; verb?: string; obj?: string; to?: string; state?: string; toolUseId?: string; patch?: Patch; // tool (to: SendMessage's recipient)
  patches?: Patch[]; moreFiles?: number; // tool: the files a Bash command changed (bashEditDiff), and how many more it didn't list
  input?: string; out?: Output; // tool: its input as the expanded step shows it, and its result's preview (R5.6)
  fg?: boolean; // tool: a foreground Bash or Agent still running, which b, b can send to the background (R9)
  bg?: boolean; // tool: a step still running in the background (a background subagent), not the main turn's own (R5.5)
  session?: string; // tool: the session a finished start_session started (R3.15), which its result line links to
  denied?: Denial; // tool, state denied: who said no when it has no card answer (auto mode, or you at a terminal)
  qs?: Question[]; answer?: string | null; // ask
};
export type Background = {
  toolUseId: string; taskId: string | null; kind: 'shell' | 'monitor'; description: string; command: string;
  timeout: unknown; persistent: boolean; start: string | null;
  status: string; summary: string; end: string | null;
  agentId?: string; // started by this subagent (from its own transcript); absent for the main thread's
  // A subagent's shell or monitor left over after it handed its report back, with no process of it in the
  // session's tree (status `ended`): the CLI still lists it, so stopTask still goes (2026-12-01, leftovers.ts).
  leftover?: boolean;
};
export type Agent = {
  id: string; type: string; fork: boolean; description: string; toolUseId: string | null;
  model: unknown; depth: unknown; finished: boolean; running: boolean; review: boolean; stopped: boolean;
  // running, but idle: its turn ended with its own shells or monitors still running, and it wakes when they end
  // (docs/Claude Code transcripts.md#a-subagent-waiting-on-its-own-background-work)
  waiting: boolean;
  // over with no report and no notification: its meta says finished (docs/Claude Code transcripts.md, "A subagent
  // that ended without a word", 2026-12-01); the panel says "ended without a report"
  noReport?: boolean;
  start: string | null; end: string | null; total: number;
  parent?: string; // the subagent that started it, from its own file; absent for the main conversation's (2026-11-27)
  // the first line of its prompt (its own file's first message), so a subagent with no description still has a
  // name in the panel and the sidebar (2026-12-02); '' before its file has a message
  prompt: string;
};
// A question or plan card waiting in the transcript: an AskUserQuestion or ExitPlanMode tool_use of
// the latest assistant message with no tool_result yet (Transcript.pendingAsk). `agentId`: the
// subagent that asked (null: the main conversation). `since`: the tool_use's time (ms, 0 unknown).
export type PendingAsk = { kind: 'question' | 'plan'; toolUseId: string; agentId: string | null; since: number; qs?: Question[]; plan?: string };
// A title Plumie's writer gave the session, and when (ms): state.json `written[sid].history`.
export type WrittenTitle = { title: string; at: number };
export type Changes = { items: string[]; background: string[]; agents: string[]; meta: boolean };
// One event of a monitor (its notification's `<event>`): `n` counts its events from 0, so a reader's
// place survives the oldest ones being dropped past the reducer's event cap.
export type OutEvent = { n: number; ts: string | null; text: string };
// Where a background shell's or monitor's output is (R7.2): a shell's output file (null until its
// result names it), a monitor's events. `task`: a shell's task id, by which task-output.ts finds the file
// the CLI writes while it runs and nothing names it yet (a running foreground Bash, `step`, has only that).
export type BgOutput = { kind: 'shell' | 'monitor'; file: string | null; events: OutEvent[]; task?: string | null; step?: true };
// A Bash tool call (Transcript.bashCalls): times in ms, `end` null while it runs.
export type BashCall = { id: string; description: string; command: string; start: number; end: number | null };
