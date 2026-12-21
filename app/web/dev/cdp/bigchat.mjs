// A very long chat (2026-12-15, "super slow to scroll, to type in, and overall"), invented data only, never committed:
// the shape of a real 51 MB transcript, by counts only (about 280 prompts, 2,500 Claude records of steps, replies and
// thinking, 290 task notifications, 150 helpers with their own files, 2,300 hook attachments, the CLI's bookkeeping
// records and 175,000 `input_transformations` entries on Claude's records), and a short chat beside it.
// Checks (Plumie P3.12a): the chat opens on its last 160 items and the log holds that window; the background work
// panel is laid out on its own; typing a sentence changes nothing in the log and the box's row once; Find goes to the
// first prompt, loading the earlier pages; back at the end the log asks for its last 160 again (one `view`, no `from`);
// the report card of a helper from the first turns lands on its report; a reload at the end opens on the window.
// With PLUMIE_PERF=1 (run.sh perf, never beside another suite) also the main thread's work a key and a wheel step, and
// its longest tasks, on the window, with every page loaded, back at the end and while Claude streams, from Chrome
// traces, against budgets; the short chat's readings print beside them. Key-to-frame and frame times print only:
// headless Chrome paces its frames unevenly (the short chat's p90 is about 100 ms).
// usage: node bigchat.mjs make <claude-dir>   writes the transcript and its helpers (run.sh does this first)
//        node bigchat.mjs <url> <state-dir> <claude-dir>
import fs from 'node:fs';
import path from 'node:path';
import { records, writeScript, keyTable, clickOn } from './helpers.mjs';

export const SID = 'b16c4a70-0000-4000-8000-0000000000b1', SMALL = '5a11c4a7-0000-4000-8000-0000000000b2';
const CWD = '/tmp/plumie-bigchat', TURNS = 280, RID = 'hrev0001', REVIEW = 'Audit the ledger';
const ts = (s) => new Date(Date.UTC(2026, 11, 14, 8, 0, 0) + s * 4000).toISOString();
const { rec, you } = records(CWD, ts);
// a seeded generator, so each run writes the same chat
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const WORDS = 'the parser cache sheet loader state map test patch build reads keeps evicts table column row draft order invoice ledger report folder page check step file line branch merge query index'.split(' ');
const sentence = (n) => { const w = Array.from({ length: n }, () => pick(WORDS)); w[0] = w[0][0].toUpperCase() + w[0].slice(1); return w.join(' ') + '.'; };
const para = (chars) => { let s = ''; while (s.length < chars) s += (s ? ' ' : '') + sentence(6 + Math.floor(rnd() * 12)); return s; };
// Claude's reply: a median of about 1,000 characters, a long one every few (headings, lists, a table, code)
function reply(i) {
  const long = i % 4 === 0, size = long ? 2000 + Math.floor(rnd() * 3000) : 150 + Math.floor(rnd() * 900);
  if (!long) return para(size);
  return `## Part ${i}\n\n${para(size / 3)}\n\n- ${sentence(8)}\n- ${sentence(10)}\n- ${sentence(7)}\n\n| Column | Rows | Note |\n|---|---|---|\n| sheet | ${i} | ${sentence(4)} |\n| ledger | ${i * 2} | ${sentence(5)} |\n\n\`\`\`js\nconst rows = read(${i});\nfor (const r of rows) keep(r);\n\`\`\`\n\n${para(size / 3)}`;
}
const output = () => Array.from({ length: 1 + Math.floor(rnd() * (rnd() < 0.1 ? 60 : 8)) }, () => sentence(5 + Math.floor(rnd() * 8))).join('\n');
// what the CLI adds to each Claude record (path, reason, type), growing through the chat, reset at a compaction
const transforms = (k) => Array.from({ length: k }, (_, j) => ({ type: 'thinking_dropped', path: `messages.${j}.content.0`, reason: 'context' }));

