/* Test API: window.__plumie, the one surface the page checks read besides the DOM (docs/Page checks.md).
   Getters return copies, so a check cannot change the page through them; inject() hands a message to the
   page as if the server sent it and draws it at once (deliver() leaves it to the next render pass, settled() waits
   for that pass), and render(), redraw() and resetTweens() re-render on demand. Nothing is
   recorded until a check calls spy(), so in use it costs nothing. The only module that writes `window`;
   main.js installs it with the message handler and the panel render. */
import * as state from "./state.js";
import { tap, acting } from "./connection.js";
import { MARKS, ind } from "./marks.js";
import { tweens } from "./sidebar.js";
import * as ui from "./ui-state.js";
import { renderLog, logBuilds } from "./transcript.js";
import { pv, previewShown } from "./preview.js";
import { mdStats } from "./md.js";
import { attachments } from "./composer.js";
import { qstate, pendingAsk, askKey } from "./card.js";
import { openList, pastChatsShown } from "./past-chats.js";
import { fl, folderListShown, rows as folderRows } from "./folder-list.js";
import { renaming, groupListShown, headMenuShown, closeConfirming } from "./chat-head.js";
import { rowState } from "./row-state.js";
import { mp, mcpShown, mcpOf } from "./mcp-panel.js";
import { trouble } from "./trouble.js";
import { rc } from "./rules.js";
import { findState, findPace } from "./find.js";
import { termState } from "./term.js";

const copy = x => x === undefined || x === null ? null : structuredClone(x);
const of = (list, types) => copy(types.length ? list.filter(m => types.includes(m.t)) : list);
let spied = null; // { sent, got } since spy()

/* the parts of ready(): the first hello applied, the sidebar drawn, the message box there, the current view
   mounted, no UI restore in flight (the harness adds the socket counts, visibility and focus) */
const readiness = () => ({
  connected: state.store.ui.connected, uiLoaded: ui.loaded(), restoring: ui.isRestoring(),
  rows: document.querySelectorAll("#groups .row").length, box: !!document.querySelector(".dock .composer"), // a subagent, shell or monitor view has only the prompt line (R5.12)
  current: state.current, mounted: state.mounted,
});

