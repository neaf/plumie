// Tool steps (R5.6), on a copy of the fixture tree: Claude's Bash steps, foreground and background, and its Monitor
// steps fold with the steps around them and expand in place (2026-11-26, the user's decision); your `!` command is a
// run row (prototype/shell-storyboard.html).
// usage: node steps.mjs make <fixture-dir> <claude-dir>   copies the fixture and adds two running steps (run.sh does this)
//        node steps.mjs <url> <state-dir> <claude-dir>
// Checks: the fixture's Bash folds with the steps around it ("2 Bash commands, read 1 file, …") and expands in place to its
// command and result in the output panel, a second click closes it. Three foreground Bash steps, a background one and a
// Monitor in a row fold into one closed "4 Bash commands, started 1 monitor" line, no run row; a click lists them, each
// expands in place, the background Bash and the Monitor too, opening no view. The background shell and the monitor have
// their cards in the panel while they run (R7.1), counted as background work, a foreground Bash none; the card opens the
// shell view, whose title line starts with "‹ <session title>", and that crumb goes back. A background run over at once
// has its Past line, which opens its view. A step inside "Searched once, …" opens to its input and result, 20 lines and
// "Show all 32 lines" (`toolOutput`), kept through a live update; a single step folds too ("Searched once"), and opens from the list.
// A step's line is one line at any width (2026-11-26): a Bash with a long command of several lines, at 2000 and 640 px, folded
// and listed, and on the live line: Bash(, the command cut with an ellipsis, the closing bracket in view; the full command in
// its expanded step. The gutter marks (2026-11-26): a dot and a spinner alike, the default cursor, not selectable, not
// copied, a click doing nothing, and on hover a small tip with the row's time ("20 Nov, …" for an earlier day). A running foreground Bash
// of a driven session (the SDK's tool_progress: 42 s): its own line is a step, folded, that expands in place to its
// command, the moving shell mark and "Running, 42s" ticking, and "Output shows when it finishes" (the Send to background
// hint only for a foreground step, which this one isn't) (2026-11-27, P3); no card in the panel; the live line names it and opens its shell
// view ("Shell in Claude's turn", how to see more), from which its crumb goes back (it has no card and no panel,
// and K and J switch nothing); its
// result lands in the open shell view, and the open step turns into the finished view. A session Plumie doesn't drive:
// the command and "Running", no note. A folded step line has the same height, pitch and colour for "1 Bash command",
// "2 Bash commands" and "57 Bash commands, …, 2 failed 1 running", in light and dark (2026-11-27). Writes steps.png and steps-running.png (and, with PLUMIE_SHOTS,
// fold-bash-<theme>.png, bg-card-<theme>.png, crumb-<theme>.png, step-<theme>.png, one-line-<width>-<theme>.png and mark-time-<theme>.png there).
import fs from 'node:fs';
import path from 'node:path';
import { records, fresh, shot, running, outPanel, elsewhere, clickOn } from './helpers.mjs';
import { connect, sleep } from './cdp.mjs';

const S = 'b7b7b7b7-0000-4000-8000-0000000000c1'; // driven, its Bash runs
const N = 'c8c8c8c8-0000-4000-8000-0000000000c2'; // not driven: its Bash runs by the transcript alone
const DESC = 'Inspect feature based ability builder';
const CMD = 'npm run build\nnpm test -- --grep "ability builder"';
const fileOf = (claude, sid) => path.join(claude, 'projects', '-tmp-plumie-steps', `${sid}.jsonl`);
const { rec, you, tool } = records('/tmp/plumie-steps');
const bashRec = (sid, uuid, s, id, command, description) => tool(sid, uuid, s, id, 'Bash', { command, description });

if (process.argv[2] === 'make') {
  const [src, dst] = process.argv.slice(3);
  fs.cpSync(src, dst, { recursive: true });
  fs.mkdirSync(path.dirname(fileOf(dst, S)), { recursive: true });
  fs.writeFileSync(fileOf(dst, S), you(S, 's-u1', 0, 'Check the ability builder.') + bashRec(S, 's-a1', 2, 'toolu_live1', CMD, DESC));
  fs.writeFileSync(fileOf(dst, N), you(N, 'n-u1', 0, 'Wait for the demo build.') + bashRec(N, 'n-a1', 2, 'toolu_ext1', 'sleep 30; echo built', 'Wait for the build'));
  elsewhere(dst, 7102, N, '/tmp/plumie-steps'); // the other process that runs it
  // S's turn runs in Plumie's process, its Bash 42 s in (the SDK's tool_progress); N's in another process
  const script = JSON.parse(fs.readFileSync(path.join(dst, 'sdk-script.json'), 'utf8'));
  script.sessions[S] = { start: true, steps: [running(58000), { message: { type: 'tool_progress', tool_use_id: 'toolu_live1', tool_name: 'Bash', parent_tool_use_id: null, elapsed_time_seconds: 42 } }] };
  fs.writeFileSync(path.join(dst, 'sdk-script.json'), JSON.stringify(script));
  process.exit(0);
}

