// Connections (Plumie P6, P7.2, decisions 21-23; FR-CONN-01) and terminal-only commands (R5.16), on a made-up fixture
// with the scripted SDK (its MCP servers, a step that makes one fail mid-turn, and its pretend `claude mcp
// login|logout`, dev/scripted-sdk.ts). Checks: "Connections" in the chat header opens the list over the chat under
// the header, pressed, with no mark, and Close (or Esc) brings the chat back with its draft; each row's word and
// mark shape (Connected, Connecting, Needs sign-in, Not working, Off), only the buttons its state allows, all drawn
// with no hover; "Shared by this folder"; Details shows a failed one's raw error; Sign in waits for the browser with
// Cancel only, Cancel leaves no error, a second Sign in ends Connected with "Signed in" that fades; Sign out;
// Reconnect; Turn off and Turn on; a failed sign-in's one sentence on its row with Copy what happened; no "MCP" in
// the list; "How to add a connection" opens the official page; /mcp typed opens Connections, is not sent, and the Actions list has no
// mcp row; /unknowncmd works only in a terminal. A connection that fails during a turn: a line at the step naming it
// with Reconnect, Open Connections and Copy what happened, no Try again; Copy what happened copies the plain text
// (versions, the hint, the connection's state and raw error, the step's names; no chat text, no path); Open
// Connections opens the list; Reconnect turns it "<name> works again", which stays. A chat Terminal holds: its
// note and no buttons. Writes mcp-*.png (also to $PLUMIE_SHOTS when set).
// usage: node mcp.mjs make <claude-dir>   writes the fixture (run.sh does this first)
//        node mcp.mjs <url> <state-dir> <claude-dir>
import fs from 'node:fs';
import path from 'node:path';
import { records, terminal, keyTable, spySent, clickOn, fromHeadMenu, shot as shotTo } from './helpers.mjs';

const CWD = '/tmp/plumie-mcp-check/Garden party';
const D = 'c5c5c5c5-0000-4000-8000-0000000000d1'; // driven: its process runs
const M = 'c5c5c5c5-0000-4000-8000-0000000000d2'; // driven: its next turn loses the calendar
const T = 'c5c5c5c5-0000-4000-8000-0000000000e2'; // a terminal's Claude Code holds it
const ASK = 'Find a free Saturday afternoon in June for the garden party.';
const RAW = 'connection closed (code -32000)';
const { you, said } = records(CWD);

