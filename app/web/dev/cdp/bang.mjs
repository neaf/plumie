// Bash mode (R5.13): `!` in the message box runs a shell command, as in the Claude Code CLI, on a made-up
// fixture with the scripted SDK (the command runs for real through bang.ts; the scripted SDK appends the CLI's
// records Plumie shares with it to the fixture file, so they land as a real session's do).
// usage: node bang.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node bang.mjs <url> <state-dir> <claude-dir>
// Checks: `!` as the first character (typed with nothing focused too) turns the mark into a pink `!`, the placeholder
// into "Run a shell command in <folder> · Backspace or Esc to go back to Claude" (the mark's tooltip says the same) and
// Send into Run, the `!` leaves the text; Backspace on the empty box leaves the mode, with the focus outside the box too,
// and so does Esc, sending nothing and keeping a typed command as text (P3.1a);
// `echo hi; echo err >&2; exit 3` runs: the command on the band, stdout, stderr apart, "Exit code 3", landed
// once as the transcript's item. The run row (FR-BOX-05): the last 3 lines and a
// state line ("Finished, …, 45 lines"), no input field and no "Show all"; a drag or a double click selecting its
// command's text opens nothing (2026-12-03); a plain click on the row opens its shell view
// with all of it. A command over at once with no output is the band alone, and gets no card nor Past line; a
// `sleep 30` gets its card with the pink ! after 3 s, not before; Esc, Esc in the main view leaves it running; in its
// shell view an Esc reaches it only when the terminal has the focus (a click on the ! band or a typed letter), Ctrl-C
// stops it ("Stopped by you"), and so does the row's Stop under the band (bangStop). Its end starts Claude's turn (R5.13, 2026-11-27): one `bang` sent and
// no `send`, the session works, Claude's reply and "Worked for" follow its row, and no band of its tags shows. A `!`
// followed by a prompt stays above it, over a reload, two in a row (the second ends during the first one's turn), and
// one that ends during a turn is queued as a message is (the sidebar's "Thinking, 1 queued", no queued band),
// then taken in (one queued_command record) as one row inside that turn (no "Worked for" before it), with nothing
// left at the end; a session Plumie doesn't drive gets no bash mode; a command that waits for Enter runs in a
// terminal (isatty), stays in place while a message goes after it, waits for input quietly and never as needs you
// (the row, its card, the sidebar: the still shell mark, no red; 2026-12-01), opens in the shell view where a click on the box's ! band and an empty Enter end it, and moves to
// Past with its !; typed into, it is yours (R5.13, 2026-12-01): its end starts no turn (no reply, never busy), its
// record is the one line for Claude, and its row is quiet ("Ended after Ns", no output), while `echo hi`, never
// typed into, still wakes Claude (above). Send to background (decision 56) on a running command: the box's row has
// it, a click frees the box, the command runs on with its row "Running in the background", its card and the
// background line, the next `!` command runs, and its card's Stop stops it. Writes bang-*.png (and, with PLUMIE_SHOTS, row, waiting, view and panel shots there).
import fs from 'node:fs';
import path from 'node:path';
import { records, writeScript, terminal, outPanel, clickOn, boxButtons, shot as shotTo, CLOCK } from './helpers.mjs';

const D = 'b4b4b4b4-0000-4000-8000-0000000000d1'; // driven, idle
const N = 'b4b4b4b4-0000-4000-8000-0000000000e2'; // not driven: a terminal's Claude Code holds it
const dirOf = (claude) => path.join(claude, 'projects', '-tmp-plumie-bang');

