/* Main: the page's entry module (index.html loads it after theme.js). It applies each server message to the
   store (state.js), renders the panels that changed, runs the 1 s ticker for live times, wires the hooks
   that would otherwise be import cycles, and connects. Nothing here or in the modules it imports publishes
   on `window` except the test API (test-api.js). */
import * as state from "./state.js";
import { store, isCurrent, isViewed } from "./state.js";
import { connect, hooks, act } from "./connection.js";
import * as ui from "./ui-state.js";
import * as format from "./format.js";
import * as rail from "./rail.js";
import * as sidebar from "./sidebar.js";
import * as preview from "./preview.js";
import { applyPathState } from "./path-links.js";
import * as transcript from "./transcript.js";
import { applyOutput, applyTerm } from "./bg-view.js";
import { renderCard } from "./card.js";
import { syncActs, syncTakeover, syncGone, restoreTexts, focusBox } from "./composer.js";
import { arriving, showWhenThere, applyRecent, recentAgain, applyOpenFolderState, onShowOpen } from "./past-chats.js";
import { applyFolderState, foldersAgain, askFolder } from "./folder-list.js";
import { applyPicked, pickAgain } from "./folder-pick.js";
import { onNewChat } from "./new-chat.js";
import { renderAll } from "./keys.js";
import { applyMcp, mcpAgain } from "./mcp-panel.js";
import { applyClaude, troubleHooks, followConns } from "./trouble.js";
import { applyEvents } from "./diag-copy.js";
import { renderMemLine } from "./mem-line.js";
import { toast } from "./toast.js";
import { onGraceEnd } from "./tween.js";
import { installTestApi } from "./test-api.js";
import { applyFound } from "./find.js";
import { installMarkTimes } from "./mark-time.js";

/* render(part): side, header, log, stream, card, rail, or conv (all of the view). Frames change the state at once
   and mark their parts; one pass draws them, at most once per animation frame, so a burst of frames draws once.
   A hidden page gets no animation frames (WKWebView with the window away, docs/WKWebView and AppKit.md), so there the
   pass runs on a 0 ms timeout and the page stays current. renderNow() draws at once, for code that reads the layout
   after its render. */
const ORDER = ["conv", "header", "log", "stream", "card", "rail", "side"];
const dirty = new Set(), errors = []; // errors: the parts of a pass that threw
let frame = 0, timer = 0, passes = 0, waiters = [];
function render(...parts) {
  for (const p of parts) dirty.add(p);
  if (frame || timer) return;
  if (document.visibilityState === "hidden") timer = setTimeout(renderNow, 0);
  else frame = requestAnimationFrame(renderNow);
}
function renderNow() {
  if (frame) cancelAnimationFrame(frame);
  if (timer) clearTimeout(timer);
  frame = timer = 0;
  if (dirty.size) {
    const parts = new Set(dirty); dirty.clear(); passes++;
    if (parts.has("conv")) for (const p of ["header", "log", "stream", "card", "rail"]) parts.delete(p); // renderConv draws them
    if (parts.has("log")) parts.delete("stream"); // the log draws the streaming reply too
    /* each part on its own: one that throws leaves the others drawn and the pass settled; its error is thrown again
       once the waiters have their answer, so the caller (or the page's error) still sees it */
    rail.inPass(() => {
      for (const p of ORDER) {
        if (!parts.has(p)) continue;
        try { drawPart(p); } catch (e) { errors.push(e); }
      }
    });
  }
  const w = waiters; waiters = []; w.forEach(f => f());
  const [first, ...more] = errors.splice(0);
  for (const e of more) setTimeout(() => { throw e; }, 0);
  if (first) throw first;
}
function drawPart(p) {
  if (p === "side") sidebar.renderSide();
  else if (p === "conv") transcript.renderConv();
  else if (p === "header") transcript.renderHeader();
  else if (p === "log") transcript.renderLog();
  else if (p === "stream") transcript.renderStream();
  else if (p === "card") renderCard();
  else if (p === "rail") rail.renderRail();
}
/* the page went hidden with a pass waiting on a frame that won't come */
document.addEventListener("visibilitychange", () => { if (frame && document.visibilityState === "hidden") { cancelAnimationFrame(frame); frame = 0; timer = setTimeout(renderNow, 0); } });
/* resolves once nothing waits to be drawn (the test API's settled()) */
const settled = () => new Promise(r => { if (!frame && !timer) r(); else waiters.push(r); });

