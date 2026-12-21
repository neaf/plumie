/* Transcript: the session view (requirements R5): its frame, the header, and the log as keyed blocks, as the
   Claude Code CLI shows a conversation. The blocks come from log-items.js (the items) and log-steps.js (the steps),
   the live line from log-live.js, their keys from log-keys.js; here the view is mounted and renderLog patches the
   blocks by key, so open steps, diffs and folds stay as they are. Where the log stands after a render (its end, the
   room an answer keeps) is log-scroll.js. */
import { store, view, cur, isViewed, selectView, requestsOf, mounted, setMounted, agentById, agentName, agentMs, bgById, keepOnly } from "./state.js";
import { request, act } from "./connection.js";
import * as ui from "./ui-state.js";
import { openSteps } from "./ui-state.js";
import { esc, took, live, stillSig } from "./format.js";
import { md } from "./md.js";
import { toast } from "./toast.js";
import { renderRail } from "./rail.js";
import { shownBg, bgHeaderHTML, titleWithCrumb, bgLogEntries, loadEarlierOutput, syncRunDock, runDockHTML, typesTo, applyStepOutput, leaveRuns, FIND_BTN } from "./bg-view.js";
import { canStop, stopRun } from "./runs.js";
import { previewClick } from "./preview.js";
import { plainClick } from "./plain-click.js";
import { renderCard, resetCard, withPending, extAsk, withAnswered, wireDone } from "./card.js";
import { mountComposer, paintBash, unattach, sendNowNow, syncActs } from "./composer.js";
import { openFind } from "./find.js";
import { renderDockOwn } from "./folder-list.js";
import { ensureChat } from "./new-chat.js";
import { headHTML, keepFields, onHeadChange, closeChat } from "./chat-head.js";
import { fitTables, watchTables } from "./table-fit.js";
import { signedOutHTML } from "./trouble.js"; // plain errors (P1.3, P7.2): lines in the log
import { onDiffRedraw } from "./diff.js";
import { runView, stepKey, showAll, clearStepAsked, keepOutputs, gotToolOutput } from "./log-steps.js";
import { itemsHTML, placeAsides, placeBangs, heldHTML, sentHTML, queuedHTML } from "./log-items.js";
import { liveLine, liveFg } from "./log-live.js";
import { EARLIER, STREAM, LIVE, regroups } from "./log-keys.js";
import { settle, onRenderLog } from "./log-scroll.js";

const STREAMING = { copy: true, live: true }; // the streaming reply's text changes each frame: md.js doesn't keep it
let showSession = () => {};
export function onSession(fn) { showSession = fn; } // main.js: selects it, or opens it again
/* a toast came instead of a reply (a failed toolOutput), or a new hello (a reply lost with the old socket never comes):
   "Show all" and "Show N earlier" may ask again (main.js) */
export function clearAsked() { clearStepAsked(); earlierAsked = null; }
export function applyToolOutput(m) {
  applyStepOutput(m); // a step's shell view has its whole result too (bg-view.js)
  gotToolOutput(m);
  if (isViewed(m.sid, m.agent)) renderLog();
}
onDiffRedraw(() => renderLog()); // a diff opened, closed or shown whole (diff.js)

/* a message joining the queue takes Send now from the band before it: the button slides down to the new band
   (a layout tween) instead of jumping. Its place is read in the log's content, so the log's own scroll
   to its end doesn't count; the animation starts before the frame is drawn, so it never shows at its new place first. */
const QHEAD_TW = 180;
const qHeadAt = inner => { const h = inner?.querySelector(".qpin .q-now"); return h ? h.getBoundingClientRect().top - inner.getBoundingClientRect().top : null; };
function tweenQueueHead(inner, was) {
  const now = qHeadAt(inner); if (was == null || now == null || Math.abs(now - was) < 0.5) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  inner.querySelector(".qpin .q-now").animate([{ transform: `translateY(${was - now}px)` }, { transform: "none" }], { duration: QHEAD_TW, easing: "ease-out" });
}
/* ---------- the session view: one panel (header, log, queue, the box as its last row), and the rail ---------- */
export const conv = document.getElementById("conv");
/* Builds the view's frame when the session or the subagent changed (the composer is made here, once
   per view, so data never resets typing, focus or attachments), then renders every panel. */
