/* The mode list (Plumie P3.18, decision 44): the chat menu's "Change mode…" opens it under the header's arrow
   (chat-head.js), and the Actions list's row of the same name opens the same one (composer.js). Its rows are the
   modes the backend offers for the chat (`session.modes`, what your Claude Code settings allow), each with its plain
   name and what it means for you; the current one (`session.mode`) is marked. ↓ ↑ move, Enter or Space picks; Tab,
   Esc (keys.js through escapeHead) and a press outside close it. A pick goes to the backend (setMode), which owns the
   mode: a running Claude takes it from its next step, a stopped chat at its next start.
   This module holds only page state: which chat's list is open and its selected row. */
import { cur, perChat } from "./state.js";
import { act } from "./connection.js";
import { esc } from "./format.js";

/* the plain names and what each mode means (docs/plumie-requirements.md, the word table) */
const MODES = {
  default: { name: "Ask each time", d: "Asks before each edit or command" },
  acceptEdits: { name: "Accept edits", d: "Edits files freely; asks before commands" },
  plan: { name: "Plan first", d: "Plans; changes nothing till you approve" },
  auto: { name: "Auto", d: "Runs what's safe; asks when it can't tell" },
  dontAsk: { name: "Don't ask", d: "Only what your rules allow; refuses the rest" },
  bypassPermissions: { name: "Skip all permission checks", d: "Runs anything without asking", risky: true },
};
/* what the chat runs in, for the menu item: "Auto"; "" until the backend knows */
export const modeName = (s = cur()) => MODES[s?.mode]?.name ?? "";

const ml = { sid: null, sel: 0 }; // the list open for this chat, and its selected row
perChat({ rekey(from, to) { if (ml.sid === from) ml.sid = to; }, drop(sid) { if (ml.sid === sid) ml.sid = null; } }); // state.js
export const modeListShown = () => ml.sid !== null && ml.sid === cur()?.id;
const items = () => (cur()?.modes || []).filter(m => MODES[m]);
function rowsHTML() {
  const its = items(), now = cur()?.mode;
  if (!its.length) return `<div class="empty">No modes to choose from yet</div>`;
  return its.map((m, i) => { const x = MODES[m]; return `<div class="it${x.risky ? " risky" : ""}" role="option" data-i="${i}" data-mode="${m}" aria-selected="${i === ml.sel}"${m === now ? ' aria-current="true"' : ""}><span class="n">${m === now ? "❯ " : "  "}${esc(x.name)}</span><span class="d">${x.risky ? "<b>Risky:</b> " : ""}${esc(x.d)}</span></div>`; }).join("");
}
/* the list's markup in the header (chat-head.js draws it on every render, hidden while closed) */
export function modeListHTML() {
  const open = modeListShown();
  return `<div class="slash mlist modes" id="mode-list" tabindex="-1" data-k="modes" aria-label="Mode"${open ? "" : " hidden"}>`
    + (open ? `<div class="head"><span class="title">Mode</span><button class="btn quiet" type="button" data-mo-close tabindex="-1">Close</button></div><div class="rows" role="listbox" aria-label="Mode">${rowsHTML()}</div>` : "")
    + `</div>`;
}
const el = () => document.getElementById("mode-list");
function draw() {
  const r = el()?.querySelector(".rows"); if (!r) return;
  r.innerHTML = rowsHTML();
  r.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
}
/* opens on the chat's mode; the list takes the focus, so its keys work at once */
export function openModeList() {
  const s = cur(); if (!s) return false;
  const box = el(); if (!box) return false;
  ml.sid = s.id; ml.sel = Math.max(0, items().indexOf(s.mode));
  box.outerHTML = modeListHTML();
  draw(); el()?.focus({ preventScroll: true });
  return true;
}
/* closes it in place; `refocus` puts the focus on the header's arrow, as the menu does */
export function closeModeList(refocus = false) {
  if (ml.sid === null) return false;
  const was = modeListShown(); ml.sid = null;
  const box = el(); if (box) { box.hidden = true; box.innerHTML = ""; }
  if (refocus && was) document.querySelector("[data-head-menu]")?.focus({ preventScroll: true });
  return was;
}
/* a pick goes to the backend, which answers with the chat's new mode (or a toast why not); the focus goes to the box */
function pick() {
  const s = cur(), m = items()[ml.sel]; if (!s || !m) return;
  closeModeList();
  act({ t: "setMode", sid: s.id, mode: m });
  (document.getElementById("msg") || document.querySelector("[data-head-menu]"))?.focus({ preventScroll: true });
}

const conv = document.getElementById("conv");
conv.addEventListener("mousedown", e => {
  if (!e.target.closest?.("#mode-list")) return;
  e.preventDefault(); // a press inside keeps the list's focus
  if (e.target.closest("[data-mo-close]")) return;
  const row = e.target.closest(".it"); if (!row) return;
  ml.sel = +row.dataset.i; pick();
});
conv.addEventListener("click", e => { if (e.target.closest?.("#mode-list [data-mo-close]")) closeModeList(true); });
conv.addEventListener("mousemove", e => {
  const row = e.target.closest?.("#mode-list .it"); if (!row) return;
  const i = +row.dataset.i; if (i !== ml.sel) { ml.sel = i; draw(); }
});
/* a press anywhere else closes it (WebKit doesn't focus a clicked button, so no blur does) */
document.addEventListener("mousedown", e => { if (ml.sid !== null && !e.target.closest?.("#mode-list")) closeModeList(); }, true);
conv.addEventListener("focusout", e => {
  if (ml.sid === null || !e.target.closest?.("#mode-list")) return;
  const to = e.relatedTarget;
  if (to && !to.closest?.("#mode-list")) closeModeList();
});
conv.addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey || !e.target.closest?.("#mode-list") || !modeListShown()) return;
  const its = items();
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault(); if (!its.length) return;
    ml.sel = (ml.sel + (e.key === "ArrowDown" ? 1 : -1) + its.length) % its.length; draw();
  } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
  else if (e.key === "Tab") { e.preventDefault(); closeModeList(true); }
});
