// Keys without modes (Plumie P3, "Standard Mac keys") with real key and mouse events (CDP Input), on the scripted SDK:
// typing always goes to the message box, no single letter does anything, Esc closes the nearest thing and only then
// stops Claude, ⌘⇧[ ] switch sessions, and every card choice is a click (P4.2, P4.3).
// usage: run.sh keys (or node keys.mjs <url> <state-dir>)
import { connect, sleep } from './cdp.mjs';
import { keyTable, clickOn, boxButtons, enterKey } from './helpers.mjs';
const [url] = process.argv.slice(2);
const c = await connect();
const { ev, check, key } = c;
await c.load(url);
await ev('__plumie.spy()');
const K = keyTable(key);
const shownId = () => ev('__plumie.current()?.[0]');
const focused = () => ev('__plumie.focused()');
const box = () => ev('document.getElementById("msg")?.value');
const clear = () => ev(`(() => { const t = document.getElementById('msg'); if (t) { t.value = ''; t.dispatchEvent(new Event('input')); } })()`);
const order = await ev(`[...document.querySelectorAll('#groups .row')].map(r => r.dataset.id[0]).join('')`);
const go = async (p) => { await ev(`document.querySelector('.row[data-id^="${p}"]').click()`); await ev('document.activeElement.blur()'); await sleep(300); };

// no modes: no mode on the page, and the box always at full strength; while it has the focus it is the band being written
await go(order[0]);
check('no keyboard modes: no mode on the page or in the test API', !(await ev('"mode" in document.body.dataset')) && (await ev('typeof __plumie.mode')) === 'undefined');
const BOX = `(() => { const b = document.querySelector('.dock .composer'), st = getComputedStyle(b), i = document.createElement('i'), cs = getComputedStyle(document.documentElement);
  const col = v => { i.style.color = cs.getPropertyValue(v); document.body.append(i); const r = getComputedStyle(i).color; i.remove(); return r; };
  return { bg: st.backgroundColor, band: col('--band'), edge: st.borderLeftColor, edgeW: st.borderLeftWidth, link: col('--link'), line: st.borderTopWidth,
    g: getComputedStyle(b.querySelector(':scope > .g')).opacity, ta: getComputedStyle(b.querySelector('textarea')).opacity }; })()`;
const n0 = await ev(BOX);
check('unfocused: ❯ and text at full strength, the 1px line, no fill, no edge', n0.g === '1' && n0.ta === '1' && n0.line === '1px' && n0.bg === 'rgba(0, 0, 0, 0)' && n0.edge === 'rgba(0, 0, 0, 0)', JSON.stringify(n0));
// a letter with nothing focused goes to the box: the box takes the focus and the letter
await K.z();
check('a letter with nothing focused types in the box', (await focused()) === 'msg' && (await box()) === 'z', JSON.stringify([await focused(), await box()]));
const i0 = await ev(BOX);
check('focused: the box is a band being written: the band\'s fill, the blue left edge, full strength', i0.g === '1' && i0.ta === '1' && i0.bg === i0.band && i0.edge === i0.link && i0.edgeW !== '0px', JSON.stringify(i0));
await K.x();
check('more letters type on', (await box()) === 'zx');
// the old single-letter keys type, from the box or with nothing focused
for (const k of ['i', 'a', 'j', 'k', 'g', 'G', 'n', 'o', 'b', 'f', 'J']) { await ev('document.activeElement.blur()'); await K[k](); }
check('i a j k g G n o b f J type in the box and do nothing else', (await box()) === 'zxiajkgGnobfJ' && (await shownId()) === order[0] && (await ev('__plumie.view()')) === null
  && !(await ev('!!document.querySelector(".composer.asking")')) && !(await ev('document.getElementById("open-list")?.hidden === false')) && !(await ev('document.getElementById("folder-list")?.hidden === false')), await box());
await clear();
// `/` typed first opens the box's list (from R5.14), and Esc closes it with the slash kept
await K.slash();
check('/ types a slash and opens the list', (await box()) === '/' && !(await ev('document.getElementById("slash").hidden')));
await K.esc();
check('Esc closes it, the slash stays', (await box()) === '/' && (await ev('document.getElementById("slash").hidden')));
await clear();
// Esc closes the nearest open thing: the Actions list, then the find bar; with nothing open and no turn it does nothing
await K.cmdF(); await c.until(`document.activeElement?.id === 'tf-q'`);
check('⌘F opens find', (await focused()) === 'tf-q');
await clickOn(c, '.dock .c-row [data-box="actions"]'); await c.until(`!document.getElementById('slash').hidden`);
check('Actions opens its list over it, the box focused', (await focused()) === 'msg' && (await ev('__plumie.find().shown')), await focused());
await K.esc();
check('Esc: the Actions list closes first, its slash goes, the find bar stays', (await ev('document.getElementById("slash").hidden')) && (await box()) === '' && (await ev('__plumie.find().shown')));
await K.esc();
check('Esc again: the find bar closes', !(await ev('__plumie.find().shown')));
await K.esc();
check('Esc with nothing open on an idle session asks nothing and sends nothing', !(await ev('!!document.querySelector(".composer.asking")')) && (await ev(`__plumie.sent('interrupt').length`)) === 0);

