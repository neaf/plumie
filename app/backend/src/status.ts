// One status per chat, from the SDK's events and the chat's own state, in the page's vocabulary. What the
// page shows of it (words, marks, the command, background counts) is session-state.ts's.
//   busy       thinking: `session_state_changed: running`, or the chat started a turn
//   waiting    needs you: a pending canUseTool request or question, which wins over everything. Only the SDK's
//              own signals make a chat need you; a blocked or denied step in the transcript only reads so on its
//              step. A `!` command waiting for input never does: only the run's own row says so.
//   idle       your turn: idle after a normal `result`, or the process isn't running
//   stopped    stopped by you: idle after a turn that ended by interrupt
//   failed     a `result` that is an error and not an interrupt, or the process failed
// The states that come from one typed message each (sdk.d.ts):
//   signedout  needs you, sign-in expired: an `assistant` message whose `error` is authentication_failed or
//              cloud_credential_error, a `system/api_retry` that is an authentication failure (isAuthFailure),
//              or an `auth_status` with an `error`. Clears when a turn starts (system/init or a send), on a
//              main-thread reply without an error (assistant or stream_event), or on an `auth_status` that ends
//              without one. Wins over everything but a card.
//   stale      no updates: a turn runs, no card waits, and no SDK message of any kind came for STALE_MS (plus the
//              delay of a retry it announced). `keep_alive` is control traffic, not an SDKMessage, so query()
//              never yields it. Clears on the next message.
//   retrying   `system/api_retry`, whatever its error: its attempt, cap and delay, and the CLI's sentence for it
//              (the transcript's system/api_error, Running.apiError), else one worded from the documented `error`
//              and `error_status` (retrySentence). Clears on the next reply, a `system/status`, or the turn's end.
//   compacting `system/status` with status `compacting`. Clears on a `system/status` with any other status, a
//              `system/compact_boundary`, or the turn's end.
// While the main turn runs and the model, not a step, has it, `detail.phase` says what the model does (Phase).
// A turn in another process: with no process of Plumie's, a main turn the transcript shows running
// (Transcript.turnRunning: a tool_use without a result, or a turn opened by a prompt and not closed by
// turn_duration, stop_hook_summary or an interrupt marker, quiet for less than QUIET_MS) is working too. Chats
// with no status of our process use transcriptStatus().
// A permission request nobody answered (claude-jsonl.ts `unanswered`: the process that asked went away) closes
// the turn in the transcript, so it is your turn at once.
// No process at all: once the pid files are read (cli-terminals.ts `free`: no live Claude Code outside Plumie has
// the chat open) and no process of ours runs it, session.ts marks the transcript's process ended as of its last
// record (Transcript.processEnded). A tool cut off mid-way, the open turn, an ask, helpers, shells and monitors
// then read ended, so the chat is your turn at once. Before the first scan nothing is known and the rules above
// stand.
// A card in another process: with no process of Plumie's, a transcript whose thread (main or a running helper's)
// ends on an AskUserQuestion or ExitPlanMode with no result (Transcript.pendingAsk) is needs you, over working;
// its age counts from the tool_use. It clears when the result lands, or once the transcript has been quiet for
// ASK_STALE_MS (your turn then). An ask our own process left behind (a crash) is not one: "Not answered".
// A terminal: `detail.terminal` is the pid of the terminal's Claude Code that holds the chat (cli-terminals.ts),
// whatever the status, and `detail.takeover` says a message of yours waits for it (`waiting`: it runs a turn or
// waits on you) or is taking it back (`taking`).
// Plus `detail.queued` while working: messages pushed during a turn whose uuid no reply has listed
// yet in `user_message_uuid(s)`, trimmed to a result's `queued_turn_count`, emptied at the end.
// A main turn runs from the send (or its `system/init`) to its `result`. The state flag
// (CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS) doesn't move that end: the CLI stays `running` and sends `idle`
// only once its background tasks ended too (docs/Agent SDK.md, "Session state and background tasks"), so
// after the result a `running` or `requires_action` of that same run opens no turn; `system/init` or a
// send does. Only a result whose `queued_turn_count` says more of your messages follow keeps the turn
// running, with the flag, till their turns end or `idle` comes.
// `at` is the backend's clock when the status last changed (for stale: when the last message
// came); the caller stores it.
import path from 'node:path';
import type { SDKAssistantMessageError, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { toolLine } from './step-display.ts';
import type { PendingAsk } from './transcript-types.ts';

export type Status = 'busy' | 'idle' | 'waiting' | 'stopped' | 'failed' | 'signedout' | 'stale' | 'retrying' | 'compacting';
type Outcome = 'idle' | 'stopped' | 'failed';
// text: the result's `result` string, the failure's sentence when it is an error.
// queued: its `queued_turn_count`, your sends that still run as turns after it.
export type ResultLike = { subtype: string; is_error?: boolean; terminal_reason?: string; text?: string; queued?: number };
export type Takeover = 'waiting' | 'taking';
export type Retry = { attempt: number; max: number; at: number; text: string };
// queued: messages waiting for the running turn. retry: the attempt, its cap, when it goes (ms) and why.
// error: the sentence of a failed turn, or of the expired sign-in.
// external: the status is another process's, read from the transcript (its main turn, or its question
// or plan), not Plumie's own process's: the chat is sent as not `driven`.
// phase: what the main turn's model does while thinking (Phase); tool, verb, obj: the step it writes, for `step`.
export type StatusDetail = { queued?: number; retry?: Retry; error?: string; terminal?: number; takeover?: Takeover; external?: true; phase?: Phase; tool?: string; verb?: string; obj?: string };
// The model's phase on the live line, from the SDK's own messages: `model` from a turn's start, a tool's result or a `system/status`
// `requesting` until the first streamed block; then the streamed block's type: `thinking`, `reply` (text) or
// `step` (a tool_use whose input it writes). Main thread only (no parent_tool_use_id); none outside a turn.
export type Phase = 'model' | 'thinking' | 'reply' | 'step';
export type StatusEntry = { status: Status; at: number; detail?: StatusDetail };

// 15 min: longer than the Bash tool's longest timeout (10 min), the longest a foreground tool
// is expected to run without a message, so a slow tool doesn't read as stale.
export const STALE_MS = 15 * 60_000;
// 30 min: an open turn by the transcript alone, with no tool waiting for its result, that hasn't
// changed for this long is your turn (its process may have crashed).
export const QUIET_MS = 30 * 60_000;
// 12 h: a question or plan in another process's transcript whose files haven't changed for this long
// is your turn, not needs you: the process that asked is long gone (Transcript.pendingAsk).
export const ASK_STALE_MS = 12 * 60 * 60_000;
// 30 s: how long after its last message a CLI whose run isn't idle yet, with no main turn running, still owes one
// (SessionStatus.settling): a background task's end and the turn for its report come within about 2 s
// (docs/Agent SDK.md, "A background helper's end and the turn it owes"); a CLI that keeps saying running with
// nothing to do (a helper's leftover work it still lists) no longer holds an update or the idle exit back after this.
export const SETTLE_MS = 30_000;
// What runs by the transcript: subagents and forks, the main turn, and when it last changed (ms),
// and the question or plan it waits on (null or absent: none).
// apiError: the request the CLI retries now, by the transcript (its system/api_error), or none.
export type ApiError = { text: string; status: number | null; credential: boolean };
export type Running = { agents: number; turn: boolean; lastAt: number; ask?: PendingAsk | null; apiError?: ApiError | null };
export const AUTH_ERRORS: readonly SDKAssistantMessageError[] = ['authentication_failed', 'cloud_credential_error'];

// Whether a retried request failed on its sign-in or credentials, the one place that decides:
// the documented `error` (authentication_failed, cloud_credential_error) or `error_status` (401, 403) of the
// `system/api_retry` first; then the transcript's `isCloudCredentialError`; the sentence only as a fallback,
// when the error says nothing more (`unknown`, no HTTP status).
const AUTH_TEXT = /\b(security token|token|credentials?|sign-?in|session)\b[^.]*\b(expired|invalid|not valid|could not be (loaded|found|resolved))\b|\bexpired\b[^.]*\b(token|credentials?)\b|\bcould not load (sky )?credentials\b/i;
export function isAuthFailure(error: unknown, status: unknown, api?: ApiError | null): boolean {
  if (AUTH_ERRORS.includes(error as SDKAssistantMessageError)) return true;
  if (status === 401 || status === 403) return true;
  if (api?.credential || api?.status === 401 || api?.status === 403) return true;
  return (error === 'unknown' || error == null) && (status == null) && Boolean(api?.text && AUTH_TEXT.test(api.text));
}

// The sentence of a retry when the transcript has none (yet): from the documented fields alone.
const RETRY_WHY: Partial<Record<SDKAssistantMessageError, string>> = {
  rate_limit: 'Rate limited', overloaded: 'The API is overloaded', server_error: 'The API had a server error',
  authentication_failed: 'The sign-in was refused', cloud_credential_error: 'The model\'s credentials failed',
  billing_error: 'A billing error', model_not_found: 'The model wasn\'t found', invalid_request: 'The request was refused',
};
export function retrySentence(error: unknown, status: unknown): string {
  const why = RETRY_WHY[error as SDKAssistantMessageError] ?? (status == null ? 'The connection failed' : 'The request failed');
  return typeof status === 'number' ? `${why} (HTTP ${status})` : why;
}

// One sentence of a result's text, for the failed status (at most 300 characters).
export function failureSentence(text: unknown): string {
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
}
export type Timer = (fn: () => void, ms: number) => () => void;
const realTimer: Timer = (fn, ms) => {
  const t = setTimeout(fn, ms);
  t.unref?.();
  return () => clearTimeout(t);
};
type Loose = { type: string; subtype?: string; [k: string]: unknown };

// The status a session has when its process isn't running (after a restart): a turn that was
// working or waiting when Plumie quit is your turn now. Signed out stays until the next turn.
export function restored(stored: { status?: unknown; at?: unknown } | undefined): StatusEntry | null {
  if (!stored || typeof stored.at !== 'number') return null;
  const st = stored.status;
  if (st === 'stopped' || st === 'failed' || st === 'idle' || st === 'signedout') return { status: st, at: stored.at };
  if (st === 'refreshing') return { status: 'signedout', at: stored.at }; // an older version's sign-in refresh status
  return { status: 'idle', at: stored.at };
}

export function outcomeOf(r: ResultLike): Outcome {
  if (r.terminal_reason === 'aborted_streaming' || r.terminal_reason === 'aborted_tools') return 'stopped';
  if (r.subtype !== 'success' || r.is_error) return 'failed';
  return 'idle';
}

export class SessionStatus {
  status: Status;
  at: number;
  detail: StatusDetail = {};
  private onChange: (e: StatusEntry) => void;
  private now: () => number;
  private running = false;
  private flag = false; // a session_state_changed event was seen
  private cliRunning = false; // the CLI's whole run said running or requires_action since its last idle
  private outcome: Outcome;
  private pending = 0;
  private external = false; // a main turn running in another process, from the transcript
  private ask: PendingAsk | null = null; // a question or plan waiting in another process, from the transcript
  private stopping = false; // an interrupt was sent and its result hasn't come yet
  private hurrying = false; // f, f interrupted the turn so its queued messages run now: no Stop
  private signedOut: boolean;
  private compacting = false;
  private retry: { attempt: number; max: number; at: number; error: unknown; status: unknown } | null = null;
  private apiError: ApiError | null = null; // the transcript's sentence for the request the CLI retries
  private errorText = ''; // the sentence of the failed turn or the expired sign-in
  private queued: string[] = []; // uuids pushed during a turn, not yet listed by a reply
  private phase: Phase | null = null; // what the main turn's model does (Phase)
  private writing: { name: string; json: string; verb: string; obj: string } | null = null; // the step it writes
  private last: number; // when the last SDK message came (or the turn started, or a card was answered)
  private staleMs: number;
  private timer: Timer;
  private cancelStale: (() => void) | null = null;
  private resulted = false; // the main turn's result came and no turn started since (idle may come much later)
  private terminal = 0; // the pid of a terminal's CLI that holds the session, 0 for none
  private takeover: Takeover | null = null;

  constructor(init: StatusEntry | null, onChange: (e: StatusEntry) => void, now: () => number = Date.now, opts: { staleMs?: number; timer?: Timer } = {}) {
    this.onChange = onChange;
    this.now = now;
    this.staleMs = opts.staleMs ?? STALE_MS;
    this.timer = opts.timer ?? realTimer;
    this.status = init?.status ?? 'idle';
    this.at = init?.at ?? now();
    this.last = this.at;
    this.signedOut = this.status === 'signedout';
    this.outcome = this.status === 'stopped' || this.status === 'failed' ? this.status : 'idle';
  }

  get working(): boolean {
    return this.running;
  }

  // No main turn runs, but the CLI's run isn't idle and spoke within SETTLE_MS: it owes a turn, as after a
  // background subagent's end, whose report turn comes after its task_notification and the empty
  // background_tasks_changed (docs/Agent SDK.md, "A background helper's end and the turn it owes"). Ending the
  // process now loses that turn and the report, so the update restart and the idle exit wait (main.ts busy).
  get settling(): boolean {
    return this.flag && this.cliRunning && !this.running && this.now() - this.last < SETTLE_MS;
  }

  // Messages pushed during the turn that no reply has listed yet (f, f sends them now).
  get queuedCount(): number {
    return this.queued.length;
  }

  // Another process runs the main turn, or asks its question, by the transcript (no process of ours).
  get externalTurn(): boolean {
    return this.external || this.ask !== null;
  }

  // The session pushed a message, or a turn began (system/init comes at the start of each turn).
  turnStarted(): void {
    this.running = true;
    this.resulted = false;
    this.signedOut = false;
    this.errorText = '';
    this.last = this.now();
    this.setPhase('model');
    this.update();
  }

  // The session pushed a message: during a turn it is queued until a reply lists its uuid.
  pushed(uuid: string): void {
    if (!this.running) return;
    this.queued.push(uuid);
    this.update();
  }

  // Every message the process yields, before the caller's own handling (init, state, result).
  observe(msg: SDKMessage): void {
    const m = msg as unknown as Loose;
    this.last = this.now();
    const seen = uuidsOf(m);
    if (seen.length) this.queued = this.queued.filter((q) => !seen.includes(q));
    if (m.parent_tool_use_id == null) this.phaseFrom(m);
    if (m.type === 'assistant' || m.type === 'stream_event') {
      const err = m.error as SDKAssistantMessageError | undefined;
      if (err && AUTH_ERRORS.includes(err)) {
        if (!this.signedOut || !this.errorText) this.errorText = this.retryText();
        this.signedOut = true;
      } else if (m.parent_tool_use_id == null) this.signedOut = false;
      this.retry = null;
    } else if (m.type === 'system' && m.subtype === 'api_retry') {
      this.retry = { attempt: num(m.attempt), max: num(m.max_retries), at: this.last + num(m.retry_delay_ms), error: m.error, status: m.error_status };
      if (isAuthFailure(m.error, m.error_status, this.apiError)) this.signedOut = true;
    } else if (m.type === 'system' && m.subtype === 'status') {
      this.compacting = m.status === 'compacting';
      this.retry = null;
    } else if (m.type === 'system' && m.subtype === 'compact_boundary') {
      this.compacting = false;
    } else if (m.type === 'auth_status') {
      if (typeof m.error === 'string' && m.error) this.signedOut = true;
      else if (m.isAuthenticating === false) this.signedOut = false;
    } else if (m.type === 'result') {
      const n = m.queued_turn_count;
      if (typeof n === 'number' && n >= 0 && this.queued.length > n) this.queued = this.queued.slice(this.queued.length - n);
      this.compacting = false;
      this.retry = null;
    }
    this.update();
  }

  stateChanged(state: string): void {
    this.flag = true;
    this.cliRunning = state === 'running' || state === 'requires_action';
    if (state === 'running' || state === 'requires_action') {
      if (!this.resulted) { // after the result it is background work, not the main turn
        if (!this.running) this.setPhase('model');
        this.running = true;
      }
    } else if (state === 'idle') {
      this.turnOver();
      this.resulted = false;
      this.stopping = false; // an interrupt after the turn's result had nothing to stop
      this.hurrying = false;
    }
    this.update();
  }

  // You interrupted the turn: the result that ends it is "stopped by you", whatever its subtype.
  // Not once the turn's result came (between it and idle): that turn is over, the next isn't stopped.
  interrupted(): void {
    if (this.resulted) return;
    this.stopping = true;
  }

  // The interrupt never reached the CLI: the turn's result is its own.
  interruptFailed(): void {
    this.stopping = false;
    this.hurrying = false;
  }

  // f, f interrupted the turn so the queued messages run next: its aborted result is no Stop
  // and no failure, the next turn follows. Not once the turn's result came.
  hurried(): void {
    if (this.resulted) return;
    this.hurrying = true;
  }

  result(r: ResultLike): void {
    this.outcome = this.stopping ? 'stopped' : this.hurrying ? 'idle' : outcomeOf(r);
    if (this.outcome === 'failed' && r.text) this.errorText = failureSentence(r.text) || this.errorText;
    this.stopping = false;
    this.hurrying = false;
    this.resulted = true;
    if (!this.flag || !(r.queued && r.queued > 0)) this.turnOver();
    this.update();
  }

  // What runs by the transcript changed. `external`: the caller has no process for the session, so
  // a running main turn there is another process's. One starting makes the old outcome history.
  setRunning(r: Running, external: boolean): void {
    this.apiError = r.apiError ?? null;
    // the sentence can tell an authentication failure the retry's fields didn't (isAuthFailure's fallback)
    if (this.retry && this.running && isAuthFailure(this.retry.error, this.retry.status, this.apiError)) this.signedOut = true;
    const turn = external && r.turn;
    if (turn && !this.external) {
      this.outcome = 'idle';
      this.signedOut = false;
    }
    this.external = turn;
    this.ask = external && r.ask ? r.ask : null;
    this.update();
  }

  setPending(n: number): void {
    this.pending = n;
    this.last = this.now(); // waiting on you is no silence
    this.update();
  }

  // Signed out (needs you, sign-in expired): session.ts tells main.ts when it changes.
  get signedOutNow(): boolean {
    return this.signedOut;
  }

  // A terminal's CLI holds the session (its pid), or no longer (0).
  setTerminal(pid: number): void {
    this.terminal = pid > 0 ? pid : 0;
    this.update();
  }

  // A message waits to take the session back from the terminal, or no longer (null).
  setTakeover(t: Takeover | null): void {
    this.takeover = t;
    this.update();
  }

  // The process ended: on purpose (idle timeout, close, quit) or not (failed).
  processEnded(failed: boolean): void {
    this.turnOver();
    this.resulted = false;
    this.cliRunning = false;
    this.pending = 0;
    if (failed) this.outcome = 'failed';
    this.update();
  }

  // A start that never happened (the folder is gone).
  failed(): void {
    this.processEnded(true);
  }

  // The retry's sentence: the CLI's own (the transcript), else one from the documented fields.
  private retryText(): string {
    if (!this.retry) return this.apiError?.text ?? '';
    return this.apiError?.text || retrySentence(this.retry.error, this.retry.status);
  }

  private turnOver(): void {
    this.running = false;
    this.compacting = false;
    this.retry = null;
    this.queued = [];
    this.setPhase(null);
  }

  private setPhase(p: Phase | null): void {
    this.phase = p;
    if (p !== 'step') this.writing = null;
  }

  // The model's phase from one main-thread message (Phase): a stream_event's block, a tool's result, a request.
  private phaseFrom(m: Loose): void {
    if (!this.running) return; // a late message after the turn's end opens no phase
    if (m.type === 'user') return this.setPhase('model'); // a tool's result went back: the next request
    if (m.type === 'system' && m.subtype === 'status' && m.status === 'requesting') return this.setPhase('model');
    if (m.type !== 'stream_event') return;
    const ev = (m.event ?? {}) as { type?: string; content_block?: { type?: string; name?: unknown }; delta?: { type?: string; partial_json?: unknown } };
    if (ev.type === 'message_start') return this.setPhase('model');
    if (ev.type === 'content_block_start') {
      const t = ev.content_block?.type;
      if (t === 'thinking' || t === 'redacted_thinking') return this.setPhase('thinking');
      if (t === 'text') return this.setPhase('reply');
      if (t === 'tool_use' || t === 'server_tool_use') {
        const name = typeof ev.content_block?.name === 'string' ? ev.content_block.name : '';
        this.setPhase('step');
        this.writing = { name, json: '', verb: toolLine(name, {}, '')[0], obj: '' };
      }
      return;
    }
    if (ev.type === 'content_block_delta' && ev.delta?.type === 'input_json_delta' && this.writing && typeof ev.delta.partial_json === 'string') {
      const w = this.writing;
      if (w.obj || w.json.length > WRITING_SCAN) return; // found, or past where a target would be
      w.json += ev.delta.partial_json;
      w.obj = writingObj(w.name, w.json);
    }
  }

  // Needs you wins; then signed out; then, while a turn runs: no updates, rate limited,
  // compacting, working. After the turn: the outcome (a turn in another process is working).
  private update(): void {
    const now = this.now();
    const silentFor = this.staleMs + (this.retry ? Math.max(0, this.retry.at - this.last) : 0);
    const stale = this.running && this.pending === 0 && now - this.last >= silentFor;
    const next: Status = this.pending > 0 || this.ask ? 'waiting'
      : this.signedOut ? 'signedout'
        : !this.running ? (this.external ? 'busy' : this.outcome)
          : stale ? 'stale' : this.retry ? 'retrying' : this.compacting ? 'compacting' : 'busy';
    const detail: StatusDetail = {};
    if (next === 'busy' && this.queued.length) detail.queued = this.queued.length;
    if (next === 'busy' && this.phase) {
      detail.phase = this.phase;
      if (this.writing) Object.assign(detail, { tool: this.writing.name, verb: this.writing.verb, obj: this.writing.obj });
    }
    if (next === 'retrying' && this.retry) detail.retry = { attempt: this.retry.attempt, max: this.retry.max, at: this.retry.at, text: this.retryText() };
    const why = this.signedOut && this.retry ? this.retryText() : this.errorText;
    if ((next === 'signedout' || next === 'failed') && why) detail.error = why;
    if (this.terminal) detail.terminal = this.terminal;
    if (this.takeover) detail.takeover = this.takeover;
    if (!this.running && this.pending === 0 && (this.ask || this.external)) detail.external = true;
    this.armStale(next, silentFor - (now - this.last));
    // another process's card: its age counts from the tool_use, a new card's from its own
    const askAt = next === 'waiting' && this.pending === 0 && this.ask ? this.ask.since || now : null;
    if (next === this.status && sameDetail(detail, this.detail) && (askAt === null || askAt === this.at)) return;
    if (askAt !== null) this.at = askAt;
    else if (next !== this.status) this.at = next === 'stale' ? this.last : now;
    this.status = next;
    this.detail = detail;
    this.onChange({ status: next, at: this.at, detail });
  }

  // One timer while a turn runs and messages may stop: it checks again when the silence would
  // reach the threshold; a message that came meanwhile only moves the next check on.
  private armStale(next: Status, left: number): void {
    const watch = this.running && this.pending === 0 && next !== 'stale' && next !== 'signedout';
    if (!watch) {
      this.cancelStale?.();
      this.cancelStale = null;
      return;
    }
    if (this.cancelStale) return;
    this.cancelStale = this.timer(() => {
      this.cancelStale = null;
      this.update();
    }, Math.max(1000, left));
  }
}

// Whether a turn runs that a message sent now queues behind.
export function queuesBehind(s: Status): boolean {
  return s === 'busy' || s === 'retrying' || s === 'compacting';
}

// The status of a session no process of ours set (the transcript alone): busy while its main turn
// runs, else idle (session-state.ts reads it idle with background work, or your turn). A question or
// plan waiting there is needs you.
export function transcriptStatus(r: Running): Status {
  return r.ask ? 'waiting' : r.turn ? 'busy' : 'idle';
}

// 4000 characters: a step's target (a path, a description, a pattern) comes first in its input, so a partial input
// this long with none found has none to find; the rest (a file's content) isn't scanned.
const WRITING_SCAN = 4000;
const STRING_FIELD = /"([A-Za-z_]+)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
// The target of a step whose input the model still writes (Phase `step`): from the string fields of its partial
// input_json_delta text that are complete, as the step's own line names it (step-display.ts toolLine); a file by its
// name alone ("writing Edit(CHANGELOG.md)"). Empty until a field it names is complete.
export function writingObj(name: string, json: string): string {
  const input: Record<string, string> = {};
  for (const [, k, v] of json.matchAll(STRING_FIELD)) {
    try { input[k] = JSON.parse(`"${v}"`) as string; } catch { /* a cut escape: not complete */ }
  }
  const obj = toolLine(name, input, '')[1];
  return (input.file_path || input.notebook_path) && obj ? path.basename(obj) : obj;
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function uuidsOf(m: Loose): string[] {
  const out = Array.isArray(m.user_message_uuids) ? m.user_message_uuids.filter((u): u is string => typeof u === 'string') : [];
  if (typeof m.user_message_uuid === 'string') out.push(m.user_message_uuid);
  return out;
}

function sameDetail(a: StatusDetail, b: StatusDetail): boolean {
  return a.queued === b.queued && a.phase === b.phase && a.tool === b.tool && a.obj === b.obj && a.terminal === b.terminal && a.takeover === b.takeover && a.external === b.external && a.error === b.error && a.retry?.attempt === b.retry?.attempt && a.retry?.max === b.retry?.max && a.retry?.at === b.retry?.at && a.retry?.text === b.retry?.text;
}

