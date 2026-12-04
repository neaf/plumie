// On the page: the Actions list (R5.14, Plumie P3.14) and the model picker with its effort row (R3.7), with real key and
// mouse events, on the scripted SDK's menu. The list opens from the box's Actions button only, with its own find
// field and Close; a pick is a piece in the box with Remove, sent as `/<name> <your words>`. Writes menu-picker.png
// in the state folder.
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

// typing `/` opens nothing; the Actions button opens the list with its own find field and Close
await sleep(300);
await K.slash();
check('a typed / opens nothing (P3.14)', (await box()) === null && (await val()) === '/');
await clear();
await actions(); await sleep(100);
let names = await box(); if (!Array.isArray(names)) console.log('box:', names);
check('Actions lists the folder\'s commands and Plumie\'s rules, no mcp (P6.1: the header\'s Connections is the way in; R5.17)', names && names.length === 9 && !names.includes('mcp') && names.includes('rules'), JSON.stringify(names));
check('the list has its own find field, focused, and Close', (await ev('document.activeElement.id')) === 'act-q' && await ev(`!!document.querySelector('#slash [data-menu-close]')`));
check('the bundled harness skill is one row, under its plugin name; its user-invocable: false skill is none (FR-HAR-03)', names && names.includes('harness:greet') && !names.includes('greet') && !names.some((n) => n.includes('kit-common')), JSON.stringify(names));
check('internal __ commands left out', names && !names.some((n) => n.includes('__')));
check('argument hints shown', await ev(`[...document.querySelectorAll('#slash .it .h')].map(h => h.textContent).includes('<number>')`));
check('descriptions aligned in one column', await ev(`(() => { const xs = [...document.querySelectorAll('#slash .it .d')].map(d => Math.round(d.getBoundingClientRect().left)); return xs.length > 1 && xs.every(x => x === xs[0]); })()`));
await type('pr');
names = await box();
check('typing in its field filters, prefix first; the box stays empty', names && names[0].startsWith('pr-review') && names.length >= 1 && (await val()) === '', JSON.stringify(names));
await K.down(); await K.up();
check('↑↓ move the selection', await ev(`document.querySelector('#slash [aria-selected="true"] .n').textContent.startsWith('pr-review')`));
await K.tab();
check('Tab picks it: the list closes, the action is a piece in the box, the box focused', (await box()) === null && (await ev('__plumie.action()')) === 'pr-review' && (await val()) === '' && (await ev('document.activeElement.id')) === 'msg', JSON.stringify([await ev('__plumie.action()'), await val()]));
check('the piece names it and has Remove', await ev(`(() => { const p = document.querySelector('.composer .picked .chip'); return !!p && /Action\\s+pr-review/.test(p.textContent) && p.querySelector('[data-unpick]')?.textContent === 'Remove'; })()`));
check('Send is on with only the action in the box', !(await ev(`document.querySelector('.dock [data-box="send"]').disabled`)));
await clickOn(c, '.composer .picked [data-unpick]');
check('Remove takes the piece away', (await ev('__plumie.action()')) === null && !(await ev(`!!document.querySelector('.composer .picked .chip')`)) && (await ev(`document.querySelector('.dock [data-box="send"]').disabled`)));
await actions(); await sleep(100);
await type('dep');
check('a word inside a name matches', JSON.stringify(await box()) === JSON.stringify(['fixture:deploy <env>']), JSON.stringify(await box()));
await K.esc();
check('Esc closes the list, the box focused and empty', (await box()) === null && (await val()) === '' && (await ev('document.activeElement.id')) === 'msg');
await actions(); await sleep(100);
await clickOn(c, '#slash [data-menu-close]');
check('Close closes the list', (await box()) === null);
await actions(); await sleep(100);
await actions(); await sleep(100);
check('Actions a second time closes it', (await box()) === null);
// a click on a row picks it; your words follow it in what goes
await actions(); await sleep(100);
await type('pr');
await clickOn(c, '#slash .it[data-i="0"]'); await sleep(50);
await type('march');
check('a click picks a row; your words type in the box beside the piece', (await ev('__plumie.action()')) === 'pr-review' && (await val()) === 'march');
// the piece is kept with the draft: away to another session and back
await ev(`document.querySelectorAll('#groups .row')[1].click()`); await sleep(300);
await ev(`document.querySelector('.row[data-id^="1111"]').click()`); await sleep(300);
check('the piece and your words come back with the draft', (await ev('__plumie.action()')) === 'pr-review' && (await val()) === 'march', JSON.stringify([await ev('__plumie.action()'), await val()]));
await clickOn(c, '.dock [data-box="send"]'); await sleep(300);
const sent1 = await ev(`__plumie.sent('send').map((m) => m.text)`);
check('Send sends the action, then your words', sent1.at(-1) === '/pr-review march' && (await ev('__plumie.action()')) === null && (await val()) === '', JSON.stringify(sent1));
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
// by the keyboard: ↓ on the arrow opens the menu, ↓ ↓ to Change model…, Enter opens the list; Esc closes it
await ev(`document.querySelector('[data-head-menu]').focus()`);
await K.down(); await K.down(); await K.down();
check('↓ on the arrow, then ↓ ↓, reach Change model…', (await focusK()) === 'model', await focusK());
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
c.print(); c.close();
