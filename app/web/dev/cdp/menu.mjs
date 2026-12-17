// On the page: the box's list (R5.14, Plumie P3.14, decision 39) and the model picker with its effort row (R3.7), with
// real key and mouse events, on the scripted SDK's menu. A `/` typed first in the box opens the list and the text
// after it narrows it; the Actions button opens the same list unfiltered. It holds the chat's actions (each runs the
// function of its menu item) and the skills and commands (a pick goes into the box as `/<name> ` text). Writes
// menu-picker.png in the state folder; PLUMIE_SLASH_SHOTS=<dir> writes light and dark shots of the list with `/re`.
// usage: run.sh menu (or node menu.mjs <url> <state-dir>)
import { connect, sleep } from './cdp.mjs';
import { keyTable, clickOn, fromHeadMenu } from './helpers.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check, key } = c;
await c.load(url);
await ev('__plumie.spy()');
const type = async (t) => { for (const ch of t) await key(ch, { vk: ch.toUpperCase().charCodeAt(0) }); };
const K = keyTable(key);
const box = () => ev(`(() => { const b = document.getElementById('slash'); return b.hidden ? null : [...b.querySelectorAll('.it .n')].map(n => n.textContent.trim()); })()`);
const val = () => ev(`document.getElementById('msg').value`);
const clear = () => ev(`(() => { const t = document.getElementById('msg'); t.value = ''; t.dispatchEvent(new Event('input')); })()`);
const actions = () => clickOn(c, '.dock .c-row [data-box="actions"]');
await ev(`document.querySelector('.row[data-id^="1111"]').click()`); await ev('document.activeElement.blur()'); await sleep(300);

const shown = () => ev(`!document.getElementById('slash').hidden`);
const groups = () => ev(`[...document.querySelectorAll('#slash .grp')].map(g => g.textContent)`);
const ACTS = ['Rename…', 'Move to group…', 'Change folder…', 'Change model…', 'Change mode…', 'Connections', 'Copy session ID', 'Find ⌘F', 'Close chat ⌘W'];
const ROWS = ACTS.length + 8; // and the fixture folder's eight skills and commands

// a `/` typed first opens the list: the chat's actions under "This chat", then the skills and commands
await ev(`document.getElementById('msg').focus()`);
await K.slash();
let names = await box(); if (!Array.isArray(names)) console.log('box:', names);
check('/ typed first opens the list above the box, the box keeps the /', Array.isArray(names) && (await val()) === '/' && (await ev('document.activeElement.id')) === 'msg'
  && await ev(`(() => { const l = document.getElementById('slash').getBoundingClientRect(), b = document.getElementById('msg').getBoundingClientRect(); return l.bottom <= b.top; })()`));
