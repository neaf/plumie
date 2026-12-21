// How a step reads in the log: its line (verb and object), its input as the expanded step shows it, its
// result's preview, and an Edit's, Write's or Bash command's change as a patch. Pure: the reducer
// (transcript.ts) calls these with what the records hold. Every cut here keeps whole characters: a text
// cut never leaves half of a surrogate pair, a byte cut never half of a UTF-8 sequence
// (docs/Claude Code transcripts.md, "Text cuts").
import type { JsonRecord } from './tail.ts';
import { displayIn } from './paths.ts';
import { stepOf } from './own-tools.ts';
import type { BashEdit, FileEdit, RawHunk } from './claude-jsonl.ts';
import type { Hunk, Output, Patch } from './transcript-types.ts';

export const MAX_TEXT = 6000;
export const MAX_DIFF_LINES = 400;
// A diff line longer than this is cut: one Write of a minified bundle is a single line of megabytes, and
// the item keeps its patch for the log's life (docs/Claude Code transcripts.md, "Text cuts").
export const MAX_DIFF_LINE_BYTES = 2048;
export const PREVIEW_LINES = 20;
export const PREVIEW_BYTES = 4096;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

// The first `n` UTF-16 units of `s`, one fewer when the last would be the first half of a surrogate pair.
export function cutAt(s: string, n: number): string {
  if (s.length <= n) return s;
  const c = s.charCodeAt(n - 1);
  return s.slice(0, c >= 0xd800 && c <= 0xdbff ? n - 1 : n);
}

// The first `n` bytes of `s` as UTF-8, back to the start of a character the cut would split. A copy, so a
// record's whole text isn't kept alive by a slice of it.
export function cutBytes(s: string, n: number): string {
  const buf = Buffer.from(s, 'utf8');
  if (buf.length <= n) return buf.toString('utf8');
  let end = n;
  while (end > 0 && (buf[end] & 0xc0) === 0x80) end--;
  return buf.subarray(0, end).toString('utf8');
}

export function clip(s: string, n = MAX_TEXT): string {
  return s.length <= n ? s : cutAt(s, n) + '\n\n[cut: message continues]';
}

// A step's verb and object. `input` is the tool's own parameters (the Claude Code tools' inputs),
// read here for display only. Paths as the page shows them (paths.ts): /tmp and home as you know them, home as `~`.
export function toolLine(name: string, input: JsonRecord, home: string): [string, string] {
  const inp = input;
  const ours = stepOf(name, inp); // Plumie's own tools (own-tools.ts), under either server name: "Start session(<title>)"
  if (ours) return ours;
  if (name === 'Bash') return ['Ran', str(inp.description) || cutAt(str(inp.command), 120)];
  if (name === 'Read' || name === 'Edit' || name === 'Write' || name === 'NotebookEdit') {
    const p = str(inp.file_path) || str(inp.notebook_path);
    const verb = { Read: 'Read', Edit: 'Edited', Write: 'Wrote', NotebookEdit: 'Edited' }[name];
    return [verb, displayIn(p, home)];
  }
  if (name === 'Grep' || name === 'Glob') return ['Searched', str(inp.pattern)];
  if (name === 'Agent' || name === 'Task') return ['Subagent', str(inp.description)];
  if (name === 'Skill') return ['Skill', str(inp.skill)];
  if (name === 'WebFetch') return ['Fetched', str(inp.url)];
  if (name === 'WebSearch') return ['Searched the web', str(inp.query)];
  if (name === 'AskUserQuestion') {
    const qs = Array.isArray(inp.questions) ? inp.questions : [];
    return ['Asked you', qs.map((q) => str((q as JsonRecord | null)?.question)).join('; ')];
  }
  if (name === 'ExitPlanMode') return ['Plan', 'shown for approval'];
  if (name === 'ToolSearch') return ['Loaded tools', str(inp.query).split('select:').join('')];
  if (name === 'ScheduleWakeup') return ['Scheduled a check-in', str(inp.reason)];
  if (name === 'TaskOutput') return ['Checked a background task', ''];
  if (name === 'SendMessage') return ['Sent a message', str(inp.summary) || cutAt(str(inp.message).split('\n')[0], 120)]; // the recipient is the item's `to`
  if (name === 'Monitor') return ['Watched', str(inp.description)];
  if (name.startsWith('mcp__')) {
    const parts = name.split('__');
    return [(parts[1] ?? '').split('_').join(' '), parts[parts.length - 1].split('_').join(' ')];
  }
  return [name, ''];
}

