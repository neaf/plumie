/* Where a chat works (Plumie P2.2, P2.3, P2.6, P7.8), in place above the message box: this module alone fills the
   dock's own part (`#dock-own`, transcript.js), between the conversation and the box, never over the box. A new
   chat starts with no folder (decisions 47, 57): while it has none the list is always shown (renderDockOwn opens it
   on every render), with no Cancel, and Esc or a press outside don't close it; Close chat is the only way out
   without a pick. Until the pick the box takes no typing (composer.js) and the focus is the list's own (`#fl-card`,
   focusList), so ↓ and ↑ go to its rows; the pick gives the box the focus. Nothing is preselected, and only a
   click, or Enter or Space on a row the user moved to, picks (2026-12-09). The list: the folders you added, the one used last first, each with "Remove from list" (a
   missing one dimmed, read "Moved or deleted", with only Remove, and can't be picked), then "Add a folder…", which
   opens the Mac folder picker (folder-pick.js), "Cancel" once a folder is picked, and last, across a 1px line,
   "Make a new folder for this chat". After a pick "Works in" names the folder with "Change", which, or "Continue in
   another folder" on a chat whose folder was moved or deleted, opens the list again. A pick closes it; so do
   Cancel, Esc (keys.js) and a press outside it once a folder is picked. Then ↑ on the box's first line goes to the
   list's top (or the picked row), ↑ and ↓ move in it, ↓ from its last row goes back to the box. No path is ever shown: a folder is
   its name, and "in <the folder it sits in>" when two share a name.
   This module owns the list of added folders (kept by the backend as the page's ui state, `ui.folders`, ui-state.js)
   and which chat's list is open. The backend owns the chat's folder (its meta's `cwd`, '' while a new chat has none
   or waits for a folder of its own, then `newFolder`) and makes the new folders: a chat with "A new folder for this
   chat" asks for one inside the chats folder (`newFolder`, folders.ts makeDated), made with its first message. Each
   folder of the list gets one check per opening (`checkFolders`, chosen: you picked it). */
import { cur, store, isEmptyChat, needsFolder, folderName, perChat } from "./state.js";
import { request, act } from "./connection.js";
import { esc } from "./format.js";
import { pickFolder } from "./folder-pick.js";
import { toast } from "./toast.js";

/* The chats folder (Plumie decision 10): `~/Plumie`, or the folder the page's host names (window.PLUMIE_CHATS_DIR: the
   shell from the PLUMIE_CHATS_DIR environment variable, the page checks for their state folder, cdp.mjs) */
export const chatsDir = () => (typeof window.PLUMIE_CHATS_DIR === "string" && window.PLUMIE_CHATS_DIR) || "~/Plumie";

/* `confirm`: Change folder's question before a chat with messages moves ({ sid, path, newFolder, name, error, busy });
   `probe`: a typed `/cd <path>` waiting for its folder's check ({ sid, path }) */
export const fl = { sid: null, mode: null, added: [], gone: new Map(), error: "", busy: false, changed: () => {}, confirm: null, probe: null };
/* the list, Change folder's question and a typed `/cd` follow a new id; a closed chat's go (state.js perChat) */
perChat({
  rekey(from, to) { for (const o of [fl, fl.confirm, fl.probe]) if (o?.sid === from) o.sid = to; },
  drop(sid) {
    if (fl.sid === sid) { fl.sid = null; fl.mode = null; fl.error = ""; }
    if (fl.confirm?.sid === sid) fl.confirm = null;
    if (fl.probe?.sid === sid) fl.probe = null;
  },
});
export const folderListShown = () => !!fl.sid && fl.sid === cur()?.id;
/* a new chat with no folder: its list can't be closed, only Close chat ends it (decision 47) */
const mustPick = s => needsFolder(s) && !s.gone;
/* the list a button opened, which a reload brings back (ui-state.js); a chat with no folder shows its own anyway */
export const folderListOpened = () => folderListShown() && !mustPick(cur());
let picked = () => {};
/* composer.js: the box takes the focus once the chat has its folder */
export function onPicked(fn) { picked = fn; }
const NEW = "Make a new folder for this chat";
const MAX = 100; // ui-state.ts FOLDERS_MAX