export function renderConv() {
  const s = cur();
  if (!s) {
    setMounted(null);
    conv.innerHTML = `<div class="missing"><p>${store.ui.connected ? "Starting a new chat…" : "Connecting to Plumie…"}</p></div>`;
    ensureChat(); // no chat open: an empty one (Plumie P1.1, new-chat.js)
    return;
  }
  if (view) selectView(view); // dropped when the session no longer has that subagent, shell or monitor
  const key = `${s.id}|${view || ""}`;
  if (mounted !== key) {
    ui.leave(); // the draft of the view going away is kept (ui-state.js)
    /* the page holds what is on screen, not every view it showed: the other conversations' items
       (state.js keepOnly), the runs' output and terminal (bg-view.js leaveRuns), other sessions' whole results */
    keepOnly(s.id, view); leaveRuns(s.id, view); keepOutputs(s.id);
    setMounted(key);
    /* one panel from the title down (R5): the header, the log, and the box as its last row, under a 1px line */
    conv.innerHTML = `
    <div class="thread panel">
    <header class="c-head"></header>
    <div class="log" id="log"><div class="log-inner"></div></div>
    <div class="dock${view ? (typesTo(shownBg()) ? " runbox" : " nobox") : ""}">${view ? "" : `<div class="bgline-slot" id="bgline"></div><div class="dock-own" id="dock-own"></div>`}<div class="dock-inner">${view
      /* a subagent, shell or monitor view has no message box (R5.12): the dock shows only the prompt of a key
         that acts on the session (Esc, Esc; x, x), on the box's line. A run you or Plumie started has, while it
         runs, a `!` band in the box's place that types into it (bg-view.js runDockHTML). */
      ? (typesTo(shownBg()) ? runDockHTML(shownBg()) : `<div class="composer noinput"><span class="g">❯</span></div>`)
      : `<div class="composer"><div class="slash" id="slash" role="listbox" hidden></div>
        <div class="attach" style="grid-column:2"></div>
        <span class="g">❯</span><textarea id="msg" rows="1" aria-label="Message"></textarea>
      </div>`}
    </div></div>
    </div>`;
    resetCard(); // the new dock has no card yet (card.js)
    mountComposer(s);
    watchTables(document.getElementById("log")); // markdown tables fit their reply (table-fit.js)
    ui.requestView(s.id, view);
    ui.expectReset(); // its stored scroll goes on once the items are in
  }
  renderHeader(); renderLog(); renderCard(); renderRail();
}
export function renderHeader() {
  const s = cur(); if (!s || !mounted) return;
  const A = view && agentById(s, view), B = !A && shownBg();
  const head = conv.querySelector(".c-head");
  keepFields(head, () => { head.innerHTML = B ? bgHeaderHTML(s, B) // a shell or monitor (bg-view.js)
    : A
    ? `${titleWithCrumb(s, agentName(A))}
      <div class="c-acts">${FIND_BTN}</div>
        <p class="c-now">${A.finished ? `${A.stopped ? "Stopped" : "Finished"}, ${took(agentMs(A))}` : `Working, ${live(A.start, agentMs(A))}`}. A helper${A.type && !A.fork ? ` (${esc(A.type)})` : ""}${A.model ? `, Claude version ${esc(A.model)}` : ""}${A.fork ? ", started with all of this chat so far" : ""}</p>
        <p class="c-meta">Helper in “<span class="theirs">${esc(s.title)}</span>”. Its report goes back to that chat.</p>`
    /* the main conversation (chat-head.js: Close chat and its menu, the Works in line, the group list) */
    : headHTML(s, {
      nowLine: `<p class="c-now" data-now${s.now ? ` title="${esc(s.now)}"` : ""}>${isEmpty(s) || !s.now ? "&nbsp;" : `Now: ${esc(s.now)}`}</p>`,
    }); });
  /* the subagent view's composer still sends to the main conversation, so it names the session */
  paintBash(s); // the placeholder: the message's, or bash mode's (composer.js)
  renderDockOwn(); // "Works in" and the folder list over the box (folder-list.js)
  syncActs(); // the box row follows the chat's state (composer.js)
}
onHeadChange(renderHeader);
/* a new session before its first turn: the header has the title and folder, the transcript nothing yet */
const isEmpty = s => !s.total && !s.items.length && !s.stream && !s.now;
function logEntries(s, A) {
  const items = A ? (A.items || []) : placeBangs(placeAsides(withPending(withAnswered(s.items, s.id), requestsOf(s), extAsk(s), s.id)), s);
  const hidden = A ? (A.total || 0) - (A.items || []).length : s.total - s.items.length;
  const out = [], onLive = A ? null : liveFg(s);
  if (hidden > 0) out.push([EARLIER, earlierHTML(hidden)]);
  out.push(...itemsHTML(items, A ? !A.finished : s.state.light === "green", s, onLive));
  if (!A) out.push(...heldHTML(s));
  if (!A && s.stream) out.push([STREAM, streamHTML(s)]);
  if (!A) out.push(...sentHTML(s)); // sent while idle: the new turn's prompt, at once, until its record lands
  const so = !A && signedOutHTML(s); if (so) out.push(so); // signed out: at the message that wasn't answered (P1.3)
  /* the live line closes the transcript: a message the turn took in from its queue lands above it (R5.5) */
  out.push([LIVE, liveLine(s, A, onLive)]);
  if (!A) out.push(...queuedHTML(s)); // last: the block sticks to the log's bottom
  return out;
}
/* Earlier items: the server sends the page's last 160; the link asks for the 160 before the oldest
   shown (`earlier`, R5.12a), and they come back as `items` with `prepend`. */