const [url, stateDir, claude] = process.argv.slice(2);
const c = await connect();
const { ev, check, until } = c;
const theme = process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light', shots = process.env.PLUMIE_SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });
const clipOf = (sel) => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.max(0, r.left - 16), y: Math.max(0, r.top - 10), width: Math.min(1000, r.width + 32), height: Math.min(800, r.height + 20), scale: 1 }; })()`);
await c.load(url + '#11111111', `__plumie.current()?.startsWith('11111111')`);
await ev('__plumie.spy()');

// ---------- an ordinary foreground Bash folds with the steps around it (R5.6, 2026-11-26) ----------
const step = (name) => `[...document.querySelectorAll('details.step')].find(d => d.querySelector('summary').textContent.includes(${JSON.stringify(name)}))`;
const click = (name) => ev(`${step(name)}.querySelector('summary').click()`);
const BASH = step('Bash(List the demo folder)'), FOLD0 = `${BASH}?.closest('details.fold')`;
check('a foreground Bash folds with the steps around it: one line, no run row', await until(`!!${FOLD0} && !document.querySelector('#log .runrow')`), await ev(`document.getElementById('log').textContent.slice(0, 300)`));
check('the fold counts it with the others: "Ran 2 commands, read 1 file, …"', /^Ran 2 commands, read 1 file, /.test(await ev(`${FOLD0}.querySelector('summary .name').textContent`)), await ev(`${FOLD0}.querySelector('summary').textContent`));
await ev(`${FOLD0}.querySelector('summary').click()`);
await click('Bash(List the demo folder)');
await sleep(150);
const bx = await ev(`(() => { const d = ${BASH}; return { open: d.open, cmd: d.querySelector('.step-out .cmd')?.textContent, out: d.querySelector('.step-out .out')?.textContent, view: __plumie.view() }; })()`);
check('a click on it expands it in place: its command, then its result', bx.open && bx.cmd === 'ls -la /Users/fixture/dev/demo' && bx.out === 'notes.md\nREADME.md' && bx.view === null, JSON.stringify(bx));
{ const p = await ev(`(() => { ${BASH}.querySelector('.step-out .out').id = 'st-out'; return true; })()`) && await outPanel(c, '#st-out'); check('its result sits in the output panel', !!p && p.ok, JSON.stringify(p)); }
await click('Bash(List the demo folder)');
await sleep(150);
check('a second click closes it', await ev(`!${BASH}.open`));

// Claude's Bash steps in a row, foreground and background, and its Monitor fold into one line; your ! command is a run row
const T = (s) => `2026-11-20T10:05:${String(s).padStart(2, '0')}.000Z`;
const fgBash = (n, desc, cmd, out) => ({ id: `toolu_fg${n}`, k: 'tool', ts: T(n), name: 'Bash', verb: 'Ran', obj: desc, state: 'done', input: cmd, out: { text: out, lines: out.split('\n').length, cut: false, at: T(n) } });
await ev(`(() => { const s = __plumie.cur();
  __plumie.inject({ t: 'background', sid: s.id, upsert: [{ toolUseId: 'toolu_bgb', kind: 'shell', status: 'running', start: '${T(10)}', end: null, description: 'Serve the demo', command: 'npm run serve' },
    { toolUseId: 'toolu_bgm', kind: 'monitor', status: 'running', start: '${T(12)}', end: null, persistent: true, description: 'Watch the server log', command: 'tail -f server.log' }] });
  __plumie.inject({ t: 'items', sid: s.id, agent: null, total: s.total + 6, upsert: [
    ${JSON.stringify(fgBash(1, 'Count the notes', 'ls notes | wc -l', '12'))},
    ${JSON.stringify(fgBash(2, 'Show the branch', 'git branch --show-current', 'main'))},
    ${JSON.stringify(fgBash(3, 'Check the demo builds', 'npm run build', 'built 3 modules'))},
    { id: 'toolu_bgb', k: 'tool', ts: '${T(10)}', name: 'Bash', verb: 'Ran', obj: 'Serve the demo', state: 'done', input: 'npm run serve', out: { text: 'Command running in background with ID: bgb1.', lines: 1, cut: false } },
    { id: 'toolu_bgm', k: 'tool', ts: '${T(12)}', name: 'Monitor', verb: 'Watched', obj: 'Watch the server log', state: 'done', input: 'command: tail -f server.log', out: { text: 'Monitor started (task bgm1).', lines: 1, cut: false } },
    { id: 'bang-shape', k: 'bang', ts: '${T(20)}', cmd: 'ls demo', sh: { out: 'notes.md\\nREADME.md\\n', err: '', cut: false, exit: 0 } }] }); })()`);
const FOLD3 = `${step('Bash(Count the notes)')}?.closest('details.fold')`;
check('three foreground Bash steps, a background one and a Monitor fold into one line: "Ran 4 commands, started a command in the background"', await until(`!!${FOLD3} && /^Ran 4 commands, started a command in the background$/.test(${FOLD3}.querySelector('summary .name').textContent)`),
  await ev(`[...document.querySelectorAll('details.fold > summary')].map(s => s.textContent.replace(/\\s+/g, ' ')).join(' | ')`));
check('the fold is closed and holds all five; no run row for Claude\'s steps', await ev(`!${FOLD3}.open && ${FOLD3}.querySelectorAll('.body details.step').length === 5 && ${FOLD3}.closest('.ln.tool').getBoundingClientRect().height < 30 && !document.querySelector('#log .ln.tool.runrow, #log .g.ps')`));
await ev(`${FOLD3}.querySelector('summary').click()`);
check('a click expands it: the five steps, each by its description', await until(`${FOLD3}.open && [...${FOLD3}.querySelectorAll('.body details.step > summary')].map(s => s.textContent).join('|') === 'Bash(Count the notes)|Bash(Show the branch)|Bash(Check the demo builds)|Bash(Serve the demo)|Monitor(Watch the server log)'`),
  await ev(`[...${FOLD3}.querySelectorAll('.body > *')].map(s => s.textContent).join('|')`));
await click('Bash(Show the branch)');
check('a step in it expands in place to its command and result', await until(`(() => { const d = ${step('Bash(Show the branch)')}; return d.open && d.querySelector('.cmd')?.textContent === 'git branch --show-current' && d.querySelector('.out')?.textContent === 'main'; })()`));
await click('Bash(Serve the demo)');
check('the background Bash expands in place too, to its command and result, and opens no view', await until(`(() => { const d = ${step('Bash(Serve the demo)')}; return d.open && d.querySelector('.cmd')?.textContent === 'npm run serve' && /^Command running in background/.test(d.querySelector('.out')?.textContent || '') && __plumie.view() === null; })()`),
  await ev(`${step('Bash(Serve the demo)')}?.outerHTML.slice(0, 400)`));
await click('Monitor(Watch the server log)');
check('so does the Monitor', await until(`(() => { const d = ${step('Monitor(Watch the server log)')}; return d.open && /tail -f server\\.log/.test(d.querySelector('.cmd')?.textContent || '') && __plumie.view() === null; })()`));
check('your ! command is a run row on its ! band', await until(`(() => { const b = document.querySelector('#log .bang.runrow[data-bang="bang-shape"]'); return !!b && !b.closest('details.fold') && b.querySelector('.bang-cmd > .g').textContent === '!'; })()`));
await ev(`${FOLD3}.closest('.ln.tool').scrollIntoView({ block: 'start' })`);
await sleep(150);
if (shots) { await ev(`(${FOLD3}).closest('.ln.tool').id = 'fold3'`); await shot(c, path.join(shots, `fold-bash-${theme}.png`), await clipOf('#fold3')); }
// the panel (R7.1): the background shell and the monitor have their cards while they run, counted as background work
const CARD = (id) => `document.querySelector('.rail .now [data-bg="${id}"]')`;
check('the background shell and the monitor have their cards in the panel, counted', await until(`!!${CARD('toolu_bgb')} && !!${CARD('toolu_bgm')} && /^Serve the demo/.test(${CARD('toolu_bgb')}.querySelector('.n').textContent) && !${CARD('toolu_bgb')}.querySelector('.who') && /2 running in the background/.test(document.querySelector('.rail .main-row').textContent)`, 3000),
  await ev(`document.querySelector('.rail')?.textContent.replace(/\\s+/g, ' ') ?? 'no panel'`));
check('no card for a foreground Bash', await ev(`!document.querySelector('.rail [data-bg^="toolu_fg"]')`));
if (shots) await shot(c, path.join(shots, `bg-card-${theme}.png`), await clipOf('.rail .now'));
const sid1 = await ev(`__plumie.current()`);
await ev(`${CARD('toolu_bgb')}.click()`);
check('its card opens its shell view', await until(`__plumie.view() === 'toolu_bgb' && !!document.querySelector('#log .bg-run')`, 3000));
// the way back (2026-11-26): "‹ <session title>" at the start of the title line, the one back link there
const CRUMB = `document.querySelector('.c-head > .c-title > .c-crumb[data-back]')`;
const crumbOf = (bid) => ev(`(() => { const b = ${CRUMB}, t = document.querySelector('.c-head > .c-title'); if (!b) return null; const br = b.getBoundingClientRect(), nr = t.querySelector('.c-name').getBoundingClientRect();
  return { text: b.textContent, first: t.firstElementChild === b, sameLine: br.top >= t.getBoundingClientRect().top - 0.5 && br.bottom <= t.getBoundingClientRect().bottom + 0.5 && br.right <= nr.left,
    card: !!document.querySelector('.rail [data-bg="${bid}"]'), backs: document.querySelectorAll('.c-head [data-back]').length, title: __plumie.cur().title }; })()`);
{ const b = await crumbOf('toolu_bgb'); check('its header starts with "‹ <session title>" on the title line, the one back link there', !!b && b.first && b.sameLine && b.text === '‹ ' + b.title && b.backs === 1, JSON.stringify(b)); }
if (shots) await shot(c, path.join(shots, `crumb-${theme}.png`), await clipOf('.c-head'));
await ev(`${CRUMB}.click()`);
check('the crumb goes back to Main conversation, with its message box', await until(`__plumie.view() === null && __plumie.current() === '${sid1}' && !!document.getElementById('msg')`, 3000));
// one that ended at once still has its Past line (cards from the start, R7.1), which opens its view
await ev(`(() => { const s = __plumie.cur();
  __plumie.inject({ t: 'background', sid: s.id, upsert: [{ toolUseId: 'toolu_bgq', kind: 'shell', status: 'completed', start: '${T(30)}', end: '${T(30)}', description: 'Touch the marker', command: 'touch marker' }] });
  __plumie.inject({ t: 'items', sid: s.id, agent: null, total: s.total + 1, upsert: [{ id: 'toolu_bgq', k: 'tool', ts: '${T(30)}', name: 'Bash', verb: 'Ran', obj: 'Touch the marker', state: 'done', input: 'touch marker', out: { text: 'Command running in background', lines: 1, cut: false } }] }); })()`);
const QPAST = `document.querySelector('.rail .past .pr[data-bg="toolu_bgq"]')`;
check('a background run over at once has its Past line', await until(`!!${QPAST}`, 8000), await ev(`document.querySelector('.rail')?.textContent.replace(/\\s+/g, ' ') ?? 'no panel'`));
await ev(`${QPAST}.click()`);
check('its Past line opens its shell view, with the crumb', await until(`__plumie.view() === 'toolu_bgq'`, 3000) && (await crumbOf('toolu_bgq'))?.text?.startsWith('‹ '));
await ev(`${CRUMB}.click()`);
await until(`__plumie.view() === null`, 3000);

// ---------- the other steps expand the same way ----------
const FOLD = `${step('Grep(TODO)')}.closest('details.fold')`;
check('the search group shows', await until(`!!${step('Grep(TODO)')}`));
await ev(`${FOLD}.open = true`);
await click('Grep(TODO)');
await sleep(150);
const lines = () => ev(`(() => { const d = ${step('Grep(TODO)')}; return d.open ? d.querySelector('.out').textContent.split('\\n').length : 0; })()`);
check('a long result shows 20 lines', await lines() === 20);
check('the input of a search shows', (await ev(`${step('Grep(TODO)')}.querySelector('.cmd').textContent`)) === 'pattern: TODO');
check('"Show all 32 lines"', (await ev(`${step('Grep(TODO)')}.querySelector('[data-full]')?.textContent`)) === 'Show all 32 lines');
await ev(`${step('Grep(TODO)')}.querySelector('[data-full]').click()`);
check('show all loads the full result', await until(`(() => { const d = ${step('Grep(TODO)')}; return d && d.open && d.querySelector('.out').textContent.split('\\n').length === 32 && !d.querySelector('[data-full]'); })()`));
check('one toolOutput message', (await ev(`JSON.stringify(__plumie.sent('toolOutput'))`)) === JSON.stringify([{ t: 'toolOutput', sid: '11111111-0000-4000-8000-000000000001', agent: null, toolUseId: 'toolu_grep1' }]));
const before = await ev(`${FOLD}.closest('[data-key]').dataset.key`);
await ev(`(() => { const s = __plumie.cur(), it = s.items.find(i => i.id === 'toolu_fetch1'); __plumie.inject({ t: 'items', sid: s.id, agent: null, upsert: [{ ...it, state: 'done', out: { text: 'made-up page', lines: 1, cut: false } }], total: s.total }); })()`);
await sleep(300);
check('the live update redrew the block', await ev(`!${FOLD}.querySelector('.body').textContent.includes('running')`));
check('the step and the full result stay open, and the group', await ev(`${step('Grep(TODO)')}.open && ${step('Grep(TODO)')}.querySelector('.out').textContent.split('\\n').length === 32 && ${FOLD}.open && document.querySelector('[data-key="${before}"]') !== null`));
await ev(`(d => { d.id = 'grep-fold'; d.closest('[data-key]').scrollIntoView({ block: 'start' }); })(${FOLD})`);
await sleep(200);
const clip = await clipOf('#grep-fold');
await shot(c, path.join(stateDir, 'steps.png'), clip);
if (shots) await shot(c, path.join(shots, `step-${theme}.png`), clip);
await click('Grep(TODO)');
await sleep(150);
check('a click closes it', await ev(`!${step('Grep(TODO)')}.open`));
await ev(`(() => { const s = __plumie.cur(); __plumie.inject({ t: 'items', sid: s.id, agent: null, upsert: [{ id: 'toolu_one', k: 'tool', ts: '2026-11-20T10:04:00.000Z', name: 'Grep', verb: 'Searched', obj: 'hello', state: 'done', input: 'pattern: hello', out: { text: 'hello.md', lines: 1, cut: false } }], total: s.total + 2 }); })()`);
const ONE = `${step('Grep(hello)')}?.closest('details.fold')`;
check('a single step folds too: one closed line, "Searched once"', await until(`!!${ONE} && !${ONE}.open && ${ONE}.querySelector('summary .name').textContent === 'Searched once' && ${ONE}.querySelectorAll('.body details.step').length === 1`),
  await ev(`${step('Grep(hello)')}?.parentElement.outerHTML.slice(0, 300)`));
await ev(`${ONE}.querySelector('summary').click()`);
await click('Grep(hello)');
await sleep(150);
check('a click lists it, and a click on it opens it to its input', await ev(`${ONE}.open && ${step('Grep(hello)')}.open && ${step('Grep(hello)')}.querySelector('.step-out').innerText.includes('pattern: hello')`));

// ---------- a step's line is one line at any width (R5.6, 2026-11-26) ----------
// a Bash with a long command of several lines and no description: its fold line and its own line are each one line high at a
// wide and a narrow window; the command gives way with an ellipsis, Bash( and the closing bracket stay in view
const LONG = "cd ~/.claude/projects/-Users-fixture-dev-demo/memory && cat > commit-reports.md <<'EOF'\n---\nname: Don't mention signing\ndescription: a made-up note\n---\n" + 'Every line of it is made up for the check. '.repeat(6);
await ev(`(() => { const s = __plumie.cur(); __plumie.inject({ t: 'items', sid: s.id, agent: null, total: s.total + 2, upsert: [{ id: 'mt-long-c', k: 'claude', ts: '2026-11-20T10:06:00.000Z', text: 'One more.' },
  { id: 'toolu_long', k: 'tool', ts: '2026-11-20T10:06:01.000Z', name: 'Bash', verb: 'Ran', obj: ${JSON.stringify(LONG)}, state: 'done', input: ${JSON.stringify(LONG)}, out: { text: 'done', lines: 1, cut: false } }] }); })()`);
const LSTEP = `document.querySelector('#log details.step[data-step="toolu_long"]')`, LFOLD = `${LSTEP}.closest('details.fold')`;
check('the long Bash folds into "Ran a command"', await until(`!!${LSTEP} && ${LFOLD}.querySelector('summary .name').textContent === 'Ran a command'`));
await ev(`${LFOLD}.open = true`);
const oneLine = (sel) => ev(`(() => { const el = ${sel}, lh = parseFloat(getComputedStyle(document.getElementById('log')).lineHeight); if (!el) return null;
  const l = el.querySelector('.oneln'), t = l.querySelector('.oneln-t'), lr = l.getBoundingClientRect(), last = l.lastElementChild.getBoundingClientRect();
  return { h: +el.getBoundingClientRect().height.toFixed(2), lh, cut: t.scrollWidth > t.clientWidth + 1, ellipsis: getComputedStyle(t).textOverflow, end: l.lastElementChild.textContent, endShown: last.width > 0 && last.right <= lr.right + 0.5, w: Math.round(lr.width) }; })()`);
for (const width of [2000, 640]) {
  await c.cdp('Emulation.setDeviceMetricsOverride', { width, height: 820, deviceScaleFactor: 1, mobile: false });
  await sleep(200);
  await ev(`${LSTEP}.scrollIntoView({ block: 'center' })`);
  const f = await oneLine(`${LFOLD}.querySelector(':scope > summary')`), st = await oneLine(`${LSTEP}.querySelector(':scope > summary')`);
  check(`${width}px: the fold line is one line`, !!f && Math.abs(f.h - f.lh) < 0.5, JSON.stringify(f));
  check(`${width}px: the step's line is one line: Bash(, the command cut with an ellipsis, the closing bracket in view`, !!st && Math.abs(st.h - st.lh) < 0.5 && st.cut && st.ellipsis === 'ellipsis' && st.end === ')' && st.endShown
    && (await ev(`${LSTEP}.querySelector(':scope > summary .oneln').firstElementChild.textContent`)) === 'Bash(', JSON.stringify(st));
  if (shots) await shot(c, path.join(shots, `one-line-${width}-${theme}.png`)); // the whole window: at 640 px the page stacks
}
await c.cdp('Emulation.clearDeviceMetricsOverride', {});
await click('Bash(cd ~');
check('the full command stays in its expanded step, line breaks kept', await until(`${LSTEP}.open && ${LSTEP}.querySelector('.step-out .cmd')?.textContent === ${JSON.stringify(LONG)}`), await ev(`${LSTEP}.querySelector('.step-out .cmd')?.textContent`));

