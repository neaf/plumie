// Claude's reply to a helper's report (Plumie P3.20, decision 55), on a made-up chat: three "For review:" helpers and
// one plain helper report back. Checks: a "Reports to read" card reads "Claude replied hh:mm" and its click lands on
// Claude's reply, near the top and marked; two reports answered by one reply keep two cards, both landing on that
// reply, each with its own "Got it"; a report the turn ended on reads "Claude didn't reply" and opens the report; while
// Claude works, "Claude is reading it" with the turning mark and a click on the report; one short line doesn't count,
// the long message after it does. In the chat: "On the report from <helper>" over each reply, "On the reports from
// <a> and <b>" over the shared one, also for the helper with no card, each name going to its report, which stays
// folded. Writes replies-*.png, light and dark (and, with PLUMIE_SHOTS, there too).
// usage: node replies.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node replies.mjs <url> <state-dir> <claude-dir>
import fs from 'node:fs';
import path from 'node:path';
import { records, writeScript, shot as shotTo, clickOn } from './helpers.mjs';

const R = 'f1f1f1f1-0000-4000-8000-0000000000b1';
const CWD = '/tmp/plumie-replies';
const ts = (s) => new Date(Date.UTC(2026, 11, 10, 13, 30, 0) + s * 60_000).toISOString();
const { rec, you, said, tool } = records(CWD, ts);
const H = { r1: ['rrrr0001', 'For review: Settings page mock-up'], r2: ['rrrr0002', 'For review: Release notes draft'], r3: ['rrrr0003', 'For review: Fix the flaky upload test'], r4: ['rrrr0004', 'Read the old settings code'] };
const REPLY_OLD = 'The old settings code keeps every account in one list.\n\n- It reads them once, at start.\n- Sign out lives on each row.';
const REPLY_BOTH = 'Both are ready.\n\n- The settings mock-up: open prototype/settings-storyboard.html and start with the account list at the top.\n- The release notes: docs/release-notes.md, the two breaking changes first.';

