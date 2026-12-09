/* Find in the transcript (requirements R5.12e, R9.9, Plumie P3.10): the header's Find or ⌘F opens a find bar over
   the view shown, with Previous, Next and Close, drawn as the file preview's find box (preview.js) and marking
   matches as it does. The backend
   searches the whole view (find.ts: `find {sid, view, q}` answered by `found`), so a match in items the page
   hasn't loaded counts too. Enter or ⌘G goes to the next match, Shift the previous; Esc closes the bar and
   the view stays where the match put it. Going to a match loads earlier pages (ui-state.js jumpTo; a shell's
   earlier output, bg-view.js), opens the step or group that holds it, and scrolls it near the top when it
   is off screen, as a scroll of yours. The backend says how many matches each item has; the page finds them
   in that item's rendered text (preview.js findIn), the k-th match of an item being its k-th on the page.
   Typing never holds the page (2026-12-09, "a one-letter query should fire searching … basically not freeze"):
   a key cancels the search still running (its answer is dropped, its work stops at its next slice); the work on
   an answer runs in slices of at most BUDGET ms that yield to the browser, the count growing ("1,200…") while
   it runs; an item's Ranges are found only when needed (going to one of its matches, or its block near the
   screen), and only the matches within a screen of the view are marked, again as the view scrolls or redraws. */
import { current, view, mounted } from "./state.js";
import { send } from "./connection.js";
import { findIn } from "./preview.js";
import { jumpTo } from "./ui-state.js";
import { shownBg, loadEarlierOutput } from "./bg-view.js";
import { termOn, termFind, termFindClear } from "./term.js";

const DEBOUNCE = 150, GAP = 48; // ms after the last key; a match scrolled to sits this far under the log's top
const BUDGET = 8; // ms of work on an answer before it yields to the browser
const HL = typeof CSS !== "undefined" && CSS.highlights && typeof Highlight === "function";
/* key: the view it searches ("<sid>|<view>"); hits: every match in order, {id, k} (the k-th of item id);
   first, n: per item id, its first hit's index and its number of hits; at: the current one; job: the search
   running (a key or a new answer moves it on, and the old one stops); own, rc: per item id, its elements and
   Ranges on the page, dropped when the log redraws (drop) */
const f = { el: null, key: null, q: "", seq: 0, asked: 0, timer: null, hits: [], first: new Map(), n: new Map(), total: 0, more: false, at: -1, insert: false, pending: -1,
  paintAt: 0, scrollAt: 0, job: 0, running: false, cancelled: 0, pace: 0, idx: null, own: new Map(), rc: new Map(), bg: null };
export const findState = () => ({ shown: shown(), q: f.q, at: f.at, total: f.total, count: f.el ? f.el.querySelector(".pv-count").textContent : "", hits: f.hits.length,
  waiting: !!f.timer || f.asked !== 0, running: f.running, cancelled: f.cancelled, marked: HL ? CSS.highlights.get("tf-find")?.size ?? 0 : 0 });
/* the page checks' pace (test-api.js): each slice of a search waits this many ms, so a key can land while one runs */
export const findPace = ms => { f.pace = ms; };
const shown = () => !!(f.el && f.el.isConnected);

