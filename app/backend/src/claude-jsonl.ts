// Claude Code transcript records (docs/Claude Code transcripts.md) as typed, classified records.
// The format is undocumented: every record shape and text prefix Plumie relies on is read here,
// so transcript.ts reduces typed records and never a raw field. Pure: no I/O.
import path from 'node:path';
import type { JsonRecord } from './tail.ts';

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const obj = (v: unknown): JsonRecord => (v && typeof v === 'object' && !Array.isArray(v) ? (v as JsonRecord) : {});
const isBlock = (b: unknown, type: string): boolean => obj(b).type === type;

// The text of a message's content: a string, or its text blocks joined by newlines.
function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((b) => isBlock(b, 'text')).map((b) => str(obj(b).text)).join('\n');
}

// An image block: where it sits in its content array, its declared type and its base64 bytes (null
// for any other source).
export type ImageBlock = { index: number; mediaType: string; data: string | null };

export function imageBlocks(content: unknown): ImageBlock[] {
  if (!Array.isArray(content)) return [];
  const out: ImageBlock[] = [];
  content.forEach((raw, index) => {
    const b = obj(raw);
    if (b.type !== 'image') return;
    const src = obj(b.source);
    out.push({ index, mediaType: str(src.media_type), data: src.type === 'base64' && typeof src.data === 'string' ? src.data : null });
  });
  return out;
}

// A hunk of `structuredPatch` (Edit, Write) or of `bashEditDiff` (a shell command's edits).
export type RawHunk = { oldStart: number; newStart: number; lines: string[] };
// `unnumbered`: built from the tool's input, whose hunks carry no line numbers (inputEditOf).
export type FileEdit = { filePath: string; created: boolean; hunks: RawHunk[]; unnumbered?: true };
// `changedFiles`: files the command changed, absolute (resolved against the record's cwd).
export type BashEdit = { files: FileEdit[]; changedFiles: string[]; moreFiles: number };

const hunksOf = (v: unknown): RawHunk[] => (Array.isArray(v) ? v : []).map(obj).map((h) => ({
  oldStart: Number(h.oldStart ?? 0), newStart: Number(h.newStart ?? 0), lines: Array.isArray(h.lines) ? h.lines.map(str) : [],
}));

// An Edit's or Write's result (`toolUseResult` with `filePath`). A Write that creates a file has
// `type: "create"`, its `content` and an empty `structuredPatch`: the content becomes one hunk.
export function fileEditOf(tur: JsonRecord): FileEdit | null {
  const filePath = str(tur.filePath);
  if (!filePath) return null;
  let hunks = hunksOf(tur.structuredPatch);
  const created = tur.type === 'create';
  if (!hunks.length && created) {
    const lines = str(tur.content).split('\n');
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop(); // the final newline is not a line
    hunks = [{ oldStart: 0, newStart: 1, lines: lines.map((l) => '+' + l) }];
  }
  return { filePath, created, hunks };
}

// An Edit's or Write's change from its tool_use input, for a result with no `toolUseResult`: an
// SDK-driven CLI writes none in a subagent's records (docs/Claude Code transcripts.md, "Quirk: a
// subagent's edits have no structuredPatch"). An Edit is one hunk, `old_string` against `new_string`
// with their common first and last lines as context, and no line numbers: where it sits in the file
// isn't recorded. A Write is its content as added lines from line 1; whether it made or replaced the
// file isn't recorded either, so it never reads "new".
export function inputEditOf(name: string, inp: JsonRecord): FileEdit | null {
  const filePath = str(inp.file_path);
  if (!filePath || (name !== 'Edit' && name !== 'Write')) return null;
  const linesOf = (t: string): string[] => {
    if (!t) return [];
    const l = t.split('\n');
    if (l.length > 1 && l[l.length - 1] === '') l.pop(); // the final newline is not a line
    return l;
  };
  if (name === 'Write') return { filePath, created: false, hunks: [{ oldStart: 0, newStart: 1, lines: linesOf(str(inp.content)).map((l) => '+' + l) }] };
  const a = linesOf(str(inp.old_string)), b = linesOf(str(inp.new_string));
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const lines = [...a.slice(0, head).map((l) => ' ' + l), ...a.slice(head, a.length - tail).map((l) => '-' + l),
    ...b.slice(head, b.length - tail).map((l) => '+' + l), ...a.slice(a.length - tail).map((l) => ' ' + l)];
  return { filePath, created: false, hunks: [{ oldStart: 0, newStart: 0, lines }], unnumbered: true };
}

// `toolUseResult.bashEditDiff` (docs/Claude Code transcripts.md#shell-edits-basheditdiff). Relative
// paths resolve against `cwd`.
export function bashEditOf(diff: JsonRecord, cwd: string): BashEdit {
  const abs = (p: string) => (p && !path.isAbsolute(p) && cwd ? path.resolve(cwd, p) : p);
  const files: FileEdit[] = [];
  for (const f of (Array.isArray(diff.files) ? diff.files : []).map(obj)) {
    const filePath = abs(str(f.filePath));
    if (filePath) files.push({ filePath, created: f.created === true, hunks: hunksOf(f.hunks) });
  }
  const changedFiles = (Array.isArray(diff.changedFiles) ? diff.changedFiles.map(str) : []).map(abs).filter(Boolean);
  const moreFiles = typeof diff.moreFiles === 'number' && diff.moreFiles > 0 ? diff.moreFiles : 0;
  return { files, changedFiles, moreFiles };
}

