// Title changes in the transcript (R5.12c), on a made-up fixture with the scripted SDK.
// usage: node titles.mjs make <claude-dir>   writes the fixture and a state.json beside it (run.sh does this first)
//        node titles.mjs <url> <state-dir> <claude-dir>
// The fixture has two ai-title records, a written title (state.json history) equal to the second but
// for case and spaces, a rename by you (custom-title) and a typed /rename (its custom-title written
// before the command's records). Checks: three "Retitled" lines, the last two "by you", none for the
// first title; each in place, after its turn's "Worked for" line (the /rename's after its command) and
// before the next prompt; quiet like a day separator (no gutter mark); the same after a reload and after a
// backend restart. Then, with Plumie's process mid-turn (Plumie decision 49): Rename… and a typed /rename
// name the chat at once, with no band, queued message or waiting count, while a custom command keeps the
// prompt band. Writes titles-log.png.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { clickOn, fromHeadMenu, records, writeScript, exited } from './helpers.mjs';

const S = 'd1d1d1d1-0000-4000-8000-0000000000d1';
const t0 = Date.now() - 30 * 60_000;
const ts = (s) => new Date(t0 + s * 1000).toISOString();
const R = records('/tmp/plumie-titles', ts);
const rec = (o) => R.rec(S, o), you = (uuid, s, text) => R.you(S, uuid, s, text), said = (uuid, s, text) => R.said(S, uuid, s, text);
const done = (s) => rec({ type: 'system', subtype: 'turn_duration', timestamp: ts(s), durationMs: 4000 });

