/* Where a chat works (Plumie P2.2, P2.3, P2.6, P7.8), in place above the message box: this module alone fills the
   dock's own part (`#dock-own`, transcript.js). A new chat starts with no folder (decision 45): New chat opens the
   list at once (`askFolder`), and until a pick the line reads "Works in: Select folder"; after one it names the
   folder with "Change". Either, or "Continue in another folder" on a chat whose folder was moved or deleted, opens
   the folder list: "A new folder for this chat", the folders you added, each with "Remove from list" (a missing one
   dimmed, read "Moved or deleted", with only Remove, and can't be picked), then "Add a folder…", which opens the Mac
   folder picker (folder-pick.js), and "Cancel". A pick closes the list; so do Cancel, Esc (keys.js) and a press
   outside it, which pick nothing. No path is ever shown: a folder is its name, and "in <the folder it sits in>" when
   two share a name.
   This module owns the list of added folders (kept by the backend as the page's ui state, `ui.folders`, ui-state.js)
   and which chat's list is open. The backend owns the chat's folder (its meta's `cwd`, '' while a new chat has none
   or waits for a folder of its own, then `newFolder`) and makes the new folders: a chat with "A new folder for this
   chat" asks for one inside the chats folder (`newFolder`, folders.ts makeDated), made with its first message. Each
   folder of the list gets one check per opening (`checkFolders`, chosen: you picked it). */
import { cur, store, isEmptyChat, needsFolder, folderName } from "./state.js";
import { request, act } from "./connection.js";
import { esc } from "./format.js";
import { pickFolder } from "./folder-pick.js";

/* The chats folder (Plumie decision 10): `~/Plumie`, or the folder the page's host names (window.PLUMIE_CHATS_DIR: the
   shell from the PLUMIE_CHATS_DIR environment variable, the page checks for their state folder, cdp.mjs) */
export const chatsDir = () => (typeof window.PLUMIE_CHATS_DIR === "string" && window.PLUMIE_CHATS_DIR) || "~/Plumie";

export const fl = { sid: null, mode: null, added: [], gone: new Map(), error: "", busy: false, changed: () => {} };
export const folderListShown = () => !!fl.sid && fl.sid === cur()?.id;
const NEW = "A new folder for this chat";
const MAX = 100; // ui-state.ts FOLDERS_MAX

/* the stored list (ui-state.js, from hello) and the hook that stores a change */
export function setAdded(list, changed) {
  if (Array.isArray(list)) fl.added = list.filter(p => typeof p === "string" && p);
  if (changed) fl.changed = changed;
}
/* the same folder written two ways: `~/x` (the backend's) and `/Users/me/x` (the picker's) */
export const samePath = (a, b) => !!a && !!b && (a === b || (a.startsWith("~/") && b.endsWith(a.slice(1))) || (b.startsWith("~/") && a.endsWith(b.slice(1))));

/* Change (mode "choose", a new chat) or Continue in another folder (mode "continue", a chat whose folder is gone) */
export function showFolderList({ sid, mode }) {
  if (!store.sessions.has(sid)) return;
  Object.assign(fl, { sid, mode, error: "", busy: false, gone: new Map() });
  checkAll();
  renderDockOwn();
}
/* New chat, and Enter or Send in a chat with no folder yet: the list, unless one is picked (decision 45) */
export function askFolder(s) {
  if (!needsFolder(s) || s.gone) return false;
  if (!folderListShown()) showFolderList({ sid: s.id, mode: "choose" });
  return true;
}
export function hideFolderList() {
  if (!fl.sid) return false;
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
  /* the folder this chat would work in: a new chat's own choice, none before a pick; continuing, a new folder until
     you pick one */
  const on = fl.mode === "choose" ? (s.cwd || (s.newFolder ? "" : null)) : "";
  const title = fl.mode === "continue" ? "Continue in a folder" : "Where this chat works";
  const list = rows();
  const html = list.map((r, i) => `<div class="fo${samePath(r.path, on) ? " on" : ""}${r.gone ? " gone" : ""}" role="listitem">
      <button class="fo-pick" type="button" data-fl-pick="${i}"${r.gone ? " disabled" : ""}><span class="radio" aria-hidden="true"></span><span class="n">${rowName(r)}</span></button>
      <button class="btn sm quiet" type="button" data-fl-remove="${i}">Remove from list</button></div>`).join("");
  return `<div class="fl-card" id="fl-card" role="group" aria-label="${title}">
    <div class="fl-h"><b>${title}</b></div>
    <div class="fl-b"><div class="fo-list" role="list">
      <div class="fo${on === "" ? " on" : ""}" role="listitem"><button class="fo-pick" type="button" data-fl-pick="new"><span class="radio" aria-hidden="true"></span><span class="n">${NEW}</span></button><span></span></div>
      ${html}${list.length ? "" : `<div class="fo hint" role="listitem"><span class="n">No folders added yet.</span></div>`}
    </div>
    ${fl.error ? `<p class="fl-err" role="alert">${esc(fl.error)}</p>` : ""}
    <div class="acts"><button class="btn sm" type="button" data-fl-add${fl.busy ? " disabled" : ""}>Add a folder…</button><button class="btn sm quiet" type="button" data-fl-cancel>Cancel</button></div></div>
  </div>`;
}
/* "Works in: …" over a new chat's box (P2.2): "Select folder" before a pick, then the folder with Change, while the
   list is closed (decision 45); with the list open and nothing picked, the list alone */
