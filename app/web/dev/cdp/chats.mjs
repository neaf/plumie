// Chats and folders (Plumie P1.1, P2.1-P2.6, P7.8, P8.1-P8.4, P8.9), on a made-up fixture with the scripted SDK.
// usage: node chats.mjs make <claude-dir>   writes the fixture and its state (run.sh does this first)
//        node chats.mjs <url> <state-dir> <claude-dir>
// Checks, acting through the buttons and window.__plumie: the sidebar's rows in Plumie's words, under "Not in a group" with no group;
// New chat makes one empty chat with no folder and no row, and shows the folder list above the box, nothing picked,
// the focus on the list itself, the new folder's row last (decisions 47, 57): the box is inactive ("Select a folder to
// start", Send off), keys typed at once reach no box, no Cancel, Esc and a press outside leave it, ↓ and ↑ move in it
// and ↓ never leaves it for the box; switching away and back, New chat, ⌘N and a reload keep the list, the focus on it;
// Close chat closes it at once and leaves nothing (no state, folder or transcript). A second new chat: Enter and Space
// on the list pick nothing; "Add a folder…" without a picker says so, with the dev fallback's folder it is added and
// picked: the chat gets its row ("New chat", first), the box the focus and the keys, the backend's state keeps it, and
// a reload keeps its row and folder; its first message goes. A third: Recipes first, a click on it picks, then Send.
// A fourth: picked, then Close chat closes it at once, its row and state gone. A fifth: "Make a new folder for this
// chat" reached with ↓ ↓ ↓ and picked with Enter reads with Change, Cancel and Esc close the list then; the first message makes the dated folder in the chats folder, the header
// then reads "Works in <name>" with Open folder; Copy session ID (decision 59), greyed and skipped before it, then the
// bare id on a stubbed clipboard from the menu, its keys and the / list, and its failure toast; Rename with Save and Cancel; no group line; Move to group… from the menu and the / list, with New group…, an
// existing group and Not in a group's heading; a group's Edit: rename, Move up, Remove group; Past chats in the card's
// place, its search with no match and a match, a past chat opened back; Close chat shows the next chat; a missing
// folder: no note on the row (decision 30), the header's word, the box's line, Continue in another folder through the folder list,
// "Continued in <name>"; Change folder (decision 61): before the first message /cd opens the list and /cd <path> picks
// it or says it isn't there; after it the menu's Change folder… opens the list, /cd <path> asks in place, Esc leaves
// it, Enter on Continue goes on in the new folder with "Continued in <name>", nothing sent to Claude; closing every
// chat leaves an empty one. Writes chats-*.png.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { records, keyTable, spySent, serverSend, clickOn, fromHeadMenu, writeScript, shot as shotTo, keepShot } from './helpers.mjs';

