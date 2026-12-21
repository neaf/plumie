// A long busy chat while Claude writes its reply: the log isn't built again for each streamed frame (2026-12-09, the
// author: "I can see my session go white and stutter"). A `stream` frame comes up to 20 times a second
// (session.ts STREAM_MS); each one rebuilt the HTML of every block, about 100 ms at 2,000 items, so the main thread
// never rested while Claude wrote. Now a stream frame replaces only the streaming reply's block (transcript.js
// renderStream). Made-up data only, on the scripted SDK.
// usage: node flicker.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node flicker.mjs <url>
// Checks, while the reply streams with the log scrolled up: the whole log is built no more often than frames other
// than `stream` came (the test API's logBuilds); every other block on screen is the same DOM node it was; the scroll
// position and the anchor hold. At the end of the log it follows the end. The anchor's search (ui-state.js, a binary
// search over the blocks) finds the block a walk from the top finds, mid-way, near the top and at the end. The reply
// lands.
import fs from 'node:fs';
import path from 'node:path';
import { records, writeScript } from './helpers.mjs';

const X = 'f1f1f1f1-0000-4000-8000-0000000000f1';
const CWD = '/tmp/plumie-flicker';
const TURNS = 40, STEPS = 12, DELTAS = 600; // 600 deltas 20 ms apart: about 12 s of streaming
const reply = (i) => `Turn ${i} done.\n\n- the parser reads each demo record once\n- the cache keeps the last hundred\n\n| Step | Time |\n|---|--:|\n| read | ${i} ms |`;

if (process.argv[2] === 'make') {
  const claudeDir = process.argv[3], dir = path.join(claudeDir, 'projects', '-tmp-plumie-flicker');
  fs.mkdirSync(dir, { recursive: true });
  const ts = (s) => new Date(Date.now() - 7_200_000 + s * 1000).toISOString();
  const R = records(CWD, ts);
  const result = (uuid, s, id, text) => R.rec(X, { type: 'user', uuid, timestamp: ts(s), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text }] } });
  let log = '', s = 0;
  for (let i = 0; i < TURNS; i++) {
    log += R.you(X, `u${i}`, s++, `Demo question ${i}?`);
    for (let j = 0; j < STEPS; j++) {
      const id = `toolu_${i}_${j}`;
      log += j % 3 ? R.tool(X, `t${i}-${j}`, s++, id, 'Read', { file_path: `${CWD}/src/demo-${j}.js` }) : R.tool(X, `t${i}-${j}`, s++, id, 'Bash', { command: `npm test -- demo-${j}`, description: `Run demo test ${j}` });
      log += result(`r${i}-${j}`, s++, id, `line one of demo output ${j}\nline two\n`);
      if (j === 5) log += R.said(X, `m${i}`, s++, `Halfway through turn ${i}: the demo reads fine.`);
    }
    log += R.said(X, `a${i}`, s++, reply(i));
  }
  fs.writeFileSync(path.join(dir, `${X}.jsonl`), log);
  const ev = (event) => ({ message: { type: 'stream_event', parent_tool_use_id: null, event } });
  const words = Array.from({ length: DELTAS }, (_, k) => (k % 40 === 39 ? '\n\n' : `word${k} `));
  const onSend = [
    { message: { type: 'system', subtype: 'session_state_changed', state: 'running' } },
    { after: 300, ...ev({ type: 'message_start', message: { id: 'msg_flicker' } }) },
    ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
    ...words.map((text) => ({ after: 20, ...ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }) })),
    { after: 200, append: [{ type: 'assistant', message: { id: 'msg_flicker', role: 'assistant', content: [{ type: 'text', text: words.join('') }] } }] },
    { after: 200, message: { type: 'result', subtype: 'success', is_error: false, result: '', duration_ms: 12000, num_turns: 1 } },
    { message: { type: 'system', subtype: 'session_state_changed', state: 'idle' } },
  ];
  writeScript(claudeDir, 'flicker.mjs: made up', { [X]: { start: true, state: { status: 'idle', ago: 58000 }, onSend } });
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url] = process.argv.slice(2);
const c = await connect();
const { ev, check, cdp } = c;
await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1, mobile: false });
const ready = `__plumie.current() === '${X}' && !!__plumie.mounted() && __plumie.cur().state.driven === true && __plumie.cur().items.length > 0`;
await c.load(`${url}#${X.slice(0, 8)}`, ready);
await ev('document.fonts.ready.then(() => true)');

// the anchor as a walk from the top finds it (ui-state.js anchor before 2026-12-09), against the page's
const ANCHOR_WALK = `(() => { const log = document.getElementById('log'), r = log.getBoundingClientRect(), NA = /^(earlier|day:|live|stream|held:|queue)/;
  const all = [...log.querySelector('.log-inner').children].filter(c => !NA.test(c.dataset.key || '')), end = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const el = end ? all.filter(c => c.getBoundingClientRect().top < r.bottom).pop() : all.find(c => c.getBoundingClientRect().bottom > r.top);
  const a = el ? { id: el.dataset.key, off: Math.round(r.top - el.getBoundingClientRect().top) } : {};
  return JSON.stringify(end ? { bottom: true, ...a } : el ? a : { bottom: true }); })()`;