/* the stored list (ui-state.js, from hello) and the hook that stores a change */
export function setAdded(list, changed) {
  if (Array.isArray(list)) fl.added = list.filter(p => typeof p === "string" && p);
  if (changed) fl.changed = changed;
}
/* the same folder written two ways: `~/x` (the backend's) and `/Users/me/x` (the picker's) */
export const samePath = (a, b) => !!a && !!b && (a === b || (a.startsWith("~/") && b.endsWith(a.slice(1))) || (b.startsWith("~/") && a.endsWith(b.slice(1))));

/* Change (mode "choose", a new chat), Continue in another folder (mode "continue", a chat whose folder is gone) or
   Change folder after the first message (mode "move", decision 61: a pick asks first) */
export function showFolderList({ sid, mode }) {
  if (!store.sessions.has(sid)) return;
  Object.assign(fl, { sid, mode, error: "", busy: false, gone: new Map() });
  checkAll();
  renderDockOwn();
}
/* New chat: the list, unless a folder is picked (decision 47) */
export function askFolder(s) {
  if (!mustPick(s)) return false;
  if (!folderListShown()) showFolderList({ sid: s.id, mode: "choose" });
  return true;
}
/* the list's stops the arrows move through, top to bottom: the folders, Add a folder…, the new folder last (Tab
   reaches the other buttons too) */
const stops = () => [...document.querySelectorAll("#fl-card .fo-pick:not(:disabled), #fl-card [data-fl-add]:not(:disabled)")];
/* A chat with no folder (composer.js focusBox): the focus goes to the list itself, no row of it, so nothing is
   picked or marked until ↓, ↑ or Tab moves to a row (decision 57); a focus already in the list stays. Else ↑ from
   the box's first line: the picked row, else the top one (the folder used last, or Add a folder…), never the new
   folder's row first */
export function focusList() {
  if (!folderListShown()) return false;
  const card = document.getElementById("fl-card");
  if (mustPick(cur())) {
    if (card && !card.contains(document.activeElement)) card.focus({ preventScroll: true });
    return !!card;
  }
  const all = stops(), on = document.querySelector("#fl-card .fo.on .fo-pick");
  const b = on || all[0];
  if (!b) return false;
  b.focus({ preventScroll: true }); b.scrollIntoView({ block: "nearest" });
  return true;
}
export function hideFolderList() {
  if (endMove()) return true;
  if (!fl.sid || mustPick(cur())) return false;
  fl.sid = null; fl.mode = null; fl.error = "";
  renderDockOwn();
  return true;
}
/* the list a reload had open (ui-state.js) */
export function restoreFolderList(u) {
  const s = u.sid && store.sessions.get(u.sid);
  if (s) showFolderList({ sid: s.id, mode: s.gone ? "continue" : "choose" });
}
/* one check of each folder of the list, per opening */
function checkAll() { if (fl.added.length) request({ t: "checkFolders", paths: fl.added, chosen: true }); }
/* a new hello: the checks asked on the old socket get no answer */
export function foldersAgain() { if (fl.sid) checkAll(); }
/* the checks' answers (main.js) */
export function applyFolderState(m) {
  const pr = fl.probe, st = pr && (m.states || []).find(x => x.path === pr.path);
  if (st) { fl.probe = null; if (cur()?.id === pr.sid) { if (st.gone) toast(noFolder(pr.path)); else askMove(cur(), pr.path, false); } }
  let hit = false;
  for (const st of m.states || []) if (fl.added.includes(st.path)) { fl.gone.set(st.path, Boolean(st.gone)); hit = true; }
  if (hit) renderDockOwn();
}

