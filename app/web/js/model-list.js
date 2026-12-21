/* The model list (Plumie P3.16, decision 31): the chat menu's "Change model…" opens it under the header's arrow
   (chat-head.js), and `/model` typed in the box opens the same one (composer.js). Its rows are the session's
   folder's models (the menu the backend reads, sdk.ts); the selected row shows its thinking levels, the chosen
   one boxed. ↓ ↑ move, ← → pick a level, Enter or Space sets both; Tab, Esc (keys.js through escapeHead) and a
   press outside close it. A choice applies from the next message (setModel; the backend stores it per session).
   This module holds only page state: which chat's list is open, its selected row and level. */
import { store, cur, perChat } from "./state.js";
import { act } from "./connection.js";
import { esc, modelLabel } from "./format.js";

/* the session's folder's menu (the backend leaves out internal commands, sdk.ts) */
export const menuOf = s => store.menu[s?.cwd ?? ""] || { models: [], commands: [] };
/* the session's model (its choice, else the transcript's requestedModel) matched to a menu row by value or resolved id */
const modelOf = s => { const v = s?.model; const ms = menuOf(s).models; return (v && (ms.find(x => x.value === v) || ms.find(x => x.resolved === v))) || (!v ? ms.find(x => x.value === "default") : null) || null; };
const modelValue = s => modelOf(s)?.value ?? s?.model ?? "default";
/* what runs, for the menu item: "Opus 5.5, Medium". Default names the model it runs (the CLI's "currently …"); the
   list marks Default. No menu row yet (a folder's first launch): a name from the id (format.js) */
export function modelName(s = cur()) {
  const m = modelOf(s), cm = (m?.description || "").match(/currently ([^()]+)/);
  const name = !m ? modelLabel(s?.model) : m.value === "default" && cm ? cm[1].trim() : m.name;
  return `${name}${s?.effort ? `, ${s.effort.charAt(0).toUpperCase()}${s.effort.slice(1)}` : ""}`;
}

const ml = { sid: null, sel: 0, eff: null }; // the list open for this chat, its selected row and level
perChat({ rekey(from, to) { if (ml.sid === from) ml.sid = to; }, drop(sid) { if (ml.sid === sid) ml.sid = null; } }); // state.js
export const modelListShown = () => ml.sid !== null && ml.sid === cur()?.id;
/* the rows drawn, the first ROWS models: the keys and a pick move only through these */
const ROWS = 40;
const items = () => menuOf(cur()).models.slice(0, ROWS);
/* the selected model's level: the session's, when that model has it */
const effortFor = m => { const s = cur(), lv = m?.effort || []; return s?.effort && lv.includes(s.effort) ? s.effort : null; };
const effortRow = m => `<span class="eff" role="radiogroup" aria-label="Thinking"><span class="eff-l">Thinking</span>${m.effort.map(l =>
  `<span class="eff-o" role="radio" data-eff="${esc(l)}" aria-checked="${l === ml.eff}">${esc(l)}</span>`).join("")}</span>`;
function rowsHTML() {
  const its = items(), v = modelValue(cur());
  if (!its.length) return `<div class="empty">No models to choose from yet</div>`;
  return its.map((it, i) => `<div class="it" role="option" data-i="${i}" aria-selected="${i === ml.sel}"><span class="n">${it.value === v ? "❯ " : "  "}${esc(it.name)}</span><span class="d">${esc(it.description || "")}</span>${i === ml.sel && (it.effort || []).length ? effortRow(it) : ""}</div>`).join("");
}
/* the list's markup in the header (chat-head.js draws it on every render, hidden while closed); data-k keeps its
   focus across a render (keepFields) */