// ⌘⇧[ ] in sidebar order, wrapping, from the box too; Ctrl+J/K are no longer Plumie's
await ev('document.activeElement.blur()');
await K.next(); check('⌘⇧]: next', (await shownId()) === order[1], await shownId());
await K.prev(); check('⌘⇧[: previous', (await shownId()) === order[0]);
await K.prev(); check('⌘⇧[ wraps to the last', (await shownId()) === order[order.length - 1]);
await K.next(); check('⌘⇧] wraps to the first', (await shownId()) === order[0]);
await ev('document.getElementById("msg").focus()');
await K.next(); check('⌘⇧] from the box: the next session, its box focused', (await shownId()) === order[1] && (await focused()) === 'msg', JSON.stringify([await shownId(), await focused()]));
await K.prev();
await K.ctrlJ(); await K.ctrlK();
check('Ctrl+J and Ctrl+K switch nothing', (await shownId()) === order[0]);

// no letter scrolls the transcript
await c.cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 420, deviceScaleFactor: 1, mobile: false });
const idle = await ev(`__plumie.data().find(s => !__plumie.pending(s.id).length && s.state.status === 'idle')?.id[0]`);
await go(idle);
await clear();
await ev(`document.getElementById('log').scrollTop = 0`);
const h = await ev(`(() => { const l = document.getElementById('log'); return l.scrollHeight - l.clientHeight; })()`);
check('the transcript scrolls (fixture long enough)', h > 100, String(h));
await ev('document.activeElement.blur()'); await K.j(); await K.G(); await sleep(100);
check('j and G type, the transcript stays at the top', (await ev(`document.getElementById('log').scrollTop`)) === 0 && (await box()) === 'jG', JSON.stringify([await ev(`document.getElementById('log').scrollTop`), await box()]));
await clear();

// a question card (P4.2, P4.3): it never takes the box's focus, a row picks on one click, "Something else…" opens its
// field focused on one click, Esc leaves it, Enter in it saves the answer, "Add a note" opens a note's field
const q = await ev(`__plumie.data().find(s => __plumie.pending(s.id)[0]?.kind === 'question')?.id[0]`);
await go(q);
await clear();
await K.y();
check('card: typing with a card up goes to the box', (await focused()) === 'msg' && (await box()) === 'y' && !(await ev('document.getElementById("qa-own")')));
await clear();
check('card: no key hints, no cursor mark', (await ev(`!document.querySelector('.qa-card kbd') && !document.querySelector('.qa-card .o.focus')`)));
const other = '.qa-card .acc-open .o.other';
check('card: the last row reads "Something else…" with no "Press i"', (await ev(`document.querySelector('${other} .l').textContent`)) === 'Something else…' && !(await ev(`/Press i/.test(document.querySelector('.qa-card').textContent)`)));
await clickOn(c, other); await sleep(50);
check('card: one click on "Something else…" opens its field, focused (P4.3)', (await focused()) === 'qa-own', await focused());
await K.esc();
check('card: Esc leaves the field, asks nothing, sends nothing', (await focused()) !== 'qa-own' && !(await ev('!!document.querySelector(".composer.asking")')) && (await ev(`__plumie.sent('interrupt').length`)) === 0 && (await ev(`__plumie.sent('answer').length`)) === 0);
const qi0 = await ev('__plumie.card().qi'), sentQ = (await ev(`__plumie.sent('answer')`)).length, nQ = await ev(`document.querySelectorAll('.qa-card .acc-open, .qa-card .acc[data-line]').length`);
await clickOn(c, '#qa-own'); await sleep(50);
await c.cdp('Input.insertText', { text: 'my own answer' });
check('card: what the field holds is the answer as typed, with no save step', (await ev(`__plumie.card().own[${qi0}]`)) === 'my own answer');
await K.enter(); await sleep(100);
check('card: Enter in the field does the button beside it (Next, or Send once all are answered), the Enter prevented',
  (await ev(`__plumie.sent('answer')`)).length > sentQ || (nQ > 1 && (await ev('__plumie.card()?.qi')) === qi0 + 1), JSON.stringify(await ev('__plumie.card()')));
