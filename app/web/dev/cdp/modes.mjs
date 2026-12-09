// On the page: Change mode… (Plumie P3.18, decision 44) on the scripted SDK, with real key and mouse events. The
// chat's menu shows the mode beside the item; the item and the Actions list's row of the same name open the list
// headed "Mode" under the arrow, the current mode marked; ↓ ↑ and Enter pick, a click picks, Esc closes it with
// nothing sent. A pick sends setMode, and the scripted CLI's system/status comes back as the item's new mode. The
// fixture's settings allow the risky mode, so its row shows, worded as risky. PLUMIE_MODE_SHOTS=<dir> writes light
// and dark shots of the open list.
// usage: run.sh modes (or node modes.mjs <url> <state-dir>)
import { connect, sleep } from './cdp.mjs';
import { keyTable, clickOn, fromHeadMenu } from './helpers.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [url] = process.argv.slice(2);
const c = await connect();
const { ev, check, key } = c;
await c.load(url);
await ev('__plumie.spy()');
const K = keyTable(key);
const type = async (t) => { for (const ch of t) await key(ch, { vk: ch.toUpperCase().charCodeAt(0) }); };
// 11111111 is idle with a process (the fixture's script)
await ev(`document.querySelector('.row[data-id^="1111"]').click()`); await ev('document.activeElement.blur()'); await sleep(300);

const list = () => ev(`(() => { const b = document.getElementById('mode-list'); return !b || b.hidden ? null : [...b.querySelectorAll('.it .n')].map(n => n.textContent.trim()); })()`);
const itemV = () => ev(`document.querySelector('#head-menu [data-h="mode"] .hm-v')?.textContent`);
const focusK = () => ev(`document.activeElement?.dataset?.k ?? document.activeElement?.id ?? ''`);
const sent = () => ev(`JSON.stringify(__plumie.sent('setMode'))`);

// the item, right after Change model…, the mode dimmed on its right
check('Change mode… right after Change model… in the chat\'s menu', await ev(`(() => { const its = [...document.querySelectorAll('#head-menu .hm-it')].map(b => b.dataset.h || b.dataset.k); return its.indexOf('mode') === its.indexOf('model') + 1; })()`));
check('it shows the current mode on its right: "Auto"', await c.until(`document.querySelector('#head-menu [data-h="mode"] .hm-v')?.textContent === 'Auto'`) && await ev(`document.querySelector('#head-menu [data-h="mode"]').textContent === 'Change mode…Auto'`), await itemV());

// by a click: the list under the arrow, the modes by their plain names, the current one marked and selected
await fromHeadMenu(c, '[data-h="mode"]');
check('a click opens the list headed "Mode" under the arrow, focused, the menu shut', await c.until(`document.activeElement?.id === 'mode-list'`)
  && await ev(`document.querySelector('#mode-list .head .title')?.textContent === 'Mode'`) && !(await ev('__plumie.head().menu'))
  && await ev(`(() => { const a = document.querySelector('[data-head-menu]').getBoundingClientRect(), l = document.getElementById('mode-list').getBoundingClientRect(); return l.top >= a.bottom && Math.abs(l.right - a.right) <= 1; })()`));