function onMessage(m) {
  switch (m.t) {
    case "hello": {
      const had = [...store.sessions.keys()];
      state.applyHello(m);
      for (const sid of had) if (!store.sessions.has(sid)) state.dropChat(sid); // closed while the page was away
      ui.applyHello(m.ui); state.pickCurrent(); // the stored ui state first: no default view flashes
      transcript.clearAsked(); recentAgain(); foldersAgain(); mcpAgain(); pickAgain(); // requests sent before a drop get no reply: ask again
      showUpdate(m.update);
      state.applyMemory({ low: false, total: 0 }); renderMemLine(); // a `memory` frame follows hello while memory is low
      /* a reconnect onto the view on screen: it keeps its log until its reset comes, so the log never blanks
         for a frame (hello has no items) and the message box stays as it was */
      const before = state.mounted, stays = !!before && before === `${state.current}|${state.view || ""}`;
      if (stays) ui.expectReset();
      renderAll(); // mounting another view asks the server for it
      if (stays && state.mounted === before) ui.requestView(state.current, state.view);
      ui.afterRender();
      break;
    }
    case "session": {
      const had = store.sessions.has(m.id) || store.sessions.has(m.replaces);
      if (m.replaces) renamed(m.replaces, m.id);
      state.applySession(m);
      if (arriving.sid === m.id) { const show = arriving.show; arriving.sid = null; arriving.show = null; state.select(m.id); show(); break; } // the chat an ack named, now here (past-chats.js showWhenThere)
      if (!state.current) state.pickCurrent();
      syncActs(); syncTakeover(); syncGone(); // the box's buttons follow the turn
      if (state.memory.low && state.memory.sid === m.id) renderMemLine(); // the largest session's title
      if (!had || !state.mounted) { renderAll(); break; }
      render("side", ...(isCurrent(m.id) ? ["header", "log", "card", "rail"] : []));
      break;
    }
    case "started": { // a session started another (R3.15): shown only when you are looking at the one that started it
      if (state.current === m.from && store.sessions.has(m.sid)) { state.select(m.sid); renderAll(); }
      break;
    }
    case "removed": {
      /* a closed chat on screen: the next one in the list shows, the one above when it was last (P3.15) */
      const i = sidebar.KEYS.indexOf(m.id), next = i < 0 ? null : sidebar.KEYS[i + 1] ?? sidebar.KEYS[i - 1] ?? null;
      state.dropChat(m.id); // what the page kept for it goes (state.js perChat)
      if (state.applyRemoved(m)) { if (next && store.sessions.has(next)) state.select(next); renderAll(); } else render("side");
      break;
    }
    case "items": {
      if (!state.applyItems(m)) break;
      if (!m.agent) followConns(m.sid); // its connection lines and its row's word (trouble.js)
      // the shell view of Claude's foreground Bash (R7.2, 2026-11-26): its step's own item comes while the view is on
      if (!isViewed(m.sid, m.agent)) { if (m.sid === state.current && !m.agent && state.view && m.upsert.some(i => i.id === state.view)) render("log", "header", "rail"); break; }
      ui.resetIn(m); // the log a view switch held back renders now, once
      if (m.prepend) { transcript.renderLogKeepingPlace(); render("rail"); ui.items(m); break; } // earlier items: the card and header don't change; a report among them gives its card its reply (P3.20)
      render("log", "card", "header", "rail"); // the header drops its Now line while a new session is empty; a Bash step's card is in the panel (R7.1)
      if (m.reset || ui.isRestoring() || hooks.agent || hooks.open) renderNow(); // a restore and the hooks below read the log drawn
      syncActs(); // the marked steps ended or went to the background
      ui.items(m); // a restored scroll waits for these
      runHooks(m);
      break;
    }
    case "output": { // a shown shell's or monitor's output (R7.2)
      if (!applyOutput(m)) break;
      ui.resetIn(m);
      if (!m.prepend && !m.reset) { render("log"); break; }
      const log = document.getElementById("log"), h = log ? log.scrollHeight : 0, top = log ? log.scrollTop : 0;
      render("log"); renderNow();
      if (m.prepend && log) log.scrollTop = top + log.scrollHeight - h; // earlier output: what you read stays in place
      ui.output(m);
      break;
    }
    case "term": { // a run's terminal: the raw stream of its pty (bg-view.js, term.js, 2026-11-27)
      if (!applyTerm(m)) break;
      ui.resetIn(m);
      render("log", "header");
      if (m.reset) { renderNow(); ui.output(m); }
      break;
    }
    case "agents": {
      if (!state.applyAgents(m)) break;
      render("side", ...(isCurrent(m.sid) ? ["header", "log", "rail"] : []));
      break;
    }
    case "background": {
      if (!state.applyBackground(m)) break;
      const shown = isCurrent(m.sid) && m.upsert.some(b => b.toolUseId === state.view); // the shell or monitor on screen changed
      render("side", ...(isCurrent(m.sid) ? ["rail", "card", ...(shown ? ["header", "log"] : [])] : []));
      break;
    }
    case "pending": {
      state.applyPending(m);
      render("side", ...(isCurrent(m.sid) ? ["log", "card", "rail"] : []));
      break;
    }
    case "stream": {
      if (state.applyStream(m) && isViewed(m.sid, null)) render("stream"); // only the streaming reply's block
      break;
    }
    case "layout": {
      state.applyLayout(m);
      render("side", "header"); // the header names the chat's group (chat-head.js)
      break;
    }
    case "menu": {
      state.applyMenu(m);
      render("header");
      break;
    }
    case "toast": transcript.clearAsked(); toast(m.text); break; // a failed toolOutput replies with a toast
    case "toolOutput": transcript.applyToolOutput(m); break;
    case "found": applyFound(m); break; // ⌘F's matches (find.js)
    case "recent": applyRecent(m); break;
    case "mcp": applyMcp(m); followConns(m.sid); render("side", ...(isCurrent(m.sid) ? ["log"] : [])); break; // the list (mcp-panel.js), the chat's connection lines and its row's word (trouble.js)
    /* plain errors (P1.2, P7.9): Claude Code there or not, and "Copy what happened"'s text */
    case "claude": applyClaude(m); break;
    case "events": applyEvents(m); break; // what "Copy what happened" words (diag-copy.js)
    case "harness": state.applyHarness(m); render("card"); break; // the rules line or card (rules.js)
    case "memory": state.applyMemory(m); renderMemLine(); break; // the warning line above the session list (mem-line.js)
    case "picked": applyPicked(m); break; // the folder picker's dev fallback (folder-pick.js)
    case "folderState": applyFolderState(m); applyOpenFolderState(m); break; // the folder list's and Past chats' checks
    case "preview": preview.showPreview(m); break;
    case "pathState": applyPathState(m); break;
    case "restore": restoreTexts(m.sid, m.texts, m.images); break;
    case "update": showUpdate(m.pending); break;
    default: break;
  }
}

