// Send to background (R9, P3): the box row's button sends the running foreground steps to the background, on a
// made-up fixture with the scripted SDK.
// usage: node background.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node background.mjs <url> <state-dir> <claude-dir>
// Checks: a running foreground Bash's shell view streams its output from the file its task id finds, and with no
// description reads "Command" over the command, shown once (decision 41); the steps that can go carry the mark (a foreground Bash, a foreground Agent; not a background one); while
// one runs in a driven session the box's row shows "Send to background" between Actions and Stop; one click sends
// `background {sid}`, asks nothing, keeps the focus and the draft in the box and moves nothing; b, b only types; the
// button shows in the shell view of Claude's foreground step too, and acts there; it hides when the turn ends or
// nothing is foreground, and in a session Plumie doesn't drive; a step the live line names is marked there only,
// not on its step line, also after a redraw and when the live line re-renders; the live line names a subagent by its
// kind tag and name, a Bash as Bash(…), never a background subagent while the turn runs; once the main turn is over
// there is no live line at all, even with a background shell and subagent running: the transcript ends with "Worked
// for" (2026-11-26); a monitor beside them reads "monitor" on its card and sub-line, the background line counts by
// kind with each kind's own mark ("1 helper, 1 command and 1 monitor running", decision 42) and Close chat's note
// names it; one Esc in the box stops Claude, with no question. Writes background-asking.png (the row with its
// button) and background-live.png.
import fs from 'node:fs';
import path from 'node:path';
import { records, fresh, keyTable, spySent, writeScript, running, shot, elsewhere, clickOn, boxButtons } from './helpers.mjs';

const A = 'b0b0b0b0-0000-4000-8000-0000000000b1'; // driven: Plumie's process runs its turn
const B = 'b0b0b0b0-0000-4000-8000-0000000000b2'; // not driven: its turn runs in another process (the transcript)
const ts = fresh; // fresh: the turn reads running
const { rec, you, tool } = records('/tmp/plumie-background');

