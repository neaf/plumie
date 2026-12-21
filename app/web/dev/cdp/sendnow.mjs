// Send now (R9.8, P3.5): the queued messages' button sends them now, on a made-up fixture with the scripted SDK.
// usage: node sendnow.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node sendnow.mjs <url> <state-dir> <claude-dir>
// Checks: with nothing queued there is no Send now, and f just types; one queued or two: Send now alone, no
// "Claude reads this/these next" words, on the latest band; a card waiting takes Send now away (it comes first) and its going brings
// it back; typing keeps them queued and sends nothing, the bands at half strength; Send now doesn't take the focus
// from the box; with a draft one click sends one `sendNow` with it and the box empties; the backend's route (a
// foreground Bash: backgroundTasks) takes the queue in, and the bands land, and the Bash stays a step whose shell
// runs on in the background with its card, not struck through; a session Plumie doesn't drive has no Send now.
// The short first band and the long second one keep their height and line breaks as Send now moves on to the second
// and as both land, and Send now, its middle on the latest band's bottom edge, may cover a little of its last line (2026-12-10);
// each band's text, short or long, waiting or landed, sits in its band's middle.
// The interrupt route (2026-11-26, Claude only writing): the live line stays as a still record, struck through
// and greyed, "set aside for your messages", the reply it cut short greyed above it, and the queued message lands
// below it. Writes sendnow-asking-<theme>.png (the queue with Send now) and sendnow-aside-<theme>.png.
import fs from 'node:fs';
import path from 'node:path';
import { records, keyTable, spySent, writeScript, running, shot, clickOn, bandShape, shapeMoved, headPlace, offCentre } from './helpers.mjs';

const A = 'f0f0f0f0-0000-4000-8000-0000000000a1'; // driven: Plumie's process runs its turn, a foreground Bash
const B = 'f0f0f0f0-0000-4000-8000-0000000000b2'; // not driven: its turn runs in another process
const C = 'f0f0f0f0-0000-4000-8000-0000000000c3'; // driven: Claude only writes a reply (the interrupt route)
const CUT = 'The notes cover the build, and the demo';
const LATER = 'Skip the notes, list the demo folders.';
const LATEST = 'Then list the demo scripts too, each with the folder it lives in, what it builds or checks, how long it takes on a clean checkout, and whether anything else in the demo still calls it.';
const { you, said, tool } = records('/tmp/plumie-sendnow');
const FIRST = 'Also check the demo notes when you are done.';
// long enough to wrap at the band's full width
const SECOND = 'And then rename the demo folder. Keep the old name as a link in the readme, move the fixtures with it, update every path in the tests and the scripts, and tell me which ones you changed so I can check them.';
const DRAFT = 'Then open a draft PR for the demo.';

