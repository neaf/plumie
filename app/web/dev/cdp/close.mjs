// Close chat (R3.6, P3.15), the header's button and ⌘W, on a made-up fixture with the scripted SDK.
// usage: node close.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node close.mjs <url> <state-dir> <claude-dir>
// Checks: Close chat in the header; on a working session it asks in the message box, naming what will stop, with
// Close and Cancel, and ⌘W asks the same; Cancel, a click elsewhere, a session switch and Esc (which then stops
// nothing) cancel it; a letter under it sends nothing; x, x only types; Close sends `close {sid}` with no dialog, the
// row goes, and the Open list brings it back in its place in its group; an idle session closes at once, and one
// another process drives is removed at once, with no question. Writes close-asking.png.
import fs from 'node:fs';
import path from 'node:path';
import { records, fresh, line, keyTable, spySent, serverSend, writeScript, running, terminal, clickOn } from './helpers.mjs';

const A = 'c1c1c1c1-0000-4000-8000-0000000000c1'; // driven, working: a turn, two subagents and a shell
const C = 'c1c1c1c1-0000-4000-8000-0000000000c2'; // driven, idle
const B = 'c1c1c1c1-0000-4000-8000-0000000000c3'; // not driven: a terminal's Claude Code holds it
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
  writeScript(process.argv[3], 'close.mjs: made up', { [A]: { start: true, steps: [running(60000)] }, [C]: { start: true, state: { status: 'idle', ago: 60000 } } });
  terminal(process.argv[3], 90003, B, '/tmp/plumie-close'); // B: a terminal's Claude Code holds it
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
// a group with all three, the working session in the middle, stored before the page loads
await serverSend(url, { t: 'newGroup', sid: A, onto: C, group: 'g-close', name: 'Demo work' }, { t: 'moveSession', sid: B, after: A });
const c = await connect();
const { ev, check, key } = c;
const dialogs = [];
c.onEvent((m) => { if (m.method === 'Page.javascriptDialogOpening') { dialogs.push(m.params.type); c.cdp('Page.handleJavaScriptDialog', { accept: false }); } });
await c.load(`${url}#${A.slice(0, 8)}`, `(s => s?.id === '${A}' && s.state.driven === true && s.agents.length === 2)(__plumie.cur()) && __plumie.data().filter(s => s.id === '${B}' || s.id === '${C}').length === 2`);
const sent = await spySent(c);
const K = keyTable(key);
const asking = () => ev(`(() => { const p = document.querySelector('.composer.asking .int-ask'); return p && getComputedStyle(p).display !== 'none' ? p.textContent : null; })()`);
const closes = () => sent('close');
const ASK = "Close this chat? Claude stops working on it. Claude's turn, 2 helpers and 1 command in the background will stop.";
const askText = async () => (await ev(`(() => { const p = document.querySelector('.composer.asking .int-ask'); if (!p) return null; const q = p.cloneNode(true); q.querySelector('.ask-acts')?.remove(); return q.textContent.replace(/\\s+/g, ' ').trim(); })()`));
const askBtns = () => ev(`[...document.querySelectorAll('.composer.asking .int-ask [data-ask]')].map(b => b.dataset.ask + ':' + b.textContent).join(',')`);
const CLOSE = '.c-head [data-close-chat]';
const cmdW = () => key('w', { meta: true, code: 'KeyW', vk: 87 });
const interrupts = () => sent('interrupt');
const group = () => ev(`[...document.querySelectorAll('#groups [data-group="g-close"] .row')].map(r => r.dataset.id)`);
const show = async (id) => { await ev(`document.querySelector('.row[data-id="${id}"]').click()`); await ev('document.activeElement.blur()'); return c.until(`__plumie.current() === '${id}' && !!__plumie.mounted()`); };

check('Close chat in the header, titled with ⌘W', (await ev(`(b => b && b.textContent + '|' + b.title)(document.querySelector('${CLOSE}'))`)) === 'Close chat|Close chat (⌘W)', await ev(`document.querySelector('.c-head')?.innerHTML.slice(0, 300)`));
check('no keyboard modes, nothing asked', (await ev('"mode" in document.body.dataset')) === false && (await asking()) === null && (await ev('__plumie.prompt()')) === null);
check('the group holds the three sessions in order', JSON.stringify(await group()) === JSON.stringify([C, A, B]), JSON.stringify(await group()));

