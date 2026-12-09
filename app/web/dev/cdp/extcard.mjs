// A question or plan asked in another app's Claude Code (R6.8, Plumie P4.6), on the ext fixture: the row reads
// needs you, the read-only card shows the questions or the plan and "Answer it there" with no button, keys and
// the message box stay the page's, a session Plumie drives keeps "Not answered", the Dock badge counts
// them, and the card goes once the answer lands. Writes extcard-<n>.png in the state folder.
// usage: node extcard.mjs make <fixture-dir> <claude-dir>   copies the fixture, its cards 4 min old (run.sh does this)
//        node extcard.mjs <url> <state-dir> <claude-dir>
import fs from 'node:fs';
import path from 'node:path';
import { shot as shotTo, elsewhere, clickOn } from './helpers.mjs';

const Q = 'e1e1e1e1-0000-4000-8000-00000000000a', P = 'e2e2e2e2-0000-4000-8000-00000000000b', D = 'e3e3e3e3-0000-4000-8000-00000000000e';
const file = (dir, sid) => path.join(dir, 'projects', '-tmp-ext', `${sid}.jsonl`);

if (process.argv[2] === 'make') {
  const [src, dst] = process.argv.slice(3);
  fs.cpSync(src, dst, { recursive: true });
  for (const sid of [Q, P, D]) {
    const recs = fs.readFileSync(file(dst, sid), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const last = Math.max(...recs.filter((r) => r.timestamp).map((r) => Date.parse(r.timestamp)));
    const shift = Date.now() - 4 * 60_000 - last;
    for (const r of recs) if (r.timestamp) r.timestamp = new Date(Date.parse(r.timestamp) + shift).toISOString();
    fs.writeFileSync(file(dst, sid), recs.map((r) => JSON.stringify(r) + '\n').join(''));
  }
  // the other processes that ask (D is Plumie's own, which left its ask behind)
  elsewhere(dst, 7103, Q, '/Users/fixture/dev/demo');
  elsewhere(dst, 7104, P, '/Users/fixture/dev/demo');
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir, claudeDir] = process.argv.slice(2);
const c = await connect();
const { ev, check, key, until } = c;
const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.textContent.replace(/\\s+/g, ' ').trim() ?? ''`);
let n = 0;
const shot = () => shotTo(c, `${stateDir}/extcard-${++n}.png`);
const open = async (sid) => { await ev(`document.querySelector('.row[data-id^="${sid.slice(0, 8)}"]').click()`); await sleep(800); };
const row = (sid) => ev(`(() => { const r = document.querySelector('.row[data-id^="${sid.slice(0, 8)}"]'); return r && { state: r.dataset.state, word: r.querySelector('.r-state')?.textContent.trim() ?? '' }; })()`);

await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false });
await c.load(url, `document.querySelectorAll('#groups .row').length >= 3`);

// 1. the question: needs you over working, aged from its tool_use
for (const sid of [Q, P]) {
  const r = await row(sid);
  check(`${sid.slice(0, 4)}: row needs you`, r?.state === 'red' && /^Needs you, [45] min$/.test(r?.word), JSON.stringify(r));
}
await open(Q);
check('question: the read-only card', await ev(`!!document.querySelector('.dock .qa-card.ro')`));
const head = await text('.qa-card.ro .nd-head');
check('question: header', /^Needs you ?Claude asks 2 questions in another app, for [45] min$/.test(head), JSON.stringify(head));
const qs = await ev(`[...document.querySelectorAll('.qa-card.ro .acc-open')].map(a => ({ hd: a.querySelector('.acc .hd')?.textContent, q: a.querySelector('.qt')?.textContent, radio: a.querySelectorAll('.o > .radio').length, box: a.querySelectorAll('.o > .box').length, rec: [...a.querySelectorAll('.rc-t')].map(x => x.parentElement.firstChild.textContent), d: [...a.querySelectorAll('.o > .d')].map(x => x.textContent) }))`);
check('question: both questions open, with headers', qs?.length === 2 && qs[0].hd === 'Channel' && qs[1].hd === 'Checks', JSON.stringify(qs?.map((x) => x.hd)));
check('question: single choice as radios, Recommended on Beta', qs?.[0].radio === 3 && qs[0].box === 0 && qs[0].rec.join() === 'Beta' && qs[0].q === 'Which release channel should the checklist target?', JSON.stringify(qs?.[0]));
check('question: multi-select as checkboxes, with descriptions', qs?.[1].box === 4 && qs[1].radio === 0 && qs[1].d[1] === 'Headless Chrome over CDP', JSON.stringify(qs?.[1]));
const inert = await ev(`(() => { const k = document.querySelector('.qa-card.ro'); return { focus: k.querySelectorAll('.focus, .on, .other').length, buttons: k.querySelectorAll('button, input').length, cursor: [...k.querySelectorAll('.o > .k')].map(x => x.textContent).join('') }; })()`);
check('question: no cursor, no selection, no controls', inert?.focus === 0 && inert.buttons === 0 && inert.cursor === '', JSON.stringify(inert));
const foot = await text('.qa-card.ro .nd-foot');
check('question: the quiet footer, no button', foot === 'Claude asked this in another app. Answer it there.', JSON.stringify(foot));
const wait = await text('.log .waitln');
check('question: transcript line points at the other app', wait === 'Waiting for you: 2 questions from Claude, asked in another app', JSON.stringify(wait));
check('question: no working line', !(await ev(`!!document.querySelector('.liveln')`)));
await shot();

// 2. keys: the card takes none; with nothing focused j, k and Space type in the message box, Enter on an empty box
// sends nothing, a click on a row does nothing, nothing answers
const card0 = await ev(`document.querySelector('.qa-card.ro').outerHTML`);
const msg = () => ev(`document.getElementById('msg').value`);
const clearMsg = () => ev(`(() => { const m = document.getElementById('msg'); m.value = ''; m.dispatchEvent(new Event('input')); })()`);
await ev('__plumie.spy()');
await ev('document.activeElement.blur()');
await key('j', { code: 'KeyJ', vk: 74 }); await key('k', { code: 'KeyK', vk: 75 }); await key(' ', { code: 'Space', vk: 32 });
await sleep(200);
check('keys: j k Space with nothing focused type in the message box', (await ev(`document.activeElement?.id`)) === 'msg' && (await msg()) === 'jk ', JSON.stringify([await ev(`document.activeElement?.id`), await msg()]));
check('keys: j k Space leave the card as it was', (await ev(`document.querySelector('.qa-card.ro')?.outerHTML`)) === card0);
await clearMsg();
await key('Enter', { code: 'Enter', vk: 13 }); await sleep(300);
check('keys: Enter on the empty box leaves the card as it was', (await ev(`document.querySelector('.qa-card.ro')?.outerHTML`)) === card0);
await clickOn(c, '.qa-card.ro .o'); await sleep(200);
check('a click on a row leaves the card as it was', (await ev(`document.querySelector('.qa-card.ro')?.outerHTML`)) === card0);
check('keys: no card state, nothing sent', (await ev(`Object.keys(__plumie.cards()).length === 0 && __plumie.sent().filter(f => f.t !== 'ui').length === 0`)), JSON.stringify(await ev('__plumie.sent()')));
await ev('document.activeElement.blur()');
await key('i', { code: 'KeyI', vk: 73 }); await key('x', { code: 'KeyX', vk: 88 }); await sleep(100);
check('keys: i is no key of its own, it types in the box with the rest', (await ev(`document.activeElement?.id`)) === 'msg' && (await msg()) === 'ix', JSON.stringify(await msg()));
await clearMsg();
await key('Escape', { code: 'Escape', vk: 27 }); await sleep(200);

// 3. the plan: on the read-only card, not repeated in the chat, no button
await open(P);
const ph = await text('.qa-card.ro .nd-head');
check('plan: header', /^Needs you ?Claude wrote a plan and waits for your approval in another app, for [45] min$/.test(ph), JSON.stringify(ph));
check('plan: the plan on the card, no button', (await text('.qa-card.ro .plan-box')).includes('Move the settings into one file') && (await ev(`document.querySelectorAll('.qa-card.ro button, .qa-card.ro textarea').length`)) === 0, await text('.qa-card.ro .plan-box'));
check('plan: the quiet footer', (await text('.qa-card.ro .nd-foot')) === 'Claude asked this in another app. Answer it there.');
check('plan: not repeated in the chat', !(await ev(`[...document.querySelectorAll('.log .ln.claude')].some(x => x.textContent.includes('Move the settings into one file'))`)));
const pw = await text('.log .waitln');
check('plan: transcript line', pw === 'Waiting for you: approval of the plan, asked in another app', JSON.stringify(pw));
await shot();

// 4. a session Plumie drives, whose ask has no request: Not answered, as before
await open(D);
check('driven: no card', !(await ev(`!!document.querySelector('.dock .qa-card')`)));
check('driven: Not answered (Plumie quit)', (await ev(`document.querySelector('.log').textContent.includes('Not answered (Plumie quit)')`)));
check('driven: row a finished turn, no word, its tone amber (P8.2, decision 27)', (r => r?.state === 'amber' && r.word === '')(await row(D)), JSON.stringify(await row(D)));

// 5. the Dock badge counts the two (the shell polls GET /api/badge)
const badge = async () => { const u = new URL(url); u.pathname = '/api/badge'; return (await (await fetch(u)).json()).badge; };
check('badge: 2', (await badge()) === 2, String(await badge()));

// 6. answered in the other process: the card goes, the answer is your turn, the row works
await open(Q);
const at = new Date().toISOString();
fs.appendFileSync(file(claudeDir, Q), JSON.stringify({ type: 'user', uuid: 'x1-u3', timestamp: at, cwd: '/Users/fixture/dev/demo', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_xask1', content: 'User has answered your questions: "Which release channel should the checklist target?"="Beta (Recommended)", "Which checks should run before the release?"="Unit tests, Page checks". You can now continue.' }] } }) + '\n');
check('answered: the card goes', await until(`!document.querySelector('.dock .qa-card')`));
// the card stays as your turn, read-only, its picks marked and an answer that is no option in "Something else…" (P4.9, decision 48)
const picked = `(() => { const a = document.querySelector('.log .ans-card.questions'); return a ? [...a.querySelectorAll('.o.on')].map(o => o.matches('.other') ? o.querySelector('.field').textContent : o.querySelector('.l').firstChild.textContent).join(', ') + ' | ' + a.querySelector('.nd-foot').textContent : ''; })()`;
check('answered: your answer as your turn, the card read-only with your picks', await until(`/^Beta, Unit tests, Page checks \\| Answered\\b/.test(${picked})`), await ev(picked));
check('answered: no waiting line', !(await ev(`!!document.querySelector('.log .waitln')`)));
check('answered: row working', await until(`document.querySelector('.row[data-id^="${Q.slice(0, 8)}"]')?.dataset.state === 'green'`), JSON.stringify(await row(Q)));
await sleep(800);
check('answered: badge 1', (await badge()) === 1, String(await badge()));
await shot();
c.print();
c.close();
