// Retried requests (R8.2, FR-STAT-02), signed out of Claude (Plumie P1.3) and Claude Code missing (P1.2), on a
// made-up fixture with the scripted SDK (its `retry` step: the transcript's api_error record, then the api_retry
// message; a `no-claude` file in the Claude folder stands for a Mac without Claude Code, main.ts). Checks: Claude Code
// missing fills the chat card's area with "How to install Claude Code" (the official page), "Try again" and "Copy
// what happened"; once it is there, Try again brings the chats back. A server error retry reads "Retrying, attempt 4
// of 10" in the sidebar with its countdown, and the live line has the CLI's sentence and the countdown. Signed out:
// a line at the message that wasn't answered, "You're signed out of Claude, so this message wasn't answered.", with
// "How to sign in" (the official page), "Try again", "Copy what happened" and Details (the CLI's sentence); no dock
// line and no refresh command; Copy what happened says it with no chat text; Try again sends that message again
// and the draft stays in the box. Writes trouble-*.png.
// usage: node trouble.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node trouble.mjs <url> <state-dir> <claude-dir>
import fs from 'node:fs';
import path from 'node:path';
import { records, keyTable, clickOn, spySent, shot as shotTo } from './helpers.mjs';

const X = '/tmp/plumie-trouble-check/Release notes', Z = '/tmp/plumie-trouble-check/Helpers';
const A1 = 'cdcdcdcd-0000-4000-8000-0000000000a1', A3 = 'cdcdcdcd-0000-4000-8000-0000000000a3', R1 = 'cdcdcdcd-0000-4000-8000-0000000000c1';
const EXPIRED = 'The security token included in the request is expired';
const running = (ago = 0) => ({ ago, message: { type: 'system', subtype: 'session_state_changed', state: 'running' } });
const expired = (attempt) => ({ retry: { attempt, max: 10, delayMs: 3000, status: 403, error: 'unknown', text: EXPIRED } });