const PAGE = 160;
let earlierAsked = null; // "<sid>|<agent>|<before>" until its reply, so a second click sends nothing
const earlierHTML = hidden => `<p class="earlier"><button data-earlier>Show ${Math.min(PAGE, +hidden)} earlier</button>${hidden > PAGE ? ` (${+hidden} more)` : ""}</p>`;
export function loadEarlier() {
  const s = cur(); if (!s || !mounted) return false;
  if (shownBg()) return loadEarlierOutput(); // a shell's or monitor's earlier output (bg-view.js)
  const A = view && agentById(s, view), t = A || s, items = t.items || [];
  if (!items.length || (t.total || 0) <= items.length) return false;
  const key = `${s.id}|${view || ""}|${items[0].id}`;
  if (earlierAsked !== key && request({ t: "earlier", sid: s.id, agent: view || null, before: items[0].id })) earlierAsked = key;
  return true;
}
/* Renders the log after a prepend so the block you were reading stays where it was on screen. */
export function renderLogKeepingPlace() {
  earlierAsked = null;
  const log = document.getElementById("log"); if (!log) return renderLog();
  const inner = log.querySelector(".log-inner"), top = log.getBoundingClientRect().top;
  // a day separator's key moves with the first item of its day, so the anchor is an item's block
  const anchor = [...inner.children].find(el => !regroups(el.dataset.key) && el.getBoundingClientRect().bottom > top);
  const key = anchor?.dataset.key, off = anchor ? anchor.getBoundingClientRect().top - top : 0;
  const height = log.scrollHeight, was = log.scrollTop;
  renderLog();
  const el = key && [...inner.children].find(c => c.dataset.key === key);
  if (el) log.scrollTop += el.getBoundingClientRect().top - top - off;
  else log.scrollTop = was + log.scrollHeight - height; // the block was regrouped: keep the distance from the end
}
export let logBuilds = 0; // each renderLog that built every block's HTML (the test API's count, flicker.mjs)
/* Appends new blocks and replaces changed ones by key; keeps the scroll at the bottom when it was within 40 px of it
   and you are looking (the window visible): a hidden window doesn't follow, so you come back to what you saw. */