if ((await ev(`__plumie.sent('answer')`)).length === sentQ) {
  // the next question: a click on a row picks it, and "Add a note" under the options opens a note's field
  const qi1 = await ev('__plumie.card().qi');
  await clickOn(c, '.qa-card .acc-open .o[data-oi="0"]'); await sleep(50);
  check('card: a click on a row picks it, the question stays', (await ev(`(__plumie.card().picks[${qi1}] || []).length`)) === 1 && (await ev('__plumie.card().qi')) === qi1);
  check('card: once something is picked, "Add a note" sits under the options', await ev(`document.getElementById('qa-add-note')?.textContent === 'Add a note'`));
  await clickOn(c, '#qa-add-note'); await sleep(50);
  check('card: "Add a note" opens the note\'s field, focused', (await focused()) === 'qa-note');
  await c.cdp('Input.insertText', { text: 'a note' }); await K.esc(); await sleep(50);
  check('card: the note is kept as typed; Esc leaves its field', (await ev(`__plumie.card().notes[${qi1}]`)) === 'a note' && (await focused()) !== 'qa-note');
}
// a card that appears never takes the focus from the box, and keeps the draft
const perm = await ev(`__plumie.data().find(s => __plumie.pending(s.id)[0]?.kind === 'permission')?.id`);
await go(perm.slice(0, 8));
const req = (await ev(`__plumie.pending('${perm}')`))[0];
await clear();
await clickOn(c, '#msg'); await c.cdp('Input.insertText', { text: 'half a thought' });
await ev(`__plumie.inject({ t: 'pending', sid: '${perm}', request: { ...${JSON.stringify(req)}, id: 'focus-keep-1' } })`); await sleep(200);
check('a new card leaves the focus in the box, the draft kept', (await focused()) === 'msg' && (await box()) === 'half a thought');
await clear();
await ev(`__plumie.inject({ t: 'pending', sid: '${perm}', cleared: 'focus-keep-1' })`); await sleep(150);

// busy: Stop sits beside Send; Esc in the box stops at once, no question
const busy = await ev(`__plumie.data().find(s => s.state.status === 'busy' && !__plumie.pending(s.id).length)?.id[0]`);
await go(busy);
await clear();
check('busy: the box row has Actions, Stop and Send', /^actions,/.test(await boxButtons(c)) && /stop,send$/.test(await boxButtons(c)), await boxButtons(c));
// the turn stays busy on the page until the backend says otherwise: a held session frame keeps Stop up for the second way
const frame = await ev(`(() => { const s = __plumie.cur(); return { t: 'session', id: s.id, state: s.state }; })()`);
// the chat's menu open during a turn: Esc closes the menu, nearest first, and Claude goes on
const intMenu = (await ev(`__plumie.sent('interrupt')`)).length;
await clickOn(c, '.c-head [data-head-menu]'); await c.until(`__plumie.head().menu`);
await K.esc();
check('busy: Esc with the chat\'s menu open closes the menu and stops nothing', await c.until(`!__plumie.head().menu`, 1000)
  && (await ev(`__plumie.sent('interrupt')`)).length === intMenu && (await ev(`__plumie.cur().state.status`)) === 'busy', JSON.stringify(await ev('__plumie.head()')));
await ev('document.getElementById("msg").focus()');
const int0 = (await ev(`__plumie.sent('interrupt')`)).length;
await K.esc();
check('busy: one Esc stops Claude at once, with no question', (await ev(`__plumie.sent('interrupt')`)).length === int0 + 1 && !(await ev('!!document.querySelector(".composer.asking")')));
await c.until(`__plumie.cur().state.light !== 'green'`, 3000); await sleep(300); // the backend's own frames after the stop come first
await ev(`__plumie.inject(${JSON.stringify(frame)})`);
await c.until(`!!document.querySelector('.dock .c-row [data-box="stop"]:not([hidden])')`, 2000);
await clickOn(c, '.dock .c-row [data-box="stop"]');
check('busy: a click on Stop stops Claude too', (await ev(`__plumie.sent('interrupt')`)).length === int0 + 2, await boxButtons(c));
await ev('document.activeElement.blur()'); await K.x(); await K.x();
check('busy: x, x types and closes nothing', (await box()) === 'xx' && !(await ev(`__plumie.sent('close').length`)) && !(await ev('!!document.querySelector(".composer.asking")')));
await clear();