function chat(dir) {
  let out = rec(SID, { type: 'custom-title', customTitle: 'Rebuild the invoice ledger' });
  let s = 0, n = 0, grow = 0, helpers = [];
  const meta = (o) => rec(SID, { type: 'attachment', uuid: `at${n++}`, timestamp: ts(s), attachment: o });
  const assistant = (content) => {
    grow = Math.min(223, grow + 0.1);
    return rec(SID, { type: 'assistant', uuid: `a${n++}`, timestamp: ts(s++), requestId: `req_${n}`, message: { id: `msg_${n}`, role: 'assistant', model: 'claude-made-up', content, input_transformations: transforms(Math.floor(grow)), usage: { input_tokens: 10, output_tokens: 20 } } });
  };
  const book = () => rec(SID, { type: 'api-request-blob', uuid: `bk${n++}`, blob: para(2500) }) + rec(SID, { type: 'last-prompt', lastPrompt: 'made up' })
    + rec(SID, { type: 'queue-operation', operation: 'enqueue', timestamp: ts(s), content: 'made up' }) + rec(SID, { type: 'pr-link', url: 'https://example.invalid/pr/1' });
  for (let t = 0; t < TURNS; t++) {
    if (t === 140) { out += rec(SID, { type: 'system', subtype: 'compact_boundary', uuid: `cb${t}`, timestamp: ts(s), content: 'Conversation compacted' }); grow = 0; }
    out += book() + you(SID, `p${t}`, s++, `Prompt ${t}: ${t === 0 ? 'Count the zebrafish first. ' : ''}${para(80 + Math.floor(rnd() * 200))}`);
    // the first turns: a "For review:" helper that reports back, its card a link to the chat's start
    if (t === 1) {
      out += assistant([{ type: 'tool_use', id: 'toolu_rev', name: 'Agent', input: { description: `For review: ${REVIEW}`, prompt: 'made up', run_in_background: true } }]);
      out += rec(SID, { type: 'user', uuid: 'r-rev', timestamp: ts(s), toolUseResult: { isAsync: true, status: 'async_launched', agentId: RID }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_rev', content: 'Async agent launched successfully.' }] } });
    }
    if (t === 3) out += rec(SID, { type: 'user', uuid: 'm-rev', timestamp: ts(s++), isMeta: true, promptSource: 'system', turnOrigin: 'peer', origin: { kind: 'peer', from: RID },
      message: { role: 'user', content: `Another Claude session sent a message:\n<agent-message from="${RID}">\n${REVIEW}: done, as briefed.\n</agent-message>` } });
    out += meta({ type: 'hook_additional_context', content: [para(300)] }) + meta({ type: 'hook_additional_context', content: [para(300)] });
    for (let k = 0; k < 3; k++) {
      if (k < 2) out += assistant([{ type: 'thinking', thinking: '', signature: 'made-up' }]);
      out += assistant([{ type: 'text', text: reply(t * 3 + k) }]);
      for (let j = 0; j < 1 + (k === 1 ? 1 + (t % 3 === 0 ? 1 : 0) : 0); j++) {
        const id = `toolu_${t}_${k}_${j}`;
        if (k === 0 && j === 0 && t % 2 === 0) { // a helper, in the background, that reports back later
          const aid = `h${String(t).padStart(6, '0')}`;
          out += assistant([{ type: 'tool_use', id, name: 'Agent', input: { description: `Check part ${t} of the ledger`, prompt: para(300), run_in_background: true } }]);
          out += rec(SID, { type: 'user', uuid: `r${n++}`, timestamp: ts(s), toolUseResult: { isAsync: true, status: 'async_launched', agentId: aid }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Async agent launched successfully.' }] } });
          helpers.push({ aid, id, t, s });
          continue;
        }
        const name = pick(['Bash', 'Bash', 'Bash', 'Bash', 'Bash', 'Read', 'Edit', 'Monitor', 'SendMessage']);
        const input = name === 'Bash' ? { command: `npm test -- part${t}`, description: `Run the tests of part ${t}` } : name === 'Read' ? { file_path: `${CWD}/src/part${t}.js` }
          : name === 'Edit' ? { file_path: `${CWD}/src/part${t}.js`, old_string: `const a = ${t};`, new_string: `const a = ${t + 1};` } : name === 'Monitor' ? { command: 'tail -f log', description: 'Watch the log' } : { to: 'made-up', message: 'made up' };
        out += assistant([{ type: 'tool_use', id, name, input }]);
        // a monitor ends with its notification, as the real chat's did; two stay running
        const mon = name === 'Monitor' ? `mon${t}x${k}x${j}` : null;
        out += rec(SID, { type: 'user', uuid: `r${n++}`, timestamp: ts(s), ...(mon ? {} : { toolUseResult: { stdout: 'made up' } }), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: mon ? `Monitor started (task ${mon}, timeout 3600000ms). Made up.` : output() }] } });
        if (mon && t < TURNS - 20) out += rec(SID, { type: 'user', uuid: `mn${n++}`, timestamp: ts(s), origin: { kind: 'task-notification' }, message: { role: 'user', content:
          `<task-notification>\n<task-id>${mon}</task-id>\n<tool-use-id>${id}</tool-use-id>\n<status>completed</status>\n<summary>Monitor "Watch the log" stream ended</summary>\n</task-notification>` } });
        out += meta({ type: 'hook_success', hookName: 'PostToolUse', content: '' }) + meta({ type: 'hook_success', hookName: 'PostToolUse', content: '' });
      }
    }
    // a helper started two turns back reports: its notification is a turn of its own
    const h = helpers.find((x) => x.t === t - 2);
    if (h) {
      out += rec(SID, { type: 'queue-operation', operation: 'enqueue', timestamp: ts(s), content: 'made up' });
      out += rec(SID, { type: 'user', uuid: `n${n++}`, timestamp: ts(s++), origin: { kind: 'task-notification' }, message: { role: 'user', content:
        `<task-notification>\n<task-id>${h.aid}</task-id>\n<tool-use-id>${h.id}</tool-use-id>\n<status>completed</status>\n<summary>Agent "Check part ${h.t} of the ledger" finished</summary>\n<note>made up</note>\n<result>${para(600)}</result>\n</task-notification>` } });
      out += assistant([{ type: 'text', text: reply(t) }]);
    }
    out += rec(SID, { type: 'system', subtype: 'stop_hook_summary', uuid: `sh${n++}`, timestamp: ts(s), hookCount: 1, hookInfos: [], hookErrors: [], preventedContinuation: false });
  }
  const proj = path.join(dir, 'projects', '-tmp-plumie-bigchat'), sub = path.join(proj, SID, 'subagents');
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(proj, `${SID}.jsonl`), out);
  for (const h of helpers) {
    const side = (o) => rec(SID, { isSidechain: true, agentId: h.aid, ...o });
    let body = side({ type: 'user', uuid: `${h.aid}-u`, timestamp: ts(h.s), message: { role: 'user', content: 'made up' } });
    for (let i = 0; i < 12; i++) body += side({ type: 'assistant', uuid: `${h.aid}-a${i}`, timestamp: ts(h.s + i), message: { id: `${h.aid}-m${i}`, role: 'assistant', content: [{ type: 'text', text: para(200) }] } });
    fs.writeFileSync(path.join(sub, `agent-${h.aid}.jsonl`), body);
    fs.writeFileSync(path.join(sub, `agent-${h.aid}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description: `Check part ${h.t} of the ledger`, toolUseId: h.id, finished: true }));
  }
  fs.writeFileSync(path.join(sub, `agent-${RID}.jsonl`), rec(SID, { type: 'user', uuid: `${RID}-u`, timestamp: ts(5), isSidechain: true, agentId: RID, message: { role: 'user', content: 'made up' } })
    + rec(SID, { type: 'assistant', uuid: `${RID}-a`, timestamp: ts(9), isSidechain: true, agentId: RID, message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } }));
  fs.writeFileSync(path.join(sub, `agent-${RID}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description: `For review: ${REVIEW}`, toolUseId: 'toolu_rev', finished: true }));
  // a short chat beside it, to read the same measures on
  let small = '';
  for (let i = 0; i < 12; i++) small += you(SMALL, `sp${i}`, i * 2, `Prompt ${i}: ${para(120)}`) + rec(SMALL, { type: 'assistant', uuid: `sa${i}`, timestamp: ts(i * 2 + 1), message: { id: `smsg${i}`, role: 'assistant', content: [{ type: 'text', text: reply(i) }] } });
  fs.writeFileSync(path.join(proj, `${SMALL}.jsonl`), small);
  // a message sent from the box starts a turn that streams a long reply for about 8 s, as you type the next one
  const long = reply(4) + '\n\n' + reply(8) + '\n\n' + reply(12), deltas = [];
  for (let at = 0; at < long.length; at += 10) deltas.push(long.slice(at, at + 10));
  const sev = (event) => ({ message: { type: 'stream_event', parent_tool_use_id: null, event } });
  const onSend = [
    { message: { type: 'system', subtype: 'session_state_changed', state: 'running' } },
    { after: 300, ...sev({ type: 'message_start', message: { id: 'msg_big_stream' } }) },
    sev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
    ...deltas.slice(0, 400).map((text) => ({ after: 20, ...sev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }) })),
    { after: 200, append: [{ type: 'assistant', message: { id: 'msg_big_stream', role: 'assistant', content: [{ type: 'text', text: deltas.slice(0, 400).join('') }] } }] },
    { after: 200, message: { type: 'result', subtype: 'success', is_error: false, result: '', duration_ms: 9000, num_turns: 1 } },
    { message: { type: 'system', subtype: 'session_state_changed', state: 'idle' } },
  ];
  writeScript(dir, 'bigchat.mjs: made up', { [SID]: { start: true, state: { status: 'idle', ago: 5000 }, onSend }, [SMALL]: { start: true, state: { status: 'idle', ago: 5000 }, onSend } });
  return { bytes: out.length, helpers: helpers.length };
}