check('the chat\'s actions first, in the chat menu\'s order with Close chat', JSON.stringify(names?.slice(0, ACTS.length)) === JSON.stringify(ACTS), JSON.stringify(names));
check('then the folder\'s skills and commands as /<name>, and Plumie\'s rules; no mcp or model row (Connections and Change model… do them)', names && names.length === ROWS && names.slice(ACTS.length).every((n) => n.startsWith('/')) && names.includes('/rules') && !names.some((n) => /^\/(mcp|model)\b/.test(n)), JSON.stringify(names));
check('the two kinds under their names', JSON.stringify(await groups()) === JSON.stringify(['This chat', 'From your Claude']), JSON.stringify(await groups()));
check('every row has a one-line description', await ev(`[...document.querySelectorAll('#slash .it .d')].every(d => d.textContent.trim() && d.getBoundingClientRect().height < 24)`));
check('Change model… says what runs', /now /.test(await ev(`document.querySelectorAll('#slash .it .d')[3].textContent`)), await ev(`document.querySelectorAll('#slash .it .d')[3].textContent`));
check('the bundled harness skill is one row, under its plugin name; its user-invocable: false skill is none (FR-HAR-03)', names && names.includes('/harness:greet') && !names.includes('/greet') && !names.some((n) => n.includes('kit-common')), JSON.stringify(names));
check('internal __ commands left out', names && !names.some((n) => n.includes('__')));
check('argument hints shown', await ev(`[...document.querySelectorAll('#slash .it .h')].map(h => h.textContent).includes('<number>')`));
check('descriptions aligned in one column', await ev(`(() => { const xs = [...document.querySelectorAll('#slash .it .d')].map(d => Math.round(d.getBoundingClientRect().left)); return xs.length > 1 && xs.every(x => x === xs[0]); })()`));
await K.down();
check('↓ moves the selection down', await ev(`document.querySelector('#slash [aria-selected="true"]')?.dataset.i === '1'`));
await K.up();
check('↑ moves it back', await ev(`document.querySelector('#slash [aria-selected="true"]')?.dataset.i === '0'`));
await type('pr');
names = await box();
check('typing narrows it, prefix first, one ranked list', names && names[0].startsWith('/pr-review') && names.length < 13 && (await val()) === '/pr' && (await groups()).length === 0, JSON.stringify(names));
// a skill goes in as text, before your words
await K.tab();
check('Tab picks it: the list closes, the box holds "/pr-review ", focused', !(await shown()) && (await val()) === '/pr-review ' && (await ev('document.activeElement.id')) === 'msg', JSON.stringify(await val()));
await type('march');
await clickOn(c, '.dock [data-box="send"]'); await sleep(300);
const sent1 = await ev(`__plumie.sent('send').map((m) => m.text)`);
check('Send sends the command, then your words', sent1.at(-1) === '/pr-review march' && (await val()) === '', JSON.stringify(sent1));
await clear(); await ev(`document.getElementById('msg').focus()`);
await type('/dep');
check('a word inside a name matches', JSON.stringify(await box()) === JSON.stringify(['/fixture:deploy <env>']), JSON.stringify(await box()));
await clickOn(c, '#slash .it[data-i="0"]'); await sleep(50);
check('a click picks a row: its text in the box', !(await shown()) && (await val()) === '/fixture:deploy ', JSON.stringify(await val()));
await clear(); await ev(`document.getElementById('msg').focus()`);
await type('/pl');
await K.esc();
check('Esc closes the list and keeps the text', !(await shown()) && (await val()) === '/pl' && (await ev('document.activeElement.id')) === 'msg', JSON.stringify(await val()));
await clear(); await ev(`document.getElementById('msg').focus()`);
await type('hello /re');
check('a / typed mid-text opens nothing', !(await shown()) && (await val()) === 'hello /re');
await clear(); await ev(`document.getElementById('msg').focus()`);
await K.slash(); await type('xyzzy');
check('with nothing matching it says so', await ev(`document.querySelector('#slash .empty')?.textContent === 'No matching action'`));
await clear();

// an action runs the function of its menu item: Rename… opens the header's name field, and the `/re` goes
await ev(`document.getElementById('msg').focus()`);
await type('/ren');
check('/ren narrows to Rename…', (await box())?.[0] === 'Rename…', JSON.stringify(await box()));
await K.enter();
check('Enter runs Rename…: the header\'s name field, focused; the box empty', await c.until(`document.activeElement?.id === 'title-input'`) && (await val()) === '' && !(await shown()));
await K.esc();
check('Esc cancels the rename', await c.until(`!document.getElementById('title-input')`));

// Actions opens the same list, unfiltered
await actions(); await sleep(100);
check('Actions opens the same list, its / in the box, the box focused, the button pressed', JSON.stringify((await box())?.slice(0, ACTS.length)) === JSON.stringify(ACTS) && (await box()).length === ROWS && (await val()) === '/'
  && (await ev('document.activeElement.id')) === 'msg' && (await ev(`document.querySelector('.dock [data-box="actions"]').getAttribute('aria-expanded')`)) === 'true', JSON.stringify(await box()));
