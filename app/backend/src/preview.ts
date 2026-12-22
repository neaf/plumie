// The read-only file preview (FR-LOG-05): `preview {path}` from the page gets back
// `preview {path, display, lang, html, lines, truncated, size}`, the file highlighted by highlight.js
// (highlight.ts) as escaped HTML spans with `hljs-*` classes, which the page colours for its theme. Any regular
// file that looks like text (no NUL byte in the first 8 KB) is shown, whatever its extension or execute bit,
// except images and PDFs. Anything else is opened as `open` opens it (open.ts, the caller's fallback). The text is at most 2 MB
// and 5,000 lines; a language highlight.js doesn't know shows plain. The file is read off the event loop (a hung
// mount stalls only its preview), and a long text is highlighted in a child process, 5 s at most
// ([highlight.js](../../../docs/highlight.js.md#quirk-highlighting-is-synchronous)).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runChild } from './child.ts';
import { highlightLines, languageOf } from './highlight.ts';
import type { Log } from './log.ts';
import { nullLog } from './log.ts';

export const MAX_LINES = 5000;
export const MAX_BYTES = 2 * 1024 * 1024;
export const SNIFF_BYTES = 8192;
export const HIGHLIGHT_TIMEOUT_MS = 5000;
// Texts up to this many characters are highlighted on the event loop (about 0.1 s at most, measured); longer
// ones in highlight-child.ts.
export const INLINE_CHARS = 128 * 1024;
const MEDIA = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp']);

export type PreviewPlan =
  | { ok: true; how: 'preview'; real: string; size: number }
  | { ok: true; how: 'open' } // not text: the caller opens it as `open` would
  | { ok: false; error: string };

const extOf = (p: string) => path.extname(p).toLowerCase();

// Whether the first bytes look like text: no NUL.
export function looksText(head: Buffer): boolean {
  return !head.includes(0);
}

