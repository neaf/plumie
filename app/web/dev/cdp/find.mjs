// Find in the transcript (R5.12e, R9.9) on a generated long transcript, invented data only, never committed.
// usage: node find.mjs make <claude-dir>   writes the transcript and its subagent (run.sh does this first)
//        node find.mjs <url> <state-dir> <claude-dir>
// Checks: ⌘F opens the bar with nothing focused and from the box, the header's Find button too; the count; Enter,
// Shift+Enter, ⌘G, Shift+⌘G and the bar's Next and Previous move, greyed with "No matches"; a match in an earlier
// page the page hadn't loaded is found and shown; one inside a collapsed group opens it; Esc and the Close button
// close the bar and keep the place, the box focused again; a match in a message from another chat; a subagent's view searches its own transcript; the bar's
// items on one baseline; on a 3,000-item chat one letter searches without a jump, a key cancels the search running,
// the count ends right, Next opens a folded step's match, only matches near the view are marked. With PLUMIE_PERF=1
// (run.sh perf) also no main-thread task over 200 ms and the main thread's summed work under a budget (a Chrome trace),
// and none over 50 ms while "a" then "ab" is typed on the long chat (2026-12-09: 74 ms before, 10 ms after).
import fs from 'node:fs';
import path from 'node:path';
import { records, keyTable, shot, spySent, clickOn, fromHeadMenu } from './helpers.mjs';