export function modelListHTML() {
  const open = modelListShown();
  return `<div class="slash mlist" id="model-list" tabindex="-1" data-k="models" aria-label="Model"${open ? "" : " hidden"}>`
    + (open ? `<div class="head"><span class="title">Model</span><button class="btn quiet" type="button" data-ml-close tabindex="-1">Close</button></div><div class="rows" role="listbox" aria-label="Model">${rowsHTML()}</div>` : "")
    + `</div>`;
}
const el = () => document.getElementById("model-list");
function draw() {
  const r = el()?.querySelector(".rows"); if (!r) return;
  r.innerHTML = rowsHTML();
  r.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
}
/* opens on the session's model with its level; the list takes the focus, so its keys work at once */
export function openModelList() {
  const s = cur(); if (!s) return false;
  const box = el(); if (!box) return false;
  ml.sid = s.id; ml.sel = Math.max(0, items().findIndex(m => m.value === modelValue(s))); ml.eff = effortFor(items()[ml.sel]);
  box.outerHTML = modelListHTML();
  draw(); el()?.focus({ preventScroll: true });
  return true;
}
/* closes it in place; `refocus` puts the focus on the header's arrow, as the menu does */
export function closeModelList(refocus = false) {
  if (ml.sid === null) return false;
  const was = modelListShown(); ml.sid = null;
  const box = el(); if (box) { box.hidden = true; box.innerHTML = ""; }
  if (refocus && was) document.querySelector("[data-head-menu]")?.focus({ preventScroll: true });
  return was;
}
/* a pick: stored per session and applied to a running process from the next message (setModel, the level through
   applyFlagSettings); the focus goes back to the box */
function pick() {
  const s = cur(), it = items()[ml.sel]; if (!s || !it) return;
  const effort = (it.effort || []).includes(ml.eff) ? ml.eff : null;
  closeModelList();
  act({ t: "setModel", sid: s.id, model: it.value, effort });
  (document.getElementById("msg") || document.querySelector("[data-head-menu]"))?.focus({ preventScroll: true });
}

const conv = document.getElementById("conv");
/* a press inside keeps the list's focus; on a row it picks (on a level of the selected row, that level too) */
conv.addEventListener("mousedown", e => {
  const box = e.target.closest?.("#model-list"); if (!box) return;
  e.preventDefault();
  if (e.target.closest("[data-ml-close]")) return;
  const row = e.target.closest(".it"); if (!row) return;
  const i = +row.dataset.i, lv = e.target.closest("[data-eff]");
  if (i === ml.sel && lv) ml.eff = lv.dataset.eff; else if (i !== ml.sel) { ml.sel = i; ml.eff = effortFor(items()[i]); }
  pick();
});
conv.addEventListener("click", e => { if (e.target.closest?.("#model-list [data-ml-close]")) closeModelList(true); });
/* the pointer moves the selection, so the level row follows it and can be clicked */
conv.addEventListener("mousemove", e => {
  const row = e.target.closest?.("#model-list .it"); if (!row) return;
  const i = +row.dataset.i; if (i !== ml.sel) { ml.sel = i; ml.eff = effortFor(items()[i]); draw(); }
});
/* a press anywhere else closes it (WebKit doesn't focus a clicked button, so no blur does) */
document.addEventListener("mousedown", e => { if (ml.sid !== null && !e.target.closest?.("#model-list")) closeModelList(); }, true);
/* the focus leaving it (a letter typed into the box) closes it */
conv.addEventListener("focusout", e => {
  if (ml.sid === null || !e.target.closest?.("#model-list")) return;
  const to = e.relatedTarget;
  if (to && !to.closest?.("#model-list")) closeModelList();
});
conv.addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey || !e.target.closest?.("#model-list") || !modelListShown()) return;
  const its = items();
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault(); if (!its.length) return;
    ml.sel = (ml.sel + (e.key === "ArrowDown" ? 1 : -1) + its.length) % its.length; ml.eff = effortFor(its[ml.sel]); draw();
  } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && (its[ml.sel]?.effort || []).length) {
    e.preventDefault();
    const lv = its[ml.sel].effort, i = lv.indexOf(ml.eff), step = e.key === "ArrowRight" ? 1 : -1;
    ml.eff = i < 0 ? lv[step > 0 ? 0 : lv.length - 1] : lv[Math.min(lv.length - 1, Math.max(0, i + step))]; draw();
  } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
  else if (e.key === "Tab") { e.preventDefault(); closeModelList(true); }
});
