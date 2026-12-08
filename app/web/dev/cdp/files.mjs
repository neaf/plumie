// The files a turn changed, with a Bash command's edits (bashEditDiff, R5.9), as Plumie's file lines (P5.2) on the
// fixture tree's tools session, whose invented home isn't on this Mac: every file there reads gone (P5.7). The lines,
// their links, counts and loupes on real files are the `made` check's.
// usage: node files.mjs <url> <state-dir>
// Checks: the lines start folded, a file edited by a tool and by the shell shows once, the 2 files past the CLI's list as "2 unnamed" in the heading (no line of their own), the total,
// the files gone with no buttons, and the Bash step stays a "Bash(…)" line. An expanded Edit or Write step shows its
// diff in the same markup as a file line's (its hidden diff, the preview's Details), +N −M on its line, a long one cut
// at 20 lines with "Show all", from a closed group too; a failed edit shows its error and no diff; a subagent's edit
// has no line numbers. A git merge and its abort (reverse diffs, a bare file in both) leave no file; only a real
// change stays (2026-11-27).
// Writes files-changed.png and files-edit-step-<theme>.png.
import path from 'node:path';
import { shot } from './helpers.mjs';
import { connect, sleep } from './cdp.mjs';

const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check, until } = c;
await c.load(url + '#11111111', `__plumie.current()?.startsWith('11111111')`);
check('the files block shows', await until(`!!document.querySelector('.ln.files')`));
check('the file lines start folded under the heading (P5.2, decision 38)', await ev(`(() => { const d = document.querySelector('.ln.files > details.fold'); return !!d && !d.open; })()`));
const names = () => ev(`[...document.querySelectorAll('.ln.files .fx[data-file] .fn')].map(n => n.textContent)`);
const rows = await names();
check('notes.md once, edited by a tool and by the shell', rows.filter((r) => r === 'notes.md').length === 1, JSON.stringify(rows));
check('a path inside the chat\'s folder shows from there', rows.includes('scripts/tidy.sh') && rows.includes('.tidy-stamp'), JSON.stringify(rows));
check('the 2 files past the CLI\'s list: "2 unnamed" in the heading, no line', await until(`/, 2 unnamed$/.test(document.querySelector('.ln.files .name + .dim').textContent)`) && await ev(`!document.querySelector('.ln.files .fx:not([data-file])') && !/more file/.test(document.querySelector('.ln.files').textContent)`), await ev(`document.querySelector('.ln.files .name + .dim').textContent`));
check('the total counts the more files', /^7 files$/.test(await ev(`document.querySelector('.ln.files .name').textContent`)));
check('files not on this Mac read Moved or deleted, with no buttons (P5.7)', await until(`[...document.querySelectorAll('.ln.files .fx[data-file]')].every(l => l.classList.contains('gone') && !l.querySelector('button'))`, 5000));
check('the Bash step is a step line, Bash(…), not a run row (R5.6, 2026-11-26)', await ev(`!document.querySelector('#log .runrow') && [...document.querySelectorAll('#log details.step > summary')].some(r => r.textContent.includes('Bash(Reword the second idea and add the tidy script)'))`));
const diff = await ev(`document.querySelector('.ln.files .fx[data-file$="/notes.md"] .diff')?.textContent || ''`);
check('the notes.md line carries both changes for Details', diff.includes('the first idea') && diff.includes('a second, better idea') && diff.includes('next edit'), diff.slice(0, 200));
await ev(`(() => { const f = document.querySelector('.ln.files'); f.querySelector('summary').click(); f.scrollIntoView({ block: 'start' }); })()`);
await sleep(200);
const clip = await ev(`(() => { const r = document.querySelector('.ln.files').getBoundingClientRect(); return { x: Math.max(0, r.left - 20), y: Math.max(0, r.top - 10), width: Math.min(900, r.width + 40), height: Math.min(700, r.height + 20), scale: 1 }; })()`);
await shot(c, path.join(stateDir, 'files-changed.png'), clip);

// An expanded Edit or Write step shows its diff (R5.6, 2026-11-25): the file line's markup, +N −M on its line.
const STEP = (id) => `document.querySelector('details.step[data-step="${id}"]')`;
const openStep = async (id) => { await ev(`(() => { const d = ${STEP(id)}, f = d.closest('details.fold'); if (f) f.open = true; d.querySelector('summary').click(); })()`); return until(`${STEP(id)}.open`); };
// it sits in a collapsed group ("Edited 1 file, wrote 2 files"): the group opens to its steps, then the step to its diff
const grp = await ev(`(() => { const f = ${STEP('toolu_edit1')}?.closest('details.fold'); return !!f && !f.open && f.querySelector('summary').textContent; })()`);
check('the Edit sits in a closed group', typeof grp === 'string' && /edited 1 file/i.test(grp), JSON.stringify(grp));
check('the Edit step expands from its group', await openStep('toolu_edit1'));
const ed = await ev(`(() => { const d = ${STEP('toolu_edit1')}, b = d.querySelector('.step-out .diff'), f = document.querySelector('.ln.files .fx[data-file$="/notes.md"] .diff');
  const rows = e => [...e.children].map(x => x.outerHTML), fr = rows(f), cut = fr.findIndex(h => h.includes('next edit'));
  const sg = d.querySelector('summary .dc');
  return b && { same: JSON.stringify(rows(b)) === JSON.stringify(fr.slice(0, cut)), cls: b.className, out: !!d.querySelector('.step-out .out'), counts: sg?.textContent,
    colors: getComputedStyle(sg.querySelector('.add')).color === getComputedStyle(b.querySelector('.dl.a .sg')).color && getComputedStyle(sg.querySelector('.del')).color === getComputedStyle(b.querySelector('.dl.d .sg')).color,
    border: getComputedStyle(b).borderTopWidth }; })()`);