const SID = 'f1f1f1f1-0000-4000-8000-0000000000f1', AID = 'f2f2f2f2', N = 1200, CWD = '/tmp/plumie-find';
const ts = (s) => new Date(Date.UTC(2026, 10, 20, 9, 0, 0) + s * 7000).toISOString();
const R = records(CWD, ts);
const words = (i) => Array.from({ length: 4 + (i * 7) % 19 }, (_, w) => `word${(i + w) % 89}`).join(' ');
// The matches of "quokka": a reply in the first page (an earlier page, not loaded at first), a step's output in a
// run of three searches near the end (a collapsed group), and twice in a reply after it. 4 in all. "platypus" is
// once, in a message from another chat near the end (its block keyed `peer:<id>`).
const PEER = 'p-peer1';
const peer = (i, body) => R.rec(SID, {
  type: 'user', uuid: PEER, timestamp: ts(i), isMeta: true, promptSource: 'system', turnOrigin: 'peer',
  origin: { kind: 'peer', from: 'uds:/tmp/made-up/505.sock', name: 'Trail notes', fromMode: 'prompting', body },
  message: { role: 'user', content: `Another Claude session sent a message:\n<cross-session-message from="uds:/tmp/made-up/505.sock" from-name="Trail notes" from-mode="prompting">\n${body}\n</cross-session-message>\n\nMade-up paragraph for Claude.` },
});
function mainBody() {
  let out = '';
  for (let i = 0; i < N; i++) {
    if (i === N - 20) { out += peer(i, 'Saw one platypus by the river.'); continue; }
    if (i === N - 10) {
      for (const [n, text] of [[1, 'build ok'], [2, 'counted 1 quokka on the trail'], [3, 'tests ok']]) {
        out += R.tool(SID, `t${n}`, i, `toolu_q${n}`, 'Grep', { pattern: `step ${n}` }); // three steps in one group
        out += R.rec(SID, { type: 'user', uuid: `r${n}`, timestamp: ts(i), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_q${n}`, content: text }] } });
      }
      continue;
    }
    if (i % 2 === 0) out += R.you(SID, `m${i}`, i, `Prompt ${i}: ${words(i)}`);
    else out += R.said(SID, `m${i}`, i, i === 3 ? `Reply 3. A Quokka near the start. ${words(i)}` : i === N - 3 ? `Reply ${i}. One quokka, then a second quokka. ${words(i)}` : `Reply ${i}. ${words(i)}`);
  }
  return out;
}
const side = (o) => R.rec(SID, { isSidechain: true, agentId: AID, ...o });
function subBody() {
  let out = side({ type: 'user', uuid: 's-start', timestamp: ts(0), message: { role: 'user', content: 'Count the wallabies.' } });
  for (let i = 1; i < 40; i++) out += side({ type: 'assistant', uuid: `s${i}`, timestamp: ts(i), message: { id: `msg_s${i}`, role: 'assistant', content: [{ type: 'text', text: i % 13 === 0 ? `Step ${i}: one wallaby here.` : `Step ${i}: ${words(i)}` }] } });
  return out;
}

// The long chat for typing one letter (2026-12-09, "a one-letter query should fire searching … basically not
// freeze"): 3,000 items of prompts, replies and runs of two steps (each a collapsed group), "a" in nearly every one.
// "ab" only in "abacus": every 50th reply once, and the output of the second step of the run at LN - 20 (folded).
const LSID = 'f3f3f3f3-0000-4000-8000-0000000000f3', LN = 3000, LAB = LN / 50 + 1;
const SAY = ['the plan for the parser', 'a test that reads a sheet', 'what the cache keeps and evicts', 'a patch to the loader', 'the map of each state'];
const say = (i) => `${SAY[i % SAY.length]}, item ${i}; ${SAY[(i * 3) % SAY.length]} and ${SAY[(i * 7 + 1) % SAY.length]}.`;
function longBody() {
  let out = '';
  for (let i = 0; i < LN; i++) {
    if (i % 10 === 5) {
      for (const n of [1, 2]) {
        out += R.tool(LSID, `lt${i}-${n}`, i, `toolu_l${i}_${n}`, 'Grep', { pattern: `step ${i} ${n}` });
        const text = i === LN - 15 && n === 2 ? 'one abacus in the output' : `read ${i} lines of ${SAY[(i + n) % SAY.length]}`;
        out += R.rec(LSID, { type: 'user', uuid: `lr${i}-${n}`, timestamp: ts(i), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `toolu_l${i}_${n}`, content: text }] } });
      }
    } else if (i % 2 === 0) out += R.you(LSID, `l${i}`, i, `Prompt ${i}: ${say(i)}`);
    else out += R.said(LSID, `l${i}`, i, i % 50 === 1 ? `Reply ${i}. An abacus, then ${say(i)}` : `Reply ${i}. ${say(i)}`);
  }
  return out;
}

if (process.argv[2] === 'make') {
  const dir = process.argv[3], proj = path.join(dir, 'projects', '-tmp-plumie-find'), sub = path.join(proj, SID, 'subagents');
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(proj, `${SID}.jsonl`), mainBody());
  fs.writeFileSync(path.join(proj, `${LSID}.jsonl`), longBody());
  fs.writeFileSync(path.join(sub, `agent-${AID}.jsonl`), subBody());
  fs.writeFileSync(path.join(sub, `agent-${AID}.meta.json`), JSON.stringify({ agentType: 'Explore', description: 'Count the wallabies', finished: true }));
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check, key, until, cdp } = c;
const K = keyTable(key);
const LONG = 200, THEME = process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light';
const enter = (shift = false) => key('Enter', { code: 'Enter', vk: 13, shift });
const cmdG = (shift = false) => key('g', { meta: true, shift, code: 'KeyG', vk: 71 });
const type = async (t) => { await cdp('Input.insertText', { text: t }); };
const F = () => ev('__plumie.find()');
const countIs = (t) => until(`__plumie.find().count === ${JSON.stringify(t)}`, 8000);
// the current match: its text, whether it is inside the log's visible part, and the item it is in
const cur = () => ev(`(() => { const h = CSS.highlights.get('tf-cur'); if (!h || !h.size) return null; const r = [...h][0], rr = r.getBoundingClientRect(), lr = document.getElementById('log').getBoundingClientRect();
  const el = r.startContainer.parentElement; return { text: r.toString(), seen: rr.top >= lr.top && rr.bottom <= lr.bottom && rr.height > 0, top: Math.round(rr.top - lr.top),
    block: el.closest('.log-inner > [data-key]')?.dataset.key || null }; })()`);
const marks = () => ev(`CSS.highlights.get('tf-find')?.size ?? 0`);
// the bar's buttons as "Previous,Next-,Close" (a "-" when greyed: aria-disabled, so a press on one keeps the field's focus)
const STEPS = `[...document.querySelectorAll('#tf-find .pv-btns button')].map(b => b.textContent + (b.getAttribute('aria-disabled') === 'true' ? '-' : '')).join()`;
// the perf mode (PLUMIE_PERF=1, run.sh perf, never under --page): a Chrome trace of the main thread over the main
// conversation's finds, CPU throttling off; no task over 200 ms (a hang the user feels), the summed work under a
// budget about twice what it measured alone at a load average of 16 (3.6 s; docs/Page checks.md, "Performance budgets")
const PERF = process.env.PLUMIE_PERF === '1', WORK = 8000;

await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1, mobile: false });
await c.load(`${url}#${SID.slice(0, 8)}`, `__plumie.current() === '${SID}' && __plumie.cur().items.length === 160`);
await ev('document.fonts.ready.then(() => true)');
const sent = await spySent(c);
const tracing = PERF ? await c.trace() : null;

// ⌘F with nothing focused: the bar, its field focused
await ev(`document.activeElement?.blur()`);
check('nothing focused to start', (await ev('__plumie.focused()')) === null, await ev('__plumie.focused()'));
await K.cmdF();
check('⌘F with nothing focused opens the find bar, its field focused', await until(`__plumie.find().shown && __plumie.focused() === 'tf-q'`));
check('the bar sits under the header, over the log', await ev(`(() => { const b = document.getElementById('tf-find'); return b.previousElementSibling.matches('.c-head') && b.nextElementSibling.id === 'log'; })()`));
// one text baseline (2026-12-09, "the ⌘F label alignment is wrong, it should be baseline"): the label's, the count's
// and a button's from a zero-size probe at the end of their text; the field's from its box, its line centred in it
// (a text input's) and the line's baseline as the same font puts it in a probe line
const BASELINES = `(() => { const bar = document.getElementById('tf-find'), q = document.getElementById('tf-q'), cnt = bar.querySelector('.pv-count');
  const at = (el) => { const p = document.createElement('i'); p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'; el.appendChild(p); const y = p.getBoundingClientRect().bottom; p.remove(); return y; };
  const had = cnt.textContent; if (!had) cnt.textContent = '1 of 2';
  const cs = getComputedStyle(q), lh = parseFloat(cs.lineHeight), box = q.getBoundingClientRect();
  const line = document.createElement('div'); line.style.cssText = 'position:absolute;top:0;left:0;visibility:hidden;font:' + cs.font + ';line-height:' + cs.lineHeight; line.textContent = 'x';
  document.body.appendChild(line); const off = at(line) - line.getBoundingClientRect().top; line.remove();
  const inner = box.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth);
  const out = { label: at(bar.querySelector('.g')), field: box.top + parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth) + (inner - lh) / 2 + off, count: at(cnt), button: at(bar.querySelector('.pv-btns .btn')) };
  cnt.textContent = had; return out; })()`;
const bl = await ev(BASELINES);
check('the ⌘F label, the field\'s text, the count and the buttons on one baseline (within 1 px)', Math.max(...Object.values(bl)) - Math.min(...Object.values(bl)) <= 1, JSON.stringify(bl));
// from the top of what is loaded, the first match below it is the step in the collapsed group
await ev(`document.getElementById('log').scrollTop = 0`);
await type('quokka');
check('the count: 2 of 4 (the first match below the top of the view)', await countIs('2 of 4'), JSON.stringify(await F()));
const asked = (await sent('find')).pop();
check('one find, debounced, for the whole main conversation', (await sent('find')).length === 1 && asked?.view === null && asked?.q === 'quokka' && asked?.sid === SID, JSON.stringify(await sent('find')));
check('a match inside a collapsed group opens the group and the step', await ev(`(() => { const r = document.querySelector('[data-step="toolu_q2"]'); return !!r && r.open && r.closest('details.fold').open; })()`));
let m = await cur();
check('the current match is marked and on screen, in the step', m?.text === 'quokka' && m.seen && m.block === 'run:toolu_q1', JSON.stringify(m));
check('the loaded matches are marked (3 of the 4)', (await marks()) === 3, String(await marks()));

await enter();
check('Enter: the next match, 3 of 4', await countIs('3 of 4'));
m = await cur();
check('it is in the reply, on screen', m?.seen && m.block === `m${N - 3}:0` && m.text === 'quokka', JSON.stringify(m));
await sleep(150);
await shot(c, path.join(stateDir, `find-${THEME}.png`));
// a copy in $PLUMIE_SHOTS only when set: a fixed folder was shared by every run at once, other worktrees' too
if (process.env.PLUMIE_SHOTS) { fs.mkdirSync(process.env.PLUMIE_SHOTS, { recursive: true }); fs.copyFileSync(path.join(stateDir, `find-${THEME}.png`), path.join(process.env.PLUMIE_SHOTS, `find-${THEME}.png`)); }
await enter(true);
check('Shift+Enter: the one before, 2 of 4', await countIs('2 of 4'));
check('the bar has Previous, Next and Close, the steps enabled', (await ev(STEPS)) === 'Previous,Next,Close', await ev(STEPS));
await clickOn(c, '#tf-find [data-find-step="1"]');
check('the Next button steps like Enter: 3 of 4, the field keeps the focus', (await countIs('3 of 4')) && (await ev('__plumie.focused()')) === 'tf-q');
m = await cur();
check('and shows it, in the reply', m?.seen && m.block === `m${N - 3}:0`, JSON.stringify(m));
await clickOn(c, '#tf-find [data-find-step="-1"]');
check('the Previous button steps like Shift+Enter: 2 of 4', (await countIs('2 of 4')) && (await ev('__plumie.focused()')) === 'tf-q');

// the first match is in the first page, not loaded: Shift+Enter loads earlier pages until it is there
await enter(true);
check('Shift+Enter to a match in an earlier page: 1 of 4', await countIs('1 of 4'));
check('its page and those after it load', await until(`__plumie.cur().items.length >= ${N - 160} && !__plumie.restoring()`, 15000), JSON.stringify(await ev('({ n: __plumie.cur().items.length, r: __plumie.restoring(), f: __plumie.find() })')));
check('the earlier match is shown, near the top, marked current', await until(`(() => { const h = CSS.highlights.get('tf-cur'); if (!h?.size) return false; const r = [...h][0], rr = r.getBoundingClientRect(), lr = document.getElementById('log').getBoundingClientRect();
  return rr.top >= lr.top && rr.top < lr.top + 120 && r.toString() === 'Quokka' && r.startContainer.parentElement.closest('[data-key]').dataset.key === 'm3:0'; })()`, 8000), JSON.stringify(await cur()));
await cmdG(true);
check('Shift+⌘G wraps to the last, 4 of 4', await countIs('4 of 4'));
await cmdG();
check('⌘G wraps to the first, 1 of 4', await countIs('1 of 4'));
await cmdG();
check('⌘G: 2 of 4', await countIs('2 of 4'));

// Esc closes it; the view stays at the match
await sleep(300);
const before = await ev(`document.getElementById('log').scrollTop`), anchor = await ev('JSON.stringify(__plumie.anchor())');
await K.esc();
check('Esc closes the bar, its marks gone', await until(`!__plumie.find().shown && !document.getElementById('tf-find') && !CSS.highlights.get('tf-cur')`));
await sleep(300);
check('the view stays where the match put it', (await ev(`document.getElementById('log').scrollTop`)) === before && (await ev('JSON.stringify(__plumie.anchor())')) === anchor);
check('the bar had the focus: the box has it back', (await ev('__plumie.focused()')) === 'msg', await ev('__plumie.focused()'));

// Find in the header's chat menu (decision 25); No matches greys the steps; the Close button
check('the header\'s chat menu has Find, with ⌘F beside it', (await ev(`document.querySelector('#conv .c-head #head-menu [data-find]')?.textContent`)) === 'Find⌘F');
await fromHeadMenu(c, '[data-find]');
check('Find opens the bar, its field focused, the menu closed', await until(`__plumie.find().shown && __plumie.focused() === 'tf-q' && !__plumie.head().menu`));
await type('no such animal');
check('"No matches"', await countIs('No matches'));
check('with no matches Previous and Next are disabled', (await ev(STEPS)) === 'Previous-,Next-,Close', await ev(STEPS));
await clickOn(c, '#tf-find [data-find-step="1"]'); await sleep(100);
check('a disabled Next does nothing, the field keeps the focus', (await F()).count === 'No matches' && (await F()).shown && (await ev('__plumie.focused()')) === 'tf-q', await ev('__plumie.focused()'));
await ev(`document.getElementById('tf-q').focus()`); // so the next check reads the Close button alone
await clickOn(c, '#tf-find [data-find-close]');
check('the Close button closes the bar, the box has the focus back', await until(`!__plumie.find().shown && !document.getElementById('tf-find') && __plumie.focused() === 'msg'`));
await fromHeadMenu(c, '[data-find]');
await until(`__plumie.focused() === 'tf-q'`);
await type('quokka');
await countIs('2 of 4');
await clickOn(c, '#tf-find [data-find-step="1"]');
await countIs('3 of 4'); await sleep(300);
const before2 = await ev(`document.getElementById('log').scrollTop`), anchor2 = await ev('JSON.stringify(__plumie.anchor())');
await clickOn(c, '#tf-find [data-find-close]');
const closed = await until(`!__plumie.find().shown && !CSS.highlights.get('tf-cur')`);
await sleep(300);
check('Close keeps the place like Esc: marks gone, the view where the match put it', closed && (await ev(`document.getElementById('log').scrollTop`)) === before2 && (await ev('JSON.stringify(__plumie.anchor())')) === anchor2,
  JSON.stringify([before2, await ev(`document.getElementById('log').scrollTop`)]));

// from the box
check('the box is focused', (await ev('__plumie.focused()')) === 'msg');
await K.cmdF();
check('⌘F from the box opens the bar too', await until(`__plumie.find().shown && __plumie.focused() === 'tf-q'`));
await K.esc();
check('Esc from it goes back to the message box', await until(`!__plumie.find().shown && __plumie.focused() === 'msg'`));

// a message from another chat is found as any block is
await K.cmdF();
await until(`__plumie.focused() === 'tf-q'`);
await type('platypus');
check('a match in a message from another chat: 1 of 1', await countIs('1 of 1'), JSON.stringify(await F()));
m = await cur();
check('it is marked and on screen, in that message\'s block', m?.text === 'platypus' && m.seen && m.block === `peer:${PEER}`, JSON.stringify(m));
await K.esc();
check('Esc closes the bar', await until(`!__plumie.find().shown && __plumie.focused() === 'msg'`));

if (tracing) {
  const t = await tracing();
  console.log(`main thread, find: ${t.total} ms in ${t.tasks} tasks over ${t.span} ms, the longest ${t.longest} ms`);
  check(`no main-thread task over ${LONG} ms on the long transcript`, t.longest <= LONG, JSON.stringify(t));
  check(`the main thread's work under ${WORK} ms on the long transcript`, t.total <= WORK, JSON.stringify(t));
}

// a subagent's view searches its own transcript
await ev(`document.querySelector('#conv [data-agent="${AID}"], .rail [data-agent="${AID}"]').click()`);
check('the subagent view', await until(`__plumie.view() === '${AID}' && __plumie.mounted() === '${SID}|${AID}'`));
await K.cmdF();
await until(`document.activeElement?.id === 'tf-q'`);
// at the top, and kept there: the first match counts from the top of the view (find.js firstBelow), and a view still
// settling (its items, its place) moved it after a single set on a loaded machine ("2 of 3")
await c.until(`(async () => { const l = document.getElementById('log'); l.scrollTop = 0;
  for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
  return l.scrollTop === 0; })()`);
await type('wallaby');
check('the subagent view finds its own matches: 1 of 3', await countIs('1 of 3'), JSON.stringify(await F()));
check('the find names the subagent', (await sent('find')).pop()?.view === AID);
await ev(`(() => { const q = document.getElementById('tf-q'); q.value = ''; q.dispatchEvent(new Event('input')); })()`);
await type('quokka');
check('and not the main conversation: "No matches" for quokka', await countIs('No matches'));
await K.esc();

// The long chat (2026-12-09, "a one-letter query should fire searching … basically not freeze"). What the page
// decides is checked here; the time its tasks take only under PLUMIE_PERF (no wall-clock assertions in --page): there
// no main-thread task over TYPE_LONG ms from typing "a" until "ab" has its count.
const TYPE_LONG = 50;
const clear = () => ev(`(() => { const q = document.getElementById('tf-q'); q.value = ''; q.dispatchEvent(new Event('input')); return true; })()`);
const settled = (q) => until(`(f => f.q === ${JSON.stringify(q)} && !f.running && !f.waiting)(__plumie.find())`, 20000);
await clickOn(c, `.row[data-id="${LSID}"]`);
check('the long chat is shown', await until(`__plumie.current() === '${LSID}' && __plumie.cur().items.length > 0 && !__plumie.restoring()`, 15000));
await sleep(300);
const loaded = await ev('__plumie.cur().items.length');
await K.cmdF();
await until(`__plumie.focused() === 'tf-q'`);
const typing = PERF ? await c.trace() : null;
await type('a');
check('one letter searches: "a"', await settled('a'), JSON.stringify(await F()));
const fa = await F();
check('"a" is capped and none of its known matches is loaded: the count, no jump, no earlier page loaded', fa.count === '10,000+ matches' && fa.at === -1 && (await ev('__plumie.cur().items.length')) === loaded, JSON.stringify(fa));
await type('b');
check(`"ab": the count ends right, ${LAB} of ${LAB} (the folded step's match, the first below the top)`, await countIs(`${LAB} of ${LAB}`), JSON.stringify(await F()));
if (typing) {
  const t = await typing();
  console.log(`main thread, typing "a" then "ab" on ${LN} items: ${t.total} ms in ${t.tasks} tasks, the longest ${t.longest} ms`);
  check(`typing "a" then "ab" on the long chat: no main-thread task over ${TYPE_LONG} ms`, t.longest <= TYPE_LONG, JSON.stringify(t));
}
const STEP = `document.querySelector('[data-step="toolu_l${LN - 15}_2"]')`;
check('the match opened its step and group', await ev(`(s => !!s && s.open && s.closest('details.fold')?.open !== false)(${STEP})`));
// fold it again, go to the match before and back with Next: the step opens again, its match current
await ev(`(s => { s.open = false; const g = s.closest('details.fold'); if (g) g.open = false; return true; })(${STEP})`);
await enter(true);
check(`Shift+Enter: ${LAB - 1} of ${LAB}, in a reply`, await countIs(`${LAB - 1} of ${LAB}`));
await clickOn(c, '#tf-find [data-find-step="1"]');
check(`Next: ${LAB} of ${LAB}`, await countIs(`${LAB} of ${LAB}`));
m = await cur();
check('Next goes to the match in the folded step and opens it', (await ev(`(s => s.open && s.closest('details.fold')?.open !== false)(${STEP})`)) && m?.text === 'ab' && m.seen
  && (await ev(`[...CSS.highlights.get('tf-cur')][0].startContainer.parentElement.closest('[data-step]')?.dataset.step`)) === `toolu_l${LN - 15}_2`, JSON.stringify(m));
check('no earlier page loaded for it', (await ev('__plumie.cur().items.length')) === loaded);

// only the matches near the screen are marked, again as the view moves: "item" is in every prompt and reply
await clear(); await type('item');
await settled('item');
const loadedHits = await ev(`[...document.querySelectorAll('#log .log-inner > [data-key]')].reduce((n, b) => n + (b.textContent.match(/item/gi) || []).length, 0)`);
const near = await F();
check('the marks: those within a screen of the view, not all on the page', near.marked > 0 && near.marked < loadedHits, JSON.stringify({ marked: near.marked, loadedHits }));
const MARKS_SEEN = `(() => { const lr = document.getElementById('log').getBoundingClientRect(); return [...(CSS.highlights.get('tf-find') || [])].some(r => { const b = r.getBoundingClientRect(); return b.height > 0 && b.top >= lr.top && b.bottom <= lr.bottom; }); })()`;
await ev(`(l => { l.scrollTop = Math.max(0, l.scrollTop - 4 * l.clientHeight); l.dispatchEvent(new Event('scroll')); return true; })(document.getElementById('log'))`);
check('scrolled four screens up: the matches shown there are marked', await until(MARKS_SEEN, 3000));

// a key cancels the search running: each slice paced, so "item" is still being taken when "s" comes
await ev('__plumie.findPace(40)');
await clear(); await type('item');
check('a search runs in slices, its count growing', await until(`(f => f.running && /^[\\d,]+…$/.test(f.count))(__plumie.find())`, 8000), JSON.stringify(await F()));
const before3 = (await F()).cancelled;
await type('s');
check('the next key cancels it', await until(`__plumie.find().cancelled > ${before3} && !__plumie.find().running`, 3000), JSON.stringify(await F()));
check('and its query is searched: "items", No matches', await countIs('No matches'));
await ev('__plumie.findPace(0)');
await K.esc();

c.print();
c.close();
