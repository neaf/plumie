// The files Claude made, under the reply that made them (Plumie P5.2 to P5.7, prototype/plumie/files-storyboard.html),
// on a generated chat whose folder and files are real (invented content, never committed). The backend runs with
// --dry-run, so `open` only logs its branch.
// usage: node made.mjs make <claude-dir>   writes the chats and their files (run.sh does this first)
//        node made.mjs <url> <state-dir> <claude-dir>
// Checks: the heading, its kinds adding up to its total (new, changed, moved or deleted, unnamed), and one line per
// file as Synopia's Files changed row (2026-12-04): the guide against the name, the name a link, "in
// Desktop" outside the chat's folder, "new" or +N −M in one column, the loupe (Show in Finder, reachable by Tab)
// always drawn; no kind word, no Ready for you, Done reading, Copy file or Open, and no sidebar line for them; the
// name opens by kind (a page and a document to `open`, a text file to the preview); a changed file's preview with
// "Claude changed N lines", at its first change, Details and Hide details; every list folded by default, the heading
// and a fold's quiet "(click to expand)" in the steps' hint grey, no "and N more files" line (decision 38), opening
// all its lines and folding back by click, Enter or Space, kept open across a redraw and a return to the chat
// (made-folded-<theme>.png, made-photos-closed/open-<theme>.png, 9 files; made-kinds-closed/open-<theme>.png); the
// counts ("new" too) toggling the diff in place, cut at 20 lines with "Show all N lines", kept open while its list
// folds and opens, a second click closing it (made-diff-<theme>.png); a
// gone file grey with no link, back once put back and the chat shown again; a file name in Claude's text opens on a
// plain click.
import fs from 'node:fs';
import path from 'node:path';
import { shot, png, clickOn, line, keyTable } from './helpers.mjs';

const SID = 'f1f1f1f1-0000-4000-8000-0000000000f1', OTHER = 'f2f2f2f2-0000-4000-8000-0000000000f2';
const ts = (i) => new Date(Date.UTC(2026, 11, 1, 9, 40, i)).toISOString();
const where = (dir) => {
  const chat = path.join(dir, 'Plumie', '2026-12-01 09.40'), desk = path.join(dir, 'Desktop');
  const f = (n) => path.join(chat, n);
  return { chat, desk, members: f('members.txt'), flyer: f('flyer.html'), pdf: f('price-list.pdf'), notes: f('notes.txt'), gone: f('old-poster.txt'), vol: path.join(desk, 'volunteers.txt'),
    sign: f('stall-sign.txt'), photos: Array.from({ length: 9 }, (_, i) => f(`stall-photo-0${i + 1}.png`)), rota: f('rota.txt'), oldRota: f('old-rota.txt') };
};
const ROTA = Array.from({ length: 30 }, (_, i) => `Slot ${String(i + 1).padStart(2, '0')}: ${['Ada', 'Bruno', 'Chloe'][i % 3]}`).join('\n') + '\n';
const MEMBERS = Array.from({ length: 80 }, (_, i) => `Member ${String(i + 1).padStart(2, '0')}   07700 900 ${String(100 + i)}`);