const G = 'c4a7c4a7-0000-4000-8000-0000000000a1'; // open, in "garden"
const L = 'c4a7c4a7-0000-4000-8000-0000000000a2'; // open, in "lisbon"
const B = 'c4a7c4a7-0000-4000-8000-0000000000a3'; // open, its folder "Book club" moved away
const P = 'c4a7c4a7-0000-4000-8000-0000000000a4'; // closed: a past chat
const ago = (days) => (s) => new Date(Date.now() - days * 86_400_000 + s * 1000).toISOString();
const REPLY = [{ after: 200, append: [{ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Here is the summary.' }] } }] },
  { message: { type: 'result', subtype: 'success', is_error: false, result: '', num_turns: 1 } }, { message: { type: 'system', subtype: 'session_state_changed', state: 'idle' } }];

if (process.argv[2] === 'make') {
  const claude = process.argv[3], state = path.dirname(claude), fx = path.join(state, 'fx');
  for (const d of ['garden', 'lisbon', 'letters', 'Recipes']) fs.mkdirSync(path.join(fx, d), { recursive: true });
  const write = (cwd, sid, days, body) => {
    const dir = path.join(claude, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, `${sid}.jsonl`);
    fs.writeFileSync(f, body);
    const t = new Date(Date.now() - days * 86_400_000); fs.utimesSync(f, t, t);
  };
  const chat = (dir, sid, days, ask, answer) => { const cwd = path.join(fx, dir), { you, said } = records(cwd, ago(days)); write(cwd, sid, days, you(sid, `${sid}-u`, 0, ask) + said(sid, `${sid}-a`, 1, answer)); };
  chat('garden', G, 1, 'Garden club notes: one-page summary', 'Here is a one-page summary.');
  chat('lisbon', L, 2, 'Lisbon trip, four days in April', 'I have a plan with a day trip.');
  chat('Book club', B, 3, 'Book club reading list', 'The list is in reading-list.md.');
  chat('letters', P, 5, 'Cover letter for the library job', 'Here is the second draft.');
  writeScript(claude, 'chats.mjs: made up', {}, { onSend: REPLY });
  const at = Date.now();
  fs.writeFileSync(path.join(state, 'state.json'), JSON.stringify({ version: 1, open: [
    { id: G, cwd: path.join(fx, 'garden'), openedAt: at - 3000, closedAt: null },
    { id: L, cwd: path.join(fx, 'lisbon'), openedAt: at - 2000, closedAt: null },
    { id: B, cwd: path.join(fx, 'Book club'), openedAt: at - 1000, closedAt: null },
    { id: P, cwd: path.join(fx, 'letters'), openedAt: at - 9000, closedAt: at - 8000 },
  ], layout: { groups: [], others: [B, L, G] } }));
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, state, claudeDir] = process.argv.slice(2);
const fx = path.join(state, 'fx'), PICK = path.join(state, 'pick-folder');
// a folder under fx as the page sends it: as is, or from `~` when the state folder is in the home folder (CI's is)
const inFx = (p, name) => { const a = path.join(fx, name), h = os.homedir(); return p === a || (a.startsWith(`${h}/`) && p === `~${a.slice(h.length)}`); };
const c = await connect();
const { ev, check, key, until } = c;
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false });
await c.load(`${url}#${G.slice(0, 8)}`, `__plumie.current() === '${G}' && !!__plumie.mounted() && __plumie.data().length === 3`);
const sent = await spySent(c);
const K = keyTable(key);
const cmdN = () => key('n', { meta: true, code: 'KeyN', vk: 78 });
const type = (text) => c.cdp('Input.insertText', { text });
const shot = (name) => shotTo(c, `${state}/chats-${name}.png`);
// an element's words as read: each button's label its own word
const text = (sel) => ev(`(e => { if (!e) return ''; const q = e.cloneNode(true); q.querySelectorAll('button, small').forEach(b => b.prepend(' ')); return q.textContent.replace(/\\s+/g, ' ').trim(); })(document.querySelector(${JSON.stringify(sel)}))`);
const rowText = (sid) => text(`.row[data-id="${sid}"] .r-state`);
const fl = () => ev('__plumie.folderList()');
const L8 = () => ev('JSON.stringify(__plumie.layout())');

// ---------- the list: Plumie's words, under "Not in a group" while there is no group ----------
// a finished turn has no status word and no age, with the still grey square (P8.2, decision 27, 2026-12-04)
const quietRow = (sid) => `(r => !!r && !r.classList.contains('empty') && !r.querySelector('.r-state') && /<rect/.test(r.querySelector('.r-side .ind')?.innerHTML ?? '') && !r.querySelector('.r-side .ind .rot, .r-side .ind .bounce') && !r.querySelector('.r-side').title)(document.querySelector('.row[data-id="${sid}"]'))`;
check('a finished chat\'s row has no status word and the grey square', (await ev(quietRow(G))) && JSON.stringify(await ev(`__plumie.row('${G}')`)) === JSON.stringify({ word: '', mark: 'stopped', tone: 'amber' }), await ev(`document.querySelector('.row[data-id="${G}"]')?.outerHTML`));
check('no group: the "Not in a group" heading shows all the same (R4.3)', (await ev(`[...document.querySelectorAll('#groups .th')].map(t => t.textContent.trim()).join('|')`)) === 'Not in a group' && (await ev(`document.querySelectorAll('#groups .row').length`)) === 3);
// the foot (decisions 29, 43): the look switch at its left, then Open chat, then New chat at its right;
// the tab order is the same; the head holds only the title
check('the foot: the look switch, Open chat, New chat at its right; the head only "Plumie"', JSON.stringify(await ev(`[...document.querySelectorAll('.side-foot button')].map(b => b.id)`)) === '["theme","past-chats","new"]'
  && (await ev(`(() => { const f = document.querySelector('.side-foot').getBoundingClientRect(), n = document.getElementById('new').getBoundingClientRect(), p = document.getElementById('past-chats').getBoundingClientRect(), t = document.getElementById('theme').getBoundingClientRect(); return Math.abs(n.top - p.top) < 2 && t.right < p.left && p.right <= n.left && f.right - n.right < 16; })()`))
  && (await ev(`!document.querySelector('.side-head button') && !document.getElementById('help') && !document.getElementById('side-copy')`)),
  JSON.stringify(await ev(`[...document.querySelectorAll('.side-foot .btn')].map(b => b.textContent)`)));

// ---------- New chat: one empty chat ----------
await clickOn(c, '#new');
check('New chat makes an empty chat and shows it, the focus in its folder list', await until(`__plumie.cur()?.id.startsWith('new-') && __plumie.focused() === 'fl-card'`), JSON.stringify(await ev('[__plumie.current(), __plumie.focused()]')));
const N = await ev('__plumie.current()');
// a chat with no folder yet has no row: it gets one with its folder's pick (P8.1, decision 57)
check('it has no row yet; the other rows stay, none of them current', !(await ev(`!!document.querySelector('.row[data-id="${N}"]')`))
  && (await ev(`document.querySelectorAll('#groups .row').length`)) === 3 && !(await ev(`!!document.querySelector('#groups .row[aria-current="true"]')`)));
check('its header: the title "New chat", no folder line yet', (await text('.c-head .c-title')) === 'New chat' && !(await ev(`!!document.querySelector('.c-head .c-works')`)));
// no chat starts in a folder you didn't choose (decision 45): it has none, and New chat opens the list at once
const sendBtn = () => ev(`(b => b && { disabled: b.disabled, title: b.title })(document.querySelector('.dock [data-box="send"]'))`);
check('it asked for a chat with no folder, first in the list', (m => m.cwd === '' && !m.newFolder && m.first === true)((await sent('newSession'))[0]) && (await ev('__plumie.cur().cwd')) === '' && !(await ev('__plumie.cur().newFolder')), JSON.stringify(await sent('newSession')));
// nothing preselected or marked (decision 47, 2026-12-09), and the focus on the list itself, no row of it (decision 57)
const stopsText = () => ev(`[...document.querySelectorAll('#fl-card .fo-pick, #fl-card [data-fl-add]')].map(b => b.textContent.trim()).join('|')`);
const nothingOn = () => ev(`!document.querySelector('#fl-card .fo.on') && document.activeElement?.id === 'fl-card'`);
const boxOff = () => ev(`(t => t.disabled && t.placeholder === 'Select a folder to start' && t.closest('.composer').classList.contains('nofolder'))(document.getElementById('msg'))`);
check('New chat opens the folder list above the box, nothing picked, the focus on the list; with none added it leads with Add a folder…, the new folder last', await until(`__plumie.folderList().shown`)
  && (await text('#fl-card .fl-h')) === 'Where this chat works' && (await nothingOn())
  && (await stopsText()) === 'Add a folder…|Make a new folder for this chat'
  && (await ev(`!!document.querySelector('#fl-card .fo-new [data-fl-pick="new"]') && parseFloat(getComputedStyle(document.querySelector('#fl-card .fo-new')).borderTopWidth) === 1`))
  && !(await ev(`!!document.getElementById('works')`)), await stopsText());
check('the box is inactive until a pick: "Select a folder to start", Send off with why', (await boxOff()) && JSON.stringify(await sendBtn()) === JSON.stringify({ disabled: true, title: 'Select a folder for this chat first' }), JSON.stringify(await sendBtn()));
await shot('empty');
// the list stays until a pick (decision 47): no Cancel, Esc and a press outside leave it; the box takes no typing
const msgVal = () => ev(`document.getElementById('msg').value`);
check('the list has no Cancel, and lies above the box, not over it', !(await ev(`!!document.querySelector('[data-fl-cancel]')`))
  && (await ev(`document.getElementById('fl-card').getBoundingClientRect().bottom <= document.querySelector('.dock .composer').getBoundingClientRect().top + 1`)));
await K.h(); await K.i(); await K.space(); await type('A draft'); await sleep(150);
check('keys typed at once reach no box: it stays empty, the focus stays on the list, nothing picked or sent', (await msgVal()) === '' && (await nothingOn())
  && (await sent('chooseFolder')).length === 0 && (await sent('send')).length === 0, JSON.stringify([await msgVal(), await ev('__plumie.focused()')]));
await clickOn(c, '.dock .composer'); await sleep(150);
check('a press on the box doesn\'t make it take typing', (await ev('__plumie.focused()')) !== 'msg' && (await boxOff()));
await K.esc(); await sleep(150);
check('Esc doesn\'t close it; no folder, nothing sent', (await fl()).shown && !(await ev(`!!document.getElementById('works')`)) && (await ev('__plumie.cur().cwd')) === ''
  && (await sent('chooseFolder')).length === 0 && (await sent('send')).length === 0);
await clickOn(c, '.c-head .c-title'); await sleep(150);
check('a press outside doesn\'t close it', (await fl()).shown);
await K.a(); await sleep(100);
check('a letter typed then brings the focus back to the list, still not the box', (await nothingOn()) && (await msgVal()) === '', await ev('__plumie.focused()'));
await K.down();
check('↓ from the list goes to its top row, Add a folder…, picking nothing', (await ev(`document.activeElement?.matches('#fl-card [data-fl-add]')`)) === true && (await sent('chooseFolder')).length === 0, await ev('document.activeElement?.outerHTML'));
await K.down();
check('↓ goes to the new folder\'s row, picking nothing', (await ev(`document.activeElement?.dataset.flPick`)) === 'new' && (await sent('chooseFolder')).length === 0);
await K.down();
check('↓ from the last row stays there: the box takes nothing yet', (await ev(`document.activeElement?.dataset.flPick`)) === 'new' && (await boxOff()));
await K.up();
check('↑ goes back up', (await ev(`document.activeElement?.matches('#fl-card [data-fl-add]')`)) === true);
// switching to another chat and back, New chat and ⌘N: the list is there, the focus on it
await clickOn(c, `.row[data-id="${G}"]`); await until(`__plumie.current() === '${G}'`);
check('another chat shows no folder list', !(await fl()).shown && !(await ev(`!!document.getElementById('fl-card')`)));
await clickOn(c, '#new'); await sleep(150);
check('New chat goes back to the same chat: its list shown, nothing picked, the focus on the list', await until(`__plumie.current() === '${N}' && __plumie.folderList().shown`) && (await nothingOn()) && (await boxOff()));
await cmdN(); await sleep(150);
check('New chat and ⌘N again show the same chat, no second one', (await ev('__plumie.current()')) === N && (await sent('newSession')).length === 1 && (await ev(`__plumie.data().filter(s => s.id.startsWith('new-')).length`)) === 1 && (await fl()).shown);
// a reload with it open: the list is back, still no row
await c.load(`${url}`, `__plumie.current() === '${N}' && !!__plumie.mounted()`);
await ev('__plumie.spy()');
check('after a reload the list is back, nothing picked, the focus on it, no row', await until(`__plumie.folderList().shown && document.activeElement?.id === 'fl-card'`) && (await nothingOn()) && (await boxOff())
  && !(await ev(`!!document.querySelector('.row[data-id="${N}"]')`)), JSON.stringify([await fl(), await ev('__plumie.focused()')]));
// Close chat: the only way out without a pick; it goes at once and leaves nothing
const stateHas = (id) => fs.readFileSync(path.join(state, 'state.json'), 'utf8').includes(id);
// the store writes at most once a second: its next write, within 3 s
const stateSoon = async (id, on = true) => { for (let i = 0; i < 30; i++) { if (stateHas(id) === on) return true; await sleep(100); } return false; };
const files = (d) => fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).length : 0;
const before = files(path.join(claudeDir, 'projects'));
check('Close chat works on it', (await ev(`document.querySelector('.c-head [data-close-chat]')?.disabled`)) === false);
await clickOn(c, '.c-head [data-close-chat]');
check('Close chat closes it at once, no confirm; another chat shows', await until(`!__plumie.data().some(s => s.id === '${N}') && !!__plumie.current() && !__plumie.current().startsWith('new-')`), JSON.stringify(await ev('[__plumie.current(), __plumie.closeConfirming?.()]')));
await sleep(1200);
check('it leaves nothing: not in the backend\'s state, no folder made, no transcript, nothing sent', !stateHas(N) && !fs.existsSync(path.join(state, 'Plumie'))
  && files(path.join(claudeDir, 'projects')) === before && (await sent('send')).length === 0 && (await sent('chooseFolder')).length === 0,
  JSON.stringify([fs.readFileSync(path.join(state, 'state.json'), 'utf8').split(N).map(x => x.slice(-80)).join(' @@ '), fs.existsSync(path.join(state, 'Plumie')), files(path.join(claudeDir, 'projects')), before, (await sent('send')).length, (await sent('chooseFolder')).length]));