/* ---------- the bar ---------- */
export function openFind() {
  if (!mounted || !document.getElementById("log")) return;
  if (!shown() || f.key !== mounted) {
    reset();
    const head = document.querySelector("#conv .thread > .c-head"); if (!head) return;
    f.key = mounted;
    head.insertAdjacentHTML("afterend", `<div class="composer pv-find tf-find" id="tf-find" role="search"><span class="g">⌘F</span><input id="tf-q" autocomplete="off" spellcheck="false" placeholder="${shownBg() ? "Find in this output" : "Find in this chat"}" aria-label="Find in the chat"><span class="pv-count" id="tf-count"></span>${FIND_BTNS}</div>`);
    f.el = document.getElementById("tf-find");
    const q = document.getElementById("tf-q");
    q.addEventListener("input", () => { cancel(); f.timer = setTimeout(search, DEBOUNCE); paintButtons(); });
    f.el.addEventListener("mousedown", e => { if (e.target.closest("button")) e.preventDefault(); }); // the field keeps the focus
    f.el.addEventListener("click", e => { const b = e.target.closest("[data-find-step], [data-find-close]"); if (!b || b.getAttribute("aria-disabled") === "true") return; if (b.dataset.findStep) stepFind(+b.dataset.findStep); else closeFind(); });
    watchLog();
    paintButtons();
  }
  const q = document.getElementById("tf-q"); q.focus(); q.select();
}
/* the bar's buttons (P3.10): Previous and Next beside the count, greyed with nothing to go to; Close */
export const FIND_BTNS = `<span class="pv-btns"><button class="btn quiet" type="button" data-find-step="-1" title="Previous match (⇧⌘G)">Previous</button><button class="btn quiet" type="button" data-find-step="1" title="Next match (Enter, ⌘G)">Next</button><button class="btn quiet" type="button" data-find-close title="Close (Esc)">Close</button></span>`;
function paintButtons() {
  if (!f.el) return;
  const none = !f.hits.length && !f.timer;
  /* greyed by aria-disabled, not `disabled`: a disabled button gets no mousedown, so a press on it would take the
     focus out of the field */
  f.el.querySelectorAll("[data-find-step]").forEach(b => { b.setAttribute("aria-disabled", String(none)); });
}
export const findShown = () => shown();
/* Close and Esc: the bar goes, the view stays at the match; the box has the focus again when the bar had it */
export function closeFind() {
  const had = shown() && f.el.contains(document.activeElement);
  reset();
  if (had) document.getElementById("msg")?.focus();
}
function reset() {
  cancel();
  if (f.el) f.el.remove();
  Object.assign(f, { el: null, key: null, q: "", asked: 0, hits: [], first: new Map(), n: new Map(), total: 0, more: false, at: -1, pending: -1 });
  drop();
  if (HL) { CSS.highlights.delete("tf-find"); CSS.highlights.delete("tf-cur"); }
  logWatch?.disconnect(); logWatch = null;
  scrolled?.el.removeEventListener("scroll", scrolled.fn); scrolled = null;
}
/* a key, a new search or the bar closing: the debounce, the answer still awaited and the work still running stop */
function cancel() {
  clearTimeout(f.timer); f.timer = null;
  if (f.asked || f.running) f.cancelled++;
  f.asked = 0; f.running = false; f.job++;
}
const count = t => { if (f.el) f.el.querySelector(".pv-count").textContent = t; paintButtons(); };
const many = () => `${f.total.toLocaleString()}${f.more ? "+" : ""}`;
/* a slice's end: the browser runs (input, paint), then the work goes on; false when the search was cancelled meanwhile */
const slice = async job => {
  await (f.pace ? new Promise(r => setTimeout(r, f.pace)) : globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise(r => setTimeout(r, 0)));
  return job === f.job && shown();
};

/* ---------- asking the backend ---------- */
function search() {
  cancel();
  if (!shown() || f.key !== mounted) return;
  const q = document.getElementById("tf-q").value;
  Object.assign(f, { q, hits: [], first: new Map(), n: new Map(), total: 0, at: -1, pending: -1 }); drop(); markNear();
  if (!q) { count(""); return; }
  f.asked = ++f.seq;
  if (send({ t: "find", sid: current, view: view || null, q, seq: f.asked })) count("…");
  else { f.asked = 0; count(""); }
}
/* `found` (main.js): one for an older query, or another view, is dropped. Its hits are taken in slices, the count
   growing; then the first match below the top of the view is current */
export async function applyFound(m) {
  if (!shown() || m.seq !== f.asked || `${m.sid}|${m.view || ""}` !== f.key) return;
  f.asked = 0;
  const job = ++f.job; f.running = true; f.more = !!m.more;
  let t = performance.now();
  for (const h of m.hits) {
    const n = (h.at || []).length; if (!n) continue;
    if (!f.first.has(h.id)) { f.first.set(h.id, f.hits.length); f.n.set(h.id, 0); }
    f.n.set(h.id, f.n.get(h.id) + n);
    for (let k = 0; k < n; k++) f.hits.push({ id: h.id, k: f.n.get(h.id) - n + k });
    if (performance.now() - t > BUDGET || (f.pace && f.hits.length % 200 < n)) {
      count(`${f.hits.length.toLocaleString()}…`);
      if (!(await slice(job))) return;
      t = performance.now();
    }
  }
  f.total = f.hits.length; f.running = false;
  if (!f.total) { count("No matches"); markNear(); return; }
  const i = firstBelow();
  if (i < 0) { count(`${many()} matches`); markNear(); return; } // none known near the view (a capped answer): Next goes
  go(i);
}