if (process.argv[2] === 'make') {
  const dir = process.argv[3], W = where(dir), proj = path.join(dir, 'projects', W.chat.replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(proj, { recursive: true }); fs.mkdirSync(W.desk, { recursive: true }); fs.mkdirSync(W.chat, { recursive: true });
  const now = MEMBERS.slice(); now[59] = 'Member 60   07700 900 999'; now.splice(64, 1); // line 60 changed, line 65 removed
  fs.writeFileSync(W.members, now.join('\n') + '\n');
  fs.writeFileSync(W.flyer, '<!doctype html>\n<h1>Bake sale</h1>\n');
  fs.writeFileSync(W.pdf, '%PDF-1.4 invented\n');
  fs.writeFileSync(W.notes, 'Bring the cake tins.\n');
  fs.writeFileSync(W.vol, 'Ada\nBruno\n');
  for (const p of W.photos) fs.writeFileSync(p, png(4, 4));
  fs.writeFileSync(W.sign, 'Bake sale, Saturday 10 to 2\n');
  fs.writeFileSync(W.rota, ROTA);
  // old-rota.txt is made by Claude, then deleted: not written
  // old-poster.txt is made by Claude, then moved away by you: not written
  const base = (i) => ({ uuid: `m${i}`, timestamp: ts(i), cwd: W.chat, sessionId: SID });
  const write = (i, file, content) => [
    { ...base(i), type: 'assistant', message: { id: `msg_${i}`, role: 'assistant', content: [{ type: 'tool_use', id: `toolu_${i}`, name: 'Write', input: { file_path: file, content } }] } },
    { ...base(i + 1), type: 'user', toolUseResult: { type: 'create', filePath: file, content, structuredPatch: [] }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_${i}`, content: 'ok' }] } },
  ];
  const edit = (i, file, patch) => [
    { ...base(i), type: 'assistant', message: { id: `msg_${i}`, role: 'assistant', content: [{ type: 'tool_use', id: `toolu_${i}`, name: 'Edit', input: { file_path: file, old_string: 'a', new_string: 'b' } }] } },
    { ...base(i + 1), type: 'user', toolUseResult: { filePath: file, structuredPatch: patch }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_${i}`, content: 'ok' }] } },
  ];
  const you = (i, text) => ({ ...base(i), type: 'user', message: { role: 'user', content: text } });
  const said = (i, text) => ({ ...base(i), type: 'assistant', message: { id: `msg_${i}`, role: 'assistant', content: [{ type: 'text', text }] } });
  const recs = [
    you(0, 'Fix the phone number of member 60 and remove member 65.'),
    ...edit(2, W.members, [{ oldStart: 58, oldLines: 8, newStart: 58, newLines: 7, lines: [' ' + MEMBERS[57], ' ' + MEMBERS[58], '-' + MEMBERS[59], '+Member 60   07700 900 999', ' ' + MEMBERS[60], ' ' + MEMBERS[61], ' ' + MEMBERS[62], ' ' + MEMBERS[63], '-' + MEMBERS[64], ' ' + MEMBERS[65]] }]),
    said(4, 'I fixed member 60 and removed member 65.'),
    you(10, 'Make a flyer, a price list and a list of volunteers on my Desktop.'),
    ...write(12, W.flyer, '<!doctype html>\n<h1>Bake sale</h1>\n'),
    ...write(14, W.pdf, '%PDF-1.4 invented\n'),
    ...write(16, W.notes, 'Bring the cake tins.\n'),
    ...write(18, W.gone, 'An old poster.\n'),
    ...write(20, W.vol, 'Ada\nBruno\n'),
    said(22, 'The flyer is ready: `flyer.html`. There is no `poster-final.html` yet.'),
    you(30, 'Take photos of the stall layout.'),
    ...W.photos.flatMap((p, k) => write(32 + 2 * k, p, 'png')),
    said(50, 'Nine photos are in the folder.'),
    // one new and three changed, the review shot's reply
    you(60, 'Make a sign and tidy the lists.'),
    ...write(62, W.sign, 'Bake sale, Saturday 10 to 2\n'),
    ...edit(64, W.members, [{ oldStart: 1, oldLines: 3, newStart: 1, newLines: 4, lines: [' ' + MEMBERS[0], '-' + MEMBERS[1], '+Member 02   07700 900 202', '+Member 81   07700 900 181', ' ' + MEMBERS[2]] }]),
    ...edit(66, W.notes, [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-Bring the tins.', '+Bring the cake tins.'] }]),
    ...edit(68, W.vol, [{ oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, lines: ['-Ada', '-Bruno', '+Ada L.', '+Bruno B.', '+Chloe'] }]),
    said(70, 'The sign is ready, and the lists are tidy.'),
    // every kind under one reply, over 5 files: 1 new, 5 changed (one by a shell command, with no counts), 1 moved or
    // deleted, and 3 the shell changed past the list Claude Code names (bashEditDiff's moreFiles): 10 files, 7 lines
    you(80, 'Make a rota and tidy everything.'),
    ...write(82, W.rota, ROTA), // 30 lines: its diff is cut at 20
    ...edit(84, W.members, [{ oldStart: 3, oldLines: 1, newStart: 3, newLines: 1, lines: ['-' + MEMBERS[2], '+Member 03   07700 900 303'] }]),
    ...edit(86, W.notes, [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 2, lines: [' Bring the cake tins.', '+Bring a float.'] }]),
    ...edit(88, W.vol, [{ oldStart: 3, oldLines: 0, newStart: 3, newLines: 1, lines: ['+Dev'] }]),
    ...edit(90, W.sign, [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-Bake sale', '+Bake sale, Saturday 10 to 2'] }]),
    { ...base(92), type: 'assistant', message: { id: 'msg_92', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_92', name: 'Bash', input: { command: 'sh tidy.sh', description: 'Tidy the folder' } }] } },
    { ...base(93), type: 'user', toolUseResult: { stdout: '', stderr: '', interrupted: false, isImage: false, bashEditDiff: { files: [], changedFiles: [W.flyer], moreFiles: 3 } }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_92', content: '' }] } },
    ...write(94, W.oldRota, 'An old rota.\n'),
    said(96, 'The rota is ready, and everything is tidy.'),
  ];
  fs.writeFileSync(path.join(proj, `${SID}.jsonl`), recs.map(line).join(''));
  const b2 = (i) => ({ uuid: `o${i}`, timestamp: ts(i), cwd: W.chat, sessionId: OTHER });
  fs.writeFileSync(path.join(proj, `${OTHER}.jsonl`), [{ ...b2(0), type: 'user', message: { role: 'user', content: 'Hello.' } }, { ...b2(1), type: 'assistant', message: { id: 'msg_o1', role: 'assistant', content: [{ type: 'text', text: 'Hello.' }] } }].map(line).join(''));
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir, claudeDir] = process.argv.slice(2);
const W = where(claudeDir);
const c = await connect();
const { ev, check, until, key } = c;
const K = keyTable(key);
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await c.load(url + `#${SID.slice(0, 8)}`, `__plumie.current() === '${SID}'`);
const logText = () => fs.readFileSync(path.join(stateDir, 'backend.log'), 'utf8');
const LINE = (p) => `document.querySelector('#log .fx[data-file="${p}"]')`;
const lineOf = (p) => ev(`(() => { const l = ${LINE(p)}; if (!l) return null; const fn = l.querySelector('.fn'), fc = l.querySelector('.fc');
  return { name: fn?.textContent, link: fn?.tagName === 'BUTTON' && fn.dataset.fx === 'open', where: l.querySelector('.fw')?.textContent || '', counts: fc ? fc.textContent : '',
    gone: l.classList.contains('gone') ? l.querySelector('.gw').textContent : '', mark: !!l.querySelector('.fx-n > .ind'), hidden: l.hidden,
    buttons: [...l.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.dataset.fx === 'reveal' ? 'loupe:' + b.title : b.textContent),
    text: [...l.children].filter(e => !e.classList.contains('diff')).map(e => e.textContent).join(' ') }; })()`);

check('the chat shows its file lines', await until(`document.querySelectorAll('#log .ln.files').length === 5`), await ev(`document.querySelectorAll('#log .ln.files').length`));
// the backend looks at each file once: the one moved away reads gone
check('the moved file reads Moved or deleted once looked at', await until(`!!${LINE(W.gone)}?.classList.contains('gone')`, 5000));
check('the deleted file reads Moved or deleted once looked at', await until(`!!${LINE(W.oldRota)}?.classList.contains('gone')`, 5000));
const heads = await ev(`[...document.querySelectorAll('#log .ln.files')].map(b => b.querySelector('.name').textContent + b.querySelector('.name + .dim').textContent)`);
check('a heading per reply: how many files, each kind with its count', JSON.stringify(heads) === JSON.stringify(['1 file: changed', '5 files: 4 new, 1 moved or deleted', '9 files: new', '4 files: 1 new, 3 changed', '10 files: 1 new, 5 changed, 1 moved or deleted, 3 unnamed']), JSON.stringify(heads));
check('the kinds add up to the total', heads.every((h) => { const [, total, rest] = h.match(/^(\d+) files?: (.*)$/); const ns = rest.split(', ').map((w) => +w.split(' ')[0]); return ns.every(Number.isNaN) || ns.reduce((a, b) => a + b, 0) === +total; }), JSON.stringify(heads));

// folded by default, as Synopia's folded steps (decision 38): the heading and "(click to expand)", no file line on screen
const THEME = process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light';
const folds = () => ev(`[...document.querySelectorAll('#log .ln.files')].map(b => b.querySelector(':scope > details.fold')?.open ?? null)`);
const fz = await ev(`(() => { const bs = [...document.querySelectorAll('#log .ln.files')], step = document.querySelector('#log .ln.tool:not(.files) > details.fold > summary .hint');
  return { heads: bs.map(b => b.querySelector('summary')?.innerText.replace(/\\s+/g, ' ').trim()), lines: bs.reduce((n, b) => n + [...b.querySelectorAll('.fx[data-file]')].filter(l => l.firstElementChild.checkVisibility()).length, 0),
    hint: bs.every(b => { const h = b.querySelector('summary .hint'); return !!h && !!step && getComputedStyle(h).color === getComputedStyle(step).color && getComputedStyle(h).color !== getComputedStyle(b.querySelector('.name + .dim')).color; }),
    more: bs.some(b => b.querySelector('[data-fx="more"]') || /more file/.test(b.textContent)) }; })()`);
check('every list starts folded: the heading, then "(click to expand)"', JSON.stringify(await folds()) === '[false,false,false,false,false]' && fz.heads.every((h, i) => h === heads[i] + ' (click to expand)'), JSON.stringify(fz.heads));
check('no file line on screen, and no "and N more files" line', fz.lines === 0 && !fz.more, JSON.stringify(fz));
check('the hint is the steps\' "(click to expand)" grey, fainter than the heading', fz.hint, JSON.stringify(fz));
const flclip = await ev(`(() => { const b = document.querySelectorAll('#log .ln.files')[1]; b.scrollIntoView({ block: 'center' }); const r = b.closest('[data-key]').getBoundingClientRect();
  return { x: Math.max(0, r.left - 16), y: Math.max(0, r.top - 12), width: Math.min(700, r.width + 32), height: Math.min(860, r.height + 24) }; })()`);
await shot(c, path.join(stateDir, `made-folded-${THEME}.png`), flclip);
// a click opens all the lines at once, a redraw keeps them, a second click folds them; Enter and Space do the same
const PHOTOS = `document.querySelectorAll('#log .ln.files')[2]`;
const photos = () => ev(`${JSON.stringify(W.photos)}.map(p => document.querySelector('#log .fx[data-file="' + p + '"]').firstElementChild.checkVisibility())`);
const NONE = JSON.stringify(W.photos.map(() => false));
const pclip = await ev(`(() => { const b = ${PHOTOS}; b.scrollIntoView({ block: 'start' }); const r = b.getBoundingClientRect(); return { x: Math.max(0, r.left - 16), y: Math.max(0, r.top - 12), width: Math.min(640, r.width + 32), height: 0 }; })()`);
const pshot = async (n) => shot(c, path.join(stateDir, `made-photos-${n}-${THEME}.png`), { ...pclip, height: await ev(`${PHOTOS}.getBoundingClientRect().height + 24`) });
await pshot('closed');
await ev(`${PHOTOS}.querySelector('summary').setAttribute('id', 'sum-photos')`);
await clickOn(c, '#sum-photos');
check('a click on the heading shows all 9 photos, the hint gone', (await photos()).every(Boolean) && await ev(`getComputedStyle(${PHOTOS}.querySelector('summary .hint')).display === 'none'`), JSON.stringify(await photos()));
await sleep(100);
await pshot('open');
await ev(`__plumie.render('log')`);
check('a redraw keeps them open', (await photos()).every(Boolean));
await ev(`${PHOTOS}.querySelector('summary').setAttribute('id', 'sum-photos')`); // the redraw may draw a new heading
await clickOn(c, '#sum-photos');
check('a second click folds them back', JSON.stringify(await photos()) === NONE, JSON.stringify(await photos()));
/* K.enter sends no text, and a summary activates on Enter's "\r" keypress: send the key with its text, as a keyboard does */
await ev(`${PHOTOS}.querySelector('summary').focus()`);
const EN = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
await c.cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...EN, text: '\r' }); await c.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...EN });
check('Enter on the focused heading opens the list', await until(`${PHOTOS}.querySelector('summary') === document.activeElement && ${JSON.stringify(W.photos)}.every(p => document.querySelector('#log .fx[data-file="' + p + '"]').firstElementChild.checkVisibility())`, 2000));
await K.space();
check('Space on it folds it back', await until(`${JSON.stringify(W.photos)}.every(p => !document.querySelector('#log .fx[data-file="' + p + '"]').firstElementChild.checkVisibility())`, 2000));
// the rest of the checks read the lines: open every list
await ev(`document.querySelectorAll('#log .ln.files > details.fold:not([open]) > summary').forEach(s => s.click())`);
check('every list opens', JSON.stringify(await folds()) === '[true,true,true,true,true]', JSON.stringify(await folds()));
const fl = await lineOf(W.flyer);
check('a new page: its name a link, then "new", then the loupe, on one line', fl && fl.name === 'flyer.html' && fl.link && fl.counts === 'new' && fl.buttons.join(',') === 'flyer.html,new,loupe:Show in Finder' && !fl.mark
  && await ev(`(() => { const l = ${LINE(W.flyer)}, ys = [l.querySelector('.fn'), l.querySelector('.fc'), l.querySelector('.fx-find')].map(e => e.getBoundingClientRect()); return ys.every(r => r.top < ys[0].bottom && r.bottom > ys[0].top); })()`), JSON.stringify(fl));
const pdf = await lineOf(W.pdf), vol = await lineOf(W.vol), mem = await lineOf(W.members);
check('a file outside the chat\'s folder says where: "in Desktop", never a path', vol?.where === 'in Desktop' && vol.name === 'volunteers.txt', JSON.stringify(vol));
check('a changed file reads its line counts, +1 −2', mem?.counts === '+1 −2' && mem.link && !mem.mark, JSON.stringify(mem));
const words = [fl, pdf, vol, mem].map((l) => l.text).join(' | ');
check('no kind word, no Ready for you, Done reading, Copy file or Open (2026-12-04)', !/\b(Page|Text|Document|Image)\b|Ready for you|Done reading|Copy file|\bOpen\b/.test(words), words);
check('the counts line up in one column', await ev(`new Set(${JSON.stringify([W.flyer, W.pdf, W.notes, W.vol])}.map(p => Math.round(document.querySelector('#log .fx[data-file="' + p + '"] .fc').getBoundingClientRect().left))).size === 1`));
check('the loupe has a 1px line icon and is reached by Tab', await ev(`(() => { const b = document.querySelector('#log .fx[data-file="${W.flyer}"] .fx-find'), s = b.querySelector('svg'); return b.tabIndex === 0 && !b.disabled && s.getAttribute('stroke-width') === '1' && b.getAttribute('aria-label') === 'Show in Finder'; })()`));
check('each line\'s guide is the transcript\'s drawn corner (.lcorner, R5.6): equal 1px arms', await ev(`[...document.querySelectorAll('#log .fx[data-file]:not([hidden])')].every(l => { const g = l.firstElementChild, r = g.getBoundingClientRect(), s = getComputedStyle(g);
  return g.classList.contains('lcorner') && r.width === r.height && r.width > 0 && s.borderLeftWidth === '1px' && s.borderBottomWidth === '1px' && s.borderLeftColor === s.borderBottomColor; })`));
check('the name starts right after the guide\'s 3ch column, as a step\'s result does (.res): no column gap', await ev(`[...document.querySelectorAll('#log .fx[data-file]:not([hidden])')].every(l => { const fxs = l.closest('.fxs'), col = parseFloat(getComputedStyle(fxs).gridTemplateColumns);
  return getComputedStyle(fxs).columnGap === '0px' && Math.abs(l.querySelector('.fx-n').getBoundingClientRect().left - fxs.getBoundingClientRect().left - col) < 1; })`));
const gone = await lineOf(W.gone);
check('a gone file: grey, the dashed square, "Moved or deleted", no link and no loupe', gone && gone.gone === 'Moved or deleted' && gone.mark && !gone.link && gone.buttons.length === 0 && await ev(`!!${LINE(W.gone)}.querySelector('.ind svg rect[stroke-dasharray]')`), JSON.stringify(gone));
check('the sidebar row has no line for the files', await ev(`!document.querySelector('#groups .row[data-id="${SID}"] [data-line="review"]') && !/Ready for you/.test(document.getElementById('groups').textContent)`));
await shot(c, path.join(stateDir, 'made-lines.png'));
// the reply with one new and three changed files, on its own (made-reply-<theme>.png)
const last = await ev(`(() => { const b = document.querySelectorAll('#log .ln.files')[3]; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect();
  return { x: Math.max(0, r.left - 16), y: Math.max(0, r.top - 12), width: Math.min(640, r.width + 32), height: r.height + 24, counts: [...b.querySelectorAll('.fx[data-file] .fc')].map(e => e.textContent) }; })()`);
check('the last reply: 1 new and 3 changed, with their counts', JSON.stringify(last.counts) === JSON.stringify(['new', '+2 −1', '+1 −1', '+3 −2']), JSON.stringify(last.counts));
await shot(c, path.join(stateDir, `made-reply-${process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light'}.png`), { x: last.x, y: last.y, width: last.width, height: last.height });

// every kind under one reply: folded, then each line saying what it is once open, no overflow line
const KINDS = `document.querySelectorAll('#log .ln.files')[4]`;
const kinds = () => ev(`(() => { const b = ${KINDS}; return { lines: [...b.querySelectorAll('.fx[data-file]')].map(l => ({ name: l.querySelector('.fn').textContent, what: (l.querySelector('.fc') || l.querySelector('.gw')).textContent,
  link: !!l.querySelector('[data-fx="open"]'), loupe: !!l.querySelector('[data-fx="reveal"]'), shown: l.firstElementChild.checkVisibility() })), other: b.querySelectorAll('.fx:not([data-file])').length,
  text: b.textContent }; })()`);
const kfold = () => ev(`${KINDS}.querySelector('summary').click()`);
await kfold();
const kclip = () => ev(`(() => { const b = ${KINDS}; b.scrollIntoView({ block: 'start' }); const r = b.getBoundingClientRect(); return { x: Math.max(0, r.left - 16), y: Math.max(0, r.top - 12), width: Math.min(640, r.width + 32), height: r.height + 24 }; })()`);
await shot(c, path.join(stateDir, `made-kinds-closed-${THEME}.png`), await kclip());
check('folded, 10 files show no line', (await kinds()).lines.every(l => !l.shown));
await kfold();
const k0 = await kinds();
await sleep(100);
await shot(c, path.join(stateDir, `made-kinds-open-${THEME}.png`), await kclip());
check('10 files, 7 lines: open, every line shows, and no overflow line', k0.lines.length === 7 && k0.lines.every(l => l.shown) && k0.other === 0 && !/more file/.test(k0.text), JSON.stringify(k0));
check('each line says what it is: new, its counts, changed with no counts (a shell edit), Moved or deleted', JSON.stringify(k0.lines.map(l => l.what)) === JSON.stringify(['new', '+1 −1', '+1 −0', '+1 −0', '+1 −1', 'changed', 'Moved or deleted']), JSON.stringify(k0.lines.map(l => l.what)));
check('a deleted file has no link and no loupe; the others have both', k0.lines.every(l => l.what === 'Moved or deleted' ? !l.link && !l.loupe : l.link && l.loupe), JSON.stringify(k0.lines));
check('the heading\'s unnamed files say why in a tooltip', /didn't name/.test(await ev(`${KINDS}.querySelector('.name + .dim').title`)));

// the counts toggle the diff in place, as an edit step's (R5.6, R5.9; the author, 2026-12-04: "where are my diffs in
// Plumie? I see the numbers but can't expand diff"); the name still opens the file
const TOGGLE = (p, b = KINDS) => `${b}.querySelector('.fx[data-file="${p}"] [data-fx="diff"]')`;
const dv = (p, b = KINDS) => ev(`(() => { const t = ${TOGGLE(p, b)}, v = t.closest('.fx').querySelector('.fx-dv'); return { expanded: t.getAttribute('aria-expanded'), title: t.title,
  rows: v ? v.querySelectorAll('.diff .dl').length : -1, add: v ? v.querySelectorAll('.diff .dl.a').length : 0, del: v ? v.querySelectorAll('.diff .dl.d').length : 0, all: v?.querySelector('[data-fx="all"]')?.textContent || '',
  wide: v ? v.querySelector('.diff').getBoundingClientRect().width > 400 : false, preview: !!document.querySelector('#preview:not([hidden])') }; })()`);
check('the counts say what a click does: Show changes', (await dv(W.rota)).title === 'Show changes' && (await dv(W.rota)).rows === -1);
await ev(`${TOGGLE(W.rota)}.setAttribute('id', 'dv-rota')`);
await clickOn(c, '#dv-rota');
const d1 = await dv(W.rota);
check('a click on a new file\'s "new" shows its content in place, cut at 20 lines, with "Show all 30 lines"', d1.expanded === 'true' && d1.title === 'Hide changes' && d1.rows === 20 && d1.add === 20 && d1.all === 'Show all 30 lines' && d1.wide && !d1.preview, JSON.stringify(d1));
// the diff shown, cut, under the block's heading (made-diff-<theme>.png)
const dclip = await ev(`(() => { const b = ${KINDS}; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect();
  return { x: Math.max(0, r.left - 16), y: Math.max(0, r.top - 12), width: 700, height: Math.min(860, r.height + 24) }; })()`);
await sleep(100);
await shot(c, path.join(stateDir, `made-diff-${process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light'}.png`), dclip);
await ev(`${KINDS}.querySelector('.fx[data-file="${W.rota}"] [data-fx="all"]').setAttribute('id', 'dv-all')`);
await clickOn(c, '#dv-all');
const d2 = await dv(W.rota);
check('Show all shows the 30 lines and goes', d2.rows === 30 && !d2.all, JSON.stringify(d2));
await ev(`__plumie.render('log')`);
check('a redraw keeps it open, whole', (await dv(W.rota)).rows === 30);
await kfold(); await kfold();
check('folding its list and opening it again keeps it open', (await dv(W.rota)).rows === 30 && await ev(`${KINDS}.querySelector(':scope > details').open`));
await ev(`${TOGGLE(W.rota)}.setAttribute('id', 'dv-rota')`);
await clickOn(c, '#dv-rota');
const d3 = await dv(W.rota);
check('a second click closes it', d3.rows === -1 && d3.expanded === 'false' && d3.title === 'Show changes', JSON.stringify(d3));
const FIRSTB = `document.querySelectorAll('#log .ln.files')[0]`;
await ev(`${TOGGLE(W.members, FIRSTB)}.setAttribute('id', 'dv-mem')`);
await clickOn(c, '#dv-mem');
const d4 = await dv(W.members, FIRSTB);
check('a changed file\'s +1 −2 shows its diff in place: 1 added, 2 removed, the lines around, no Show all', d4.rows === 10 && d4.add === 1 && d4.del === 2 && !d4.all && !d4.preview, JSON.stringify(d4));
await ev(`${TOGGLE(W.members, FIRSTB)}.setAttribute('id', 'dv-mem')`);
await clickOn(c, '#dv-mem');
check('and a second click closes it', (await dv(W.members, FIRSTB)).rows === -1);

// the loupe shows the file in Finder
await ev('__plumie.spy()');
await clickOn(c, `#log .fx[data-file="${W.vol}"] [data-fx="reveal"]`);
check('the loupe sends open with reveal', await until(`__plumie.sent('open').some(m => m.path === ${JSON.stringify(W.vol)} && m.reveal === true)`));
await sleep(400);
check('the backend reveals it', / open how=reveal dry=true/.test(logText()));

// the name opens by kind, and sends no fileRead (2026-12-04: nothing to clear)
await clickOn(c, `#log .fx[data-file="${W.flyer}"] [data-fx="open"]`);
check('a page\'s name sends open (the browser), no preview', await until(`__plumie.sent('open').some(m => m.path === ${JSON.stringify(W.flyer)} && !m.reveal)`) && !(await ev(`__plumie.preview().shown || __plumie.sent('preview').length > 0`)));
await clickOn(c, `#log .fx[data-file="${W.pdf}"] [data-fx="open"]`);
check('a document\'s name sends open (its usual app)', await until(`__plumie.sent('open').some(m => m.path === ${JSON.stringify(W.pdf)})`) && !(await ev(`__plumie.preview().shown`)));
await clickOn(c, `#log .fx[data-file="${W.notes}"] [data-fx="open"]`);
check('a text file\'s name shows the preview, with Open in app and Close', await until(`__plumie.preview().shown && __plumie.preview().path === ${JSON.stringify(W.notes)}`) && (await ev(`!document.getElementById('pv-open').hidden && !document.getElementById('pv-close').hidden`)));
check('a new file\'s preview has no change note and no Details', await ev(`document.getElementById('pv-note').hidden && document.getElementById('pv-details').hidden`));
check('nothing sent fileRead', (await ev(`__plumie.sent('fileRead').length`)) === 0);
await clickOn(c, '#pv-close');

// a changed file: the file as it is now, the changed lines marked, the comparison under Details
await clickOn(c, `#log .fx[data-file="${W.members}"] [data-fx="open"]`);
check('the changed file\'s name shows the preview', await until(`__plumie.preview().shown && __plumie.preview().path === ${JSON.stringify(W.members)}`));
const note = await ev(`document.getElementById('pv-note').hidden ? '' : document.getElementById('pv-said').textContent`);
check('"Claude changed 2 lines in this file."', note === 'Claude changed 2 lines in this file.', note);
check('the file as it is now: 79 lines, the changed line and the removal marked', await ev(`document.querySelectorAll('#pv-lines .pl').length === 79 && document.querySelector('#pv-lines .pl:nth-child(60)').classList.contains('chg') && document.querySelector('#pv-lines .pl:nth-child(65)').classList.contains('cut')`));
check('it opens at the first change', await ev(`(() => { const c = document.getElementById('pv-code'), r = document.querySelector('#pv-lines .pl:nth-child(60)').getBoundingClientRect(), b = c.getBoundingClientRect(); return c.scrollTop > 0 && r.top >= b.top && r.bottom <= b.bottom; })()`));
await shot(c, path.join(stateDir, 'made-changed.png'));
await clickOn(c, '#pv-details');
check('Details shows the line-by-line comparison in place of the file', await ev(`!document.getElementById('pv-diff').hidden && document.getElementById('pv-code').hidden && document.querySelectorAll('#pv-diff .dl.a').length === 1 && document.querySelectorAll('#pv-diff .dl.d').length === 2 && document.getElementById('pv-details').textContent === 'Hide details'`));
await shot(c, path.join(stateDir, 'made-details.png'));
await clickOn(c, '#pv-details');
check('Hide details goes back to the file', await ev(`document.getElementById('pv-diff').hidden && !document.getElementById('pv-code').hidden && document.getElementById('pv-details').textContent === 'Details'`));
await clickOn(c, '#pv-close');
check('Close closes it', !(await ev(`__plumie.preview().shown`)));

// a file name in Claude's text: a link on a plain click; one that isn't there stays plain
const code = (t) => `[...document.querySelectorAll('#log .md code')].find(e => e.textContent === ${JSON.stringify(t)})`;
check('the file name Claude wrote is a link', await until(`${code('flyer.html')}?.classList.contains('path-ok')`) && await ev(`getComputedStyle(${code('flyer.html')}).textDecorationLine === 'underline'`));
check('a name that isn\'t there stays plain text', await ev(`!${code('poster-final.html')}.classList.contains('path-ok') && getComputedStyle(${code('poster-final.html')}).textDecorationLine !== 'underline'`));
await ev('__plumie.spy()');
await clickOn(c, `#log .md code.path-ok`);
check('a plain click on it opens it as Open does', await until(`__plumie.sent('open').some(m => m.path === ${JSON.stringify(W.flyer)})`));
check('no ⌘ machinery is left: holding ⌘ changes nothing', await ev(`(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', metaKey: true })); const held = document.documentElement.classList.contains('cmd-held'); window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Meta' })); return !held; })()`));

// put back: the line opens again once the chat is shown again; the lists kept open or folded as they were
fs.writeFileSync(W.gone, 'An old poster.\n');
await ev(`document.querySelectorAll('#log .ln.files')[1].querySelector('summary').click()`); // fold the second
await clickOn(c, `#groups .row[data-id="${OTHER}"]`);
await until(`__plumie.current() === '${OTHER}'`);
await clickOn(c, `#groups .row[data-id="${SID}"]`);
check('back in the chat, each list is open or folded as it was left', await until(`__plumie.current() === '${SID}' && JSON.stringify([...document.querySelectorAll('#log .ln.files')].map(b => b.querySelector(':scope > details.fold')?.open)) === '[true,false,true,true,true]'`, 5000), JSON.stringify(await folds()));
check('a file put back has its link and loupe again once the chat shows', await until(`(() => { const l = ${LINE(W.gone)}; return !!l && !l.classList.contains('gone') && !!l.querySelector('[data-fx="open"]') && !!l.querySelector('[data-fx="reveal"]'); })()`, 5000));
c.print();
c.close();