const names = (await list())?.map((n) => n.replace(/^❯\s*/, ''));
check('the modes your settings allow, by their plain names', JSON.stringify(names) === JSON.stringify(['Ask each time', 'Accept edits', 'Plan first', 'Auto', 'Skip all permission checks']), JSON.stringify(names));
check('the current mode is marked and selected', await ev(`(n => n.startsWith('❯') && n.includes('Auto'))(document.querySelector('#mode-list [aria-selected="true"] .n').textContent)`) && await ev(`document.querySelectorAll('#mode-list .it[aria-current="true"]').length === 1`));
check('each row says what the mode means, on one line', await ev(`[...document.querySelectorAll('#mode-list .it .d')].every(d => d.textContent.trim() && d.scrollWidth <= d.clientWidth + 1)`));
check('the risky mode says so in words, not colour alone', await ev(`(r => !!r && r.querySelector('.d').textContent.startsWith('Risky:'))(document.querySelector('#mode-list .it.risky'))`));
// the keys: ↑ to Plan first, Enter picks it and sends setMode
await K.up();
check('↑ moves the selection', await ev(`document.querySelector('#mode-list [aria-selected="true"] .n').textContent.includes('Plan first')`));
await K.enter();
check('Enter sends setMode for it and closes the list, the focus in the box', await c.until(`__plumie.sent('setMode').length === 1`) && (await list()) === null && (await focusK()) === 'msg' && /"mode":"plan"/.test(await sent()), await sent());
check('the backend\'s answer shows on the item: "Plan first"', await c.until(`document.querySelector('#head-menu [data-h="mode"] .hm-v')?.textContent === 'Plan first'`), await itemV());

// by the keyboard from the arrow: ↓ on it opens the menu, ↓ to Change mode…, Enter opens the list; Esc closes it
await ev(`document.querySelector('[data-head-menu]').focus()`);
await K.down();
for (let i = 0; i < 6 && (await focusK()) !== 'mode'; i++) await K.down();
check('the menu\'s keys reach Change mode…', (await focusK()) === 'mode', await focusK());
await K.enter();
check('Enter on it opens the list on the new mode', await c.until(`document.activeElement?.id === 'mode-list'`) && await ev(`document.querySelector('#mode-list [aria-selected="true"] .n').textContent.startsWith('❯ Plan first')`));
await K.esc();
check('Esc closes it, the focus back on the arrow, nothing sent', (await list()) === null && (await focusK()) === 'more' && (await ev(`__plumie.sent('setMode').length`)) === 1, await focusK());

// a click on a row picks it
await fromHeadMenu(c, '[data-h="mode"]'); await c.until(`document.activeElement?.id === 'mode-list'`);
await clickOn(c, '#mode-list .it[data-mode="acceptEdits"]');
check('a click on a row sends it', await c.until(`__plumie.sent('setMode').length === 2`) && /"mode":"acceptEdits"/.test(await sent()) && (await list()) === null, await sent());
check('and the item follows: "Accept edits"', await c.until(`document.querySelector('#head-menu [data-h="mode"] .hm-v')?.textContent === 'Accept edits'`), await itemV());

// the Actions list's row runs the same function
await ev(`document.getElementById('msg').focus()`);
await type('/mode');
const row = `[...document.querySelectorAll('#slash .it')].find(r => r.querySelector('.n').textContent.trim() === 'Change mode…')`;
check('the Actions list has Change mode…, with the mode now', await c.until(`!!${row}`) && await ev(`${row}.querySelector('.d').textContent.endsWith('now Accept edits')`), await ev(`document.getElementById('slash')?.textContent`));
await ev(`${row}.id = 'pick-mode'`);
await clickOn(c, '#pick-mode');
check('a pick of it opens the same list, and the typed / goes', await c.until(`document.activeElement?.id === 'mode-list'`) && (await ev(`document.getElementById('msg').value`)) === '');
await clickOn(c, '#mode-list [data-mo-close]');
check('its Close closes it, nothing sent', (await list()) === null && (await ev(`__plumie.sent('setMode').length`)) === 2);

// light and dark shots of the open list: PLUMIE_MODE_SHOTS
const out = process.env.PLUMIE_MODE_SHOTS;
if (out) {
  mkdirSync(out, { recursive: true });
  await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false });
  for (const theme of ['light', 'dark']) {
    await c.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] }); await sleep(300);
    await fromHeadMenu(c, '[data-h="mode"]'); await c.until(`document.activeElement?.id === 'mode-list'`); await K.down(); await sleep(200);
    writeFileSync(`${out}/${theme}-mode-list.png`, Buffer.from((await c.cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
    await K.esc(); await sleep(150);
  }
  await c.cdp('Emulation.setEmulatedMedia', { features: [] });
}
c.print(); c.close();
