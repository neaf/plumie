// Dark mode (requirements section 11) on the fixture tree: with nothing stored the page follows the system's
// appearance, live; the switch in the sidebar footer picks the other theme, is stored with the UI state
// (state.json ui.theme) and survives a reload whatever the system says; Alt-click follows the system again.
// In dark mode no container keeps a light background (computed backgrounds of the key containers, then of
// every sizeable element), lines stay 1px, nothing transitions, and the preview draws GitHub Dark's token colours.
// usage: run.sh dark (or node dark.mjs <url> <state-dir>); writes dark-<theme>-<n>.png in the state folder
import fs from 'node:fs';
import path from 'node:path';
import { connect, sleep } from './cdp.mjs';
import { clickOn, fromHeadMenu } from './helpers.mjs';

const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check, until } = c;
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
const system = (v) => c.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: v }] });
const theme = () => ev(`document.documentElement.dataset.theme`);
const stateFile = path.join(stateDir, 'state.json');
const stored = () => { if (!fs.existsSync(stateFile)) return null; try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')).ui?.theme ?? null; } catch { return 'unread'; } };
const storedIs = async (v) => { for (let t = 0; t < 40; t++) { if (stored() === v) return true; await sleep(100); } return false; };
const label = () => ev(`(b => b.getAttribute('aria-label') + '|' + b.title + '|' + getComputedStyle(b.querySelector('.moon')).display + '|' + getComputedStyle(b.querySelector('.sun')).display)(document.getElementById('theme'))`);
// a real click on the switch, with Alt for "follow the system"
const clickSwitch = async (alt) => {
  const r = await ev(`(r => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }))(document.getElementById('theme').getBoundingClientRect())`);
  const m = alt ? 1 : 0;
  for (const type of ['mousePressed', 'mouseReleased']) await c.cdp('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, modifiers: m });
  await sleep(100);
};

/* ---------- following the system, live, with nothing stored ---------- */
await system('light');
await c.load(url);
check('nothing stored: the system is light, the page is light', (await theme()) === 'light' && stored() === null, `${await theme()} ${stored()}`);
check('in light mode the switch is a moon labelled Dark mode', (await label()) === 'Dark mode|Dark mode|block|none', await label());
await system('dark');
check('the system turns dark: the page follows at once, without a reload', await until(`document.documentElement.dataset.theme === 'dark'`, 1000), await theme());
check('in dark mode the switch is a sun labelled Light mode', (await label()) === 'Light mode|Light mode|none|block', await label());
check('the switch has no border and no background', await ev(`(s => s.borderTopWidth === '0px' && s.backgroundColor === 'rgba(0, 0, 0, 0)')(getComputedStyle(document.getElementById('theme')))`));
check('the switch sits first in the sidebar\'s foot, left of Open chat', await ev(`(() => { const t = document.getElementById('theme').getBoundingClientRect(), o = document.getElementById('past-chats').getBoundingClientRect(); return t.right <= o.left && !!document.getElementById('theme').closest('.side-foot'); })()`));

/* ---------- a choice sticks: stored, and kept over a reload against the system ---------- */
await clickSwitch(false);
check('a click picks light while the system is dark', (await theme()) === 'light');
check('the choice is stored with the UI state (state.json ui.theme)', await storedIs('light'), String(stored()));
check('a chosen theme says how to follow the system again', (await label()).startsWith('Dark mode|Dark mode (Alt-click follows the system)'), await label());
await ev(`localStorage.clear()`); // the stored UI state alone brings it back
await c.load(url);
check('after a reload the stored light stays, though the system is dark', (await theme()) === 'light', await theme());
await system('light'); await system('dark');
check('a chosen theme ignores the system changing', (await theme()) === 'light');
await clickSwitch(true);
check('Alt-click follows the system again (dark), and clears the stored choice', (await theme()) === 'dark' && (await storedIs(null)), `${await theme()} ${stored()}`);
await clickSwitch(false); await clickSwitch(false);
check('two clicks: light, then dark, stored', (await theme()) === 'dark' && (await storedIs('dark')), `${await theme()} ${stored()}`);
await system('light');
await c.load(url);
check('after a reload the stored dark stays, though the system is light', (await theme()) === 'dark', await theme());

/* ---------- the look in dark mode ---------- */
const shots = [];
const shot = async (name) => { const f = `${stateDir}/dark-${await theme()}-${name}.png`; fs.writeFileSync(f, Buffer.from((await c.cdp('Page.captureScreenshot', { format: 'png' })).result.data, 'base64')); shots.push(f); };
// the luminance of every sizeable element's own opaque background; marks, tags and controls are drawn on purpose
const LIGHT = `(() => {
  const lum = (s) => { const m = s.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(',').map(Number); if (a < .5) return null;
    return [r, g, b].map((v) => v / 255).map((v) => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0); };
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.ind, .kind, .btn.primary, .o.on, .theme-btn, svg, img')) continue;
    const r = el.getBoundingClientRect(); if (r.width < 24 || r.height < 12) continue;
    const l = lum(getComputedStyle(el).backgroundColor);
    if (l !== null && l > .12) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + [...el.classList].join('.')) + ' ' + getComputedStyle(el).backgroundColor);
  }
  return out.slice(0, 8);
})()`;
const KEY = ['body', '.side', '.conv', '.panel', '.log', '.dock', '.dock .status', '.composer', '.rail', '.main-row', '.card', '.md pre', '.ln.files .diff', '.dl.a', '.dl.d', '.dl .no', '.prompt', '.toast',
  '.open-list', '.past-panel', '#past-view .search', '.pc[aria-selected="true"]', '.fl-card', '.fo', '.wk', '.slash', '.slash .it[aria-selected="true"]', '.preview', '.pv-panel', '.pl .no', '.viewer', '.nd-head', '.qo', '.o', '.row[aria-current="true"]'];
const keyBgs = () => ev(`(${JSON.stringify(KEY)}).flatMap(s => [...document.querySelectorAll(s)].slice(0, 3).map(e => [s, getComputedStyle(e).backgroundColor])).filter(([, b]) => b !== 'rgba(0, 0, 0, 0)')`);
const lightKeys = (list) => list.filter(([, b]) => { const [r, g, bl] = b.match(/[\d.]+/g).map(Number); return (r + g + bl) / 3 > 110; });
const failed = [];
const sample = async (where) => {
  const keys = await keyBgs(), bad = [...lightKeys(keys).map(([s, b]) => `${s} ${b}`), ...(await LIGHTER())];
  if (bad.length) failed.push(`${where}: ${bad.join(', ')}`);
  return keys.length;
};
const LIGHTER = () => ev(LIGHT);
let sampled = 0;
// every session of the fixture tree: working with a subagent wave, files changed, a needs-you card
const sids = await ev(`[...document.querySelectorAll('#groups .row')].map(r => r.dataset.id)`);
for (const sid of sids) {
  await ev(`document.querySelector('#groups .row[data-id="${sid}"]').click()`);
  await sleep(700);
  // every file list open (it starts folded, decision 38) and every file line's diff (the preview's Details,
  // made-files.js) drawn, so its rows and gutters are sampled
  await ev(`document.querySelectorAll('#log .ln.files > details.fold').forEach(d => { d.open = true; }); document.querySelectorAll('#log .fx .diff[hidden]').forEach(d => { d.hidden = false; })`);
  await sleep(150);
  sampled += await sample(sid.slice(0, 8));
  await shot(sid.slice(0, 8));
}
// the Actions list and the header's model list, the Open list, a toast, the image viewer, the file preview
await clickOn(c, '.dock .c-row [data-box="actions"]');
await sleep(300);
check('the Actions button opens the Actions list', await ev(`!!document.querySelector('.slash:not([hidden]) .it')`));
sampled += await sample('Actions list'); await shot('slash');
await clickOn(c, '#slash [data-menu-close]'); await sleep(100);
check('its Close closes it', await ev(`!!document.getElementById('slash').hidden`));
await fromHeadMenu(c, '[data-h="model"]'); await sleep(300);
check('Change model… opens the model list', await ev(`!!document.querySelector('#model-list:not([hidden]) .it')`));
sampled += await sample('model list'); await shot('model-list');
await clickOn(c, '#model-list [data-ml-close]'); await sleep(100);
await ev(`document.activeElement.blur()`);
await ev(`document.getElementById('past-chats').click()`); await sleep(400);
check('Open chat opens', await ev(`document.getElementById('past-view')?.hidden === false`));
sampled += await sample('Open chat'); await shot('past-chats');

await c.key('Escape', { code: 'Escape', vk: 27 }); // the search has focus: Esc closes it
check('Esc closes Open chat', (await ev(`__plumie.pastChats().shown`)) === false);
await ev(`__plumie.inject({ t: 'toast', text: 'A toast in dark mode' })`); await sleep(100);
sampled += await sample('toast');
const img = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#4493F8"/></svg>');
// a thumbnail of its own, clicked: the page opens the viewer on any .thumb[data-full-src] (images.js)
await ev(`(() => { document.body.insertAdjacentHTML('beforeend', '<div class="thumbs" id="dk-thumbs"><button class="thumb" data-full-src="${img}"></button></div>'); document.querySelector('#dk-thumbs .thumb').click(); })()`); await sleep(300);
check('the image viewer opens', await ev(`!!document.querySelector('.viewer')`));
sampled += await sample('viewer'); await shot('viewer');
await c.key('Escape', { code: 'Escape', vk: 27 }); await ev(`document.getElementById('dk-thumbs').remove()`); await sleep(200);
check('Esc closes the image viewer', await ev(`!document.querySelector('.viewer')`));
check('enough key containers sampled in dark mode', sampled >= 40, String(sampled));
check('no element keeps a light background in dark mode', !failed.length, failed.slice(0, 6).join(' | '));

/* the preview draws highlight.js's classes in GitHub Dark's colours (dark.css); the request names no theme */
await ev(`document.querySelector('#groups .row[data-id^="11111111"]').click()`); await sleep(700); // the session with files changed
const PV = '/Users/fixture/dev/demo/plan.ts';
const pvDark = await ev(`(() => { __plumie.spy();
  // a link to a text file (any a[data-path] asks for the preview, transcript.js); the fixture's own files aren't on
  // this Mac, so the reply is handed to the page as the backend writes it
  const a = document.createElement('a'); a.href = '#'; a.dataset.path = ${JSON.stringify(PV)}; document.getElementById('log').append(a);
  a.click(); a.remove();
  const sent = __plumie.sent('preview')[0] || null;
  __plumie.inject({ t: 'preview', path: ${JSON.stringify(PV)}, display: '~/dev/demo/plan.ts', lang: 'TypeScript', lines: 1, truncated: false, size: 40,
    html: '<span class="hljs-keyword">const</span> <span class="hljs-title function_">plan</span> = <span class="hljs-string">&quot;x&quot;</span>; <span class="hljs-comment">// c</span>' });
  const col = (c) => getComputedStyle(document.querySelector('#pv-lines .' + c)).color;
  return { sent, kw: col('hljs-keyword'), title: col('hljs-title'), str: col('hljs-string'), comment: col('hljs-comment') }; })()`);
check('a preview request names no theme', pvDark.sent && !('theme' in pvDark.sent), JSON.stringify(pvDark.sent));
check('the preview\'s tokens in GitHub Dark colours', pvDark.kw === 'rgb(255, 123, 114)' && pvDark.title === 'rgb(210, 168, 255)' && pvDark.str === 'rgb(165, 214, 255)' && pvDark.comment === 'rgb(139, 148, 158)', JSON.stringify(pvDark));
await c.key('Escape', { code: 'Escape', vk: 27 }); await sleep(200);

/* lines stay 1px; nothing transitions, so the switch is instant */
check('panel and diff lines stay 1px', await ev(`[...document.querySelectorAll('.panel, .diff, .main-row')].every(e => getComputedStyle(e).borderTopWidth === '1px')`));
/* depth (2026-12-02, "I like a little 3D but keep sharpness"): a soft shadow only under the main panels, the
   conversation card drawn above the sidebar, the open tab with no edges and no curves; inner elements raised by
   hard edges only (no blur), an even 1px border all round, no thick left edge */
const DEPTH = `(() => {
  const parts = (b) => b === 'none' ? [] : b.split(/,(?![^(]*\\))/);
  const blur = (p) => +((p.match(/\\)\\s*-?[\\d.]+px -?[\\d.]+px ([\\d.]+)px/) || [])[1] || 0);
  const inner = [...document.querySelectorAll('.card, .main-row, .rv, .qa-card, .composer, .btn, .kind, .nd-head')];
  const blurred = inner.filter((e) => parts(getComputedStyle(e).boxShadow).some((p) => blur(p) > 0)).map((e) => e.className);
  const uneven = [...document.querySelectorAll('.card, .main-row, .rv')].filter((e) => (s => ['Top', 'Right', 'Bottom'].some((d) => s['border' + d + 'Width'] !== s.borderLeftWidth))(getComputedStyle(e))).map((e) => e.className);
  const bevel = [...document.querySelectorAll('.card, .main-row')].every((e) => /inset/.test(getComputedStyle(e).boxShadow));
  /* the two main panels' blur is on the frame's pseudo-element in their cell, on a layer of its own, never on the
     panel itself (docs/WKWebView and AppKit.md, "the frame and the main panels' shadow repaint with the content") */
  const conv = document.querySelector('.conv'), cell = (e) => e.matches('.conv > .thread') ? '::before' : e.matches('.conv > .rail') ? '::after' : null;
  const panel = [...document.querySelectorAll('.panel')].every((e) => (c => c
    ? !parts(getComputedStyle(e).boxShadow).some((p) => blur(p) > 0) && parts(getComputedStyle(conv, c).boxShadow).some((p) => blur(p) === 16) && getComputedStyle(conv, c).willChange === 'transform'
    : parts(getComputedStyle(e).boxShadow).some((p) => blur(p) === 16))(cell(e)));
  const tab = document.querySelector('#groups .row[aria-current="true"]'), ts = tab && getComputedStyle(tab);
  const tabOk = !!tab && ts.borderTopColor === 'rgba(0, 0, 0, 0)' && ts.borderTopLeftRadius === '10px' && ts.borderTopRightRadius === '0px' && [...tab.querySelectorAll('.cap')].every((c) => getComputedStyle(c).display === 'none');
  const above = +getComputedStyle(document.querySelector('.conv')).zIndex > +getComputedStyle(document.querySelector('.side')).zIndex;
  return { blurred, uneven, bevel, panel, tabOk, above, n: inner.length };
})()`;
const depthOk = (d) => d.n > 3 && !d.blurred.length && !d.uneven.length && d.bevel && d.panel && d.tabOk && d.above;
check('depth: blur only under the main panels, the card above the open tab, inner elements hard-edged and even', depthOk(await ev(DEPTH)), await ev(DEPTH));
// a subagent with no description (the fixture's aaaa0005, no meta yet) is named by its prompt's first line (2026-12-02)
check('every sidebar sub-line has a name; one with no description takes its prompt\'s first line (R4.2)', await ev(`(() => {
  const ls = [...document.querySelectorAll('#groups .r-agent')];
  return ls.length > 0 && ls.every(l => l.querySelector('b')?.textContent.trim()) && ls.some(l => l.textContent.includes('A subagent whose meta has not arrived.'));
})()`), await ev(`[...document.querySelectorAll('#groups .r-agent')].map(l => l.textContent.trim())`));
await ev(`document.querySelector('.row[data-id^="44444444"]')?.click()`);
await until(`document.querySelectorAll('.rail [data-agent] .n').length > 0`, 4000);
check('every helper in the panel has a name; one with no description takes its prompt\'s first line', await ev(`(() => {
  const ls = [...document.querySelectorAll('.rail [data-agent] .n')];
  return ls.length > 0 && ls.every(l => l.textContent.trim()) && ls.some(l => l.textContent.includes('A subagent whose meta has not arrived.'));
})()`), await ev(`[...document.querySelectorAll('.rail [data-agent] .n')].map(l => l.textContent.trim())`));
check('no transition on the page', await ev(`[...document.querySelectorAll('body, body *')].every(e => { const s = getComputedStyle(e); return s.transitionDuration.split(',').every(d => parseFloat(d) === 0); })`));
// the frame is the darkest surface, under the grain; the switch back is instant: the plum frame in the same frame.
// The grain is the root's fixed background only, painted once on its own layer; the body draws none.
check('dark: the frame (#20171E, with the grain) is darker than the cards (#312A2F)', await ev(`(s => s.backgroundColor === 'rgb(32, 23, 30)' && s.backgroundImage.includes('grain.png') && s.backgroundAttachment.startsWith('fixed')
  && getComputedStyle(document.body).backgroundImage === 'none' && getComputedStyle(document.querySelector('.panel')).backgroundColor === 'rgb(49, 42, 47)')(getComputedStyle(document.documentElement))`));
await ev(`document.getElementById('theme').click()`); // dark now: the switch picks light
check('the switch is instant: light at once (the plum frame #462F40)', await ev(`getComputedStyle(document.documentElement).backgroundColor === 'rgb(70, 47, 64)'`));
check('light: the same depth, hard-edged inside, soft only under the main panels', depthOk(await ev(DEPTH)), await ev(DEPTH));
// the same states in light, for the side-by-side review
for (const sid of sids) { await ev(`document.querySelector('#groups .row[data-id="${sid}"]').click()`); await sleep(500); await shot(sid.slice(0, 8)); }
await ev(`document.getElementById('past-chats').click()`); await sleep(300); await shot('past-chats');
await c.key('Escape', { code: 'Escape', vk: 27 });
await clickSwitch(true); // follows the system again
console.log('shots: ' + shots.length + ' in ' + stateDir);
c.print();
c.close();