/* ---------- moving ---------- */
/* Enter, ⌘G: the next match (dir 1) or the one before (-1); a query still being typed is asked now */
export function stepFind(dir) {
  if (f.timer) { search(); return; }
  const n = f.hits.length; if (!n || f.running) return;
  go(((f.at < 0 ? (dir > 0 ? -1 : 0) : f.at) + dir + n) % n);
}
function go(i) {
  f.at = i; f.pending = -1;
  count(`${(i + 1).toLocaleString()} of ${many()}`);
  if (land(i)) return;
  if (shownBg()) { if (loadEarlierOutput()) f.pending = i; return; } // the output before what is loaded; land when it is
  jumpTo(mounted, { has: () => { drop(); return onPage() && !!rangeAt(i); }, land: () => land(i) }, () => {});
}
const onPage = () => shown() && f.key === mounted && !!document.getElementById("log");
/* the match on screen: its step or group opened, scrolled near the top when it is off screen, marked current */
function land(i) {
  if (termOn()) return i === f.at && termFind(f.q, i, f.hits.length); // a shell view's terminal selects it (term.js)
  if (!onPage() || i !== f.at) return false;
  const r = rangeAt(i); if (!r) return false;
  const log = document.getElementById("log");
  for (let n = r.startContainer.parentElement; n && n !== log; n = n.parentElement) if (n.tagName === "DETAILS" && !n.open) n.open = true;
  /* a plan on its answered card scrolls in its own box (decision 50): that box first */
  const box = r.startContainer.parentElement?.closest(".plan-box");
  if (box) { const br = box.getBoundingClientRect(), mr = r.getBoundingClientRect(); if (mr.top < br.top || mr.bottom > br.bottom) { box.scrollTop += mr.top - br.top - 8; box.dispatchEvent(new Event("scroll")); } }
  const rr = r.getBoundingClientRect(), lr = log.getBoundingClientRect();
  if (rr.top < lr.top + 4 || rr.bottom > lr.bottom - 4) { log.scrollTop += rr.top - lr.top - GAP; log.dispatchEvent(new Event("scroll")); } // noted as a scroll of yours (ui-state.js)
  markNear();
  return true;
}
/* the first match at or below the top of the view, so typing doesn't jump away; else the nearest above; -1 when
   no match is on the page and the answer was capped, so the nearest one isn't known. The items with matches on
   the page are the tail of the hit list in the log's order: a binary search finds the first one reaching below
   the top, then its matches are looked at */
function firstBelow() {
  if (termOn()) return f.hits.length - 1;
  const top = document.getElementById("log").getBoundingClientRect().top;
  if (shownBg()) { const off = f.hits.length - bgRanges().length, j = bgRanges().findIndex(r => shownRect(r).bottom > top); return j < 0 ? f.hits.length - 1 : j + off; }
  const ids = [...f.first.keys()].filter(id => elsOf(id).length);
  if (!ids.length) return f.more ? -1 : f.hits.length - 1;
  const bottom = id => { const l = elsOf(id); return shownRect(l[l.length - 1]).bottom; };
  let lo = 0, hi = ids.length; // the first id whose last element reaches below the top
  while (lo < hi) { const mid = (lo + hi) >> 1; if (bottom(ids[mid]) > top) hi = mid; else lo = mid + 1; }
  const id = ids[Math.min(lo, ids.length - 1)], s = f.first.get(id), n = f.n.get(id);
  if (lo === ids.length) return s + n - 1; // all above: the last one
  for (let k = 0; k < n; k++) { const r = rangeAt(s + k); if (r && shownRect(r).bottom > top) return s + k; }
  return s + n - 1;
}

/* where a match shows: its own box, or the outermost closed step or group that holds it */
function shownRect(r) {
  let box = null;
  const start = r instanceof Range ? r.startContainer.parentElement : r;
  for (let n = start; n && n.id !== "log"; n = n.parentElement) if (n.tagName === "DETAILS" && !n.open) box = n;
  return (box || r).getBoundingClientRect();
}

/* ---------- on the page: an item's Ranges, the marks ---------- */
/* the log redrew: what was found on the page is found again when needed */
function drop() { f.idx = null; f.own.clear(); f.rc.clear(); f.bg = null; }
/* An item's elements on the page, in the log's order. In a conversation an item's text is in its block (keyed by
   its id: a prompt `you:`, a `!` command `bang:`, an answer `ans:`) and in rows that carry its id (a step's
   data-item or data-step); the index of them is built once per redraw */
const keyId = k => /^(you|bang|ans):/.test(k) ? k.slice(k.indexOf(":") + 1) : k;
function elsOf(id) {
  let own = f.own.get(id); if (own) return own;
  if (!f.idx) {
    f.idx = new Map();
    const log = document.getElementById("log"), inner = log?.querySelector(".log-inner");
    const add = (k, el) => { if (!k) return; const l = f.idx.get(k); if (l) l.push(el); else f.idx.set(k, [el]); };
    if (inner) { for (const b of inner.children) add(keyId(b.dataset.key || ""), b); for (const el of inner.querySelectorAll("[data-item], details[data-step]")) add(el.dataset.item || el.dataset.step, el); }
  }
  own = (f.idx.get(id) || []).filter((el, j, a) => !el.closest('[data-key="live"]') && !a.some(o => o !== el && o.contains(el))); // a row inside its own block counts once; the live line's copy of a step doesn't
  own.sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  f.own.set(id, own);
  return own;
}
const rangesOf = id => { let l = f.rc.get(id); if (!l) f.rc.set(id, l = elsOf(id).flatMap(el => rangesIn(el, f.q))); return l; };
/* In a shell's view the output is the loaded end of what was searched, so its matches are the last ones */
const bgRanges = () => f.bg || (f.bg = [...document.querySelectorAll("#log .bg-run .out")].flatMap(el => rangesIn(el, f.q)));
/* hit i's Range on the page, null while its item isn't loaded */
function rangeAt(i) {
  const h = f.hits[i]; if (!h || termOn()) return null;
  if (shownBg()) { const l = bgRanges(); return l[i - (f.hits.length - l.length)] || null; }
  const l = rangesOf(h.id);
  return l.length ? l[Math.min(h.k, l.length - 1)] : null;
}
/* the marks: every match within a screen above and below the view (its blocks found by a binary search), and the
   current one */