if (process.argv[2] === 'make') {
  const dir = path.join(process.argv[3], 'projects', '-tmp-plumie-sendnow');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${A}.jsonl`), you(A, 'n-u1', 0, 'Build the demo, then run its tests.') + said(A, 'n-a1', 1, 'Building it first.')
    + tool(A, 'n-a2', 2, 'toolu_nbuild', 'Bash', { command: 'sleep 40; npm run build', description: 'Build the demo' }));
  fs.writeFileSync(path.join(dir, `${B}.jsonl`), you(B, 'm-u1', 0, 'Run the slow tests.') + tool(B, 'm-a1', 1, 'toolu_mother', 'Bash', { command: 'sleep 60', description: 'Run the slow tests' }));
  fs.writeFileSync(path.join(dir, `${C}.jsonl`), you(C, 'w-u1', 0, 'Write up the demo notes.'));
  const se = (event) => ({ message: { type: 'stream_event', parent_tool_use_id: null, event } });
  const task = { message: { type: 'system', subtype: 'task_started', tool_use_id: 'toolu_nbuild', task_id: 'nbl1', description: 'made-up' } };
  writeScript(process.argv[3], 'sendnow.mjs: made up', { [A]: { start: true, steps: [running(58000), task] },
    [C]: { start: true, steps: [running(9000), se({ type: 'message_start', message: { id: 'msg_wcut' } }), se({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
      se({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: CUT } })] } });
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
const theme = process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light';
const c = await connect();
const { ev, check, key } = c;
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false });
await c.load(`${url}#${A.slice(0, 8)}`, `__plumie.current() === '${A}' && !!__plumie.mounted() && __plumie.cur().state.driven === true && __plumie.cur().state.status === 'busy' && __plumie.cur().items.some(i => i.id === 'toolu_nbuild' && i.fg)`);
await ev('document.fonts.ready.then(() => true)');
const sentOf = await spySent(c);
const K = keyTable(key);
const sent = () => sentOf('sendNow');
const Q = '#log .qpin .prompt.qc';
const HEAD = '#log .qpin .q-last > .q-now';
// the old heading's words, if any are left in the log: none since 2026-12-10, Send now is a button alone
const head = () => ev(`document.getElementById('log').textContent.match(/Claude reads th(is|ese) next/)?.[0] ?? null`);
const NOW = `${HEAD}[data-send-now]`;
const nowBtn = () => ev(`(b => b && getComputedStyle(b).display !== 'none' ? b.textContent : null)(document.querySelector('${NOW}'))`);
const box = () => ev('document.getElementById("msg").value');
const focused = () => ev('__plumie.focused()');
const clear = () => ev(`(() => { const t = document.getElementById('msg'); t.value = ''; t.dispatchEvent(new Event('input')); })()`);
const sendText = (t) => ev(`(() => { const ta = document.getElementById('msg'); ta.value = ${JSON.stringify(t)}; ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);

check('no keyboard modes; nothing queued: no Send now', (await ev('"mode" in document.body.dataset')) === false && (await ev(`document.querySelectorAll('${Q}').length`)) === 0 && (await head()) === null && (await nowBtn()) === null);
await ev('document.activeElement?.blur()');
await K.f(); await K.f();
check('f, f with nothing focused just types in the box and sends nothing', (await box()) === 'ff' && (await focused()) === 'msg' && (await sent()).length === 0, JSON.stringify([await box(), await focused()]));
await clear();

await sendText(FIRST);
check('one queued: Send now alone, no "Claude reads this next" (2026-12-10)', await c.until(`document.querySelectorAll('${Q}').length === 1`) && (await head()) === null && (await nowBtn()) === 'Send now', JSON.stringify([await head(), await nowBtn()]));
const FIRST_T = FIRST.slice(0, 30), SECOND_T = SECOND.slice(0, 40), f0 = await bandShape(c, FIRST_T);
await sendText(SECOND);
await ev('document.activeElement?.blur()');
check('two queued bands show', await c.until(`document.querySelectorAll('${Q}').length === 2`), String(await ev(`document.querySelectorAll('${Q}').length`)));
await c.until(`!document.querySelector('${HEAD}').getAnimations().length`);
const s0 = await bandShape(c, SECOND_T);
{ const m = shapeMoved(f0, await bandShape(c, FIRST_T)); check('Send now moved on to the second: the first band keeps its height and its text its place (2026-12-10)', m.length === 0, m.join('; ')); }
check('the second, long, wraps', s0?.lines >= 2, JSON.stringify(s0));
check('waiting, the short band\'s text and the long one\'s sit in their band\'s middle (the author, 2026-12-10)', Math.abs(offCentre(f0)) <= 1 && Math.abs(offCentre(s0)) <= 1, JSON.stringify([offCentre(f0), offCentre(s0)]));
check('two queued: no "Claude reads these next", still one Send now', (await head()) === null && (await ev(`document.querySelectorAll('#log [data-send-now]').length`)) === 1, await head());
check('Send now sits on the latest band, right above the box (decision 34)', await ev(`(h => !!h && h.parentElement.matches('.q-last') && h.nextElementSibling === [...document.querySelectorAll('${Q}')].pop())(document.querySelector('${HEAD}'))`));
{ const p = await headPlace(c); check('Send now\'s middle is on the latest band\'s bottom edge at its right end, above the box (2026-12-10; a little overlap with the last line is fine)', !!p && Math.abs(p.mid) <= 1 && Math.abs(p.inset - 16) <= 0.5 && p.above >= 0, JSON.stringify(p)); }
await shot(c, path.join(stateDir, `sendnow-asking-${theme}.png`));

// a card waiting comes first: no Send now while it shows; its going brings it back
const req = { id: 'req-sn1', kind: 'permission', toolName: 'Bash', toolUseId: 'toolu_nbuild', since: Date.now(), input: { command: 'npm run build' }, cwd: '/tmp/plumie-sendnow' };
await ev(`__plumie.inject({ t: 'pending', sid: '${A}', request: ${JSON.stringify(req)} })`);
check('a card waiting: Send now goes, the bands stay', await c.until(`!document.querySelector('${NOW}')`) && (await ev(`document.querySelectorAll('${Q}').length`)) === 2 && (await head()) === null, JSON.stringify([await head(), await nowBtn()]));
await ev(`__plumie.inject({ t: 'pending', sid: '${A}', cleared: 'req-sn1' })`);
check('the card gone: Send now is back', await c.until(`!!document.querySelector('${NOW}')`), JSON.stringify([await head(), await nowBtn()]));

// typing keeps them queued
await ev('document.activeElement?.blur()');
await K.l();
check('a key: it types in the box, nothing sent, the bands still wait at half strength', (await sent()).length === 0 && (await box()) === 'l'
  && (await ev(`[...document.querySelectorAll('${Q}')].every(e => getComputedStyle(e).opacity === '0.5')`)), JSON.stringify([await box(), (await sent()).length]));
await clear();

// with a draft in the box, one click
await ev(`(() => { const ta = document.getElementById('msg'); ta.focus(); ta.value = ${JSON.stringify(DRAFT)}; ta.dispatchEvent(new Event('input')); })()`);
check('the draft in the box, the box focused', (await box()) === DRAFT && (await focused()) === 'msg');
await clickOn(c, NOW);
const s1 = await sent();
check('Send now: one sendNow with the draft', s1.length === 1 && s1[0].sid === A && s1[0].draft?.text === DRAFT && Array.isArray(s1[0].draft.images) && /^[0-9a-f-]{36}$/.test(s1[0].draft.uuid || ''), JSON.stringify(s1));
check('Send now: the box empties and keeps the focus, nothing asked', (await box()) === '' && (await focused()) === 'msg' && !(await ev('!!document.querySelector(".composer.asking")')), JSON.stringify([await box(), await focused()]));
const acked = await c.until(`__plumie.received('ack').some(a => a.id === ${JSON.stringify(s1[0]?.id ?? '')} && a.ok === true)`);
check('the backend did it: acked, no toast', acked && (await ev(`__plumie.received('toast').length`)) === 0, JSON.stringify(await ev(`__plumie.received('ack', 'toast')`)));
check('the queued messages land as your prompts', await c.until(`(s => [${JSON.stringify(FIRST)}, ${JSON.stringify(SECOND)}].every(t => s.items.some(i => i.k === 'you' && i.text === t)))(__plumie.cur())`));
check('their bands leave the queue; the draft waits as a queued band', await c.until(`(b => b.length === 1 && b[0].textContent.trim() === ${JSON.stringify(DRAFT)})([...document.querySelectorAll('${Q}')])`),
  JSON.stringify(await ev(`[...document.querySelectorAll('${Q}')].map(e => e.textContent.trim())`)));

// the background route: the Bash stays a step, its shell runs on in the background with its card, not struck through,
// and nothing is set aside
check('background route: the Bash stays a step and its shell runs on in the background, with its card in the panel', await c.until(`!document.querySelector('#log .ln.tool.runrow') && [...document.querySelectorAll('#log .ln.tool')].some(e => /Bash\\(Build the demo\\)/.test(e.textContent)) && /Build the demo/.test(document.querySelector('.rail .now [data-bg="toolu_nbuild"]')?.textContent || '')`),
  JSON.stringify(await ev(`[document.querySelector('.rail')?.textContent.replace(/\\s+/g, ' ') ?? 'no panel', [...document.querySelectorAll('#log .ln.tool')].map(e => e.textContent.slice(0, 80))]`)));
check('background route: no set-aside line, nothing struck through', (await ev(`document.querySelectorAll('#log .asideln').length`)) === 0
  && (await ev(`[...document.querySelectorAll('#log *')].every(e => !/line-through/.test(getComputedStyle(e).textDecorationLine))`)));

// the interrupt route: Claude only writes, one message queued
await ev(`document.querySelector('.row[data-id="${C}"]').click()`); await ev('document.activeElement?.blur()');
await c.until(`__plumie.current() === '${C}' && !!__plumie.mounted() && __plumie.cur().state.driven === true && __plumie.cur().state.status === 'busy' && !!document.querySelector('#log .liveln.rule')`);
await c.until(`(document.querySelector('#log')?.textContent || '').includes(${JSON.stringify(CUT)})`);
await sendText(LATER); await c.until(`document.querySelectorAll('${Q}').length === 1`);
await sendText(LATEST); await ev('document.activeElement?.blur()');
await c.until(`document.querySelectorAll('${Q}').length === 2 && !!document.querySelector('${NOW}') && !document.querySelector('${HEAD}').getAnimations().length`);
const LATEST_T = LATEST.slice(0, 40), l0 = await bandShape(c, LATER), m0 = await bandShape(c, LATEST_T);
check('interrupt route: the long one wraps', m0?.lines >= 2, JSON.stringify(m0));
await clickOn(c, NOW);
const s2 = (await sent()).filter(m => m.sid === C);
check('interrupt route: Send now sends one sendNow, no draft', s2.length === 1 && !s2[0].draft, JSON.stringify(s2));
check('interrupt route: the queued messages land as your prompts', await c.until(`(s => [${JSON.stringify(LATER)}, ${JSON.stringify(LATEST)}].every(t => s.items.some(i => i.k === 'you' && i.text === t)))(__plumie.cur()) && !document.querySelector('${Q}')`));
{ const l1 = await bandShape(c, LATER), m1 = await bandShape(c, LATEST_T), m = [...shapeMoved(l0, l1), ...shapeMoved(m0, m1).map(x => 'long ' + x)];
  check('landed through Send now, the button gone: both bands keep their height and their line breaks (2026-12-10)', m.length === 0, m.join('; '));
  check('landed, the short band\'s text and the long one\'s sit in their band\'s middle (the author, 2026-12-10)', Math.abs(offCentre(l1)) <= 1 && Math.abs(offCentre(m1)) <= 1, JSON.stringify([offCentre(l1), offCentre(m1)])); }
check('interrupt route: the live line stays as a set-aside record', await c.until(`!!document.querySelector('#log .asideln')`));
const aside = await ev(`(() => { const e = document.querySelector('#log .asideln'), st = e.querySelector('s'), all = [...document.querySelectorAll('#log > .log-inner > *')];
  const txt = all.findIndex(x => x.matches('.ln.claude.aside')), you = all.findIndex(x => x.textContent.includes(${JSON.stringify(LATER)}));
  return { text: e.textContent.replace(/\\s+/g, ' ').trim(), struck: !!st && getComputedStyle(st).textDecorationLine.includes('line-through'), why: !/line-through/.test(getComputedStyle(e.querySelector('.why')).textDecorationLine),
    grey: getComputedStyle(e).color, anim: e.getAnimations({ subtree: true }).length, rule: e.classList.contains('rule'),
    reply: txt >= 0 && all[txt].textContent.includes(${JSON.stringify(CUT)}) ? getComputedStyle(all[txt].querySelector('.md')).color : null, order: [txt, all.indexOf(e), you] }; })()`);
check('interrupt route: "Thinking", struck through, then "set aside for your messages", not struck', aside.text === 'Thinking set aside for your messages' && aside.struck && aside.why, JSON.stringify(aside));
check('interrupt route: still (no animation) and greyed, not the live line\'s rule', aside.anim === 0 && !aside.rule && aside.grey === aside.reply && aside.grey === (await ev(`(() => { const x = document.createElement('i'); x.style.color = 'var(--ink-3)'; document.getElementById('log').append(x); const v = getComputedStyle(x).color; x.remove(); return v; })()`)), JSON.stringify(aside));
check('interrupt route: the cut reply greyed above it, your message below it', aside.reply !== null && aside.order[0] < aside.order[1] && aside.order[1] < aside.order[2], JSON.stringify(aside.order));
await shot(c, path.join(stateDir, `sendnow-aside-${theme}.png`));

// a session Plumie doesn't drive: no Send now anywhere, and f types
await ev(`document.querySelector('.row[data-id="${B}"]').click()`); await ev('document.activeElement.blur()');
await c.until(`__plumie.current() === '${B}' && __plumie.cur().state.driven === false`);
await ev(`(() => { const ta = document.getElementById('msg'); if (ta) { ta.value = 'draft'; ta.dispatchEvent(new Event('input')); ta.blur(); } })()`);
await K.f();
check('not driven: no Send now, f types, nothing sent', !(await ev(`!!document.querySelector('[data-send-now]')`)) && (await box()) === 'draftf' && (await sent()).every(m => m.sid !== B), JSON.stringify([await box(), await sent()]));
await sleep(50);
c.print(); c.close();