check('the expanded Edit shows the diff in the file line\'s markup', !!ed && ed.same && ed.cls === 'diff' && !ed.out && ed.border === '1px', JSON.stringify(ed));
check('its line shows +2 −1 in the diff\'s colours', !!ed && ed.counts === '+2 −1' && ed.colors, JSON.stringify(ed));
check('the Edit step closes', await ev(`(() => { ${STEP('toolu_edit1')}.querySelector('summary').click(); return !${STEP('toolu_edit1')}.open; })()`));
// big.md, a Write of a long made-up file, in the same group
check('the long Write expands', await openStep('toolu_write2'));
const big = () => ev(`(() => { const d = ${STEP('toolu_write2')}; return { rows: d.querySelectorAll('.step-out .diff .dl').length, more: d.querySelector('.step-out [data-full]')?.textContent || '', counts: d.querySelector('summary .dc')?.textContent || '' }; })()`);
const b1 = await big();
check('a long diff shows 20 lines and "Show all N lines"', b1.rows === 20 && /^Show all \d+ lines$/.test(b1.more) && +b1.more.match(/\d+/)[0] > 20, JSON.stringify(b1));
check('the group row shows the counts', /^\+\d+ −0$/.test(b1.counts), JSON.stringify(b1));
await ev(`${STEP('toolu_write2')}.querySelector('[data-full]').click()`);
check('show all opens the whole diff in place', await until(`(() => { const d = ${STEP('toolu_write2')}; return d.open && d.querySelectorAll('.step-out .diff .dl').length === ${+(b1.more.match(/\d+/) || [0])[0]} && !d.querySelector('[data-full]'); })()`));
await ev(`${STEP('toolu_edit1')}.querySelector('summary').click()`);
await ev(`${STEP('toolu_edit1')}.closest('.ln').scrollIntoView({ block: 'start' })`);
await sleep(200);
const eclip = await ev(`(() => { const r = ${STEP('toolu_edit1')}.closest('.ln').getBoundingClientRect(); return { x: Math.max(0, r.left - 20), y: Math.max(0, r.top - 10), width: Math.min(900, r.width + 40), height: Math.min(700, r.height + 20), scale: 1 }; })()`);
await shot(c, path.join(stateDir, `files-edit-step-${process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light'}.png`), eclip);
// a failed edit (invented): its error as today, no diff, no counts
await ev(`(() => { const s = __plumie.cur(); __plumie.inject({ t: 'items', sid: s.id, agent: null, upsert: [{ id: 'toolu_editfail', k: 'tool', ts: '2026-11-20T10:09:00.000Z', name: 'Edit', verb: 'Edited', obj: 'notes.md', state: 'failed', out: { text: 'String to replace not found in file.', lines: 1, cut: false } }], total: s.total + 1 }); })()`);
check('the failed Edit shows', await until(`!!${STEP('toolu_editfail')}`));
await openStep('toolu_editfail');
const fe = await ev(`(() => { const d = ${STEP('toolu_editfail')}; return { open: d.open, diff: !!d.querySelector('.diff'), counts: !!d.querySelector('.dc'), text: d.querySelector('.step-out').innerText }; })()`);
check('a failed edit shows its error and no diff', fe.open && !fe.diff && !fe.counts && fe.text.includes('String to replace not found'), JSON.stringify(fe));