if (process.argv[2] === 'make') {
  const claude = process.argv[3];
  const write = (cwd, sid, ask, answer) => {
    const { you, said } = records(cwd);
    const dir = path.join(claude, 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${sid}.jsonl`), you(sid, `${sid}-u1`, 0, ask) + said(sid, `${sid}-a1`, 1, answer));
  };
  write(X, A1, 'Draft the release notes.', 'Reading the changelog.');
  write(Z, A3, 'Rename the helper.', 'Done.');
  write(Z, R1, 'Summarise the meeting notes.', 'On it.');
  fs.writeFileSync(path.join(claude, 'sdk-script.json'), JSON.stringify({
    about: 'trouble.mjs: made up',
    sessions: {
      [A1]: { start: true, steps: [running(20000), expired(4)] },
      [A3]: { start: true, state: { status: 'idle', ago: 60000 }, onSend: [running(), expired(1)] },
      [R1]: { start: true, steps: [running(8000), { retry: { attempt: 4, max: 10, delayMs: 600000, status: 503, error: 'server_error', text: 'Service Unavailable' } }] },
    },
  }));
  for (const d of [X, Z]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(claude, 'no-claude'), ''); // Claude Code isn't there yet
  process.exit(0);
}

const { connect } = await import('./cdp.mjs');
const [url, stateDir, claudeDir] = process.argv.slice(2);
const theme = process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light';
const c = await connect();
const { ev, check, until, key } = c;
const K = keyTable(key);
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false });
const shot = (name) => shotTo(c, path.join(stateDir, `trouble-${name}-${theme}.png`));
await c.load(url, `document.querySelectorAll('#groups .row').length >= 3`);
// a chat's state word, the backend's (status.ts); its row says it in Plumie's words (Trying again, Needs you, P8.2)
const word = (sid) => ev(`__plumie.data().find(s => s.id === '${sid}')?.state.word ?? ''`);
const pick = async (sid) => { await ev(`document.querySelector('.row[data-id="${sid}"]').click()`); return until(`__plumie.current() === '${sid}' && !!__plumie.mounted()`, 4000); };
const live = () => ev(`document.querySelector('.liveln')?.textContent.replace(/\\s+/g, ' ').trim() ?? ''`);
const sent = await spySent(c);
await ev(`(() => { window.__copied = []; navigator.clipboard.write = async items => { for (const it of items) window.__copied.push(await (await it.getType('text/plain')).text()); }; navigator.clipboard.writeText = async t => { window.__copied.push(t); }; return true; })()`);

// 0. Claude Code missing: the chat card's whole area says so, with the official page, Try again, Copy what happened
const MISS = '#claude-missing';
check('missing: the chat card\'s area says Claude Code isn\'t installed', await until(`!!document.querySelector('${MISS}') && /^Plumie works through Claude Code, which isn't installed on this Mac\\.$/.test(document.querySelector('${MISS} h2').textContent)`, 4000), await ev(`document.querySelector('${MISS}')?.textContent ?? 'none'`));
check('missing: it covers the conversation card', await ev(`(() => { const m = document.querySelector('${MISS}').getBoundingClientRect(), v = document.getElementById('conv').getBoundingClientRect(); return m.left <= v.left + 1 && m.right >= v.right - 1 && m.top <= v.top + 1 && m.bottom >= v.bottom - 1; })()`));
check('missing: its buttons', JSON.stringify(await ev(`[...document.querySelectorAll('${MISS} .acts .btn')].map(b => b.textContent)`)) === '["How to install Claude Code","Try again","Copy what happened"]', JSON.stringify(await ev(`[...document.querySelectorAll('${MISS} .acts .btn')].map(b => b.textContent)`)));
check('missing: New chat is greyed, its reason drawn under it', await ev(`document.getElementById('new').disabled && !document.getElementById('new-why').hidden && document.getElementById('new-why').textContent === "New chat needs Claude Code, which isn't installed on this Mac."`),
  await ev(`document.getElementById('new-why').textContent`));
await shot('missing');
check('missing: "How to install Claude Code" opens the official page', await clickOn(c, `${MISS} a.btn`) && await until(`__plumie.sent('open').some(m => m.url === 'https://code.claude.com/docs/en/setup')`, 2000), JSON.stringify(await sent('open')));
await clickOn(c, `${MISS} [data-tr="copy"]`);
check('missing: Copy what happened says Claude Code is not found', await until(`window.__copied.length === 1`, 4000) && /^Plumie \S+, Claude Code not found/.test(await ev('window.__copied[0]')), JSON.stringify(await ev('window.__copied')));
await clickOn(c, `${MISS} [data-tr="check"]`);
check('missing: Try again while it is still missing: the screen stays', await until(`document.querySelector('${MISS} [data-tr="check"]')?.disabled === false`, 3000) && !!(await ev(`document.querySelector('${MISS}')`)));
fs.unlinkSync(path.join(claudeDir, 'no-claude'));
await clickOn(c, `${MISS} [data-tr="check"]`);
check('missing: once it is there, Try again brings the chats back', await until(`!document.querySelector('${MISS}') && __plumie.trouble().claude === true`, 3000));
check('found: New chat works again, its reason gone', await ev(`!document.getElementById('new').disabled && document.getElementById('new-why').hidden`));

// 1. a retry that isn't about the sign-in: the attempt in the sidebar, the CLI's sentence and the countdown in the live line
check('retry: the attempt in the state, the row says it in Plumie\'s words with the countdown', await until(`/^Retrying, attempt 4 of 10$/.test(__plumie.data().find(s => s.id === '${R1}')?.state.word ?? '') && /^Trying again \\(4 of 10\\) (in \\d+s|now)$/.test(document.querySelector('.row[data-id="${R1}"] .r-state')?.textContent.trim() ?? '')`, 6000), JSON.stringify(await word(R1)));
await pick(R1);
await until(`!!document.querySelector('.liveln')`, 4000);
// the CLI's sentence comes with the transcript's api_error record, which may be read after the api_retry message:
// until then the line has the sentence worded from the documented fields (status.ts retrySentence)
const sentenced = await until(`/Trying again \\(4 of 10\\) in \\d+s · Service Unavailable/.test(document.querySelector('.liveln')?.textContent.replace(/\\s+/g, ' ') ?? '')`, 4000);
check('retry: live line has "Trying again (4 of 10)", the countdown and the sentence (P7.5)', sentenced, JSON.stringify(await live()));
check('retry: the amber dashes turning backwards on the row and the live line (R8.2)', await ev(`!!document.querySelector('.row[data-id="${R1}"] .r-side .rl') && !!document.querySelector('#log .liveln .rl')`));
await shot('retry');

// 2. signed out: the line at the message that wasn't answered; no dock line, no refresh command
const LINE = '#log .eline[data-trouble="signedout"]';
check('signed out: the row says "Signed out"', await until(`/^Needs you, sign-in expired$/.test(__plumie.data().find(s => s.id === '${A1}')?.state.word ?? '') && /^Signed out, /.test(document.querySelector('.row[data-id="${A1}"] .r-state')?.textContent.trim() ?? '')`, 6000), JSON.stringify(await word(A1)));
check('signed out: the red pause mark', await ev(`!!document.querySelector('.row[data-id="${A1}"] .r-side .bars')`));
await pick(A1);
check('signed out: the line in the chat', await until(`document.querySelector('${LINE} .msg')?.textContent.trim() === "You're signed out of Claude, so this message wasn't answered."`, 4000), await ev(`document.getElementById('log').textContent.slice(-300)`));
check('signed out: its buttons', JSON.stringify(await ev(`[...document.querySelectorAll('${LINE} .acts .btn')].map(b => b.textContent)`)) === '["How to sign in","Try again","Copy what happened","Details"]', JSON.stringify(await ev(`[...document.querySelectorAll('${LINE} .acts .btn')].map(b => b.textContent)`)));
check('signed out: it comes after the message', await ev(`(() => { const p = [...document.querySelectorAll('#log .prompt')].pop(), l = document.querySelector('${LINE}'); return !!p && /Draft the release notes/.test(p.textContent) && !!(p.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING); })()`));
check('signed out: no dock line, no refresh command', await ev(`!document.querySelector('.dock .status') && !/refresh/i.test(document.getElementById('conv').innerText)`), await ev(`document.querySelector('.dock')?.innerText`));
await clickOn(c, `${LINE} [data-tr="raw"]`);
check('signed out: Details shows the CLI\'s sentence', await until(`(document.querySelector('${LINE} .raw')?.textContent ?? '').includes(${JSON.stringify(EXPIRED)})`, 2000), await ev(`document.querySelector('${LINE}')?.textContent`));
await shot('signed-out');
check('signed out: "How to sign in" opens the official page', await clickOn(c, `${LINE} a.btn`) && await until(`__plumie.sent('open').some(m => m.url === 'https://code.claude.com/docs/en/authentication')`, 2000), JSON.stringify(await sent('open')));
await clickOn(c, `${LINE} [data-tr="copy"]`);
check('signed out: Copy what happened, "Copied" fades, the line stays', await until(`window.__copied.length === 2 && !!document.querySelector('${LINE} .copied')`, 4000) && await until(`!document.querySelector('${LINE} .copied')`, 4000) && await ev(`!!document.querySelector('${LINE}')`), JSON.stringify(await ev('window.__copied')));
const text = await ev('window.__copied[1]') || '';
check('signed out: the text names it, with no chat text', /folder "Release notes": message not answered, signed out of Claude/.test(text) && !text.includes('Draft the release') && !text.includes('/tmp/'), text);

// 3. Try again sends the message that wasn't answered; the draft stays
await pick(A3);
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = 'Rename it again.'; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
await K.enter();
check('try again: a send that is signed out gets the line', await until(`!!document.querySelector('${LINE}')`, 6000), JSON.stringify(await word(A3)));
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = 'my next thought'; ta.dispatchEvent(new Event('input')); })()`);
await ev('__plumie.spy()');
await clickOn(c, `${LINE} [data-tr="again"]`);
check('try again: the same message goes again', await until(`__plumie.sent('send').length === 1 && __plumie.sent('send')[0].text === 'Rename it again.'`, 3000), JSON.stringify(await ev(`__plumie.sent('send')`)));
check('try again: the draft stays in the box', (await ev(`document.getElementById('msg').value`)) === 'my next thought');
c.print();
c.close();
