// The types a chat (session.ts and its parts) shares with the publisher, and the one model resolver. Its own module
// so publisher.ts reads a chat's shapes without importing session.ts.
import type { BangRun } from './bang.ts';
import type { Terminal } from './cli-terminals.ts';
import type { Content, Cron, Image } from './sdk.ts';
import type { Client } from './server.ts';
import type { SessionState } from './session-state.ts';
import type { DetachedMeta } from './detached.ts';
import type { ImageRef, Item, PendingAsk } from './transcript-types.ts';

// A message's id as the page makes it (crypto.randomUUID); anything else gets a fresh one.
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The page that acted, for its toasts and its message box; null: none, or every page.
export type By = Client | null;

// Whether other sessions can reach it now (the page's hint and Wake): 'awake' while a process of ours runs, 'asleep'
// when one could start with no message (wake), '' when neither applies (no conversation yet, a terminal holds it).
export type Reach = '' | 'awake' | 'asleep';

// The process side of a session (session.ts's header lists the states). session-state.ts derives what the page shows.
export type Phase = 'idle' | 'starting' | 'running' | 'ending' | 'yielded' | 'takingOver';
export type SendResult = { ok: true; sid: string } | { ok: false; error: string };

// A message for the process: your prompt (a turn), a `!` command's end (a turn too: sdk.ts pushBang), or context
// (`shouldQuery: false`, no turn). `inBox`: the page still holds the prompt (a take-over), so a refusal leaves it
// there. `by`: the page that sent it, which gets it back in its box if it can't go. `images`: the pasted images the
// content carries, which go back with the text. `now`: send-now's draft with nothing queued, pushed as
// `priority: 'now'`.
export type Prompt = { kind: 'prompt'; content: Content; uuid: string; text: string; images: Image[]; inBox?: boolean; by?: By; now?: boolean };
export type Context = { kind: 'context'; text: string; uuid: string };
export type BangEnd = { kind: 'bang'; text: string; uuid: string };
export type Input = Prompt | Context | BangEnd;

// What a chat needs from cli-terminals.ts (tests pass a fake).
export type TerminalSource = {
  holder(sid: string): Terminal | null;
  // no Claude Code outside Plumie has it open, by a finished scan; absent or false: not known
  free?(sid: string): boolean;
  recheck(sid: string): Terminal | null; // the files again, right before acting
  confirm?(sid: string): Promise<Terminal | null>; // the start check: every live pid verified afresh
  onChange(fn: () => void): void;
  end(t: Terminal, note: string, sid: string): Promise<boolean>; // the CLI ended and its transcript settled
  // The `name` the pid file of our own process `pid` gives the session (what ListAgents lists it by), null until written.
  nameOf?(sid: string, pid: number): string | null;
};

// A message you sent while a turn ran, shown pending at the end of the transcript until it lands (outbox.ts).
// `landed`: the id of the prompt item it became; the page shows that item instead once it has it.
// `queued`: sent during a turn. `imgs`: its pasted images as the page loads them (`GET /api/image`
// with ref `queued:<id>:<n>`), in the order the message sends them, so they show as a posted prompt's do.
// `setting`: a slash command that changes the session (claude-jsonl.ts `isSettingCommand`): the page draws its
// command line at once, as it draws the landed one.
export type QueuedMessage = { id: string; text: string; images: number; imgs?: ImageRef[]; landed?: string; queued?: boolean; setting?: true };

// Bash mode: the `!` command that runs, or ran, shown at the end of the transcript until its records land.
// `landed`: the id of the bash item it became; the page shows that item instead.
export type ShownBang = BangRun & { landed?: string };
// The `!` runs of this session since the daemon started, newest last, as the background panel lists them: what
// ran, when and how it ended, without the output (bangOutput has it).
// `waiting`, `quiet`, `cardAt`, `typed`: bang.ts BangRun's (it waits for input, it may, when its card shows,
// you typed into it). `bg`: when you sent it to the background; such a run is never the shown one, so until its
// records land its row draws from `tail`, its last lines of stdout and of stderr.
export type BangMeta = { id: string; cmd: string; at: number; end: number | null; running: boolean; exit: number | null; interrupted: boolean; waiting: boolean; quiet: boolean; cardAt: number | null; typed: boolean; bg: number | null; tail?: { out: string; err: string; cut: boolean }; landed?: string };

// The model and effort you chose (state.json `models`). `default` is the CLI's default model; an
// effort of null or missing is the model's default effort.
export type ModelChoice = { model: string; effort?: string | null };

// The one model resolver, for the header (publisher.ts) and the process (chat-settings.ts): your choice
// wins whole; else what the transcript last asked for; else settings.model.
export function resolveModel(choice: ModelChoice | null | undefined, transcript: { model: string | null; effort: string | null }, fallback?: string): { model: string | null; effort: string | null } {
  if (choice) return { model: choice.model, effort: choice.effort || null };
  return { model: transcript.model || fallback || null, effort: transcript.effort || null };
}

// A chat's permission mode as chat-settings.ts knows it: `now` its process's (or the one its next process starts
// in), `usual` the one a start without a mode takes in its folder, `offer` the modes its folder's settings allow.
export type ModeView = { now: string | null; usual: string | null; offer: string[] };

// The `session` frame of one chat (publisher.ts builds it).
export type SessionMeta = {
  id: string; title: string; name: string; now: string; cwd: string; prs: unknown[];
  state: SessionState; model: unknown; effort: unknown;
  // The permission mode it runs in, or starts in at its next process (chat-settings.ts setMode), and the ones
  // "Change mode…" offers; null until known.
  mode: string | null; modes: string[];
  ask: PendingAsk | null; outbox: QueuedMessage[]; bang: ShownBang | null; bangs: BangMeta[];
  gone: boolean; // its folder was checked and isn't there
  crons: Cron[]; // its process's scheduled tasks (idle.ts)
  detached: DetachedMeta[]; // the processes Claude left running past its Bash calls (detached.ts)
  mem: number | null; // its processes' memory in bytes, as shown (resources.ts); null with none
  files: { gone: string[] }; // the files Claude made that are gone (made-files.ts)
  newFolder: boolean; // a new chat whose own folder is made with its first message (session.ts newFolderIn)
  // Whether other chats reach it (Reach); `peer`: it took part in cross-chat messaging.
  reach: Reach;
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
  reach?(): Reach; // whether other chats reach it
  peer?(): boolean; // it took part in cross-chat messaging
};
