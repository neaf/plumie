// Reordering groups (R4.5, 2026-12-02), in light and dark, with real pointer events (CDP Input). A group's heading
// drags the whole group: the copy is the heading with its sessions at 50% opacity, 14px to the right; the only targets
// are the places between groups, with the blue line and dot (no row target, no "New group" gap, no placeholder); the
// places next to the dragged group are none. The third group moved to first keeps its place after a reload. A click
// on a heading stays a click, a double-click still renames, Not in a group isn't dragged, and a session's drag still
// shows a row's insert line and the gaps.
// usage: run.sh grouporder (or node grouporder.mjs <url> <state-dir>). Writes grouporder-<theme>.png.
import path from 'node:path';
import { connect, sleep } from './cdp.mjs';
import { shot, serverSend } from './helpers.mjs';

const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check, until, mouse } = c;
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await c.load(url);

const ROW = (p) => `[...document.querySelectorAll('#groups .row')].find(r => r.dataset.id.startsWith('${p}'))`;
const HEAD = (i) => `document.querySelectorAll('#groups .group:not(.others) > .th')[${i}]`;
const SEC = (i) => `document.querySelectorAll('#groups .group:not(.others)')[${i}]`;
const rect = (sel) => ev(`(() => { const e = ${sel}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top, h: r.height, l: r.left }; })()`);
// the layout as the backend sent it: the shown groups by name with their open sessions by first digit
const L = () => ev(`(() => { const l = __plumie.layout(), open = new Set(__plumie.data().map(s => s.id)), shown = ids => ids.filter(id => open.has(id)).map(x => x[0]);
  return JSON.stringify({ groups: l.groups.map(g => ({ name: g.name, ids: shown(g.ids) })).filter(g => g.ids.length), others: shown(l.others) }); })()`);
const names = async () => JSON.parse(await L()).groups.map((g) => g.name);
const settle = async () => { await sleep(50); if (!(await until('__plumie.acting() === 0', 3000))) check('intent acked', false); };
// what the page shows mid-drag: the ghost, the target and where its line is
const seen = () => ev(`(() => { const g = document.querySelector('.ghost'), t = document.querySelector('#groups [class*="drop-"]');
  const line = t && getComputedStyle(t, '::before'), dot = t && getComputedStyle(t, '::after');
  return { ghost: g ? { group: g.classList.contains('group'), fixed: getComputedStyle(g).position === 'fixed', op: getComputedStyle(g).opacity, left: g.getBoundingClientRect().left, head: !!g.querySelector('.th'), rows: g.querySelectorAll('.row').length } : null,
    cls: t ? [...t.classList].find(x => x.startsWith('drop-')) : null, on: t?.dataset.group ?? null, rowTarget: !!document.querySelector('#groups .row[class*="drop-"]'),
    line: line ? { content: line.content, h: line.height, bg: line.backgroundColor } : null, dot: dot ? { w: dot.width, border: dot.borderTopColor } : null,
    gaps: document.body.classList.contains('drop-gaps') || [...document.querySelectorAll('#groups .g-gap')].some(x => getComputedStyle(x).display !== 'none'),
    placeholder: [...document.querySelectorAll('.g-empty')].some(x => getComputedStyle(x).display !== 'none') }; })()`);

// three groups and one session not in a group, sent from a socket of the check's own: Alpha [1], Beta [2], Gamma [3, 4], [5]
const ids = await ev(`__plumie.data().map(s => s.id).sort()`);
check('five sessions, all in Not in a group', ids.length === 5 && (await L()) === '{"groups":[],"others":["1","2","3","4","5"]}', await L());
await serverSend(url,
  { t: 'ownGroup', id: 'o1', sid: ids[0], group: 'gAlpha', name: 'Alpha' },
  { t: 'ownGroup', id: 'o2', sid: ids[1], group: 'gBeta', name: 'Beta' },
  { t: 'ownGroup', id: 'o3', sid: ids[2], group: 'gGamma', name: 'Gamma' },
  { t: 'moveSession', id: 'o4', sid: ids[3], after: ids[2] });
check('three groups', await until(`document.querySelectorAll('#groups .group:not(.others)').length === 3 && ${ROW('4')}?.closest('section').dataset.group === 'gGamma'`), await L());

// headless Chrome can't emulate (hover: none): the rule itself
check('on a device without hover, every group\'s Edit is always shown', await ev(`[...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r instanceof CSSMediaRule && r.conditionText.replace(/\\s/g, '') === '(hover:none)' && [...r.cssRules].some(x => x.selectorText === '.side .g-edit-btn' && x.style.opacity === '1')); } catch { return false; } })`));