if (process.argv[2] === 'make') { chat(process.argv[3]); process.exit(0); }

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check, until, cdp } = c;
const PERF = process.env.PLUMIE_PERF === '1';
const note = (s) => console.log(s);
const nodes = async () => { for (let i = 0; i < 3; i++) await cdp('HeapProfiler.collectGarbage'); const d = (await cdp('Memory.getDOMCounters')).result, h = (await cdp('Runtime.getHeapUsage')).result;
  return { nodes: d.nodes, listeners: d.jsEventListeners, heapMB: +(h.usedSize / 1e6).toFixed(1), blocks: await ev(`document.querySelectorAll('#log .log-inner > *').length`), logNodes: await ev(`document.querySelectorAll('#log *').length`) }; };
const read = (t) => `${t.total} ms work in ${t.span} ms, longest ${t.longest} (${t.inLongest.join(', ')}); ${Object.entries(t.kinds).map(([k, v]) => `${k} ${v}`).join(', ')}`;

const quant = (a) => { a = a.slice().sort((x, y) => x - y); const q = (p) => Math.round(a[Math.min(a.length - 1, Math.floor(p * a.length))]); return { median: q(0.5), p90: q(0.9), max: q(1) }; };
const center = () => ev(`(() => { const r = document.getElementById('log').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
await ev('true');
// the page's own timing of each key: from its keydown to the task after the next frame
const KEYS = `(() => { if (window.__lat) return true; window.__lat = [];
  document.addEventListener('keydown', () => { const a = performance.now(); requestAnimationFrame(() => setTimeout(() => __lat.push(performance.now() - a), 0)); }, true); return true; })()`;
const WORD = 'the quick brown fox jumps over the lazy dog ';
const typeWord = async () => { for (const ch of WORD) { await c.key(ch, ch === ' ' ? { code: 'Space', vk: 32 } : { code: 'Key' + ch.toUpperCase(), vk: ch.toUpperCase().charCodeAt(0) }); await sleep(40); } };
// the measures on the chat in view: a full redraw, typing a sentence in the box, 60 wheel steps up the log, the DOM
async function measure(label) {
  const out = { label };
  let t = await c.trace();
  out.redraw = await ev(`(() => { const a = performance.now(); __plumie.redraw(); document.body.offsetHeight; return Math.round(performance.now() - a); })()`);
  await sleep(300); out.redrawTrace = await t();
  await ev(KEYS); await ev(`(document.getElementById('msg').value = '', document.getElementById('msg').focus(), true)`);
  await c.key('Shift', { code: 'ShiftLeft', vk: 16 }); await sleep(100); await ev(`(__lat.length = 0, true)`);
  t = await c.trace();
  await typeWord();
  await until(`__lat.length >= ${WORD.length}`, 10_000);
  out.keys = quant(await ev(`__lat.slice()`)); out.keysTrace = await t();
  const typed = await ev(`document.getElementById('msg').value`);
  check(`${label}: the typed sentence reached the box whole`, typed === WORD, JSON.stringify(typed));
  await ev(`(document.getElementById('msg').value = '', document.getElementById('msg').dispatchEvent(new Event('input')), true)`);
  const box = await center();
  await ev(`(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; window.__fr = []; let last = performance.now(); const f = (n) => { __fr.push(n - last); last = n; if (!window.__frStop) requestAnimationFrame(f); }; window.__frStop = false; requestAnimationFrame(f); return true; })()`);
  t = await c.trace();
  for (let i = 0; i < 60; i++) { await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box.x, y: box.y, deltaX: 0, deltaY: -240 }); await sleep(16); }
  await sleep(300); await ev(`(window.__frStop = true)`);
  out.frames = quant(await ev(`__fr.slice(2)`)); out.scrollTrace = await t();
  out.dom = await nodes();
  note(`${label}: redraw ${out.redraw} ms (${read(out.redrawTrace)})\n  keys to frame ${JSON.stringify(out.keys)} (${read(out.keysTrace)})\n  scroll frames ${JSON.stringify(out.frames)} (${read(out.scrollTrace)})\n  dom ${JSON.stringify(out.dom)}`);
  return out;
}
const open = async (sid) => { await cdp('Page.navigate', { url: 'about:blank' }); await c.load(url + `#${sid.slice(0, 8)}`, `__plumie.current() === '${sid}' && __plumie.cur()?.items.length > 0`, 60_000); await ev(`document.fonts.ready.then(() => true)`); };