/* a session's id changed (a new session got its real id, or a reset): the page's state for it follows, so
   the message box keeps what you typed (the store moves the session, its card and `current` itself, and
   takes the frame's layout, state.js applySession) */
function renamed(from, to) {
  /* the view on screen keeps its frame: renderConv sees the same key under the new id */
  if (state.mounted && state.mounted.startsWith(from + "|")) state.setMounted(to + state.mounted.slice(from.length));
  state.rekeyChat(from, to); // its scroll, draft, open steps, card picks, open panels and the rest (state.js perChat)
}

/* a backend update waits for the running work to end: one quiet footer line, until the daemon hands over */
function showUpdate(pending) { document.getElementById("upd").hidden = !pending; }

/* the ?agent= and ?open= hooks, once the view they need has its items */
function runHooks(m) {
  if (hooks.agent && !m.agent) {
    const s = state.cur(); if (s && state.agentById(s, hooks.agent)) { state.selectView(hooks.agent); hooks.agent = null; transcript.renderConv(); }
    return;
  }
  if (hooks.open) {
    const r = [...document.querySelectorAll('#log .fx [data-fx="open"]')].pop(); // the last file line's name (made-files.js)
    if (r) { hooks.open = null; r.click(); r.scrollIntoView({ block: "start" }); }
  }
}