if (process.argv[2] === 'make') {
  const claudeDir = process.argv[3];
  const dir = path.join(claudeDir, 'projects', '-tmp-plumie-titles');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${S}.jsonl`),
    you('u1', 0, 'Draft the demo notes.')
    + rec({ type: 'ai-title', aiTitle: 'Demo notes' }) // the first title: it only names the session
    + said('a1', 4, 'Drafted them.') + done(4)
    + rec({ type: 'ai-title', aiTitle: 'Draft and check the demo notes' })
    + you('u2', 20, 'Now check the links.')
    + said('a2', 30, 'Links checked.') + done(30)
    + rec({ type: 'custom-title', customTitle: 'Demo notes, links checked' })
    + you('u3', 60, 'Thanks.')
    + said('a3', 64, 'Done.') + done(64)
    // a typed /rename as the CLI writes it: the custom-title (no time) before the command's own records
    + rec({ type: 'custom-title', customTitle: 'Demo notes, shipped' }) + rec({ type: 'agent-name', agentName: 'Demo notes, shipped' })
    + rec({ type: 'queue-operation', operation: 'enqueue', content: '/rename Demo notes, shipped', timestamp: ts(80) })
    + rec({ type: 'queue-operation', operation: 'dequeue', timestamp: ts(80) })
    + rec({ type: 'user', uuid: 'cav4', isMeta: true, timestamp: ts(80), message: { role: 'user', content: '<local-command-caveat>Caveat: made up.</local-command-caveat>' } })
    + you('cmd4', 80, '<command-name>/rename</command-name>\n<command-message>rename</command-message>\n<command-args>Demo notes, shipped</command-args>')
    + rec({ type: 'system', subtype: 'local_command', uuid: 'out4', timestamp: ts(80), content: '<local-command-stdout>Renamed</local-command-stdout>' })
    + you('u5', 100, 'One more thing.')
    + said('a5', 104, 'Sure.') + done(104));
  fs.mkdirSync('/tmp/plumie-titles', { recursive: true }); // its folder: a message starts a process there
  writeScript(claudeDir, 'titles.mjs: made up', { [S]: { state: { status: 'idle', ago: 60000 }, onSend: [
    { after: 4000, message: { type: 'result', subtype: 'success', is_error: false, result: '', num_turns: 1 } }, { message: { type: 'system', subtype: 'session_state_changed', state: 'idle' } }] } });
  // the writer's history: the second title again, case and spaces aside, during the second turn
  fs.writeFileSync(path.join(path.dirname(claudeDir), 'state.json'), JSON.stringify({ version: 1, written: { [S]: { title: 'draft and check the  demo notes', now: 'Your turn', at: t0 + 25_000, history: [{ title: 'draft and check the  demo notes', at: t0 + 25_000 }] } } }));
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url0, stateDir, claudeDir] = process.argv.slice(2);
const here = path.dirname(new URL(import.meta.url).pathname);
const c = await connect();
const { ev, check } = c;
let url = url0;
const load = () => c.load(`${url}#${S.slice(0, 8)}`, `__plumie.current() === '${S}' && __plumie.cur().items.length > 0 && !!document.querySelector('#log .retitle')`);
async function restart() {
  const pid = +fs.readFileSync(path.join(stateDir, 'pid'), 'utf8');
  process.kill(pid, 'SIGTERM');
  if (!(await exited(pid))) { check('the old backend stops before the restart', false, `pid ${pid} still runs`); c.print(); process.exit(1); }
  execFileSync(path.join(here, 'backend.sh'), [new URL(url0).port, stateDir, '--claude-dir', claudeDir, '--sdk-script', path.join(claudeDir, 'sdk-script.json')], { stdio: ['ignore', 'pipe', 'inherit'] });
  url = fs.readFileSync(path.join(stateDir, 'url'), 'utf8').trim();
}
const WANT = ['Retitled “Draft and check the demo notes”', 'Retitled “Demo notes, links checked” by you', 'Retitled “Demo notes, shipped” by you'];
// each line with the blocks around it: the turn's "Worked for" line before, the next prompt after; the
// /rename's line after the /rename band that caused it
const around = () => ev(`JSON.stringify([...document.querySelectorAll('#log .retitle')].map(e => [e.previousElementSibling?.dataset.key, e.textContent, e.nextElementSibling?.dataset.key]))`);
const placed = JSON.stringify([['done:u1', WANT[0], 'you:u2'], ['done:u2', WANT[1], 'you:u3'], ['you:cmd4', WANT[2], 'you:u5']]);

async function round(name) {
  const got = await around();
  check(`${name}: three Retitled lines, in place, the /rename's after its command`, got === placed, got);
}
await load();
await round('first view');
const look = await ev(`(() => { const e = document.querySelector('#log .retitle'), d = getComputedStyle(e), t = getComputedStyle(e.querySelector('.t'));
  return { gutter: !!e.querySelector('.g'), line: d.color, upper: d.textTransform, title: t.color }; })()`);
check('quiet: no gutter mark, no capitals, the title a step darker', !look.gutter && look.upper === 'none' && look.title !== look.line, JSON.stringify(look));
check('the header keeps the rename', (await ev(`document.querySelector('.c-head')?.textContent || ''`)).includes('Demo notes, shipped'));
await ev(`document.querySelector('#log .retitle').scrollIntoView({ block: 'center' })`);
await sleep(200);
const clip = await ev(`(() => { const r = document.getElementById('log').getBoundingClientRect(); return { x: r.left, y: r.top, width: Math.min(900, r.width), height: Math.min(700, r.height), scale: 1 }; })()`);
fs.writeFileSync(path.join(stateDir, 'titles-log.png'), Buffer.from((await c.cdp('Page.captureScreenshot', { format: 'png', clip })).result.data, 'base64'));
await load();
await round('after a reload');
await restart();
await load();
await round('after a backend restart');

// ---------- A rename is immediate and never goes to Claude (Plumie decisions 37 and 48) ----------
// With Plumie's process mid-turn (each turn runs 4 s), Rename… and a typed `/rename <title>` write the name at
// once: the header and the sidebar change while Claude still works, and no band, queued message or waiting count
// ever shows for them. Every band drawn for a slash command is watched from now on, and every placeholder the
// box shows; /greet, a custom command, is a message to Claude and keeps the prompt band.
await ev(`(() => { window.__bands = []; window.__waits = []; const old = new Set(document.querySelectorAll('#log .prompt')); // the fixture's own
  const seen = () => { for (const e of document.querySelectorAll('#log .prompt')) {
  const t = e.querySelector('.md')?.textContent.trim() || ''; if (old.has(e) || !/^\\/(rename|greet)\\b/.test(t)) continue;
  const k = (e.classList.contains('setting') ? 'setting: ' : 'prompt: ') + t; if (!__bands.includes(k)) __bands.push(k); }
  if (__plumie.cur().outbox?.some(o => /^\\/rename/.test(o.text)) && !__waits.includes('outbox')) __waits.push('outbox'); };
  new MutationObserver(seen).observe(document.getElementById('log'), { childList: true, subtree: true, characterData: true });
  const ta = document.getElementById('msg');
  new MutationObserver(() => { if (/waiting/.test(ta.placeholder) && !__waits.includes(ta.placeholder)) __waits.push(ta.placeholder); seen(); }).observe(ta, { attributes: true, attributeFilter: ['placeholder'] });
  return true; })()`);
const sendText = (t) => ev(`(() => { const ta = document.getElementById('msg'); ta.value = ${JSON.stringify(t)}; ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; })()`);
const busy = `__plumie.cur().state.status === 'busy'`;
const idle = (text) => `__plumie.cur().state.status !== 'busy' && __plumie.cur().items.some(i => i.k === 'you' && i.text === ${JSON.stringify(text)})`;
await sendText('Start a turn.');
check('a message starts Plumie\'s process, mid-turn', await c.until(`${busy} && __plumie.cur().state.driven === true`, 8000));
const head = () => ev(`document.querySelector('.c-head .c-title')?.textContent || ''`);
const named = (t) => `document.querySelector('.c-head .c-title')?.textContent === ${JSON.stringify(t)} && [...document.querySelectorAll('.r-title')].some(e => e.textContent === ${JSON.stringify(t)})`;
await fromHeadMenu(c, '[data-h="rename"]');
await c.until(`document.activeElement?.id === 'title-input'`);
await ev(`document.getElementById('title-input').select()`);
await c.cdp('Input.insertText', { text: 'Demo notes, renamed' });
await clickOn(c, '.c-head [data-h="rename-save"]');
check('Rename… mid-turn: the header and the sidebar at once, Claude still working',
  await c.until(named('Demo notes, renamed'), 2000) && (await ev(busy)), await head());
await sendText('/rename Demo notes, typed');
check('a typed /rename mid-turn renames at once too, and leaves the box empty',
  await c.until(named('Demo notes, typed'), 2000) && (await ev(busy)) && (await ev(`document.getElementById('msg').value === ''`)), await head());
await c.until(idle('Start a turn.'), 8000);
await sendText('/greet hello');
await c.until(idle('/greet hello'), 8000);
// each Retitled line waits for the next record, which tells whether a /rename made it (transcript.ts heldTitle)
const RT = ['Retitled “Demo notes, renamed” by you', 'Retitled “Demo notes, typed” by you'];
check('both Retitled lines, in order, by the next prompt',
  await c.until(`(() => { const l = [...document.querySelectorAll('#log .retitle')].map(e => e.textContent); return l.slice(-2).join('|') === ${JSON.stringify(RT.join('|'))}; })()`, 4000),
  await ev(`JSON.stringify([...document.querySelectorAll('#log .retitle')].map(e => e.textContent))`));
const bands = await ev('__bands');
check('a rename draws no band, a command to Claude keeps the prompt band', JSON.stringify(bands) === JSON.stringify(['prompt: /greet hello']), JSON.stringify(bands));
const waits = await ev('__waits');
check('a rename queues nothing and adds no waiting count', waits.length === 0, JSON.stringify(waits));
c.print();
c.close();
