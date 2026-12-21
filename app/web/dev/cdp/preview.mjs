// The file preview (R5.9) on a generated session whose file lines (Plumie P5.2) point at an invented source file
// (app/backend/test/fixtures/preview/src/seed-swap.ts), a binary and an HTML file, the last two never committed. The backend runs with --dry-run, so `open` only logs its branch.
// usage: node preview.mjs make <claude-dir>   writes the session and the files (run.sh does this first)
//        node preview.mjs <url> <state-dir> <claude-dir>
// Checks: the overlay, highlight.js's GitHub and GitHub Dark colours (.ts, .py, .swift, .md, .json), aligned line numbers, the changed lines marked and the view at the first change,
// the arrows, Home and End, a letter taken and doing nothing, find with the Find button and Cmd+F, Enter and
// Shift+Enter, the find bar's Previous, Next and Close, Esc first, a click outside, typing in the box after it, Open in
// app, a binary and an HTML file falling back to `open`, Alt-click on HTML doing nothing more (P5.3). Paths in a reply
// (inline code, 2026-11-25; P5.4): the link look on those that are there and only those, a plain click opens a text
// file in the preview, an image in its usual app and a folder through `open`.
import fs from 'node:fs';
import path from 'node:path';
import { shot, keyTable, png, clickOn } from './helpers.mjs';
import { fileURLToPath } from 'node:url';

const SID = 'f0f0f0f0-0000-4000-8000-0000000000f0';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
// a fixture, not one of Plumie's own files: the checks read its line count, matches and patch
const REL = 'app/backend/test/fixtures/preview/src/seed-swap.ts', MISSING = 'docs/no-such-notes.md';
const SRC = path.join(REPO, REL);
const line = (o) => JSON.stringify(o) + '\n';
const ts = (i) => new Date(Date.UTC(2026, 10, 24, 9, 0, i)).toISOString();
const extra = (dir) => ({ bin: path.join(dir, 'files', 'blob'), html: path.join(dir, 'files', 'report.html'), notes: path.join(dir, 'files', 'notes.txt'), img: path.join(dir, 'files', 'chart.png'), folder: path.join(dir, 'files') });
// invented files in four more languages: each previews with highlight.js's token colours in both themes
const SAMPLES = {
  'packets.py': 'import json\n\n# the packets one member brought\ndef count(packets, kind="bean"):\n    return sum(p["count"] for p in packets if p["kind"] == kind)\n',
  'Swap.swift': 'import Foundation\n\n// one table at the swap\nstruct Table {\n    let name: String\n    var packets: [String] = []\n    func size() -> Int { return packets.count + 1 }\n}\n',
  'notes.md': '# Seed swap\n\n- bring **labelled** packets\n- *one* table a club\n\nSee `plan.ts` and [the list](list.md).\n',
  'tables.json': '{\n  "name": "north",\n  "packets": 12,\n  "open": true,\n  "kinds": ["bean", "pea", null]\n}\n',
};
const samplePath = (dir, name) => path.join(dir, 'files', name);
const REPLY = (x) => `Done. See \`${REL}\`, \`${x.notes}\`, \`${x.img}\`, \`${x.folder}\`, \`${MISSING}\` and \`npm test\`.`;

