// Chats other chats talk to (Plumie decision 54, 2026-12-09), on a made-up fixture with the scripted SDK.
// usage: node wake.mjs make <claude-dir>   writes the fixture and a state.json beside it (run.sh does this first)
//        node wake.mjs <url> <state-dir> <claude-dir>
// Checks: a chat that took part in cross-session messaging (state.json `peers`) with no Claude running says so on
// its Works in line, "Other chats can't reach this one until you send here or Wake it.", and its menu holds Wake;
// Wake sends `wake` and nothing else, the backend starts its Claude with no message, and the hint and the item go;
// a chat that never talked to another has neither; the Actions list's Wake does the same as the menu's item.
import fs from 'node:fs';
import path from 'node:path';
import { records, spySent, keyTable, fromHeadMenu, writeScript } from './helpers.mjs';

const P = 'e1e1e1e1-0000-4000-8000-0000000000e1'; // a peer chat (an oracle), no Claude running
const Q = 'e1e1e1e1-0000-4000-8000-0000000000e2'; // a second peer chat, no Claude running
const R = 'e1e1e1e1-0000-4000-8000-0000000000e3'; // a chat that never talked to another
const { you, said } = records('/tmp/plumie-wake');
const HINT = "Other chats can't reach this one until you send here or Wake it.";

if (process.argv[2] === 'make') {
  const claudeDir = process.argv[3];
  const dir = path.join(claudeDir, 'projects', '-tmp-plumie-wake');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${P}.jsonl`), you(P, 'p-u1', 0, 'Read the demo notes and answer questions about them.') + said(P, 'p-a1', 1, 'Read them; ask away.'));
  fs.writeFileSync(path.join(dir, `${Q}.jsonl`), you(Q, 'q-u1', 0, 'Answer questions about the demo plan.') + said(Q, 'q-a1', 1, 'Ready.'));
  fs.writeFileSync(path.join(dir, `${R}.jsonl`), you(R, 'r-u1', 0, 'Tidy the demo folder.') + said(R, 'r-a1', 1, 'Tidied it.'));
  writeScript(claudeDir, 'wake.mjs: made up', {
    [P]: { state: { status: 'idle', ago: 60000 } },
    [Q]: { state: { status: 'idle', ago: 60000 } },
    [R]: { state: { status: 'idle', ago: 60000 } },
  });
  fs.writeFileSync(path.join(path.dirname(claudeDir), 'state.json'), JSON.stringify({ version: 1, peers: { [P]: Date.now() - 60000, [Q]: Date.now() - 60000 } }));
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url] = process.argv.slice(2);
const c = await connect();
const { ev, check, key } = c;
const K = keyTable(key);
const type = async (t) => { for (const ch of t) await key(ch, { vk: ch.toUpperCase().charCodeAt(0) }); };
await c.load(`${url}#${P.slice(0, 8)}`, `__plumie.current() === '${P}'`);
const sent = await spySent(c);
const show = async (id) => { await ev(`document.querySelector('.row[data-id="${id}"]').click()`); await ev('document.activeElement.blur()'); return c.until(`__plumie.current() === '${id}' && !!__plumie.mounted()`); };
const hint = () => ev(`document.querySelector('#conv .c-head .c-works .c-reach')?.textContent ?? null`);
const wakeItem = () => ev(`!!document.querySelector('#head-menu [data-h="wake"]')`);

check('a peer chat with no Claude running reads asleep', await c.until(`(s => s.reach === 'asleep' && s.peer === true)(__plumie.cur())`));
check('its Works in line says other chats can\'t reach it', (await hint()) === HINT, await hint());
check('its menu holds Wake', await wakeItem());
check('Wake says what it does on hover', /without sending anything/.test(await ev(`document.querySelector('#head-menu [data-h="wake"]')?.title ?? ''`)));
check('Wake from the menu', await fromHeadMenu(c, '[data-h="wake"]'));
check('the backend starts its Claude: awake', await c.until(`__plumie.cur().reach === 'awake'`, 10000));
await ev('__plumie.settled()'); // the header's render pass waits on an animation frame, which comes late under load
const w1 = await sent('wake', 'send');
check('one wake for this chat, and no message sent', w1.length === 1 && w1[0].t === 'wake' && w1[0].sid === P, JSON.stringify(w1));
check('the hint goes', (await hint()) === null);
check('and so does Wake', !(await wakeItem()));

check('a chat that never talked to another', await show(R));
check('has no hint', (await hint()) === null);
check('nor Wake in its menu', (await ev(`__plumie.cur().peer`)) === false && !(await wakeItem()));

check('the second peer chat', await show(Q));
check('reads asleep, with the hint', (await hint()) === HINT);
await ev(`document.getElementById('msg').focus()`);
await K.slash(); await type('wake');
const rows = await ev(`[...document.querySelectorAll('#slash .it .n')].map(n => n.textContent.trim())`);
check('the Actions list offers Wake', rows[0] === 'Wake', JSON.stringify(rows));
await K.enter();
check('picked, it wakes the chat', await c.until(`__plumie.cur().reach === 'awake'`, 10000));
const w2 = (await sent('wake', 'send')).filter(m => m.sid === Q);
check('one wake for it, nothing sent', w2.length === 1 && w2[0].t === 'wake', JSON.stringify(w2));
check('the box keeps no /wake text', (await ev(`document.getElementById('msg').value`)) === '');
await sleep(50);
c.print(); c.close();
