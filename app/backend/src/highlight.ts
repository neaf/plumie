// The file preview's highlighter (FR-LOG-05a): highlight.js through its documented API (`getLanguage`,
// `highlight`), on the text preview.ts read. The HTML it gives is escaped text in `<span class="hljs-…">`; the
// page colours the classes (preview.css, dark.css), so one reply serves both themes. A span can cross lines;
// `byLine` closes it at each line's end and opens it again, so the page can split on '\n'
// ([highlight.js](../../../docs/highlight.js.md)).
import hljs from 'highlight.js';
import path from 'node:path';

// File names and extensions highlight.js has no alias for, or one that means another language on a Mac
// (`.m` is Mercury there; here Objective-C, as Xcode reads it).
const NAMES: Record<string, string> = {
  makefile: 'makefile', gnumakefile: 'makefile', dockerfile: 'dockerfile', containerfile: 'dockerfile',
  'cmakelists.txt': 'cmake', gemfile: 'ruby', rakefile: 'ruby', podfile: 'ruby', vagrantfile: 'ruby',
  '.bashrc': 'bash', '.bash_profile': 'bash', '.zshrc': 'bash', '.zprofile': 'bash', '.profile': 'bash',
};
const EXTS: Record<string, string> = { m: 'objectivec', jsonl: 'json', htm: 'xml' };

export type Lang = { id: string; name: string };

// The language of a file by its name, then its extension, from highlight.js's own names and aliases; null
// when it knows none (the preview is then plain text).
export function languageOf(p: string): Lang | null {
  const base = path.basename(p).toLowerCase(), ext = path.extname(base).slice(1);
  const id = NAMES[base] ?? (ext ? EXTS[ext] ?? ext : null);
  const name = id ? hljs.getLanguage(id)?.name : undefined;
  return id && name ? { id, name } : null;
}

const TOKEN = /<span class="([^"<>]*)">|<\/span>|\n/g;
const EMPTY = /<span class="[^"<>]*"><\/span>/g;
// Anything but the spans highlight.js writes: such output is not shown (preview.ts falls back to plain text).
const OTHER_TAG = /<(?!span class="[^"<>]*">|\/span>)/;

// One HTML line per text line: the spans open at a line's end close there and open again on the next line.
export function byLine(html: string): string {
  const open: string[] = [];
  let out = html.replace(TOKEN, (m: string, cls: string | undefined) => {
    if (m === '\n') return '</span>'.repeat(open.length) + '\n' + open.map((c) => `<span class="${c}">`).join('');
    if (cls !== undefined) open.push(cls); else open.pop();
    return m;
  });
  for (let prev = ''; prev !== out;) { prev = out; out = out.replace(EMPTY, ''); }
  return out;
}

// The text highlighted as `lang`, one line per '\n', control characters dropped; null when highlight.js
// throws or writes markup other than its spans.
export function highlightLines(text: string, lang: string): string | null {
  let html: string;
  try {
    html = hljs.highlight(text, { language: lang, ignoreIllegals: true }).value;
  } catch {
    return null;
  }
  if (OTHER_TAG.test(html)) return null;
  return byLine(html).replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
}