if (process.argv[2] === 'make') {
  const dir = process.argv[3], proj = path.join(dir, 'projects', '-tmp-plumie-preview');
  const x = extra(dir), { bin, html } = x;
  fs.mkdirSync(proj, { recursive: true });
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  fs.writeFileSync(bin, Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 0, 1, 2]));
  fs.writeFileSync(html, '<!doctype html>\n<p class="x">Report &amp; notes</p>\n');
  fs.writeFileSync(x.notes, 'Invented notes for the path check.\n');
  fs.writeFileSync(x.img, png(40, 30));
  for (const [name, body] of Object.entries(SAMPLES)) fs.writeFileSync(samplePath(dir, name), body);
  const base = (i) => ({ uuid: `p${i}`, timestamp: ts(i), cwd: REPO, sessionId: SID });
  const edit = (id, file, patch) => [
    { ...base(id), type: 'assistant', message: { id: `msg_${id}`, role: 'assistant', content: [{ type: 'tool_use', id: `toolu_${id}`, name: 'Edit', input: { file_path: file, old_string: 'a', new_string: 'b' } }] } },
    { ...base(id + 1), type: 'user', toolUseResult: { filePath: file, structuredPatch: patch }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_${id}`, content: 'ok' }] } },
  ];
  const recs = [
    { ...base(0), type: 'user', message: { role: 'user', content: 'Tidy the seed swap plan.' } },
    ...edit(10, SRC, [{ oldStart: 24, oldLines: 3, newStart: 24, newLines: 3, lines: [' export type SwapRequest = { list?: unknown; tables?: unknown; year?: unknown };', '-export type SwapPlan =', '+export type SwapPlan =', '   | { ok: true; tables: Table[]; left: Packet[] }'] }]),
    ...edit(20, bin, [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-x', '+y'] }]),
    ...edit(30, html, [{ oldStart: 2, oldLines: 1, newStart: 2, newLines: 1, lines: ['-<p>', '+<p class="x">Report &amp; notes</p>'] }]),
    { ...base(40), type: 'assistant', message: { id: 'msg_40', role: 'assistant', content: [{ type: 'text', text: REPLY(x) }] } },
  ];
  fs.writeFileSync(path.join(proj, `${SID}.jsonl`), recs.map(line).join(''));
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir, claudeDir] = process.argv.slice(2);
const X = extra(claudeDir), { bin, html } = X;
const c = await connect();
const { ev, check, key, until } = c;
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1, mobile: false });
await c.load(url + `#${SID.slice(0, 8)}`, `__plumie.current() === '${SID}'`);
await ev('__plumie.spy()');
const logText = () => fs.readFileSync(path.join(stateDir, 'backend.log'), 'utf8');
const K = keyTable(key);
const type = async (s) => { for (const ch of s) await c.cdp('Input.insertText', { text: ch }); };
const shown = () => ev(`__plumie.preview().shown`);
const row = (p) => `document.querySelector('#log .fx[data-file="${p}"] [data-fx="open"]')`; // the file line's name, a link (made-files.js)
const clickAt = async (sel, opts = {}) => {
  // a file list starts folded (decision 38): open it first
  const r = await ev(`(() => { const e = ${sel}, f = e.closest('.ln.files > details.fold'); if (f && !f.open) f.open = true; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.left + Math.min(20, b.width / 2), y: b.top + b.height / 2 }; })()`);
  const mod = opts.alt ? 1 : 0;
  await c.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1, modifiers: mod });
  await c.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1, modifiers: mod });
};

check('the session shows its file lines', await until(`document.querySelectorAll('#log .fx[data-file] [data-fx="open"]').length === 3`), await ev(`document.querySelectorAll('#log .fx[data-file]').length`));
await clickAt(row(SRC));
check('a source file opens the preview', await until(`__plumie.preview().shown`));
check('it asked for a preview, not open', await ev(`__plumie.sent().some(m => m.t === 'preview') && !__plumie.sent().some(m => m.t === 'open')`));
const meta = await ev(`document.getElementById('pv-meta').textContent`);
check('header: the file\'s name, then "Text, N lines, in <folder>" (P5.3), no path', (await ev(`document.getElementById('pv-path').textContent`)) === 'seed-swap.ts' && /^Text, \d+ lines, in src$/.test(meta), meta);
// the name's box is right-to-left, so a long name keeps its end: its letters still read left to right, a leading
// dot or slash included (the markup preview.js writes, each name in turn, then the real one back)
const order = await ev(`(() => { const h = document.getElementById('pv-path'), real = h.innerHTML, out = {};
  for (const name of ['seed-swap.ts', '.env.local', '/tmp/x/file.ts', '(draft) notes.md']) {
    h.innerHTML = '<bdi></bdi>'; h.firstChild.textContent = name;
    const t = h.firstChild.firstChild, xs = [];
    for (let i = 0; i < name.length; i++) { const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 1); xs.push(r.getBoundingClientRect().left); }
    out[name] = xs.every((x, i) => i === 0 || x > xs[i - 1]);
  }
  h.innerHTML = real; return out; })()`);
