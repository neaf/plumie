// Claude's asks (Plumie P4, prototype/plumie/asks-storyboard.html) on a made-up fixture with the scripted SDK, acting
// through the DOM and window.__plumie only:
//   1. a question set: one question open, the others as lines with their answer; a pick never jumps; Back and Next;
//      a multi-select's square marks; one "Add a note"; "Something else…" focused on one click, its text the answer;
//      the footer names the open ones and Send answers turns green only once all are answered
//   2. a permission: Plumie's sentence, then "Claude's reason"; Allow once, Allow for this chat and Don't allow of
//      equal weight, each on one click; Details (the command, the folder, what Allow for this chat remembers);
//      Don't allow's optional reason with Back; the sentence per kind of step
//   3. a plan: on the card, scrolling inside it with a scroll bar always drawn, the card at most 60% of the chat's
//      height, Approve and Ask for changes in view; Ask for changes' field with Back and Send changes
//   4. an ask in another chat changes only its row and the Dock badge, the window never switches; "1 of 2 asks"
//   5. a send that fails keeps every pick with "Send again" and "Copy what happened"; when Claude stopped first,
//      "Put answer in the message box" and "Close"
//   6. the card stays once answered (decision 50): the same box in the log in the render the dock lets it go, picks,
//      own words and notes read-only, "Answered" and its time; plans the same; a reload draws it again. An answered
//      permission is one quiet line instead (2026-12-17): a check or a cross, the answer and Claude's reason, folded
//      on the request; Enter or a click opens it, and it stays open across a chat switch
//   7. a helper's permission (2026-12-11): after Allow once, Allow for this chat and Don't allow the dock is empty and
//      the main conversation keeps a quiet line for each at the answer's time, which stays there, never at the log's
//      end, as Claude's next turns come
//   8. in a chat that scrolls, the line goes in under the block above it with nothing on screen moving
// None of the never-shown words (session, tool, Bash, subagent, process) shows on a card. Shots: asks-<n>.png.
// usage: node asks.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node asks.mjs <url> <state-dir> <claude-dir>
import fs from 'node:fs';
import path from 'node:path';
import { records, serverSend, shot as shotTo, keepShot, clickOn, keyTable, enterKey } from './helpers.mjs';

const HOME = '/Users/fixture', CWD = `${HOME}/dev/recipes`;
const Q = 'a5a5a5a5-0000-4000-8000-0000000000a1'; // three questions
const P = 'a5a5a5a5-0000-4000-8000-0000000000b2'; // permissions
const L = 'a5a5a5a5-0000-4000-8000-0000000000c3'; // a long plan
const W = 'a5a5a5a5-0000-4000-8000-0000000000d4'; // asks when a message comes, while you look at B
const B = 'a5a5a5a5-0000-4000-8000-0000000000e5'; // idle
const H = 'a5a5a5a5-0000-4000-8000-0000000000f6', HA = 'aaaa0f61'; // a helper asks for permission while Claude goes on
const G = 'a5a5a5a5-0000-4000-8000-0000000000a7'; // a chat long enough to scroll asks for permission (2026-12-17)
const ago = (s) => new Date(Date.now() - 10 * 60_000 + s * 1000).toISOString();
const running = { message: { type: 'system', subtype: 'session_state_changed', state: 'running' } };
const RESULT = [{ message: { type: 'result', subtype: 'success', is_error: false, result: '', num_turns: 1 } }, { message: { type: 'system', subtype: 'session_state_changed', state: 'idle' } }];
const QUESTIONS = { questions: [
  { question: 'Which page size should the booklet use?', header: 'Page size', multiSelect: false, options: [
    { label: 'A5 (Recommended)', description: 'Half an A4 sheet. Prints two pages per sheet and folds into a booklet.' },
    { label: 'A4', description: 'One recipe per full page, with larger photos.' }, { label: 'Letter', description: 'The US page size.' }] },
  { question: 'Which sections should the booklet have?', header: 'Sections', multiSelect: true, options: [
    { label: 'Starters', description: '5 recipes' }, { label: 'Mains', description: '8 recipes' }, { label: 'Desserts', description: '4 recipes' }, { label: 'Drinks', description: '1 recipe' }] },
  { question: 'Where should the photos go?', header: 'Photos', multiSelect: false, options: [
    { label: 'Next to each recipe (Recommended)', description: 'Each recipe with a photo gets it beside the steps.' }, { label: 'No photos', description: 'The smallest file.' }] },
] };
const ANSWERED = 'User has answered your questions: "Which page size should the booklet use?"="A5 (Recommended)", "Which sections should the booklet have?"="Starters, Desserts, Mains" notes: Put the two soups under Starters, "Where should the photos go?"="One family photo on the cover". You can now continue with the user\'s answers in mind.';
const CMD = 'magick mogrify -path photos/small -resize 1200x -quality 85 photos/*.jpg';
const BASH = { tool: 'Bash', input: { command: CMD, description: 'Make smaller copies of the 24 photos so the booklet file stays under 20 MB.' },
  suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'magick mogrify:*' }], behavior: 'allow', destination: 'localSettings' }] };
const PLAN = ['## Recipe booklet: A5, three sections', '',
  ...Array.from({ length: 14 }, (_, i) => `${i + 1}. **Step ${i + 1}.** Copy the recipes for this part of the booklet into \`booklet.docx\`, in the order of the contents page, and check each one fits its page.`),
  '', 'Not in this plan: printing. Nothing goes to a printer.'].join('\n');