ui.useLog(transcript.renderLog, transcript.loadEarlier);
sidebar.onPick(renderAll); // a row's click shows its session
onShowOpen(renderAll); // an open chat the Open chat view found by its id, the same
onNewChat(() => { askFolder(state.cur()); renderAll(); focusBox(); }); // New chat showing the empty chat there is (new-chat.js)
/* a start_session step's link (R3.15): the session it started, or, once closed, opened again from the Open list's route */
transcript.onSession(sid => {
  if (store.sessions.has(sid)) { state.select(sid); renderAll(); return; }
  act({ t: "openSession", sid }, { done: (ok, _error, res) => { if (ok) showWhenThere(res?.sid, renderAll); } });
});
installMarkTimes(); // the time a transcript row appeared, over its mark
onGraceEnd(() => render("side", "rail")); // a finished line's grace is over: it leaves
installTestApi({ inject: onMessage, render, renderNow, settled, passes: () => passes });
troubleHooks({ redraw: () => { render("log"); renderNow(); } }); // a line's Details opened or closed (trouble.js): your click, drawn at once

/* Live durations and ages tick once a second, in place. The ticking spans are listed again only when the page's
   nodes changed since the last tick (an observer that only notes it); the ticker's own writes change a text node's
   value, which that observer doesn't watch. */
const TICKING = "[data-live],[data-age],[data-until]";
let ticking = [], moved = true;
new MutationObserver(() => { moved = true; }).observe(document.body, { childList: true, subtree: true });
setInterval(() => {
  const now = Date.now(), was = state.nowish; state.tick(now);
  /* a run's card came due (R7.1: 3 s after its start): its panel item, and its sidebar line (R4.2: the same tree) */
  const due = state.data.filter(s => rail.cardsDue(s, was, now)), s = state.cur();
  if (due.length) render("side");
  if (s && due.some(x => x.id === s.id)) render("rail");
  if (moved) { moved = false; ticking = [...document.querySelectorAll(TICKING)]; }
  /* a text that reads the same is left alone: no mutation, no restyle */
  const put = (el, text) => {
    const t = el.firstChild;
    if (t && t.nodeType === 3 && !t.nextSibling) { if (t.nodeValue !== text) t.nodeValue = text; }
    else if (el.textContent !== text) el.textContent = text;
  };
  for (const el of ticking) {
    if (!el.isConnected) continue;
    const d = el.dataset;
    if (d.live !== undefined) put(el, format.tookLive(now - new Date(d.live)));
    else if (d.age !== undefined) put(el, format.dur(+d.age));
    else put(el, format.left(+d.until));
  }
}, 1000);

renderAll();
connect({
  message: onMessage,
  open: () => state.setConnected(true),
  close: () => state.setConnected(false),
  refused: () => toast("The page's token was refused. Open Plumie again."),
  toast,
});