await type('find');
check('typing after it narrows it as /', (await box())?.[0] === 'Find ⌘F' && (await val()) === '/find', JSON.stringify(await box()));
await K.enter();
check('Find from the list opens the find bar, as the menu\'s Find', await c.until(`__plumie.find().shown === true`) && (await val()) === '');
await K.esc(); await c.until(`__plumie.find().shown === false`);
await actions(); await sleep(100);
await clickOn(c, '#slash .it[data-i="3"]'); // by a click: the fourth row is Change model…
await c.until(`document.activeElement?.id === 'model-list'`);
check('a click on Change model… opens the header\'s model list, and the box\'s / goes', await ev(`!document.getElementById('model-list').hidden`) && (await val()) === '', JSON.stringify([await val(), await ev(`document.activeElement?.id`)]));
await K.esc();
await actions(); await sleep(100);
await clickOn(c, '#slash [data-menu-close]');
check('Close closes the list and takes the Actions / away', !(await shown()) && (await val()) === '');
await actions(); await sleep(100);
await actions(); await sleep(100);
check('Actions a second time closes it', !(await shown()) && (await val()) === '');
await actions(); await sleep(100); await type('conn'); await K.enter();
check('Connections from the list opens the Connections list', await c.until(`__plumie.mcp().shown === true`));
await K.esc(); await c.until(`__plumie.mcp().shown === false`);
// /mcp and /cd are the chat's actions (decision 61): Connections and Change folder…, never sent to Claude
const sendCount = async () => (await ev(`__plumie.sent('send').length`));
await clear(); await ev(`document.getElementById('msg').focus()`);
await type('/mcp');
check('/mcp narrows to Connections, first', (await box())?.[0] === 'Connections', JSON.stringify(await box()));
const before = await sendCount();
await K.enter();
check('Enter on it opens Connections, the box empty, nothing sent', await c.until(`__plumie.mcp().shown === true`) && (await val()) === '' && (await sendCount()) === before);
await K.esc(); await c.until(`__plumie.mcp().shown === false`);
await ev(`document.getElementById('msg').focus()`);
await type('/mcp '); await K.enter(); // typed in full, past the list
check('/mcp typed in full opens Connections and sends nothing to Claude', await c.until(`__plumie.mcp().shown === true`) && (await val()) === '' && (await sendCount()) === before);
await K.esc(); await c.until(`__plumie.mcp().shown === false`);
await ev(`document.getElementById('msg').focus()`);
await type('/cd');
check('/cd narrows to Change folder…, first', (await box())?.[0] === 'Change folder…', JSON.stringify(await box()));
await K.enter();
check('Enter on it opens the folder list to change the folder, nothing sent', await c.until(`__plumie.folderList().shown && __plumie.folderList().mode === 'move'`) && (await val()) === '' && (await sendCount()) === before, JSON.stringify(await ev('__plumie.folderList()')));
await K.esc(); await c.until(`!__plumie.folderList().shown`);
// over your words: unfiltered, a pick goes before them, and a key you type closes it
await ev(`(() => { const t = document.getElementById('msg'); t.value = 'draft words'; t.dispatchEvent(new Event('input')); t.focus(); })()`);
await actions(); await sleep(100);
check('Actions over your words opens it unfiltered, the words kept', (await box())?.length === ROWS && (await val()) === 'draft words');
await type('x');
check('the next key typed closes it', !(await shown()) && (await val()) === 'draft wordsx');
await actions(); await sleep(100);
await ev(`document.querySelector('#slash [data-i="' + [...document.querySelectorAll('#slash .it')].findIndex(r => r.textContent.startsWith('/compact')) + '"]').id = 'pick-compact'`);
await clickOn(c, '#pick-compact');
check('a skill picked over them goes before them', (await val()) === '/compact draft wordsx', await val());
await clear();