export function renderLog() {
  const s = cur(); if (!s || !mounted || ui.holding()) return; // a view just mounted waits for its reset (ui-state.js)
  const log = document.getElementById("log");
  logBuilds++;
  const follow = ui.atEnd(log) && document.visibilityState === "visible";
  const B = shownBg(); // a shell or monitor shows its output (bg-view.js)
  const inner = log.querySelector(".log-inner"), headWas = qHeadAt(inner);
  const fresh = patchChildren(inner, B ? bgLogEntries(s, B, runView) : logEntries(s, view && agentById(s, view)));
  tweenQueueHead(inner, headWas); // Send now follows the latest message
  if (B) syncRunDock(B); // the box's place follows the run: its `!` band while it can type
  syncActs(); // the box's buttons follow the turn, the queue and the run (composer.js)
  ui.afterLog(); // open diffs and folds stay open (ui-state.js)
  /* only the blocks this render made: a kept block's tables were fitted at the log's width, and a new width or an
     opened fold fits them again (table-fit.js watchTables); reading every table's width laid out the whole log */
  for (const el of fresh) { fitTables(el); if (el.classList.contains("ans-card")) wireDone(el); }
  settle(log, follow); // the end followed, and an answer's card or line where the dock's card was (log-scroll.js)
  paintBash(s); // the placeholder counts the messages that wait
}
onRenderLog(renderLog);
/* Claude's reply as it streams: the main conversation's last block but the live line and the queue */
const streamHTML = s => `<div class="ln claude"><span class="g">●</span><div class="md">${md(s.stream, STREAMING)}</div></div>`;
/* A `stream` frame (up to 20 a second, session.ts STREAM_MS) changes only the streaming reply: that block alone is
   replaced, as renderLog would. Building every block's HTML again for each frame took 20 to 100 ms at 2,000 items, so
   a long chat's view stuttered and went white while Claude wrote. Anything else (the stream's first or last frame,
   another view, a view waiting for its reset) is a whole renderLog. */
export function renderStream() {
  const s = cur(), log = document.getElementById("log");
  const el = s && mounted && !view && s.stream && log && !ui.holding() ? streamBlock(log.querySelector(".log-inner")) : null;
  if (!el) return renderLog();
  const follow = ui.atEnd(log) && document.visibilityState === "visible";
  const html = streamHTML(s), sig = stillSig(html); if (el._sig === sig) return;
  const tpl = document.createElement("template"); tpl.innerHTML = html.trim();
  const fresh = tpl.content.firstElementChild; fresh.dataset.key = STREAM; fresh._sig = sig;
  carryState(el, fresh); el.replaceWith(fresh);
  fitTables(fresh);
  settle(log, follow, false);
}
/* the stream's block, looked for from the end, where it is */
function streamBlock(inner) {
  for (let el = inner.lastElementChild; el; el = el.previousElementSibling) if (el.dataset.key === STREAM) return el;
  return null;
}
/* returns the blocks it made. Each block keeps a short hash of its HTML (format.js stillSig), not the HTML itself */
function patchChildren(parent, entries) {
  const old = new Map([...parent.children].map(el => [el.dataset.key, el]));
  const seen = new Set(), made = []; let prev = null;
  for (const [key, html] of entries) {
    if (!html) continue;
    let k = key, n = 1; while (seen.has(k)) k = `${key}#${n++}`;
    seen.add(k);
    let el = old.get(k); const sig = stillSig(html);
    if (!el || el._sig !== sig) {
      const tpl = document.createElement("template"); tpl.innerHTML = html.trim();
      const fresh = tpl.content.firstElementChild; fresh.dataset.key = k; fresh._sig = sig;
      if (el) { carryState(el, fresh); el.replaceWith(fresh); }
      el = fresh; made.push(fresh);
    }
    const want = prev ? prev.nextElementSibling : parent.firstElementChild;
    if (want !== el) parent.insertBefore(el, want);
    prev = el;
  }
  for (const [k, el] of old) if (!seen.has(k)) el.remove();
  return made;
}
/* open <details> (by position) and expanded diffs (by id) survive a redraw of their block; steps
   carry their own open state (openSteps, by item id) */