// An Edit's or Write's change as a patch.
export function patchOf(edit: FileEdit, home: string): Patch {
  const p = patchFrom(edit.hunks, edit.filePath, edit.created, home);
  return edit.unnumbered ? { ...p, unnumbered: true } : p;
}

// The files a Bash command edited: one patch per diffed file, built as an Edit's, then each
// changed file with no diff as a bare patch (no counts, no diff).
export function bashPatchesOf(edit: BashEdit, home: string): { patches: Patch[]; more: number } {
  const patches = edit.files.map((f) => patchFrom(f.hunks, f.filePath, f.created, home));
  for (const file of edit.changedFiles) {
    if (!patches.some((x) => x.abs === file)) {
      patches.push({ file: displayIn(file, home), abs: file, add: 0, del: 0, created: false, cut: false, hunks: [], bare: true });
    }
  }
  return { patches, more: edit.moreFiles };
}

// A diff line as a patch keeps it: MAX_DIFF_LINE_BYTES at most, a cut one ending in `…`. Three bytes per
// UTF-16 unit at most, so a line that short needs no count.
function lineOf(l: string): string {
  if (l.length * 3 <= MAX_DIFF_LINE_BYTES || Buffer.byteLength(l, 'utf8') <= MAX_DIFF_LINE_BYTES) return l;
  return cutBytes(l, MAX_DIFF_LINE_BYTES) + '…';
}

function patchFrom(hunks: RawHunk[], abs: string, created: boolean, home: string): Patch {
  let add = 0;
  let del = 0;
  for (const h of hunks) {
    for (const l of h.lines) {
      if (l.startsWith('+')) add++;
      else if (l.startsWith('-')) del++;
    }
  }
  const out: Hunk[] = [];
  let budget = MAX_DIFF_LINES;
  for (const h of hunks) {
    const lines = h.lines.slice(0, Math.max(budget, 0)).map(lineOf);
    budget -= lines.length;
    out.push({ o: h.oldStart, n: h.newStart, lines });
    if (budget <= 0) break;
  }
  return { file: displayIn(abs, home), abs, add, del, created, cut: budget <= 0, hunks: out };
}

export function previewOf(text: string): Output {
  const body = text.endsWith('\n') ? text.slice(0, -1) : text;
  let lines = 1;
  let end = -1;
  for (let i = body.indexOf('\n'); i !== -1; i = body.indexOf('\n', i + 1)) {
    if (lines === PREVIEW_LINES) end = i;
    lines++;
  }
  const head = end === -1 ? body : body.slice(0, end);
  const kept = cutBytes(head, PREVIEW_BYTES);
  const cut = end !== -1 || kept.length < head.length;
  return { text: body ? kept : '', lines: body ? lines : 0, cut };
}

// The input of a tool as an expanded step shows it: a Bash command in full (4 KB at most), else one
// `key: value` line per short field. Edit and Write show nothing here: their diff is the way to see them.
export function inputOf(name: string, input: JsonRecord): string {
  if (name === 'Bash') return clip(str(input.command), PREVIEW_BYTES);
  if (name === 'SendMessage') return clip(str(input.message), PREVIEW_BYTES); // the message, as the step shows it
  if (name === 'Edit' || name === 'Write' || name === 'NotebookEdit' || name === 'AskUserQuestion' || name === 'ExitPlanMode') return '';
  const out: string[] = [];
  for (const [k, v] of Object.entries(input)) {
    if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') continue;
    const s = String(v);
    out.push(`${k}: ${s.length > 300 ? cutAt(s, 300) + '…' : s}`);
    if (out.length === 8) break;
  }
  return out.join('\n');
}