/* ---------- drawing ---------- */
export function rows() {
  const named = fl.added.map(p => ({ path: p, name: folderName(p) || p, gone: fl.gone.get(p) === true }));
  for (const r of named) r.parent = named.some(x => x !== r && x.name === r.name) ? folderName(r.path.slice(0, r.path.length - r.name.length)) || null : null;
  return named;
}
const rowName = r => `${esc(r.name)}${r.parent ? `<small>in ${esc(r.parent)}</small>` : ""}${r.gone ? "<small>Moved or deleted</small>" : ""}`;
function listHTML(s) {
  /* the folder this chat would work in: a new chat's own choice, none before a pick; continuing, none: nothing is
     ever preselected (decision 47, 2026-12-09) */
  const on = fl.mode === "choose" ? (s.cwd || (s.newFolder ? "" : null)) : fl.mode === "move" ? s.cwd : null;
  const title = fl.mode === "continue" ? "Continue in a folder" : fl.mode === "move" ? "Change folder" : "Where this chat works";
  const list = rows();
  const html = list.map((r, i) => `<div class="fo${samePath(r.path, on) ? " on" : ""}${r.gone ? " gone" : ""}" role="listitem">
      <button class="fo-pick" type="button" data-fl-pick="${i}"${r.gone ? " disabled" : ""}><span class="radio" aria-hidden="true"></span><span class="n">${rowName(r)}</span></button>
      <button class="btn sm quiet" type="button" data-fl-remove="${i}">Remove from list</button></div>`).join("");
  return `<div class="fl-card" id="fl-card" role="group" aria-label="${title}" tabindex="-1">
    <div class="fl-h"><b>${title}</b></div>
    <div class="fl-b">${list.length ? `<div class="fo-list" role="list">${html}</div>` : ""}
    ${fl.error ? `<p class="fl-err" role="alert">${esc(fl.error)}</p>` : ""}
    <div class="acts"><button class="btn sm" type="button" data-fl-add${fl.busy ? " disabled" : ""}>Add a folder…</button>${mustPick(s) ? "" : `<button class="btn sm quiet" type="button" data-fl-cancel>Cancel</button>`}</div>
    <div class="fo-new"><div class="fo${on === "" ? " on" : ""}"><button class="fo-pick" type="button" data-fl-pick="new"><span class="radio" aria-hidden="true"></span><span class="n">${NEW}</span></button><span></span></div></div></div>
  </div>`;
}
/* "Works in: …" over a new chat's box (P2.2), once a folder is picked: the folder with Change while the list is
   closed; before a pick the list alone (decision 47) */