function markNear() {
  if (!HL) return;
  const log = document.getElementById("log"), inner = log?.querySelector(".log-inner");
  if (termOn() && f.at < 0) termFindClear();
  if (!f.hits.length || !onPage() || termOn() || !inner) { CSS.highlights.delete("tf-find"); mark(); return; }
  let all;
  if (shownBg()) all = bgRanges();
  else {
    const lr = log.getBoundingClientRect(), lo = lr.top - lr.height, hi = lr.bottom + lr.height, bs = inner.children, seen = new Set();
    let a = 0, b = bs.length;
    while (a < b) { const mid = (a + b) >> 1; if (bs[mid].getBoundingClientRect().bottom >= lo) b = mid; else a = mid + 1; }
    all = [];
    const take = id => { if (!id || seen.has(id) || !f.n.has(id)) return; seen.add(id); all.push(...rangesOf(id)); };
    for (let j = a; j < bs.length && bs[j].getBoundingClientRect().top <= hi; j++) {
      take(keyId(bs[j].dataset.key || ""));
      for (const el of bs[j].querySelectorAll("[data-item], details[data-step]")) take(el.dataset.item || el.dataset.step);
    }
  }
  if (all.length) CSS.highlights.set("tf-find", new Highlight(...all)); else CSS.highlights.delete("tf-find");
  mark();
}
function mark() {
  if (!HL) return;
  const r = f.at >= 0 ? rangeAt(f.at) : null;
  if (r) CSS.highlights.set("tf-cur", new Highlight(r)); else CSS.highlights.delete("tf-cur");
}
/* the Ranges of q in an element's text, across its text nodes, in one walk */
function rangesIn(el, q) {
  const hits = findIn(el.textContent, q); if (!hits.length) return [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), out = [];
  let n = walk.nextNode(), pos = 0, h = 0, r = null;
  while (n && h < hits.length) {
    const end = pos + n.data.length, [from, to] = hits[h];
    if (!r && from < end) { r = document.createRange(); r.setStart(n, from - pos); }
    if (r && to <= end) { r.setEnd(n, to - pos); out.push(r); r = null; h++; continue; }
    pos = end; n = walk.nextNode();
  }
  return out;
}

/* the log redrew a block (an earlier page, new items, a shell's output) or scrolled: the marks near the view again,
   and a match that waited for earlier output */
let logWatch = null, scrolled = null;
function watchLog() {
  const log = document.getElementById("log"), inner = log?.querySelector(".log-inner"); if (!inner) return;
  logWatch = new MutationObserver(() => {
    if (!shown()) return reset();
    drop();
    if (f.paintAt) return;
    f.paintAt = requestAnimationFrame(() => {
      f.paintAt = 0;
      if (f.pending >= 0 && f.pending === f.at) { if (land(f.at)) f.pending = -1; else if (shownBg() && !loadEarlierOutput()) f.pending = -1; }
      else markNear();
    });
  });
  logWatch.observe(inner, { childList: true });
  scrolled = { el: log, fn: () => { if (f.scrollAt || !f.hits.length) return; f.scrollAt = requestAnimationFrame(() => { f.scrollAt = 0; markNear(); }); } };
  log.addEventListener("scroll", scrolled.fn, { passive: true });
}
/* a view switch replaces the panel, and the bar with it */
new MutationObserver(() => { if (f.el && !f.el.isConnected) reset(); }).observe(document.getElementById("conv"), { childList: true });

/* ---------- keys (keys.js, before the session keys) ---------- */
export function findKey(e) {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, cmd = e.metaKey && !e.ctrlKey && !e.altKey;
  if (cmd && !e.shiftKey && k === "f") { e.preventDefault(); openFind(); return true; }
  if (!shown()) return false;
  if (cmd && k === "g") { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); return true; }
  if (e.target.id !== "tf-q") return false;
  if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); return true; }
  if (e.key === "Escape") { e.preventDefault(); closeFind(); return true; }
  return false;
}