// The first `n` bytes of a file (fewer when it is shorter), read off the event loop.
async function readHead(p: string, n: number): Promise<Buffer> {
  const fh = await fs.promises.open(p, 'r');
  try {
    const buf = Buffer.alloc(n);
    const { bytesRead } = await fh.read(buf, 0, n, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

// What a `preview` request gets: the preview, an `open`, or why neither.
export async function planPreview(p: unknown): Promise<PreviewPlan> {
  if (typeof p !== 'string' || !p) return { ok: false, error: 'Nothing to preview.' };
  if (!path.isAbsolute(p)) return { ok: false, error: `Can't open ${p}: the path is not absolute.` };
  let st: fs.Stats;
  let real: string;
  try {
    st = await fs.promises.stat(p);
    real = await fs.promises.realpath(p);
  } catch {
    return { ok: false, error: `Can't open ${p}: it no longer exists.` };
  }
  // Viewing runs nothing, so any regular text file previews, scripts and executables included ("Open in
  // app" still goes through open's allow-list). Media (images, PDF) and binaries are opened as `open` opens them.
  if (!st.isFile() || MEDIA.has(extOf(p)) || MEDIA.has(extOf(real))) return { ok: true, how: 'open' };
  let head: Buffer;
  try {
    head = await readHead(real, SNIFF_BYTES);
  } catch {
    return { ok: false, error: `Can't read ${p}.` };
  }
  return looksText(head) ? { ok: true, how: 'preview', real, size: st.size } : { ok: true, how: 'open' };
}

// The text to show: at most MAX_BYTES (cut at the last newline) and MAX_LINES lines.
export function capText(buf: Buffer, size: number): { text: string; lines: number; truncated: boolean } {
  let truncated = size > buf.length;
  let b = buf;
  if (truncated) {
    const nl = b.lastIndexOf(0x0a);
    if (nl > 0) b = b.subarray(0, nl + 1);
  }
  let text = b.toString('utf8');
  let lines = text.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop(); // the final newline is not a line
  if (lines.length > MAX_LINES) {
    lines = lines.slice(0, MAX_LINES);
    truncated = true;
  }
  text = lines.join('\n');
  return { text, lines: lines.length, truncated };
}

/* ---------- highlighting ---------- */
const ESC_HTML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC_HTML[c]);

// One run of highlight-child.ts: its exit code (null: it never ran or was killed), stdout, whether it ran past
// its time, whether stdout passed its cap, and the spawn's error.
export type HighlightRun = { code: number | null; out: string; timedOut: boolean; cut: boolean; error: string | null };
export type RunHighlight = (lang: string, text: string) => Promise<HighlightRun>;
const CHILD = fileURLToPath(new URL('./highlight-child.ts', import.meta.url));
// the HTML of 2 MB of JSON is about 45 MB (measured): far under this
const HIGHLIGHT_MAX_BYTES = 256 * 1024 * 1024;

// The backend's own node, with the flags the backend itself runs .ts files with (package.json `start`).
const runHighlight: RunHighlight = async (lang, text) => {
  const r = await runChild(process.execPath, ['--experimental-strip-types', '--disable-warning=ExperimentalWarning', CHILD, lang],
    { input: text, timeoutMs: HIGHLIGHT_TIMEOUT_MS, maxBytes: HIGHLIGHT_MAX_BYTES });
  return { code: r.code, out: r.out, timedOut: r.timedOut, cut: r.cut, error: r.error };
};

export type PreviewReply = { t: 'preview'; path: string; display: string; lang: string; html: string; lines: number; truncated: boolean; size: number };
export type PreviewOpened = { t: 'preview'; path: string; opened: true };

// Reads, caps and highlights a planned file. Plain escaped text for a language highlight.js doesn't know,
// and when highlighting fails, runs past 5 s or writes past its cap; a failure is logged.
export async function render(
  p: string, real: string, size: number,
  opts: { display?: (p: string) => string; run?: RunHighlight; log?: Log },
): Promise<PreviewReply> {
  const log = opts.log ?? nullLog;
  const buf = await readHead(real, Math.min(size, MAX_BYTES));
  const { text, lines, truncated } = capText(buf, size);
  const lang = languageOf(p);
  const base = { t: 'preview' as const, path: p, display: opts.display ? opts.display(p) : p, lang: lang?.name ?? 'Plain text', lines, truncated, size };
  const plainReply = (): PreviewReply => ({ ...base, html: escapeHtml(text).replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '') });
  if (!lang) return plainReply();
  if (text.length <= INLINE_CHARS) {
    const html = highlightLines(text, lang.id);
    if (html === null) log('preview.highlightFailed', { inline: true });
    return html === null ? plainReply() : { ...base, html };
  }
  const r = await (opts.run ?? runHighlight)(lang.id, text);
  const ok = r.code === 0 && !r.error && !r.timedOut && !r.cut;
  if (!ok) log('preview.highlightFailed', { code: r.code, killed: r.timedOut, cut: r.cut });
  return ok ? { ...base, html: r.out } : plainReply();
}

// The `preview` message: a preview reply; a file that isn't text is opened as `open` would, and the reply
// says so (`opened`), so the page stops waiting for it; or a toast.
export async function previewFile(
  p: unknown,
  opts: { display?: (p: string) => string; run?: RunHighlight; log?: Log; open: (p: string) => void; reply: (msg: PreviewReply | PreviewOpened) => void; toast: (text: string) => void },
): Promise<void> {
  const log = opts.log ?? nullLog;
  const plan = await planPreview(p);
  if (!plan.ok) { log('preview.refused', {}); opts.toast(plan.error); return; }
  if (plan.how === 'open') { log('preview.open', {}); opts.open(p as string); opts.reply({ t: 'preview', path: p as string, opened: true }); return; }
  try {
    const r = await render(p as string, plan.real, plan.size, opts);
    log('preview', { lines: r.lines, truncated: r.truncated, plain: r.lang === 'Plain text' });
    opts.reply(r);
  } catch {
    log('preview.failed', {});
    opts.toast(`Can't read ${p}.`);
  }
}