// x, x only types
await ev('document.activeElement.blur()');
await K.x(); await K.x();
check('x, x types in the box: nothing asked, nothing sent', (await ev('document.getElementById("msg").value')) === 'xx' && (await asking()) === null && (await closes()).length === 0);
await ev(`(t => { t.value = ''; t.dispatchEvent(new Event('input')); })(document.getElementById('msg'))`);

await clickOn(c, CLOSE);
check('Close chat on a working session: the question in the box names what will stop', (await askText()) === ASK && (await ev('__plumie.prompt()')) === 'close', await askText());
check('its buttons: Close and Cancel', (await askBtns()) === 'yes:Close,no:Cancel', await askBtns());
check('nothing sent yet', (await closes()).length === 0);
await c.cdp('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(stateDir, 'close-asking.png'), Buffer.from(r.result.data, 'base64')));
await K.j();
check('a letter under it sends nothing and types nothing', (await closes()).length === 0 && (await ev('document.getElementById("msg").value')) === '');
await clickOn(c, '.composer.asking [data-ask="no"]');
check('Cancel: the question goes, nothing sent, the box focused', (await asking()) === null && (await ev('__plumie.prompt()')) === null && (await closes()).length === 0 && (await ev('__plumie.focused()')) === 'msg', JSON.stringify([await asking(), await ev('__plumie.focused()')]));

await clickOn(c, CLOSE);
await clickOn(c, '#log .log-inner');
check('a click elsewhere cancels it', (await asking()) === null && (await closes()).length === 0);

await clickOn(c, CLOSE); await K.next();
check('switching sessions cancels it', await c.until(`__plumie.current() !== '${A}'`) && (await asking()) === null && (await closes()).length === 0, await ev('__plumie.current()'));
await K.prev();
check('back on the working session', await c.until(`__plumie.current() === '${A}' && !!__plumie.mounted()`));
check('the question not carried over', (await asking()) === null);
await cmdW();
check('⌘W asks the same', (await askText()) === ASK, await askText());
await K.esc();
check('Esc under it only cancels it: nothing sent, Claude not stopped', (await asking()) === null && (await closes()).length === 0 && (await interrupts()).length === 0);

// the working session closes with Close, with no dialog
await ev(`window.confirm = () => { window.__confirmed = true; return true; }`);
const { title } = await ev('__plumie.cur()'); // the Open list names it so
await clickOn(c, CLOSE);
await clickOn(c, '.composer.asking [data-ask="yes"]');
const s1 = await closes();
check('Close: sends close {sid}', s1.length === 1 && s1[0].sid === A, JSON.stringify(s1));
check('no confirm dialog', dialogs.length === 0 && (await ev('window.__confirmed === undefined')), JSON.stringify(dialogs));
check('the row is gone from the sidebar and another session shows', await c.until(`!document.querySelector('.row[data-id="${A}"]') && !!__plumie.current() && __plumie.current() !== '${A}'`));
check('the group keeps its place for it', JSON.stringify(await group()) === JSON.stringify([C, B]) && (await ev(`__plumie.layout().groups[0].ids.includes('${A}')`)));

// back through Past chats, in its place in its group
await ev(`document.getElementById('past-chats').click()`);
check('Past chats lists it', await c.until(`[...document.querySelectorAll('#pc-list .pc .t')].some(n => n.textContent === ${JSON.stringify(title)})`));
await key('Enter', { code: 'Enter', vk: 13 });
check('opening it shows it', await c.until(`__plumie.current() === '${A}' && !!__plumie.mounted()`));
check('it is back between the same two sessions', JSON.stringify(await group()) === JSON.stringify([C, A, B]), JSON.stringify(await group()));

// an idle session: nothing to stop, it closes at once
await show(C);
await clickOn(c, CLOSE);
const s2 = await closes();
check('an idle session: Close chat closes at once, no question', s2.length === 2 && s2[1].sid === C && (await asking()) === null, JSON.stringify(s2));
check('its row goes', await c.until(`!document.querySelector('.row[data-id="${C}"]')`));
// a session another process drives: only removed from Plumie, at once, by ⌘W too
await show(B);
check('the other session is not driven', await c.until(`__plumie.current() === '${B}' && __plumie.cur().state.driven === false`));
await ev('document.activeElement.blur()');
await cmdW();
const s3 = await closes();
check('not driven: ⌘W removes it at once, no question', s3.length === 3 && s3[2].sid === B && (await asking()) === null, JSON.stringify(s3));
check('its row goes', await c.until(`!document.querySelector('.row[data-id="${B}"]')`));
check('nothing stopped Claude along the way', (await interrupts()).length === 0);
await sleep(50);
c.print(); c.close();