export type Question = { q: string; header: unknown; multi: boolean; opts: [string, string][] };

// A tool_use block. `input` is the tool's own parameters, kept for the step's display lines; the
// fields the reducer acts on are read out here.
export type ToolUse = {
  type: 'tool_use'; index: number; id: string; name: string; input: JsonRecord;
  background: boolean; // `run_in_background`
  description: string; command: string; timeout: unknown; timeoutMs: unknown; persistent: boolean;
  plan: string; // ExitPlanMode's plan (can be an older revision than the card's)
  questions: Question[]; // AskUserQuestion's
  to: string | null; // SendMessage's recipient
  edit: FileEdit | null; // an Edit's or Write's change from its input, for a result without one (inputEditOf)
};
export type AssistantBlock = { type: 'text'; index: number; text: string } | ToolUse | { type: 'other'; index: number; blockType: string };

function toolUseOf(b: JsonRecord, index: number): ToolUse {
  const inp = obj(b.input);
  const name = str(b.name);
  const questions: Question[] = name !== 'AskUserQuestion' ? [] : (Array.isArray(inp.questions) ? inp.questions : []).map((q0) => {
    const q = obj(q0);
    return {
      q: str(q.question), header: q.header, multi: Boolean(q.multiSelect),
      opts: (Array.isArray(q.options) ? q.options : []).map((o) => [str(obj(o).label), str(obj(o).description)] as [string, string]),
    };
  });
  return {
    type: 'tool_use', index, id: str(b.id), name, input: inp, background: Boolean(inp.run_in_background),
    description: str(inp.description), command: str(inp.command), timeout: inp.timeout, timeoutMs: inp.timeout_ms,
    persistent: Boolean(inp.persistent), plan: str(inp.plan), questions, to: typeof inp.to === 'string' ? inp.to : null,
    edit: inputEditOf(name, inp),
  };
}