// the model is the header's (decision 31): "Change model…" in the chat's menu, what runs beside it; no button on the box row
const mlist = () => ev(`(() => { const b = document.getElementById('model-list'); return !b || b.hidden ? null : [...b.querySelectorAll('.it .n')].map(n => n.textContent.trim()); })()`);
const itemText = () => ev(`document.querySelector('#head-menu [data-h="model"]')?.textContent`);
const focusK = () => ev(`document.activeElement?.dataset?.k ?? document.activeElement?.id ?? ''`);
check('no model button on the box row', await ev(`!document.querySelector('.dock .c-row [data-box="model"]')`), await ev(`__plumie.buttons().map(b => b.k).join()`));
// /model typed in full opens the same list; ↓ moves, → picks the level, Enter sets both
await ev(`document.getElementById('msg').focus()`);
await type('/model');
await K.enter();
check('/model + Enter opens the header\'s list, headed "Model", focused', await c.until(`document.querySelector('#model-list:not([hidden]) .head .title')?.textContent === 'Model'`) && (await focusK()) === 'models', await focusK());
check('the list holds the models', JSON.stringify((await mlist())?.map((n) => n.replace(/^❯\s*/, ''))) === JSON.stringify(['Default', 'Fixture Large', 'Fixture Small']), JSON.stringify(await mlist()));
check('the thinking row under the selected model', await ev(`document.querySelectorAll('#model-list .eff').length === 1 && !!document.querySelector('#model-list [aria-selected="true"] .eff')`));
await K.down();
check('the thinking row follows the selection', await ev(`[...document.querySelectorAll('#model-list [aria-selected="true"] .eff-o')].map(o => o.textContent).join(',') === 'low,medium,high'`));
await K.left(); await K.left(); await K.left(); await K.right(); // low, then medium
check('← and → move along the levels', await ev(`document.querySelector('#model-list .eff-o[aria-checked="true"]')?.textContent === 'medium'`));
const shot = await c.cdp('Page.captureScreenshot', { format: 'png', clip: await ev(`(() => { const r = document.querySelector('#conv').getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: Math.min(r.height, 420), scale: 1 }; })()`) });
writeFileSync(stateDir + '/menu-picker.png', Buffer.from(shot.result.data, 'base64'));
await K.enter();
await sleep(400);
const sm = await ev(`JSON.stringify(__plumie.sent('setModel'))`);
check('Enter sends setModel with the level', /"model":"fixture-large","effort":"medium"/.test(sm), sm);
check('the list closed, the box empty and focused', (await mlist()) === null && (await val()) === '' && (await focusK()) === 'msg', await focusK());
check('the menu item names what runs: "Change model…" and "Fixture Large, Medium"', await c.until(`document.querySelector('#head-menu [data-h="model"] .hm-v')?.textContent === 'Fixture Large, Medium'`) && (await itemText()) === 'Change model…Fixture Large, Medium', await itemText());
await sleep(1200);
const st = JSON.parse(readFileSync(stateDir + '/state.json', 'utf8'));
check('stored per session', JSON.stringify(st.models['11111111-0000-4000-8000-000000000001']) === '{"model":"fixture-large","effort":"medium"}', JSON.stringify(st.models));

// Change model… by a click: the list under the arrow, on the current model; a model without levels has no row
await fromHeadMenu(c, '[data-h="model"]');
check('Change model… opens the list under the header\'s arrow, with Close, the menu shut', await c.until(`!!document.querySelector('#model-list:not([hidden]) [data-ml-close]')`) && !(await ev('__plumie.head().menu'))
  && await ev(`(() => { const a = document.querySelector('[data-head-menu]').getBoundingClientRect(), l = document.getElementById('model-list').getBoundingClientRect(); return l.top >= a.bottom && Math.abs(l.right - a.right) <= 1; })()`));