function worksHTML(s) {
  const shown = folderListShown();
  if (needsFolder(s)) return "";
  const name = s.cwd ? esc(folderName(s.cwd)) : "a new folder for this chat";
  return `<div class="wk" id="works">Works in: <b>${name}</b>${shown ? "" : `<button class="link" type="button" data-fl-change>Change</button>`}</div>`;
}
/* the dock's own part, after each render of the view (transcript.js renderHeader) and each change here */
export function renderDockOwn() {
  const el = document.getElementById("dock-own"), s = cur(); if (!el) return;
  if (fl.sid && (!s || fl.sid !== s.id)) { fl.sid = null; fl.mode = null; } // another chat on screen: the list closes
  if (fl.sid && fl.mode === "continue" && !s.gone) { fl.sid = null; fl.mode = null; } // continued: the box is back
  if (fl.sid && fl.mode === "choose" && !isEmptyChat(s)) { fl.sid = null; fl.mode = null; } // its first message went
  if (!fl.sid && mustPick(s)) { Object.assign(fl, { sid: s.id, mode: "choose", error: "", busy: false, gone: new Map() }); checkAll(); } // no folder yet: always the list (decision 47)
  if (fl.confirm && (!s || fl.confirm.sid !== s.id)) fl.confirm = null; // another chat on screen: the question goes
  const html = (s && fl.sid ? listHTML(s) : "") + (s && fl.confirm ? confirmHTML(fl.confirm) : "") + (s && isEmptyChat(s) && !s.gone ? worksHTML(s) : "");
  if (el.dataset.html === html) return;
  /* a focus in the list stays on the same stop when it is drawn again (a folder's check, Add a folder…'s wait) */
  const a = document.activeElement, at = a && el.contains(a) ? focusKey(a) : null;
  el.innerHTML = html; el.dataset.html = html;
  const back = at && el.querySelector(at);
  if (back && !back.disabled) back.focus({ preventScroll: true });
  else if (at && folderListShown()) focusList(); // its stop went (Add a folder… while busy): the list keeps the focus
}
const focusKey = a => a.id === "fl-card" ? "#fl-card" : a.dataset.flPick !== undefined ? `[data-fl-pick="${a.dataset.flPick}"]`
  : a.dataset.flRemove !== undefined ? `[data-fl-remove="${a.dataset.flRemove}"]` : a.hasAttribute("data-fl-add") ? "[data-fl-add]"
  : a.hasAttribute("data-fl-cancel") ? "[data-fl-cancel]" : a.hasAttribute("data-fl-change") ? "[data-fl-change]"
  : a.hasAttribute("data-fl-go") ? "[data-fl-go]" : a.hasAttribute("data-fl-stay") ? "[data-fl-stay]" : "#fl-card";

/* ---------- Change folder (`/cd`, the chat menu's and the `/` list's "Change folder…", decision 61) ----------
   Before the first message it is the folder list's Change: no argument opens the list, a path picks that folder or
   says it isn't there. After it a Claude Code session's folder can't change in place (and the CLI's own `/cd`
   isn't available through the SDK, docs/Agent SDK.md): the chat goes on in the new folder as a chat whose folder
   is gone does (`continueSession`, R3.11), after a question in place, as Close chat's confirm asks: "Continue
   this chat in <folder>? Claude works there from the next message.", which needs a second press, or Enter, on
   Continue. No argument opens the list (mode "move"), whose pick asks the same. A typed path is checked once
   (`checkFolders`), never searched for (P2.3). A chat a terminal holds is refused, as Rename is. */