if (process.argv[2] === 'make') {
  const dir = path.join(process.argv[3], 'projects', '-tmp-plumie-background');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${A}.jsonl`),
    you(A, 'a-u1', 0, 'Wait for the build, then look around the demo folder.')
    // one message: the shell and the two subagents run side by side
    + tool(A, 'a-a1', 1, 'toolu_bsleep', 'Bash', { command: 'sleep 40; echo done' }, 'msg_a1') // no description: its view shows the command once
    + rec(A, { type: 'assistant', uuid: 'a-a2', timestamp: ts(2), message: { id: 'msg_a1', role: 'assistant', content: [{ type: 'text', text: 'Two subagents meanwhile.' }] } })
    + tool(A, 'a-a3', 3, 'toolu_bfg', 'Agent', { description: 'Look around the demo folder', subagent_type: 'Explore', prompt: 'made-up' }, 'msg_a1')
    + tool(A, 'a-a4', 3, 'toolu_bbg', 'Agent', { description: 'Draft the notes', prompt: 'made-up', run_in_background: true }, 'msg_a1'));
  fs.writeFileSync(path.join(dir, `${B}.jsonl`),
    you(B, 'b-u1', 0, 'Run the slow tests.')
    + tool(B, 'b-a1', 1, 'toolu_bother', 'Bash', { command: 'sleep 60', description: 'Run the slow tests' }));
  elsewhere(process.argv[3], 7101, B, '/tmp/plumie-background'); // the other process that runs it
  const task = (tool_use_id, task_id) => ({ message: { type: 'system', subtype: 'task_started', tool_use_id, task_id, description: 'made-up' } });
  // the CLI registers a foreground step as a task about 2 s in: only then can it go
  writeScript(process.argv[3], 'background.mjs: made up', { [A]: { start: true, steps: [running(60000), task('toolu_bsleep', 'bsl1'), task('toolu_bfg', 'abfg1')] } });
  // the file the CLI writes the running foreground Bash's output to, found by its task id (decision 41; the scripted
  // backend's tasks root is <claude-dir>/tmp, the CLI's /tmp/claude-<uid>)
  const tasks = path.join(process.argv[3], 'tmp', '-tmp-plumie-background', A, 'tasks');
  fs.mkdirSync(tasks, { recursive: true });
  fs.writeFileSync(path.join(tasks, 'bsl1.output'), 'compiling 1 of 3\ncompiling 2 of 3\n');
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check, key } = c;
await c.load(`${url}#${A.slice(0, 8)}`, `__plumie.current() === '${A}' && __plumie.cur().items.some(i => i.id === 'toolu_bfg') && __plumie.cur().state.driven === true`);
const sentOf = await spySent(c);
const K = keyTable(key); // b, esc
const asking = () => ev(`(() => { const p = document.querySelector('.composer.asking .int-ask'); return p && getComputedStyle(p).display !== 'none' ? p.textContent : null; })()`);
const fgs = () => ev(`[...document.querySelectorAll('#log [data-fg]')].map(el => el.textContent.trim().split('\\n')[0])`);
const sent = () => sentOf('background', 'interrupt');
const BG = '.dock .c-row [data-box="bg"]';
const bgShown = () => ev(`(b => !!b && !b.hidden && getComputedStyle(b).display !== 'none')(document.querySelector('${BG}'))`);
const focused = () => ev('__plumie.focused()');
const setBox = (t) => ev(`(ta => { ta.value = ${JSON.stringify(t)}; ta.dispatchEvent(new Event('input')); })(document.getElementById('msg'))`);

check('no keyboard modes, nothing asked', (await ev('"mode" in document.body.dataset')) === false && (await asking()) === null);
// the live line names the turn's own step, the foreground subagent, as the panel does: kind tag and name, no Agent(…)
const liveText = () => ev(`document.querySelector('#log .liveln')?.textContent.trim().replace(/\\s+/g, ' ') ?? null`);
const liveKind = () => ev(`[...document.querySelectorAll('#log .liveln .kind')].map(k => k.className + ':' + k.textContent)`);
check('the live line names the running foreground subagent by its kind tag and name, not Agent(…)', (await liveText()) === 'Thinking helper Look around the demo folder'
  && JSON.stringify(await liveKind()) === JSON.stringify(['kind kd-sub:helper']), JSON.stringify([await liveText(), await liveKind()]));
// The rule breaks only for the mark and the words: on a wide and a narrow panel, nothing opaque between the
// live line and the point a few px past the label's last glyph, the middle of the rest, and the panel's right edge,
// while the last glyph itself sits on the break. Measured against the words' own range rect, through elementFromPoint.
const ruleClear = async (what) => {
  for (const width of [2000, 760]) {
    await c.cdp('Emulation.setDeviceMetricsOverride', { width, height: 820, deviceScaleFactor: 1, mobile: false });
    await sleep(120);
    const m = await ev(`(() => { const L = document.querySelector('#log .liveln'); L.scrollIntoView({ block: 'center' });
      const words = L.querySelector('summary, .lh'), r = document.createRange(); r.selectNodeContents(words);
      const rs = [...r.getClientRects()].filter(x => x.width), last = rs[rs.length - 1], box = L.getBoundingClientRect();
      const y = rs[0].top + parseFloat(getComputedStyle(words).lineHeight) / 2; // the rule's line: the first line's middle
      const opaque = x => { for (let el = document.elementFromPoint(x, y); el && el !== L; el = el.parentElement) { const bg = getComputedStyle(el).backgroundColor; if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return true; } return false; };
      const pts = [last.right + 10, (last.right + box.right) / 2, box.right - 3];
      return { onGlyph: opaque(last.right - 2), clear: pts.map(x => !opaque(x)), lines: rs.length, right: Math.round(last.right), edge: Math.round(box.right) }; })()`);
    check(`${what}, ${width}px: the rule shows from a few px past the words to the panel's edge`, m.onGlyph && m.clear.length === 3 && m.clear.every(Boolean), JSON.stringify(m));
  }
  await c.cdp('Emulation.clearDeviceMetricsOverride', {});
  await sleep(120);
};
await ruleClear('a subagent named');
check('the background subagent is flagged as background work', await ev(`__plumie.cur().items.some(i => i.id === 'toolu_bbg' && i.bg === true && i.state === 'running') && !__plumie.cur().items.find(i => i.id === 'toolu_bfg').bg`));
check('the steps that can go carry the mark, the background Agent not: the Bash fold line, the step in it, the live line', (await ev(`document.querySelectorAll('#log [data-fg]').length`)) === 3
  && (await ev(`!!document.querySelector('#log .ln.tool > details.fold > summary[data-fg]') && !!document.querySelector('#log .liveln[data-fg]')`)), await ev(`document.querySelectorAll('#log [data-fg]').length`));
const m = await fgs();
check('the marked steps: the Bash fold line, its step in it and the foreground subagent', m.length === 3 && /^Running a command/.test(m[0]) && /^Bash\(/.test(m[1]) && /Look around/.test(m[2]), JSON.stringify(m));
check('the background Agent is not marked', !(await ev(`[...document.querySelectorAll('#log .wgrid [data-fg]')].some(el => /Draft the notes/.test(el.textContent))`)));

// a running foreground Bash's shell view shows its output as it comes (decision 41, the author: "Shouldn't we just get
// stdout in such a case?"), and with no description the command once: "Command" over it, no "Command(<command>)".
// Opened as its live line opens it (a data-bg click), here from a stand-in: the live line names the subagent.
await ev(`(b => { b.dataset.bg = 'toolu_bsleep'; b.id = 'open-bsleep'; document.getElementById('log').append(b); b.click(); b.remove(); })(document.createElement('button'))`);
const SV = `(() => { const r = document.querySelector('#log .bg-run'); return r && { tool: r.querySelector(':scope > div .oneln')?.textContent, cmds: [...document.querySelectorAll('#log .bg-run .cmd')].map(x => x.textContent),
  text: document.getElementById('log').textContent, lines: (__plumie.term()?.lines || []).join('\\n') }; })()`;
check('its shell view streams its output: the lines so far in the terminal, no "Output shows when it finishes", no "didn\'t say"',
  await c.until(`(v => !!v && /compiling 2 of 3/.test(v.lines) && !/Output shows when|didn't say/.test(v.text))(${SV})`, 8000), JSON.stringify(await ev(SV)));
const sv = await ev(SV);
check('with no description its tool line is "Command" and the command shows once', sv.tool === 'Command' && JSON.stringify(sv.cmds) === JSON.stringify(['sleep 40; echo done']), JSON.stringify(sv));
fs.appendFileSync(path.join(process.argv[4], 'tmp', '-tmp-plumie-background', A, 'tasks', 'bsl1.output'), 'compiling 3 of 3\n');
check('what it prints next appends while it runs', await c.until(`(v => !!v && /compiling 3 of 3/.test(v.lines))(${SV})`, 8000), JSON.stringify(await ev(SV)));
await shot(c, path.join(stateDir, 'background-step-output.png'));
await clickOn(c, '.c-head [data-back]');
await c.until(`__plumie.view() === null && !!document.getElementById('msg') && !__plumie.restoring()`, 3000);
await sleep(200);

// the row's Send to background: there while a foreground step runs (the CLI registers it about 2 s in)
check('a foreground step runs: "Send to background" in the box\'s row, between Actions and Stop', await c.until(`__plumie.buttons().some(b => b.k === 'bg')`, 5000)
  && (await boxButtons(c)) === 'actions,bg,stop,send' && (await ev(`__plumie.buttons().find(b => b.k === 'bg').label`)) === 'Send to background' && (await bgShown()), await boxButtons(c));
await c.cdp('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(stateDir, 'background-asking.png'), Buffer.from(r.result.data, 'base64')));
const before = await ev(`document.querySelector('#log .ln.tool > details.fold > summary[data-fg]').getBoundingClientRect().top`);

// b, b only types
await ev('document.activeElement.blur()');
await K.b(); await K.b();
check('b, b types in the box: nothing asked, nothing sent', (await ev('document.getElementById("msg").value')) === 'bb' && (await focused()) === 'msg' && (await asking()) === null && (await sent()).length === 0);

// one click sends them; the box keeps the focus and its draft
await setBox('a draft');
await clickOn(c, BG);
const s1 = await sent();
check('Send to background: one click sends background {sid}', s1.length === 1 && s1[0].t === 'background' && s1[0].sid === A, JSON.stringify(s1));
check('it asks nothing, the box keeps the focus and its draft', (await asking()) === null && (await focused()) === 'msg' && (await ev('document.getElementById("msg").value')) === 'a draft', JSON.stringify([await asking(), await focused()]));
check('it moved nothing', (await ev(`document.querySelector('#log .ln.tool > details.fold > summary[data-fg]').getBoundingClientRect().top`)) === before);
await setBox('');

// the live line names a foreground Bash (the newest step, after a finished Read): the mark is on the live line
// only, not on its own step line; the earlier Bash and the subagent the live line doesn't name keep theirs where they are shown
const step = (o) => `(s => { const b = s.items.find(i => i.id === 'toolu_bsleep'); return { ...b, ...${JSON.stringify(o)} }; })(__plumie.cur())`;
const addLive = (o = {}) => ev(`(s => __plumie.inject({ t: 'items', sid: '${A}', agent: null, total: s.total + ['toolu_bread', 'toolu_blive'].filter(id => !s.items.some(i => i.id === id)).length, upsert: [${step({ id: 'toolu_bread', name: 'Read', verb: 'Read', obj: 'README.md', state: 'done', fg: false })}, ${step({ id: 'toolu_blive', obj: 'npm run build', ...o })}] }))(__plumie.cur())`);
await addLive();
await c.until(`!!document.querySelector('#log .liveln') && /Bash\\(npm run build\\)/.test(document.querySelector('#log .liveln').textContent)`);
const where = () => ev(`(() => { const g = document.querySelector('#log details.step[data-step="toolu_blive"]:not(.live)')?.closest('.ln.tool'); return {
  live: document.querySelector('#log .liveln')?.hasAttribute('data-fg'), group: !g || g.hasAttribute('data-fg') || !!g.querySelector('[data-fg]'),
  sleep: !!document.querySelector('#log .ln.tool > details.fold > summary[data-fg]:not(.liveln)') && /sleep 40/.test(document.querySelector('#log .ln.tool > details.fold > summary[data-fg]:not(.liveln)').closest('.ln.tool').textContent), agent: !!document.querySelector('#log .wgrid [data-fg]'),
  n: document.querySelectorAll('#log [data-fg]').length }; })()`);
const w0 = await where();
check('live line names the foreground Bash: the mark is on the live line, not its own step line (the earlier Bash: its fold line and its step)', w0.live === true && w0.group === false && w0.sleep === true && w0.agent === true && w0.n === 4, JSON.stringify(w0));
const m2 = await fgs();
check('three steps marked, the live line one of them, the earlier Bash on its fold line and its step', m2.length === 4 && m2.filter(t => /npm run build/.test(t)).length === 1 && /^Running npm run build/.test(m2[3]), JSON.stringify(m2));
check('the live line has no ring of its own: no highlight anymore', (await ev(`getComputedStyle(document.querySelector('#log .liveln')).boxShadow`)) === 'none');
await ev(`__plumie.redraw()`);
const w1 = await where();
check('after a redraw: its step line is not marked, the live line still is', w1.live === true && w1.group === false, JSON.stringify(w1));
await addLive({ obj: 'npm run build:all' }); // the live line re-renders
await c.until(`/build:all/.test(document.querySelector('#log .liveln')?.textContent || '')`);
const w2 = await where();
check('the live line re-rendered: it keeps the mark, the button stays', w2.live === true && w2.group === false && (await fgs()).length === 4 && (await bgShown()), JSON.stringify(w2));
await shot(c, path.join(stateDir, 'background-live.png'));

// the shell view of Claude's foreground step: its row has Send to background (and Stop, for the turn), and it acts there
await ev(`document.querySelector('#log .liveln[data-bg="toolu_blive"]').click()`);
check('the live line opens the step\'s shell view', await c.until(`__plumie.view() === 'toolu_blive' && !!document.querySelector('${BG}')`, 3000), await ev('__plumie.view()'));
check('its view\'s row: Send to background and Stop', await c.until(`__plumie.buttons().map(b => b.k).join() === 'bg,stop'`, 3000) && (await ev(`__plumie.buttons()[0].label`)) === 'Send to background', await boxButtons(c));
await clickOn(c, BG);
const s2 = await sent();
check('in the shell view: one click sends background {sid}, nothing asked', s2.length === 2 && s2[1].t === 'background' && s2[1].sid === A && (await asking()) === null, JSON.stringify(s2));
await clickOn(c, '.c-head [data-back]');
// back, the view is built again from the backend's items: the made-up steps above go, so wait for that first
await c.until(`__plumie.view() === null && !!document.getElementById('msg') && !__plumie.restoring() && !__plumie.cur().items.some(i => i.id === 'toolu_blive')`, 3000);
await sleep(200);
await addLive({ state: 'done', fg: false }); // the step ends: the live line names nothing
check('the step done: the live line carries no mark', await c.until(`!document.querySelector('#log .liveln')?.hasAttribute('data-fg')`));

// the live line (R5.5): while the main turn runs it names only the turn's own foreground step, never the
// background subagent from before (the panel shows that)
const upsert = (list) => ev(`(s => __plumie.inject({ t: 'items', sid: '${A}', agent: null, total: s.total + ${JSON.stringify(list.map(i => i.id))}.filter(id => !s.items.some(i => i.id === id)).length, upsert: ${JSON.stringify(list)} }))(__plumie.cur())`);
const iso = new Date().toISOString();
await upsert([{ id: 'toolu_bfg', k: 'tool', ts: iso, name: 'Agent', verb: 'Agent', obj: 'Look around the demo folder', state: 'done', toolUseId: 'toolu_bfg' }]);
await upsert([{ id: 'b-u2', k: 'you', ts: iso, text: 'And the changelog?' }]);
// no step named: "Thinking" and the model's phase only (R5.5, 2026-11-27)
check('a new turn thinking, a background subagent from before: just "Thinking waiting for Claude"', await c.until(`/^Thinking( waiting for Claude)?$/.test(document.querySelector('#log .liveln')?.textContent.replace(/\\s+/g, ' ').trim() ?? '')`), await liveText());
await ruleClear('"Thinking" alone');
await upsert([{ id: 'toolu_bnew', k: 'tool', ts: iso, name: 'Bash', verb: 'Bash', obj: 'git log -5', state: 'running', toolUseId: 'toolu_bnew' }]);
check('its foreground Bash: "Running" and the command, no Agent( and no kind tag', await c.until(`document.querySelector('#log .liveln')?.textContent.trim() === 'Running git log -5'`)
  && (await liveKind()).length === 0, await liveText());
await ruleClear('a Bash named');
await upsert([{ id: 'toolu_bnew', k: 'tool', ts: iso, name: 'Bash', verb: 'Bash', obj: 'git log -5', state: 'done', toolUseId: 'toolu_bnew' }]);

// the turn ending, or the steps going to the background some other way, takes the button away
check('the earlier foreground Bash still runs: the button shows', await bgShown());
await ev(`__plumie.inject({ t: 'session', id: '${A}', state: { ...__plumie.cur().state, status: 'idle', light: 'amber', tone: 'amber', word: 'Your turn', mark: 'stopped', since: Date.now() } })`);
check('the turn ending hides it (and Stop)', await c.until(`!__plumie.buttons().some(b => b.k === 'bg' || b.k === 'stop')`, 2000), await boxButtons(c));
await ev(`__plumie.inject({ t: 'session', id: '${A}', state: { ...__plumie.cur().state, status: 'busy', light: 'green', tone: 'green', word: 'Thinking', mark: 'work', since: Date.now() } })`);
check('the turn running again: it is back', await c.until(`__plumie.buttons().some(b => b.k === 'bg')`, 2000), await boxButtons(c));
await ev(`(s => __plumie.inject({ t: 'items', sid: '${A}', agent: null, total: s.total, upsert: s.items.filter(i => i.fg).map(i => { const { fg, ...rest } = i; return rest; }) }))(__plumie.cur())`);
check('the steps no longer foreground: it hides, Stop stays', await c.until(`__plumie.buttons().map(b => b.k).join() === 'actions,stop,send'`, 2000), await boxButtons(c));
check('nothing more sent', (await sent()).length === 2);

// the main turn over, a background subagent and shell running: no live line at all (2026-11-26); the panel and
// the sidebar show them, and the transcript ends with the turn's "Worked for" line
const bgShell = { toolUseId: 'toolu_bgsh', taskId: 'bgsh1', kind: 'shell', description: 'Serve the demo', command: 'npm run dev', timeout: 0, persistent: false, start: iso, status: 'running', summary: '', end: null };
const bgAgent = { id: 'abbg1', type: 'general-purpose', fork: false, description: 'Draft the notes', toolUseId: 'toolu_bbg', model: null, depth: 0, finished: false, running: true, review: false, stopped: false, start: iso, end: null, total: 0 };
await ev(`(s => __plumie.inject({ t: 'session', id: '${A}', agents: [...(s.agents || []).filter(a => a.toolUseId !== 'toolu_bbg'), ${JSON.stringify(bgAgent)}].map(a => a.toolUseId === 'toolu_bbg' || a.finished ? a : { ...a, finished: true, running: false }), background: [${JSON.stringify(bgShell)}],
  state: { ...s.state, status: 'idle', light: 'amber', tone: 'amber', word: 'Your turn', mark: 'stopped', since: Date.now() } }))(__plumie.cur())`);
await ev(`(s => __plumie.inject({ t: 'items', sid: '${A}', agent: null, total: s.total, upsert: [...s.items.filter(i => i.k === 'tool' && i.state === 'running').map(i => ({ ...i, state: 'done', fg: false })), { ...s.items.filter(i => i.k === 'you').pop(), workedMs: 42000 }] }))(__plumie.cur())`); // its turn_duration
check('the main turn over, a background shell and subagent running: no live line, the transcript ends with "Worked for"', await c.until(`!document.querySelector('#log .liveln') && /^Worked for /.test([...document.querySelectorAll('#log .log-inner > *')].filter(e => e.textContent.trim()).pop()?.textContent.trim() || '')`),
  JSON.stringify([await liveText(), await ev(`[...document.querySelectorAll('#log .log-inner > *')].slice(-2).map(e => e.className + ': ' + e.textContent.trim().slice(0, 80))`)]));
check('the panel shows what runs: Main conversation counts them (the shell once its card is due)', await c.until(`(document.querySelector('.rail .main-row .m')?.textContent || '') === '2 running in the background'`, 5000), await ev(`document.querySelector('.rail .main-row')?.textContent || ''`));

// a watcher is a monitor everywhere (decision 42, the author: "In bottom left it says command but in top right it's
// a monitor."): its card's tag, its sub-line, the background line counting by kind with each kind's own mark, and
// Close chat's note. An invented monitor beside the shell.
const bgMon = { toolUseId: 'toolu_bgmon', taskId: 'bgmon1', kind: 'monitor', description: 'Watch the deploy log', command: 'tail -f deploy.log', timeout: 0, persistent: false, start: iso, status: 'running', summary: '', end: null };
const setBg = (list, agentRuns = true) => ev(`(s => __plumie.inject({ t: 'session', id: '${A}', agents: (s.agents || []).map(a => a.toolUseId === 'toolu_bbg' ? { ...a, finished: !${agentRuns}, running: ${agentRuns} } : a), background: ${JSON.stringify(list)} }))(__plumie.cur())`);
const bgLine = () => ev(`document.querySelector('#bgline .txt')?.textContent ?? null`);
const kinds = () => ev(`(() => { const r = document.querySelector('#groups .row[data-id="${A}"]'), card = (k) => document.querySelector('.rail .now .card[data-bg="' + k + '"]'), sub = (k) => r?.querySelector('.r-agent[data-line="b:' + k + '"]');
  return { line: [...document.querySelectorAll('#bgline .marks .ind')].map(e => e.innerHTML), shellMark: card('toolu_bgsh')?.querySelector('.ind')?.innerHTML, monMark: card('toolu_bgmon')?.querySelector('.ind')?.innerHTML,
    shellSub: sub('toolu_bgsh')?.querySelector('.ind')?.innerHTML, monSub: sub('toolu_bgmon')?.querySelector('.ind')?.innerHTML, helperMark: document.querySelector('.rail .now .card[data-agent] .ind')?.innerHTML,
    shellTag: card('toolu_bgsh')?.querySelector('.m')?.textContent, monTag: card('toolu_bgmon')?.querySelector('.m')?.textContent, shellTip: sub('toolu_bgsh')?.title, monTip: sub('toolu_bgmon')?.title }; })()`);
await setBg([bgShell, bgMon]);
check('a helper, a command and a monitor: the background line counts each kind', await c.until(`document.querySelector('#bgline .txt')?.textContent === '1 helper, 1 command and 1 monitor running'`, 5000), await bgLine());
{
  const k = await kinds();
  check("the monitor's card reads monitor, the shell's command", /^monitor, started \d{1,2}:\d\d/.test(k.monTag || '') && /^command, started \d{1,2}:\d\d/.test(k.shellTag || ''), JSON.stringify([k.monTag, k.shellTag]));
  check("the background line has each kind's own mark, the cards' and the sub-lines' (the monitor's not the shell's)", k.monMark && k.shellMark && k.monMark !== k.shellMark && JSON.stringify(k.line) === JSON.stringify([k.helperMark, k.shellMark, k.monMark]) && k.monSub === k.monMark && k.shellSub === k.shellMark, JSON.stringify(k));
  check('the sub-lines say Monitor and Command on hover', k.monTip === 'Monitor' && k.shellTip === 'Command', JSON.stringify([k.monTip, k.shellTip]));
  await clickOn(c, '.c-head [data-close-chat]');
  const note = await c.until(`document.getElementById('close-note')?.textContent === 'Stops 1 helper, 1 command and 1 monitor.'`, 2000);
  check("Close chat's note names the monitor", note, await ev(`document.getElementById('close-note')?.textContent ?? null`));
  await K.esc();
  check('Esc puts Close chat back, nothing closed', await c.until(`document.querySelector('.c-head [data-close-chat]').textContent === 'Close chat'`, 2000) && !(await sentOf('close')).length, await ev(`document.querySelector('.c-head [data-close-chat]').textContent`));
}
await setBg([bgShell, bgMon], false);
check('the helper over: "1 command and 1 monitor running"', await c.until(`document.querySelector('#bgline .txt')?.textContent === '1 command and 1 monitor running'`, 8000), await bgLine());
if (process.env.PLUMIE_SHOTS) { await sleep(1000); fs.mkdirSync(process.env.PLUMIE_SHOTS, { recursive: true }); await shot(c, path.join(process.env.PLUMIE_SHOTS, `monitor-word-${process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light'}.png`)); }
await setBg([bgMon], false);
check('the monitor alone: "1 monitor running", with its mark', await c.until(`document.querySelector('#bgline .txt')?.textContent === '1 monitor running'`, 8000) && (k => k.line.length === 1 && k.line[0] === k.monMark)(await kinds()), JSON.stringify([await bgLine(), await kinds()]));
await setBg([bgShell]);
await c.until(`document.querySelector('#bgline .txt')?.textContent === '1 helper and 1 command running'`, 8000);

// a session Plumie doesn't drive: no button, and b types. Its Bash runs in the other process's
// foreground (no SDK task of Plumie's marks it `fg`: task_started reaches only the process that runs it)
await ev(`document.querySelector('.row[data-id="${B}"]').click()`); await ev('document.activeElement.blur()');
check('the other session: not driven, its Bash runs in the foreground', await c.until(`(s => s?.id === '${B}' && s.state.driven === false && s.items.some(i => i.id === 'toolu_bother' && i.state === 'running') && !s.background.some(b => b.toolUseId === 'toolu_bother'))(__plumie.cur())`),
  JSON.stringify(await ev(`(s => ({ current: __plumie.current(), driven: s?.state.driven, items: s?.items.map(i => [i.id, i.fg, i.state]), background: s?.background.map(b => b.toolUseId) }))(__plumie.cur())`)));
check('not driven: no Send to background and no Stop in its row', await c.until(`!__plumie.buttons().some(b => b.k === 'bg' || b.k === 'stop')`, 2000) && !(await bgShown()), await boxButtons(c));
await K.b();
check('not driven: b types, asks nothing and sends nothing', (await ev('document.getElementById("msg").value')) === 'b' && (await asking()) === null && (await sent()).length === 2);
await setBox('');

// Esc (2026-12-03, no modes): one Esc in the box stops Claude at once, with no question
await ev(`document.querySelector('.row[data-id="${A}"]').click()`);
await c.until(`__plumie.current() === '${A}' && !!document.getElementById('msg')`);
await ev(`__plumie.inject({ t: 'session', id: '${A}', state: { ...__plumie.cur().state, status: 'busy', light: 'green', tone: 'green', word: 'Thinking', mark: 'work', since: Date.now() } })`);
await c.until(`__plumie.buttons().some(b => b.k === 'stop')`, 2000);
await ev(`document.getElementById('msg').focus()`);
await K.esc();
const s3 = await sentOf('interrupt');
check('one Esc in the box: interrupt {sid}, no question', s3.length === 1 && s3[0].sid === A && (await asking()) === null, JSON.stringify(s3));
await sleep(50);
c.print(); c.close();