const K = keyTable(c.key);
const items = () => ev(`__plumie.cur().items.length`);
const blockCount = () => ev(`document.querySelectorAll('#log .log-inner > [data-key]').length`);
const toEnd = () => ev(`(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; l.dispatchEvent(new Event('scroll')); return true; })()`);
// where a block sits under the log's top, null when it isn't on the page
const blockTop = (key) => ev(`(() => { const el = document.querySelector('#log .log-inner > [data-key="${key}"]'); return el ? Math.round(el.getBoundingClientRect().top - document.getElementById('log').getBoundingClientRect().top) : null; })()`);
// Find's current match: whether it is on screen, and its block
const match = () => ev(`(() => { const h = CSS.highlights.get('tf-cur'); if (!h || !h.size) return null; const r = [...h][0], rr = r.getBoundingClientRect(), lr = document.getElementById('log').getBoundingClientRect();
  return { text: r.toString(), seen: rr.top >= lr.top && rr.bottom <= lr.bottom && rr.height > 0, block: r.startContainer.parentElement.closest('.log-inner > [data-key]')?.dataset.key || null }; })()`);
// the window's budgets, only under PLUMIE_PERF (run.sh perf): the main thread's work a key and a wheel step, its longest task
const per = (tr, n) => +(tr.total / n).toFixed(1);
const budget = (name, got, max) => check(`${name}: ${got} ms, under ${max}`, got <= max);
// one whole render of the log that changes nothing (every block's HTML built and compared, web-log I1), and the
// markdown cache over it (md.js): its time, hit rate and bytes held, the best of five, printed, not asserted (NFR-11)
const mdPass = async (label) => {
  const r = await ev(`(() => { let ms = Infinity; for (let i = 0; i < 5; i++) { __plumie.mdCache(true); const t = performance.now(); __plumie.render('log'); ms = Math.min(ms, performance.now() - t); } return { ms, ...__plumie.mdCache() }; })()`);
  const n = r.hits + r.misses;
  console.log(`markdown cache, ${label}: a render ${r.ms.toFixed(1)} ms, ${r.hits} of ${n} hits (${n ? Math.round(100 * r.hits / n) : 0}%), ${r.entries} entries, ${(r.bytes / 1024 / 1024).toFixed(2)} MB`);
};
const perfOf = (m) => m && `${m.label}: ${per(m.keysTrace, WORD.length)} ms a key (longest ${m.keysTrace.longest}), ${per(m.scrollTrace, 60)} ms a wheel step (longest ${m.scrollTrace.longest}), redraw ${m.redraw} ms, ${m.dom.nodes} nodes`;

