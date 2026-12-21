// Shared helpers for the page checks: waiting, the key table, screenshots and transcript record builders.
// No import of cdp.mjs here, so a suite's `make` mode can use the builders without a browser.
import fs from 'node:fs';
import path from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// a fake clock for the page's timers (a check's own global, not the page's): once CLOCK is evaluated the page's setTimeout
// and clearTimeout hold their callbacks, `tick(ms)` runs those due in order, and `restore` hands what is left back to
// the real timers. So "still at 1.3 s, back at 1.5 s" reads the page's timer, not the machine's speed.
export const CLOCK = `window.__clock = (() => { const st = window.setTimeout, ct = window.clearTimeout, q = new Map(); let now = 0, n = 1e9;
  window.setTimeout = (fn, ms = 0, ...a) => { q.set(++n, { at: now + Math.max(0, +ms || 0), fn, a }); return n; };
  window.clearTimeout = (i) => { if (!q.delete(i)) ct.call(window, i); };
  return { tick(ms) { const end = now + ms; for (;;) { let id = null, t = null; for (const [i, x] of q) if (x.at <= end && (!t || x.at < t.at)) { id = i; t = x; }
      if (!t) break; q.delete(id); now = t.at; t.fn(...t.a); } now = end; return true; },
    restore() { window.setTimeout = st; window.clearTimeout = ct; for (const [, x] of q) st.call(window, x.fn, Math.max(0, x.at - now), ...x.a); q.clear(); delete window.__clock; return true; } }; })(), true`;
// an exception in a page expression (cdp.mjs `ev` throws it); its message names the expression
export class PageError extends Error {
  constructor(msg, expr) { super(`page exception: ${msg} in: ${expr.replace(/\s+/g, ' ').slice(0, 120)}`); this.name = 'PageError'; }
}
// Polls `ev(expr)` until it is === true, for `ms` at most; false on a timeout. A page exception counts as
// not yet (an element not there yet), but one on the last try is rethrown, so a renamed global fails.
// Suites call it as `c.until(expr, ms)`.
export async function until(ev, expr, ms = 5000) {
  for (const end = Date.now() + ms; ;) {
    let last = null;
    try { if ((await ev(expr)) === true) return true; } catch (e) { if (!(e instanceof PageError)) throw e; last = e; }
    if (Date.now() > end) { if (last) throw last; return false; }
    await sleep(50);
  }
}

// Real key presses through `c.key`: K.j(), K.G() (with Shift), K.esc(), K.next() (Cmd-Shift-]) and so on.
const NAMED = {
  esc: ['Escape', 'Escape', 27], enter: ['Enter', 'Enter', 13], tab: ['Tab', 'Tab', 9], space: [' ', 'Space', 32],
  backspace: ['Backspace', 'Backspace', 8], slash: ['/', 'Slash', 191],
  down: ['ArrowDown', 'ArrowDown', 40], up: ['ArrowUp', 'ArrowUp', 38], right: ['ArrowRight', 'ArrowRight', 39], left: ['ArrowLeft', 'ArrowLeft', 37],
};
export function keyTable(key) {
  const K = {};
  for (const ch of 'abcdefghijklmnopqrstuvwxyz') {
    const up = ch.toUpperCase(), code = 'Key' + up, vk = up.charCodeAt(0);
    K[ch] = () => key(ch, { code, vk });
    K[up] = () => key(up, { shift: true, code, vk });
  }
  for (const [name, [k, code, vk]] of Object.entries(NAMED)) K[name] = () => key(k, { code, vk });
  K.next = () => key(']', { meta: true, shift: true, code: 'BracketRight', vk: 221 });
  K.prev = () => key('[', { meta: true, shift: true, code: 'BracketLeft', vk: 219 });
  K.ctrlJ = () => key('j', { ctrl: true, code: 'KeyJ', vk: 74 });
  K.ctrlK = () => key('k', { ctrl: true, code: 'KeyK', vk: 75 });
  K.cmdF = () => key('f', { meta: true, code: 'KeyF', vk: 70 });
  return K;
}
// Enter as a keyboard types it, with its "\r": a focused <summary> opens or closes on it (K.enter sends the key alone)
export async function enterKey(c) {
  for (const type of ['keyDown', 'keyUp']) await c.cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) });
}

