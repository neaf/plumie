/* The chat's header, main conversation (Plumie P3, P2.2, P2.5, P5.6, P8.4): the title, or Rename's field with Save
   and Cancel; the buttons Rename, Claude version, Find, Connections and Close chat; and two small lines: "Works in
   <folder>" with "Open folder" ("moved or deleted" when it is gone), and the chat's group, or "Not in a group", with
   "Move to group…", which opens the group list under them: the groups, "Not in a group" and "New group…" (a name
   field with Save and Cancel). An empty chat has only its title and the buttons that work before a message.
   The Connections button is another module's: it registers what goes in the header's `connections` slot
   (registerHeaderSlot), which this module draws on every render, empty until then.
   This module holds only page state: which chat is being renamed (and what you typed) and whether the group list
   is open (and its New group… field). The backend owns the title (`rename`), the folder and the groups. */
import { cur, isEmptyChat, folderName } from "./state.js";
import { act, request } from "./connection.js";
import { esc, bytes } from "./format.js";
import { shownGroups, groupOf } from "./sidebar.js";

const rn = { sid: null }; // Rename open for this chat
const gp = { sid: null, naming: false }; // the group list open for this chat, and its New group… field
const slots = new Map(); // header slot -> (chat) => markup
/* another module's header button (the Connections button, P6.1): its markup for a chat, drawn in the named slot */
export function registerHeaderSlot(name, html) { slots.set(name, html); }
const slot = (name, s) => `<span class="c-slot" data-slot="${name}">${slots.get(name)?.(s) ?? ""}</span>`;

export const renaming = () => rn.sid !== null && rn.sid === cur()?.id;
export const groupListShown = () => gp.sid !== null && gp.sid === cur()?.id;

function titleHTML(s, empty) {
  if (!renaming()) return `<h2 class="c-title" title="${esc(empty ? "New chat" : s.title)}">${esc(empty ? "New chat" : s.title)}</h2>`;
  return `<div class="c-title c-edit"><input class="fld" id="title-input" value="${esc(s.title)}" aria-label="Chat name" maxlength="200"><button class="btn sm primary" type="button" data-h="rename-save">Save</button><button class="btn sm" type="button" data-h="rename-cancel">Cancel</button></div>`;
}
function worksHTML(s) {
  const name = esc(folderName(s.cwd));
  return `<p class="c-meta c-works">Works in <b>${name}</b>${s.gone ? ' <span class="warn">moved or deleted</span>' : ` <button class="link" type="button" data-h="open-folder">Open folder</button>`}${s.mem ? ` <span class="c-mem">Memory ${esc(bytes(s.mem))}.</span>` : ""}</p>`;
}
function groupLineHTML(s) {
  const g = groupOf(s.id);
  return `<p class="c-meta c-group">${g ? `Group <b>${esc(g.name)}</b>` : "Not in a group"} <button class="link" type="button" data-h="groups"${groupListShown() ? ' aria-expanded="true"' : ""}>Move to group…</button></p>`;
}
function groupListHTML(s) {
  const g = groupOf(s.id);
  const row = (id, name, on) => `<div class="fo${on ? " on" : ""}"><button class="fo-pick" type="button" data-gp-pick="${esc(id)}"><span class="radio" aria-hidden="true"></span><span class="n">${esc(name)}</span></button><span></span></div>`;
  return `<div class="headpop" id="group-list" role="group" aria-label="Move to group">
    <div class="fl-h"><b>Move to group</b></div>
    <div class="fl-b"><div class="fo-list">
      ${shownGroups().map(x => row(x.id, x.name, g?.id === x.id)).join("")}${row("others", "Not in a group", !g)}
      ${gp.naming ? `<div class="acts gp-new"><input class="fld" id="gp-input" aria-label="Group name" placeholder="Group name" maxlength="200"><button class="btn sm primary" type="button" data-h="group-save">Save</button><button class="btn sm" type="button" data-h="group-new-cancel">Cancel</button></div>`
        : `<div class="fo hint"><button class="fo-pick" type="button" data-h="group-new"><span class="n">New group…</span></button><span></span></div>`}
    </div>${gp.naming ? "" : `<div class="acts"><button class="btn sm quiet" type="button" data-h="groups-close">Cancel</button></div>`}</div>
  </div>`;
}
/* the main conversation's header; `findBtn` and `modelBtn` are the view's own (transcript.js) */
export function headHTML(s, { findBtn, modelBtn, nowLine }) {
  const empty = isEmptyChat(s);
  const acts = `<div class="c-acts">${empty || renaming() ? "" : `<button class="btn quiet" type="button" data-h="rename">Rename</button>`}${modelBtn}${empty ? "" : findBtn}${slot("connections", s)}${empty ? "" : `<button class="btn quiet" type="button" data-close-chat title="Close chat (⌘W)">Close chat</button>`}</div>`;
  if (empty) return `${titleHTML(s, true)}${acts}`;
  return `${titleHTML(s, false)}${nowLine}${worksHTML(s)}${groupLineHTML(s)}${acts}${groupListShown() ? groupListHTML(s) : ""}`;
}