// wide: the background work panel beside the chat (under 991 px it goes below it)
await cdp('Emulation.setDeviceMetricsOverride', { width: 1400, height: 860, deviceScaleFactor: 1, mobile: false });
const shortM = PERF ? (await open(SMALL), await measure('short chat')) : null;
await open(SID);
await ev('__plumie.spy()');
check('the long chat opens on its last 160 items', (await items()) === 160 && (await ev(`__plumie.cur().total`)) > 2500, `${await items()} of ${await ev(`__plumie.cur().total`)}`);
check('the log holds that window, not the whole chat', (await blockCount()) <= 200, String(await blockCount()));
check('the panel of background work is laid out on its own (contain: strict)', (await ev(`getComputedStyle(document.querySelector('#conv .rail')).contain`)) === 'strict', await ev(`getComputedStyle(document.querySelector('#conv .rail')).contain`));
check('the page holds none of the CLI\'s dropped-thinking markers', !(await ev(`JSON.stringify(__plumie.cur()).includes('thinking_dropped')`)));

// typing touches nothing in the log, and the box's row only where it changes (Send turns on)
await ev(`(() => { window.__mut = { log: 0, row: 0 }; const watch = (k, el) => { const o = new MutationObserver((r) => { __mut[k] += r.length; }); o.observe(el, { subtree: true, childList: true, attributes: true, characterData: true }); return o; };
  window.__obs = [watch('log', document.getElementById('log')), watch('row', document.querySelector('.dock .c-row'))]; document.getElementById('msg').focus(); return true; })()`);