if (process.argv[2] === 'make') {
  const dir = path.join(process.argv[3], 'projects', '-tmp-plumie-replies');
  const result = (uuid, s, id, agentId) => rec(R, { type: 'user', uuid, timestamp: ts(s), toolUseResult: { isAsync: true, status: 'async_launched', agentId }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Async agent launched successfully.' }] } });
  const done = (uuid, s, id) => rec(R, { type: 'user', uuid, timestamp: ts(s), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'made-up output' }] } });
  const report = (uuid, s, agent, text) => rec(R, { type: 'user', uuid, timestamp: ts(s), isMeta: true, promptSource: 'system', turnOrigin: 'peer', origin: { kind: 'peer', from: agent },
    message: { role: 'user', content: `Another Claude session sent a message:\n<agent-message from="${agent}">\n${text}\n</agent-message>` } });
  let out = rec(R, { type: 'custom-title', customTitle: 'Account settings' })
    + you(R, 'q-u1', 0, 'Make the settings mock-up, the release notes and the upload fix, with helpers.');
  Object.values(H).forEach(([id, d], i) => { out += tool(R, `q-a${i}`, 1, `toolu_q${i}`, 'Agent', { description: d, prompt: 'made-up', run_in_background: true }) + result(`q-r${i}`, 1, `toolu_q${i}`, id); });
  out += said(R, 'q-c1', 2, 'Started four helpers.')
    + report('q-m4', 8, H.r4[0], 'The old code is in settings/legacy.js, one file.')
    + said(R, 'q-c4', 9, REPLY_OLD)
    + report('q-m1', 20, H.r1[0], 'Settings page mock-up: done, as briefed.')
    + report('q-m2', 21, H.r2[0], 'Release notes: nine items.')
    + tool(R, 'q-t1', 22, 'toolu_qb1', 'Bash', { command: 'ls prototype', description: 'List the prototypes' }) + done('q-t1r', 22, 'toolu_qb1')
    + said(R, 'q-c2', 23, REPLY_BOTH);
  // a few turns after it, so a jump to the reply has room to put it near the top
  for (let i = 0; i < 12; i++) out += you(R, `q-fu${i}`, 24 + i / 4, `Made-up question ${i} about the copy.`) + said(R, `q-fc${i}`, 24 + i / 4 + 0.1, `Made-up answer ${i}.`);
  out += you(R, 'q-u2', 30, 'Now the upload fix.')
    + said(R, 'q-c5', 31, 'Waiting for it.')
    + report('q-m3', 40, H.r3[0], 'The upload test: fixed the race.')
    + tool(R, 'q-t2', 41, 'toolu_qr1', 'Read', { file_path: '/tmp/plumie-replies/upload.test.js' }) + done('q-t2r', 41, 'toolu_qr1');
  fs.mkdirSync(path.join(dir, R, 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(dir, `${R}.jsonl`), out);
  // each helper's own file and meta, so its report knows whose it is
  Object.values(H).forEach(([id, d], i) => {
    const sub = path.join(dir, R, 'subagents');
    fs.writeFileSync(path.join(sub, `agent-${id}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description: d, toolUseId: `toolu_q${i}`, finished: true }));
    fs.writeFileSync(path.join(sub, `agent-${id}.jsonl`), rec(R, { type: 'user', uuid: `${id}-u`, timestamp: ts(2), isSidechain: true, agentId: id, message: { role: 'user', content: 'made-up' } })
      + rec(R, { type: 'assistant', uuid: `${id}-a`, timestamp: ts(7 + i), isSidechain: true, agentId: id, message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } }));
  });
  writeScript(process.argv[3], 'replies.mjs: made up', { [R]: { state: { status: 'idle', ago: 5000 } } });
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check } = c;
const shots = [];
const shot = async (name, sel) => {
  const clip = sel ? await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: r.width + 16, height: r.height + 16 }; })()`) : undefined;
  for (const theme of ['light', 'dark']) {
    await ev(`document.documentElement.dataset.theme = '${theme}'`); await sleep(150);
    const file = `${name}-${theme}.png`;
    await shotTo(c, path.join(stateDir, file), clip);
    if (process.env.PLUMIE_SHOTS) { fs.mkdirSync(process.env.PLUMIE_SHOTS, { recursive: true }); fs.copyFileSync(path.join(stateDir, file), path.join(process.env.PLUMIE_SHOTS, file)); }
    shots.push(file);
  }
  await ev(`document.documentElement.dataset.theme = 'light'`);
};
await c.load(`${url}#${R.slice(0, 8)}`, `__plumie.current() === '${R}' && !!__plumie.mounted()`);
const settled = `!__plumie.restoring() && __plumie.acting() === 0`;
check('the chat and its three cards are in', await c.until(`${settled} && document.querySelectorAll('.rail .rv').length === 3 && !!document.querySelector('#log .about')`, 10000), String(await ev(`document.querySelectorAll('.rail .rv').length`)));

const cards = () => ev(`[...document.querySelectorAll('.rail .rv')].map(r => ({ agent: r.querySelector('.rv-open').dataset.agent, m: r.querySelector('.m').textContent.replace(/\\s+/g, ' ').trim(),
  reply: r.dataset.reply || null, moving: !!r.querySelector('.m .rw .ind .rot'), done: r.querySelector('[data-reviewed]')?.dataset.reviewed || null }))`);
const card = async (id) => (await cards()).find((x) => x.agent === id);
const replyId = await ev(`[...document.querySelectorAll('#log .ln.claude')].find(l => l.textContent.includes('Both are ready'))?.closest('[data-key]')?.dataset.key || null`);
let k1 = await card(H.r1[0]), k2 = await card(H.r2[0]), k3 = await card(H.r3[0]);
const HM = '\\d\\d?:\\d\\d(?: [AP]M)?', repliedAt = (m) => (m || '').replace(/^.*, Claude replied /, ''); // the clock as the machine writes it
check('a replied report\'s card: "helper finished hh:mm, Claude replied hh:mm"', new RegExp(`^helper finished ${HM}, Claude replied ${HM}$`).test(k1?.m || ''), JSON.stringify(k1));
check('one reply to two reports keeps two cards, both going to that reply', !!replyId && k1?.reply === replyId && k2?.reply === replyId && repliedAt(k2.m) === repliedAt(k1.m), JSON.stringify({ replyId, k1, k2 }));
check('each of the two has its own "Got it"', k1?.done === H.r1[0] && k2?.done === H.r2[0], JSON.stringify([k1?.done, k2?.done]));
check('a report the turn ended on: "Claude didn\'t reply", no reply to go to', new RegExp(`^helper finished ${HM}, Claude didn't reply$`).test(k3?.m || '') && !k3.reply, JSON.stringify(k3));
check('only "For review:" helpers have cards', !(await card(H.r4[0])), JSON.stringify(await cards()));

// the lines over the replies
const abouts = await ev(`[...document.querySelectorAll('#log .ln.claude .about')].map(a => ({ text: a.textContent, to: [...a.querySelectorAll('[data-to-report]')].map(b => b.dataset.toReport),
  key: a.closest('[data-key]').dataset.key, first: a.parentElement.firstElementChild === a, grey: getComputedStyle(a).color === getComputedStyle(a.closest('.ln').querySelector('.md')).color ? 'same' : 'quiet' }))`);
check('"On the report from <helper>" over the reply, a helper with no card too', abouts.some((a) => a.text === 'On the report from Read the old settings code' && a.to[0] === `report:${H.r4[0]}` && a.first), JSON.stringify(abouts));
check('"On the reports from <a> and <b>" over the shared reply, each name its own report', abouts.some((a) => a.key === replyId && a.text === 'On the reports from Settings page mock-up and Release notes draft'
  && a.to.join() === `report:${H.r1[0]},report:${H.r2[0]}`), JSON.stringify(abouts));
check('two lines in all: no line over a message that answers no report', abouts.length === 2 && abouts.every((a) => a.grey === 'quiet'), JSON.stringify(abouts));
check('the reports stay folded where they landed, the chat in its order', await ev(`(() => { const keys = [...document.querySelectorAll('#log .log-inner > [data-key]')].map(b => b.dataset.key);
  const at = k => keys.indexOf(k); return [...document.querySelectorAll('#log .ln.agent details.fold')].every(d => !d.open) && at('report:${H.r1[0]}') < at('report:${H.r2[0]}') && at('report:${H.r2[0]}') < at('${replyId}'); })()`));

// a card's click: the reply near the top, marked
const landed = (key) => ev(`(() => { const log = document.getElementById('log'), b = log.querySelector('.log-inner > [data-key="' + ${JSON.stringify(key)} + '"]');
  return { y: b ? Math.round(b.getBoundingClientRect().top - log.getBoundingClientRect().top) : null, marked: !!b && b.classList.contains('jump-mark'), open: !!b?.querySelector('details[open]'),
    end: log.scrollHeight - log.scrollTop - log.clientHeight < 2, h: log.clientHeight }; })()`);
// near the top, or as near as a short chat scrolled to its end allows, and on screen
const near = (r) => r.y !== null && r.y >= 0 && (r.y <= 60 || (r.end && r.y < r.h - 20));
const goes = async (sel, key, what) => {
  await ev(`document.getElementById('log').scrollTop = 0`); await sleep(200);
  await clickOn(c, sel);
  const ok = await c.until(`!!document.querySelector('#log [data-key="' + ${JSON.stringify(key)} + '"].jump-mark')`, 4000);
  const r = await landed(key);
  check(what, ok && near(r), JSON.stringify(r));
  await c.until(`!document.querySelector('#log .jump-mark')`, 4000);
  return r;
};
await goes(`.rail .rv-open[data-agent="${H.r1[0]}"] .n`, replyId, 'a replied card\'s click lands on Claude\'s reply, near the top, marked');
await goes(`.rail .rv-open[data-agent="${H.r2[0]}"] .n`, replyId, 'the other card of the shared reply lands on the same reply');
await goes(`.rail .rv-open[data-agent="${H.r3[0]}"] .n`, `report:${H.r3[0]}`, 'a "didn\'t reply" card\'s click opens the report');
const r = await goes(`#log .about [data-to-report="report:${H.r2[0]}"]`, `report:${H.r2[0]}`, 'a helper\'s name over the reply goes to its report');
check('which stays folded', !r.open, JSON.stringify(r));

await ev(`document.querySelector('#log [data-key="${replyId}"]').scrollIntoView({ block: 'center' })`); await sleep(200);
await shot('replies-about', `#log [data-key="${replyId}"]`);
await shot('replies-card-replied', `.rail .rv:has([data-agent="${H.r1[0]}"])`);
await shot('replies-card-none', `.rail .rv:has([data-agent="${H.r3[0]}"])`);

// Claude works on the last report: "Claude is reading it", moving; a short line doesn't count, the long one does
await ev(`__plumie.inject({ t: 'session', id: '${R}', state: { ...__plumie.cur().state, status: 'busy', light: 'green', tone: 'green', word: 'Thinking', mark: 'work', since: Date.now() } })`);
check('while Claude works: "Claude is reading it" with the turning mark', await c.until(`(r => !!r && /Claude is reading it$/.test(r.textContent) && !!r.querySelector('.rw .ind .rot'))(document.querySelector('.rail .rv-open[data-agent="${H.r3[0]}"] .m'))`, 3000), JSON.stringify(await card(H.r3[0])));
const anim = await ev(`(e => e ? getComputedStyle(e).animationName + ' ' + getComputedStyle(e).animationTimingFunction + ' ' + getComputedStyle(e).animationIterationCount : 'none')(document.querySelector('.rail .rv-open[data-agent="${H.r3[0]}"] .rw .ind .rot'))`);
check('the mark turns: linear and endless', /linear infinite$/.test(anim) && !anim.startsWith('none'), anim);
k3 = await card(H.r3[0]);
check('and no reply to go to: its click opens the report', !k3.reply, JSON.stringify(k3));
await shot('replies-card-reading', `.rail .rv:has([data-agent="${H.r3[0]}"])`);
// the chat's total grows by each item added, however many of them the page holds
let total = await ev(`__plumie.cur().total`);
const add = (items) => { total += items.length; return ev(`__plumie.inject({ t: 'items', sid: '${R}', upsert: ${JSON.stringify(items)}, total: ${total} })`); };
await add([{ id: 'q-c6', k: 'claude', ts: ts(42), text: 'The fix holds; running the full suite.' }]);
await sleep(300);
k3 = await card(H.r3[0]);
check('one short line while Claude works doesn\'t count: still reading', /Claude is reading it$/.test(k3?.m || '') && !k3.reply, JSON.stringify(k3));
await add([{ id: 'q-c7', k: 'claude', ts: ts(45), text: 'The upload fix is in.\n\n- The race was in the retry timer.\n- The suite passes ten times in a row.' }]);
check('the long message after it is the reply: "Claude replied", the card going to it', await c.until(`document.querySelector('.rail .rv:has([data-agent="${H.r3[0]}"])')?.dataset.reply === 'q-c7'`, 3000), JSON.stringify(await card(H.r3[0])));
check('and the line over it names the helper', (await ev(`document.querySelector('#log [data-key="q-c7"] .about')?.textContent`)) === 'On the report from Fix the flaky upload test');
await goes(`.rail .rv-open[data-agent="${H.r3[0]}"] .n`, 'q-c7', 'its click now lands on that reply');
console.log(`shots: ${shots.map((f) => path.join(stateDir, f)).join(' ')}`);
c.print(); c.close();