check('header: the name reads in its own order, a leading dot or slash in place', Object.values(order).every(Boolean), JSON.stringify(order));
const lines = fs.readFileSync(SRC, 'utf8').split('\n').length - 1;
check('one row per line', (await ev(`document.querySelectorAll('#pv-lines .pl').length`)) === lines, String(lines));
// the token colours shown in each theme, set on <html> as theme-switch.js does: the page's CSS colours the
// backend's classes, so the file is not asked again
const tokenColours = () => ev(`(() => { const root = document.documentElement, was = root.dataset.theme, out = {};
  for (const t of ['light', 'dark']) { root.dataset.theme = t; out[t] = [...new Set([...document.querySelectorAll('#pv-lines .tx span')].map(s => getComputedStyle(s).color))]; }
  root.dataset.theme = was; return out; })()`);
// highlight.js's GitHub and GitHub Dark keyword colours (preview.css, dark.css)
const KW = { light: 'rgb(215, 58, 73)', dark: 'rgb(255, 123, 114)' };
const hlOk = (cs, kw = true) => ['light', 'dark'].every((t) => cs?.[t]?.length >= 3 && (!kw || cs[t].includes(KW[t]))) && cs.light.every((x) => !cs.dark.includes(x));
const colours = await tokenColours();
check('highlighted with at least three GitHub token colours, and GitHub Dark ones in dark mode', hlOk(colours), JSON.stringify(colours));
check('mono 12px, no wrap', await ev(`(() => { const s = getComputedStyle(document.querySelector('#pv-lines .tx')); return s.fontSize === '12px' && /JetBrains/.test(s.fontFamily) && getComputedStyle(document.querySelector('#pv-lines .pl')).whiteSpace === 'pre'; })()`));
check('line numbers aligned: one gutter width, right-aligned', await ev(`(() => { const n = [...document.querySelectorAll('#pv-lines .no')]; const w = new Set(n.map(x => Math.round(x.getBoundingClientRect().right))); return w.size === 1 && getComputedStyle(n[0]).textAlign === 'right'; })()`));
check('a long line scrolls sideways', await ev(`(() => { const c = document.getElementById('pv-code'); return c.scrollWidth > c.clientWidth; })()`));
check('changes marked in the gutter only', await ev(`!!document.querySelector('#pv-lines .pl.chg, #pv-lines .pl.cut') && getComputedStyle(document.querySelector('#pv-lines .pl.chg, #pv-lines .pl.cut')).backgroundColor === 'rgba(0, 0, 0, 0)'`));
check('a changed file opens at its first change, with the note (P5.3)', await ev(`(() => { const c = document.getElementById('pv-code'), r = document.querySelector('#pv-lines .pl.chg').getBoundingClientRect(), b = c.getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom && document.getElementById('pv-said').textContent === 'Claude changed 1 line in this file.'; })()`), await ev(`document.getElementById('pv-said').textContent`));
check('escaped: no element but spans in the code', await ev(`document.querySelectorAll('#pv-lines .tx *:not(span)').length === 0`));
await shot(c, path.join(stateDir, 'preview-open.png'));

const top = () => ev(`document.getElementById('pv-code').scrollTop`);
const count = () => ev(`document.getElementById('pv-count').textContent`);
const findOpen = () => ev(`!document.getElementById('pv-find').hidden && document.activeElement.id === 'pv-q'`);
const home = () => key('Home', { code: 'Home', vk: 36 }), end = () => key('End', { code: 'End', vk: 35 });
const shiftEnter = () => key('Enter', { shift: true, code: 'Enter', vk: 13 });
await home(); await sleep(50);
check('Home: top', (await top()) === 0);
await K.down(); await sleep(50); const t1 = await top();
check('↓: one line down', t1 > 10 && t1 < 25, String(t1));
await K.up(); await sleep(50);
check('↑: one line up', (await top()) === 0);
await end(); await sleep(50);
check('End: bottom', await ev(`(() => { const c = document.getElementById('pv-code'); return c.scrollHeight - c.clientHeight - c.scrollTop < 2; })()`));
await home(); await sleep(50);
const before = await ev('__plumie.current()');
await K.j(); await K.k(); await K.G(); await K.g(); await K.n(); await K.slash(); await sleep(100);
check('keys stay in the preview: a letter or / is taken and does nothing (no scroll, no find, nothing in the box)',
  (await top()) === 0 && (await ev(`document.getElementById('pv-find').hidden && document.getElementById('msg').value === ''`)) && (await shown()) && (await ev('__plumie.current()')) === before);
