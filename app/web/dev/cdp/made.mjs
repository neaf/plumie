// The files Claude made, under the reply that made them (Plumie P5.2 to P5.7, prototype/plumie/files-storyboard.html),
// on a generated chat whose folder and files are real (invented content, never committed). The backend runs with
// --dry-run, so `open` only logs its branch.
// usage: node made.mjs make <claude-dir>   writes the chats and their files (run.sh does this first)
//        node made.mjs <url> <state-dir> <claude-dir>
// Checks: the heading and one line per file as Synopia's Files changed row (2026-12-04): the name a link, "in
// Desktop" outside the chat's folder, "new" or +N −M in one column, the loupe (Show in Finder, reachable by Tab)
// always drawn; no kind word, no Ready for you, Done reading, Copy file or Open, and no sidebar line for them; the
// name opens by kind (a page and a document to `open`, a text file to the preview); a changed file's preview with
// "Claude changed N lines", at its first change, Details and Hide details; the first 5 lines and "Show N more"; a
// gone file grey with no link, back once put back and the chat shown again; a file name in Claude's text opens on a
// plain click.
import fs from 'node:fs';
import path from 'node:path';
import { shot, png, clickOn, line } from './helpers.mjs';

const SID = 'f1f1f1f1-0000-4000-8000-0000000000f1', OTHER = 'f2f2f2f2-0000-4000-8000-0000000000f2';
const ts = (i) => new Date(Date.UTC(2026, 11, 1, 9, 40, i)).toISOString();
const where = (dir) => {
  const chat = path.join(dir, 'Plumie', '2026-12-01 09.40'), desk = path.join(dir, 'Desktop');
  const f = (n) => path.join(chat, n);
  return { chat, desk, members: f('members.txt'), flyer: f('flyer.html'), pdf: f('price-list.pdf'), notes: f('notes.txt'), gone: f('old-poster.txt'), vol: path.join(desk, 'volunteers.txt'),
    sign: f('stall-sign.txt'), photos: Array.from({ length: 7 }, (_, i) => f(`stall-photo-0${i + 1}.png`)) };
};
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
    said(50, 'Seven photos are in the folder.'),
    // one new and three changed, the review shot's reply
    you(60, 'Make a sign and tidy the lists.'),
    ...write(62, W.sign, 'Bake sale, Saturday 10 to 2\n'),
    ...edit(64, W.members, [{ oldStart: 1, oldLines: 3, newStart: 1, newLines: 4, lines: [' ' + MEMBERS[0], '-' + MEMBERS[1], '+Member 02   07700 900 202', '+Member 81   07700 900 181', ' ' + MEMBERS[2]] }]),
    ...edit(66, W.notes, [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-Bring the tins.', '+Bring the cake tins.'] }]),
    ...edit(68, W.vol, [{ oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, lines: ['-Ada', '-Bruno', '+Ada L.', '+Bruno B.', '+Chloe'] }]),
    said(70, 'The sign is ready, and the lists are tidy.'),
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
const { ev, check, until } = c;
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await c.load(url + `#${SID.slice(0, 8)}`, `__plumie.current() === '${SID}'`);
const logText = () => fs.readFileSync(path.join(stateDir, 'backend.log'), 'utf8');
const LINE = (p) => `document.querySelector('#log .fx[data-file="${p}"]')`;
const lineOf = (p) => ev(`(() => { const l = ${LINE(p)}; if (!l) return null; const fn = l.querySelector('.fn'), fc = l.querySelector('.fc');
  return { name: fn?.textContent, link: fn?.tagName === 'BUTTON' && fn.dataset.fx === 'open', where: l.querySelector('.fw')?.textContent || '', counts: fc ? fc.textContent : '',
    gone: l.classList.contains('gone') ? l.querySelector('.gw').textContent : '', mark: !!l.querySelector('.fx-n > .ind'), hidden: l.hidden,
    buttons: [...l.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.dataset.fx === 'reveal' ? 'loupe:' + b.title : b.textContent),
    text: [...l.children].filter(e => !e.classList.contains('diff')).map(e => e.textContent).join(' ') }; })()`);

check('the chat shows its file lines', await until(`document.querySelectorAll('#log .ln.files').length === 4`), await ev(`document.querySelectorAll('#log .ln.files').length`));
// the backend looks at each file once: the one moved away reads gone
check('the moved file reads Moved or deleted once looked at', await until(`!!${LINE(W.gone)}?.classList.contains('gone')`, 5000));
const heads = await ev(`[...document.querySelectorAll('#log .ln.files')].map(b => b.querySelector('.name').textContent + ' ' + b.querySelector('.name + .dim').textContent)`);
check('a heading per reply: how many files, new or changed', JSON.stringify(heads) === JSON.stringify(['1 file changed', '5 files new', '7 files new', '4 files 1 new, 3 changed']), JSON.stringify(heads));
const fl = await lineOf(W.flyer);
check('a new page: its name a link, then "new", then the loupe, on one line', fl && fl.name === 'flyer.html' && fl.link && fl.counts === 'new' && fl.buttons.join(',') === 'flyer.html,loupe:Show in Finder' && !fl.mark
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
const gone = await lineOf(W.gone);
check('a gone file: grey, the dashed square, "Moved or deleted", no link and no loupe', gone && gone.gone === 'Moved or deleted' && gone.mark && !gone.link && gone.buttons.length === 0 && await ev(`!!${LINE(W.gone)}.querySelector('.ind svg rect[stroke-dasharray]')`), JSON.stringify(gone));
check('the sidebar row has no line for the files', await ev(`!document.querySelector('#groups .row[data-id="${SID}"] [data-line="review"]') && !/Ready for you/.test(document.getElementById('groups').textContent)`));
await shot(c, path.join(stateDir, 'made-lines.png'));
// the reply with one new and three changed files, on its own (made-reply-<theme>.png)
const last = await ev(`(() => { const b = [...document.querySelectorAll('#log .ln.files')].pop(); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect();
  return { x: Math.max(0, r.left - 16), y: Math.max(0, r.top - 12), width: Math.min(640, r.width + 32), height: r.height + 24, counts: [...b.querySelectorAll('.fx[data-file] .fc')].map(e => e.textContent) }; })()`);
check('the last reply: 1 new and 3 changed, with their counts', JSON.stringify(last.counts) === JSON.stringify(['new', '+2 −1', '+1 −1', '+3 −2']), JSON.stringify(last.counts));
await shot(c, path.join(stateDir, `made-reply-${process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light'}.png`), { x: last.x, y: last.y, width: last.width, height: last.height });

// the first 5, then Show N more
const photos = () => ev(`${JSON.stringify(W.photos)}.map(p => !document.querySelector('#log .fx[data-file="' + p + '"]').hidden)`);
check('7 photos: the first 5 show', JSON.stringify(await photos()) === JSON.stringify([true, true, true, true, true, false, false]), JSON.stringify(await photos()));
check('then "Show 2 more"', (await ev(`document.querySelector('#log [data-fx="more"]')?.textContent`)) === 'Show 2 more');
await clickOn(c, '#log [data-fx="more"]');
check('Show 2 more shows the other 2 and goes', (await photos()).every(Boolean) && !(await ev(`!!document.querySelector('#log [data-fx="more"]')`)));
await ev(`__plumie.render('log')`);
check('a redraw keeps them shown', (await photos()).every(Boolean));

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

// put back: the line opens again once the chat is shown again
fs.writeFileSync(W.gone, 'An old poster.\n');
await clickOn(c, `#groups .row[data-id="${OTHER}"]`);
await until(`__plumie.current() === '${OTHER}'`);
await clickOn(c, `#groups .row[data-id="${SID}"]`);
check('a file put back has its link and loupe again once the chat shows', await until(`(() => { const l = ${LINE(W.gone)}; return !!l && !l.classList.contains('gone') && !!l.querySelector('[data-fx="open"]') && !!l.querySelector('[data-fx="reveal"]'); })()`, 5000));
c.print();
c.close();