const anchorsAgree = async (top) => {
  await ev(`(() => { const l = document.getElementById('log'); l.scrollTop = ${top}; return true; })()`);
  const [walk, page] = [await ev(ANCHOR_WALK), await ev('JSON.stringify(__plumie.anchor())')];
  return walk === page || `${walk} vs ${page}`;
};
const H = await ev(`document.getElementById('log').scrollHeight`);
for (const [what, top] of [['near the top', 40], ['mid-way', Math.round(H / 2)], ['at the end', H]]) check(`the anchor ${what} is the block a walk from the top finds`, await anchorsAgree(top));

// a message from the box starts the streamed reply
await ev('__plumie.spy()');
await ev(`(() => { const ta = document.getElementById('msg'); ta.focus(); ta.value = 'Summarise the demo run.'; ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
check('the reply streams', await c.until(`!!__plumie.cur().stream && !!document.querySelector('#log [data-key="stream"]') && __plumie.received('stream').length >= 5`, 15000));
await sleep(1000); // the sent message's band has landed, and the log's chase to its end after a send is over (log-scroll.js toEnd)
// scrolled up, mid-way: what you read stays where it is
await ev(`(() => { const l = document.getElementById('log'); l.scrollTop = Math.round(l.scrollHeight / 2); return true; })()`);
await sleep(200);
if (process.env.FLICKER_DBG) console.log(await ev(`new Promise(r => { const l = document.getElementById('log'), out = []; const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
  Object.defineProperty(l, 'scrollTop', { configurable: true, get() { return d.get.call(this); }, set(v) { out.push('set ' + Math.round(v) + ' ' + new Error().stack.split('\\n').slice(2, 5).map(s => s.trim().replace(/https?:[^ ]*\\//, '')).join(' < ')); d.set.call(this, v); } });
  const st = l.scrollTo.bind(l); l.scrollTo = (o) => { out.push('scrollTo ' + JSON.stringify(o) + new Error().stack.split('\\n').slice(2, 5).join(' < ')); st(o); };
  let n = 0; const t = setInterval(() => { out.push(Math.round(l.scrollTop) + ' ' + __plumie.received('stream').length); if (++n > 15) { clearInterval(t); delete l.scrollTop; r(out.join('\\n')); } }, 100); })`));
const before = await ev(`(() => { const l = document.getElementById('log');
  [...l.querySelector('.log-inner').children].forEach(e => { e.__flicker = true; });
  return { builds: __plumie.logBuilds(), got: __plumie.received().length, top: l.scrollTop, anchor: JSON.stringify(__plumie.anchor()) }; })()`);
const FRAMES = 30;
const streamed = await c.until(`__plumie.received().slice(${before.got}).filter(m => m.t === 'stream').length >= ${FRAMES}`, 20000);
const after = await ev(`(() => { const l = document.getElementById('log'), got = __plumie.received().slice(${before.got});
  const kept = [...l.querySelector('.log-inner').children].filter(e => !/^(stream|live)$/.test(e.dataset.key));
  return { builds: __plumie.logBuilds() - ${before.builds}, streams: got.filter(m => m.t === 'stream').length, others: got.filter(m => m.t !== 'stream').map(m => m.t),
    same: kept.every(e => e.__flicker === true), kept: kept.length, top: l.scrollTop, anchor: JSON.stringify(__plumie.anchor()), streaming: !!__plumie.cur().stream }; })()`);
console.log(`while it streamed: ${after.streams} stream frames, ${after.others.length} others (${[...new Set(after.others)].join(', ') || 'none'}), ${after.builds} whole-log builds`);
check(`${FRAMES} stream frames came while it streamed`, streamed && after.streams >= FRAMES, JSON.stringify(after));
check('the log was built again only for frames other than the stream, never per stream frame', after.builds <= after.others.length, JSON.stringify(after));
check('every other block is the same node it was', after.same && after.kept > 20, JSON.stringify(after));
check('scrolled up, the log keeps its place while it streams', Math.abs(after.top - before.top) <= 1 && after.anchor === before.anchor, JSON.stringify({ before, after }));
// at the end, the log follows the reply as it grows
await ev(`(() => { const l = document.getElementById('log'); l.scrollTop = l.scrollHeight; return true; })()`);
const grows = await ev(`document.querySelector('#log [data-key="stream"]').textContent.length`);
const followed = await c.until(`(() => { const l = document.getElementById('log'), s = document.querySelector('#log [data-key="stream"]');
  return !!s && s.textContent.length > ${grows} + 100 && l.scrollHeight - l.scrollTop - l.clientHeight < 40; })()`, 15000);
check('at the end, the log follows the streaming reply', followed, await ev(`(() => { const l = document.getElementById('log'); return l.scrollHeight - l.scrollTop - l.clientHeight; })()`));
check('the reply lands, the streaming block gone', await c.until(`!__plumie.cur().stream && !document.querySelector('#log [data-key="stream"]') && __plumie.cur().items.some(i => i.k === 'claude' && i.text.startsWith('word0 '))`, 30000));
c.print(); c.close();