// The page's test API (window.__plumie, js/test-api.js): state getters, a spy on sent frames, injection.
// page(c).cur() is a copy of the shown session; inside a page expression write `__plumie.cur()`.
export const page = (c) => ({
  current: () => c.ev('__plumie.current()'), view: () => c.ev('__plumie.view()'), focused: () => c.ev('__plumie.focused()'),
  mounted: () => c.ev('__plumie.mounted()'), cur: () => c.ev('__plumie.cur()'), data: () => c.ev('__plumie.data()'),
});
// A real click (a mouse press and release through CDP) at the middle of the first element matching `sel`, scrolled
// into view first: the page's mousedown handlers run as for a person's click. False when no element matches.
// A real click, pressed and released, that lands: when the element was redrawn or moved between the measure, the press
// and the release (a server frame redrawing the header; the gap grows with the machine's load), the click goes to
// another element or to none, and it is sent again, at most 3 times. "Landed" is a click event on the element or
// inside it (a capture listener); a click that loaded another document counts as landed (never sent twice).
// False when 3 clicks missed, so a check that tests the result fails at the click, not later.
export async function clickOn(c, sel) {
  const S = JSON.stringify(sel);
  for (let n = 0; n < 3; n++) {
    const r = await c.ev(`(() => { const e = document.querySelector(${S}); if (!e) return null; e.scrollIntoView({ block: 'nearest' });
      if (window.__plumieClickL) document.removeEventListener('click', window.__plumieClickL, true);
      window.__plumieClicked = false; window.__plumieClickL = (ev) => { if (ev.target?.closest?.(${S})) window.__plumieClicked = true; };
      document.addEventListener('click', window.__plumieClickL, true);
      const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
    if (!r) return n > 0; // gone after a click that missed: what it did removed it
    await c.mouse('mousePressed', r.x, r.y); await c.mouse('mouseReleased', r.x, r.y);
    if (await until(c.ev, `window.__plumieClicked !== false`, 1000)) return true;
  }
  return false;
}
// Waits until process `pid` is gone, `ms` at most; false when it still runs. A restart waits for it, so it never
// starts a second backend on the same state folder beside the old one.
export async function exited(pid, ms = 15_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    try { process.kill(pid, 0); } catch (e) { if (e.code === 'ESRCH') return true; throw e; }
  }
  return false;
}
// An item of the chat header's menu (Find, Rename…, Change model…, Connections; decisions 25, 31), as a person picks it: a click on the
// arrow beside Close chat, then one on the item. False when the arrow, the open menu or the item isn't there.
export async function fromHeadMenu(c, item) {
  if (!(await clickOn(c, '#conv .c-head [data-head-menu]'))) return false;
  if (!(await c.until(`document.getElementById('head-menu')?.hidden === false`, 2000))) return false;
  return clickOn(c, `#head-menu ${item}`);
}
// The message box's row of buttons shown (window.__plumie.buttons()): "actions,stop,send" and so on
export const boxButtons = (c) => c.ev(`__plumie.buttons().map(b => b.k).join(',')`);
// Starts recording what the page sends (from now on, the earlier record dropped); returns sent(...types),
// the frames of those types (all with none) sent since.
export async function spySent(c) {
  await c.ev('__plumie.spy()');
  return (...types) => c.ev(`__plumie.sent(${types.map((t) => JSON.stringify(t)).join(', ')})`);
}
// A server message, handed to the page as if the server sent it.
export const inject = (c, msg) => c.ev(`__plumie.inject(${JSON.stringify(msg)})`);
// Frames sent to the backend from a client of its own (the page's token, from `url`), after its hello.
// It may run before connect() arms the suite's watchdog, so it has its own: 20 s, then the check fails.
export async function serverSend(url, ...msgs) {
  const { WebSocket } = await import('../../../backend/node_modules/ws/wrapper.mjs');
  const u = new URL(url), ws = new WebSocket(`ws://${u.host}/ws`, { origin: u.origin }); // the upgrade checks Origin
  const dog = setTimeout(() => { console.log('FAIL serverSend: no hello from the backend in 20 s'); process.exit(2); }, 20_000);
  try {
    await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
    const hello = new Promise((r) => ws.on('message', (d) => { if (JSON.parse(d).t === 'hello') r(); }));
    ws.send(JSON.stringify({ t: 'auth', token: u.searchParams.get('token') }));
    await hello;
    for (const m of msgs) ws.send(JSON.stringify(m));
    await new Promise((r) => { ws.on('close', r); ws.close(); });
  } finally {
    clearTimeout(dog);
  }
}

// The output panel (R5.6, app.css `.step-out .out:not(.err)`) of the first element `sel` matches: its styles, and
// whether they are the panel's in every place it shows (a step, a `!` command, a shell's view): the --sub fill, a
// 1px --line-2 line, 5.5px corners, 3.5px 9px padding. null when nothing matches.
export const outPanel = (c, sel) => c.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null;
  const st = getComputedStyle(e), v = n => { const i = document.createElement('i'); i.style.color = getComputedStyle(document.documentElement).getPropertyValue(n); document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; };
  const got = { display: st.display, bg: st.backgroundColor, border: [st.borderTopWidth, st.borderRightWidth, st.borderBottomWidth, st.borderLeftWidth, st.borderTopStyle, st.borderTopColor].join(' '), radius: st.borderTopLeftRadius, pad: st.padding };
  const want = { display: 'block', bg: v('--sub'), border: '1px 1px 1px 1px solid ' + v('--line-2'), radius: '5.5px', pad: '3.5px 9px' };
  return { ok: JSON.stringify(got) === JSON.stringify(want), got, want }; })()`);

// The shape of your band whose text includes `text` (a waiting one or a posted one, the first in the log): its height,
// its text's line count, the first line's top and left, the last line's bottom and right and the right end of its widest
// line (reach), each from the band's top left, and the gaps above and below its text's line boxes, so a band that moved but kept its wrapping has the same shape. null when
// no band holds it.
export const bandShape = (c, text) => c.ev(`(() => { const b = [...document.querySelectorAll('#log .prompt')].find(p => p.querySelector('.md')?.textContent.includes(${JSON.stringify(text)}));
  if (!b) return null; const r = b.getBoundingClientRect(), rects = [], w = document.createTreeWalker(b.querySelector('.md'), NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) { if (!n.data.trim()) continue; const g = document.createRange(); g.selectNodeContents(n); rects.push(...[...g.getClientRects()].filter(x => x.width > 0)); }
  const top = Math.min(...rects.map(x => x.top)), bottom = Math.max(...rects.map(x => x.bottom)), firstL = rects.filter(x => x.top - top < 2), lastL = rects.filter(x => bottom - x.bottom < 2);
  let lines = 0, edge = -Infinity; for (const x of [...rects].sort((p, q) => p.top - q.top)) if (x.top + x.height / 2 > edge) { lines++; edge = x.bottom; }
  const m = b.querySelector('.md').getBoundingClientRect();
  return { w: r.width, h: r.height, lines, above: m.top - r.top, below: r.bottom - m.bottom, top: top - r.top, left: Math.min(...firstL.map(x => x.left)) - r.left,
    bottom: bottom - r.top, right: Math.max(...lastL.map(x => x.right)) - r.left, reach: Math.max(...rects.map(x => x.right)) - r.left }; })()`);
// how far a band's text sits below its middle (a bandShape): the gap above its lines minus the gap below them, in px;
// 0 is centred. Measured on the text's line boxes (.md), not its glyphs: the mono font's glyph boxes sit 1.4px high
// in their line in every band, a constant of the font, not of the band
export const offCentre = s => s ? +(s.above - s.below).toFixed(2) : NaN;
// where the queue's Send now sits against the bands and the box (P3.5, 2026-12-10): `mid`, its vertical middle's
// distance below the latest band's bottom edge; `inset`, its right edge's distance in from the band's right end;
// `above`, the box's top's distance below its bottom; `over`, the bands whose text box (.md) it overlaps, by their
// first 30 characters. null when there is no Send now.
export const headPlace = (c) => c.ev(`(() => { const h = document.querySelector('#log .qpin .q-now'); if (!h) return null;
  const r = h.getBoundingClientRect(), band = h.nextElementSibling.getBoundingClientRect(), box = document.querySelector('.dock .composer').getBoundingClientRect();
  const over = [...document.querySelectorAll('#log .prompt .md')].filter(m => { const t = m.getBoundingClientRect(); return r.left < t.right && t.left < r.right && r.top < t.bottom && t.top < r.bottom; });
  return { mid: +((r.top + r.bottom) / 2 - band.bottom).toFixed(2), inset: +(band.right - r.right).toFixed(2), above: +(box.top - r.bottom).toFixed(2), over: over.map(m => m.textContent.trim().slice(0, 30)) }; })()`);
// what differs between two band shapes by more than 0.5 px (or in line count), as "name: a -> b"; [] when they match
export const shapeMoved = (a, b) => !a || !b ? [`no band: ${JSON.stringify([a, b])}`]
  : Object.keys(a).filter(k => Math.abs(a[k] - b[k]) > (k === 'lines' ? 0 : 0.5)).map(k => `${k}: ${+a[k].toFixed(2)} -> ${+b[k].toFixed(2)}`);

// A PNG of the page, or of `clip` ({ x, y, width, height }, scale 1 unless given), written to `file`.
export async function shot(c, file, clip) {
  const r = await c.cdp('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 1, ...clip } } : {}) });
  if (!r.result) throw new Error('screenshot failed: ' + JSON.stringify(r.error));
  fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
  return file;
}
// A shot for people to look at: a copy of `file` (in the run's state folder) in $PLUMIE_SHOTS, as `name`, only when
// that is set. A fixed folder would be shared by every run at once (docs/Page checks.md "Many at a time").
export function keepShot(file, name = path.basename(file)) {
  const out = process.env.PLUMIE_SHOTS;
  if (!out) return;
  fs.mkdirSync(out, { recursive: true });
  fs.copyFileSync(file, path.join(out, name));
}

// A made-up w x h RGB PNG: a hue ramp left to right, darker in a band at the centre (so a crop shows).
export function png(w, h) {
  const chunk = (type, data) => {
    const t = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(t));
    return Buffer.concat([len, t, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const rows = Buffer.alloc((3 * w + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const f = x / Math.max(1, w - 1), mid = Math.abs(x - w / 2) < w / 10 ? 0.55 : 1, o = y * (3 * w + 1) + 1 + 3 * x;
      rows[o] = (90 + 140 * f) * mid; rows[o + 1] = (170 - 60 * f + 40 * (y / h)) * mid; rows[o + 2] = (230 - 150 * f) * mid;
    }
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

// Transcript records (Claude Code JSONL, docs/Claude Code transcripts.md), one line each.
export const line = (o) => JSON.stringify(o) + '\n';
// `s` seconds into a turn that started a minute ago: fresh, so the session reads running (status.ts ages)
export const fresh = (s) => new Date(Date.now() - 60_000 + s * 1000).toISOString();
// Builders for one project folder `cwd`: rec(sid, fields), you (a prompt), said (Claude's text), tool (a tool_use).
// `ts(s)` dates a record from its second; the default is `fresh`.
export function records(cwd, ts = fresh) {
  const rec = (sid, o) => line({ cwd, sessionId: sid, ...o });
  // `mid`: the message id the record belongs to; parallel tool uses share one (one block per record). A tool use with no
  // result that a later message follows reads stopped (2026-12-01).
  const reply = (sid, uuid, s, content, mid) => rec(sid, { type: 'assistant', uuid, timestamp: ts(s), message: { ...(mid ? { id: mid } : {}), role: 'assistant', content } });
  return {
    rec,
    you: (sid, uuid, s, text) => rec(sid, { type: 'user', uuid, timestamp: ts(s), message: { role: 'user', content: text } }),
    said: (sid, uuid, s, text, mid) => reply(sid, uuid, s, [{ type: 'text', text }], mid),
    tool: (sid, uuid, s, id, name, input, mid) => reply(sid, uuid, s, [{ type: 'tool_use', id, name, input }], mid),
  };
}

// The scripted SDK's script for a check's tree: <claude-dir>/sdk-script.json (app/backend/dev/scripted-sdk.ts).
// `extra`: its other top-level keys, such as the writer's reply.
export function writeScript(claudeDir, about, sessions, extra = {}) {
  fs.writeFileSync(`${claudeDir}/sdk-script.json`, JSON.stringify({ about, sessions, ...extra }));
}
// A step: a turn of Plumie's process that started `ago` ms before the backend.
export const running = (ago) => ({ ago, message: { type: 'system', subtype: 'session_state_changed', state: 'running' } });
// The pid file of a Claude Code another app drives through the SDK (entrypoint `sdk-ts`), which has `sid`
// open: no terminal to take over, but a live process, so what its transcript shows running still runs.
export function elsewhere(claudeDir, pid, sid, cwd) {
  fs.mkdirSync(`${claudeDir}/sessions`, { recursive: true });
  fs.writeFileSync(`${claudeDir}/sessions/${pid}.json`, JSON.stringify({
    pid, sessionId: sid, cwd, procStart: 'Mon Nov 23 09:00:00 2026', kind: 'interactive', entrypoint: 'sdk-ts', status: 'busy', statusUpdatedAt: Date.now(),
  }));
}
// The pid file of a Claude Code in a terminal that holds `sid` (docs/Claude Code terminals.md). Under the
// scripted SDK every pid file in the tree is a live CLI that isn't Plumie's; no real process is asked.
export function terminal(claudeDir, pid, sid, cwd, status = 'idle') {
  fs.mkdirSync(`${claudeDir}/sessions`, { recursive: true });
  fs.writeFileSync(`${claudeDir}/sessions/${pid}.json`, JSON.stringify({
    pid, sessionId: sid, cwd, procStart: 'Mon Nov 23 09:00:00 2026', kind: 'interactive', entrypoint: 'cli', status, statusUpdatedAt: Date.now(),
  }));
}