// Open chat: its keys come first; letters and ⌘⇧] type into its search or leave the chat
await ev(`document.getElementById('past-chats').click()`); await sleep(400);
const before = await shownId();
await K.J(); await K.next(); await K.j();
check('Open chat: J, ⌘⇧] and j leave the chat', (await shownId()) === before && (await ev('document.getElementById("past-view")?.hidden === false')));
check('Open chat: J and j typed into the search', (await ev('document.getElementById("pc-q").value')) === 'Jj');
await K.esc();
check('Open chat: Esc closes it', !(await ev('document.getElementById("past-view")?.hidden === false')));
check('Esc that closed Open chat asked nothing', !(await ev('!!document.querySelector(".composer.asking")')));

// An open the backend refuses clears what the page waits for, so a later frame of that id doesn't switch the view
const GONE = 'c0ffee00-0000-4000-8000-00000000b3b3';
await ev(`document.getElementById('past-chats').click()`); await sleep(400);
const was = await ev('__plumie.current()');
await ev(`__plumie.inject({ t: 'recent', filter: '', sessions: [{ id: '${GONE}', title: 'Gone since', cwd: '/tmp', lastModified: Date.now() }] })`);
await K.enter();
check('Open list: a session the backend can\'t open says why', await c.until(`__plumie.acting() === 0 && /no longer in the Open list/.test(document.getElementById('toast').textContent)`), await ev(`document.getElementById('toast').textContent`));
await ev(`__plumie.inject({ t: 'session', id: '${GONE}', title: 'Gone since', cwd: '/tmp' })`); await sleep(100);
check('a frame of that id later does not switch the view', (await ev('__plumie.current()')) === was);
await ev(`__plumie.inject({ t: 'removed', id: '${GONE}' })`);

// permission and plan cards (P4.2, P4.4, P4.5): each button acts on one click; "Don't allow" opens its optional
// reason, Enter in it refuses, Esc does Back; "Ask for changes" opens its field, Esc does Back. An Enter the page
// acts on is preventDefault'ed, else WKWebView hands it to AppKit, which beeps
await ev(`window.addEventListener('keydown', e => { if (e.key === 'Enter') window.__enterKept = e.defaultPrevented; })`);
const kept = () => ev('window.__enterKept === true');
const answers = async () => (await ev(`__plumie.sent('answer')`)).map(m => m.answer.choice);
const cardUp = () => ev('!!document.querySelector(".qa-card")');
await go(perm.slice(0, 8));
const sent0 = (await answers()).length;
check('permission: no "Press i", no key hints', !(await ev(`/Press i/.test(document.querySelector('.qa-card').textContent) || !!document.querySelector('.qa-card kbd')`)));
await clickOn(c, '#qa-chat');
check('permission: one click on Allow for this chat sends it', await c.until(`__plumie.sent('answer').length === ${sent0 + 1}`) && (await answers())[sent0] === 'session', JSON.stringify(await answers()));
check('permission: the answered card goes', await c.until(`!__plumie.pending('${perm}').length`));
// its answer stays as one quiet line with a check mark (2026-12-17), folded; Enter on it opens the request
const permLines = () => ev(`[...document.querySelectorAll('#log .ansln')].map(l => (l.querySelector(':scope > .g .chk') ? '✓ ' : '✕ ') + l.querySelector('summary .dim').textContent)`);
check('permission: the log keeps one line, "✓ Allowed for this chat: …"', await c.until(`document.querySelectorAll('#log .ansln').length === 1`, 3000) && /^✓ Allowed for this chat: ./.test((await permLines())[0]) && !(await ev(`!!document.querySelector('#log .ans-card.permission')`)), JSON.stringify(await permLines()));
await ev(`document.querySelector('#log .ansln summary').focus()`); await enterKey(c);
check('permission: Enter on the line opens the request, Enter again folds it', await c.until(`document.querySelector('#log .ansln details').open`, 1000) && !!(await ev(`document.querySelector('#log .ansln .perm-req .lead')?.textContent`))
  && (await enterKey(c), await c.until(`!document.querySelector('#log .ansln details').open`, 1000)));