await K.ctrlJ(); await sleep(100);
check('Ctrl+J does not switch sessions under it', (await ev('__plumie.current()')) === before && (await shown()));

check('the header has a Find button', (await ev(`document.getElementById('pv-findbtn')?.textContent`)) === 'Find');
await clickOn(c, '#pv-findbtn');
check('the Find button opens the find box', await findOpen());
await type('execFile');
await sleep(100);
const cnt = await count();
check('find counts the matches', /^1 of [3-9]$/.test(cnt), cnt);
check('matches are highlighted', await ev(`CSS.highlights.get('pv-find')?.size >= 3 && CSS.highlights.get('pv-cur')?.size === 1`));
await K.enter(); await sleep(50);
check('Enter: next match', (await count()).startsWith('2 of'));
await shiftEnter(); await sleep(50);
check('Shift+Enter: previous match', (await count()).startsWith('1 of'), await count());
check('the find bar has Previous, Next and Close', (await ev(`[...document.querySelectorAll('#pv-find .pv-btns button')].map(b => b.textContent).join(',')`)) === 'Previous,Next,Close');
await clickOn(c, '#pv-find [data-pv-step="1"]'); await sleep(50);
check('Next button: next match, the field keeps the focus', (await count()).startsWith('2 of') && (await findOpen()), await count());
await clickOn(c, '#pv-find [data-pv-step="-1"]'); await sleep(50);
check('Previous button: previous match', (await count()).startsWith('1 of'), await count());
await clickOn(c, '#pv-find [data-pv-step="-1"]'); await sleep(50);
check('Previous from the first wraps to the last', /^(\d+) of \1$/.test(await count()), await count());
await clickOn(c, '#pv-find [data-pv-step="1"]'); await clickOn(c, '#pv-find [data-pv-step="1"]'); await sleep(50);
await clickOn(c, '#pv-find [data-pv-close]');
check('Close button closes the find box only', (await shown()) && (await ev(`document.getElementById('pv-find').hidden`)));
await K.enter(); await sleep(50);
check('Enter with the box closed: next match', (await count()).startsWith('3 of'), await count());
await K.cmdF();
check('Cmd+F opens the find box', await findOpen());
await K.esc();
check('Esc in the find box closes the box only', (await shown()) && (await ev(`document.getElementById('pv-find').hidden`)));
await K.cmdF();
await shot(c, path.join(stateDir, 'preview-find.png'));
await K.esc(); await K.esc();
check('Esc closes the preview', !(await shown()));
check('Esc did not reach the box or stop Claude: same session, nothing sent', (await ev(`__plumie.sent('interrupt').length === 0 && document.getElementById('msg').value === ''`)) && (await ev('__plumie.current()')) === before);
await K.i();
check('keys work again after it: a letter types in the box', (await ev('__plumie.focused()')) === 'msg' && (await ev(`document.getElementById('msg').value`)) === 'i');
await K.backspace();

// a click outside closes it; Open in app sends `open`
await clickAt(row(SRC)); await until(`__plumie.preview().shown`);
await ev(`__plumie.spy()`); // what is sent from here on
await ev(`document.getElementById('pv-open').click()`);
check('Open in app sends open', await ev(`__plumie.sent().some(m => m.t === 'open' && m.path === ${JSON.stringify(SRC)})`));
await c.mouse('mousePressed', 140, 400); await c.mouse('mouseReleased', 140, 400);
check('a click outside closes it', !(await shown()));

// a binary falls back to `open` (revealed, with the dry run); HTML opens in the browser, Alt-click too (no hidden way, P5.3)
await ev(`__plumie.spy()`); // what is sent from here on
const logLen = logText().length;
await clickAt(row(bin)); await sleep(600);
check('a binary: no preview, the backend opens it', !(await shown()) && / preview\.open/.test(logText().slice(logLen)) && / open how=reveal dry=true/.test(logText().slice(logLen)));
await clickAt(row(html)); await sleep(400);
check('HTML: sent as open, no preview', !(await shown()) && (await ev(`__plumie.sent().some(m => m.t === 'open' && m.path === ${JSON.stringify(html)})`)) && !(await ev(`__plumie.sent().some(m => m.t === 'preview' && m.path === ${JSON.stringify(html)})`)));
await ev(`__plumie.spy()`);
await clickAt(row(html), { alt: true }); await sleep(400);
check('HTML with Alt: the same, no source view', !(await shown()) && !(await ev(`__plumie.sent().some(m => m.t === 'preview')`)));