await typeWord();
const mut = await ev(`(__obs.forEach((o) => o.disconnect()), __mut)`);
check('typing a sentence changes nothing in the log', mut.log === 0, JSON.stringify(mut));
check('typing a sentence writes the box\'s row once (Send turns on)', mut.row === 1, JSON.stringify(mut));
check('the sentence is in the box', (await ev(`document.getElementById('msg').value`)) === WORD);
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); return true; })()`);
await mdPass('the window');
const asLoaded = PERF ? await measure('long chat, as loaded') : null;

// Find reaches the chat's first prompt, outside the window: it loads the earlier pages
await ev(`document.activeElement?.blur()`);
await K.cmdF();
check('⌘F opens the find bar', await until(`__plumie.find().shown`));
await cdp('Input.insertText', { text: 'zebrafish' });
check('Find counts the one match, in the first prompt', await until(`__plumie.find().count === '1 of 1'`, 20_000), JSON.stringify(await ev('__plumie.find()')));
await c.key('Enter', { code: 'Enter', vk: 13 });
check('Find goes to it: earlier pages loaded, the match on screen', await until(`(() => { const h = CSS.highlights.get('tf-cur'); if (!h || !h.size) return false; const rr = [...h][0].getBoundingClientRect(), lr = document.getElementById('log').getBoundingClientRect(); return rr.height > 0 && rr.top >= lr.top && rr.bottom <= lr.bottom; })()`, 60_000)
  && (await items()) > 2500, JSON.stringify({ m: await match(), items: await items() }));
await c.key('Escape', { code: 'Escape', vk: 27 });
check('Esc closes the bar', await until(`!__plumie.find().shown`));
await mdPass(`every page loaded (${await items()} items)`);
const allLoaded = PERF ? await measure('long chat, every page loaded') : null;

// back at the end: the log asks for its last items again, with no `from`, and holds the window
const views = async () => (await ev(`__plumie.sent('view')`)).filter((m) => m.sid === SID && !m.agent && !m.bg);
const viewsBefore = (await views()).length;
await toEnd();
check('back at the end, the log holds its last 160 items again', await until(`__plumie.cur().items.length === 160`, 10_000), String(await items()));
check('asked with one view and no from', await (async () => { const v = (await views()).slice(viewsBefore); return v.length === 1 && !('from' in v[0]); })(), JSON.stringify((await views()).slice(viewsBefore)));
check('the log holds the window again', (await blockCount()) <= 200 && (await ev(`__plumie.from('${SID}', null)`)) === null, String(await blockCount()));
const atEnd = PERF ? await measure('long chat, back at the end') : null;

// the report's card goes to its report at the chat's start, loading the pages again
check('the report\'s card is in the panel', await until(`!!document.querySelector('#conv .rail .rv .rv-open[data-agent="${RID}"]')`));
await clickOn(c, `#conv .rail .rv .rv-open[data-agent="${RID}"]`);
check('the card lands on the report, near the log\'s top', await until(`(() => { const el = document.querySelector('#log .log-inner > [data-key="report:${RID}"]'); if (!el) return false; const t = el.getBoundingClientRect().top - document.getElementById('log').getBoundingClientRect().top; return t >= 0 && t < 120; })()`, 60_000),
  JSON.stringify({ top: await blockTop(`report:${RID}`), items: await items() }));