/* a header render while you type keeps the field, its text and caret */
export function keepFields(head, render) {
  const keep = ["title-input", "gp-input"].map(id => { const el = document.getElementById(id); return el && { id, value: el.value, a: el.selectionStart, b: el.selectionEnd, focus: document.activeElement === el }; }).filter(Boolean);
  render();
  for (const k of keep) {
    const el = document.getElementById(k.id); if (!el) continue;
    el.value = k.value; if (k.focus) { el.focus({ preventScroll: true }); el.setSelectionRange(k.a, k.b); }
  }
}

let redraw = () => {};
/* transcript.js: the header renders again */
export function onHeadChange(fn) { redraw = fn; }
const newId = () => "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function startRename() {
  const s = cur(); if (!s) return;
  rn.sid = s.id; gp.sid = null; redraw();
  const inp = document.getElementById("title-input"); inp?.focus(); inp?.select();
}
function endRename(save) {
  const s = cur(), inp = document.getElementById("title-input"), title = inp?.value.trim() ?? "";
  rn.sid = null;
  if (save && s && title && title !== s.title) act({ t: "rename", sid: s.id, title });
  redraw();
}
function toGroup(group) {
  const s = cur(); if (!s) return;
  gp.sid = null; gp.naming = false;
  act({ t: "moveToGroup", sid: s.id, group });
  redraw();
}
function newGroup() {
  const s = cur(), name = document.getElementById("gp-input")?.value.trim() ?? "";
  if (!s || !name) { document.getElementById("gp-input")?.focus(); return; }
  gp.sid = null; gp.naming = false;
  act({ t: "ownGroup", sid: s.id, group: newId(), name });
  redraw();
}
/* Esc (keys.js): the Rename field or the group list closes first; true when one did */
export function escapeHead() {
  if (renaming()) { endRename(false); return true; }
  if (groupListShown()) { if (gp.naming) { gp.naming = false; redraw(); } else { gp.sid = null; redraw(); } return true; }
  return false;
}

const conv = document.getElementById("conv");
/* a press on a header button keeps the field's focus and text; its click acts */
conv.addEventListener("mousedown", e => { if (e.target.closest(".c-head .c-edit button, .c-head .gp-new button")) e.preventDefault(); });
conv.addEventListener("click", e => {
  const b = e.target.closest(".c-head [data-h], .c-head [data-gp-pick]"); if (!b) return;
  const s = cur(); if (!s) return;
  const h = b.dataset.h;
  if (b.dataset.gpPick) toGroup(b.dataset.gpPick);
  else if (h === "rename") startRename();
  else if (h === "rename-save") endRename(true);
  else if (h === "rename-cancel") endRename(false);
  else if (h === "open-folder") request({ t: "openFolder", sid: s.id });
  else if (h === "groups") { gp.sid = groupListShown() ? null : s.id; gp.naming = false; redraw(); }
  else if (h === "groups-close") { gp.sid = null; redraw(); }
  else if (h === "group-new") { gp.naming = true; redraw(); document.getElementById("gp-input")?.focus(); }
  else if (h === "group-new-cancel") { gp.naming = false; redraw(); }
  else if (h === "group-save") newGroup();
});
/* Enter saves and Esc cancels in the header's fields, as extras (P2.5, "Standard Mac keys") */
conv.addEventListener("keydown", e => {
  const t = e.target; if (t.id !== "title-input" && t.id !== "gp-input") return;
  if (e.key !== "Enter" && e.key !== "Escape") return;
  e.preventDefault(); e.stopPropagation();
  if (t.id === "title-input") endRename(e.key === "Enter");
  else if (e.key === "Enter") newGroup(); else { gp.naming = false; redraw(); }
});