// paths in the reply (P5.4): resolved once, a link on those that are there and only those, opened by a plain click
const code = (t) => `[...document.querySelectorAll('#log .md code')].find(e => e.textContent === ${JSON.stringify(t)})`;
const look = (t) => ev(`(() => { const s = getComputedStyle(${code(t)}); return s.textDecorationLine + '|' + s.cursor; })()`);
const OK = [REL, X.notes, X.img, X.folder];
const okAll = `${JSON.stringify(OK)}.every(t => [...document.querySelectorAll('#log .md code.path-ok')].some(e => e.textContent === t))`;
check('paths: the ones there resolve, the missing one and a command do not', (await until(okAll)) && !(await ev(`${code(MISSING)}.classList.contains('path-ok') || !!${code('npm test')}.dataset.pc`)));
const looks = {}; for (const t of [...OK, MISSING]) looks[t] = await look(t);
check('the link look on each path that is there, with no key held', OK.every(t => looks[t] === 'underline|pointer'), JSON.stringify(looks));
check('the missing one stays plain', looks[MISSING] !== 'underline|pointer', looks[MISSING]);
check('the link colour', await ev(`getComputedStyle(${code(REL)}).color === getComputedStyle(${code(REL)}).textDecorationColor`));
await shot(c, path.join(stateDir, 'preview-paths.png'));

// at the middle of the path's first line box: a long path (the state folder's, under a long TMPDIR as on CI) wraps,
// and the middle of its whole box can fall past the end of its first line, on no text
const clickCode = async (t) => {
  const r = await ev(`(() => { const e = ${code(t)}; e.scrollIntoView({ block: 'center' }); const b = e.getClientRects()[0]; return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  await c.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 });
  await c.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 });
};
await ev('__plumie.spy()');
await clickCode(X.notes);
check('a click on a text file opens the preview', await until(`__plumie.preview().shown && __plumie.preview().path === ${JSON.stringify(X.notes)}`));
await K.esc();
await clickCode(REL);
check('a click on a relative path previews it under the session folder', await until(`__plumie.preview().shown && __plumie.preview().path === ${JSON.stringify(path.join(REPO, REL))}`));
await K.esc();
await ev('__plumie.spy()');
await clickCode(X.img);
check('a click on an image opens it in its usual app (open), not inside Plumie', await until(`__plumie.sent('open').some(m => m.path === ${JSON.stringify(X.img)})`) && !(await ev(`!!document.querySelector('.viewer')`)));
await clickCode(X.folder);
check('a click on a folder sends open', await until(`__plumie.sent('open').some(m => m.path === ${JSON.stringify(X.folder)})`) && !(await shown()));
// counted from just before the click, so another open or preview sent earlier doesn't change the count
const sentBefore = await ev(`__plumie.sent('open', 'preview').length`);
await clickCode(MISSING); await sleep(300);
check('a click on the missing one does nothing', (await ev(`__plumie.sent('open', 'preview').length`)) === sentBefore
  && !(await ev(`__plumie.sent('open', 'preview').some(m => String(m.path).includes(${JSON.stringify(path.basename(MISSING))}))`)) && !(await shown()));
// four more languages: a link to each (any a[data-path] asks for the preview, transcript.js)
for (const name of Object.keys(SAMPLES)) {
  const p = samplePath(claudeDir, name);
  await ev(`(() => { const a = document.createElement('a'); a.href = '#'; a.dataset.path = ${JSON.stringify(p)}; document.getElementById('log').append(a); a.click(); a.remove(); })()`);
  const open = await until(`__plumie.preview().shown && __plumie.preview().path === ${JSON.stringify(p)} && !!document.querySelector('#pv-lines .tx span')`);
  const cs = open ? await tokenColours() : null;
  // Markdown and JSON have no keywords: headings, lists, keys, strings and literals have colours of their own
  check(`${name}: highlighted in both themes`, open && hlOk(cs, !/\.(md|json)$/.test(name)), JSON.stringify(cs));
  await K.esc();
}
c.print();
c.close();