for (const theme of ['light', 'dark']) {
  await c.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
  check(`${theme}: the page is in the ${theme} theme`, await until(`document.documentElement.dataset.theme === '${theme}'`));
  const before = await L(), order = await names();

  // a click on a heading is a click: no drag, nothing moves
  let h = await rect(HEAD(2));
  await mouse('mousePressed', h.x, h.y + h.h / 2); await mouse('mouseMoved', h.x + 2, h.y + h.h / 2 + 2); await mouse('mouseReleased', h.x + 2, h.y + h.h / 2 + 2);
  await sleep(100);
  check(`${theme}: a click on a heading starts no drag and moves nothing`, !(await ev(`!!document.querySelector('.ghost') || document.body.classList.contains('is-dragging')`)) && (await L()) === before, await L());
  // a double-click on its name renames, in the heading (R4.7), and so does its Edit button (Plumie P8.4); Esc keeps the name
  for (const n of [1, 2]) {
    await c.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: h.x, y: h.y + h.h / 2, button: 'left', buttons: 1, clickCount: n });
    await c.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: h.x, y: h.y + h.h / 2, button: 'left', buttons: 0, clickCount: n });
  }
  check(`${theme}: a double-click on a heading opens its name field in the heading and drags nothing`, await until(`document.activeElement?.id === 'g-input' && !!document.activeElement.closest('.th') && document.activeElement.dataset.group === ${SEC(2)}.dataset.group`, 2000) && (await L()) === before, await L());
  await ev(`document.getElementById('g-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  check(`${theme}: Esc closes the heading's field, the name kept`, !(await ev(`!!document.getElementById('g-input')`)) && (await L()) === before, await L());
  // its Edit shows only while the pointer is over its heading or the heading has the focus, in its place (P8.4, decision 52)
  const EB = `${SEC(2)}.querySelector('[data-g="edit"]')`, op = (i) => ev(`getComputedStyle(${SEC(i)}.querySelector('[data-g="edit"]')).opacity`);
  const nameAt = () => ev(`${SEC(2)}.querySelector('.g-name').getBoundingClientRect().left`), name0 = await nameAt();
  await mouse('mouseMoved', 5, 890); await sleep(50);
  check(`${theme}: at rest every group's Edit is hidden`, (await op(0)) === '0' && (await op(1)) === '0' && (await op(2)) === '0', [await op(0), await op(1), await op(2)]);
  await mouse('mouseMoved', h.l + 20, h.y + h.h / 2); await sleep(50);
  check(`${theme}: hovering a heading shows its Edit alone, and its name doesn't move`, (await op(2)) === '1' && (await op(1)) === '0' && (await nameAt()) === name0, [await op(2), await op(1)]);
  await mouse('mouseMoved', 5, 890); await ev(`${EB}.focus()`); await sleep(50);
  check(`${theme}: with the focus on it, its Edit shows with the pointer away`, (await op(2)) === '1' && (await op(1)) === '0', await op(2));
  await ev(`document.activeElement.blur()`);
  const eb = await rect(EB);
  await mouse('mouseMoved', eb.x, eb.y + eb.h / 2); await sleep(50);
  check(`${theme}: with the pointer on it, its Edit shows`, (await op(2)) === '1', await op(2));
  await c.mouse('mousePressed', eb.x, eb.y + eb.h / 2); await c.mouse('mouseReleased', eb.x, eb.y + eb.h / 2);
  check(`${theme}: a click on its Edit opens its name field and drags nothing`, await until(`document.activeElement?.id === 'g-input' && document.activeElement.dataset.group === ${SEC(2)}.dataset.group`, 2000) && (await L()) === before, await L());
  await ev(`document.getElementById('g-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  check(`${theme}: Esc closes it, the name kept`, !(await ev(`!!document.getElementById('g-input')`)) && (await L()) === before, await L());

  // Not in a group isn't dragged
  const o = await rect(`document.querySelector('.others > .th')`);
  await mouse('mousePressed', o.x, o.y + o.h / 2); await mouse('mouseMoved', o.x + 8, o.y + o.h / 2 + 8); await mouse('mouseMoved', o.x + 8, o.y - 40);
  check(`${theme}: Not in a group's heading drags nothing`, !(await ev(`!!document.querySelector('.ghost')`)));
  await mouse('mouseReleased', o.x + 8, o.y - 40); await sleep(100);

  // the third group's heading, past the 5px start: the copy is the group, the targets the places between groups
  h = await rect(HEAD(2));
  const sec = await rect(SEC(2)), third = await ev(`${SEC(2)}.dataset.group`), rows = await ev(`${SEC(2)}.querySelectorAll('.row').length`);
  await mouse('mousePressed', h.x, h.y + h.h / 2);
  await mouse('mouseMoved', h.x + 6, h.y + h.h / 2 + 6);
  let s = await seen();
  check(`${theme}: the copy is the heading with its sessions, at 50% opacity`, s.ghost?.group === true && s.ghost.fixed && s.ghost.head && s.ghost.rows === rows && s.ghost.op === '0.5', s.ghost);
  check(`${theme}: no "New group" gap and no placeholder open for a group's drag`, !s.gaps && !s.placeholder, s);
  check(`${theme}: over the dragged group itself there is no target`, s.cls === null, s);
  // over a row of the first group (its top half): no row target, the place before the first group is
  const r1 = await rect(`${SEC(0)}.querySelector('.row')`), top = await rect(SEC(0));
  const y = Math.min(r1.y + r1.h * 0.5, top.y + top.h / 2 - 2);
  await mouse('mouseMoved', r1.x, y - 4); await mouse('mouseMoved', r1.x, y);
  s = await seen();
  check(`${theme}: the copy follows 14px to the right of the pointer`, Math.abs(s.ghost.left - (sec.l + (r1.x - h.x - 6) + 14)) < 2, { left: s.ghost.left, want: sec.l + (r1.x - h.x - 6) + 14 });
  check(`${theme}: a row is no target in a group's drag`, !s.rowTarget, s);
  check(`${theme}: the place before the first group is the target`, s.cls === 'drop-slot' && s.on === (await ev(`${SEC(0)}.dataset.group`)), s);
  check(`${theme}: shown as the blue 2px line with a dot`, s.line.content !== 'none' && s.line.h === '2px' && s.dot.w === '7px' && s.line.bg === s.dot.border && /^rgb\(\d+, \d+, 255\)$/.test(s.line.bg), JSON.stringify({ line: s.line, dot: s.dot }));
  await shot(c, path.join(stateDir, `grouporder-${theme}.png`), await ev(`(r => ({ x: r.left, y: r.top, width: r.width + 60, height: Math.min(r.height, 520) }))(document.querySelector('.side').getBoundingClientRect())`));
  // below the last group: the place above Not in a group
  const oth = await rect(`document.querySelector('.others')`);
  await mouse('mouseMoved', oth.x, oth.y + 6);
  s = await seen();
  check(`${theme}: the place after the last group is above Not in a group, but not next to the dragged group`, s.cls === null, s);
  await mouse('mouseMoved', r1.x, y - 4); await mouse('mouseMoved', r1.x, y);
  await mouse('mouseReleased', r1.x, y);
  await settle();
  const want = [order[2], order[0], order[1]];
  check(`${theme}: the third group moved to first, whole`, JSON.stringify(await names()) === JSON.stringify(want) && JSON.parse(await L()).groups[0].ids.length === rows, await L());
  check(`${theme}: the drag is over`, !(await ev(`!!document.querySelector('.ghost, .dragging, #groups [class*="drop-"]') || document.body.classList.contains('is-dragging') || document.body.classList.contains('drag-group')`)));
  check(`${theme}: Not in a group stays last`, await ev(`document.querySelector('#groups > section:last-of-type')?.dataset.group === 'others'`));
  check(`${theme}: the moved group is the first heading`, (await ev(`${SEC(0)}.dataset.group`)) === third);

  // kept over a reload
  const after = await L();
  await c.load(url);
  check(`${theme}: the order is kept after a reload`, (await L()) === after && JSON.stringify(await ev(`[...document.querySelectorAll('#groups .group:not(.others) .g-name')].map(n => n.textContent)`)) === JSON.stringify(want), await L());

  // a session's drag as before: a row's edge shows the insert line, the gaps open, the drop inserts
  const from = '5';
  const a = await rect(ROW(from));
  await mouse('mousePressed', a.x, a.y + a.h / 2); await mouse('mouseMoved', a.x + 6, a.y + a.h / 2 + 6);
  await sleep(400);
  if (theme === 'light') {
    const b = await rect(`${SEC(0)}.querySelector('.row')`), target = await ev(`${SEC(0)}.querySelector('.row').dataset.id[0]`);
    await mouse('mouseMoved', b.x, b.y + b.h * 0.12 - 4); await mouse('mouseMoved', b.x, b.y + b.h * 0.12);
    s = await seen();
    check(`${theme}: a session's drag: its copy is the row, the gaps open, a row's top edge shows the insert line`, s.ghost?.group === false && s.gaps && s.cls === 'drop-before' && s.rowTarget, s);
    await mouse('mouseReleased', b.x, b.y + b.h * 0.12); await settle();
    check(`${theme}: the session went in before that row`, JSON.parse(await L()).groups[0].ids.slice(0, 2).join() === `${from},${target}`, await L());
  } else {
    const b = await rect(`document.querySelector('.g-empty')`);
    await mouse('mouseMoved', b.x, b.y + b.h / 2 - 4); await mouse('mouseMoved', b.x, b.y + b.h / 2);
    s = await seen();
    check(`${theme}: a session's drag: the gaps open, the empty Not in a group's placeholder is the target`, s.ghost?.group === false && s.gaps && s.placeholder && s.cls === 'drop-into', s);
    await mouse('mouseReleased', b.x, b.y + b.h / 2); await settle();
    check(`${theme}: the session is out of its group`, JSON.stringify(JSON.parse(await L()).others) === JSON.stringify([from]), await L());
  }
  await sleep(400);
}
c.print(); c.close();