// The tool results an interrupt or a resume wrote: the CLI's text for a tool an Esc cut short, and
// for a question a quit left open (docs/Claude Code transcripts.md#interrupts).
const CUT_SHORT = /^\[(Request interrupted by user|Tool call interrupted)/;
const STOP_MARKER = '[Request interrupted by user';
const TURNED_DOWN_MARKER = '[Request interrupted by user for tool use';
// A permission request whose answer never came: `toolDenialUnanswered` (a reason word, `stream-closed`
// seen) beside the error result, whose text starts with this (the text alone counts too).
const UNANSWERED_TEXT = 'Tool permission request failed:';

function unansweredOf(d: JsonRecord, results: ToolResult[]): string {
  if (!results.some((r) => r.isError)) return '';
  if (typeof d.toolDenialUnanswered === 'string' && d.toolDenialUnanswered) return d.toolDenialUnanswered;
  return results.some((r) => r.isError && r.text.trimStart().startsWith(UNANSWERED_TEXT)) ? 'unknown' : '';
}

// A tool call that never ran because a permission check said no (docs/Claude Code
// transcripts.md#denied-tool-calls): `auto`, auto mode's classifier blocked it; `you`, you turned it
// down at the terminal's permission prompt. The user record's `toolDenialKind` says which; an
// auto-mode block is also known by its result's fixed prefix. A hook or rule block (`permission-rule`)
// is neither: Claude reads its reason and carries on, so it stays a failed step.
export type Denial = 'auto' | 'you';
const DENIAL_KINDS = new Map<string, Denial>([['automode-blocked', 'auto'], ['user-rejected', 'you']]);
const AUTO_MODE_BLOCKED = 'Permission for this action was denied by the Claude Code auto mode classifier';

// A tool_result block. `text`: what Claude got (images aren't text). `cutShort`: an error result
// the CLI wrote for an interrupt. `denial`: an error result for a call a permission check denied.
// `outputFile`: where a background shell's output goes, as its result text names it ("Output is being
// written to: <path>"; docs/Claude Code transcripts.md#background-output), else ''. `taskId`: the task id a
// background shell's or monitor's result text names ("Command running in background with ID: <id>",
// "Monitor started (task <id>"), else ''; a subagent's records have no toolUseResult to carry it
// (docs/Claude Code transcripts.md#a-subagent-waiting-on-its-own-background-work).
export type ToolResult = { index: number; toolUseId: string; isError: boolean; text: string; cutShort: boolean; denial: Denial | null; images: ImageBlock[]; outputFile: string; taskId: string };
const OUTPUT_FILE = /Output is being written to: (\/\S+?\.output)(?=\s|$)/;
const TASK_ID = /^(?:Command running in background with ID: |Command was manually backgrounded by user with ID: |Command was moved to the background \(ID: |Monitor started \(task )([A-Za-z0-9]+)/;

// The CLI wraps some error results in a tag ("<tool_use_error>File has not been read yet…</tool_use_error>",
// docs/Claude Code transcripts.md#error-results): the step shows the sentence inside, not the tag.
const ERROR_TAG = /^\s*<tool_use_error>([\s\S]*?)<\/tool_use_error>\s*$/;

function toolResultOf(b: JsonRecord, index: number, denialKind: unknown): ToolResult {
  const isError = Boolean(b.is_error);
  const raw = textOf(b.content), text = isError ? raw.replace(ERROR_TAG, '$1') : raw;
  const denial = !isError ? null : DENIAL_KINDS.get(str(denialKind)) ?? (text.trimStart().startsWith(AUTO_MODE_BLOCKED) ? 'auto' : null);
  return { index, toolUseId: str(b.tool_use_id), isError, text, cutShort: isError && CUT_SHORT.test(text.trim()), denial, images: imageBlocks(b.content), outputFile: OUTPUT_FILE.exec(text)?.[1] ?? '', taskId: isError ? '' : TASK_ID.exec(text.trimStart())?.[1] ?? '' };
}

// A user record's `toolUseResult`, for its first tool_result. `taskId`: the id that stops it
// (a moved or background shell's `backgroundTaskId`, a monitor's `taskId`, an async Agent's `agentId`).
// `resumedAgentId`: the subagent a SendMessage woke after it had ended (docs/Claude Code
// transcripts.md#a-subagent-resumed-by-sendmessage), else ''.
export type ToolUseResult = {
  toolUseId: string; asyncLaunched: boolean; backgroundTaskId: string; taskId: string; interrupted: boolean; resumedAgentId: string;
  edit: FileEdit | null; bashEdit: BashEdit | null;
};

// One `<task-notification>` (docs/Claude Code transcripts.md#background-work). A monitor's event has
// no tool-use id; a subagent woken again has its task id only. `event`: the monitor output lines it
// carries; `outputFile`: the task's output file, named at its end. `waiting`: a background subagent that
// ended its turn with its own shells or monitors still running: status `completed`, summary `Agent "<description>"
// is waiting on its own background work`. Not its end: it wakes when that work ends, and notifies again
// (docs/Claude Code transcripts.md#a-subagent-waiting-on-its-own-background-work).
export type TaskNote = {
  taskId: string | null; toolUseId: string | null; status: string | null; summary: string | null; result: string | null;
  event: string | null; outputFile: string | null; waiting: boolean;
};
const WAITING = /\bis waiting on its own background work\s*$/;

// A finished background subagent's notification in the CLI's own shape (docs/Claude Code transcripts.md,
// "Background work"; `<output-file>`, `<note>` and `<usage>` left out: Plumie doesn't know them), for a report
// recovered from the subagent's own file (docs/Agent SDK.md, "A recovered report"). taskNotes reads it back.
export function agentDoneNote(n: { agent: string; toolUseId: string; description: string; text: string }): string {
  return `<task-notification>\n<task-id>${n.agent}</task-id>\n<tool-use-id>${n.toolUseId}</tool-use-id>\n<status>completed</status>\n`
    + `<summary>Agent "${n.description}" finished</summary>\n<result>${n.text}</result>\n</task-notification>`;
}

const OPEN_NOTE = '<task-notification>', CLOSE_NOTE = '</task-notification>';

// Each notification's body. A `<result>` can quote either tag (a report that cites a log), so a body ends at a
// closing tag that ends the text or comes right before the next notification; else at its first closing tag.
function noteBodies(text: string): string[] {
  const out: string[] = [];
  for (let at = text.indexOf(OPEN_NOTE); at >= 0;) {
    const from = at + OPEN_NOTE.length;
    let end = text.indexOf(CLOSE_NOTE, from);
    if (end < 0) break;
    for (let c = end; c >= 0; c = text.indexOf(CLOSE_NOTE, c + 1)) {
      const after = text.slice(c + CLOSE_NOTE.length).trimStart();
      if (!after || after.startsWith(OPEN_NOTE)) { end = c; break; }
    }
    out.push(text.slice(from, end));
    at = text.indexOf(OPEN_NOTE, end + CLOSE_NOTE.length);
  }
  return out;
}

// A summary or a result can hold `<` (a command, a quoted tag): each is read to its closing tag, a result to its last.
export function taskNotes(text: string): TaskNote[] {
  const out: TaskNote[] = [];
  for (const body of noteBodies(text)) {
    const tag = (name: string) => new RegExp(`<${name}>([^<]+)`).exec(body)?.[1] ?? null;
    const summary = /<summary>([\s\S]*?)<\/summary>/.exec(body)?.[1] ?? tag('summary');
    const from = body.indexOf('<result>'), to = body.lastIndexOf('</result>');
    const result = from >= 0 && to > from ? body.slice(from + '<result>'.length, to) : null;
    out.push({ taskId: tag('task-id'), toolUseId: tag('tool-use-id'), status: tag('status'), summary, result,
      event: /<event>([\s\S]*?)<\/event>/.exec(body)?.[1] ?? null, outputFile: tag('output-file'), waiting: WAITING.test(summary ?? '') });
  }
  return out;
}

// What a user record's text is. `interrupt`: `stop` for "[Request interrupted by user]" (you stopped
// the turn), `toolUse` for "… for tool use]" (you turned a tool down; Claude carries on).
export type Interrupt = 'stop' | 'toolUse';
export type UserBody =
  | { kind: 'results' } // tool results only
  // `!` commands (splitBash): `then` is the body of the text after them (`rest`), as one record can hold the next prompt too.
  // `context`: written with no turn (`queueTranscriptOnly`, a `shouldQuery: false` send); else it started one
  // (Plumie's, docs/Claude Code transcripts.md "Bash mode records").
  | { kind: 'bash-input'; runs: BashRun[]; rest: string; then: UserBody | null; context: boolean }
  | { kind: 'bash-output'; out: BashOutput | null }
  | { kind: 'meta' } // an isMeta note: skipped
  | { kind: 'notification' } // task notifications only (in `notes`)
  | { kind: 'report'; agent: string | null; text: string }
  // a message from another Claude session (peerOf): the sender's address, name and session id, and its text
  | { kind: 'peer'; from: string; name: string; session: string; text: string }
  | { kind: 'command'; text: string } // a slash command you typed: `/name args`
  | { kind: 'system' } // reminders, local command output, hooks: skipped
  | { kind: 'interrupt'; interrupt: Interrupt }
  | { kind: 'moved'; to: string } // Plumie continued the session in another folder (movedContext)
  | { kind: 'resumed' } // an older version resumed a turn that failed on the credentials, once they were refreshed (RESUME_TEXT)
  // A scheduled task fired (CronCreate, ScheduleWakeup, /loop): its prompt starts a turn, though nobody typed it.
  // An isMeta record with `turnOrigin: 'scheduled'` (docs/Claude Code transcripts.md, "A scheduled task's turn").
  | { kind: 'scheduled' }
  | { kind: 'prompt' };

type Base = { uuid: string; ts: string | null; sidechain: boolean };
// `unanswered`: the record holds the error result of a permission request that never got its answer
// (the process that would answer went away mid-request), '' otherwise (docs/Claude Code
// transcripts.md#quirk-a-permission-request-nobody-answered).
export type UserRecord = Base & {
  kind: 'user'; cwd: string; text: string; images: ImageBlock[]; results: ToolResult[];
  toolUse: ToolUseResult | null; notes: TaskNote[]; body: UserBody; unanswered: string;
  // The permission mode the prompt was sent in (`permissionMode` on a prompt's record), '' when the record has
  // none: an SDK-driven CLI writes no `permission-mode` record (docs/Claude Code transcripts.md, "Permission mode").
  mode: string;
};
export type AssistantRecord = Base & {
  kind: 'assistant'; messageId: string; requestedModel: unknown; effort: unknown; blocks: AssistantBlock[];
};
export type ClaudeRecord =
  | (Base & { kind: 'ai-title'; title: string })
  | (Base & { kind: 'custom-title'; title: string }) // empty: the rename was removed
  | (Base & { kind: 'pr-link'; pr: unknown })
  | (Base & { kind: 'permission-mode'; mode: string })
  | (Base & { kind: 'turn-end'; by: 'turn_duration' | 'stop_hook_summary'; durationMs: number | null })
  // A request the CLI retries (system/api_error): its sentence, as the CLI's spinner shows it (`error.formatted`,
  // else `error.message`), the HTTP status, and whether the CLI calls it a cloud credential error.
  | (Base & { kind: 'api-error'; text: string; status: number | null; credential: boolean })
  // A `queued_command` attachment: a message, notification or hand-back taken in by a running turn.
  // `user`: what shows of it (a typed prompt, a notification or a report), null for the rest.
  | (Base & { kind: 'queued'; user: UserRecord | null })
  | UserRecord
  | AssistantRecord
  | (Base & { kind: 'other' });

const REPORT_PREFIX = 'Another Claude session sent a message';

// The paragraphs the CLI adds for Claude around a peer message or a helper's report (docs/Claude Code
// transcripts.md, "Messages between sessions"): boilerplate for the model, never shown.
const FOR_CLAUDE = /^(\[SYSTEM NOTIFICATION|This came from another Claude session|That ["'“]other Claude session["'”] is)/;
const dropForClaude = (s: string) => s.split(/\r?\n[ \t]*\r?\n/).filter((p) => !FOR_CLAUDE.test(p.trim())).join('\n\n');

// A helper's report as it reads: the text after "The report follows:", else the agent-message's body, with
// no tags, no "[Subagent hand-back]" framing, no paragraph for Claude, and two spaces of indent taken off
// each line. Also for a notification's `<result>`, which can carry the same wrapper.
export function reportText(raw: string): string {
  let body = raw.replace(/<\/agent-message>[\s\S]*$/, '');
  body = body.includes('The report follows:')
    ? body.replace(/^[\s\S]*?The report follows:[ \t]*\r?\n?/, '')
    : body.replace(/^\s*Another Claude session sent a message[.:]?\s*/, '').replace(/^<agent-message[^>]*>[ \t]*\r?\n?/, '').replace(/^\s*\[Subagent hand-back\][ \t]*/, '');
  body = dropForClaude(body);
  return body.split(/\r?\n/).map((l) => (l.startsWith('  ') ? l.slice(2) : l)).join('\n');
}

function reportOf(text: string): { agent: string | null; text: string } {
  const frm = /agent-message from="([0-9a-z]+)/.exec(text);
  return { agent: frm ? frm[1] : null, text: reportText(text) };
}

// A message from another Claude session (SendMessage across sessions, docs/Claude Code transcripts.md,
// "Messages between sessions"): `Another Claude session sent a message:`, the `<cross-session-message from=…
// from-name=… from-mode=…>` envelope, then a paragraph for Claude. The record's documented `origin` (sdk.d.ts
// SDKMessageOrigin, kind `peer`) gives the name and the body without the envelope; the tag is read when it has none.
// `from`: the address a reply goes to (`uds:<socket>`); `name`: the sender's; `session`: its session id when its
// host gave one (`from-session`).
const attrOf = (attrs: string, name: string) => unescapeAttr(new RegExp(`\\s${name}="([^"]*)"`).exec(attrs)?.[1] ?? '');
function peerOf(d: JsonRecord, text: string): UserBody | null {
  if (!text.startsWith(REPORT_PREFIX) && !text.startsWith('<cross-session-message')) return null;
  const m = /<cross-session-message([^>]*)>([\s\S]*?)<\/cross-session-message>/.exec(text);
  if (!m) return null;
  const o = obj(d.origin), peer = o.kind === 'peer';
  const body = peer && typeof o.body === 'string' ? o.body : m[2].replace(/^\r?\n/, '').replace(/\r?\n$/, '');
  return {
    kind: 'peer', from: (peer && str(o.from)) || attrOf(m[1], 'from'), name: (peer && str(o.name)) || attrOf(m[1], 'from-name'),
    session: (peer && str(o.fromSession)) || attrOf(m[1], 'from-session'), text: body,
  };
}

// Plumie's own context line when it continues a session whose folder is gone in another folder (R3.11):
// a `shouldQuery: false` user message, so Claude reads it with your next message and no turn starts. The
// transcript shows it as "Continued in <to>". `to` is the folder as the page shows it, `abs` the real path.
// Plumie writes `<plumie-moved`; transcripts written under the predecessor's name hold `<synopia-moved`,
// read the same for ever (docs/Claude Code transcripts.md, "Plumie's own context lines").
const MOVED_TAG = 'plumie-moved';
const MOVED = /^<(?:plumie|synopia)-moved(?=[\s>])(?:\s+to="([^"]*)")?/;
const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const unescapeAttr = (s: string) => s.replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
// `chosen`: the user moved it from a folder that is still there (Change folder).
export function movedContext(to: string, abs: string, from: string, chosen = false): string {
  const why = chosen ? `The user moved it here from ${from}` : `Its folder ${from} no longer exists`;
  return `<${MOVED_TAG} to="${escAttr(to)}">This session continues in ${abs}. ${why}, so work in ${abs} from here.</${MOVED_TAG}>`;
}

// The message an older version sent to resume a turn that failed on the model's credentials, once its
// sign-in refresh succeeded. Plumie no longer sends it; older transcripts hold it as a prompt: a plain `user`
// record whose content is this text (or a `queued_command` holding it). The transcript shows it as "Resumed
// after the credential refresh", not as your prompt.
export const RESUME_TEXT = 'Continue: the model\'s credentials were refreshed.';

function bodyOf(d: JsonRecord, text: string, images: number, onlyResults: boolean): UserBody {
  if (onlyResults) return { kind: 'results' };
  if (text.startsWith('<bash-input>')) {
    const b = splitBash(text);
    const context = d.queueTranscriptOnly === true;
    if (!b) return { kind: 'bash-input', runs: [], rest: '', then: null, context };
    return { kind: 'bash-input', ...b, then: b.rest ? bodyOf(d, b.rest, images, false) : null, context };
  }
  if (text.startsWith('<bash-stdout>')) return { kind: 'bash-output', out: parseBashOutput(text) };
  if (d.turnOrigin === 'scheduled' && text.trim()) return { kind: 'scheduled' };
  const peer = peerOf(d, text);
  if (peer) return peer;
  if (d.isMeta && !text.startsWith(REPORT_PREFIX)) return { kind: 'meta' };
  if (text.startsWith('<task-notification>')) return { kind: 'notification' };
  if (text.startsWith(REPORT_PREFIX) || text.startsWith('<agent-message')) return { kind: 'report', ...reportOf(text) };
  // A skill's command comes with `<command-message>` first (docs/Claude Code transcripts.md, "User records").
  if (text.startsWith('<command-name>') || (text.startsWith('<command-message>') && text.includes('<command-name>'))) {
    const m = /<command-name>([^<]+)/.exec(text);
    const args = /<command-args>([^<]*)/.exec(text);
    return { kind: 'command', text: `${m ? m[1] : ''} ${args ? args[1] : ''}`.trim() };
  }
  const moved = MOVED.exec(text);
  if (moved) return { kind: 'moved', to: unescapeAttr(moved[1] ?? '') };
  if (!images && text.trim() === RESUME_TEXT) return { kind: 'resumed' };
  if (text.startsWith('<') && !images) return { kind: 'system' };
  if (text.startsWith(TURNED_DOWN_MARKER)) return { kind: 'interrupt', interrupt: 'toolUse' };
  if (text.startsWith(STOP_MARKER)) return { kind: 'interrupt', interrupt: 'stop' };
  return { kind: 'prompt' };
}

function userOf(d: JsonRecord, base: Base, content: unknown): UserRecord {
  const blocks = Array.isArray(content) ? content : [];
  const results = blocks.map((b, i) => (isBlock(b, 'tool_result') ? toolResultOf(obj(b), i, d.toolDenialKind) : null)).filter((r): r is ToolResult => r !== null);
  const tur = d.toolUseResult && typeof d.toolUseResult === 'object' && !Array.isArray(d.toolUseResult) ? (d.toolUseResult as JsonRecord) : null;
  let toolUse: ToolUseResult | null = null;
  if (tur && results.length) {
    const async = tur.status === 'async_launched';
    const diff = tur.bashEditDiff;
    toolUse = {
      toolUseId: results[0].toolUseId, asyncLaunched: async, backgroundTaskId: str(tur.backgroundTaskId),
      taskId: str(tur.backgroundTaskId) || str(tur.taskId) || (async ? str(tur.agentId) : ''),
      interrupted: tur.interrupted === true, resumedAgentId: str(tur.resumedAgentId), edit: fileEditOf(tur),
      bashEdit: diff && typeof diff === 'object' && !Array.isArray(diff) ? bashEditOf(diff as JsonRecord, str(d.cwd)) : null,
    };
  }
  const onlyResults = results.length > 0 && blocks.every((b) => isBlock(b, 'tool_result'));
  const text = textOf(content);
  const images = imageBlocks(content);
  const body = bodyOf(d, text, images.length, onlyResults);
  // Only a notification's own record (or a system one) ends tasks: one quoted in a prompt you typed or pasted, in a
  // command's argument or in a peer's message is text (docs/Claude Code transcripts.md, "Background work").
  const notes = body.kind === 'notification' || body.kind === 'system' ? taskNotes(text) : [];
  return { ...base, kind: 'user', cwd: str(d.cwd), text, images, results, toolUse, notes, body, unanswered: unansweredOf(d, results), mode: str(d.permissionMode) };
}

// One raw record (a parsed JSONL line) as a typed one. Record types Plumie doesn't read are `other`.
export function classify(d: JsonRecord): ClaudeRecord {
  const base: Base = { uuid: str(d.uuid), ts: typeof d.timestamp === 'string' ? d.timestamp : null, sidechain: d.isSidechain === true };
  const t = d.type;
  if (t === 'ai-title') return { ...base, kind: 'ai-title', title: str(d.aiTitle) };
  if (t === 'custom-title') return { ...base, kind: 'custom-title', title: str(d.customTitle) };
  if (t === 'pr-link') return { ...base, kind: 'pr-link', pr: d.prNumber ?? null };
  if (t === 'permission-mode') return { ...base, kind: 'permission-mode', mode: str(d.permissionMode) };
  if (t === 'system' && (d.subtype === 'turn_duration' || d.subtype === 'stop_hook_summary')) {
    return { ...base, kind: 'turn-end', by: d.subtype, durationMs: typeof d.durationMs === 'number' ? d.durationMs : null };
  }
  if (t === 'system' && d.subtype === 'api_error') {
    // docs/Claude Code transcripts.md#retried-requests
    const e = obj(d.error);
    const text = (str(e.formatted) || str(e.message)).replace(/\s+/g, ' ').trim().slice(0, 300);
    return { ...base, kind: 'api-error', text, status: typeof e.status === 'number' ? e.status : null, credential: e.isCloudCredentialError === true };
  }
  if (t === 'attachment') {
    // A message sent during a turn lands here, not as a user record (docs/Claude Code
    // transcripts.md#messages-sent-during-a-turn); `prompt` is a string or text and image blocks.
    const a = obj(d.attachment);
    const blocks = Array.isArray(a.prompt) ? a.prompt : null;
    const prompt = blocks ? textOf(blocks) : str(a.prompt);
    const images = blocks ? blocks.some((b) => isBlock(b, 'image')) : false;
    if (a.type !== 'queued_command' || (!prompt && !images)) return { ...base, kind: 'other' };
    const typed = a.commandMode === 'prompt' && (!prompt.startsWith('<') || images);
    // a `!` command taken in by a running turn comes as two of these: its input, then its output (bang.ts)
    const shown = typed || (a.commandMode === 'prompt' && (prompt.startsWith('<bash-input>') || prompt.startsWith('<bash-stdout>'))) || prompt.startsWith('<task-notification>') || prompt.startsWith('<agent-message')
      || prompt.startsWith('<cross-session-message') || (prompt.startsWith(REPORT_PREFIX) && prompt.includes('<cross-session-message'));
    return { ...base, kind: 'queued', user: shown ? userOf(d, base, blocks ?? prompt) : null };
  }
  if (t === 'user') return userOf(d, base, obj(d.message).content);
  if (t === 'assistant') {
    const m = obj(d.message);
    const content = Array.isArray(m.content) ? m.content : [];
    const blocks: AssistantBlock[] = content.map((raw, index) => {
      const b = obj(raw);
      if (b.type === 'text') return { type: 'text', index, text: str(b.text) };
      if (b.type === 'tool_use') return toolUseOf(b, index);
      return { type: 'other', index, blockType: str(b.type) };
    });
    // One content block per record; the records of one response share `message.id`
    // (docs/Claude Code transcripts.md#assistant-records-one-block-per-record).
    return { ...base, kind: 'assistant', messageId: str(m.id), requestedModel: d.requestedModel, effort: d.effort, blocks };
  }
  return { ...base, kind: 'other' };
}

// A subagent's `.meta.json` (docs/Claude Code transcripts.md#files). It can lag or lack `finished`.
export type AgentMeta = {
  agentType: string; isFork: boolean; description: string; toolUseId: string; model: unknown; spawnDepth: unknown;
  finished: boolean; stoppedByUser: boolean;
};

export function agentMetaOf(raw: JsonRecord): AgentMeta {
  return {
    agentType: str(raw.agentType), isFork: Boolean(raw.isFork), description: str(raw.description), toolUseId: str(raw.toolUseId),
    model: raw.model ?? null, spawnDepth: raw.spawnDepth, finished: raw.finished === true, stoppedByUser: raw.stoppedByUser === true,
  };
}

// Lookups in one record read again from its line (`/api/image`, `toolOutput`).

// The full text of the tool_result for `toolUseId` in a user record; null when there is none.
export function resultTextIn(d: unknown, toolUseId: string): string | null {
  const content = obj(obj(d).message).content;
  const b = Array.isArray(content) ? content.find((x) => isBlock(x, 'tool_result') && obj(x).tool_use_id === toolUseId) : undefined;
  return b ? textOf(obj(b).content) : null;
}

// The base64 image at `at` (`[3]`, or `[1, 0]` inside a tool_result) of the record `recordId`; null
// when the record there is another one or holds no base64 image at that place. A record with no uuid
// has an id of its type and place (`user@3`): only a record of that type with no uuid matches it.
export function imageIn(raw: unknown, recordId: string, at: number[]): { mediaType: string; data: string } | null {
  const d = obj(raw);
  if (d.uuid ? d.uuid !== recordId : !recordId.startsWith(`${str(d.type)}@`)) return null;
  // a message queued during a turn keeps its blocks in the attachment's prompt
  let b: unknown = d.type === 'attachment' ? obj(d.attachment).prompt : obj(d.message).content;
  at.forEach((i, k) => {
    const list = k === 0 ? b : obj(b).content;
    b = Array.isArray(list) ? list[i] : undefined;
  });
  const src = obj(obj(b).source);
  if (obj(b).type !== 'image' || src.type !== 'base64' || typeof src.data !== 'string') return null;
  return { mediaType: str(src.media_type), data: src.data };
}

// A main-thread assistant record's message id and block types (the stream preview clears by them),
// null for any other record. Cheaper than classify: it runs beside it on every record read.
export function landedBlocks(d: JsonRecord): { messageId: string; types: string[] } | null {
  if (d.type !== 'assistant' || d.isSidechain === true) return null;
  const m = obj(d.message);
  if (typeof m.id !== 'string') return null;
  return { messageId: m.id, types: Array.isArray(m.content) ? m.content.map((b) => String(obj(b).type ?? '')) : [] };
}

// The first record's cwd among `records`, '' when none has one.
export function cwdOfRecords(records: JsonRecord[]): string {
  for (const r of records) if (typeof r.cwd === 'string' && r.cwd) return r.cwd;
  return '';
}

// The CLI's own commands that change the session (its model, name, effort, servers, permissions, view) and send
// Claude nothing (2026-12-02, the user: "It's more like a session/setting change than my message to a model"). A
// skill or a custom command is a message to Claude and stays a prompt band. The names are the CLI's built-ins.
// The one rule for a landed command's item and for a sent one's outbox entry (session.ts `sent`), so a sent
// /rename shows as its command line at once, never as a prompt band first (2026-12-08).
const SETTING_COMMAND = /^\/(model|effort|rename|fast|mcp|rules|config|permissions|output-style|add-dir|theme|vim|clear|plugin|hooks|agents|statusline|login|logout)(\s|$)/;
export const isSettingCommand = (text: string): boolean => SETTING_COMMAND.test(text.trim());

// ---------- `!` records: the CLI's bash-mode format (docs/Claude Code transcripts.md, "Bash mode records") ----------

// A `!` command's output is cut at this many characters, the Bash tool's default; bang.ts runs to it.
export const BANG_CAP = 30_000;

export const bashInput = (cmd: string): string => `<bash-input>${cmd}</bash-input>`;

// The output record. A cut output, and a non-zero exit (or the interrupt that ended it), end the
// stderr with a line each, so Claude reads them as the page shows them (parseBashOutput takes them off).
// `cap`: the run's cap (bang.ts `Bang.cap`).
export function bashOutput(run: { out: string; err: string; cut: boolean; exit: number | null; interrupted?: boolean }, cap = BANG_CAP): string {
  const tail: string[] = [];
  if (run.cut) tail.push(`[Output cut at ${cap.toLocaleString('en-US')} characters]`);
  if (run.interrupted) tail.push(`Interrupted by the user, exit code ${run.exit ?? '?'}`);
  else if (run.exit !== null && run.exit !== 0) tail.push(`Exit code ${run.exit}`);
  const err = tail.length ? [run.err.replace(/\n$/, ''), ...tail].filter(Boolean).join('\n') : run.err;
  return `<bash-stdout>${run.out}</bash-stdout><bash-stderr>${err}</bash-stderr>`;
}

// How long it ran, as the page's format.js took writes it: "5s", "8m", "4h 0m".
export function took(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 1) return `${Math.max(1, Math.round(ms / 1000))}s`;
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

// A command you typed into (R5.13, 2026-12-01, the user: "I closed a staging console after we finished our
// QA session. The output went to the agent and he responded to it while it's completely irrelevant"): one
// line for Claude in place of its output, in the record shape of any `!` command, so its row lands in place
// and reads as ended (parseBashOutput's `typed`). Sent as `shouldQuery: false` context (session.ts noteBang).
// One you stopped with Ctrl-C (or its stop) says so, so its row still reads "Stopped by you".
export const typedLine = (cmd: string, ms: number, stopped = false): string =>
  `The user ran \`${cmd}\` interactively for ${took(ms)}; ${stopped ? 'they stopped it' : 'it has ended'}.`;
// `at`, `end`: the run's start and end (ms).
export function bashNote(run: { cmd: string; at: number; end: number | null; interrupted?: boolean }): string {
  return `${bashInput(run.cmd)}\n<bash-stdout>${typedLine(run.cmd, Math.max(0, (run.end ?? run.at) - run.at), run.interrupted)}</bash-stdout><bash-stderr></bash-stderr>`;
}
const TYPED = /^The user ran `[\s\S]*` interactively for (\d+s|\d+m|\d+h \d+m); (it has ended|they stopped it)\.$/;

// One user record's `!` commands, as the CLI writes them (docs/Claude Code transcripts.md, "Bash mode
// records"): the CLI joins the `shouldQuery: false` messages it holds into one record with "\n", so a
// record can hold a command and its output, several commands, and the next prompt after them. `runs`:
// the commands in order, each with its output when the record holds it; `rest`: the text after them
// (a prompt, or ''). Null when the text doesn't start with a command.
export type BashRun = { cmd: string; out: BashOutput | null };
const RUN = /^<bash-input>([\s\S]*?)<\/bash-input>\s*(?:<bash-stdout>([\s\S]*?)<\/bash-stdout>\s*<bash-stderr>([\s\S]*?)<\/bash-stderr>\s*)?/;
export function splitBash(text: string): { runs: BashRun[]; rest: string } | null {
  const runs: BashRun[] = [];
  let rest = text;
  for (let m = RUN.exec(rest); m; m = RUN.exec(rest)) {
    runs.push({ cmd: m[1], out: m[2] === undefined ? null : parseBashOutput(`<bash-stdout>${m[2]}</bash-stdout><bash-stderr>${m[3]}</bash-stderr>`) });
    rest = rest.slice(m[0].length);
  }
  if (!runs.length) return null;
  // An output that holds the tags' own text: then the record is one command and its output, read whole.
  if (/<\/bash-(?:stdout|stderr|input)>/.test(rest)) {
    const one = /^<bash-input>([\s\S]*?)<\/bash-input>\s*(<bash-stdout>[\s\S]*)$/.exec(text);
    const out = one ? parseBashOutput(one[2]) : null;
    if (one && out) return { runs: [{ cmd: one[1], out }], rest: '' };
    const cmd = parseBashInput(text);
    if (cmd !== null) return { runs: [{ cmd, out: null }], rest: '' };
  }
  return { runs, rest };
}

export function parseBashInput(text: string): string | null {
  const m = /^<bash-input>([\s\S]*)<\/bash-input>\s*$/.exec(text);
  return m ? m[1] : null;
}

// `typed`: the record is bashNote's line for a command you typed into, how long it ran ("4h 0m"); its
// output went to no one.
export type BashOutput = { out: string; err: string; cut: boolean; exit: number | null; interrupted?: boolean; typed?: string };

export function parseBashOutput(text: string): BashOutput | null {
  const m = /^<bash-stdout>([\s\S]*)<\/bash-stdout>\s*<bash-stderr>([\s\S]*)<\/bash-stderr>\s*$/.exec(text);
  if (!m) return null;
  const typed = m[2] === '' ? TYPED.exec(m[1]) : null;
  if (typed) return typed[2] === 'it has ended' ? { out: '', err: '', cut: false, exit: null, typed: typed[1] } : { out: '', err: '', cut: false, exit: null, interrupted: true, typed: typed[1] };
  let err = m[2], exit: number | null = null, cut = false, interrupted = false;
  const ex = /(?:^|\n)(Interrupted by the user, exit code|Exit code) (\d+)$/.exec(err);
  if (ex) { exit = Number(ex[2]); interrupted = ex[1] !== 'Exit code'; err = err.slice(0, ex.index); }
  const ct = /(?:^|\n)\[Output cut at [\d,]+ characters\]$/.exec(err);
  if (ct) { cut = true; err = err.slice(0, ct.index); }
  return interrupted ? { out: m[1], err, cut, exit, interrupted } : { out: m[1], err, cut, exit };
}