function carryState(from, to) {
  const was = [...from.querySelectorAll("details:not([data-step])")], now = [...to.querySelectorAll("details:not([data-step])")];
  was.forEach((d, i) => { if (now[i]) now[i].open = d.open; });
  from.querySelectorAll(".diff[id]:not([hidden])").forEach(d => {
    const n = to.querySelector(`#${CSS.escape(d.id)}`); if (!n) return;
    n.hidden = false; to.querySelector(`[aria-controls="${CSS.escape(d.id)}"]`)?.setAttribute("aria-expanded", "true");
  });
}
/* A reply's code block copied by its button (R5.10): the block's text exactly as shown, then a still check mark for
   1.5 s. The web view's own clipboard does it: WKWebView on http://127.0.0.1 is a secure context and a click is a
   user gesture (docs/WKWebView and AppKit.md, "Page platform facts"). */
const COPIED_MS = 1500;
function copyCode(btn) {
  const text = btn.closest("pre").querySelector("code").textContent;
  navigator.clipboard.writeText(text).then(() => {
    btn.classList.add("done"); btn.title = "Copied";
    clearTimeout(btn._done); btn._done = setTimeout(() => { btn.classList.remove("done"); btn.title = "Copy"; }, COPIED_MS);
  }, () => toast("Couldn't copy to the clipboard"));
}
/* a press on Send now, a Stop or Close chat keeps the focus where you type */
conv.addEventListener("mousedown", e => { if (e.target.closest("[data-close-chat], [data-send-now], [data-stop-bg]")) e.preventDefault(); });
/* one click handler for the whole view, so redrawn panels need no rebinding */
conv.addEventListener("click", e => {
  const cp = e.target.closest("[data-copy]");
  if (cp) { e.stopPropagation(); copyCode(cp); return; }
  const rv =e.target.closest(".rail .rv"); // a "To review" card: anywhere on it but "Mark reviewed" goes to the report
  if (rv && !e.target.closest("[data-reviewed]")) { e.preventDefault(); e.stopPropagation(); const id = rv.querySelector(".rv-open").dataset.agent, reply = rv.dataset.reply; plainClick(e, rv, () => reply ? toBlock(reply, () => toReport(id)) : toReport(id)); return; }
  const about = e.target.closest("[data-to-report]"); // a helper's name over Claude's reply: its report
  if (about) { e.preventDefault(); e.stopPropagation(); const key = about.dataset.toReport; plainClick(e, about, () => toBlock(key)); return; }
  /* the header's Find and Close chat, the waiting messages' Send now, a run's Stop on its card in the panel */
  const btn = e.target.closest("[data-find], [data-close-chat], [data-send-now], [data-stop-bg]");
  if (btn) {
    e.preventDefault(); e.stopPropagation();
    if (btn.hasAttribute("data-find")) openFind();
    else if (btn.hasAttribute("data-close-chat")) closeChat();
    else if (btn.hasAttribute("data-send-now")) sendNowNow();
    else { const s = cur(), b = s && bgById(s, btn.dataset.stopBg); if (b && canStop(s, b)) stopRun(s, b); }
    return;
  }
  const t = e.target.closest("[data-earlier], [data-full], [data-agent],[data-back], [data-back-main], [data-reviewed], [data-bg], [data-unattach], [data-session]");
  if (!t || t.closest(".qa-card")) return;
  if (t.hasAttribute("data-earlier")) loadEarlier();
  else if (t.dataset.full) showAll(t.dataset.full);
  else if (t.dataset.session) { e.preventDefault(); e.stopPropagation(); const id = t.dataset.session; plainClick(e, t, () => showSession(id)); }
  else if (t.dataset.agent) {
    e.preventDefault(); e.stopPropagation();
    const id = t.dataset.agent; plainClick(e, t, () => { selectView(id); renderConv(); });
  }
  else if (t.hasAttribute("data-back") || t.hasAttribute("data-back-main")) { selectView(null); renderConv(); }
  else if (t.dataset.reviewed) { e.stopPropagation(); act({ t: "reviewed", agentId: t.dataset.reviewed }); } // the backend sends the subagent back with review false
  else if (t.dataset.bg) { if (e.target.closest("a[href]")) return; const id = t.dataset.bg; plainClick(e, t, () => { selectView(id); renderConv(); }); } // a shell or monitor opens in the pane, as a subagent does (R7.2)
  else if (t.dataset.unattach) unattach(+t.dataset.unattach); // with its [Image #N] tag (composer.js)
});
/* A "Reports to read" card (R7.1, P3.20): Main conversation, scrolled so that Claude's reply to the report is near
   the top, briefly marked; with no reply yet, that subagent's "Report from" block; its own transcript when this
   session's transcript has no report from it. Nothing is marked reviewed. */
