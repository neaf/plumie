// A text too long to highlight on the backend's event loop (preview.ts INLINE_CHARS): preview.ts runs this
// file through child.ts with the language as its argument and the text on stdin, and kills it after 5 s.
// It writes the HTML lines to stdout, or exits 3 when highlight.js gives none.
import { highlightLines } from './highlight.ts';

let text = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) text += chunk;
const html = highlightLines(text, process.argv[2] ?? '');
if (html === null) process.exitCode = 3;
else process.stdout.write(html);