await ev('document.activeElement.blur()');
// each its own step (toolUseId): a step answered here stays answered, its card in the log (decision 48)
const again = async (id) => { await ev(`__plumie.inject({ t: 'pending', sid: '${perm}', request: { ...${JSON.stringify(req)}, id: '${id}', toolUseId: 'toolu_${id}' } })`); await sleep(100); };
/* a request handed to the page alone: the backend refuses its answer, and once it goes the card says Claude stopped (P4.11); Close */
const drop = async (id) => { await c.until('__plumie.acting() === 0', 3000); await ev(`__plumie.inject({ t: 'pending', sid: '${perm}', cleared: '${id}' })`); await sleep(100); await clickOn(c, '#qa-close'); await sleep(50); };
await again('req-permission-again');
await clickOn(c, '#qa-once');
check('permission: one click on Allow once sends it', await c.until(`__plumie.sent('answer').length === ${sent0 + 2}`) && (await answers())[sent0 + 1] === 'once', JSON.stringify(await answers()));
await drop('req-permission-again');
await again('req-permission-deny');
await clickOn(c, '#qa-deny'); await sleep(50);
check('permission: Don\'t allow opens its reason, focused', (await focused()) === 'qa-reason');
const int1 = await ev(`__plumie.sent('interrupt').length`);
await K.esc();
check('permission: Esc in the reason does Back, nothing sent, nothing stopped', !(await ev('document.getElementById("qa-reason")')) && (await answers()).length === sent0 + 2 && (await ev(`__plumie.sent('interrupt').length`)) === int1);
await clickOn(c, '#qa-deny'); await clickOn(c, '#qa-deny-send');
const denied = () => ev(`__plumie.sent('answer').at(-1).answer`);
check('permission: Don\'t allow with the reason empty refuses with none', await c.until(`__plumie.sent('answer').length === ${sent0 + 3}`) && JSON.stringify(await denied()) === '{"choice":"deny","text":""}', JSON.stringify(await denied()));
await drop('req-permission-deny');
await again('req-permission-reason');
await clickOn(c, '#qa-deny'); await sleep(50);
await c.cdp('Input.insertText', { text: 'not yet' }); await K.enter();
check('permission: Enter in the reason refuses with it, the Enter prevented', await kept() && await c.until(`__plumie.sent('answer').length === ${sent0 + 4}`) && JSON.stringify(await denied()) === '{"choice":"deny","text":"not yet"}', JSON.stringify(await denied()));
await drop('req-permission-reason');
check('permission: answers that never reached Claude leave no line', (await permLines()).length === 1, JSON.stringify(await permLines()));
const plan = await ev(`__plumie.data().find(s => __plumie.pending(s.id)[0]?.kind === 'plan')?.id`);
await go(plan.slice(0, 8));
check('plan: the card is up with Ask for changes and Approve', await cardUp() && !!(await ev('document.getElementById("qa-approve")')));
await clickOn(c, '#qa-changes'); await sleep(50);
check('plan: one click on "Ask for changes" opens its field, focused', (await focused()) === 'qa-change');
await K.esc();
check('plan: Esc does Back, nothing sent', !(await ev('document.getElementById("qa-change")')) && (await answers()).length === sent0 + 4);
await clickOn(c, '#qa-approve');
check('plan: one click on Approve sends it', await c.until(`__plumie.sent('answer').length === ${sent0 + 5}`) && (await answers())[sent0 + 4] === 'approve', JSON.stringify(await answers()));

// hidden sessions are skipped: drop one from the store as a close would
const hide = order[1];
await go(order[0]);
await ev(`__plumie.inject({ t: 'removed', id: __plumie.data().find(s => s.id[0] === '${hide}').id })`);
await K.next();
check('⌘⇧] skips a session no longer shown', (await shownId()) === order[2], await shownId());

// a subagent view has no box: a letter types nowhere and is taken (no beep); J doesn't step views
const withAgents = await ev(`__plumie.data().find(s => (s.agents || []).length >= 2)?.id`);
if (withAgents) {
  await go(withAgents.slice(0, 8));
  await ev(`document.querySelector('.rail [data-agent]').click()`); await sleep(200);
  const v = await ev('__plumie.view()');
  await ev(`window.addEventListener('keydown', e => { if (e.key === 'q') window.__qKept = e.defaultPrevented; })`);
  await ev('document.activeElement.blur()'); await K.q(); await K.J();
  check('a subagent view: no box, a letter is taken and does nothing, J steps nothing', v !== null && !(await ev('document.getElementById("msg")')) && (await ev('window.__qKept === true')) && (await ev('__plumie.view()')) === v);
  await ev('document.querySelector("[data-back-main]").click()'); await sleep(200);
  await clear();
  await ev('document.activeElement.blur()'); await K.J(); await sleep(100);
  check('Main conversation: J types, the view stays', (await ev('__plumie.view()')) === null && (await box()) === 'J');
  await clear();
} else check('a fixture session with two or more subagents exists', false);
c.print(); c.close();