function worksHTML(s) {
  const shown = folderListShown();
  if (needsFolder(s)) return shown ? "" : `<div class="wk" id="works">Works in: <button class="link" type="button" data-fl-change>Select folder</button></div>`;
  const name = s.cwd ? esc(folderName(s.cwd)) : "a new folder for this chat";
  return `<div class="wk" id="works">Works in: <b>${name}</b>${shown ? "" : `<button class="link" type="button" data-fl-change>Change</button>`}</div>`;
}
/* the dock's own part, after each render of the view (transcript.js renderHeader) and each change here */
export function renderDockOwn() {
  const el = document.getElementById("dock-own"), s = cur(); if (!el) return;
  if (fl.sid && (!s || fl.sid !== s.id)) { fl.sid = null; fl.mode = null; } // another chat on screen: the list closes
  if (fl.sid && fl.mode === "continue" && !s.gone) { fl.sid = null; fl.mode = null; } // continued: the box is back
  if (fl.sid && fl.mode === "choose" && !isEmptyChat(s)) { fl.sid = null; fl.mode = null; } // its first message went
  const html = (s && fl.sid ? listHTML(s) : "") + (s && isEmptyChat(s) && !s.gone ? worksHTML(s) : "");
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
}

/* ---------- acting ---------- */
/* a folder of the list (path), or a new folder of its own (null) */
function pick(path) {
  const s = cur(); if (!s || fl.sid !== s.id) return;
  const where = path ? { cwd: path } : { cwd: chatsDir(), newFolder: true };
  const msg = fl.mode === "continue" ? { t: "continueSession", sid: s.id, ...where } : { t: "chooseFolder", sid: s.id, ...where };
  fl.busy = true; renderDockOwn();
  const sent = act(msg, { done: (ok, error) => {
    fl.busy = false;
    if (ok) hideFolderList(); else { fl.error = error || "That didn't work. Try again."; renderDockOwn(); }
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

/* the buttons are the only way in (P2.3): Change, Continue in another folder (the box's gone line), and the list's own */
document.getElementById("conv").addEventListener("click", e => {
  const b = e.target.closest("#dock-own button, .gone-line [data-gone]"); if (!b || b.disabled) return;
  const s = cur(); if (!s) return;
  if (b.hasAttribute("data-fl-change")) showFolderList({ sid: s.id, mode: "choose" });
  else if (b.hasAttribute("data-gone")) showFolderList({ sid: s.id, mode: "continue" });
  else if (b.hasAttribute("data-fl-cancel")) hideFolderList();
  else if (b.hasAttribute("data-fl-add")) void add();
  else if (b.dataset.flPick === "new") pick(null);
  else if (b.dataset.flPick !== undefined) { const r = rows()[+b.dataset.flPick]; if (r && !r.gone) pick(r.path); }
  else if (b.dataset.flRemove !== undefined) remove(+b.dataset.flRemove);
});
/* a press outside a new chat's list closes it, picking nothing (decision 45); not while the Mac's picker is up */
document.addEventListener("pointerdown", e => {
  if (!folderListShown() || fl.mode !== "choose" || fl.busy || e.target.closest?.("#fl-card, [data-fl-change]")) return;
  hideFolderList();
});
