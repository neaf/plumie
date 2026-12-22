/* Paths in Claude's replies (R5.9, 2026-11-25; Plumie P5.4): an inline code span that looks like a path (md.js
   pathCandidate, marked `data-pc`) is asked about once, in one `resolvePaths {sid, paths}` per render, and the answer is
   kept per session until the chat is shown again (a file moved or put back meanwhile reads as it is now). One that is
   there gets `path-ok`, its absolute path and kind, and the link look; a plain click opens it as a file line's Open
   does (made-files.js openFile), a folder through `open`. One that isn't there stays plain text. */
import { request } from "./connection.js";
import { current, perChat, rekeyIn, dropIn } from "./state.js";
import { openFile } from "./made-files.js";

const AGAIN_MS = 30000; // a path that wasn't there is asked again after this, once a render shows it
const known = new Map(); // sid -> Map(candidate -> {path, kind} | {missing: at} | "asked")
let shown = null; // the chat the answers were last applied in: another one shown asks afresh (P5.7)
/* the answers follow a new id, so a reply in flight still lands, and go with a closed chat (state.js perChat) */
perChat({
  rekey(from, to) { rekeyIn(known, from, to); if (shown === from) shown = to; },
  drop(sid) { dropIn(known, sid); if (shown === sid) shown = null; },
});

function mark(el, st) {
  el.dataset.pr = "1";
  if (!st || !st.path) return;
  el.classList.add("path-ok"); el.dataset.path = st.path; el.dataset.kind = st.kind;
  el.setAttribute("role", "link"); el.title = "Open";
}
/* the spans not handled yet: what is known is applied, the rest asked in one request */
function scan() {
  queued = 0;
  const sid = current; if (!sid) return;
  if (sid !== shown) { shown = sid; known.clear(); } // only the chat on screen keeps answers: one shown again asks afresh
  const els = document.querySelectorAll("#log code[data-pc]:not([data-pr])"); if (!els.length) return;
  let m = known.get(sid); if (!m) known.set(sid, (m = new Map()));
  const ask = new Set(), now = Date.now();
  for (const el of els) {
    const p = el.dataset.pc, st = m.get(p);
    if (st === "asked") continue;
    if (st && (st.path || now - st.missing < AGAIN_MS)) { mark(el, st); continue; }
    ask.add(p);
  }
  if (!ask.size) return;
  const paths = [...ask].slice(0, 200);
  paths.forEach(p => m.set(p, "asked"));
  if (!request({ t: "resolvePaths", sid, paths })) paths.forEach(p => m.delete(p));
}
let queued = 0;
const later = () => { if (!queued) queued = requestAnimationFrame(scan); };
/* the log is made again with each view (transcript.js renderConv): the observer is on the conversation's panel */
new MutationObserver(() => { if (document.querySelector("#log code[data-pc]:not([data-pr])")) later(); })
  .observe(document.getElementById("conv"), { childList: true, subtree: true });

/* the backend's answer (main.js); a late one for a chat no longer shown is dropped */
export function applyPathState(m) {
  const map = known.get(m.sid); if (!map) return;
  const now = Date.now();
  for (const s of m.states || []) if (s && typeof s.p === "string") map.set(s.p, s.path ? { path: s.path, kind: s.kind } : { missing: now });
  if (m.sid !== current) return;
  for (const el of document.querySelectorAll("#log code[data-pc]:not([data-pr])")) {
    const st = map.get(el.dataset.pc);
    if (st && st !== "asked") mark(el, st);
  }
}

/* a plain click opens it; a drag across it still selects its text */
document.addEventListener("click", e => {
  const el = e.target.closest && e.target.closest("#log code.path-ok"); if (!el) return;
  if (getSelection()?.toString()) return;
  e.preventDefault(); e.stopPropagation();
  if (el.dataset.kind === "folder") request({ t: "open", path: el.dataset.path });
  else openFile(el);
}, true);