check('the current model is marked and selected', await ev(`document.querySelector('#model-list [aria-selected="true"] .n').textContent.startsWith('❯') && document.querySelector('#model-list [aria-selected="true"] .n').textContent.includes('Fixture Large')`));
check('its stored level is the boxed one', await ev(`document.querySelector('#model-list .eff-o[aria-checked="true"]')?.textContent === 'medium'`));
await K.down();
check('a model without levels has no thinking row', await ev(`!document.querySelector('#model-list .eff')`));
await ev(`document.querySelectorAll('#model-list .it')[0].dispatchEvent(new MouseEvent('mousemove', { bubbles: true }))`);
await ev(`document.querySelector('#model-list [aria-selected="true"] [data-eff="high"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
await sleep(300);
check('hover moves the thinking row, a click on a level picks both', /"model":"default","effort":"high"/.test(await ev(`JSON.stringify(__plumie.sent('setModel').at(-1))`)), await ev(`JSON.stringify(__plumie.sent('setModel').at(-1))`));
check('Default names what runs, the CLI\'s current model', await c.until(`document.querySelector('#head-menu [data-h="model"] .hm-v')?.textContent === 'Fixture Large, High'`), await itemText());
// by the keyboard: ↓ on the arrow opens the menu, ↓ ↓ ↓ ↓ to Change model… (past Rename…, Move to group… and Change folder…), Enter opens the list; Esc closes it
await ev(`document.querySelector('[data-head-menu]').focus()`);
await K.down(); await K.down(); await K.down(); await K.down(); await K.down();
check('↓ on the arrow, then ↓ ↓ ↓ ↓, reach Change model…', (await focusK()) === 'model', await focusK());
const picks = (await ev(`__plumie.sent('setModel').length`));
await K.enter();
check('Enter on it opens the list, focused, and it marks Default as picked', await c.until(`document.activeElement?.id === 'model-list'`)
  && await ev(`(n => n.startsWith('❯') && n.includes('Default'))(document.querySelector('#model-list [aria-selected="true"] .n').textContent)`), await ev(`document.querySelector('#model-list [aria-selected="true"] .n')?.textContent`));
await K.esc();
check('Esc closes it, the focus back on the arrow, nothing picked', (await mlist()) === null && (await focusK()) === 'more' && (await ev(`__plumie.sent('setModel').length`)) === picks, await focusK());
await fromHeadMenu(c, '[data-h="model"]'); await c.until(`document.activeElement?.id === 'model-list'`);
await clickOn(c, '#model-list [data-ml-close]');
check('its Close closes it', (await mlist()) === null && (await ev(`__plumie.sent('setModel').length`)) === picks);

// a typed bare name of a bundled skill goes as its harness: form, not refused (FR-HAR-03, R5.16)
await K.esc();
await ev(`document.getElementById('msg').focus()`);
await ev(`(() => { const t = document.getElementById('msg'); t.value = '/greet the team'; t.dispatchEvent(new Event('input')); })()`);
await K.enter();
await sleep(400);
const sends = await ev(`JSON.stringify(__plumie.sent('send').map((m) => m.text))`);
check('a typed /greet is sent as /harness:greet', JSON.stringify(JSON.parse(sends).slice(-1)) === JSON.stringify(['/harness:greet the team']), sends);

// full-window shots for a review, light and dark, the chat's menu open and the model list open: PLUMIE_MODEL_SHOTS
const out = process.env.PLUMIE_MODEL_SHOTS;
if (out) {
  mkdirSync(out, { recursive: true });
  await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false });
  const full = async (name) => writeFileSync(`${out}/${name}.png`, Buffer.from((await c.cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  for (const theme of ['light', 'dark']) {
    await c.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] }); await sleep(300);
    await ev(`document.querySelector('[data-head-menu]').focus()`); await K.down(); await K.down(); await K.down(); await sleep(200);
    await full(`${theme}-menu`);
    await K.enter(); await sleep(200); await K.down(); await sleep(150);
    await full(`${theme}-model-list`);
    await K.esc(); await sleep(150);
  }
}
// full-window shots of the box's list with `/re`, light and dark: PLUMIE_SLASH_SHOTS
const slashOut = process.env.PLUMIE_SLASH_SHOTS;
if (slashOut) {
  mkdirSync(slashOut, { recursive: true });
  await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false });
  for (const theme of ['light', 'dark']) {
    await c.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] }); await sleep(300);
    await clear(); await ev(`document.getElementById('msg').focus()`); await type('/re'); await sleep(200);
    writeFileSync(`${slashOut}/${theme}-slash-re.png`, Buffer.from((await c.cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    await K.esc(); await clear();
  }
  await c.cdp('Emulation.setEmulatedMedia', { features: [] });
}
// Close chat from the list closes the chat, as the header's button: last, the chat goes
await clear(); await ev(`document.getElementById('msg').focus()`);
await type('/close'); await K.enter();
check('Close chat from the list does what the header\'s button does: closes it, or asks "Confirm?" when it would stop work', await c.until(`__plumie.sent('close').length === 1 || __plumie.prompt() === 'close'`) && (await val()) === '', JSON.stringify(await ev(`__plumie.sent('close')`)));
c.print(); c.close();