function toReport(id) {
  if (id) toBlock(`report:${id}`, () => { selectView(id); renderConv(); });
}
/* Main conversation, scrolled to one block (earlier pages loaded) and briefly marked; `none` when it has no such block */
function toBlock(key, none = null) {
  const s = cur(); if (!s || !key) return;
  if (view) { selectView(null); renderConv(); }
  ui.jumpTo(`${s.id}|`, key, found => {
    if (found) markJump(key);
    else if (none && cur()?.id === s.id) none();
  });
}
/* the block a jump landed on: the selection tint with a 1px blue ring, held, then faded (css .jump-mark) */
const JUMP_HOLD = 1500, JUMP_FADE = 600;
function markJump(key) {
  const el = document.querySelector(`#log .log-inner > [data-key="${CSS.escape(key)}"]`); if (!el) return;
  clearTimeout(el._jump); el.classList.remove("fading"); el.classList.add("jump-mark");
  el._jump = setTimeout(() => { el.classList.add("fading"); el._jump = setTimeout(() => el.classList.remove("jump-mark", "fading"), JUMP_FADE); }, JUMP_HOLD);
}
/* a step opened or closed by a click: remembered by item id, so a redraw keeps it (toggle doesn't bubble) */
conv.addEventListener("toggle", e => {
  const d = e.target; if (!d.dataset || !d.dataset.step) return;
  if (d.open) openSteps.add(stepKey(d.dataset.step)); else openSteps.delete(stepKey(d.dataset.step));
  // a running step and the live line naming it are one step: both follow
  conv.querySelectorAll(`details[data-step="${CSS.escape(d.dataset.step)}"]`).forEach(o => { if (o !== d && o.open !== d.open) o.open = d.open; });
}, true);
/* the page never navigates: a file goes to the backend as `open` with its path, a link with its URL
   (docs/WKWebView and AppKit.md, "Links and navigation"), so the app and Chrome behave the same */
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest("a[href]"); if (!a) return;
  e.preventDefault();
  if (a.dataset.path) { if (!previewClick(a, e)) request({ t: "open", path: a.dataset.path }); } // text: the preview (preview.js)
  else if (/^https?:/i.test(a.getAttribute("href"))) request({ t: "open", url: a.href });
}, true);
