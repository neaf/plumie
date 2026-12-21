// Close chat (R3.6, P3.15, decision 36), the header's button and ⌘W, on a made-up fixture with the scripted SDK.
// usage: node close.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node close.mjs <url> <state-dir> <claude-dir>
// Checks: Close chat in the header; on a working session the first press turns it into "Confirm?" in place, at the
// same width with the arrow where it was, red, its accessible name and tooltip following, a note under it naming what
// stops ("Stops Claude's turn, 2 helpers and 1 command."), said aloud; the second press closes. Esc (which then stops
// nothing), a click elsewhere, the focus moving away, a session switch and 4 s without a second press put it back with
// nothing sent; ⌘W confirms the same, and a click or a second ⌘W closes; x, x only types; the row goes, and Open chat
// brings it back in its place in its group; a scheduled task alone confirms with "Cancels 1 scheduled task."; an idle
// session closes at once, and one another process drives is removed at once; a new chat closes at once by ⌘W before
// its folder's pick and after (its row then goes), and leaves nothing in the backend's state (decision 57). Writes close-confirm.png, and with
// PLUMIE_SHOTS the header in both states as close-<state>-<theme>.png.
import fs from 'node:fs';
import path from 'node:path';
import { records, fresh, line, keyTable, spySent, serverSend, writeScript, running, terminal, clickOn, shot, CLOCK } from './helpers.mjs';

const A = 'c1c1c1c1-0000-4000-8000-0000000000c1'; // driven, working: a turn, two subagents and a shell
const C = 'c1c1c1c1-0000-4000-8000-0000000000c2'; // driven, idle
const B = 'c1c1c1c1-0000-4000-8000-0000000000c3'; // not driven: a terminal's Claude Code holds it
const D = 'c1c1c1c1-0000-4000-8000-0000000000c4'; // driven, idle, one scheduled task
const TASK = { id: 'd4d4d4d4', schedule: '0 9 * * 1-5', recurring: true, prompt: 'Look at the demo build.' };
const ts = fresh;
const { rec, you, said } = records('/tmp/plumie-close');
const result = (sid, uuid, s, id, toolUseResult, content) => rec(sid, { type: 'user', uuid, timestamp: ts(s), toolUseResult, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] } });