// a reload at the end opens on the window: the earlier pages loaded before stay behind
await toEnd();
check('back at the end again: 160 items', await until(`__plumie.cur().items.length === 160`, 10_000), String(await items()));
await ev(`(window.dispatchEvent(new Event('pagehide')), true)`);
await open(SID);
check('a reload opens on the last 160 items', (await items()) === 160 && (await blockCount()) <= 200, String(await items()));

if (PERF) {
  // typing the next message while Claude streams its reply, at the end of the chat
  const streaming = async (sid, label) => {
    if (sid !== SID) await open(sid);
    await ev(`(() => { const ta = document.getElementById('msg'); ta.focus(); ta.value = 'Go on with the ledger.'; ta.dispatchEvent(new Event('input')); return true; })()`);
    await c.key('Enter', { code: 'Enter', vk: 13 });
    check(`${label}: the sent message streams a reply`, await until(`!!document.querySelector('#log [data-key="stream"]')`, 15_000));
    await ev(KEYS); await ev(`(__lat.length = 0, true)`);
    const tr = await c.trace();
    await typeWord();
    await until(`__lat.length >= ${WORD.length}`, 10_000);
    const keys = quant(await ev(`__lat.slice()`)), trace = await tr();
    note(`${label}, typing while it streams: keys to frame ${JSON.stringify(keys)} (${read(trace)})`);
    await until(`__plumie.cur().state.status === 'idle' && !document.querySelector('#log [data-key="stream"]')`, 30_000);
    return trace;
  };
  const streamTrace = await streaming(SID, 'long chat');
  const shortStream = await streaming(SMALL, 'short chat');
  for (const m of [shortM, asLoaded, allLoaded, atEnd]) note(perfOf(m));
  note(`while it streams: long chat ${per(streamTrace, WORD.length)} ms a key (longest ${streamTrace.longest}), short chat ${per(shortStream, WORD.length)} ms a key (longest ${shortStream.longest})`);
  // Measured 2026-12-15, alone at a load average of 10 to 19 (docs/Page checks.md, "Performance budgets"): the window
  // 12.6 to 20 ms a key, back at the end 9.5 to 12; budgets for a quiet machine, with margin. Every page loaded is a
  // passing state (the window comes back at the end), so it is read, not budgeted.
  budget('the window: work a key', per(asLoaded.keysTrace, WORD.length), 25);
  budget('the window: longest task while typing', asLoaded.keysTrace.longest, 100);
  budget('the window: work a wheel step', per(asLoaded.scrollTrace, 60), 35);
  budget('the window: longest task while scrolling', asLoaded.scrollTrace.longest, 150);
  budget('back at the end: work a key', per(atEnd.keysTrace, WORD.length), 25);
  budget('back at the end: nodes against the window as loaded (%)', Math.round(100 * atEnd.dom.nodes / asLoaded.dom.nodes), 110);
  budget('typing while it streams: longest task', streamTrace.longest, 150);
}
c.print();
c.close();