// A fork's edits in a sibling folder outside the session's cwd, whose records have no toolUseResult (an
// SDK-driven subagent, docs/Claude Code transcripts.md "Quirk: a subagent's edits have no structuredPatch"):
// they show as its file lines, and the diff has no line numbers.
await ev(`document.querySelector('.row[data-id^="44444444"]').click()`);
check('the fork is listed', await until(`__plumie.current()?.startsWith('44444444') && !!document.querySelector('#conv [data-agent="aaaa0003"]')`));
await ev(`document.querySelector('#conv [data-agent="aaaa0003"]').click()`);
check('the fork view has its file lines', await until(`__plumie.view() === 'aaaa0003' && !!document.querySelector('.ln.files')`));
const fnames = await names();
check('the Edit outside cwd and the Write are listed', fnames.includes('approach.ts') && fnames.includes('NOTES.md'), JSON.stringify(fnames));
check('the Write from its input is not new (whether it made the file isn\'t recorded)', /changed/.test(await ev(`document.querySelector('.ln.files .name + .dim').textContent`)));
const fd = await ev(`(() => { const d = document.querySelector('.ln.files .fx[data-file$="/approach.ts"] .diff'); return d ? { text: d.textContent, rows: d.querySelectorAll('.dl').length, nos: [...d.querySelectorAll('.dl .no')].map(n => n.textContent).join('') } : null; })()`);
check('its diff has its rows and no line numbers', !!fd && fd.rows === 4 && fd.nos === '' && fd.text.includes('Math.min(...list)') && fd.text.includes('list.sort()[0]'), JSON.stringify(fd)?.slice(0, 200));
const subId = await ev(`[...document.querySelectorAll('details.step[data-step]')].find(d => /^Edit\\(.*approach\\.ts/.test(d.querySelector('summary').textContent.trim()))?.dataset.step || ''`);
check('the subagent Edit step expands', !!subId && await openStep(subId), subId);
const sd = subId && await ev(`(() => { const d = ${STEP(subId)}; return { rows: d.querySelectorAll('.step-out .diff .dl').length, nos: [...d.querySelectorAll('.step-out .diff .dl .no')].map(n => n.textContent).join(''), counts: d.querySelector('summary .dc')?.textContent }; })()`);
check('its step diff has no line numbers either', !!sd && sd.rows === 4 && sd.nos === '' && sd.counts === '+1 −1', JSON.stringify(sd));
await ev(`(() => { const d = document.querySelector('.ln.files > details.fold'); if (!d.open) d.querySelector('summary').click(); })()`);
for (const theme of ['light', 'dark']) {
  await c.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
  await ev(`document.querySelector('.ln.files').scrollIntoView({ block: 'start' })`);
  await sleep(200);
  const box = await ev(`(() => { const r = document.querySelector('.ln.files').getBoundingClientRect(); return { x: Math.max(0, r.left - 20), y: Math.max(0, r.top - 10), width: Math.min(900, r.width + 40), height: Math.min(700, r.height + 20), scale: 1 }; })()`);
  await shot(c, path.join(stateDir, `files-subagent-${theme}.png`), box);
}

// No net change (2026-11-27): a git merge, then `git merge --abort`, records reverse diffs; the file lines leave both out,
// their bare files too, and list only the file a third command really changed. Made-up items in the open session.
await ev(`document.querySelector('#groups .row[data-id^="11111111"]').click()`);
await until(`__plumie.mounted()?.startsWith('11111111') && __plumie.mounted().endsWith('|') && !!document.querySelector('.ln.files')`);
const P = (file, lines, more = {}) => ({ file: `~/dev/demo/${file}`, abs: `/Users/fixture/dev/demo/${file}`, add: lines.filter((l) => l[0] === '+').length, del: lines.filter((l) => l[0] === '-').length, created: false, cut: false, hunks: [{ o: 1, n: 1, lines }], ...more });
const bare = (file) => ({ ...P(file, []), bare: true, hunks: [] });
const at = (s) => new Date(Date.now() + s * 1000).toISOString();
const turn = [
  { id: 'nz-u1', k: 'you', ts: at(0), text: 'Merge main into the branch, then undo it.' },
  { id: 'nz-m', k: 'tool', ts: at(1), name: 'Bash', verb: 'Ran', obj: 'Merge main', input: 'git merge main', state: 'done', patches: [P('src/app.ts', Array.from({ length: 16 }, (_, i) => `-old ${i}`).concat(Array.from({ length: 16 }, (_, i) => `+new ${i}`))), bare('assets/logo.png')] },
  { id: 'nz-x', k: 'tool', ts: at(2), name: 'Bash', verb: 'Ran', obj: 'Abort the merge', input: 'git merge --abort', state: 'done', patches: [P('src/app.ts', Array.from({ length: 16 }, (_, i) => `-new ${i}`).concat(Array.from({ length: 16 }, (_, i) => `+old ${i}`))), bare('assets/logo.png')] },
  { id: 'nz-e', k: 'tool', ts: at(3), name: 'Bash', verb: 'Ran', obj: 'Note the attempt', input: 'echo tried >> NOTES.md', state: 'done', patches: [P('NOTES.md', ['+tried'])] },
  { id: 'nz-c', k: 'claude', ts: at(4), text: 'The merge is undone.' },
];
await ev(`(s => __plumie.inject({ t: 'items', sid: s.id, agent: null, total: s.total + ${turn.length}, upsert: ${JSON.stringify(turn)} }))(__plumie.cur())`);
await until(`!!document.querySelector('#log .ln.claude') && [...document.querySelectorAll('#log .ln.claude')].some(l => l.textContent.includes('The merge is undone.'))`);
const net = await ev(`(() => { const f = [...document.querySelectorAll('#log .ln.files')].pop(); return f ? { rows: [...f.querySelectorAll('.fx[data-file] .fn')].map(a => a.textContent), total: f.querySelector('.name').textContent, open: f.querySelector('details.fold').open } : null; })()`);
check('a new reply\'s list starts folded', !!net && net.open === false, JSON.stringify(net));
check('a merge and its abort leave no file line; the real change stays', !!net && JSON.stringify(net.rows) === '["NOTES.md"]' && /^1 file$/.test(net.total), JSON.stringify(net));
c.print();
c.close();