if (process.argv[2] === 'make') {
  const dir = dirOf(process.argv[3]);
  // the commands really run in the session's folder: one of this run's own, beside its claude folder, so parallel
  // runs share none (Plumie never rebuilds the project folder's name from it)
  const cwd = path.join(path.dirname(path.resolve(process.argv[3])), 'plumie-bang');
  const { you, said } = records(cwd);
  fs.mkdirSync(dir, { recursive: true });
  // D also holds one bash-mode command the CLI recorded: it shows the same as one run from Plumie
  fs.writeFileSync(path.join(dir, `${D}.jsonl`), you(D, 'd-u1', 0, 'Read the demo notes.') + said(D, 'd-a1', 1, 'Read them.')
    + you(D, 'd-b1', 2, '<bash-input>ls demo</bash-input>') + you(D, 'd-b2', 2, '<bash-stdout>notes.md\n</bash-stdout><bash-stderr></bash-stderr>'));
  fs.writeFileSync(path.join(dir, `${N}.jsonl`), you(N, 'n-u1', 0, 'Rename the demo folder.') + said(N, 'n-a1', 1, 'Renamed it.'));
  // each message D gets, and each `!` command's end, starts a short turn: a reply, then the result 2.5 s later
  // (a `!` that ends during it is queued, then taken in by the turn)
  const onSend = [{ append: [{ type: 'assistant', message: { id: 'msg-bang-reply', role: 'assistant', content: [{ type: 'text', text: 'Noted.' }] } }] },
    { after: 2500, message: { type: 'result', subtype: 'success', is_error: false, result: '', duration_ms: 1500, num_turns: 1 } },
    { message: { type: 'system', subtype: 'session_state_changed', state: 'idle' } }];
  writeScript(process.argv[3], 'bang.mjs: made up', { [D]: { start: true, state: { status: 'idle', ago: 58000 }, onSend } });
  terminal(process.argv[3], 90002, N, cwd); // N: a terminal's Claude Code holds it
  fs.mkdirSync(cwd, { recursive: true });
  // a made-up sign-in helper that prints what to do and waits for Enter (R5.13, 2026-11-26: a terminal for the run)
  fs.writeFileSync(path.join(cwd, 'wait-enter.mjs'), [
    'console.log("Open the demo page and sign in as demo-user.");',
    'console.log(`isatty ${process.stdin.isTTY === true} ${process.stdout.isTTY === true}`);',
    'for (let i = 1; i <= 6; i++) console.log(`step ${i} of 6 noted`);',
    'process.stdout.write("Press Enter when the sign-in is done... ");',
    'process.stdin.once("data", () => { console.log("Thanks, carrying on."); process.exit(0); });',
  ].join("\n") + "\n");
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
const c = await connect();
const { ev, check, key } = c;
const shot = (name) => c.cdp('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync(path.join(stateDir, name), Buffer.from(r.result.data, 'base64')));
await c.load(`${url}#${D.slice(0, 8)}`, `__plumie.current() === '${D}' && !!__plumie.mounted() && __plumie.cur().state.driven === true && __plumie.cur().items.length === 3`);
const type = (t) => c.cdp('Input.insertText', { text: t });
const box = () => ev(`(() => { const ta = document.getElementById('msg'), b = ta.closest('.composer'); return { value: ta.value, mark: b.querySelector(':scope > .g').textContent, bash: b.classList.contains('bash'), tip: b.querySelector(':scope > .g').getAttribute('title'), ph: ta.placeholder, slash: !document.getElementById('slash').hidden }; })()`);
const enter = () => key('Enter', { code: 'Enter', vk: 13 });
const esc = () => key('Escape', { code: 'Escape', vk: 27 });
const bangs = () => ev(`[...document.querySelectorAll('#log .bang')].length`);
const lastBang = () => ev(`(() => { const b = [...document.querySelectorAll('#log .bang')].pop(); if (!b) return null; return { mark: b.querySelector('.bang-cmd .g').textContent, cmd: b.querySelector('.bang-cmd .cmd').textContent, out: [...b.querySelectorAll('.step-out .out:not(.err)')].map(x => x.textContent).join(''), err: [...b.querySelectorAll('.step-out .out.err')].map(x => x.textContent).join(''), text: b.querySelector('.bang-res').textContent, failed: !!b.querySelector('.res.failed') }; })()`);

// the CLI-recorded command reads as bash mode
const cli = await ev(`(() => { const b = document.querySelector('#log .bang[data-bang="d-b1"]'); return b ? b.querySelector('.bang-cmd .g').textContent + '|' + b.querySelector('.bang-cmd .cmd').textContent + '|' + b.querySelector('.step-out .out').textContent : null; })()`);
check('a command the CLI recorded shows as bash mode: ! on the band, its output under it', cli === '!|ls demo|notes.md', String(cli));

// entering and leaving the mode
const sendBtn = () => ev(`(() => { const s = document.querySelector('.dock [data-box="send"]'), a = document.querySelector('.dock [data-box="actions"]'); return [s?.textContent, !!s?.disabled, !!a?.disabled].join('|'); })()`);
check('the Send button reads Send outside bash mode, off with nothing to send', (await sendBtn()) === 'Send|true|false', await sendBtn());
await ev(`document.activeElement.blur()`);
await key('!', { code: 'Digit1', shift: true, vk: 49 });
let b = await box();
check('! as the first character, typed with nothing focused: the box takes it, the mark is ! and the ! leaves the text', b.bash && b.mark === '!' && b.value === '' && (await ev('__plumie.focused()')) === 'msg', JSON.stringify(b));
check('the placeholder names the folder and the way back, and so does the ! mark\'s tooltip', b.ph === 'Run a shell command in plumie-bang · Backspace or Esc to go back to Claude' && b.tip === 'Backspace or Esc to go back to Claude', JSON.stringify(b));
check('the Send button reads Run in bash mode, Actions off', (await sendBtn()) === 'Run|true|true', await sendBtn());
check('the mark is the bash pink, not the link blue', await ev(`(() => { const g = document.querySelector('.composer > .g'); const c = getComputedStyle(g).color; return c === 'rgb(191, 57, 137)' || c === 'rgb(247, 120, 186)'; })()`), await ev(`getComputedStyle(document.querySelector('.composer > .g')).color`));
await type('/usr');
b = await box();
check('no Actions list in bash mode', !b.slash && b.value === '/usr', JSON.stringify(b));
check('Run is on once there is a command', (await sendBtn()) === 'Run|false|true', await sendBtn());
for (let i = 0; i < 4; i++) await key('Backspace', { code: 'Backspace', vk: 8 });
b = await box();
check('still in bash mode while text is left to delete', b.bash && b.value === '', JSON.stringify(b));
await shot('bang-mode.png');
await key('Backspace', { code: 'Backspace', vk: 8 });
b = await box();
check('Backspace on the empty box leaves the mode: the mark ❯ with no tooltip, the placeholder Ask Claude…', !b.bash && b.mark === '❯' && b.tip === null && b.ph === 'Ask Claude…' && (await sendBtn()) === 'Send|true|false', JSON.stringify([b, await sendBtn()]));
const normal = (b) => !b.bash && b.mark === '❯' && b.ph === 'Ask Claude…' && b.tip === null;
// the focus elsewhere (a click on the transcript): Backspace still reaches the empty box and leaves the mode
await key('!', { code: 'Digit1', shift: true, vk: 49 });
await ev(`document.activeElement.blur()`);
await key('Backspace', { code: 'Backspace', vk: 8 });
b = await box();
check('Backspace with the focus outside the box leaves the mode too, and the box has the focus', normal(b) && b.value === '' && (await ev('__plumie.focused()')) === 'msg', JSON.stringify(b));
// Esc leaves the mode and does nothing else: the box empty, or a command in it that stays as typed
await key('!', { code: 'Digit1', shift: true, vk: 49 });
await ev('__plumie.spy()');
await esc();
b = await box();
check('Esc on the empty box leaves the mode, and sends nothing (no interrupt)', normal(b) && b.value === '' && (await ev(`__plumie.sent().length`)) === 0, JSON.stringify([b, await ev(`__plumie.sent()`)]));
await key('!', { code: 'Digit1', shift: true, vk: 49 });
await type('ls');
await esc();
b = await box();
check('Esc with a command in the box leaves the mode, the text stays as typed', normal(b) && b.value === '!ls', JSON.stringify(b));
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); })()`);
await key('i', { code: 'KeyI', vk: 73 });
await key('!', { code: 'Digit1', shift: true, vk: 49 });
b = await box();
check('i is a letter like any other: i then ! is text, no bash mode', !b.bash && b.value === 'i!', JSON.stringify(b));
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); })()`);
await type('see !this');
b = await box();
check('a ! later in a message is text', !b.bash && b.value === 'see !this', JSON.stringify(b));
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); })()`);

// running a command: output, stderr apart, the exit code, landed once
await key('!', { code: 'Digit1', shift: true, vk: 49 });
await type('echo hi; echo err >&2; exit 3');
await ev('__plumie.spy()');
await enter();
b = await box();
check('Enter runs it: the box is empty and back to ❯', !b.bash && b.value === '' && b.mark === '❯', JSON.stringify(b));
const landed = await c.until(`__plumie.cur().items.some(i => i.k === 'bang' && i.cmd === 'echo hi; echo err >&2; exit 3' && i.sh)`, 8000);
check('its records land in the transcript', landed);
await c.until(`!__plumie.cur().bang || !!__plumie.cur().bang.landed`, 3000);
await sleep(200);
const r = await lastBang();
check('the command on the band with !', r?.mark === '!' && r?.cmd === 'echo hi; echo err >&2; exit 3', JSON.stringify(r));
check('stdout, and stderr apart', r?.out === 'hi' && r?.err === 'err', JSON.stringify(r));
check('the non-zero exit is noted', r?.failed && /Exit code 3/.test(r?.text ?? ''), JSON.stringify(r));
check('stderr has its own shape (a 1px rule), not only its colour', await ev(`(() => { const e = [...document.querySelectorAll('#log .bang .step-out .out.err')].pop(); const st = getComputedStyle(e); return st.borderLeftWidth === '1px' && st.borderLeftStyle === 'solid'; })()`));
check('shown once (the live run gave way to the item)', (await ev(`[...document.querySelectorAll('#log .bang')].filter(x => x.querySelector('.bang-cmd .cmd').textContent === 'echo hi; echo err >&2; exit 3').length`)) === 1);
check('no ALL CAPS', await ev(`[...document.querySelectorAll('#log .bang *')].every(x => getComputedStyle(x).textTransform === 'none')`));
// its end starts Claude's turn (R5.13, 2026-11-27): no follow-up of yours, no band of its own
check('its end starts Claude\'s turn: Claude\'s reply comes after its row, with no message of yours', await c.until(`(() => { const its = __plumie.cur().items, i = its.findIndex(x => x.k === 'bang' && x.cmd === 'echo hi; echo err >&2; exit 3'); return i >= 0 && its.slice(i + 1).some(x => x.k === 'claude' && x.text === 'Noted.') && !its.slice(i + 1).some(x => x.k === 'you'); })()`, 6000)
  && (await ev(`__plumie.sent('bang').length === 1 && __plumie.sent('send').length === 0`)), await ev(`JSON.stringify(__plumie.cur().items.slice(-3).map(i => [i.k, i.cmd || i.text]))`));
check('no band of its tags, and the run row stays the one row for it', await ev(`!__plumie.cur().items.some(i => i.k === 'you' && /<bash-/.test(i.text || '')) && ![...document.querySelectorAll('#log .prompt')].some(p => /<bash-/.test(p.textContent)) && [...document.querySelectorAll('#log .bang')].filter(x => x.querySelector('.bang-cmd .cmd').textContent === 'echo hi; echo err >&2; exit 3').length === 1`));
check('the turn ends with "Worked for" after Claude\'s reply', await c.until(`__plumie.cur().state.status !== 'busy' && (() => { const b = [...document.querySelectorAll('#log .bang')].find(x => x.querySelector('.bang-cmd .cmd').textContent === 'echo hi; echo err >&2; exit 3'); const d = [...document.querySelectorAll('#log .doneln')].pop(); return !!b && !!d && !!(b.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING); })()`, 8000), await ev(`document.getElementById('log').textContent.slice(-300)`));
{ const p = await outPanel(c, "#log .bang .step-out .out:not(.err)"); check("its output sits in the output panel, stderr beside it with its rule", !!p && p.ok, JSON.stringify(p)); }
await shot('bang-exit.png');
if (process.env.PLUMIE_SHOTS) { fs.mkdirSync(process.env.PLUMIE_SHOTS, { recursive: true }); await shotTo(c, path.join(process.env.PLUMIE_SHOTS, `bang-${process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light'}.png`)); }

// a long output: the row has its last 3 lines and the count; the shell view has all 45
const n0 = await bangs();
await ev(`document.getElementById('msg').focus()`);
await key('!', { code: 'Digit1', shift: true, vk: 49 });
await type('seq 1 45');
await enter();
check('the long one lands', await c.until(`__plumie.cur().items.some(i => i.k === 'bang' && i.cmd === 'seq 1 45' && i.sh) && document.querySelectorAll('#log .bang').length === ${n0 + 1}`, 8000));
await ev('__plumie.settled()'); // the landed row's render pass waits on an animation frame, which comes late under load
const longRow = await ev(`(() => { const b = [...document.querySelectorAll('#log .bang')].pop(); return { out: b.querySelector('.step-out .out').textContent, st: b.querySelector('.res.rst')?.textContent || '', more: !!b.querySelector('[data-full]') }; })()`);
check('the row: the last 3 lines, then "Finished, …, 45 lines", no Show all', longRow.out === '43\n44\n45' && /^Finished, .*45 lines$/.test(longRow.st) && !longRow.more, JSON.stringify(longRow));
check('no input field in any transcript row', await ev(`!document.querySelector('#log input, #log textarea, #log .bang-in')`));
const longId = await ev(`(__plumie.cur().bangs || []).find(r => r.cmd === 'seq 1 45')?.id || ''`);
// selecting the row's text opens nothing (R5.13, 2026-12-03): a drag over the command, a double click on a word; then
// a plain click opens it. Real mouse events, on a fake clock of the page's timers (a mouse click waits out the
// double-click time), so nothing here reads the machine's clock.
{
  const at = await ev(`(() => { const t = [...document.querySelectorAll('#log .bang')].pop().querySelector('.bang-cmd .cmd'); const r = document.createRange(); r.selectNodeContents(t); const b = r.getBoundingClientRect(); return { x0: b.left + 1, x1: b.right - 1, y: b.top + b.height / 2 }; })()`);
  const press = (type, x, n = 1) => c.cdp('Input.dispatchMouseEvent', { type, x, y: at.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: n });
  const held = () => ev(`JSON.stringify([__plumie.view(), getSelection().toString()])`);
  await ev(CLOCK);
  await press('mousePressed', at.x0);
  for (let k = 1; k <= 4; k++) await press('mouseMoved', at.x0 + (at.x1 - at.x0) * k / 4);
  await press('mouseReleased', at.x1);
  await ev(`__clock.tick(1000)`);
  check('a drag over the row\'s command selects it and leaves the view where it was', (await held()) === JSON.stringify([null, 'seq 1 45']), await held());
  await ev(`getSelection().removeAllRanges()`);
  await press('mousePressed', at.x0); await press('mouseReleased', at.x0);
  await press('mousePressed', at.x0, 2); await press('mouseReleased', at.x0, 2);
  await ev(`__clock.tick(1000)`);
  check('a double click selects a word of it and opens nothing', (await held()) === JSON.stringify([null, 'seq']), await held());
  await ev(`getSelection().removeAllRanges()`);
  await press('mousePressed', at.x0); await press('mouseReleased', at.x0);
  check('a plain click waits out the double-click time', (await ev(`__plumie.view()`)) === null);
  await ev(`__clock.tick(1000)`);
  await ev(`__clock.restore()`);
}
const lines = () => ev(`(__plumie.term()?.lines || []).join('\\n')`);
check('a click on the row opens its shell view: its terminal, with all 45 lines', await c.until(`__plumie.view() === '${longId}' && (__plumie.term()?.lines || []).join('\\n') === ${JSON.stringify(Array.from({ length: 45 }, (_, i) => i + 1).join('\n'))}`, 5000), await lines());
check('an ended run\'s terminal takes no keys, and the box\'s place has no mode line', await ev(`__plumie.term()?.writable === false && !document.querySelector('[data-term-mode]')`));
await ev(`document.querySelector('[data-back]').click()`);
await c.until(`__plumie.view() === null && !!document.getElementById('msg')`, 3000);

// a command over at once, with no output: the band alone, and no card nor Past line, ever (R7.1: none under 3 s)
await ev(`document.getElementById('msg').focus()`);
await key('!', { code: 'Digit1', shift: true, vk: 49 });
await type('true');
await enter();
check('an instant command lands', await c.until(`__plumie.cur().items.some(i => i.k === 'bang' && i.cmd === 'true' && i.sh) && (!__plumie.cur().bang || !!__plumie.cur().bang.landed)`, 8000));
const trueId = await ev(`(__plumie.cur().bangs || []).find(r => r.cmd === 'true')?.id || ''`);
await sleep(3500);
const alone = await ev(`(() => { const b = [...document.querySelectorAll('#log .bang')].find(x => x.querySelector('.bang-cmd .cmd').textContent === 'true'); return b ? { res: !!b.querySelector('.bang-res'), text: b.textContent } : null; })()`);
check('done at once with no output: the band alone, no "No output"', !!alone && !alone.res && !/No output/.test(alone.text), JSON.stringify(alone));
check('no card and no Past line for it, 3.5 s on', !!trueId && await ev(`!document.querySelector('.rail [data-bg="${trueId}"]')`), await ev(`document.querySelector('.rail')?.textContent || ''`));

// sleep 30: its card after 3 s, not before; Esc, Esc in the main view leaves it; in its shell view it stops it
await ev(`document.getElementById('msg').focus()`);
await key('!', { code: 'Digit1', shift: true, vk: 49 });
await type('sleep 30');
await enter();
check('it runs: the state line "Running, Ns" with the shell mark', await c.until(`!!__plumie.cur().bang?.running && /^Running, \\d+s$/.test(document.querySelector('#log .bang.running .res.rst')?.textContent || '') && !!document.querySelector('#log .bang.running .res.rst .ind')`, 3000), await ev(`document.querySelector('#log .bang .bang-res')?.textContent`));
const sleepId = await ev(`__plumie.cur().bang.id`);
await sleep(800);
check('no card in its first 3 s', await ev(`!document.querySelector('.rail .now [data-bg="${sleepId}"]')`));
check('its card after 3 s, with the pink ! before the command, "command, started by you"', await c.until(`(() => { const r = document.querySelector('.rail .now [data-bg="${sleepId}"]'); return !!r && r.querySelector('.n .who')?.textContent === '!' && /command, started by you/.test(r.textContent); })()`, 4000), await ev(`document.querySelector('.rail')?.textContent || ''`));
check('the ! is in the bash pink', await ev(`(() => { const c = getComputedStyle(document.querySelector('.rail .now [data-bg="${sleepId}"] .who')).color; return c === 'rgb(191, 57, 137)' || c === 'rgb(247, 120, 186)'; })()`));
check('the sidebar does not count it with Claude\'s background work', await ev(`!/shells? or monitors? running/.test(document.querySelector('.row[aria-current="true"]').textContent)`));
await key('!', { code: 'Digit1', shift: true, vk: 49 });
await type('echo second');
await ev('__plumie.spy()');
await enter();
check('a second command while one runs: a toast, and it stays in the box', (await ev(`__plumie.sent('bang').length`)) === 0 && /still running/.test(await ev(`document.getElementById('toast').textContent`)) && (await box()).value === 'echo second');
await shot('bang-running.png');
await esc();
await esc();
await sleep(400);
check('Esc, Esc in the main view leaves your command running', await ev(`!!__plumie.cur().bang?.running && __plumie.cur().bang.id === '${sleepId}'`));
await ev(`document.querySelector('#log .bang.running .bang-res').click()`);
check('the row opens its shell view: a terminal that takes keys, the ! band in the box\'s place', await c.until(`__plumie.view() === '${sleepId}' && __plumie.term()?.writable === true && !!document.querySelector('.dock [data-term-mode]')`, 3000));
check('its row under the band has Send to background and Stop, titled for the command', (await boxButtons(c)) === 'bg,stop' && (await ev(`document.querySelector('.dock [data-box="stop"]').title`)) === 'Stop this command', JSON.stringify(await ev('__plumie.buttons()')));
await ev(`document.activeElement.blur()`);
await ev('__plumie.spy()');
await esc();
await esc();
await sleep(300);
check('Esc, Esc in its shell view with the terminal unfocused asks nothing, stops nothing and sends nothing', JSON.stringify(await ev(`[!!document.querySelector('.composer.asking'), __plumie.sent('termInput').map(m => m.data), __plumie.sent('bangStop').length, !!__plumie.cur().bang?.running]`)) === JSON.stringify([false, [], 0, true]),
  JSON.stringify(await ev(`__plumie.sent('termInput')`)));
// a letter typed in its shell view goes to the command (R9.6, 2026-11-27: x no longer asks to stop it)
await key('x', { code: 'KeyX', vk: 88 });
check('a letter typed in its shell view focuses the terminal and goes to the command, no question', await c.until(`__plumie.term()?.focused === true && __plumie.focused() === 'term-in' && __plumie.sent('termInput').map(m => m.data).join('') === 'x'`, 2000) && !(await ev(`!!document.querySelector('.composer.asking')`)) && (await ev(`__plumie.sent('bangStop').length`)) === 0, JSON.stringify(await ev(`[__plumie.focused(), __plumie.sent('termInput')]`)));
await ev('__plumie.spy()');
await esc();
await esc();
await sleep(300);
check('Esc, Esc with the terminal focused: each Esc goes to the command, the terminal keeps the focus, nothing stopped', JSON.stringify(await ev(`[!!document.querySelector('.composer.asking'), __plumie.sent('termInput').map(m => m.data), __plumie.sent('bangStop').length, __plumie.focused(), !!__plumie.cur().bang?.running]`)) === JSON.stringify([false, ['\x1b', '\x1b'], 0, 'term-in', true]),
  JSON.stringify(await ev(`__plumie.sent('termInput')`)));
await ev(`document.activeElement.blur()`);
await clickOn(c, '.dock [data-term-mode] .tm-say');
check('a click on the ! band gives the terminal the keys, the band says typing goes to the command', await c.until(`__plumie.term()?.focused === true && __plumie.focused() === 'term-in'`, 2000)
  && (await ev(`document.querySelector('.dock [data-term-mode] .tm-say').textContent`)) === 'Typing goes to the command, Esc and Ctrl-C too.', await ev(`[__plumie.focused(), document.querySelector('.dock [data-term-mode]')?.textContent]`));
await ev('__plumie.spy()');
await key('c', { code: 'KeyC', vk: 67, ctrl: true });
check('Ctrl-C goes to it as typed', await c.until(`__plumie.sent('termInput').map(m => m.data).join('') === '\\x03'`, 2000), JSON.stringify(await ev(`__plumie.sent('termInput')`)));
check('it ends: Stopped, and the mode line goes with the run', await c.until(`/Stopped after/.test(document.getElementById('log').textContent) && !document.querySelector('[data-term-mode]')`, 6000), await ev(`document.getElementById('log').textContent`));
// the run's own length, as the backend recorded it: under the `sleep 30`'s, whatever the machine's load
const after = await ev(`(document.getElementById('log').textContent.match(/Stopped after (\\d+)s/) || [])[1] || null`);
check('it ended on Ctrl-C (Stopped after under 30 s), not when its sleep 30 did', after !== null && +after < 30, String(after));
await ev(`document.querySelector('[data-back]').click()`);
check('its row reads "Stopped by you after Ns" with the grey square', await c.until(`__plumie.view() === null && __plumie.cur().items.some(i => i.k === 'bang' && i.cmd === 'sleep 30' && i.sh) && /^Stopped by you after \\d+s$/.test([...document.querySelectorAll('#log .bang')].find(x => x.querySelector('.bang-cmd .cmd').textContent === 'sleep 30')?.querySelector('.res.rst')?.textContent || '')`, 6000), await ev(`[...document.querySelectorAll('#log .bang')].pop().textContent`));
await shot('bang-stopped.png');

// in place in time: the CLI writes the command and its output as one record (docs/Claude Code transcripts.md,
// "Bash mode records"); the row stays where it ran, above the next prompt, and nothing is left at the end
const runCmd = async (cmd) => {
  await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
  if ((await box()).bash) await key('Backspace', { code: 'Backspace', vk: 8 }); // the box can still be in bash mode
  await key('!', { code: 'Digit1', shift: true, vk: 49 });
  await type(cmd);
  await enter();
  return c.until(`__plumie.cur().items.some(i => i.k === 'bang' && i.cmd === ${JSON.stringify(cmd)} && i.sh) && (!__plumie.cur().bang || !!__plumie.cur().bang.landed)`, 8000);
};
const sendText = async (t) => {
  await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
  await type(t);
  await enter();
};
const rowsOf = (cmd) => ev(`[...document.querySelectorAll('#log .bang')].filter(x => x.querySelector('.bang-cmd .cmd').textContent === ${JSON.stringify(cmd)}).length`);
// the bang row of cmd comes before the prompt band holding text, and the log's last row is no bang
const order = (cmd, text) => ev(`(() => { const b = [...document.querySelectorAll('#log .bang')].find(x => x.querySelector('.bang-cmd .cmd').textContent === ${JSON.stringify(cmd)});
  const p = [...document.querySelectorAll('#log .prompt:not(.bang-cmd)')].find(x => x.textContent.includes(${JSON.stringify(text)}));
  const all = [...document.querySelectorAll('#log .prompt, #log .bang')]; const lastBang = all.length && all[all.length - 1].classList.contains('bang');
  return { found: !!b && !!p, before: !!b && !!p && !!(b.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING), lastBang }; })()`);
const idle = () => c.until(`__plumie.cur().state.status !== 'busy'`, 8000);
await idle();
check('a ! with stdout, run while idle, lands', await runCmd('echo before'), await ev(`JSON.stringify({ bang: __plumie.cur().bang, last: __plumie.cur().items.slice(-3).map(i => [i.k, i.cmd || i.text, !!i.sh]), box: document.getElementById('msg').value, toast: document.getElementById('toast').textContent })`));
check('two ! in a row land, each once', (await runCmd('echo second')) && (await rowsOf('echo before')) === 1 && (await rowsOf('echo second')) === 1);
await c.load(`${url}#${D.slice(0, 8)}`, `__plumie.current() === '${D}' && !!__plumie.mounted() && __plumie.cur().items.some(i => i.k === 'bang' && i.cmd === 'echo second')`);
check('after a reload before the next prompt: each row once, no live run', (await rowsOf('echo before')) === 1 && (await rowsOf('echo second')) === 1 && !(await ev(`__plumie.cur().bang && !__plumie.cur().bang.landed`)));
// a message sent while idle starts the next turn, so the one before it is over: its "Worked for" stays while the send
// waits for its record (the status already says Thinking), and the band shows below it (R5.5). Injected, so the
// wait doesn't depend on how fast the scripted SDK writes the record.
await idle();
await c.until(`!!document.querySelector('#log .log-inner')?.lastElementChild?.classList.contains('doneln')`, 3000); // the turn's line ends the log
const doneKey = await ev(`[...document.querySelectorAll('#log .doneln')].pop()?.dataset.key ?? null`);
const was = await ev(`JSON.stringify({ state: __plumie.cur().state, outbox: __plumie.cur().outbox || [] })`);
await ev(`__plumie.inject({ t: 'session', id: '${D}', state: { ...__plumie.cur().state, status: 'busy', light: 'green', word: 'Thinking', mark: 'work' }, outbox: [{ id: 'sent-idle-1', text: 'Sent while idle.', queued: false }] })`);
check('sent while idle: the turn before keeps its "Worked for", the band below it', !!doneKey && await ev(`(() => { const d = [...document.querySelectorAll('#log .doneln')].pop(), p = [...document.querySelectorAll('#log .prompt')].find(x => x.textContent.includes('Sent while idle.'));
  return !!d && d.dataset.key === ${JSON.stringify(doneKey)} && !!p && !!(d.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING); })()`), await ev(`document.getElementById('log').textContent.slice(-200)`));
await ev(`__plumie.inject({ t: 'session', id: '${D}', ...${was} })`);
await sendText('After the commands.');
check('the next prompt lands and its turn ends', await c.until(`__plumie.cur().items.some(i => i.k === 'you' && i.text === 'After the commands.') && __plumie.cur().state.status !== 'busy'`, 8000));
await sleep(300);
let o = await order('echo second', 'After the commands.');
check('the ! rows stay above the prompt that followed, nothing left at the end of the log', o.before && !o.lastBang && (await rowsOf('echo second')) === 1, JSON.stringify(o));
await shot('bang-order.png');
// during a turn: its end is queued as your message is (R9.8's "Thinking, 1 queued"), then the turn takes it
// in (one queued_command record holding the command and its output) and goes on through it
await sendText('Keep going.');
await c.until(`__plumie.cur().state.status === 'busy' && __plumie.cur().items.some(i => i.k === 'you' && i.text === 'Keep going.')`, 3000);
const midRun = runCmd('echo mid');
check('a ! that ends during a turn is queued: the backend counts it, the row says Thinking, no queued band', await c.until(`__plumie.cur().state.detail?.queued === 1 && __plumie.cur().state.word === 'Thinking' && /^Thinking/.test(document.querySelector('.row[aria-current="true"] .r-state')?.textContent || '')`, 2500)
  && (await ev(`!(__plumie.cur().outbox || []).length && !document.querySelector('#log .queued')`)), await ev(`JSON.stringify({ st: __plumie.cur().state, row: document.querySelector('.row[aria-current="true"] .r-state')?.textContent })`));
check('then the turn takes it in: one row', await midRun, await ev(`JSON.stringify(__plumie.cur().items.slice(-4).map(i => [i.k, i.cmd || i.text]))`));
check('not a queued message: no prompt of its tags, none waiting', await ev(`!__plumie.cur().items.some(i => i.k === 'you' && /^<bash-/.test(i.text || '')) && !(__plumie.cur().outbox || []).length`));
check('the turn goes on through it: no "Worked for" between your message and its row, and Claude replies after it', await c.until(`(() => { const p = [...document.querySelectorAll('#log .prompt:not(.bang-cmd)')].find(x => x.textContent.includes('Keep going.')); const b = [...document.querySelectorAll('#log .bang')].find(x => x.querySelector('.bang-cmd .cmd').textContent === 'echo mid'); if (!p || !b) return false;
  const between = [...document.querySelectorAll('#log .doneln')].some(d => (p.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING) && (d.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
  const its = __plumie.cur().items, i = its.findIndex(x => x.k === 'bang' && x.cmd === 'echo mid');
  return !between && its.slice(i + 1).some(x => x.k === 'claude'); })()`, 6000), await ev(`document.getElementById('log').textContent.slice(-400)`));
await idle();
await sendText('And after that.');
check('the turn after it lands', await c.until(`__plumie.cur().items.some(i => i.k === 'you' && i.text === 'And after that.') && __plumie.cur().state.status !== 'busy'`, 8000));
await sleep(300);
o = await order('echo mid', 'And after that.');
check('the mid-turn ! stays in place, once, nothing left at the end', o.before && !o.lastBang && (await rowsOf('echo mid')) === 1, JSON.stringify(o));

// a terminal for the run (R5.13, R7.1, 2026-11-26): a command that prints a prompt and waits for Enter stays where it
// ran while a message goes after it, shows in the panel as yours, opens in the shell view, and Enter in its input line
// ends it; then it moves to Past
{
  const shots = process.env.PLUMIE_SHOTS, theme = process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light';
  const keep = async (name, sel) => {
    await shot(`bang-pty-${name}.png`);
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const r = sel && await ev(`(() => { const es = [...document.querySelectorAll(${JSON.stringify(sel)})].map(e => e.getBoundingClientRect()); if (!es.length) return null; const x = Math.min(...es.map(b => b.left)), y = Math.min(...es.map(b => b.top)), r = Math.max(...es.map(b => b.right)), btm = Math.max(...es.map(b => b.bottom)); return { x: Math.max(0, x - 12), y: Math.max(0, y - 12), width: r - x + 24, height: btm - y + 24 }; })()`);
    await shotTo(c, path.join(shots, `${name}-${theme}.png`), r || undefined);
  };
  await idle();
  const cmd = 'node wait-enter.mjs';
  await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
  if ((await box()).bash) await key('Backspace', { code: 'Backspace', vk: 8 });
  await key('!', { code: 'Digit1', shift: true, vk: 49 });
  await type(cmd);
  await enter();
  const waits = await c.until(`!!__plumie.cur().bang?.running && /Press Enter/.test(__plumie.cur().bang.out) && __plumie.cur().bang.waiting === true`, 8000);
  await ev('__plumie.settled()'); // the row's render pass waits on an animation frame, which comes late under load
  check('a command that prints a prompt and goes quiet waits for input', waits, await ev(`JSON.stringify(__plumie.cur().bang)`));
  const id = await ev(`__plumie.cur().bang.id`);
  check('it runs in a terminal: isatty is true for stdin and stdout', await ev(`/isatty true true/.test(__plumie.cur().bang.out)`), await ev(`__plumie.cur().bang.out`));
  check('the CRLF of the pty and escapes are gone from its output', await ev(`!/[\\r\\x1b]/.test(__plumie.cur().bang.out)`));
  const row = async () => ev(`(() => { const b = document.querySelector('#log .bang[data-bang="${id}"]'); if (!b) return null; const o = [...b.querySelectorAll('.step-out .out')].map(x => x.textContent).join('\\n'); const st = b.querySelector('.res.rst'); return { lines: o.split('\\n').length, last: o.split('\\n').pop(), st: st?.textContent, red: st?.classList.contains('waits'), pause: !!st?.querySelector('.bars'), still: st?.querySelector('.ind')?.className.trim() === 'ind', color: st ? getComputedStyle(st).color : '', input: !!b.querySelector('input, textarea'), link: b.dataset.bg === '${id}' }; })()`);
  const w = await row();
  // 2026-12-01 (R8.2): your own command waiting for input is quiet and never makes the session need you
  check('the row: the last 3 lines, then "Waiting for input, Ns" quietly with the still shell mark, no red, no pause mark', !!w && w.lines === 3 && /Press Enter/.test(w.last) && /^Waiting for input, \d+s$/.test(w.st || '') && !w.red && !w.pause && w.still && !/^rgb\((207, 34, 46|255, 123, 114|248, 81, 73)\)$/.test(w.color), JSON.stringify(w));
  check('no input field in the row; the row is the link to its shell view', !!w && !w.input && w.link && await ev(`!document.querySelector('#log input, #log textarea, #log .bang-in')`), JSON.stringify(w));
  check('waiting is not needs you: the session reads what it would without it', await ev(`__plumie.cur().state.needsYou === null && __plumie.cur().state.light !== 'red' && !/Needs you/.test(document.querySelector('.row[aria-current="true"] .r-state')?.textContent ?? '')`), await ev(`JSON.stringify(__plumie.cur().state)`));
  check('the sidebar names it on a sub-line once its card is there: the still shell mark, ! and its command, no word, "Waiting for input" on hover (R4.2)', await c.until(`(() => { const l = document.querySelector('.row[aria-current="true"] .r-agent.input'); return !!l && !l.classList.contains('waits') && !l.querySelector('.bars') && l.querySelector('.ind')?.className.trim() === 'ind' && l.title === 'Waiting for input' && l.querySelector('.who')?.textContent === '!' && l.textContent.trim().endsWith('${cmd}') && !/waiting|waits/i.test(l.textContent); })()`, 3000), await ev(`document.querySelector('.row[aria-current="true"]').textContent`));
  check('the chat\'s background line counts it (P3.9)', await c.until(`/1 command running/.test(document.querySelector('#bgline .txt')?.textContent || '')`, 3000), await ev(`document.querySelector('#bgline')?.textContent ?? 'no line'`));
  check('its card is there at once (it waits), not red, the still shell mark, "command, waiting for input"', await c.until(`(() => { const r = document.querySelector('.rail .now [data-bg="${id}"]'); return !!r && !r.classList.contains('waits') && !r.querySelector('.bars') && r.querySelector('.ind')?.className.trim() === 'ind' && /command, waiting for input/.test(r.textContent) && r.querySelector('.who')?.textContent === '!'; })()`, 3000), await ev(`document.querySelector('.rail')?.innerHTML.slice(0, 600)`));
  check('the Main conversation card does not read Needs you, and the dock keeps the message box with no status line', await ev(`document.querySelector('.rail .main-row .w').textContent !== 'Needs you' && document.querySelector('.rail .main-row').dataset.state !== 'red' && !document.querySelector('.dock .status') && !!document.getElementById('msg')`));
  await keep('waiting', `#log .bang[data-bang="${id}"], .rail .now, .side .row[aria-current="true"]`);
  await keep('bang-row', `#log .bang[data-bang="${id}"]`);
  // a message sent after it goes below it, and the waiting row does not move in the log
  const rowTop = `(() => { const b = document.querySelector('#log .bang[data-bang="${id}"]'), l = document.getElementById('log'); return b ? Math.round(b.getBoundingClientRect().top - l.getBoundingClientRect().top + l.scrollTop) : null; })()`;
  const top0 = await ev(rowTop);
  await sendText('Sent while the helper waits.');
  check('the message lands', await c.until(`__plumie.cur().items.some(i => i.k === 'you' && i.text === 'Sent while the helper waits.')`, 8000));
  await sleep(300);
  const top1 = await ev(rowTop);
  check('the waiting row keeps its place in the log as the message lands below it', top0 != null && top1 != null && Math.abs(top1 - top0) <= 1, JSON.stringify([top0, top1]));
  o = await order(cmd, 'Sent while the helper waits.');
  check('the running row stays where it ran: the later message is below it, the log does not end with it', o.before && !o.lastBang, JSON.stringify(o));
  await ev(`document.querySelector('#log .bang[data-bang="${id}"] .bang-res').click()`);
  const opened = await c.until(`__plumie.view() === '${id}' && /Press Enter/.test((__plumie.term()?.lines || []).join('\\n')) && !!document.querySelector('[data-term-mode]')`, 5000);
  check('the row opens its shell view: its terminal, and the mode line in the box\'s place', opened, await ev(`document.getElementById('log').textContent.slice(0, 400)`));
  check('the view shows all of it, not the row\'s tail', /Open the demo page/.test(await lines()) && /step 6 of 6/.test(await lines()), await lines());
  check('its header says it waits and is yours', await ev(`/Waiting for input, \\d+s\\. Your command/.test(document.querySelector('.c-head').textContent)`), await ev(`document.querySelector('.c-head').textContent`));
  check('its live line: Waiting for input, quiet, with the still shell mark', await ev(`(() => { const l = document.querySelector('#log .liveln'); return !!l && l.dataset.state === 'grey' && /^Waiting for input/.test(l.textContent.trim()) && !l.querySelector('.bars') && l.querySelector('.ind')?.className.trim() === 'ind'; })()`));
  const band = await ev(`(() => { const b = document.querySelector('.dock [data-term-mode]'); return { mark: b.querySelector(':scope > .g').textContent, bash: b.classList.contains('bash'), say: b.querySelector('.tm-say').textContent }; })()`);
  check('the box\'s place is the ! band: typing goes to the command', band.mark === '!' && band.bash && band.say === 'Typing goes to the command, Esc and Ctrl-C too.', JSON.stringify(band));
  await clickOn(c, '.dock [data-term-mode] .tm-say');
  check('a click on the band focuses the terminal', await c.until(`__plumie.term()?.focused === true && __plumie.focused() === 'term-in'`, 2000));
  await keep('view-input', null);
  // Enter in the terminal: the helper reads it and ends
  await idle();
  const replies0 = await ev(`__plumie.cur().items.filter(i => i.k === 'claude').length`);
  await ev('__plumie.spy()');
  await enter();
  check('Enter goes to it as a terminal sends it (CR)', await c.until(`__plumie.sent('termInput').map(m => m.data).join('') === '\\r'`, 3000), JSON.stringify(await ev(`__plumie.sent('termInput')`)));
  check('the helper got its Enter and finished', await c.until(`(__plumie.cur().bangs || []).some(r => r.id === '${id}' && !r.running && r.exit === 0) && /Finished after/.test(document.getElementById('log').textContent) && /Thanks, carrying on/.test(document.getElementById('log').textContent)`, 6000), await ev(`JSON.stringify(__plumie.cur().bangs)`));
  check('the mode line goes with the run; the session no longer needs you', await c.until(`!document.querySelector('[data-term-mode]') && __plumie.cur().state.needsYou === null`, 3000), await ev(`JSON.stringify(__plumie.cur().state)`));
  check('it moves to Past, with its !', await c.until(`!!document.querySelector('.rail .past [data-bg="${id}"] .who') && !document.querySelector('.rail .now [data-bg="${id}"]')`, 9000));
  await keep('panel', `.rail`);
  await ev(`document.querySelector('[data-back]').click()`);
  check('back in the conversation, its records land once, still above the later message', await c.until(`__plumie.view() === null && __plumie.cur().items.some(i => i.k === 'bang' && i.cmd === '${cmd}' && i.sh) && document.querySelectorAll('#log .bang .bang-cmd .cmd').length > 0`, 8000));
  await sleep(300);
  o = await order(cmd, 'Sent while the helper waits.');
  check('the landed row is where it ran, once', o.before && (await rowsOf(cmd)) === 1, JSON.stringify(o));
  // R5.13, 2026-12-01: you typed into it, so it is yours: its end wakes no one, and Claude got one line for it
  check('typed into: its record is the one line for Claude, none of its output', await ev(`(() => { const it = __plumie.cur().items.find(i => i.k === 'bang' && i.cmd === '${cmd}'); return !!it && /^\\d+s$/.test(it.sh.typed || '') && it.sh.out === '' && it.sh.err === ''; })()`), await ev(`JSON.stringify(__plumie.cur().items.find(i => i.k === 'bang' && i.cmd === '${cmd}'))`));
  check('typed into: the landed row is quiet: the band and "Ended after Ns", no output lines', await ev(`(() => { const b = [...document.querySelectorAll('#log .bang')].find(x => x.querySelector('.bang-cmd .cmd').textContent === '${cmd}'); return !/Thanks, carrying on/.test(b.textContent) && !b.querySelector('.step-out .out') && /^Ended after \\d+s$/.test(b.querySelector('.res.rst').textContent) && !b.querySelector('.res.failed'); })()`), await ev(`[...document.querySelectorAll('#log .bang')].map(x => x.textContent).join(' | ')`));
  await sleep(3500); // a wake-up turn would have replied by now (the scripted turn's reply comes at once)
  check('typed into: its end starts no turn: no reply from Claude, the session never worked for it', (await ev(`__plumie.cur().items.filter(i => i.k === 'claude').length`)) === replies0 && (await ev(`__plumie.cur().state.status !== 'busy' && !__plumie.cur().state.detail?.queued`)),
    await ev(`JSON.stringify(__plumie.cur().items.slice(-3).map(i => [i.k, i.cmd || i.text]))`));
  await ev(`[...document.querySelectorAll('#log .bang .bang-cmd .cmd')].find(x => x.textContent === '${cmd}')?.click()`);
  check('a click on the command opens the shell view too', await c.until(`__plumie.view() === '${id}'`, 3000));
  await ev(`document.querySelector('[data-back]').click()`);
  await c.until(`__plumie.view() === null`, 3000);
}

// a real terminal (R7.2, 2026-11-27, the user: "It should behave more like normal terminal when waiting for stdread"):
// typing in the focused terminal reaches a `read` prompt; an Esc there reaches the program as ESC and keeps the focus;
// the pty takes the view's size and a resize reaches the program (SIGWINCH, `stty size`); colours are drawn in the
// palette of the theme shown
{
  await idle();
  const termRun = async (cmd, want) => {
    await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
    if ((await box()).bash) await key('Backspace', { code: 'Backspace', vk: 8 });
    await key('!', { code: 'Digit1', shift: true, vk: 49 });
    await type(cmd);
    await enter();
    await c.until(`!!__plumie.cur().bang?.running && __plumie.cur().bang.cmd === ${JSON.stringify(cmd)}`, 5000);
    const rid = await ev(`__plumie.cur().bang.id`);
    await ev('__plumie.settled()'); // its row is drawn before the click: the pass waits on an animation frame
    await ev(`document.querySelector('#log .bang[data-bang="${rid}"] .bang-res, #log .bang[data-bang="${rid}"] .bang-cmd')?.click()`);
    await c.until(`__plumie.view() === '${rid}' && __plumie.term()?.writable === true && new RegExp(${JSON.stringify(want)}).test((__plumie.term()?.lines || []).join('\\n'))`, 6000);
    return rid;
  };
  const back = async () => { await ev(`document.querySelector('[data-back]').click()`); await c.until(`__plumie.view() === null && !!document.getElementById('msg')`, 3000); await idle(); };
  const ended = (rid) => c.until(`(__plumie.cur().bangs || []).some(r => r.id === '${rid}' && !r.running)`, 6000);
  // a `read` prompt: what you type in the terminal reaches it, as typed
  const focusBand = async () => { await clickOn(c, '.dock [data-term-mode] .tm-say'); return c.until(`__plumie.term()?.focused === true`, 2000); };
  let rid = await termRun(`printf '\\033[1;31mName:\\033[0m '; read n; echo "hello [$n]"`, 'Name:');
  await focusBand();
  await type('demo');
  await key('Backspace', { code: 'Backspace', vk: 8 });
  await type('o');
  await enter();
  check('a read prompt gets what you type in the terminal, Backspace too', await c.until(`/hello \\[demo\\]/.test((__plumie.term()?.lines || []).join('\\n'))`, 5000), await lines());
  check('colours are drawn, not shown as escapes: "Name:" in red, no [1;31m', await ev(`(() => { const l = __plumie.term().lines.join('\\n'), s = [...document.querySelectorAll('#log .term-box .xterm-rows span')].find(x => x.textContent.includes('Name:')); return !/\\[1;31m/.test(l) && !!s && getComputedStyle(s).color; })()`) === (process.env.PLUMIE_CDP_THEME === 'dark' ? 'rgb(255, 123, 114)' : 'rgb(207, 34, 46)'),
    await ev(`(() => { const s = [...document.querySelectorAll('#log .term-box .xterm-rows span')].find(x => x.textContent.includes('Name:')); return s ? getComputedStyle(s).color + ' ' + s.className : 'no span'; })()`));
  check('the plain text for the row and Claude has no escapes', await ended(rid) && await ev(`!/\\x1b/.test(JSON.stringify(__plumie.cur().items.filter(i => i.k === 'bang').map(i => i.sh)))`));
  // the terminal's colours follow the theme: the panel's --sub behind it, red from the dark set in dark mode
  const tb = () => ev(`(() => { const s = [...document.querySelectorAll('#log .term-box .xterm-rows span')].find(x => x.textContent.includes('Name:')); const v = document.querySelector('#log .term-box .xterm-viewport') || document.querySelector('#log .term-box .xterm-screen'); return [s ? getComputedStyle(s).color : '', getComputedStyle(document.querySelector('#log .term-box')).backgroundColor, document.documentElement.dataset.theme]; })()`);
  const was = await ev(`document.documentElement.dataset.theme`);
  await ev(`document.getElementById('theme').click()`); await sleep(300);
  const flip = await tb();
  await ev(`document.getElementById('theme').click()`); await sleep(300);
  // the terminal's red and its panel, per theme (the restyle's card colours, 2026-12-02; dark plum-grey since 2026-12-04)
  const ANS = { dark: ['rgb(255, 123, 114)', 'rgb(56, 47, 54)'], light: ['rgb(207, 34, 46)', 'rgb(245, 247, 250)'] };
  check('the theme switch recolours the terminal: dark mode\'s red and panel', JSON.stringify(flip.slice(0, 2)) === JSON.stringify(ANS[flip[2]]) && flip[2] !== was, JSON.stringify(flip));
  check('and back', JSON.stringify((await tb()).slice(0, 2)) === JSON.stringify(ANS[was]), JSON.stringify(await tb()));
  await shot('bang-terminal.png');
  await back();
  // Esc: with the terminal unfocused it sends nothing; in the focused terminal it reaches the program as ESC (it
  // reads one byte, raw) and the terminal keeps the focus.
  // macOS's /usr/bin/od pads its column with spaces, GNU od (coreutils first on PATH) doesn't: any spacing.
  rid = await termRun(`stty -icanon -echo; echo ready; b=$(dd bs=1 count=1 2>/dev/null | od -An -tx1); echo "byte [$b]"; sleep 1`, 'ready'); // the sleep: the terminal still takes keys when its focus is read
  await ev(`document.activeElement.blur()`);
  await ev('__plumie.spy()');
  await esc();
  await sleep(300);
  check('an Esc with the terminal unfocused sends the program nothing', (await ev(`__plumie.sent('termInput').length`)) === 0 && !(await ev(`/byte \\[/.test((__plumie.term()?.lines || []).join('\\n'))`)));
  await focusBand();
  await esc();
  check('one Esc in the focused terminal reaches the program as ESC, the terminal keeps the focus, no question', await c.until(`/byte \\[\\s*1b\\s*\\]/.test((__plumie.term()?.lines || []).join('\\n'))`, 4000) && (await ev(`__plumie.focused()`)) === 'term-in' && !(await ev(`!!document.querySelector('.composer.asking')`)) && JSON.stringify(await ev(`__plumie.sent('termInput').map(m => m.data)`)) === JSON.stringify(['\x1b']), await lines());
  await ended(rid);
  await back();
  // the size: the pty starts at the terminal's, and a resize of the view reaches it
  rid = await termRun(`trap 'echo "size $(stty size)"' WINCH; echo "size $(stty size)"; while :; do sleep 0.05; done`, 'size \\d');
  const size = () => ev(`(() => { const t = __plumie.term(); const m = [...t.lines.join('\\n').matchAll(/size (\\d+) (\\d+)/g)].pop(); return { term: [t.rows, t.cols], pty: m ? [+m[1], +m[2]] : null }; })()`);
  await c.until(`(() => { const t = __plumie.term(); const m = [...t.lines.join('\\n').matchAll(/size (\\d+) (\\d+)/g)].pop(); return !!m && +m[1] === t.rows && +m[2] === t.cols; })()`, 4000);
  const s0 = await size();
  check('the pty has the terminal\'s size (stty size)', !!s0.pty && JSON.stringify(s0.pty) === JSON.stringify(s0.term), JSON.stringify(s0));
  const vp = await ev(`({ w: innerWidth, h: innerHeight })`);
  await c.cdp('Emulation.setDeviceMetricsOverride', { width: vp.w - 200, height: vp.h - 120, deviceScaleFactor: 1, mobile: false });
  const resized = await c.until(`(() => { const t = __plumie.term(); const m = [...t.lines.join('\\n').matchAll(/size (\\d+) (\\d+)/g)].pop(); return !!m && +m[1] === t.rows && +m[2] === t.cols && t.cols !== ${s0.term[1]}; })()`, 5000);
  check('a smaller view resizes the pty: the program gets SIGWINCH and stty size says the new size', resized, JSON.stringify(await size()));
  await c.cdp('Emulation.clearDeviceMetricsOverride');
  await focusBand();
  await key('c', { code: 'KeyC', vk: 67, ctrl: true });
  check('Ctrl-C ends it', await ended(rid));
  await back();
  // the row's Stop under the ! band stops the run (bangStop), with no question
  rid = await termRun(`echo started; sleep 31`, 'started');
  await ev('__plumie.spy()');
  await clickOn(c, '.dock [data-box="stop"]');
  check('Stop in its shell view sends bangStop for the run, asks nothing', await c.until(`__plumie.sent('bangStop').length === 1 && __plumie.sent('bangStop')[0].bg === '${rid}'`, 2000) && !(await ev(`!!document.querySelector('.composer.asking')`)), JSON.stringify(await ev(`__plumie.sent('bangStop')`)));
  check('the run ends, and the Stop goes with it', await ended(rid) && await c.until(`!document.querySelector('.dock [data-box="stop"]:not([hidden])')`, 3000), JSON.stringify(await ev('__plumie.buttons()')));
  await back();
  check('its row reads "Stopped by you after Ns"', await c.until(`/^Stopped by you after \\d+s$/.test([...document.querySelectorAll('#log .bang')].find(x => x.querySelector('.bang-cmd .cmd').textContent === 'echo started; sleep 31')?.querySelector('.res.rst')?.textContent || '')`, 6000), await ev(`[...document.querySelectorAll('#log .bang')].pop().textContent`));

  // Send to background (Plumie decision 56, 2026-12-10, the author: "I need to be able to send it to bg."): the box's
  // row has it while your command runs; a click frees the box, the command goes on as a background command (its row
  // where it ran, its card in the panel, the background line), the next `!` command runs, and its card's Stop stops it
  await idle();
  const SERVE = `echo "ready: demo"; while :; do sleep 0.2; done`;
  await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
  if ((await box()).bash) await key('Backspace', { code: 'Backspace', vk: 8 });
  await key('!', { code: 'Digit1', shift: true, vk: 49 });
  await type(SERVE);
  await enter();
  await c.until(`!!__plumie.cur().bang?.running && __plumie.cur().bang.cmd === ${JSON.stringify(SERVE)}`, 5000);
  const sid = await ev(`__plumie.cur().bang.id`);
  check('your running command: "Send to background" on the box\'s row', await c.until(`__plumie.buttons().some(b => b.k === 'bg' && b.label === 'Send to background')`, 2000), await boxButtons(c));
  await ev('__plumie.spy()');
  await clickOn(c, '.dock .c-row [data-box="bg"]');
  check('a click sends bangBackground for it, and nothing else', await c.until(`__plumie.sent('bangBackground').length === 1 && __plumie.sent('bangBackground')[0].bg === '${sid}'`, 2000) && (await ev(`__plumie.sent('background', 'bangStop').length`)) === 0, JSON.stringify(await ev(`__plumie.sent()`)));
  check('the box is free: no foreground command, the button goes', await c.until(`!__plumie.cur().bang && !__plumie.buttons().some(b => b.k === 'bg')`, 3000), JSON.stringify([await boxButtons(c), await ev(`__plumie.cur().bang`)]));
  check('it runs on in the background: its row reads "Running in the background", its last line in view', await c.until(`(() => { const b = document.querySelector('#log .bang[data-bang="${sid}"]'); return !!b && /^Running in the background, \\d+s/.test(b.querySelector('.res.rst')?.textContent || '') && /ready: demo/.test(b.querySelector('.step-out .out')?.textContent || ''); })()`, 3000),
    await ev(`document.querySelector('#log .bang[data-bang="${sid}"]')?.textContent || 'no row'`));
  check('a background command of the chat: its card in the panel, "1 command running" on the background line', await c.until(`!!document.querySelector('.rail .now [data-bg="${sid}"]') && /1 command running/.test(document.getElementById('bgline')?.textContent || '')`, 5000),
    JSON.stringify([await ev(`document.getElementById('bgline')?.textContent || ''`), await ev(`document.querySelector('.rail')?.textContent || ''`)]));
  await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
  if ((await box()).bash) await key('Backspace', { code: 'Backspace', vk: 8 });
  await key('!', { code: 'Digit1', shift: true, vk: 49 });
  await type('echo next one');
  await enter();
  check('the next ! command runs, with no toast, while the first goes on', await c.until(`__plumie.sent('bang').length === 1 && (__plumie.cur().bangs || []).some(r => r.cmd === 'echo next one' && !r.running)`, 5000)
    && await ev(`(__plumie.cur().bangs || []).some(r => r.id === '${sid}' && r.running)`), JSON.stringify(await ev(`__plumie.cur().bangs`)));
  await idle();
  await ev('__plumie.spy()');
  await ev(`document.querySelector('.rail .now [data-stop-bg="${sid}"]').click()`);
  check('its card\'s Stop stops it (bangStop): the same process ends, "Stopped by you"', await c.until(`__plumie.sent('bangStop').length === 1 && __plumie.sent('bangStop')[0].bg === '${sid}'`, 2000) && await ended(sid)
    && await c.until(`/^Stopped by you after \\d+s$/.test(document.querySelector('#log .bang[data-bang="${sid}"] .res.rst')?.textContent || '')`, 6000), await ev(`document.querySelector('#log .bang[data-bang="${sid}"]')?.textContent || 'no row'`));
  await idle();
}

// a session Plumie doesn't drive: no bash mode
await ev(`document.querySelector('.row[data-id="${N}"]').click()`);
await c.until(`__plumie.current() === '${N}' && !!__plumie.mounted()`);
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.focus(); })()`);
await key('!', { code: 'Digit1', shift: true, vk: 49 });
b = await box();
check('not driven by Plumie: ! is text, no bash mode', !b.bash && b.value === '!' && b.mark === '❯', JSON.stringify(b));
c.print(); c.close();