// ---------- the pick: the chat gets its row and is kept, and the box takes the focus ----------
await clickOn(c, '#new');
check('New chat makes a second one, its list shown', await until(`__plumie.cur()?.id.startsWith('new-') && __plumie.current() !== '${N}' && __plumie.folderList().shown`));
const N2 = await ev('__plumie.current()');
// Enter as a keyboard types it, with its '\r' (K.enter has none): a focused button takes it as a click
const enter = async () => { const base = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  await c.cdp('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: '\r' }); await c.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); };
await enter(); await K.space(); await sleep(300);
check('Enter and Space on the list itself pick nothing and make nothing', (await nothingOn()) && (await sent('chooseFolder')).length === 0 && (await ev('__plumie.cur().cwd')) === ''
  && !(await ev('__plumie.cur().newFolder')) && !fs.existsSync(path.join(state, 'Plumie')), JSON.stringify([await ev('__plumie.focused()'), await sent('chooseFolder')]));
await clickOn(c, '[data-fl-add]');
check('Add a folder… with no picker says so, the list stays, nothing sent', await until(`/folder picker/.test(document.querySelector('#fl-card .fl-err')?.textContent || '')`) && (await fl()).shown && (await sent('send')).length === 0);
fs.writeFileSync(PICK, `${fx}/Recipes\n`);
await clickOn(c, '[data-fl-add]');
check('with the fallback\'s folder: added and picked, nothing sent', await until(`/Recipes$/.test(__plumie.cur().cwd) && !__plumie.folderList().shown`, 8000)
  && JSON.stringify((await fl()).added) === JSON.stringify([`${fx}/Recipes`]) && (await sent('chooseFolder')).at(-1)?.cwd === `${fx}/Recipes`
  && (await sent('send')).length === 0, JSON.stringify([await fl(), await sent('send')]));
fs.rmSync(PICK);
const rowOf = (sid) => text(`.row[data-id="${sid}"] .r-title`);
check('the pick gives it its row, "New chat", first under Not in a group, and the current one', await until(`!!document.querySelector('.row[data-id="${N2}"][aria-current="true"]')`)
  && (await rowOf(N2)) === 'New chat' && (await ev(`document.querySelector('#groups .others .row')?.dataset.id`)) === N2, await ev(`document.getElementById('groups').innerHTML.slice(0, 400)`));
check('the box takes the focus and typing; the line names the folder with Change', await until(`__plumie.focused() === 'msg' && !document.getElementById('msg').disabled`)
  && (await ev(`document.getElementById('msg').placeholder`)) === 'Ask Claude…' && (await text('#works')) === 'Works in: Recipes Change', JSON.stringify([await ev('__plumie.focused()'), await text('#works')]));
await K.h(); await K.i();
check('keys typed now land in the box', (await msgVal()) === 'hi', await msgVal());
check('the backend keeps it from the pick, in its state', await stateSoon(N2));
await sleep(400);
keepShot(await shot('picked-row'));
check('the list is kept as the page\'s ui state', await until(`__plumie.sent('ui').some(m => JSON.stringify(m.patch.folders) === ${JSON.stringify(JSON.stringify([`${fx}/Recipes`]))})`, 3000));
// a reload keeps it: its row, its folder, the box ready
await sleep(800); // the draft reaches the backend (ui-state.js)
await c.load(`${url}`, `__plumie.current() === '${N2}' && !!__plumie.mounted()`);
await ev('__plumie.spy()');
check('after a reload its row is there, its folder kept, the box ready with its draft', await until(`!!document.querySelector('.row[data-id="${N2}"]') && !document.getElementById('msg').disabled`)
  && (await rowOf(N2)) === 'New chat' && /Recipes$/.test(await ev('__plumie.cur().cwd')) && !(await fl()).shown && (await msgVal()) === 'hi', JSON.stringify([await fl(), await msgVal()]));
await ev(`(t => { t.focus(); t.value = ''; t.dispatchEvent(new Event('input')); })(document.getElementById('msg'))`);
await type('Make a shopping list from these recipes.');
await K.enter();
check('the first message goes: the chat starts in Recipes, the box empty', await until(`!__plumie.cur().id.startsWith('new-') && document.getElementById('msg').value === ''`, 8000)
  && (await sent('send')).length === 1 && (await sent('send'))[0].text === 'Make a shopping list from these recipes.', JSON.stringify(await ev('__plumie.current()')));
await clickOn(c, '#new');
check('a third new chat: Recipes first, Add a folder…, the new folder last; nothing picked, the focus on the list', await until(`__plumie.cur()?.id.startsWith('new-') && __plumie.folderList().shown && __plumie.folderList().rows.length === 1`)
  && (await nothingOn()) && (await boxOff()) && (await stopsText()) === 'Recipes|Add a folder…|Make a new folder for this chat', await stopsText());
keepShot(await shot('stay-list'));
await clickOn(c, '#fl-card [data-fl-pick="0"]');
const N3 = await ev('__plumie.current()');
check('a click on Recipes picks it: its row, the box focused, nothing sent', await until(`/Recipes$/.test(__plumie.cur().cwd) && !!document.querySelector('.row[data-id="${N3}"]') && __plumie.focused() === 'msg'`, 8000)
  && (await sent('chooseFolder')).length === 1 && (await sent('send')).length === 1, JSON.stringify(await sent('send')));
await type('Which of these recipes are quick?');
await clickOn(c, '.dock [data-box="send"]');
check('Send sends its first message', await until(`!__plumie.cur().id.startsWith('new-') && __plumie.sent('send').length === 2`, 8000) && (await sent('send'))[1].text === 'Which of these recipes are quick?');
// Close chat after a pick: at once, its row goes, nothing of it stays
await clickOn(c, '#new');
await until(`__plumie.cur()?.id.startsWith('new-') && __plumie.folderList().shown`);
const N4 = await ev('__plumie.current()');
await clickOn(c, '#fl-card [data-fl-pick="0"]');
check('another pick: its row', await until(`!!document.querySelector('.row[data-id="${N4}"]')`, 8000));
check('it is in the backend\'s state', await stateSoon(N4));
const before4 = files(path.join(claudeDir, 'projects'));
await clickOn(c, '.c-head [data-close-chat]');
check('Close chat closes it at once, no confirm; its row goes', await until(`!__plumie.data().some(s => s.id === '${N4}') && !document.querySelector('.row[data-id="${N4}"]') && !!__plumie.current() && !__plumie.current().startsWith('new-')`));
check('it leaves nothing: not in the backend\'s state, no transcript, nothing sent', (await stateSoon(N4, false)) && files(path.join(claudeDir, 'projects')) === before4 && (await sent('send')).length === 2);
await clickOn(c, '#new');
await until(`__plumie.cur()?.id.startsWith('new-') && __plumie.folderList().shown`);

// ---------- once a folder is picked: Change, and the list closes as any list ----------
// a row the user moved to on purpose: ↓ to the top, then ↓ ↓ to the new folder, then Enter picks it
await K.down(); await K.down(); await K.down();
check('↓ ↓ ↓ from the list reach the new folder\'s row, nothing picked yet', (await ev(`document.activeElement?.dataset.flPick`)) === 'new' && (await sent('chooseFolder')).length === 2);
await enter();
check('Enter on it picks "Make a new folder for this chat": the line names it with Change, Send no longer greyed for it', await until(`!__plumie.folderList().shown && __plumie.cur().newFolder === true`)
  && (await text('#works')) === 'Works in: a new folder for this chat Change' && (await sent('chooseFolder')).at(-1)?.newFolder === true
  && (await sendBtn()).title === 'Send (Enter)', JSON.stringify([await text('#works'), await sendBtn()]));
await clickOn(c, '[data-fl-change]');
check('Change opens the list with it picked', await until(`__plumie.folderList().shown`) && (await ev(`document.querySelector('#fl-card .fo.on .n')?.textContent`)) === 'Make a new folder for this chat');
await clickOn(c, '[data-fl-cancel]');
check('with a folder picked, Cancel closes it', await until(`!__plumie.folderList().shown`));
await clickOn(c, '[data-fl-change]'); await until(`__plumie.folderList().shown`);
check('the list has Recipes, with Remove from list', (await text('#fl-card .fo:not(.on) [data-fl-remove]')) === 'Remove from list' && (await fl()).rows[0]?.name === 'Recipes');
await shot('folders');
await K.esc();
check('with a folder picked, Esc closes it too', await until(`!__plumie.folderList().shown`) && (await text('#works')) === 'Works in: a new folder for this chat Change');

// ---------- Copy session ID before the first message (decision 59): greyed, skipped by the keys, no `/` row ----------
await ev(`(() => { window.__copied = []; navigator.clipboard.writeText = t => { window.__copied.push(t); return Promise.resolve(); }; return true; })()`);
const copyItem = () => ev(`(b => b && { off: b.getAttribute('aria-disabled'), title: b.title, op: getComputedStyle(b).opacity })(document.querySelector('#head-menu [data-h="copy-id"]'))`);
await clickOn(c, '.c-head [data-head-menu]'); await until(`__plumie.head().menu`);
const ci = await copyItem();
check('a folder-picked chat before its first message shows Copy session ID greyed, its tooltip saying there is no session yet', ci?.off === 'true' && /^No session yet/.test(ci.title) && +ci.op < 1, JSON.stringify(ci));
await clickOn(c, '#head-menu [data-h="copy-id"]'); await sleep(200);
check('a click on it copies nothing and the menu stays open', (await ev('window.__copied.length')) === 0 && await ev('__plumie.head().menu'));
await ev(`document.querySelector('#head-menu .hm-it:not([aria-disabled])').focus()`);
for (let i = 0; i < 6; i++) await K.down();
check('↓ stops at Connections, before the greyed item', (await ev(`document.activeElement?.dataset?.k`)) === 'connections', await ev(`document.activeElement?.dataset?.k`));
await K.esc();
await ev(`document.getElementById('msg').focus()`); await K.slash(); await type('copy');
check('the / list has no Copy session ID row then', await until(`!document.getElementById('slash').hidden`) && !(await ev(`[...document.querySelectorAll('#slash .it .n')].some(n => n.textContent.includes('Copy session ID'))`)));
await K.esc(); await ev(`(t => { t.value = ''; t.dispatchEvent(new Event('input')); })(document.getElementById('msg'))`);

// ---------- the first message: its own dated folder ----------
await ev(`document.getElementById('msg').focus()`);
await type('Turn these notes into a summary.');
check('with a folder picked, Send is on', (await sendBtn()).disabled === false);
await K.enter();
check('the first message makes the chat\'s folder in the chats folder', await until(`!!__plumie.cur()?.cwd && !__plumie.cur().id.startsWith('new-')`, 8000)
  && fs.readdirSync(path.join(state, 'Plumie')).some((n) => /^\d{4}-\d\d-\d\d \d\d\.\d\d$/.test(n)), JSON.stringify(await ev('__plumie.cur()?.cwd')));
const S = await ev('__plumie.current()'), dated = fs.readdirSync(path.join(state, 'Plumie'))[0];
check('the header reads "Works in <its name>" with Open folder, its last line, no group line (decision 53); the line over the box is gone', await until(`!document.getElementById('works')`)
  && (await text('.c-head .c-works')) === `Works in ${dated} Open folder` && await ev(`!document.querySelector('.c-head .c-group') && document.querySelector('.c-head > .c-meta:last-of-type')?.classList.contains('c-works') && !/group/i.test([...document.querySelectorAll('.c-head > p')].map(p => p.textContent).join())`));
check('the row works, then shows no status word', await until(quietRow(S), 8000), await rowText(S));
await clickOn(c, '.c-head [data-h="open-folder"]');
check('Open folder asks to open the chat\'s folder', await until(`__plumie.sent('openFolder').some(m => m.sid === '${S}')`));

// ---------- the chat's menu: Close chat's arrow (decision 25) ----------
const menuText = () => ev(`[...document.querySelectorAll('#head-menu .hm-it')].map(b => b.textContent).join('|')`);
const focusK = () => ev(`document.activeElement?.dataset?.k ?? document.activeElement?.id ?? ''`);
const shownActs = () => ev(`[...document.querySelectorAll('.c-head .c-acts button')].filter(b => b.getClientRects().length).map(b => b.textContent || b.getAttribute('aria-label')).join('|')`);
check('the header holds Close chat and its arrow, the menu shut', (await shownActs()) === 'Close chat|More for this chat' && (await ev(`document.querySelector('.c-head [data-head-menu]')?.getAttribute('aria-expanded')`)) === 'false'
  && !(await ev('__plumie.head().menu')), await shownActs());
await clickOn(c, '.c-head [data-head-menu]');
check('a click on the arrow opens the menu: Find, Rename…, Move to group…, Change folder… (decision 61), Change model… (what runs beside it), Change mode… (the mode beside it), Connections, Copy session ID, its first item focused', await until(`__plumie.head().menu`) && /^Find⌘F\|Rename…\|Move to group…\|Change folder…\|Change model….+\|Change mode….+\|Connections\|Copy session ID$/.test(await menuText()) && (await focusK()) === 'find', await menuText());
await K.esc();
check('Esc closes it, the focus back on the arrow, nothing else closed', !(await ev('__plumie.head().menu')) && (await focusK()) === 'more' && (await ev('__plumie.current()')) === S, await focusK());
await K.down();
check('↓ on the arrow opens it with Find focused', await until(`__plumie.head().menu`) && (await focusK()) === 'find', await focusK());
await K.down(); await K.down(); await K.down(); await K.down(); await K.down(); await K.down();
check('↓ moves down to Connections', (await focusK()) === 'connections', await focusK());
await K.down();
check('… then to Copy session ID, enabled once the chat has its session', (await focusK()) === 'copy-id' && !(await ev(`document.activeElement.hasAttribute('aria-disabled')`)), await focusK());
await K.down();
check('… and stays there', (await focusK()) === 'copy-id', await focusK());
await K.up(); await K.up();
check('↑ moves up to Change mode…', (await focusK()) === 'mode', await focusK());
await K.tab();
check('Tab closes it', await until(`!__plumie.head().menu`), await focusK());
await clickOn(c, '.c-head [data-head-menu]'); await until(`__plumie.head().menu`);
await clickOn(c, '#log');
check('a click elsewhere closes it', await until(`!__plumie.head().menu`));
await clickOn(c, '.c-head [data-head-menu]'); await until(`__plumie.head().menu`);
await K.g();
check('a letter closes it and types in the box', await until(`!__plumie.head().menu && document.activeElement?.id === 'msg' && document.getElementById('msg').value.endsWith('g')`), await ev(`document.getElementById('msg').value`));
await ev(`(t => { t.value = t.value.slice(0, -1); t.dispatchEvent(new Event('input')); })(document.getElementById('msg'))`);

// ---------- Copy session ID (decision 59): the bare id on the clipboard (stubbed above), a toast; the / row the same ----------
const toastText = () => ev(`document.getElementById('toast').classList.contains('show') ? document.getElementById('toast').textContent : ''`);
await ev(`(() => { window.__copied = []; navigator.clipboard.writeText = t => { window.__copied.push(t); return Promise.resolve(); }; return true; })()`);
await fromHeadMenu(c, '[data-h="copy-id"]');
check('Copy session ID puts the chat\'s session id, bare, on the clipboard and says "Session ID copied"', await until(`window.__copied.length === 1`) && (await ev('window.__copied[0]')) === S
  && (await until(`document.getElementById('toast').textContent === 'Session ID copied'`)) && !(await ev('__plumie.head().menu')), JSON.stringify([await ev('window.__copied'), S, await toastText()]));
await clickOn(c, '.c-head [data-head-menu]'); await until(`__plumie.head().menu`);
await K.down(); await K.down(); await K.down(); await K.down(); await K.down(); await K.down(); await K.down(); await K.enter();
check('Enter on it from the keys copies it too', await until(`window.__copied.length === 2`) && (await ev('window.__copied[1]')) === S, JSON.stringify(await ev('window.__copied')));
await ev(`document.getElementById('msg').focus()`); await K.slash(); await type('copy');
check('the / list has "Copy session ID" first for "copy"', await until(`document.querySelector('#slash .it .n')?.textContent.trim() === 'Copy session ID'`), await ev(`document.querySelector('#slash .it .n')?.textContent`));
await K.enter();
check('Enter on the / row runs the same copy and takes the /… from the box', await until(`window.__copied.length === 3`) && (await ev('window.__copied[2]')) === S && (await ev(`document.getElementById('msg').value`)) === '', JSON.stringify(await ev('window.__copied')));
await ev(`navigator.clipboard.writeText = () => Promise.reject(new Error('denied'))`);
await fromHeadMenu(c, '[data-h="copy-id"]');
check('a failed copy says "Couldn\'t copy the session ID"', await until(`document.getElementById('toast').textContent === "Couldn't copy the session ID"`), await toastText());

// ---------- Rename ----------
await clickOn(c, '.c-head [data-head-menu]'); await until(`__plumie.head().menu`);
await K.down(); await K.enter();
check('Rename… from the keyboard (↓, Enter) turns the title into a field with Save and Cancel, focused', await until(`__plumie.head().renaming && document.activeElement?.id === 'title-input'`)
  && (await text('.c-head .c-edit')) === 'Save Cancel' && !(await ev('__plumie.head().menu')));
await K.esc();
check('Esc cancels it', !(await ev('__plumie.head().renaming')) && !(await sent('rename')).length);
await fromHeadMenu(c, '[data-h="rename"]');
check('Rename… by a click does the same', await until(`__plumie.head().renaming && document.activeElement?.id === 'title-input'`));
await ev(`document.getElementById('title-input').select()`);
await type('Garden summary, December');
await clickOn(c, '.c-head [data-h="rename-save"]');
check('Save renames it: the header and the row', await until(`document.querySelector('.c-head .c-title')?.textContent === 'Garden summary, December' && document.querySelector('.row[data-id="${S}"] .r-title')?.textContent === 'Garden summary, December'`, 8000)
  && (await sent('rename')).at(-1)?.title === 'Garden summary, December', await text('.c-head .c-title'));

// ---------- the header in a window 900 wide with a long title (decision 25), light and dark, the menu shut and open ----------
// shots in the state folder, copied to PLUMIE_SHOTS when set
const LONG = 'Garden club notes: a one-page summary of the autumn meeting, the seed swap and who brings what to the December potluck';
const rename = async (title) => { await fromHeadMenu(c, '[data-h="rename"]'); await until(`document.activeElement?.id === 'title-input'`); await ev(`document.getElementById('title-input').select()`); await type(title); await K.enter(); await until(`document.querySelector('.c-head .c-title')?.textContent === ${JSON.stringify(title)}`, 8000); };
await rename(LONG);
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 900, height: 820, deviceScaleFactor: 2, mobile: false }); await sleep(200);
const geo = () => ev(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), t = r('.c-head > .c-title'), a = r('.c-head .c-acts'), m = r('.c-head .c-works'), cl = r('.c-head .c-close'), mo = r('.c-head .c-more');
  return { titleLines: Math.round(t.height / parseFloat(getComputedStyle(document.querySelector('.c-head > .c-title')).lineHeight)), actsTop: Math.abs(a.top - t.top) < 4, metaPastActs: m.right > a.left + 1, gap: mo.left - cl.right, arrowW: mo.width, sameH: Math.abs(mo.height - cl.height) < 0.5 }; })()`);
const g9 = await geo();
check('900 wide: the long title wraps whole, the buttons on its line, Works in runs under them, the arrow a separate half at least 30 px wide',
  g9.titleLines >= 2 && g9.actsTop && g9.metaPastActs && g9.gap < 0 && g9.arrowW >= 30 && g9.sameH && !(await ev(`document.querySelector('.c-head > .c-title').textContent.endsWith('…')`)), JSON.stringify(g9));
const headShot = async (name) => { const r = await ev(`(() => { const t = document.querySelector('#conv .thread').getBoundingClientRect(); return { x: t.x, y: t.y, width: t.width, height: 300 }; })()`); keepShot(await shotTo(c, path.join(state, `chats-header-${name}.png`), r), `header-${name}.png`); };
for (const theme of ['light', 'dark']) {
  await c.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] }); await sleep(250);
  await headShot(`${theme}-closed`);
  await clickOn(c, '.c-head [data-head-menu]'); await until(`__plumie.head().menu`); await sleep(100);
  await headShot(`${theme}-open`);
  await K.esc();
}
await c.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false }); await sleep(200);
await rename('Garden summary, December');
check('Enter in the name field saves it, back to the short title', (await ev(`document.querySelector('.c-head .c-title')?.textContent`)) === 'Garden summary, December');

// ---------- Move to group…: the chat menu's item and the / list's (decision 53) ----------
await fromHeadMenu(c, '[data-h="groups"]');
check('Move to group… in the menu lists Not in a group, picked and focused, and New group…; the menu shut', await until(`__plumie.head().groupList`)
  && (await ev(`[...document.querySelectorAll('#group-list .fo .n')].map(n => n.textContent).join('|')`)) === 'Not in a group|New group…' && (await text('#group-list .fo.on .n')) === 'Not in a group'
  && (await ev(`document.activeElement?.closest('.fo')?.classList.contains('on')`)) && !(await ev('__plumie.head().menu')));
await K.esc();
check('Esc closes the group list, nothing moved', await until(`!__plumie.head().groupList`) && !(await sent('moveToGroup', 'ownGroup')).length);
await ev(`document.getElementById('msg').focus()`);
await type('/move');
check('/move narrows the / list to Move to group…', await until(`document.querySelector('#slash .it .n')?.textContent === 'Move to group…'`), await ev(`document.querySelector('#slash .it .n')?.textContent`));
await K.enter();
check('Enter runs it: the same group list, the box empty', await until(`__plumie.head().groupList`) && (await ev(`document.getElementById('msg').value`)) === ''
  && (await ev(`[...document.querySelectorAll('#group-list .fo .n')].map(n => n.textContent).join('|')`)) === 'Not in a group|New group…');
await clickOn(c, '#group-list [data-h="group-new"]');
await until(`document.activeElement?.id === 'gp-input'`);
await type('Holidays');
await clickOn(c, '#group-list [data-h="group-save"]');
check('New group… with Save: a group of this chat; Not in a group\'s heading shows', await until(`__plumie.layout().groups.some(g => g.name === 'Holidays' && g.ids.includes('${S}'))`)
  && await until(`[...document.querySelectorAll('#groups .g-name')].map(n => n.textContent).join('|') === 'Holidays|Not in a group'`) && !(await ev(`!!document.querySelector('.c-head .c-group')`)), await L8());
await clickOn(c, `.row[data-id="${L}"]`);
await until(`__plumie.current() === '${L}'`);
await fromHeadMenu(c, '[data-h="groups"]');
await until(`__plumie.head().groupList`);
await clickOn(c, '#group-list [data-gp-pick]:not([data-gp-pick="others"])');
check('picking a group moves the chat into it, by start order', await until(`(g => g && g.ids.join() === '${S},${L}')(__plumie.layout().groups.find(g => g.name === 'Holidays'))`) && !(await ev('__plumie.head().groupList')), await L8());
await clickOn(c, `.row[data-id="${G}"]`);
await until(`__plumie.current() === '${G}'`);
await fromHeadMenu(c, '[data-h="groups"]'); await until(`__plumie.head().groupList`);
await clickOn(c, '#group-list [data-h="group-new"]'); await until(`document.activeElement?.id === 'gp-input'`);
await type('Home'); await until(`document.getElementById('gp-input')?.value === 'Home' && document.activeElement?.id === 'gp-input'`); await K.enter();
check('Enter saves a new group too', await until(`__plumie.layout().groups.map(g => g.name).join() === 'Holidays,Home'`), await L8() + JSON.stringify([await sent('ownGroup'), await ev('[__plumie.current(), __plumie.head(), document.activeElement?.id]'), await ev('__plumie.received("ack").slice(-3)')]));
await shot('groups');

// ---------- a group's Edit ----------
const editOf = (name) => `[...document.querySelectorAll('#groups .group')].find(g => g.querySelector('.g-name')?.textContent === '${name}')`;
await ev(`${editOf('Home')}.querySelector('[data-g="edit"]').click()`);
check('Edit opens the name field with Save, Cancel, Move up, Move down, Remove group', await until(`document.activeElement?.id === 'g-input'`)
  && (await ev(`[...document.querySelectorAll('.g-edit button')].map(b => b.textContent + (b.disabled ? '-' : '')).join('|')`)) === 'Save|Cancel|Move up|Move down-|Remove group'
  && /Remove group moves its chat to Not in a group\./.test(await text('.g-edit .note')));
await shot('edit');
await clickOn(c, '.g-edit [data-g="up"]');
check('Move up puts it first', await until(`__plumie.layout().groups.map(g => g.name).join() === 'Home,Holidays'`), await L8());
await ev(`${editOf('Holidays')}.querySelector('[data-g="edit"]').click()`);
await until(`document.activeElement?.id === 'g-input'`);
await ev(`document.getElementById('g-input').select()`); await type('Spring trip');
await clickOn(c, '.g-edit [data-g="save"]');
check('Save renames the group', await until(`__plumie.layout().groups.map(g => g.name).join() === 'Home,Spring trip'`), await L8());
await ev(`${editOf('Home')}.querySelector('[data-g="edit"]').click()`);
await clickOn(c, '.g-edit [data-g="remove"]');
check('Remove group: its chat goes to Not in a group, nothing closes', await until(`__plumie.layout().groups.map(g => g.name).join() === 'Spring trip' && __plumie.layout().others.includes('${G}')`)
  && (await ev('__plumie.data().length')) === 6, await L8()); // the fixture's three, the two chats sent from Recipes and the dated one

// ---------- Open chat (Past chats) ----------
await clickOn(c, '#past-chats');
check('Open chat opens "Open a chat" in the card\'s place, with its search focused', await until(`__plumie.pastChats().shown && __plumie.pastChats().rows.length === 1 && document.activeElement?.id === 'pc-q'`)
  && (await text('#past-view .c-title')) === 'Open a chat' && (await text('#pc-back')) === 'Back to chat');
check('a past chat: Done\'s check, its title, its folder\'s name, its day', (await ev(`!!document.querySelector('#pc-list .pc .ind .chk')`)) && (await text('#pc-list .pc .t')) === 'Cover letter for the library job' && (await text('#pc-list .pc .f')) === 'letters');
check('it covers the chat: nothing of the chat under it shows through', await ev(`[...document.querySelectorAll('#conv .c-row button, #conv .c-head button')].every(b => { const r = b.getBoundingClientRect(); if (!r.width) return true; const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !e || !!e.closest('#past-view'); })`),
  await ev(`[...document.querySelectorAll('#conv .c-row button')].map(b => { const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return (e && (e.id || e.className)) + ''; }).join()`));
check('no part of it fades out: none of the rail\'s Past list (its mask) applies', (await ev(`getComputedStyle(document.getElementById('past-view')).maskImage`)) === 'none' && (await ev(`document.querySelectorAll('[id="past"]').length`)) <= 1);
await shot('past');
await type('zzz');
check('no match: one plain line, the field keeps its text', await until(`document.querySelector('#pc-list .none')?.textContent === 'No past chats match “zzz”.'`) && (await ev(`document.getElementById('pc-q').value`)) === 'zzz');
// a session id (decision 40): the whole id, its first 8 characters and more, a pasted resume line or transcript path;
// the open chats it names first, with their sidebar mark; the id is never drawn; an unknown id says so
const setQ = (v) => ev(`(() => { const i = document.getElementById('pc-q'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input')); })()`);
const found = (q, ids) => until(`__plumie.pastChats().filter === ${JSON.stringify(q)} && JSON.stringify(__plumie.pastChats().rows.map(r => r.id)) === ${JSON.stringify(JSON.stringify(ids))} && document.querySelectorAll('#pc-list .pc').length === ${ids.length}`);
const noId = () => ev(`(() => { const v = document.getElementById('past-view'); return !/c4a7c4a7/i.test(v.textContent) && !/c4a7c4a7/i.test(v.innerHTML); })()`);
const pcs = () => ev(`JSON.stringify(__plumie.pastChats().rows.map(r => r.id))`);
await setQ(P);
check('a whole id finds its past chat, its normal row', await found(P, [P]) && (await text('#pc-list .pc .t')) === 'Cover letter for the library job' && (await ev(`!!document.querySelector('#pc-list .pc .ind .chk')`)), await pcs());
check('the id is drawn nowhere in the view', await noId());
await setQ('  C4A7C4A7-0000-4000-8000-0000000000A  ');
const open3 = await ev(`__plumie.data().map(s => s.id).filter(id => id.startsWith('c4a7c4a7-'))`); // G, L, B in the page's order
check('a prefix, any case, spaces around: the open chats it names first, then the past one', open3.length === 3 && await found('  C4A7C4A7-0000-4000-8000-0000000000A  ', [...open3, P])
  && (await ev(`[...document.querySelectorAll('#pc-list .pc .d')].map(d => d.textContent).slice(0, 3).join()`)) === 'Open now,Open now,Open now'
  && !(await ev(`!!document.querySelector('#pc-list .pc:first-child .ind .chk')`)), await pcs());
check('no id drawn on a prefix search either', await noId());
await shot('past-id');
await setQ(`claude --resume ${P}`);
check('a pasted resume line finds it', await found(`claude --resume ${P}`, [P]), await pcs());
await setQ(`~/.claude/projects/-fx-letters/${P}.jsonl`);
check('a path ending in its transcript finds it', await found(`~/.claude/projects/-fx-letters/${P}.jsonl`, [P]), await pcs());
await setQ('c4a7c4a');
check('7 characters are a word search, not an id', await until(`__plumie.pastChats().filter === 'c4a7c4a' && document.querySelector('#pc-list .none')?.textContent === 'No past chats match “c4a7c4a”.'`));
await setQ('0000dead-0000-4000-8000-000000000000');
check('an unknown id: the no-match line says so, without the id', await until(`document.querySelector('#pc-list .none')?.textContent === 'No chat Plumie knows has this id.'`) && await noId());
await setQ(L);
await found(L, [L]);
await clickOn(c, '#pc-list .pc');
check('an open chat found by its id shows, the view closed', await until(`__plumie.current() === '${L}' && !__plumie.pastChats().shown`));
await clickOn(c, '#past-chats'); await until(`__plumie.pastChats().shown`);
await ev(`(() => { const i = document.getElementById('pc-q'); i.value = ''; i.dispatchEvent(new Event('input')); })()`);
await type('cover');
await until(`__plumie.pastChats().filter === 'cover' && document.querySelectorAll('#pc-list .pc').length === 1`);
await clickOn(c, '#pc-list .pc');
check('opening it: back in the list and shown, Past chats closed', await until(`__plumie.current() === '${P}' && !__plumie.pastChats().shown && !!document.querySelector('.row[data-id="${P}"]')`), JSON.stringify(await ev('__plumie.pastChats()')));
await clickOn(c, '#past-chats'); await until(`__plumie.pastChats().shown`);
await clickOn(c, '#pc-back');
check('Back to chat closes it', !(await ev('__plumie.pastChats().shown')) && (await ev('__plumie.current()')) === P);

// ---------- Close chat: the next chat in the list shows ----------
const keys = await ev(`[...document.querySelectorAll('#groups .row')].map(r => r.dataset.id)`), at = keys.indexOf(P), next = keys[at + 1] ?? keys[at - 1];
await clickOn(c, '.c-head [data-close-chat]');
check('Close chat on a chat with nothing running closes it at once; the next one shows', await until(`!__plumie.data().some(s => s.id === '${P}') && __plumie.current() === '${next}'`), JSON.stringify({ keys, now: await ev('__plumie.current()') }));

// ---------- a missing folder ----------
await clickOn(c, `.row[data-id="${B}"]`);
check('a moved folder: the row as any other, the header marks it, the box is one line with one button', await until(`__plumie.current() === '${B}' && __plumie.cur().gone === true`)
  // the box's line follows the update at once (main.js syncGone), the header on the next render pass, which waits on an animation frame that comes late under load
  && await ev('__plumie.settled().then(() => true)')
  && !(await ev(`!!document.querySelector('.row[data-id="${B}"] .r-note') || /moved or deleted/.test(document.querySelector('.row[data-id="${B}"]').textContent)`)) && (await text('.c-head .c-works')) === 'Works in Book club moved or deleted'
  && (await text('.gone-line')) === "This chat's folder was moved or deleted. Continue in another folder", await text('.gone-line'));
check('the chat stays readable', (await ev(`document.getElementById('log').textContent.includes('reading-list.md')`)));
await clickOn(c, '.gone-line [data-gone]');
check('Continue in another folder opens the same folder list, to continue', await until(`__plumie.folderList().shown && __plumie.folderList().mode === 'continue'`)
  && (await text('#fl-card .fl-h')) === 'Continue in a folder' && (await ev(`[...document.querySelectorAll('#fl-card .fo .n')].map(n => n.textContent).join('|')`)) === 'Recipes|Make a new folder for this chat');
await shot('gone');
fs.mkdirSync(path.join(fx, 'Archive', 'Book club'), { recursive: true });
fs.writeFileSync(PICK, `${fx}/Archive/Book club\n`);
await clickOn(c, '[data-fl-add]');
check('a folder from the picker continues it there: its row and history kept, "Continued in Book club"', await until(`!__plumie.cur().gone && /Archive\\/Book club$/.test(__plumie.cur().cwd) && !document.querySelector('.composer.gone')`, 8000)
  && await until(`[...document.querySelectorAll('#log .retitle.moved')].some(e => e.textContent === 'Continued in Book club')`)
  && (await sent('continueSession')).at(-1)?.cwd === `${fx}/Archive/Book club`, JSON.stringify(await sent('continueSession')));
fs.rmSync(PICK);

// ---------- Change folder (`/cd`, decision 61) ----------
const box = (v) => ev(`(() => { const t = document.getElementById('msg'); t.value = ${JSON.stringify(v)}; t.dispatchEvent(new Event('input')); t.focus(); })()`);
const toastIs = (re) => until(`${re}.test(document.getElementById('toast')?.textContent ?? '')`, 3000);
const sends = (await sent('send')).length;
// before the first message it is the folder list's Change
await cmdN();
await until(`__plumie.cur()?.id.startsWith('new-') && __plumie.folderList().shown`);
await clickOn(c, `#fl-card .fo-pick[data-fl-pick="${(await fl()).rows.findIndex((r) => r.name === 'Recipes')}"]`);
await until(`!!__plumie.cur().cwd && !__plumie.folderList().shown && __plumie.focused() === 'msg'`);
await box('/cd'); await K.enter();
check('before the first message, /cd alone opens the folder list, as Change', await until(`__plumie.folderList().shown && __plumie.folderList().mode === 'choose'`) && (await msgVal()) === '', JSON.stringify(await fl()));
await K.esc(); await until(`!__plumie.folderList().shown`);
await box('/cd ../letters'); await K.enter();
check('/cd with a path from the chat\'s folder picks that folder; "Works in: letters"', await until(`/\\/letters$/.test(__plumie.cur().cwd)`) && await until(`document.getElementById('works')?.textContent.startsWith('Works in: letters')`)
  && inFx((await sent('chooseFolder')).at(-1)?.cwd, 'letters'), JSON.stringify((await sent('chooseFolder')).at(-1)));
await box('/cd /nowhere-plumie-check'); await K.enter();
check('/cd with a folder that isn\'t there says so, the folder kept', await toastIs(/There's no folder \/nowhere-plumie-check\./) && /\/letters$/.test(await ev('__plumie.cur().cwd')), await ev(`document.getElementById('toast').textContent`));
await clickOn(c, '.c-head [data-close-chat]'); // it goes, leaving nothing
// after it: the chat goes on in the new folder, after a question in place
await clickOn(c, `.row[data-id="${G}"]`);
await until(`__plumie.current() === '${G}' && !!__plumie.mounted()`);
await fromHeadMenu(c, '[data-h="cd"]');
check('the chat menu\'s Change folder… opens the folder list to change it, its folder marked, with Cancel', await until(`__plumie.folderList().shown && __plumie.folderList().mode === 'move'`)
  && (await text('#fl-card .fl-h')) === 'Change folder' && (await ev(`!!document.querySelector('#fl-card [data-fl-cancel]')`)), JSON.stringify(await fl()));
await K.esc(); await until(`!__plumie.folderList().shown`);
await box('/cd ../nowhere'); await K.enter();
check('/cd with a folder that isn\'t there says so; nothing asked or sent', await toastIs(/There's no folder .*\/nowhere\./) && !(await ev('__plumie.folderList().confirm')) && (await sent('continueSession')).length === 1, await ev(`document.getElementById('toast').textContent`));
await box('/cd ../lisbon'); await K.enter();
check('/cd with a path asks first, in place: "Continue this chat in lisbon? …", the focus on Continue, nothing sent yet', await until(`__plumie.folderList().confirm?.name === 'lisbon'`)
  && (await text('#fl-confirm .fl-q')) === 'Continue this chat in lisbon? Claude works there from the next message.' && (await ev(`document.activeElement?.hasAttribute('data-fl-go')`))
  && (await sent('continueSession')).length === 1 && (await msgVal()) === '', JSON.stringify(await fl()));
await shot('change-folder');
await K.esc();
check('Esc takes the question away, nothing moved', await until(`!__plumie.folderList().confirm`) && (await sent('continueSession')).length === 1 && /\/garden$/.test(await ev('__plumie.cur().cwd')));
await box('/cd ../lisbon'); await K.enter();
await until(`document.activeElement?.hasAttribute('data-fl-go')`);
await enter(); // a keyboard's Enter, with its '\r': the focused Continue takes it as a click
check('Enter on Continue goes on in lisbon: the chat\'s folder, "Continued in lisbon" in the log, nothing sent to Claude', await until(`/\\/lisbon$/.test(__plumie.cur().cwd) && !__plumie.folderList().confirm`, 8000)
  && await until(`[...document.querySelectorAll('#log .retitle.moved')].some(e => e.textContent === 'Continued in lisbon')`, 8000)
  && inFx((await sent('continueSession')).at(-1)?.cwd, 'lisbon') && (await sent('send')).length === sends, JSON.stringify([await sent('continueSession'), await fl()]));
check('the header reads "Works in lisbon"', await until(`/^Works in lisbon/.test(document.querySelector('.c-head .c-works')?.textContent ?? '')`), await text('.c-head .c-works'));

// ---------- no chat left: an empty one ----------
const ids = await ev(`__plumie.data().map(s => s.id)`);
await serverSend(url, ...ids.map((sid) => ({ t: 'close', sid })));
check('with every chat closed an empty chat shows, with no folder and its folder list open', await until(`__plumie.data().length === 1 && __plumie.cur()?.id.startsWith('new-') && __plumie.cur().cwd === '' && !__plumie.cur().newFolder && __plumie.folderList().shown && !document.querySelector('[data-fl-cancel]')`, 8000), JSON.stringify(await ev('__plumie.data().map(s => s.id)')));
await sleep(50);
c.print(); c.close();