export function installTestApi({ inject, render, renderNow, settled, passes }) {
  window.__plumie = Object.freeze({
    ready: () => { const r = readiness(); return r.connected && r.uiLoaded && !r.restoring && r.rows > 0 && r.box && (!r.current || !!r.mounted); },
    readiness,
    current: () => state.current, // the shown session's id
    view: () => state.view, // the subagent shown, null for the main conversation
    focused: () => document.activeElement?.id || null, // where typing goes: "msg" (the message box), "qa-own" (a card's field), "tf-q", "term-in", …
    buttons: () => [...document.querySelectorAll(".dock .c-row [data-box]:not([hidden])")].map(b => ({ k: b.dataset.box, label: b.textContent, disabled: b.disabled })), // the box's row: actions, bg, stop, send
    mounted: () => state.mounted, // "<sid>|<agent>" of the view on screen
    restoring: () => ui.isRestoring(), // a restored view still waits for its items
    cur: () => copy(state.cur()),
    data: () => copy(state.data), // every session, in the server's order
    pending: sid => copy(state.store.pending.get(sid) || []), // the session's requests, oldest first
    layout: () => copy(state.store.layout), // the sidebar's groups, the backend's, hidden (closed) ids included
    acting: () => acting(), // actions sent and not acked yet (0: every intent's result is in)
    spy: () => {
      spied = { sent: [], got: [] };
      tap.sent = m => spied.sent.push(copy(m)); tap.got = m => spied.got.push(copy(m));
    },
    sent: (...types) => of(spied?.sent || [], types), // frames the page sent since spy(), of these types
    received: (...types) => of(spied?.got || [], types), // frames the server sent since spy()
    inject: m => { inject(copy(m)); renderNow(); }, // drawn before it returns, so a check reads the page at once
    deliver: m => { inject(copy(m)); }, // as the socket hands it over: drawn with the next pass (main.js render)
    settled: () => settled(), // resolves once no pass waits to draw
    passes: () => passes(), // how many render passes drew something since the page loaded
    /* the UI around the transcript */
    anchor: () => copy(ui.anchor(document.getElementById("log"))), // the log's scroll anchor: {id, off}, at the end {bottom: true, id, off} (the last block on screen)
    from: (sid, agent) => ui.from(sid, agent), // the oldest item id that view had loaded, or null
    attachments: () => attachments.map(a => ({ id: a.id, n: a.n, mediaType: a.mediaType, url: a.url, data: a.data })), // pasted images
    prompt: () => closeConfirming() ? "close" : null, // Close chat shows "Confirm?" (closing would stop work) | null
    card: sid => { const s = state.store.sessions.get(sid ?? state.current), a = s && pendingAsk(s); return a ? copy(qstate[askKey(s, a)]) : null; },
    cards: () => copy(qstate), // every card's state, by "<sid>:<request id>"
    preview: () => ({ shown: previewShown(), path: pv.path, changed: pv.change?.count ?? null }),
    find: () => findState(),
    findPace: ms => findPace(ms), // each slice of a find waits ms (find.js), so a check can type while one runs
    term: () => termState(), // a shell view's terminal (term.js): {id, writable, cols, rows, focused, lines}, or null
    pastChats: () => ({ shown: pastChatsShown(), filter: openList.filter, totals: openList.totals, rows: openList.rows.map(r => ({ id: r.id, title: r.title })) }), // Past chats (P8.3)
    /* Connections (P6): the list shown and for which chat, and that chat's last frame (servers, error, note) */
    mcp: () => { const f = mcpOf(mp.sid); return { shown: mcpShown(), sid: mp.sid, servers: copy(f?.servers || []), error: f?.error ?? null, note: f?.note ?? null }; },
    mcpFrame: sid => copy(mcpOf(sid)), // a chat's last `mcp` frame, whole (a check injects a changed copy)
    /* plain errors (trouble.js): Claude Code found, and the connection lines seen broken ("<sid>|<step id>") */
    trouble: () => ({ claude: trouble.claude, broken: [...trouble.broken.keys()] }),
    rules: () => ({ ...copy({ ...rc, merged: undefined }), frame: copy(state.harnessOf(state.cur())) }), // the rules card (rules.js) and the folder's frame
    /* where the chat works (folder-list.js, P2.3): the list over the box, its mode ("choose", "continue" or "move"),
       the added folders and Change folder's question (decision 61) */
    folderList: () => ({ shown: folderListShown(), sid: fl.sid, mode: fl.mode, error: fl.error, rows: copy(folderRows()), added: [...fl.added], confirm: copy(fl.confirm) }),
    head: () => ({ renaming: renaming(), groupList: groupListShown(), menu: headMenuShown() }), // the header's Rename field, group list and chat menu (chat-head.js)
    row: sid => { const s = state.store.sessions.get(sid); return s ? (({ word, mark, tone }) => ({ word, mark, tone }))(rowState(s)) : null; }, // a row's word and mark (P8.2)
    marks: () => Object.keys(MARKS), // every mark kind
    mark: (kind, size) => ind(kind, size), // a mark's markup
    /* renders on demand, as a server message would: for checks that a render keeps something */
    render: (...parts) => { render(...parts); renderNow(); }, // "side", "conv", "header", "log", "stream", "card", "rail", drawn at once
    logBuilds: () => logBuilds, // how many times the log built every block's HTML (transcript.js renderLog); a stream frame doesn't
    /* the markdown cache (md.js): entries, bytes held, hits and misses since the last reset; `reset` zeroes the counts */
    mdCache: (reset = false) => mdStats(reset),
    redraw: () => { document.querySelectorAll("#log .log-inner > *").forEach(e => { e._sig = ""; }); renderLog(); }, // every log block replaced
    resetTweens: () => { tweens.clear(); }, // the sidebar forgets its sub-line tweens
  });
}