if (process.argv[2] === 'make') {
  const dir = path.join(process.argv[3], 'projects', '-tmp-plumie-close');
  fs.mkdirSync(path.join(dir, A, 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(dir, `${A}.jsonl`),
    you(A, 'a-u1', 0, 'Tidy the demo folder with two helpers.')
    + rec(A, { type: 'assistant', uuid: 'a-a1', timestamp: ts(1), message: { role: 'assistant', content: [
      { type: 'tool_use', id: 'toolu_c1', name: 'Agent', input: { description: 'Sort the demo images', subagent_type: 'general-purpose', prompt: 'made-up', run_in_background: true } },
      { type: 'tool_use', id: 'toolu_c2', name: 'Agent', input: { description: 'List the old notes', subagent_type: 'Explore', prompt: 'made-up', run_in_background: true } },
      { type: 'tool_use', id: 'toolu_csh', name: 'Bash', input: { command: 'npx serve demo', description: 'Serve the demo', run_in_background: true } }] } })
    + result(A, 'a-u2', 2, 'toolu_c1', { status: 'async_launched', agentId: 'cccc0001', description: 'd', prompt: 'p', outputFile: '/tmp/o1' }, 'Async agent launched successfully.')
    + result(A, 'a-u3', 2, 'toolu_c2', { status: 'async_launched', agentId: 'cccc0002', description: 'd', prompt: 'p', outputFile: '/tmp/o2' }, 'Async agent launched successfully.')
    + result(A, 'a-u4', 3, 'toolu_csh', { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'csh1' }, 'Started in the background.'));
  for (const [id, desc, tu] of [['cccc0001', 'Sort the demo images', 'toolu_c1'], ['cccc0002', 'List the old notes', 'toolu_c2']]) {
    fs.writeFileSync(path.join(dir, A, 'subagents', `agent-${id}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description: desc, toolUseId: tu, spawnDepth: 1 }));
    fs.writeFileSync(path.join(dir, A, 'subagents', `agent-${id}.jsonl`), line({ type: 'user', uuid: `${id}-u1`, timestamp: ts(2), isSidechain: true, agentId: id, message: { role: 'user', content: `${desc}.` } }));
  }
  fs.writeFileSync(path.join(dir, `${C}.jsonl`), you(C, 'c-u1', 0, 'Rename the demo notes.') + said(C, 'c-a1', 1, 'Renamed them.'));
  fs.writeFileSync(path.join(dir, `${B}.jsonl`), you(B, 'b-u1', 0, 'Read the demo notes.') + said(B, 'b-a1', 1, 'Read them.'));
  fs.writeFileSync(path.join(dir, `${D}.jsonl`), you(D, 'd-u1', 0, 'Check the demo build every weekday.') + said(D, 'd-a1', 1, 'Scheduled it.'));
  writeScript(process.argv[3], 'close.mjs: made up', {
    [A]: { start: true, steps: [running(60000)] },
    [C]: { start: true, state: { status: 'idle', ago: 60000 } },
    [D]: { start: true, state: { status: 'idle', ago: 60000 }, steps: [{ after: 500, crons: [TASK] }] },
  });
  terminal(process.argv[3], 90003, B, '/tmp/plumie-close'); // B: a terminal's Claude Code holds it
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
// a group with three, the working session in the middle, stored before the page loads
await serverSend(url, { t: 'newGroup', sid: A, onto: C, group: 'g-close', name: 'Demo work' }, { t: 'moveSession', sid: B, after: A });
const c = await connect();
const { ev, check, key } = c;
const dialogs = [];
c.onEvent((m) => { if (m.method === 'Page.javascriptDialogOpening') { dialogs.push(m.params.type); c.cdp('Page.handleJavaScriptDialog', { accept: false }); } });
await c.load(`${url}#${A.slice(0, 8)}`, `(s => s?.id === '${A}' && s.state.driven === true && s.agents.length === 2)(__plumie.cur()) && __plumie.data().filter(s => s.id === '${B}' || s.id === '${C}' || s.id === '${D}').length === 3`);
const sent = await spySent(c);
const K = keyTable(key);
const CLOSE = '.c-head [data-close-chat]';
const WORDS = "Stops Claude's turn, 2 helpers and 1 command.";
const WARN = 'Press again to close the chat; Claude stops working on it.';
// the button as shown: its label, width, the arrow's left edge, red or not, its tooltip, the note under it, the spoken line
const look = () => ev(`(() => { const b = document.querySelector('${CLOSE}'), m = document.querySelector('.c-head [data-head-menu]'), n = document.getElementById('close-note');
  const r = b.getBoundingClientRect();
  return { label: b.textContent, w: Math.round(r.width * 100) / 100, arrow: Math.round(m.getBoundingClientRect().left * 100) / 100, red: b.classList.contains('confirm') && getComputedStyle(b).color !== getComputedStyle(m).color,
    title: b.title, note: n && !n.hidden && n.getClientRects().length ? n.textContent : null, said: document.getElementById('close-say')?.textContent ?? null, prompt: __plumie.prompt() }; })()`);
// the accessible name the browser computes for the button (CDP Accessibility)
const axName = async () => {
  const { root } = (await c.cdp('DOM.getDocument', { depth: 0 })).result;
  const { nodeId } = (await c.cdp('DOM.querySelector', { nodeId: root.nodeId, selector: CLOSE })).result;
  return (await c.cdp('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })).result?.nodes?.[0]?.name?.value;
};
const closes = () => sent('close');
const cmdW = () => key('w', { meta: true, code: 'KeyW', vk: 87 });
const interrupts = () => sent('interrupt');
const group = () => ev(`[...document.querySelectorAll('#groups [data-group="g-close"] .row')].map(r => r.dataset.id)`);
const show = async (id) => { await ev(`document.querySelector('.row[data-id="${id}"]').click()`); await ev('document.activeElement.blur()'); return c.until(`__plumie.current() === '${id}' && !!__plumie.mounted()`); };
const headShot = async (name) => {
  if (!process.env.PLUMIE_SHOTS) return;
  fs.mkdirSync(process.env.PLUMIE_SHOTS, { recursive: true });
  const r = await ev(`(b => ({ x: b.x, y: b.y, width: b.width, height: b.height + 40 }))(document.querySelector('.c-head').getBoundingClientRect())`);
  await shot(c, path.join(process.env.PLUMIE_SHOTS, `close-${name}-${process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light'}.png`), r);
};

const plain = await look();
check('Close chat in the header, titled with ⌘W, not asking', plain.label === 'Close chat' && plain.title === 'Close chat (⌘W)' && plain.note === null && plain.prompt === null && (await axName()) === 'Close chat', JSON.stringify(plain));
check('no keyboard modes', (await ev('"mode" in document.body.dataset')) === false);
check('the group holds the three sessions in order', JSON.stringify(await group()) === JSON.stringify([C, A, B]), JSON.stringify(await group()));
await headShot('plain');

// x, x only types
await ev('document.activeElement.blur()');
await K.x(); await K.x();
check('x, x types in the box: nothing asked, nothing sent', (await ev('document.getElementById("msg").value')) === 'xx' && (await look()).prompt === null && (await closes()).length === 0);
await ev(`(t => { t.value = ''; t.dispatchEvent(new Event('input')); })(document.getElementById('msg'))`);

// Esc first, well inside the 4 s: on a loaded machine the shots below can outlast them, and an Esc after that stops Claude
await clickOn(c, CLOSE);
const on = await look();
await K.esc();
const esc = await look();
check('the first click on a working session: "Confirm?" in red, nothing sent', on.label === 'Confirm?' && on.red && on.prompt === 'close' && (await closes()).length === 0, JSON.stringify(on));
check('Esc puts it back: nothing sent, Claude not stopped', esc.label === 'Close chat' && esc.prompt === null && esc.note === null && esc.said === '' && esc.w === plain.w && (await closes()).length === 0 && (await interrupts()).length === 0, JSON.stringify(esc));

await clickOn(c, CLOSE);
const on2 = await look(), ax = await axName();
check('the same width, the arrow where it was', on2.w === plain.w && on2.arrow === plain.arrow, JSON.stringify([plain.w, on2.w, plain.arrow, on2.arrow]));
check('the note under it names what stops', on2.note === WORDS, on2.note);
check('its accessible name, tooltip and spoken line follow', ax === 'Confirm?' && on2.title === `${WARN} ${WORDS}` && on2.said === `${WARN} ${WORDS}`, JSON.stringify([ax, on2.title, on2.said]));
await shot(c, path.join(stateDir, 'close-confirm.png'));
await headShot('confirm');
await clickOn(c, '#log .log-inner');
check('a click elsewhere puts it back', (await look()).prompt === null && (await closes()).length === 0);

await ev(`document.querySelector('${CLOSE}').focus()`);
await clickOn(c, CLOSE);
check('asking with the focus on it', (await look()).prompt === 'close' && (await ev(`document.activeElement === document.querySelector('${CLOSE}')`)));
await ev(`document.getElementById('msg').focus()`);
check('the focus moving away puts it back', (await look()).prompt === null && (await closes()).length === 0);

// the page's 4 s timer on the fake clock (docs/Page checks.md "No wall-clock assertions in --page")
await ev(CLOCK);
await clickOn(c, CLOSE);
const held = await ev(`__clock.tick(3900) && __plumie.prompt()`), gone = await ev(`__clock.tick(100) && __plumie.prompt() === null`);
await ev(`__clock.restore()`);
check('4 s without a second press put it back: still asking at 3.9 s, back at 4 s (the page\'s clock)', held === 'close' && gone === true && (await look()).label === 'Close chat' && (await closes()).length === 0, JSON.stringify({ held, gone }));

await clickOn(c, CLOSE); await K.next();
check('switching sessions puts it back', await c.until(`__plumie.current() !== '${A}'`) && (await look()).prompt === null && (await closes()).length === 0, await ev('__plumie.current()'));
await K.prev();
check('back on the working session', await c.until(`__plumie.current() === '${A}' && !!__plumie.mounted()`));
check('it is not carried over', (await look()).label === 'Close chat');

// ⌘W asks the same; then a click closes, with no dialog
await ev(`window.confirm = () => { window.__confirmed = true; return true; }`);
const { title } = await ev('__plumie.cur()'); // Open chat names it so
await ev('document.activeElement.blur()');
await cmdW();
const w1 = await look();
// the helpers and the command still run; the scripted turn may have gone quiet by now on a loaded machine
check('⌘W asks the same', w1.label === 'Confirm?' && /^Stops (Claude's turn, )?2 helpers and 1 command\.$/.test(w1.note) && (await closes()).length === 0, JSON.stringify(w1));
await clickOn(c, CLOSE);
const s1 = await closes();
check('a click on Confirm? sends close {sid}', s1.length === 1 && s1[0].sid === A, JSON.stringify(s1));
check('no confirm dialog', dialogs.length === 0 && (await ev('window.__confirmed === undefined')), JSON.stringify(dialogs));
check('the row is gone from the sidebar and another session shows', await c.until(`!document.querySelector('.row[data-id="${A}"]') && !!__plumie.current() && __plumie.current() !== '${A}'`));
check('the group keeps its place for it', JSON.stringify(await group()) === JSON.stringify([C, B]) && (await ev(`__plumie.layout().groups[0].ids.includes('${A}')`)));

// back through Open chat, in its place in its group
await ev(`document.getElementById('past-chats').click()`);
check('Open chat lists it', await c.until(`[...document.querySelectorAll('#pc-list .pc .t')].some(n => n.textContent === ${JSON.stringify(title)})`));
await key('Enter', { code: 'Enter', vk: 13 });
check('opening it shows it', await c.until(`__plumie.current() === '${A}' && !!__plumie.mounted()`));
check('it is back between the same two sessions', JSON.stringify(await group()) === JSON.stringify([C, A, B]), JSON.stringify(await group()));

// an idle session: nothing to stop, it closes at once
await show(C);
await ev(`__plumie.inject({ t: 'mcp', sid: '${C}', servers: [], reading: false })`); // what the page keeps for the chat: its connections
const keptBefore = await ev(`!!__plumie.mcpFrame('${C}')`);
await clickOn(c, CLOSE);
const s2 = await closes();
check('an idle session: Close chat closes at once, no Confirm?', s2.length === 2 && s2[1].sid === C && (await ev('__plumie.prompt()')) === null, JSON.stringify(s2));
check('the idle session\'s row goes', await c.until(`!document.querySelector('.row[data-id="${C}"]')`));
check('what the page kept for it goes with it: its connections frame', keptBefore && (await ev(`__plumie.mcpFrame('${C}') === null`)), String(keptBefore));
// a session another process drives: only removed from Plumie, at once, by ⌘W too
await show(B);
check('the other session is not driven', await c.until(`__plumie.current() === '${B}' && __plumie.cur().state.driven === false`));
await ev('document.activeElement.blur()');
await cmdW();
const s3 = await closes();
check('not driven: ⌘W removes it at once, no Confirm?', s3.length === 3 && s3[2].sid === B && (await ev('__plumie.prompt()')) === null, JSON.stringify(s3));
check('the other process\'s session: its row goes', await c.until(`!document.querySelector('.row[data-id="${B}"]')`));
// a scheduled task alone: ⌘W confirms, a second ⌘W closes
await show(D);
check('the scheduled task reaches the page', await c.until(`(__plumie.cur().crons || []).length === 1`, 10000));
await ev('document.activeElement.blur()');
await cmdW();
const d1 = await look();
check('a scheduled task: ⌘W asks, the note says it is cancelled', d1.label === 'Confirm?' && d1.note === 'Cancels 1 scheduled task.' && d1.w === plain.w && (await closes()).length === 3, JSON.stringify(d1));
await headShot('task');
await cmdW();
const s4 = await closes();
check('a second ⌘W closes it', s4.length === 4 && s4[3].sid === D, JSON.stringify(s4));
check('nothing stopped Claude along the way', (await interrupts()).length === 0);

// a new chat (decisions 47, 57): ⌘W closes it at once, before its folder's pick and after, and nothing of it stays
const stateHas = (id) => fs.readFileSync(path.join(stateDir, 'state.json'), 'utf8').includes(id);
const fresh1 = async () => { await key('n', { meta: true, code: 'KeyN', vk: 78 }); await c.until(`__plumie.cur()?.id.startsWith('new-') && __plumie.folderList().shown`); return ev('__plumie.current()'); };
const N1 = await fresh1();
await cmdW();
const s5 = await closes();
check('a new chat with no folder: ⌘W closes it at once, no Confirm?', s5.length === 5 && s5[4].sid === N1 && (await ev('__plumie.prompt()')) === null && await c.until(`!__plumie.data().some(s => s.id === '${N1}')`), JSON.stringify(s5));
const N2 = await fresh1();
await clickOn(c, '#fl-card [data-fl-pick="new"]');
check('its folder picked: it has its row', await c.until(`__plumie.cur().newFolder === true && !!document.querySelector('.row[data-id="${N2}"]')`));
await sleep(1200); // the store writes at most once a second
check('the backend keeps it in its state', stateHas(N2));
await cmdW();
const s6 = await closes();
check('then ⌘W closes it at once, no Confirm?, its row goes', s6.length === 6 && s6[5].sid === N2 && (await ev('__plumie.prompt()')) === null && await c.until(`!document.querySelector('.row[data-id="${N2}"]')`), JSON.stringify(s6));
await sleep(1200);
check('nothing of either stays: not in the backend\'s state, no folder made', !stateHas(N1) && !stateHas(N2) && !fs.existsSync(path.join(stateDir, 'Plumie')));
await sleep(50);
c.print(); c.close();
