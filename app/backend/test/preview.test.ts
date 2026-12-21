import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync, rmSync, symlinkSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planPreview, capText, looksText, render, previewFile, INLINE_CHARS, MAX_LINES, MAX_BYTES } from '../src/preview.ts';
import type { HighlightRun, PreviewReply, PreviewOpened } from '../src/preview.ts';
import { byLine, highlightLines, languageOf } from '../src/highlight.ts';

const dir = mkdtempSync(join(tmpdir(), 'plumie-preview-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const file = (name: string, body: string | Buffer = 'x\n', mode = 0o644): string => {
  const p = join(dir, name);
  writeFileSync(p, body);
  chmodSync(p, mode);
  return p;
};
// the class names in a line of highlighted HTML
const classes = (h: string) => [...h.matchAll(/class="([^"]*)"/g)].map((m) => m[1]);

test('highlight: the language from the file name, then the extension, from highlight.js\'s names', () => {
  assert.deepEqual(languageOf('/a/x.ts'), { id: 'ts', name: 'TypeScript' });
  assert.equal(languageOf('/a/x.TSX')?.name, 'TypeScript');
  assert.equal(languageOf('/a/run.py')?.name, 'Python');
  assert.equal(languageOf('/a/App.swift')?.name, 'Swift');
  assert.equal(languageOf('/a/notes.md')?.name, 'Markdown');
  assert.equal(languageOf('/a/package.json')?.name, 'JSON');
  assert.equal(languageOf('/a/Makefile')?.name, 'Makefile');
  assert.equal(languageOf('/a/Dockerfile')?.name, 'Dockerfile');
  assert.equal(languageOf('/a/.zshrc')?.name, 'Bash');
  assert.equal(languageOf('/a/View.m')?.name, 'Objective-C', '.m is Objective-C on a Mac, not Mercury');
  assert.equal(languageOf('/a/events.jsonl')?.name, 'JSON');
  // nothing it knows: plain text
  assert.equal(languageOf('/a/data.unknownext'), null);
  assert.equal(languageOf('/a/LICENSE'), null);
  assert.equal(languageOf('/a/go'), null, 'a name without an extension is not read as a language');
});

test('highlight: tokens become hljs classes, and the text stays escaped', () => {
  const h = highlightLines('const a = "<b>" & 1; // c', 'ts') ?? '';
  assert.ok(classes(h).includes('hljs-keyword') && classes(h).includes('hljs-string') && classes(h).includes('hljs-comment'), h);
  assert.match(h, /&quot;&lt;b&gt;&quot;/);
  assert.match(h, /&amp;/);
  assert.ok(!/<(?!\/?span)/.test(h), 'only spans');
  for (const [lang, code] of [['python', 'def f(x):\n    return "y"  # z'], ['swift', 'let x: Int = 1 // c'], ['markdown', '# Title\n\n*a* `b`'], ['json', '{"a": [1, true, null]}']]) {
    assert.ok(classes(highlightLines(code, lang) ?? '').length >= 2, lang);
  }
});

test('highlight: a span that crosses lines closes at each line end and opens again', () => {
  const h = highlightLines('/* a\n\n b */ x\ny', 'ts') ?? '';
  const rows = h.split('\n');
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.slice(0, 3).map(classes), [['hljs-comment'], [], ['hljs-comment']], 'an empty line keeps no empty span');
  assert.equal(rows[0], '<span class="hljs-comment">/* a</span>');
  assert.equal(rows[2], '<span class="hljs-comment"> b */</span> x');
  assert.equal(rows[3], 'y');
  // nested spans: every open one, in order
  assert.equal(byLine('<span class="a">x<span class="b">y\nz</span></span>'),
    '<span class="a">x<span class="b">y</span></span>\n<span class="a"><span class="b">z</span></span>');
  // control characters are dropped
  assert.equal(highlightLines('a\x07b', 'plaintext'), 'ab');
});

test('highlight: a language it has no grammar for gives null', () => {
  assert.equal(highlightLines('x', 'no-such-language'), null);
});

const how = async (p: unknown) => (await planPreview(p) as { how?: string }).how;
const why = async (p: unknown) => (await planPreview(p) as { error?: string }).error ?? '';

test('preview: path checks', async () => {
  assert.equal((await planPreview('rel/x.ts')).ok, false);
  assert.match(await why('rel/x.ts'), /not absolute/);
  assert.match(await why(join(dir, 'gone.ts')), /no longer exists/);
  assert.equal((await planPreview(undefined)).ok, false);
  const ts = file('a.ts', 'const a = 1;\n');
  assert.deepEqual(await planPreview(ts), { ok: true, how: 'preview', real: realpathSync(ts), size: 13 });
  assert.equal(await how(file('Makefile', 'all:\n')), 'preview');
  assert.equal(await how(file('page.html', '<p>\n')), 'preview'); // the page decides when
  // images and PDFs open as before; viewing runs nothing, so scripts and executables preview
  for (const p of [file('pic.png'), file('doc.pdf')]) {
    assert.equal(await how(p), 'open', p);
  }
  for (const p of [file('run.sh', 'echo hi\n'), file('tool.ts', 'x', 0o755), file('build.py', 'print(1)\n')]) {
    assert.equal(await how(p), 'preview', p);
  }
  const folder = join(dir, 'folder');
  mkdirSync(folder);
  assert.equal(await how(folder), 'open');
  // a text name that links to an image is judged by both names
  const link = join(dir, 'notes.txt');
  symlinkSync(file('thing.png', 'x'), link);
  assert.equal(await how(link), 'open');
});