if (process.argv[2] === 'make') {
  const claude = process.argv[3];
  const dir = path.join(claude, 'projects', CWD.replace(/[^A-Za-z0-9]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${D}.jsonl`), you(D, 'd-u1', 0, 'Pull the frames from the design file.') + said(D, 'd-a1', 1, 'The docs connection needs you to sign in first.'));
  fs.writeFileSync(path.join(dir, `${M}.jsonl`), you(M, 'm-u1', 0, 'Who said yes to the party?') + said(M, 'm-a1', 1, 'Ana, Bo and Mira.'));
  fs.writeFileSync(path.join(dir, `${T}.jsonl`), you(T, 't-u1', 0, 'Tidy the notes.') + said(T, 't-a1', 1, 'Tidied.'));
  const idle = [{ after: 200, message: { type: 'result', subtype: 'success', is_error: false, result: '', num_turns: 1 } }, { message: { type: 'system', subtype: 'session_state_changed', state: 'idle' } }];
  // Claude looks in the calendar; it stops answering; the step fails; Claude answers without it
  const calendarFails = [
    { message: { type: 'system', subtype: 'session_state_changed', state: 'running' } },
    { after: 300, append: [{ type: 'assistant', message: { id: 'msg-m2', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_cal1', name: 'mcp__calendar__list_events', input: { month: 'June' } }] } }] },
    { after: 400, mcp: { name: 'calendar', status: 'failed', error: RAW } },
    { append: [{ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_cal1', is_error: true, content: `MCP error -32000: ${RAW}` }] } }] },
    { after: 300, append: [{ type: 'assistant', message: { id: 'msg-m3', role: 'assistant', content: [{ type: 'text', text: 'I couldn\'t read your calendar this time. From the guest list: Ana, Bo and Mira said yes.' }] } }] },
    ...idle,
  ];
  fs.writeFileSync(path.join(claude, 'sdk-script.json'), JSON.stringify({
    about: 'mcp.mjs: made up',
    menu: { commands: [{ name: 'compact', description: 'Clear the history but keep a summary', argumentHint: '' }, { name: 'mcp', description: 'Manage MCP servers', argumentHint: '' }], models: [] },
    mcp: {
      // a sign-in lasts long enough for the check to see it wait and press Cancel on a loaded machine: at 2.5 s
      // it finished first at a load average of 8 to 12, and the Cancel press landed on the Connected row's buttons
      loginMs: 8000, pendingMs: 2500, failLogin: ['wiki'],
      servers: [
        { name: 'calendar', status: 'connected', kind: 'http', scope: 'user' },
        { name: 'docs', status: 'needs-auth', kind: 'http', scope: 'user' },
        { name: 'portal', status: 'connected', kind: 'http', scope: 'project' },
        { name: 'localdb', status: 'failed', kind: 'stdio', scope: 'local', error: RAW },
        { name: 'search', status: 'pending', kind: 'sse', scope: 'user' },
        { name: 'wiki', status: 'disabled', kind: 'http', scope: 'user' },
      ],
    },
    sessions: {
      [D]: { start: true, state: { status: 'idle', ago: 58000 }, onSend: idle },
      [M]: { start: true, state: { status: 'idle', ago: 50000 }, onSend: calendarFails },
    },
  }));
  terminal(claude, 90007, T, CWD);
  fs.mkdirSync(CWD, { recursive: true });
  process.exit(0);
}

const { connect, sleep } = await import('./cdp.mjs');
const [url, stateDir] = process.argv.slice(2);
const theme = process.env.PLUMIE_CDP_THEME === 'dark' ? 'dark' : 'light';
// a copy in $PLUMIE_SHOTS only when set: a fixed folder was shared by every run at once, other worktrees' too
const OUT = process.env.PLUMIE_SHOTS;
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const c = await connect();
const { ev, check, until, key } = c;
const K = keyTable(key);
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 2, mobile: false });
const shot = async (name) => { const f = await shotTo(c, path.join(stateDir, `mcp-${name}.png`)); if (OUT) fs.copyFileSync(f, path.join(OUT, `${name}-${theme}.png`)); };
await c.load(`${url}#${D.slice(0, 8)}`, `__plumie.current() === '${D}' && !!__plumie.mounted() && __plumie.cur().state.driven === true`);
const type = (t) => c.cdp('Input.insertText', { text: t });
const boxValue = () => ev(`document.getElementById('msg').value`);
const panel = () => ev('__plumie.mcp()');
const row = (name) => ev(`(() => { const r = document.querySelector('#mcp-rows .cr[data-name="${name}"]'); if (!r) return null;
  return { word: r.querySelector('.wd').textContent, moving: !!r.querySelector('.g .rot'), svg: r.querySelector('.g').innerHTML.slice(0, 400), lock: !!r.querySelector('.g .lock'),
    acts: [...r.querySelectorAll('.bt .btn')].map(a => a.textContent), subs: [...r.querySelectorAll('.sub')].map(s => s.textContent), err: [...r.querySelectorAll('.sub.err')].map(s => s.textContent).join(''), raw: r.querySelector('.raw')?.textContent ?? null }; })()`);
const wordIs = (name, w, ms = 6000) => until(`document.querySelector('#mcp-rows .cr[data-name="${name}"] .wd')?.textContent === ${JSON.stringify(w)}`, ms);
const clickAct = (name, act) => clickOn(c, `#mcp-rows .cr[data-name="${name}"] .btn[data-act="${act}"]`);
const BTN = '[data-connections]'; // in the header's chat menu (decision 25), picked through fromHeadMenu

// 1. the header's button opens the list over the chat, under the header; Close brings the chat back, draft kept
await ev(`document.getElementById('msg').focus()`);
await type('a draft of mine');
check('the header\'s chat menu has "Connections", with no mark or count', await ev(`(() => { const b = document.querySelector('.c-head #head-menu ${BTN}'); return !!b && b.tagName === 'BUTTON' && b.getAttribute('role') === 'menuitem' && b.textContent === 'Connections' && !b.querySelector('.ind, svg, .badge'); })()`), await ev(`document.querySelector('.c-head .c-acts')?.innerHTML`));
const sent = await spySent(c);
check('a click opens the list', await fromHeadMenu(c, BTN) && await until(`__plumie.mcp().shown === true`), JSON.stringify(await panel()));
check('it lies over the chat under the header, which stays; the menu closed', await ev(`(() => { const l = document.getElementById('mcp-list').getBoundingClientRect(), h = document.querySelector('.c-head').getBoundingClientRect(), g = document.getElementById('log').getBoundingClientRect(), d = document.querySelector('.dock').getBoundingClientRect();
  return Math.abs(l.top - h.bottom) <= 1.5 && l.left <= g.left + 1 && l.right >= g.right - 1 && l.bottom >= d.bottom - 1 && !__plumie.head().menu; })()`), await ev(`JSON.stringify([document.getElementById('mcp-list').getBoundingClientRect(), document.querySelector('.c-head').getBoundingClientRect()])`));
check('its head: "Connections", "for this chat", Close', /^Connections\s*for this chat\s*Close$/.test(await ev(`document.querySelector('#mcp-list .cn-head').textContent.trim()`)), await ev(`document.querySelector('#mcp-list .cn-head').textContent`));
check('the list has every connection, Plumie\'s own too', await until(`__plumie.mcp().servers.map(s => s.name).join() === 'calendar,docs,localdb,plumie,portal,search,wiki'`), JSON.stringify((await panel()).servers.map((s) => s.name)));
await wordIs('localdb', 'Not working');

// 2. words, shapes and the buttons each state allows
const fig = await row('docs'), por = await row('portal'), db = await row('localdb'), srch = await row('search'), wk = await row('wiki'), cal = await row('calendar');
check('Needs sign-in: the lock, still; Sign in and Turn off; its sentence', fig.word === 'Needs sign-in' && fig.lock && !fig.moving && JSON.stringify(fig.acts) === '["Sign in","Turn off"]' && fig.subs.includes('Sign in through your browser to use it.'), JSON.stringify(fig));
check('Connected: a still ring; Sign out, Reconnect, Turn off', cal.word === 'Connected' && /circle/.test(cal.svg) && !cal.moving && JSON.stringify(cal.acts) === '["Sign out","Reconnect","Turn off"]', JSON.stringify(cal));
check('a folder\'s shared connection: "Shared by this folder"', por.word === 'Connected' && por.subs[0] === 'Shared by this folder', JSON.stringify(por));
check('Not working: a square; Reconnect, Details, Turn off; one plain sentence', db.word === 'Not working' && /rect/.test(db.svg) && !db.moving && JSON.stringify(db.acts) === '["Reconnect","Details","Turn off"]' && db.err === 'localdb stopped answering.' && db.raw === null, JSON.stringify(db));
check('Connecting: the turning mark; only Turn off', srch.word === 'Connecting' && srch.moving && JSON.stringify(srch.acts) === '["Turn off"]', JSON.stringify(srch));
check('Off: a ring with a bar, still; only Turn on', wk.word === 'Off' && /circle/.test(wk.svg) && !wk.moving && JSON.stringify(wk.acts) === '["Turn on"]', JSON.stringify(wk));
const own = await row('plumie');
check('Plumie\'s own connection: only Turn off', JSON.stringify(own.acts) === '["Turn off"]', JSON.stringify(own));
check('the shapes differ: ring, arc, lock, square, barred ring', new Set([cal.svg, srch.svg, fig.svg, db.svg, wk.svg]).size === 5);
check('Details shows the raw error, Hide details hides it', await clickAct('localdb', 'details') && await until(`document.querySelector('#mcp-rows .cr[data-name="localdb"] .raw')?.textContent === ${JSON.stringify(RAW)}`, 2000)
  && await clickAct('localdb', 'details') && await until(`!document.querySelector('#mcp-rows .cr[data-name="localdb"] .raw')`, 2000), JSON.stringify(await row('localdb')));
const drawn = await ev(`[...document.querySelectorAll('#mcp-rows .cr')].map(r => [...r.querySelectorAll('.bt .btn')].every(a => { const s = getComputedStyle(a), b = a.getBoundingClientRect(); return a.tagName === 'BUTTON' && s.visibility === 'visible' && s.opacity === '1' && s.display !== 'none' && b.width > 0 && b.height > 0; }))`);
check('every row\'s buttons are drawn, with no hover', drawn.length === 7 && drawn.every(Boolean), JSON.stringify(drawn));
check('the list never says MCP or server', !/\bMCP\b|\bserver/i.test(await ev(`document.getElementById('mcp-list').innerText`)), await ev(`document.getElementById('mcp-list').innerText`));
check('Connecting turns Connected by itself', await wordIs('search', 'Connected', 8000), JSON.stringify(await row('search')));
await shot('list');

// 3. Sign in: waiting for the browser with Cancel only; Cancel leaves no error; again: Connected, "Signed in" fades
check('a click on Sign in', await clickAct('docs', 'login'));
check('Sign in: "Waiting for the browser…", the turning mark, only Cancel', await wordIs('docs', 'Waiting for the browser…', 3000) && (await row('docs')).moving && JSON.stringify((await row('docs')).acts) === '["Cancel"]' && (await row('docs')).subs.includes('Finish signing in in your browser.'), JSON.stringify(await row('docs')));
await shot('waiting');
await clickAct('docs', 'cancel');
check('Cancel: Needs sign-in again, with no error', await wordIs('docs', 'Needs sign-in', 3000) && (await row('docs')).err === '' && (await panel()).servers.find((s) => s.name === 'docs').fail === null, JSON.stringify(await row('docs')));
await clickAct('docs', 'login');
check('Sign in again: Connected', await wordIs('docs', 'Connected', 20000), JSON.stringify(await row('docs')));
check('"Signed in" shows on the row, Sign out with it', (await row('docs')).subs.includes('Signed in') && (await row('docs')).acts.includes('Sign out'), JSON.stringify(await row('docs')));
check('"Signed in" fades', await until(`!document.querySelector('#mcp-rows .cr[data-name="docs"] .sub.okm')`, 6000), JSON.stringify(await row('docs')));

// 4. Sign out, Reconnect, Turn off, Turn on
await clickAct('docs', 'logout');
check('Sign out: Needs sign-in', await wordIs('docs', 'Needs sign-in', 4000), JSON.stringify(await row('docs')));
check('Reconnect a connection that isn\'t working: Connected', await clickAct('localdb', 'reconnect') && await wordIs('localdb', 'Connected', 4000), JSON.stringify(await row('localdb')));
check('Turn off: Off, with Turn on', await clickAct('localdb', 'disable') && await wordIs('localdb', 'Off', 4000) && JSON.stringify((await row('localdb')).acts) === '["Turn on"]', JSON.stringify(await row('localdb')));
check('Turn on: back', await clickAct('localdb', 'enable') && await until(`!['Off', 'Turning on…'].includes(document.querySelector('#mcp-rows .cr[data-name="localdb"] .wd')?.textContent)`, 4000), JSON.stringify(await row('localdb')));

// 5. a sign-in that fails: one sentence on its row, Sign in again and Copy what happened; the other rows unchanged
await clickAct('wiki', 'enable');
await wordIs('wiki', 'Needs sign-in', 4000);
await clickAct('wiki', 'login');
check('a failed sign-in: one sentence on its row', await until(`/^Couldn't sign in to wiki: Authentication failed[^.]*\\.$/.test(document.querySelector('#mcp-rows .cr[data-name="wiki"] .sub.err')?.textContent ?? '')`, 20000), JSON.stringify(await row('wiki')));
check('…with Sign in, Turn off and Copy what happened, and no error on any other row', JSON.stringify((await row('wiki')).acts) === '["Sign in","Turn off","Copy what happened"]' && (await ev(`document.querySelectorAll('#mcp-rows .sub.err').length`)) === 1, JSON.stringify(await row('wiki')));
await shot('failed-sign-in');

// 6. the official page; Close and Esc; the button again
check('"How to add a connection" opens the official page', await clickOn(c, '#mcp-list .cn-foot a') && await until(`__plumie.sent('open').some(m => m.url === 'https://code.claude.com/docs/en/mcp')`, 2000), JSON.stringify(await sent('open')));
check('Close: the chat is back, its draft kept', await clickOn(c, '#mcp-close') && await until(`__plumie.mcp().shown === false`, 2000) && (await boxValue()) === 'a draft of mine', JSON.stringify([await panel(), await boxValue()]));
await fromHeadMenu(c, BTN);
await until(`__plumie.mcp().shown === true`, 2000);
await K.j();
check('a letter does nothing while it is open', (await panel()).shown && (await boxValue()) === 'a draft of mine', await boxValue());
await K.esc();
check('Esc closes it', (await panel()).shown === false);
await fromHeadMenu(c, BTN); await until(`__plumie.mcp().shown === true`, 2000);
check('Connections again closes it', await fromHeadMenu(c, BTN) && await until(`__plumie.mcp().shown === false`, 2000));

// 7. /mcp is Connections (decision 61): no row of its own in Actions, and typed it opens Connections, never sent
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ''; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
await clickOn(c, '.dock .c-row [data-box="actions"]');
await until(`!document.getElementById('slash').hidden`, 2000);
check('the Actions list has no mcp row', !(await ev(`[...document.querySelectorAll('#slash .it .n')].some(n => /^\\/?mcp$/.test(n.textContent.trim()))`)) && (await ev(`[...document.querySelectorAll('#slash .it .n')].some(n => /compact/.test(n.textContent))`)), await ev(`document.getElementById('slash')?.textContent`));
await K.esc();
await ev(`document.getElementById('msg').focus()`);
await type('/mcp');
await K.enter();
check('/mcp typed: not sent, Connections opens, the box empty (decision 61)', await until(`__plumie.mcp().shown === true`, 2000) && (await sent('send')).length === 0 && (await boxValue()) === '', JSON.stringify([await ev(`document.getElementById('toast').textContent`), await sent('send')]));
await K.esc(); await until(`__plumie.mcp().shown === false`, 2000);

// 8. terminal-only commands (R5.16)
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = '/unknowncmd some args'; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
await K.enter();
check('/unknowncmd: a toast says it works only in a terminal', await until(`document.getElementById('toast').textContent === '/unknowncmd works only in a terminal'`, 2000), await ev(`document.getElementById('toast').textContent`));
check('/unknowncmd: not sent, the box keeps the text', (await sent('send')).length === 0 && (await boxValue()) === '/unknowncmd some args', JSON.stringify({ sent: await sent('send'), box: await boxValue() }));
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = '/Users/fixture/notes.md has the list'; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
await K.enter();
check('a path is a message, not a command', await until(`__plumie.sent('send').length === 1`, 2000), JSON.stringify(await sent('send')));
await until(`__plumie.cur().state.status !== 'working'`, 4000);
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = '/compact'; ta.dispatchEvent(new Event('input')); })()`);
check('a typed command of the chat\'s list stays text, its row in the list', (await boxValue()) === '/compact' && (await ev(`document.querySelector('#slash [aria-selected="true"] .n')?.textContent`)) === '/compact', await boxValue());
await ev(`document.getElementById('msg').focus()`);
await K.enter();
check('a command in the chat\'s list is still sent', await until(`__plumie.sent('send').length === 2 && __plumie.sent('send')[1].text.trim() === '/compact'`, 2000), JSON.stringify(await sent('send')));

// 9. a connection that fails during a turn (P7.2): the line at the step, its fix, Copy what happened, works again
await ev(`document.querySelector('.row[data-id="${M}"]').click()`);
await until(`__plumie.current() === '${M}' && !!__plumie.mounted()`, 4000);
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = ${JSON.stringify(ASK)}; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
await K.enter();
const LINE = '#log .eline[data-trouble="conn"]';
const line = () => ev(`(() => { const l = document.querySelector('${LINE}'); return l ? { text: l.querySelector('.msg').textContent.replace(/\\s+/g, ' ').trim(), acts: [...l.querySelectorAll('.acts .btn')].map(b => b.textContent), mark: l.querySelector('.g').innerHTML.slice(0, 300), raw: l.querySelector('.raw')?.textContent ?? null } : null; })()`);
check('the line at the step names the connection', await until(`document.querySelector('${LINE} .msg')?.textContent.replace(/\\s+/g, ' ').trim() === "calendar stopped working, so Claude couldn't look in it."`, 9000), JSON.stringify(await line()));
check('its buttons: Reconnect, Open Connections, Copy what happened, Details; no Try again', JSON.stringify((await line()).acts) === '["Reconnect","Open Connections","Copy what happened","Details"]', JSON.stringify(await line()));
check('it sits after the step and before Claude\'s reply', await until(`(() => { const l = document.querySelector('${LINE}'), r = [...document.querySelectorAll('#log .ln.claude')].find(x => /guest list/.test(x.textContent)), st = [...document.querySelectorAll('#log .log-inner > *')].find(x => x.dataset.key?.startsWith('run:') && /calendar/i.test(x.textContent));
  return !!l && !!r && !!st && !!(st.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(l.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING); })()`, 6000), await ev(`[...document.querySelectorAll('#log .log-inner > *')].map(x => x.dataset.key).join(' ')`));
await clickOn(c, `${LINE} [data-tr="raw"]`);
check('its Details: the raw error', await until(`document.querySelector('${LINE} .raw')?.textContent === ${JSON.stringify(RAW)}`, 2000), JSON.stringify(await line()));
await shot('turn-failed');
// the chat's row while that connection waits on a sign-in, the turn over (P8.2): "Needs you, sign-in" with the red bars
const rowWord = () => ev(`document.querySelector('.row[data-id="${M}"] .r-state')?.textContent.trim() ?? ''`);
await until(`__plumie.cur().state.light !== 'green'`, 6000);
const frame = await ev(`__plumie.mcpFrame('${M}')`);
await ev(`__plumie.inject(${JSON.stringify({ ...frame, servers: frame.servers.map(s => s.name === 'calendar' ? { ...s, status: 'needs-auth' } : s) })})`);
check('the row while calendar waits on a sign-in: "Needs you, sign-in" with the red bars', await until(`/^Needs you, sign-in, /.test(document.querySelector('.row[data-id="${M}"] .r-state')?.textContent.trim() ?? '') && !!document.querySelector('.row[data-id="${M}"] .r-side .bars')`, 4000), await rowWord());
await ev(`__plumie.inject(${JSON.stringify(frame)})`);
check('…and back to its turn\'s word once it no longer does', await until(`!/^Needs you/.test(document.querySelector('.row[data-id="${M}"] .r-state')?.textContent.trim() ?? '')`, 4000), await rowWord());
await ev(`(() => { window.__copied = []; navigator.clipboard.write = async items => { for (const it of items) window.__copied.push(await (await it.getType('text/plain')).text()); }; navigator.clipboard.writeText = async t => { window.__copied.push(t); }; return true; })()`);
await clickOn(c, `${LINE} [data-tr="copy"]`);
check('Copy what happened: "Copied" next to the button, the line stays', await until(`window.__copied.length === 1 && !!document.querySelector('${LINE} .copied')`, 4000) && !!(await line()), JSON.stringify(await ev('window.__copied')));
const copied = await ev('window.__copied[0]') || '';
check('the text: versions, the hint, the connection\'s state with its raw error, the failing step by its names', /^Plumie \S+, Claude Code \S+/.test(copied) && copied.split('\n')[1] === 'Paste this into a Claude chat and ask what went wrong.'
  && /folder "Garden party": connection calendar not working\n  raw: connection closed \(code -32000\)/.test(copied) && /folder "Garden party": step looked in calendar \(list events\), failed/.test(copied), copied);
check('…and no chat text and no path', !copied.includes('Saturday') && !copied.includes('guest list') && !copied.includes('/tmp/') && !copied.includes('June'), copied);
check('"Copied" fades', await until(`!document.querySelector('${LINE} .copied')`, 4000));
await clickOn(c, `${LINE} [data-tr="open"]`);
check('Open Connections: the list, calendar Not working', await until(`__plumie.mcp().shown && document.querySelector('#mcp-rows .cr[data-name="calendar"] .wd')?.textContent === 'Not working'`, 4000), JSON.stringify(await row('calendar')));
await clickOn(c, '#mcp-close');
await clickOn(c, `${LINE} [data-tr="reconnect"]`);
check('Reconnect: "calendar works again" with a still check, no buttons', await until(`/^calendar works again \\(reconnected at /.test(document.querySelector('${LINE} .msg')?.textContent.replace(/\\s+/g, ' ').trim() ?? '')`, 6000)
  && (await line()).acts.length === 0 && !(await line()).mark.includes('rot'), JSON.stringify(await line()));
await sleep(1500);
check('the record stays', /^calendar works again/.test((await line())?.text ?? ''), JSON.stringify(await line()));
await shot('works-again');

// 10. a chat Terminal holds: the note, its rows with no buttons
await ev(`document.querySelector('.row[data-id="${T}"]').click()`);
await until(`__plumie.current() === '${T}' && !!__plumie.mounted()`);
await fromHeadMenu(c, BTN);
check('a chat open in Terminal: the note, no buttons', await until(`__plumie.mcp().shown && document.getElementById('mcp-note').textContent === 'This chat is open in Terminal, so its connections are changed there.'`, 3000) && (await ev(`document.querySelectorAll('#mcp-rows .btn').length`)) === 0, await ev(`document.getElementById('mcp-list')?.textContent`));
await K.esc();
// Change folder (decision 61) is refused while a terminal holds the chat, as Rename is: greyed in the menu, a toast for /cd
check('its Change folder… is greyed, the tooltip says why', await ev(`(b => !!b && b.getAttribute('aria-disabled') === 'true' && /open in a terminal/.test(b.title))(document.querySelector('#head-menu [data-h="cd"]'))`), await ev(`document.querySelector('#head-menu [data-h="cd"]')?.outerHTML`));
await ev(`(() => { const ta = document.getElementById('msg'); ta.value = '/cd ~'; ta.dispatchEvent(new Event('input')); ta.focus(); })()`);
await K.enter();
check('/cd in it: refused with a toast, nothing sent, no question', await until(`/open in a terminal/.test(document.getElementById('toast').textContent)`, 2000)
  && (await sent('continueSession')).length === 0 && !(await ev('__plumie.folderList().confirm')) && !(await ev('__plumie.folderList().shown')), JSON.stringify([await ev(`document.getElementById('toast').textContent`), await ev('__plumie.folderList()')]));
await sleep(50);
c.print();
process.exit(); // the exit code print() set: 1 when a check failed