// ---------- the marks in the bullet column (2026-11-26): not text, no click, the row's time on hover ----------
const away = () => c.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1, button: 'none', buttons: 0 });
const hover = async (sel) => {
  await ev(`${sel}.scrollIntoView({ block: 'center' })`); await sleep(100);
  const p = await ev(`(() => { const r = ${sel}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await away(); await c.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none', buttons: 0 }); await sleep(500);
  return ev(`(() => { const t = document.querySelector('.mark-time'), g = ${sel}, cs = getComputedStyle(g); return { tip: t && !t.hidden ? t.textContent : null, at: g.dataset.at || null, cursor: cs.cursor, select: cs.userSelect }; })()`);
};
const CL = `[...document.querySelectorAll('#log .ln.claude > .g')].find(g => g.dataset.at)`;
const old = await hover(CL);
check('a mark of an earlier day: the tip gives the day, the month and the time to the second, from its row\'s time', !!old.tip && /^20 \S+, \d{1,2}.\d{2}.\d{2}( ?[AP]M)?$/.test(old.tip) && old.at === await ev(`__plumie.cur().items.find(i => i.ts === ${CL}.dataset.at)?.ts ?? null`) && old.cursor === 'default' && old.select === 'none', JSON.stringify(old));
await away(); await sleep(100);
check('the tip goes when the pointer leaves the mark', await ev(`!document.querySelector('.mark-time') || document.querySelector('.mark-time').hidden`));

// ---------- a running foreground Bash step (R5.5, R5.6, R7.1, R7.2) ----------
const reload = async (u, extra) => { await c.cdp('Page.navigate', { url: 'about:blank' }); await sleep(200); return c.load(u, extra); };
const LIVE = `document.querySelector('#log .liveln')`;
const OWN = `document.querySelector('#log details.step[data-step="toolu_live1"]:not(.live)')`;
await reload(`${url}#${S.slice(0, 8)}`, `__plumie.current() === '${S}' && !!__plumie.mounted() && __plumie.cur().state.driven === true && __plumie.cur().items.some(i => i.id === 'toolu_live1' && i.since)`);
// past 3 s it is a command on your machine: the shell mark, "Running" and its timer (R8.2, 2026-11-27)
check('the live line names the running step, a command: Running, its description and its timer', new RegExp(`^Running ${DESC} \\d+(m \\d+)?s$`).test(await ev(`${LIVE}?.textContent.replace(/\\s+/g, ' ').trim()`)) && await ev(`${LIVE}.classList.contains('cmd') && !!${LIVE}.querySelector('.g .bounce')`), await ev(`${LIVE}?.outerHTML`));
check('its own line is a step in a fold, not a run row: Bash(description), Running', await until(`!!${OWN} && !document.querySelector('#log .runrow') && ${OWN}.closest('.ln.tool').classList.contains('running') && ${OWN}.querySelector('summary').textContent.startsWith('Bash(${DESC})')`), await ev(`document.getElementById('log').innerHTML.slice(-800)`));
{ // a dot and a spinner: the same, not text, no click; the tip says when the row started, today's to the second
  const DOT = `${OWN}.closest('.ln.tool').querySelector(':scope > .g')`, SPIN = `${LIVE}.querySelector(':scope > .g')`;
  const d = await hover(DOT), sp = await hover(SPIN);
  if (shots) await shot(c, path.join(shots, `mark-time-${theme}.png`), await ev(`(() => { const r = ${SPIN}.getBoundingClientRect(); return { x: Math.max(0, r.left - 16), y: Math.max(0, r.top - 40), width: 420, height: 70, scale: 2 }; })()`));
  const want = await ev(`(() => { const t = __plumie.cur().items.find(i => i.id === 'toolu_live1'); return { dot: t.ts, spin: t.since || t.ts }; })()`);
  const today = /^\d{1,2}.\d{2}.\d{2}( ?[AP]M)?$/;
  check('a dot and a spinner read alike: the default cursor, not selectable', d.cursor === 'default' && sp.cursor === 'default' && d.select === 'none' && sp.select === 'none' && !!(await ev(`${SPIN}.querySelector('.ind svg')`)), JSON.stringify([d, sp]));
  check('hovering the dot shows its row\'s time to the second (its first step\'s), the spinner when the running step started', today.test(d.tip || '') && d.at === want.dot && today.test(sp.tip || '') && +new Date(sp.at) === +new Date(want.spin), JSON.stringify([d, sp, want]));
  check('the tip is the app\'s small tip, not the native title', await ev(`!${DOT}.title && !${SPIN}.title && getComputedStyle(document.querySelector('.mark-time')).position === 'fixed'`));
  await away();
  const sel = await ev(`(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#log .log-inner')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); const t = s.toString(); s.removeAllRanges(); return t; })()`);
  check('copying the transcript picks up no mark', !/[●❯]/.test(sel) && sel.includes(DESC), sel.slice(0, 200));
  await ev(`${DOT}.click(); ${SPIN}.click()`); await sleep(200);
  check('a click on a mark does nothing: the fold stays closed, the live line opens no view', await ev(`!${OWN}.closest('details.fold').open && __plumie.view() === null`));
}
await ev(`${OWN}.closest('details.fold').open = true`);
await ev(`${OWN}.querySelector('summary').click()`);
const timer = () => ev(`${OWN}?.querySelector('.step-out .res.running')?.textContent ?? ''`);
check('a click expands it in place, no view opens', await until(`${OWN}.open && __plumie.view() === null`, 2000));
const t1 = await timer();
// past 3 s it is the command the session runs (R5.6, 2026-11-27): the moving shell mark on its state line, and the
// note; it names Send to background only for a step the backend marks foreground (`fg`, which this fixture's step
// isn't: no task_started), since only then is the button there (background.mjs and queued.mjs cover the hint with it)
check('expanded: its command at once, the shell mark and "Running, 42s" from the SDK\'s elapsed time, "Output shows when it finishes", no hint of a button not shown', /^Running, ((4|5)\ds|1m \d\ds)$/.test(t1)
  && (await ev(`!!${OWN}.querySelector('.step-out .res.running.rst .ind .bounce')`))
  && (await ev(`${OWN}.querySelector('.step-out .res.note')?.textContent`)) === 'Output shows when it finishes' && !(await ev(`!!document.querySelector('.dock [data-box="bg"]:not([hidden])')`))
  && (await ev(`${OWN}.querySelector('.step-out .cmd').textContent`)) === CMD, t1);
await sleep(2100);
const t2 = await timer();
check('the timer ticks', t2 !== t1 && t2.startsWith('Running, '), `${t1} -> ${t2}`);
await sleep(1200);
check('no card for it in the panel, 3 s on and more: the turn\'s own step is not background work', await ev(`!document.querySelector('.rail [data-bg="toolu_live1"]')`), await ev(`document.querySelector('.rail')?.textContent || 'no panel'`));
await ev(`(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; })()`);
await sleep(100);
await shot(c, path.join(stateDir, 'steps-running.png'));
await ev(`${LIVE}.click()`);
check('a click on the live line opens its shell view', await until(`__plumie.view() === 'toolu_live1'`, 3000));
// a view with no card in the panel: its crumb and the panel's Main conversation go back; K and J only type, and
// with no box in this view they move nothing
await until(`!!document.querySelector('.c-head [data-back]')`, 3000);
await ev('document.activeElement.blur()');
await c.key('K', { shift: true, code: 'KeyK', vk: 75 }); await c.key('J', { shift: true, code: 'KeyJ', vk: 74 });
await sleep(150);
check('K and J in a view with no card switch nothing: still its shell view', (await ev('__plumie.view()')) === 'toolu_live1', await ev('__plumie.view()'));
await clickOn(c, '.c-head [data-back]');
check('its crumb, from a view with no card, goes back to Main conversation', await until(`__plumie.view() === null`, 3000), await ev('__plumie.view()'));
await until(`!!${LIVE}`, 3000);
await ev(`${LIVE}.click()`);
await until(`__plumie.view() === 'toolu_live1'`, 3000);
// no background work: no panel, so no Main conversation row; the crumb is the one way back, again
check('no panel for it: nothing runs in the background', await ev(`!document.querySelector('.rail .main-row')`));
await until(`!!document.querySelector('.c-head [data-back]')`, 3000);
await clickOn(c, '.c-head [data-back]');
check('its crumb goes back again', await until(`__plumie.view() === null`, 3000), await ev('__plumie.view()'));
await until(`!!${LIVE}`, 3000);
await ev(`${LIVE}.click()`);
await until(`__plumie.view() === 'toolu_live1'`, 3000);
// the view switches at once, but its log is built from the backend's reply to its `view` request, which comes later
// under load: wait for the whole view, not for the switch
const RV = `({ head: document.querySelector('.c-head')?.textContent.replace(/\\s+/g, ' ') || '', note: document.querySelector('#log .bg-run .res.note')?.textContent, cmd: document.querySelector('#log .bg-run .cmd')?.textContent, live: document.querySelector('#log .liveln')?.textContent.trim() })`;
const rvOk = `(rv => /Running, .*\\. A command in Claude's turn, started/.test(rv.head) && /Claude waits for it/.test(rv.head) && rv.note === 'Output shows when it finishes.' && /npm test/.test(rv.cmd || '') && /^Running/.test(rv.live || ''))(${RV})`;
check('its view: "A command in Claude\'s turn", what it can show and how to see more, Running', await until(rvOk, 8000), JSON.stringify(await ev(RV)));
// the result lands while its view is open
fs.appendFileSync(fileOf(claude, S), rec(S, { timestamp: fresh(60), type: 'user', uuid: 's-r1', toolUseResult: { stdout: 'built 3 modules\n12 passing', stderr: '', interrupted: false },
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_live1', content: 'built 3 modules\n12 passing' }] } }));
check('its result lands in the open shell view: the output, then how it ended', await until(`/12 passing/.test(document.querySelector('#log .bg-run')?.textContent || '') && /^Finished after/.test(document.querySelector('#log .bg-end')?.textContent.trim() || '')`, 8000), await ev(`document.getElementById('log').textContent`));
await ev(`document.querySelector('[data-back]').click()`);
await until(`__plumie.view() === null`, 3000);
await sleep(200);
const done = await ev(`(() => { const r = ${OWN}; return r && { open: r.open, out: r.querySelector('.step-out .out')?.textContent, running: !!r.querySelector('.step-out .res.running, .step-out .res.note') }; })()`);
check('the open step turns into the finished view in place: its result, no Running', !!done && done.open && done.out === 'built 3 modules\n12 passing' && !done.running, JSON.stringify(done));
check('the live line no longer names it', !(await ev(`${LIVE}?.textContent || ''`)).includes(DESC));
// a session Plumie doesn't drive: the command and "Running", no note
await reload(`${url}#${N.slice(0, 8)}`, `__plumie.current() === '${N}' && !!__plumie.mounted() && __plumie.cur().items.some(i => i.id === 'toolu_ext1')`);
const EXT = `document.querySelector('#log details.step[data-step="toolu_ext1"]:not(.live)')`;
await until(`!!${EXT}`, 3000);
await ev(`${EXT}.querySelector('summary').click()`);
check('not driven: expanded, the command and "Running", no note', await until(`${EXT}.open && ${EXT}.querySelector('.step-out .cmd').textContent === 'sleep 30; echo built' && /^Running/.test(${EXT}.querySelector('.step-out .res.running')?.textContent || '') && !${EXT}.querySelector('.step-out .res.note')`, 3000), await ev(`${EXT}?.textContent`));
await ev(`(() => { const s = __plumie.cur(), it = s.items.find(i => i.id === 'toolu_ext1'); __plumie.inject({ t: 'items', sid: s.id, agent: null, total: s.total, upsert: [{ ...it, obj: ${JSON.stringify(LONG)} }] }); })()`);
for (const width of [2000, 640]) {
  await c.cdp('Emulation.setDeviceMetricsOverride', { width, height: 820, deviceScaleFactor: 1, mobile: false });
  await sleep(200);
  const l = await oneLine(`${LIVE}?.querySelector('summary, .lh')`);
  check(`${width}px: the live line naming it is one line, cut with an ellipsis`, !!l && Math.abs(l.h - l.lh) < 0.5 && l.cut, JSON.stringify(l));
}
await c.cdp('Emulation.clearDeviceMetricsOverride', {});

// ---------- a step line keeps its height whatever its text and counts (2026-11-27, the user: "Changing from 1 Bash
// command to 2 Bash commands changes the row height by a pixel or two, jump is visible."), in light and dark ----------
{
  // one new group per theme, grown in place: 1 Bash, 2, then 57 Bash (2 failed, 1 running) and 5 file steps
  for (const [hour, scheme] of [['09', 'light'], ['10', 'dark']]) {
    const H = (n) => `2026-11-27T${hour}:${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}.000Z`;
    const st = (verb, name, n, state = 'done') => ({ id: `toolu_${scheme}${n}`, k: 'tool', ts: H(n + 1), name, verb, obj: `${name} step ${n}`, state, input: `echo ${n}` });
    // your message first, so this group doesn't join the one before it
    await ev(`(() => { const s = __plumie.cur(); __plumie.inject({ t: 'items', sid: s.id, agent: null, total: s.total + 1, upsert: [{ id: 'h-you-${scheme}', k: 'you', ts: '${H(0)}', text: 'Run the checks.' }] }); })()`);
    const bash = Array.from({ length: 57 }, (_, i) => st('Ran', 'Bash', i, i === 3 || i === 9 ? 'failed' : i === 56 ? 'running' : 'done'));
    const more = [st('Wrote', 'Write', 57), st('Wrote', 'Write', 58), st('Read', 'Read', 59), st('Edited', 'Edit', 60), st('Edited', 'Edit', 61)];
    const stages = [['Ran a command', bash.slice(0, 1)], ['Ran 2 commands', bash.slice(1, 2)], ['Ran 57 commands, wrote 2 files, read 1 file, edited 2 files 2 failed 1 running', [...bash.slice(2), ...more]]];
    const FOLDH = `[...document.querySelectorAll('#log .ln.tool > details.fold > summary')].find(s => s.closest('.ln').querySelector('[data-item="toolu_${scheme}0"], [data-step="toolu_${scheme}0"]'))`;
    await c.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    await until(`document.documentElement.dataset.theme === '${scheme}'`, 2000);
    const got = [];
    for (const [text, items] of stages) {
      await ev(`(() => { const s = __plumie.cur(); __plumie.inject({ t: 'items', sid: s.id, agent: null, total: s.total + ${items.length}, upsert: ${JSON.stringify(items)} }); })()`);
      const ok = await until(`(${FOLDH})?.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(text)})`, 3000);
      // the summary's height, and the line's pitch (its box and margins) and colour: what moves the rows under it
      got.push(await ev(`(() => { const s = ${FOLDH}; if (!s) return null; const l = s.closest('.ln'), cs = getComputedStyle(l);
        return { text: s.textContent.replace(/\\s+/g, ' ').trim(), h: s.getBoundingClientRect().height, pitch: l.getBoundingClientRect().height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom), color: getComputedStyle(s).color }; })()`).then(g => ({ ...g, ok })));
    }
    check(`${scheme}: a folded step line is exactly as high, its pitch and colour the same, for "1 Bash command", "2 Bash commands" and "57 Bash commands, …, 2 failed 1 running"`,
      got.every(g => g.ok && g.h === got[0].h && g.pitch === got[0].pitch && g.color === got[0].color) && got[0].h > 0, JSON.stringify(got));
  }
  await c.cdp('Emulation.setEmulatedMedia', { features: [] });
}

// ---------- the live line always has words (R5.5, Plumie P3.4, P8.2; 2026-12-04, the author: "weird working line with
// no label"), and a single running step's fold says it in the present: "Running a command", not "Ran a command" ----------
{
  await reload(`${url}#${S.slice(0, 8)}`, `__plumie.current() === '${S}' && !!__plumie.mounted()`);
  // its words, and whether the word is drawn whole inside the line's box (not clipped to the mark alone)
  const words = () => ev(`(() => { const l = document.querySelector('#log .liveln'); if (!l) return null; const b = l.querySelector('b'), o = l.querySelector('.oneln');
    const br = b?.getBoundingClientRect(), or = o?.getBoundingClientRect();
    return { text: l.textContent.replace(/\\s+/g, ' ').trim(), drawn: !!br && br.width > 0 && br.right <= or.right + 0.5 && getComputedStyle(b).visibility === 'visible' }; })()`);
  const busy = (detail) => ev(`__plumie.inject({ t: 'session', id: '${S}', state: { ...__plumie.cur().state, command: null, status: 'busy', light: 'green', tone: 'green', mark: 'work', detail: ${JSON.stringify(detail)} } })`);
  const bash = (id, obj, state = 'running') => ev(`(() => { const s = __plumie.cur(); __plumie.inject({ t: 'items', sid: s.id, agent: null, total: s.total + 1, upsert: [{ id: '${id}', k: 'you', ts: new Date(Date.now() - 2000).toISOString(), text: 'Build it.' }, { id: '${id}-t', k: 'tool', ts: new Date().toISOString(), name: 'Bash', verb: 'Ran', obj: ${JSON.stringify(obj)}, state: '${state}', input: ${JSON.stringify(obj ? 'npm run build' : '')} }] }); })()`);
  const fold = (id) => ev(`[...document.querySelectorAll('#log .ln.tool > details.fold > summary')].find(s => s.closest('.ln').querySelector('[data-item="${id}-t"], [data-step="${id}-t"]'))?.textContent.replace(/\\s+/g, ' ').trim() ?? null`);
  const cases = [
    ['a running command with its description', 'lw1', 'Build the site', { phase: 'step', tool: 'Bash' }, 'Running Build the site'],
    ['a running command with no description nor command yet', 'lw2', '', { phase: 'step', tool: 'Bash' }, 'Running a command'],
    ['a running command, the backend naming no phase', 'lw3', '', {}, 'Running a command'],
  ];
  for (const [name, id, obj, detail, want] of cases) {
    await bash(id, obj); await busy(detail);
    await until(`document.querySelector('#log .liveln')?.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(want)}`, 3000);
    const w = await words();
    check(`the live line for ${name}: "${want}", the word drawn`, !!w && w.text === want && w.drawn, JSON.stringify(w));
    const f = await fold(id);
    check(`its fold, while it runs: "Running a command (click to expand)", no "1 running"`, f === 'Running a command (click to expand)', f);
  }
  // the step done: its fold is past again, and with no step running the live line says Thinking
  await bash('lw3', '', 'done');
  check('the step done, its fold reads "Ran a command"', await until(`[...document.querySelectorAll('#log .ln.tool > details.fold > summary')].some(s => s.closest('.ln').querySelector('[data-item="lw3-t"], [data-step="lw3-t"]') && s.textContent.replace(/\\s+/g, ' ').trim() === 'Ran a command (click to expand)')`, 3000), await fold('lw3'));
  for (const [detail, want] of [[{}, 'Thinking'], [{ phase: 'model' }, 'Thinking waiting for Claude'], [{ phase: 'reply' }, 'Thinking writing the reply']]) {
    await busy(detail);
    await until(`document.querySelector('#log .liveln')?.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(want)}`, 3000);
    const w = await words();
    check(`no step running (${JSON.stringify(detail)}): the live line reads "${want}", the word drawn`, !!w && w.text === want && w.drawn, JSON.stringify(w));
  }
}
c.print();
c.close();