const TERMINAL = "This chat is open in a terminal. Change its folder there, or bring it back to Plumie first.";
const noFolder = p => `There's no folder ${p}.`;
export const movable = s => Boolean(s) && !s.state?.detail?.terminal;
export const CANT_MOVE = TERMINAL;
/* `~`, `~/…` and `/…` as typed; any other path from the chat's folder; `.` and `..` folded. null: no folder to start from */
export function resolvePath(arg, base) {
  let p = String(arg).trim().replace(/^(["'])(.*)\1$/, "$2");
  if (!p) return "";
  if (p !== "~" && !p.startsWith("~/") && !p.startsWith("/")) { if (!base) return null; p = `${base.replace(/\/+$/, "")}/${p}`; }
  const home = p.startsWith("~"), out = [];
  for (const x of (home ? p.slice(1) : p).split("/")) { if (!x || x === ".") continue; if (x === "..") out.pop(); else out.push(x); }
  return home ? (out.length ? `~/${out.join("/")}` : "~") : `/${out.join("/")}`;
}
export function changeFolder(arg = "") {
  const s = cur(); if (!s || s.gone) { if (s?.gone) showFolderList({ sid: s.id, mode: "continue" }); return; }
  const empty = isEmptyChat(s);
  if (!empty && !movable(s)) { toast(TERMINAL); return; }
  const path = resolvePath(arg, s.cwd);
  if (path === null) { toast("Type a folder that starts with ~ or /, or pick one from the list."); return; }
  if (!path) { endMove(); showFolderList({ sid: s.id, mode: empty ? "choose" : "move" }); focusList(); return; }
  if (empty) {
    act({ t: "chooseFolder", sid: s.id, cwd: path }, { done: ok => { if (ok) { keep(path); hideFolderList(); if (cur()?.id === s.id) picked(); } } });
    return;
  }
  if (samePath(path, s.cwd) || path === s.cwd) { toast(`This chat already works in ${folderName(path)}.`); return; }
  fl.probe = { sid: s.id, path };
  request({ t: "checkFolders", paths: [path], chosen: true });
}
/* the question, in place over the box; the focus on Continue */
function askMove(s, path, newFolder) {
  fl.sid = null; fl.mode = null; fl.error = "";
  fl.confirm = { sid: s.id, path, newFolder, name: newFolder ? "a new folder of its own" : folderName(path) || path, error: "", busy: false };
  renderDockOwn();
  document.querySelector("#fl-confirm [data-fl-go]")?.focus({ preventScroll: true });
}
const confirmHTML = c => `<div class="fl-card fl-confirm" id="fl-confirm" role="group" aria-label="Change folder">
    <div class="fl-b"><p class="fl-q">Continue this chat in <b>${esc(c.name)}</b>? Claude works there from the next message.</p>
    ${c.error ? `<p class="fl-err" role="alert">${esc(c.error)}</p>` : ""}
    <div class="acts"><button class="btn sm primary" type="button" data-fl-go${c.busy ? " disabled" : ""}>Continue</button><button class="btn sm quiet" type="button" data-fl-stay>Cancel</button></div></div>
  </div>`;
function goMove() {
  const c = fl.confirm, s = cur(); if (!c || !s || c.sid !== s.id || c.busy) return;
  c.busy = true; c.error = ""; renderDockOwn();
  const where = c.newFolder ? { cwd: chatsDir(), newFolder: true } : { cwd: c.path };
  const sent = act({ t: "continueSession", sid: s.id, ...where }, { quiet: true, done: (ok, error) => {
    if (fl.confirm !== c) return;
    if (ok) { if (!c.newFolder && fl.added.includes(c.path)) keep(c.path); endMove(); if (cur()?.id === s.id) picked(); }
    else { c.busy = false; c.error = error || "That didn't work. Try again."; renderDockOwn(); }
  } });
  if (!sent) { c.busy = false; renderDockOwn(); }
}
/* Cancel, Esc (hideFolderList) or a press outside: the question goes, nothing moves; true when it asked */
function endMove() {
  if (!fl.confirm) return false;
  fl.confirm = null; renderDockOwn();
  return true;
}

/* ---------- acting ---------- */
/* a folder of the list (path), or a new folder of its own (null); the folder picked goes to the top, the list being
   the most recently used first */
function pick(path) {
  const s = cur(); if (!s || fl.sid !== s.id) return;
  if (fl.mode === "move") { // Change folder after the first message: the question first; its own folder is no change
    if (path && samePath(path, s.cwd)) hideFolderList(); else askMove(s, path, !path);
    return;
  }
  if (path && fl.added[0] !== path && fl.added.includes(path)) { fl.added = [path, ...fl.added.filter(p => p !== path)]; fl.changed(); }
  const where = path ? { cwd: path } : { cwd: chatsDir(), newFolder: true };
  /* a chat with no message yet, its folder gone after a restart, chooses again: it has nothing to continue */
  const msg = fl.mode === "continue" && !isEmptyChat(s) ? { t: "continueSession", sid: s.id, ...where } : { t: "chooseFolder", sid: s.id, ...where };
  fl.busy = true; renderDockOwn();
  const sent = act(msg, { done: (ok, error) => {
    fl.busy = false;
    if (ok) { hideFolderList(); if (cur()?.id === s.id) picked(); } else { fl.error = error || "That didn't work. Try again."; renderDockOwn(); }
  } });
  if (!sent) { fl.busy = false; renderDockOwn(); }
}
/* a folder the picker gave: first in the list; the same folder, or a missing one of the same name, goes (P2.3) */
function keep(path) {
  const name = folderName(path);
  fl.added = [path, ...fl.added.filter(p => !samePath(p, path) && !(folderName(p) === name && fl.gone.get(p) === true))].slice(0, MAX);
  fl.gone.set(path, false);
  fl.changed();
}
async function add() {
  const s = cur(); if (!s || fl.busy) return;
  fl.busy = true; fl.error = ""; renderDockOwn();
  const r = await pickFolder();
  fl.busy = false;
  if (r.error) { fl.error = r.error; renderDockOwn(); return; }
  if (!r.path) { renderDockOwn(); return; } // nothing chosen: the list stays
  keep(r.path);
  pick(r.path); // and this chat works there
}
function remove(i) {
  const r = rows()[i]; if (!r) return;
  fl.added = fl.added.filter(p => p !== r.path); fl.gone.delete(r.path);
  fl.changed(); renderDockOwn();
}

/* the key that may pick a row (decision 47, 2026-12-09): Enter or Space pressed while that row already had the focus,
   so never the press that moved the focus there, nor a held key's repeat */
let keyOn = null;
window.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") keyOn = e.repeat ? null : document.activeElement; }, true);
/* the buttons are the only way in (P2.3): Change, Continue in another folder (the box's gone line), and the list's own */
document.getElementById("conv").addEventListener("click", e => {
  const b = e.target.closest("#dock-own button, .gone-line [data-gone]"); if (!b || b.disabled) return;
  if (e.detail === 0 && b.matches(".fo-pick, [data-fl-add], [data-fl-go]") && keyOn !== b) return; // a key's click, not pressed on it
  const s = cur(); if (!s) return;
  if (b.hasAttribute("data-fl-go")) goMove();
  else if (b.hasAttribute("data-fl-stay")) { endMove(); document.getElementById("msg")?.focus({ preventScroll: true }); }
  else if (b.hasAttribute("data-fl-change")) showFolderList({ sid: s.id, mode: "choose" });
  else if (b.hasAttribute("data-gone")) showFolderList({ sid: s.id, mode: "continue" });
  else if (b.hasAttribute("data-fl-cancel")) hideFolderList();
  else if (b.hasAttribute("data-fl-add")) void add();
  else if (b.dataset.flPick === "new") pick(null);
  else if (b.dataset.flPick !== undefined) { const r = rows()[+b.dataset.flPick]; if (r && !r.gone) pick(r.path); }
  else if (b.dataset.flRemove !== undefined) remove(+b.dataset.flRemove);
});
/* a press outside a new chat's list closes it, picking nothing, once it has a folder (decision 47); not while the
   Mac's picker is up */
document.addEventListener("pointerdown", e => {
  if (fl.confirm && !fl.confirm.busy && !e.target.closest?.("#fl-confirm")) endMove(); // Change folder's question, as Close chat's confirm
  if (!folderListShown() || (fl.mode !== "choose" && fl.mode !== "move") || fl.busy || e.target.closest?.("#fl-card, [data-fl-change]")) return;
  hideFolderList();
});
/* ↑ and ↓ move through the list's rows; from the list itself (a chat with no folder), ↓ goes to the top row and ↑
   to the last; ↓ from the last row goes back to the box once there is a folder, and stays there before */
document.getElementById("conv").addEventListener("keydown", e => {
  if ((e.key !== "ArrowUp" && e.key !== "ArrowDown") || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || !e.target.closest?.("#fl-card")) return;
  const all = stops(), down = e.key === "ArrowDown";
  if (e.target.id === "fl-card") { e.preventDefault(); all[down ? 0 : all.length - 1]?.focus(); return; }
  const i = all.indexOf(e.target); if (i < 0) return;
  e.preventDefault();
  const to = all[i + (down ? 1 : -1)];
  if (to) to.focus();
  else if (down && !mustPick(cur())) document.getElementById("msg")?.focus();
});