test('preview: binary detection', async () => {
  assert.equal(looksText(Buffer.from('hello\n')), true);
  assert.equal(looksText(Buffer.from([0x68, 0x00, 0x69])), false);
  assert.equal(await how(file('blob', Buffer.from([1, 2, 0, 3]))), 'open');
  assert.equal(await how(file('data.json', Buffer.concat([Buffer.from('{}'), Buffer.alloc(4)]))), 'open');
  // a NUL after the first 8 KB is not looked at
  assert.equal(await how(file('late', Buffer.concat([Buffer.alloc(9000, 0x61), Buffer.alloc(1)]))), 'preview');
});

test('preview: truncation at 5,000 lines and 2 MB', async () => {
  const small = capText(Buffer.from('a\nb\n'), 4);
  assert.deepEqual(small, { text: 'a\nb', lines: 2, truncated: false });
  const many = Buffer.from(Array.from({ length: MAX_LINES + 10 }, (_, i) => `l${i}`).join('\n') + '\n');
  const c = capText(many, many.length);
  assert.equal(c.lines, MAX_LINES);
  assert.equal(c.truncated, true);
  assert.ok(c.text.endsWith(`l${MAX_LINES - 1}`));
  // a byte cut ends at the last whole line
  const cut = capText(Buffer.from('one\ntwo\nthr'), 100);
  assert.deepEqual(cut, { text: 'one\ntwo', lines: 2, truncated: true });
  assert.equal(MAX_BYTES, 2097152);
  // a file past the limits shows its first 5,000 lines, still one row per line
  const p = file('long.ts', many);
  const r = await render(p, p, many.length, {});
  assert.equal(r.lines, MAX_LINES);
  assert.equal(r.truncated, true);
  assert.equal(r.html.split('\n').length, MAX_LINES);
});

test('preview: a language it doesn\'t know gives plain escaped text', async () => {
  const p = file('b.unknownext', 'if (a < b && c) "q"\n');
  const r = await render(p, p, 20, {});
  assert.equal(r.html, 'if (a &lt; b &amp;&amp; c) &quot;q&quot;');
  assert.equal(r.lang, 'Plain text');
  assert.equal(r.lines, 1);
});

test('preview: a known language comes back highlighted, with its name', async () => {
  const p = file('c.ts', 'const x = <y>1;\n');
  const r = await render(p, p, 16, { display: (s) => s.replace(dir, '~') });
  assert.equal(r.lang, 'TypeScript');
  assert.equal(r.display, '~/c.ts');
  assert.ok(classes(r.html).includes('hljs-keyword'), r.html);
  assert.ok(!/<(?!\/?span)/.test(r.html), 'only spans');
});

test('preview: a long text is highlighted in the child; a failure, a timeout or a cut there is plain', async () => {
  const body = 'const a = 1; // padding the line out\n'.repeat(Math.ceil(INLINE_CHARS / 36) + 10);
  const p = file('big.ts', body);
  const size = Buffer.byteLength(body);
  // the real child: the backend's node runs highlight-child.ts
  const real = await render(p, p, size, {});
  assert.ok(classes(real.html.split('\n')[0]).includes('hljs-keyword'), real.html.slice(0, 200));
  assert.equal(real.html.split('\n').length, real.lines);
  const ran = (o: Partial<HighlightRun>): HighlightRun => ({ code: 0, out: '', timedOut: false, cut: false, error: null, ...o });
  let asked = '';
  const fake = await render(p, p, size, { run: async (lang) => { asked = lang; return ran({ out: '<span class="hljs-keyword">x</span>' }); } });
  assert.equal(asked, 'ts');
  assert.equal(fake.html, '<span class="hljs-keyword">x</span>');
  const logs: string[] = [];
  const log = (e: string, f: Record<string, unknown> = {}) => logs.push(`${e} ${JSON.stringify(f)}`);
  const plain = body.replace(/\n$/, '');
  for (const r of [ran({ code: null, timedOut: true }), ran({ code: null, error: 'spawn ENOENT' }), ran({ code: 3 }), ran({ code: 0, cut: true, out: 'x' })]) {
    assert.equal((await render(p, p, size, { log, run: async () => r })).html, plain);
  }
  assert.equal(logs[0], 'preview.highlightFailed {"code":null,"killed":true,"cut":false}');
  assert.equal(logs.length, 4);
});

test('preview: the message replies, opens what is not text, or toasts', async () => {
  const got: { reply?: PreviewReply | PreviewOpened; open?: string; toast?: string } = {};
  const opts = { reply: (r: PreviewReply | PreviewOpened) => { got.reply = r; }, open: (p: string) => { got.open = p; }, toast: (t: string) => { got.toast = t; } };
  await previewFile(file('d.md', '# hi\n'), opts);
  assert.equal(got.reply?.t, 'preview');
  const png = file('e.png');
  await previewFile(png, opts);
  assert.equal(got.open, png);
  await previewFile('nope', opts);
  assert.match(got.toast ?? '', /not absolute/);
});