if (process.argv[2] === 'make') {
  const claude = process.argv[3];
  const dir = path.join(claude, 'projects', CWD.replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const { rec, you, said, tool } = records(CWD, ago);
  const chat = (sid, n, ask, reply) => fs.writeFileSync(path.join(dir, `${sid}.jsonl`), you(sid, `${n}-u1`, 0, ask) + said(sid, `${n}-a1`, 5, reply));
  // a helper in the background whose next step, a command, waits for permission (its records in its own transcript)
  fs.writeFileSync(path.join(dir, `${H}.jsonl`), you(H, 'h-u1', 0, 'Lay out the booklet, with a helper for the photos.')
    + tool(H, 'h-a1', 2, 'toolu_hag', 'Agent', { description: 'Shrink the photos', subagent_type: 'general-purpose', prompt: 'made-up', run_in_background: true })
    + rec(H, { type: 'user', uuid: 'h-r1', timestamp: ago(3), toolUseResult: { isAsync: true, status: 'async_launched', agentId: HA }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_hag', content: 'Async agent launched successfully.' }] } })
    + said(H, 'h-a2', 5, 'The helper is shrinking the photos. I am laying out the recipes meanwhile.'));
  const sub = path.join(dir, H, 'subagents');
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(sub, `agent-${HA}.jsonl`), rec(H, { type: 'user', uuid: 'hh-u1', timestamp: ago(4), isSidechain: true, agentId: HA, message: { role: 'user', content: 'Shrink the photos.' } })
    + rec(H, { type: 'assistant', uuid: 'hh-a1', timestamp: ago(6), isSidechain: true, agentId: HA, message: { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_h1', name: 'Bash', input: BASH.input }] } }));
  fs.writeFileSync(path.join(sub, `agent-${HA}.meta.json`), JSON.stringify({ agentType: 'general-purpose', description: 'Shrink the photos', toolUseId: 'toolu_hag', spawnDepth: 1 }));
  const says = (text) => ({ append: [{ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } }] });
  chat(Q, 'q', 'Make a printable booklet from the recipes in recipes.docx.', 'I found 18 recipes. Before I lay out the booklet, three choices are yours.');
  chat(P, 'p', 'Put the photos into the booklet.', 'The booklet file is 86 MB because the photos are full size.');
  chat(L, 'l', 'Plan the booklet before you start.', 'Here is how I would build it.');
  chat(W, 'w', 'Write the March newsletter from my notes.', 'Here is the first draft.');
  chat(B, 'b', 'Sort the receipts by month.', 'Sorted 214 receipts into 12 folders.');
  const para = (i) => `Page ${i + 1} of the booklet is laid out: the recipe, its steps and its photo, in the order of the contents page. I checked that it fits on one A5 page.`;
  fs.writeFileSync(path.join(dir, `${G}.jsonl`), Array.from({ length: 8 }, (_, i) => you(G, `g-u${i}`, i * 4, `Lay out page ${i + 1}.`) + said(G, `g-a${i}`, i * 4 + 2, para(i))).join(''));
  fs.writeFileSync(path.join(claude, 'sdk-script.json'), JSON.stringify({
    about: 'asks.mjs: made up', home: HOME,
    sessions: {
      // the question's records as the CLI writes them: its tool use, then, once answered, the answer's text (cards.ts
      // settleQuestion, docs/Claude Code transcripts.md) and Claude's next words, so a reload draws the card from them
      [Q]: { start: true, steps: [running, { append: [{ type: 'assistant', uuid: 'q-a2', message: { id: 'msg_q2', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_q1', name: 'AskUserQuestion', input: QUESTIONS }] } }] },
        { ask: { id: 'q-1', toolUseId: 'toolu_q1', tool: 'AskUserQuestion', input: QUESTIONS } },
        { append: [{ type: 'user', uuid: 'q-u2', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_q1', content: ANSWERED }] } },
          { type: 'assistant', uuid: 'q-a3', message: { id: 'msg_q3', role: 'assistant', content: [{ type: 'text', text: 'A5 with three sections it is. I am laying out the booklet now.' }] } }] },
        ...RESULT] },
      [P]: { start: true, steps: [running, { ask: { id: 'p-1', toolUseId: 'toolu_p1', ...BASH } }, { ask: { id: 'p-2', toolUseId: 'toolu_p2', ...BASH } },
        { ask: { id: 'p-3', toolUseId: 'toolu_p3', tool: 'Edit', input: { file_path: `${CWD}/booklet.docx`, old_string: 'a', new_string: 'b' } } }, ...RESULT] },
      [L]: { start: true, steps: [running, { ask: { id: 'l-1', toolUseId: 'toolu_l1', tool: 'ExitPlanMode', input: { plan: PLAN } } },
        { ask: { id: 'l-2', toolUseId: 'toolu_l2', tool: 'ExitPlanMode', input: { plan: '## Recipe booklet\n\n1. Copy the recipes.\n2. Save the PDF.' } } }, ...RESULT] },
      [W]: { start: true, state: { status: 'idle', ago: 60_000 }, onSend: [running, { ask: { id: 'w-1', toolUseId: 'toolu_w1', tool: 'AskUserQuestion', input: { questions: [QUESTIONS.questions[0]] } } }, ...RESULT] },
      [B]: { start: true, state: { status: 'idle', ago: 300_000 } },
      // the step's tool use is in the transcript before its ask, its result and Claude's words after the answer
      [G]: { start: true, steps: [running, { append: [{ type: 'assistant', uuid: 'g-t1', message: { id: 'msg_g1', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_g1', name: 'Bash', input: BASH.input }] } }] },
        { ask: { id: 'g-1', toolUseId: 'toolu_g1', ...BASH } },
        { append: [{ type: 'user', uuid: 'g-r1', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_g1', content: 'done' }] } }] },
        says('The photos are smaller now.'), ...RESULT],
        onSend: [running, says('Another page is laid out.'), ...RESULT] },
      [H]: { start: true, steps: [running, ...[1, 2, 3].map((k) => ({ ask: { id: `h-${k}`, toolUseId: `toolu_h${k}`, agentId: HA, ...BASH } })), says('The starters are laid out.'), ...RESULT],
        onSend: [running, says('Another page is laid out.'), ...RESULT] },
    },
  }));
  const written = (title) => ({ title, now: '', at: Date.now(), history: [] });
  fs.writeFileSync(path.join(path.dirname(claude), 'state.json'), JSON.stringify({ version: 1, written: {
    [Q]: written('Recipe booklet'), [P]: written('Booklet photos'), [L]: written('Booklet plan'), [W]: written('Bike club newsletter'), [B]: written('Receipts by month'), [H]: written('Booklet with a helper'), [G]: written('Booklet pages') } }));
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check, until, key } = c;
const K = keyTable(key);
let n = 0;
const shot = () => shotTo(c, `${stateDir}/asks-${++n}.png`);
const text = (sel) => ev(`document.querySelector(${JSON.stringify(sel)})?.textContent.replace(/\\s+/g, ' ').trim() ?? ''`);
const texts = (sel) => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(e => e.textContent.replace(/\\s+/g, ' ').trim())`);
const pick = async (sid) => { await ev(`document.querySelector('.row[data-id="${sid}"]').click()`); await until(`__plumie.current() === '${sid}' && !!__plumie.mounted()`); await ev('document.activeElement.blur()'); await sleep(150); };
const focused = () => ev('__plumie.focused()');
const answers = () => ev(`__plumie.sent('answer')`);
const lastAnswer = async () => (await answers()).at(-1)?.answer;
const foot = () => text('.qa-card .nd-foot');
const disabled = (id) => ev(`(b => b ? { disabled: b.disabled, primary: b.classList.contains('primary') } : null)(document.getElementById('${id}'))`);
const NEVER = /\b(session|tool|Bash|subagent|process|transcript)\b/i;
// the answered permissions' lines in the log (2026-12-17): the mark (✓ the check, ✕ the cross) and the words
const permLines = () => ev(`[...document.querySelectorAll('#log .ansln')].map(l => (l.querySelector(':scope > .g .chk') ? '✓ ' : l.matches('.no') && l.querySelector(':scope > .g svg path') ? '✕ ' : '? ') + l.querySelector('summary .dim').textContent)`);
// a card's box, to the hundredth of a pixel; two boxes are the same within a quarter pixel (`sameBox`): rounding each
// to the half pixel let a 0.09 px difference fail when it straddled a half (315.72 and 315.81 on Linux)
const BOX = `(el => { if (!el) return null; const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => Math.round(v * 100) / 100); })`;
const sameBox = (a, b) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= 0.25);
// with PLUMIE_SHOTS=<folder>: the answered card's shots for a review, named by the theme (run it again with
// PLUMIE_CDP_THEME=dark), in the state folder and copied there
const review = async (name) => {
  if (!process.env.PLUMIE_SHOTS) return;
  const f = `asks-${await ev('document.documentElement.dataset.theme')}-${name}.png`;
  keepShot(await shotTo(c, path.join(stateDir, f)), f);
};
const cardWords = () => ev(`(() => { const k = document.querySelector('.qa-card'); if (!k) return ''; const x = k.cloneNode(true); x.querySelectorAll('.details').forEach(d => d.remove()); return x.textContent; })()`);

await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
await c.load(`${url}#${Q.slice(0, 8)}`, `__plumie.current() === '${Q}' && __plumie.pending('${Q}').length === 1 && __plumie.pending('${P}').length === 1 && __plumie.pending('${L}').length === 1`);
await ev('__plumie.spy()');
await ev('document.activeElement.blur()'); await sleep(200);

// ---------- 1. a question set ----------
check('questions: the card, its head names the ask', /^Needs you ?Claude asks 3 questions, for /.test(await text('.qa-card .nd-head')), await text('.qa-card .nd-head'));
check('questions: the chat ends with one Waiting for you line', JSON.stringify(await texts('#log .waitln')) === JSON.stringify(['Waiting for you: 3 questions from Claude, below']), JSON.stringify(await texts('#log .waitln')));
check('questions: one question open, the others as plain lines', (await ev(`document.querySelectorAll('.qa-card .acc-open').length`)) === 1
  && JSON.stringify(await texts('.qa-card .acc[data-line]')) === JSON.stringify(['○SectionsNot answered', '○PhotosNot answered'])
  && !(await ev(`!!document.querySelector('.qa-card button.acc, .qa-card .acc[data-line] button')`)), JSON.stringify(await texts('.qa-card .acc[data-line]')));
check('questions: round marks, Recommended under A5', (await ev(`document.querySelectorAll('.qa-card .acc-open .o > .radio').length`)) === 3
  && (await text('.qa-card .o[data-oi="0"] .l')) === 'A5Recommended' && (await text('.qa-card .o[data-oi="0"] .rc-t')) === 'Recommended', await text('.qa-card .o[data-oi="0"] .l'));
check('questions: the footer reads Question 1 of 3 and names the open ones', /^Question 1 of 3 ?Still to answer: Page size, Sections, Photos ?Back ?Next ?Send answers$/.test(await foot()), await foot());
check('questions: Back off on the first, Send answers off and not green', JSON.stringify(await disabled('qa-back')) === '{"disabled":true,"primary":false}' && JSON.stringify(await disabled('qa-send')) === '{"disabled":true,"primary":false}');
check('questions: no Add a note before a pick', !(await ev(`!!document.getElementById('qa-add-note')`)));
check('questions: the card leaves the keyboard to the box', !/^qa-/.test(String(await focused())), String(await focused()));
check('questions: none of the never-shown words', !NEVER.test(await cardWords()), (await cardWords()).match(NEVER)?.[0]);
await shot();
await clickOn(c, '.qa-card .o[data-oi="0"]');
check('a pick: its row turns on, the question stays (no jump)', (await ev('__plumie.card().qi')) === 0 && (await ev(`document.querySelector('.qa-card .o[data-oi="0"]').classList.contains('on')`)), JSON.stringify(await ev('__plumie.card()')));
check('a pick: Add a note under the options, the footer names the rest', (await text('#qa-add-note')) === 'Add a note' && /Still to answer: Sections, Photos/.test(await foot()), await foot());
await clickOn(c, '.qa-card .o[data-oi="1"]');
check('single choice: a second pick replaces the first', JSON.stringify(await ev('__plumie.card().picks[0]')) === '["A4"]');
await clickOn(c, '.qa-card .o[data-oi="0"]');
await clickOn(c, '#qa-next');
check('Next: question 2 open, Page size a line with its answer', (await ev('__plumie.card().qi')) === 1 && (await text('.qa-card .acc[data-line="0"]')) === '✓Page sizeA5', await text('.qa-card .acc[data-line="0"]'));
check('multi-select: square marks and "Pick any."', (await ev(`document.querySelectorAll('.qa-card .acc-open .o > .box').length`)) === 4 && /Pick any\.$/.test(await text('.qa-card .acc-open .qt')));
for (const oi of [0, 1, 2, 1, 1]) await clickOn(c, `.qa-card .o[data-oi="${oi}"]`);
check('multi-select: each click adds or takes back one', JSON.stringify(await ev('__plumie.card().picks[1]')) === '["Starters","Desserts","Mains"]' && (await ev('__plumie.card().qi')) === 1, JSON.stringify(await ev('__plumie.card().picks[1]')));
await clickOn(c, '#qa-add-note');
check('Add a note: its field opens under the options, focused', (await focused()) === 'qa-note' && (await text('.qa-card .note-row .fl')) === 'Note for Claude');
await c.cdp('Input.insertText', { text: 'Put the two soups under Starters' });
check('the note is kept as typed, with no save step', (await ev('__plumie.card().notes[1]')) === 'Put the two soups under Starters');
await K.enter();
check('Enter in the note does Next', (await ev('__plumie.card().qi')) === 2 && (await text('.qa-card .acc[data-line="1"]')) === '✓SectionsStarters, Desserts, Mains (note: Put the two soups under Starters)', await text('.qa-card .acc[data-line="1"]'));
await clickOn(c, '.qa-card .o.other');
check('Something else…: its field opens in the row on one click, focused', (await focused()) === 'qa-own' && (await ev(`!!document.querySelector('.qa-card .o.other.on #qa-own')`)));
await c.cdp('Input.insertText', { text: 'One family photo on the cover' });
check('what is typed is the answer: All answered, Send answers green', /All answered/.test(await foot()) && JSON.stringify(await disabled('qa-send')) === '{"disabled":false,"primary":true}' && JSON.stringify(await disabled('qa-next')) === '{"disabled":true,"primary":false}', await foot());
await shot();
await K.esc();
check('Esc leaves the field, its answer kept', (await focused()) !== 'qa-own' && (await ev('__plumie.card().own[2]')) === 'One family photo on the cover' && (await answers()).length === 0);
await clickOn(c, '#qa-back');
check('Back: question 2 again with its picks', (await ev('__plumie.card().qi')) === 1 && (await ev(`document.querySelectorAll('.qa-card .o.on').length`)) === 3);
await clickOn(c, '#qa-next');
await review('1-before-send');
// decision 50: the card stays. Its box on the dock, then the dock's and the log's card after every change of either
// (a MutationObserver: each render's end state, not a sampled frame)
const before = await ev(`(${BOX})(document.querySelector('.dock .qa-card'))`);
// on a failure: the heights of each card's parts, to see which one moved
const PARTS = `(sel => [...document.querySelectorAll(sel)].map(e => e.offsetHeight))`;
const partsBefore = await ev(`${PARTS}('.dock .qa-card > *, .dock .qa-card .qbody > *, .dock .qa-card .acc-b > *')`);
const PARTS_AFTER = `${PARTS}('#log .ans-card > *, #log .ans-card .qbody > *, #log .ans-card .acc-open .acc-b > *')`;
await ev(`(() => { const box = ${BOX}; window.__frames = [];
  const note = () => { const log = box(document.querySelector('#log .ans-card')); __frames.push({ dock: box(document.querySelector('.dock .qa-card')), log, ...(log ? { parts: ${PARTS_AFTER}, bar: (l => l.offsetWidth - l.clientWidth)(document.getElementById('log')) } : {}) }); };
  window.__seen = new MutationObserver(note); for (const el of [document.querySelector('#log .log-inner'), document.querySelector('.dock-inner')]) __seen.observe(el, { childList: true, subtree: true }); })()`);
await clickOn(c, '#qa-send');
check('Send answers: one answer with every pick, note and own words', await until(`__plumie.sent('answer').length === 1`) && JSON.stringify(await lastAnswer()) === JSON.stringify({ questions: [
  { picks: ['A5 (Recommended)'], own: '', note: '' }, { picks: ['Starters', 'Desserts', 'Mains'], own: '', note: 'Put the two soups under Starters' }, { picks: ['One family photo on the cover'], own: '', note: '' }] }), JSON.stringify(await lastAnswer()));
check('the dock lets the card go, its picks with it', await until(`!document.querySelector('.qa-card') && !__plumie.cards()['${Q}:q-1'] && __plumie.acting() === 0`), JSON.stringify(await ev('__plumie.cards()')));
await until(`__frames.some(f => f.log)`, 4000);
const frames = await ev(`(() => { __seen.disconnect(); return __frames; })()`), at = frames.findIndex((f) => f.log);
// the log's own scroll bar in that render, where the system draws one (headless does; a Mac's overlay bar takes no
// width): the room above the card can make the log scroll until it goes
const bar = at >= 0 ? frames[at].bar : 0;
check('the card stays where it was: the same box in the log, in the same render the dock let it go', at >= 0 && !frames[at].dock && [before, [before[0], before[1], before[2] - bar, before[3]]].some((b) => sameBox(frames[at].log, b))
  && frames.slice(0, at).every((f) => sameBox(f.dock, before)), JSON.stringify({ before, bar, frames: frames.slice(0, at + 1), parts: [partsBefore, await ev(PARTS_AFTER)] }));
await review('2-after-send');
const AC = '#log .ans-card';
check('answered: a quiet head, "Answered" and its time in Send answers\' place, nothing to press or type', (await text(`${AC} .nd-head`)) === 'Claude asked 3 questions'
  && /^Answered \d{1,2}:\d{2}/.test(await text(`${AC} .nd-foot`)) && !(await ev(`!!document.querySelector('${AC} button, ${AC} input, ${AC} textarea')`)), `${await text(`${AC} .nd-head`)} | ${await text(`${AC} .nd-foot`)}`);
check('answered: the open question as it was, your own words in Something else…, the other options quiet', (await text(`${AC} .acc-open .o.other.on .field`)) === 'One family photo on the cover'
  && (await ev(`document.querySelectorAll('${AC} .acc-open .o.on').length`)) === 1 && (await ev(`document.querySelectorAll('${AC} .acc-open .o.ro:not(.on)').length`)) === 2, await text(`${AC} .acc-open`));
check('answered: the other questions keep their lines, with the answer and the note', JSON.stringify(await texts(`${AC} summary.acc`)) === JSON.stringify(['✓Page sizeA5 (click to expand)', '✓SectionsStarters, Desserts, Mains (note: Put the two soups under Starters) (click to expand)']), JSON.stringify(await texts(`${AC} summary.acc`)));
await ev(`document.querySelector('${AC} summary.acc[data-line="1"]').click()`);
check('a line opens its question: the picks marked, the note where it was written', JSON.stringify(await texts(`${AC} details[open] .o.on .l`)) === '["Starters","Mains","Desserts"]'
  && (await text(`${AC} details[open] .note-row .field`)) === 'Put the two soups under Starters', JSON.stringify(await texts(`${AC} details[open] .o.on .l`)));
// answers that can no longer change show no hover: under the pointer the selected option keeps its fill and blue
// border, and an option not picked gets no fill either
const look = (sel) => ev(`(() => { const o = document.querySelector('${AC} ${sel}'); if (!o) return null; o.scrollIntoView({ block: 'nearest' });
  const r = o.getBoundingClientRect(), s = getComputedStyle(o); return { x: r.x + r.width / 2, y: r.y + r.height / 2, bg: s.backgroundColor, border: s.borderTopColor, hover: o.matches(':hover') }; })()`);
const pointAt = (x, y) => c.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
const underPointer = async (sel) => {
  await pointAt(1, 1); await sleep(50);
  const was = await look(sel); if (!was) return { was };
  await pointAt(was.x, was.y); await sleep(100);
  const now = await look(sel); await pointAt(1, 1);
  return { was, now };
};
const onSel = await underPointer('details[open] .o.on'), offSel = await underPointer('.acc-open .o.ro:not(.on)');
check('answered: no hover on an option, the selected one keeps its box under the pointer', !!onSel.now?.hover && !!offSel.now?.hover
  && onSel.now.bg === onSel.was.bg && onSel.now.border === onSel.was.border && onSel.was.bg !== 'rgba(0, 0, 0, 0)'
  && offSel.now.bg === offSel.was.bg && offSel.now.bg === 'rgba(0, 0, 0, 0)', JSON.stringify({ onSel, offSel }));
await ev(`document.querySelector('${AC} summary.acc[data-line="1"]').click()`);
check('a short chat: the room above the card goes once Claude\'s words come under it', await until(`/A5 with three sections/.test(document.getElementById('log').textContent)`, 8000)
  && await until(`!document.querySelector('${AC}').style.marginTop`, 2000), await ev(`document.querySelector('${AC}').style.marginTop`));

// ---------- 2. a permission ----------
await pick(P);
check('permission: the head', /^Needs you ?Claude asks for permission, for /.test(await text('.qa-card .nd-head')), await text('.qa-card .nd-head'));
check('permission: Plumie\'s sentence leads', (await text('.qa-card .lead')) === 'Claude wants to run a command in this chat\'s folder.', await text('.qa-card .lead'));
check('permission: Claude\'s reason follows', (await text('.qa-card .why2')) === 'Claude\'s reason: Make smaller copies of the 24 photos so the booklet file stays under 20 MB.', await text('.qa-card .why2'));
check('permission: the chat\'s line', (await text('#log .waitln')) === 'Waiting for you: permission to run a command, below', await text('#log .waitln'));
const three = await ev(`[...document.querySelectorAll('.qa-card .nd-foot .btn')].map(b => b.textContent + (b.classList.contains('primary') ? '*' : '') + (b.disabled ? '-' : ''))`);
check('permission: three equal buttons', JSON.stringify(three) === '["Allow once","Allow for this chat","Don\'t allow"]', JSON.stringify(three));
check('permission: the command only under Details', !(await ev(`!!document.querySelector('.qa-card .details')`)) && !(await cardWords()).includes('magick') && !NEVER.test(await cardWords()), await cardWords());
await clickOn(c, '#qa-details');
const det = await texts('.qa-card .details > *');
check('Details: the command, the folder, what Allow for this chat remembers', det[0] === `$ ${CMD}` && det[1] === 'Folder: recipes'
  && det[2] === '“Allow for this chat” remembers: commands that start with magick mogrify, until you close this chat. Closing this chat forgets it.', JSON.stringify(det));
check('Details: its button reads Hide details, the choice still open', (await text('#qa-details')) === 'Hide details' && (await answers()).length === 1);
await shot();
await clickOn(c, '#qa-details');
await clickOn(c, '#qa-deny');
check('Don\'t allow: an optional reason, focused, with Back and Don\'t allow', (await focused()) === 'qa-reason' && JSON.stringify(await texts('.qa-card .nd-foot .btn')) === '["Back","Don\'t allow"]'
  && /you can leave this empty/.test(await text('.qa-card .fl')), JSON.stringify(await texts('.qa-card .nd-foot .btn')));
await K.esc();
check('Esc does Back: the three buttons again, nothing sent', JSON.stringify(await texts('.qa-card .nd-foot .btn')) === JSON.stringify(['Allow once', 'Allow for this chat', 'Don\'t allow']) && (await answers()).length === 1);
await clickOn(c, '#qa-deny');
await c.cdp('Input.insertText', { text: 'Keep the photos full size' });
await K.enter();
check('Enter in the reason: Don\'t allow with it', await until(`__plumie.sent('answer').length === 2`) && JSON.stringify(await lastAnswer()) === '{"choice":"deny","text":"Keep the photos full size"}', JSON.stringify(await lastAnswer()));
check('the next ask: a fresh card', await until(`__plumie.pending('${P}')[0]?.id === 'p-2' && !!document.getElementById('qa-chat')`));
await clickOn(c, '#qa-chat');
check('Allow for this chat: one click sends it', await until(`__plumie.sent('answer').length === 3`) && JSON.stringify(await lastAnswer()) === '{"choice":"session"}', JSON.stringify(await lastAnswer()));
check('a change of files: its own sentence', await until(`__plumie.pending('${P}')[0]?.id === 'p-3'`) && await until(`document.querySelector('.qa-card .lead')?.textContent === "Claude wants to change files in this chat's folder."`), await text('.qa-card .lead'));
await clickOn(c, '#qa-once');
check('Allow once: one click sends it', await until(`__plumie.sent('answer').length === 4`) && JSON.stringify(await lastAnswer()) === '{"choice":"once"}', JSON.stringify(await lastAnswer()));
check('the answered card goes', await until(`!document.querySelector('.qa-card')`));
// an answered permission collapses to one quiet line (2026-12-17): a check mark or a cross, the answer and Claude's
// reason (the request's own words when it gave none), folded on the request
const WHY = 'Make smaller copies of the 24 photos so the booklet file stays under 20 MB.';
check('each answered permission stays as one quiet line, in the order answered, no card', await until(`document.querySelectorAll('#log .ansln').length === 3`)
  && JSON.stringify(await permLines()) === JSON.stringify([`✕ Not allowed: ${WHY} Your reason: Keep the photos full size`, `✓ Allowed for this chat: ${WHY}`, '✓ Allowed once: Change files in this chat\'s folder.'])
  && !(await ev(`!!document.querySelector('#log .ans-card.permission')`)) && !(await ev(`[...document.querySelectorAll('#log .ansln details')].some(d => d.open)`)), JSON.stringify(await permLines()));
await clickOn(c, '#log .ansln summary');
check('a click opens the line on the request: what was asked, Claude\'s reason, the command, your reason', JSON.stringify(await texts('#log .ansln details[open] .perm-req > *'))
  === JSON.stringify(['Claude wants to run a command in this chat\'s folder.', `Claude's reason: ${WHY}`, CMD, 'Your reason: Keep the photos full size']), JSON.stringify(await texts('#log .ansln details[open] .perm-req > *')));
await ev(`document.querySelectorAll('#log .ansln summary')[2].focus()`); await enterKey(c);
check('Enter on a line opens it too', await until(`document.querySelectorAll('#log .ansln details')[2].open`, 1000));
await ev(`document.querySelectorAll('#log .ansln summary')[2].click()`);
await review('perm-lines');
await pick(B); await pick(P);
check('an open line stays open across a chat switch, the others folded', JSON.stringify(await ev(`[...document.querySelectorAll('#log .ansln details')].map(d => d.open)`)) === '[true,false,false]',
  JSON.stringify(await ev(`[...document.querySelectorAll('#log .ansln details')].map(d => d.open)`)));
// the sentence per kind of step (decision 3), on requests handed to the page in an idle chat
await pick(B);
const req = (id, toolName, input, extra = {}) => ({ id, kind: 'permission', since: Date.now(), toolName, toolUseId: `toolu_${id}`, agentId: null, input, cwd: '~/dev/recipes', description: '', title: '', decisionReason: '', defaultToNo: false, suggestions: [], always: null, ...extra });
const KINDS = [
  [req('k1', 'Read', { file_path: `${CWD}/recipes.docx` }), 'Claude wants to read files in this chat\'s folder.'],
  [req('k2', 'Read', { file_path: '/etc/hosts' }), 'Claude wants to read files outside this chat\'s folder.'],
  [req('k3', 'Write', { file_path: `${CWD}/contents.txt`, content: 'x' }), 'Claude wants to change files in this chat\'s folder.'],
  [req('k4', 'Bash', { command: 'ls' }), 'Claude wants to run a command in this chat\'s folder.'],
  [req('k5', 'WebFetch', { url: 'https://example.org/recipes', prompt: 'x' }), 'Claude wants to open a web page on example.org.'],
  [req('k6', 'WebSearch', { query: 'booklet sizes' }), 'Claude wants to search the web.'],
  [req('k7', 'mcp__notes__create_page', { title: 'x' }, { mcpServer: 'notes' }), 'Claude wants to use the connection “notes”: Create page.'],
  [req('k8', 'NotebookPlanner', { cell: 4 }, { description: 'Add the shopping list as a new page.' }), 'Claude wants to do a step called “Notebook planner”.'],
];
const leads = [];
for (const [r] of KINDS) {
  await ev(`__plumie.inject({ t: 'pending', sid: '${B}', request: ${JSON.stringify(r)} })`); await sleep(60);
  leads.push(await text('.qa-card .lead'));
  await ev(`__plumie.inject({ t: 'pending', sid: '${B}', cleared: '${r.id}' })`); await sleep(40);
}
check('a fixed sentence per kind of step', JSON.stringify(leads) === JSON.stringify(KINDS.map((k) => k[1])), JSON.stringify(leads));
await ev(`__plumie.inject({ t: 'pending', sid: '${B}', request: ${JSON.stringify(KINDS[7][0])} })`); await sleep(60);
check('a step Plumie has no sentence for: Claude\'s description as the reason; no Allow for this chat without a rule', (await text('.qa-card .why2')) === 'Claude\'s reason: Add the shopping list as a new page.'
  && JSON.stringify(await disabled('qa-chat')) === '{"disabled":true,"primary":false}', await text('.qa-card .why2'));
await ev(`__plumie.inject({ t: 'pending', sid: '${B}', cleared: 'k8' })`); await sleep(40);

// ---------- 3. a plan ----------
await pick(L);
check('plan: the head', /^Needs you ?Claude wrote a plan and waits for your approval, for /.test(await text('.qa-card .nd-head')), await text('.qa-card .nd-head'));
check('plan: rendered on the card under Claude\'s plan', /^Claude's plan/.test(await text('.qa-card .plan-h')) && (await ev(`document.querySelectorAll('.qa-card .plan-box ol li').length`)) === 14 && !!(await ev(`document.querySelector('.qa-card .plan-box h4')`)));
check('plan: not repeated in the chat, one Waiting for you line', !(await ev(`[...document.querySelectorAll('#log .ln.claude')].some(x => x.textContent.includes('Recipe booklet: A5'))`)) && (await text('#log .waitln')) === 'Waiting for you: approval of the plan, below');
const geo = () => ev(`(() => { const conv = document.getElementById('conv'), k = document.querySelector('.qa-card'), b = k.querySelector('.plan-box'), r = k.getBoundingClientRect(),
  t = k.querySelector('.plan-wrap .track'), th = k.querySelector('.thumb'), btns = [...k.querySelectorAll('.nd-foot .btn')].map(x => x.getBoundingClientRect());
  return { conv: conv.clientHeight, card: r.height, scrolls: b.scrollHeight > b.clientHeight, track: getComputedStyle(t).display, thumbH: th.offsetHeight, thumbTop: th.offsetTop,
    inView: btns.every(x => x.bottom <= innerHeight && x.top >= r.top && x.bottom <= r.bottom), log: document.getElementById('log').scrollTop, more: k.querySelector('.plan-more').textContent }; })()`);
const g0 = await geo();
check('plan: the card at most 60% of the chat\'s height', g0.card <= Math.floor(g0.conv * 0.6) + 1 && g0.card > 100, JSON.stringify(g0));
check('plan: it scrolls inside the card, its scroll bar drawn', g0.scrolls && g0.track === 'block' && g0.thumbH >= 24 && g0.more === 'Scroll for more', JSON.stringify(g0));
check('plan: Approve and Ask for changes in view, of equal weight', g0.inView && JSON.stringify(await ev(`[...document.querySelectorAll('.qa-card .nd-foot .btn')].map(b => b.textContent + (b.classList.contains('primary') ? '*' : ''))`)) === '["Ask for changes","Approve"]');
check('plan: none of the never-shown words', !NEVER.test(await cardWords()));
await shot();
await ev(`(b => { b.scrollTop = b.scrollHeight; b.dispatchEvent(new Event('scroll')); })(document.querySelector('.qa-card .plan-box'))`); await sleep(100);
const g1 = await geo();
check('plan: scrolled to its end, only the box moved', g1.more === 'End of the plan' && g1.thumbTop > g0.thumbTop && g1.log === g0.log && g1.inView, JSON.stringify(g1));
await clickOn(c, '#qa-changes');
check('Ask for changes: its field, focused, with Back and Send changes (off while empty)', (await focused()) === 'qa-change' && JSON.stringify(await texts('.qa-card .nd-foot .btn')) === '["Back","Send changes"]'
  && JSON.stringify(await disabled('qa-changes-send')) === '{"disabled":true,"primary":false}');
await c.cdp('Input.insertText', { text: 'Leave out the contents page' });
check('Send changes: green once there is text', JSON.stringify(await disabled('qa-changes-send')) === '{"disabled":false,"primary":true}');
const g2 = await geo();
check('Ask for changes: the card still within 60%, its buttons in view', g2.card <= Math.floor(g2.conv * 0.6) + 1 && g2.inView, JSON.stringify(g2));
await shot();
await K.esc();
check('Esc does Back: Ask for changes and Approve again, nothing sent', JSON.stringify(await texts('.qa-card .nd-foot .btn')) === '["Ask for changes","Approve"]' && (await answers()).length === 4);
await clickOn(c, '#qa-changes');
await c.cdp('Input.insertText', { text: 'Leave out the contents page' });
await clickOn(c, '#qa-changes-send');
check('Send changes: the changes go', await until(`__plumie.sent('answer').length === 5`) && JSON.stringify(await lastAnswer()) === '{"choice":"changes","text":"Leave out the contents page"}', JSON.stringify(await lastAnswer()));
check('a short plan: the card fits it, no scroll bar', await until(`__plumie.pending('${L}')[0]?.id === 'l-2'`) && await until(`!!document.querySelector('.qa-card .plan-wrap') && !document.querySelector('.qa-card .plan-wrap.scrolls')`)
  && (await ev(`getComputedStyle(document.querySelector('.qa-card .track')).display`)) === 'none');
await clickOn(c, '#qa-approve');
check('Approve: one click sends it', await until(`__plumie.sent('answer').length === 6`) && JSON.stringify(await lastAnswer()) === '{"choice":"approve"}');
check('each answered plan stays as its card: the plan, the changes asked for, Approved', await until(`document.querySelectorAll('#log .ans-card.plan').length === 2`)
  && JSON.stringify((await texts('#log .ans-card.plan .nd-foot')).map((t) => t.replace(/\d.*$/, '').trim())) === '["Changes asked","Approved"]'
  && (await text('#log .ans-card.plan .field.ro')) === 'Leave out the contents page' && (await ev(`document.querySelectorAll('#log .ans-card.plan')[0].querySelectorAll('.plan-box ol li').length`)) === 14
  && (await ev(`getComputedStyle(document.querySelector('#log .ans-card.plan .track')).display`)) === 'block', JSON.stringify(await texts('#log .ans-card.plan .nd-foot')));
await review('4-plans-answered');

// ---------- 4. an ask in another chat ----------
await pick(B);
const badge = async () => { const u = new URL(url); u.pathname = '/api/badge'; return (await (await fetch(u)).json()).badge; };
// the backend counts the ask on its own time, maybe a frame after the row turns red: polled until it reads `n`
const badgeIs = async (n, ms = 8000) => { for (const end = Date.now() + ms; ; await sleep(100)) { if ((await badge()) === n) return true; if (Date.now() > end) return false; } };
const b0 = await badge();
await serverSend(url, { t: 'send', sid: W, text: 'Go on with the newsletter.' });
check('another chat asks: its row reads Needs you', await until(`document.querySelector('.row[data-id="${W}"]')?.dataset.state === 'red'`, 8000), JSON.stringify(await ev(`document.querySelector('.row[data-id="${W}"]')?.dataset.state`)));
check('the window stays on the chat you look at, its dock without a card', (await ev('__plumie.current()')) === B && !(await ev(`!!document.querySelector('.qa-card')`)));
check('the Dock badge counts it', await badgeIs(b0 + 1), `${b0} -> ${await badge()}`);
await shot();
await pick(W);
check('its row opens the chat with the card at its first question', !!(await ev(`document.querySelector('.qa-card .acc-open')`)) && (await ev('__plumie.current()')) === W);
const second = req('w-2', 'Bash', { command: 'ls' });
await ev(`__plumie.inject({ t: 'pending', sid: '${W}', request: ${JSON.stringify(second)} })`); await sleep(80);
check('several asks: the head reads 1 of 2 asks', (await text('.qa-card .nd-head .prog')) === '1 of 2 asks', await text('.qa-card .nd-head'));
await ev(`__plumie.inject({ t: 'pending', sid: '${W}', cleared: 'w-2' })`); await sleep(80);
check('one ask again: no count', !(await ev(`!!document.querySelector('.qa-card .nd-head .prog')`)));

// ---------- 5. a send that fails ----------
// a request the page has and the backend doesn't: the backend refuses the answer
await pick(B);
const fake = { id: 'f-1', kind: 'question', since: Date.now(), toolName: 'AskUserQuestion', toolUseId: 'toolu_f1', agentId: null, input: { questions: [QUESTIONS.questions[0]] }, cwd: '~/dev/recipes', suggestions: [], always: null };
await ev(`__plumie.inject({ t: 'pending', sid: '${B}', request: ${JSON.stringify(fake)} })`); await sleep(80);
await clickOn(c, '.qa-card .o[data-oi="1"]');
await clickOn(c, '#qa-add-note');
await c.cdp('Input.insertText', { text: 'for the cousins abroad' });
await ev(`document.getElementById('toast').textContent = ''`);
await clickOn(c, '#qa-send');
check('a failed send: one red line, Send again and Copy what happened', await until(`!!document.querySelector('.qa-card .nd-err')`) && /^Your answer wasn't sent\./.test(await text('.qa-card .nd-err'))
  && JSON.stringify(await texts('.qa-card .nd-err .btn')) === '["Copy what happened","Send again"]', await text('.qa-card .nd-err'));
check('a failed send: every pick and the note kept, no toast', (await ev(`document.querySelector('.qa-card .o[data-oi="1"]').classList.contains('on')`)) && (await ev(`document.getElementById('qa-note').value`)) === 'for the cousins abroad'
  && (await ev(`document.getElementById('toast').textContent`)) === '', await ev(`document.getElementById('toast').textContent`));
await shot();
await ev(`(() => { window.__copied = []; navigator.clipboard.write = async items => { for (const it of items) window.__copied.push(await (await it.getType('text/plain')).text()); }; navigator.clipboard.writeText = async t => { window.__copied.push(t); }; return true; })()`);
await clickOn(c, '#qa-copy');
await until(`window.__copied.length === 1`, 4000);
const copied = await ev('window.__copied[0]');
check('Copy what happened: the shared log, the failed send its last line, no chat text', /^Plumie \S+, Claude Code /.test(copied || '') && /answer to a question from Claude not sent\n  raw: .+\n$/.test(copied || '') && !/cousins|A4/.test(copied), JSON.stringify(copied));
// Claude stops while the answer is on its way: the request goes before the backend's answer comes back
await ev(`(() => { document.getElementById('qa-again').click(); __plumie.inject({ t: 'pending', sid: '${B}', cleared: 'f-1' }); })()`);
check('Claude stopped first: the card says so, its answers read-only', await until(`/Claude stopped before your answer arrived/.test(document.querySelector('.qa-card .nd-err')?.textContent || '')`)
  && /^Not sent ?Claude stopped$/.test(await text('.qa-card .nd-head')) && (await text('.qa-card .acc[data-line="0"]')) === '✓Page sizeA4 (note: for the cousins abroad)', await text('.qa-card'));
check('Claude stopped first: Close and Put answer in the message box', JSON.stringify(await texts('.qa-card .nd-err .btn')) === '["Close","Put answer in the message box"]' && !(await ev(`!!document.querySelector('.qa-card .nd-foot')`)));
await shot();
await clickOn(c, '#qa-put');
check('Put answer in the message box: the answer waits in the box as one message, the card gone', !(await ev(`!!document.querySelector('.qa-card')`))
  && (await ev(`document.getElementById('msg').value`)) === 'Page size: A4 (note: for the cousins abroad).' && (await focused()) === 'msg', await ev(`document.getElementById('msg').value`));

// ---------- 6. the answered card after a reload: the same card, from the transcript's records (decision 50) ----------
await ev(`document.getElementById('msg').value = ''`);
await pick(Q);
check('the answer\'s records came: Claude goes on under the card', await until(`/A5 with three sections/.test(document.getElementById('log').textContent)`, 8000));
const cardHTML = () => ev(`document.querySelector('#log .ans-card')?.outerHTML.replace(/\\b\\d{1,2}:\\d{2}( ?[AP]M)?/g, 'T') ?? ''`);
const sent = await cardHTML();
await c.load(`${url}#${Q.slice(0, 8)}`, `__plumie.current() === '${Q}' && !!__plumie.mounted() && !!document.querySelector('#log .ans-card')`);
check('a reload draws the same card, from the records', (await cardHTML()) === sent && /^Answered \d{1,2}:\d{2}/.test(await text('#log .ans-card .nd-foot')), `${sent}\n${await cardHTML()}`);
await review('3-reloaded');

// ---------- 7. a helper's permission: answered, it keeps its place in the main conversation (2026-12-11) ----------
await pick(H);
const HLEAD = 'The helper “Shrink the photos” wants to run a command in this chat\'s folder.';
check('a helper asks: its own sentence', await until(`document.querySelector('.qa-card .lead')?.textContent === ${JSON.stringify(HLEAD)}`, 8000), await text('.qa-card .lead'));
const n7 = (await answers()).length;
await clickOn(c, '#qa-once');
check('a helper\'s Allow once: sent, its card gone', await until(`__plumie.sent('answer').length === ${n7 + 1}`) && JSON.stringify(await lastAnswer()) === '{"choice":"once"}' && await until(`__plumie.pending('${H}')[0]?.id !== 'h-1'`), JSON.stringify(await lastAnswer()));
const HLINE = `Allowed once for the helper “Shrink the photos”: ${WHY}`;
// where the line is: its place among the log's blocks, the block of the first words Claude wrote after the answer, the last block
const place = () => ev(`(() => { const bs = [...document.querySelectorAll('#log .log-inner > *')], i = bs.findIndex(b => b.matches('.ansln'));
  return { line: i, text: bs[i]?.querySelector('summary .dim').textContent ?? '', next: bs.findIndex(b => /The starters are laid out/.test(b.textContent)), last: bs.length - 1,
    pages: bs.filter(b => /Another page is laid out/.test(b.textContent)).length, cards: document.querySelectorAll('#log .ans-card').length, card: bs.findIndex(b => b.matches('.ans-card')) }; })()`);
check('the answer stays as a quiet line, not a card', await until(`!!document.querySelector('#log .ansln')`) && (await place()).text === HLINE && (await place()).cards === 0, JSON.stringify(await place()));
// the helper's next two asks: Allow for this chat, then Don't allow with a reason
await until(`__plumie.pending('${H}')[0]?.id === 'h-2' && !!document.getElementById('qa-chat')`, 8000);
await clickOn(c, '#qa-chat');
await until(`__plumie.pending('${H}')[0]?.id === 'h-3' && !!document.getElementById('qa-deny')`, 8000);
await clickOn(c, '#qa-deny'); await c.cdp('Input.insertText', { text: 'Keep the originals' }); await K.enter();
check('a helper\'s three answers: three quiet lines, each with its mark and the helper\'s name', await until(`document.querySelectorAll('#log .ansln').length === 3 && !document.querySelector('.dock .qa-card')`, 8000)
  && JSON.stringify(await permLines()) === JSON.stringify([`✓ ${HLINE}`, `✓ Allowed for this chat for the helper “Shrink the photos”: ${WHY}`, `✕ Not allowed for the helper “Shrink the photos”: ${WHY} Your reason: Keep the originals`]), JSON.stringify(await permLines()));
await ev(`[...document.querySelectorAll('#log .ansln summary')].at(-1).click()`);
check('a helper\'s line opens on the request, in the helper\'s words', (await text('#log .ansln details[open] .perm-req .lead')) === HLEAD, await text('#log .ansln details[open] .perm-req .lead'));
check('Claude\'s next words come under it', await until(`/The starters are laid out/.test(document.getElementById('log').textContent)`, 8000) && (await place()).line < (await place()).next, JSON.stringify(await place()));
for (const k of [1, 2]) {
  await until(`__plumie.cur()?.state.status === 'idle'`, 8000);
  await serverSend(url, { t: 'send', sid: H, text: `Lay out page ${k + 1}.` });
  await until(`[...document.querySelectorAll('#log .log-inner > *')].filter(b => /Another page is laid out/.test(b.textContent)).length === ${k}`, 8000);
}
const p7 = await place();
check('two more turns: the line kept its place, not at the log\'s end', p7.pages === 2 && p7.line >= 0 && p7.line < p7.next && p7.line < p7.last - 2 && p7.text === HLINE && !(await ev(`!!document.querySelector('.qa-card')`)), JSON.stringify(p7));
await shot();

// ---------- 8. an answered permission in a chat that scrolls: no room left above it (2026-12-17) ----------
await pick(G);
check('a long chat asks: the card in the dock, the log scrolls', await until(`!!document.getElementById('qa-once')`, 8000) && (await ev(`(l => l.scrollHeight > l.clientHeight + 100)(document.getElementById('log'))`)));
const GLINE = '#log .ansln';
// the gap above the line against the largest gap between the log's other blocks, and the room left under the blocks
const gap = () => ev(`(() => { const bs = [...document.querySelectorAll('#log .log-inner > *')].filter(b => b.offsetHeight), k = document.querySelector('${GLINE}'), i = bs.indexOf(k);
  const g = (j) => bs[j].getBoundingClientRect().top - bs[j - 1].getBoundingClientRect().bottom;
  return { above: i > 0 ? Math.round(g(i)) : null, most: Math.round(Math.max(...bs.map((_, j) => j && j !== i ? g(j) : 0))), room: document.querySelector('#log .log-inner').style.paddingBottom }; })()`);
// the screen top of the last reply above the dock, in every frame from before Send on: the line goes in under it
const LAST = `[...document.querySelectorAll('#log .log-inner > .ln.claude')].filter(b => /Page 8 of the booklet/.test(b.textContent)).at(-1)`;
await ev(`(() => { window.__tops = []; const tick = () => { const k = ${LAST}; if (k) __tops.push(k.getBoundingClientRect().top); if (__tops.length < 60) requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()`);
await until(`window.__tops.length >= 3`, 2000);
await clickOn(c, '#qa-once');
check('a long chat\'s Allow once: sent, its line in the log, before its step', await until(`!document.querySelector('.dock .qa-card') && !!document.querySelector('${GLINE}')`) && JSON.stringify(await lastAnswer()) === '{"choice":"once"}'
  && (await ev(`(l => !!l && !!l.nextElementSibling?.matches('.ln.tool'))(document.querySelector('${GLINE}'))`)), await ev(`document.querySelector('${GLINE}')?.nextElementSibling?.className`));
await until(`window.__tops.length >= 60`, 4000);
const tops = await ev('__tops');
check('nothing on screen moves: the reply above the line stays put from before Send on, the line right under it', Math.max(...tops) - Math.min(...tops) <= 1
  && (await gap()).above <= (await gap()).most + 1, JSON.stringify({ g: await gap(), tops: [Math.min(...tops), Math.max(...tops)] }));
for (const k of [1, 2]) {
  await until(`__plumie.cur()?.state.status === 'idle'`, 8000);
  await serverSend(url, { t: 'send', sid: G, text: `Lay out page ${k + 8}.` });
  await until(`[...document.querySelectorAll('#log .log-inner > *')].filter(b => /Another page is laid out/.test(b.textContent)).length === ${k}`, 8000);
}
const g8 = await gap();
check('two more turns: no gap above the line bigger than the gap between blocks, no room left under the blocks', g8.above !== null && g8.above <= g8.most + 1 && !g8.room, JSON.stringify(g8));
await shot();
c.print();
c.close();
