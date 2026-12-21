/* The chat's header, main conversation (Plumie P3, P2.2, P2.5, P5.6, P8.4): the title, wrapping, or Rename's field
   with Save and Cancel; on the title's line Close chat and its arrow, whose menu holds Find, Rename…, Move to group…,
   Change folder… (folder-list.js changeFolder, decision 61; greyed while a terminal holds the chat), Change model…, Change mode…, Connections, for a chat that talks to other chats while no Claude runs for it,
   Wake (decision 54), and Copy session ID (decision 59);
   under them, the full width, the Now line and one small line: "Works in <folder>" with "Open folder" ("moved or
   deleted" when it is gone). Move to group… (the menu's item and the `/` list's, decision 53) opens the group list
   under them: the groups, "Not in a group" and "New group…" (a name field with Save and Cancel); the chat's group
   shows only in the sidebar. An empty chat has only its title and the buttons that work before a message.
   The Connections button is another module's: it registers what goes in the header's `connections` slot
   (registerHeaderSlot), which this module draws on every render, empty until then.
   This module holds only page state: which chat is being renamed (and what you typed) and whether the group list
   is open (and its New group… field). The backend owns the title (`rename`), the folder and the groups. */
import { cur, isEmptyChat, folderName, perChat } from "./state.js";
import { act, request } from "./connection.js";
import { esc, bytes } from "./format.js";
import { shownGroups, groupOf, closeSession } from "./sidebar.js";
import { bgCounts, runningWords } from "./rail.js";
import { kindCount } from "./marks.js";
import { modelName, modelListHTML, openModelList, closeModelList } from "./model-list.js";
import { modeName, modeListHTML, openModeList, closeModeList } from "./mode-list.js";
import { toast } from "./toast.js";
import { changeFolder, movable, CANT_MOVE } from "./folder-list.js";

const rn = { sid: null }; // Rename open for this chat
const gp = { sid: null, naming: false }; // the group list open for this chat, and its New group… field
const slots = new Map(); // header slot -> (chat) => markup
/* another module's header button (the Connections button, P6.1): its markup for a chat, drawn in the named slot */
export function registerHeaderSlot(name, html) { slots.set(name, html); }
const slot = (name, s) => `<span class="c-slot" data-slot="${name}">${slots.get(name)?.(s) ?? ""}</span>`;

export const renaming = () => rn.sid !== null && rn.sid === cur()?.id;
export const groupListShown = () => gp.sid !== null && gp.sid === cur()?.id;

function titleHTML(s, empty) {
  if (!renaming()) return `<h2 class="c-title c-wrap" title="${esc(empty ? "New chat" : s.title)}">${esc(empty ? "New chat" : s.title)}</h2>`;
  return `<div class="c-title c-edit"><input class="fld" id="title-input" value="${esc(s.title)}" aria-label="Chat name" maxlength="200"><button class="btn sm primary" type="button" data-h="rename-save">Save</button><button class="btn sm" type="button" data-h="rename-cancel">Cancel</button></div>`;
}
function worksHTML(s) {
  const name = esc(folderName(s.cwd));
  return `<p class="c-meta c-works">Works in <b>${name}</b>${s.gone ? ' <span class="warn">moved or deleted</span>' : ` <button class="link" type="button" data-h="open-folder">Open folder</button>`}${s.mem ? ` <span class="c-mem">Memory ${esc(bytes(s.mem))}.</span>` : ""}${unreachable(s) ? ` <span class="c-reach">${UNREACHABLE}</span>` : ""}</p>`;
}
/* A chat that talks to other sessions (`peer`) with no Claude running (`reach` "asleep", Plumie decision 54): they
   can't reach it, said quietly on the Works in line; Wake in the chat's menu and the Actions list starts it.
   Plumie's words (the word table): "other chats", as every Claude Code a chat talks to is one to the user. */
export const UNREACHABLE = "Other chats can't reach this one until you send here or Wake it.";
export const unreachable = s => s.peer === true && s.reach === "asleep";
const WAKE_TIP = "Start this chat's Claude without sending anything, so other chats can reach it";
export function wakeChat() { const s = cur(); if (s) act({ t: "wake", sid: s.id }); }
/* Copy session ID (decision 59): the chat's Claude Code session id, bare, on the clipboard by the path a code block's
   copy uses (transcript.js copyCode), then a toast. A chat before its first message (`new-…`, until Claude Code's
   init) has none: its menu item is greyed with NO_SESSION as its tooltip, and the `/` list leaves the row out. */
export const hasSessionId = s => !!s && !s.id.startsWith("new-");
const NO_SESSION = "No session yet: Claude Code gives the chat its session ID with the first message";
export function copySessionId() {
  const s = cur(); if (!hasSessionId(s)) return;
  navigator.clipboard.writeText(s.id).then(() => toast("Session ID copied"), () => toast("Couldn't copy the session ID"));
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
/* The header's one button row (decision 28, prototype/plumie/header-storyboard.html, option A): "Close chat" and,
   joined to it by a 1px line, its arrow, which opens the chat's menu: Find (⌘F), Rename…, Change model… (what runs
   on its right, decision 31; it opens the model list under the arrow, model-list.js), Change mode… (the
   mode on its right, decision 44; the mode list, mode-list.js), Connections and Copy session ID (greyed before
   the first message and skipped by the keys, decision 59). Only a
   click on the arrow opens it; Move to group… (decision 53) sits after Rename…; its keys are a Mac menu button's (headMenuKey). Each item is the one way to its
   action; ⌘F, ⌘W and a typed /model stay as extras. An empty chat's Close chat closes it at once, leaving nothing
   (decision 47); its menu holds only what works before a message. */
const hm = { sid: null }; // the chat's menu open for this chat
export const headMenuShown = () => hm.sid !== null && hm.sid === cur()?.id;
const CHEV = `<svg class="chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 4 5 6.5 7.5 4"/></svg>`;
const item = (attrs, label, key = "") => `<button class="hm-it" type="button" role="menuitem" tabindex="-1" ${attrs}><span>${label}</span>${key ? `<kbd>${key}</kbd>` : ""}</button>`;
const modelItem = s => `<button class="hm-it" type="button" role="menuitem" tabindex="-1" data-h="model" data-k="model" aria-haspopup="listbox"><span>Change model…</span><span class="hm-v">${esc(modelName(s))}</span></button>`;
/* Change mode… (P3.18, decision 44): the mode it runs in on its right; it opens the mode list under the arrow */
const modeItem = s => `<button class="hm-it" type="button" role="menuitem" tabindex="-1" data-h="mode" data-k="mode" aria-haspopup="listbox"><span>Change mode…</span><span class="hm-v">${esc(modeName(s))}</span></button>`;
function actsHTML(s, empty) {
  const open = headMenuShown();
  const items = `${empty ? "" : item('data-find data-k="find"', "Find", "⌘F")}${empty || renaming() ? "" : item('data-h="rename" data-k="rename"', "Rename…")}${empty ? "" : item('data-h="groups" data-k="groups"', "Move to group…")}${item(`data-h="cd" data-k="cd"${empty || movable(s) ? "" : ` aria-disabled="true" title="${esc(CANT_MOVE)}"`}`, "Change folder…")}${modelItem(s)}${modeItem(s)}${slot("connections", s)}${!empty && unreachable(s) ? item(`data-h="wake" data-k="wake" title="${WAKE_TIP}"`, "Wake") : ""}${item(`data-h="copy-id" data-k="copy-id"${hasSessionId(s) ? "" : ` aria-disabled="true" title="${NO_SESSION}"`}`, "Copy session ID")}`;
  const c = closeLook(s, empty);
  return `<div class="c-acts"><span class="c-split" role="group" aria-label="Close chat, and more for this chat">`
    + `<button class="btn c-close${c.on ? " confirm" : ""}" type="button" data-close-chat data-k="close" data-alt="${c.alt}" title="${esc(c.title)}"${c.on ? ' aria-describedby="close-note"' : ""}><span class="lab">${c.label}</span></button>`
    + `<button class="btn c-more" type="button" data-head-menu data-k="more" aria-haspopup="menu" aria-controls="head-menu" aria-expanded="${open}" aria-label="More for this chat" title="Find, Rename, Move to group, Change folder, Change model, Change mode, Connections and Copy session ID">${CHEV}</button>`
    + `<span class="c-note" id="close-note"${c.on ? "" : " hidden"}>${esc(c.words)}</span>`
    + `<div class="hm" id="head-menu" role="menu" aria-label="This chat"${open ? "" : " hidden"}>${items}</div>${modelListHTML()}${modeListHTML()}</span></div>`;
}

/* Close chat (the header's button, ⌘W; decision 36): at once when closing stops nothing, and for a chat another
   process drives, which is only removed from Plumie. Else the first press turns the button into "Confirm?", red,
   at the same width (the other label is reserved under it, css .c-close), with a note under it saying what closing
   stops, and the second press closes. Esc, a press or the focus anywhere else, or 4 s without a second press put it
   back with nothing closed. The chat keeps its place and comes back from Past chats. This module owns the state:
   the chat whose button asks, and its timer. */
const CONFIRM_MS = 4000;
const WARN = "Press again to close the chat; Claude stops working on it.";
const cc = { sid: null, timer: 0 };
/* Rename, the group list, the menu and Close chat's question follow a new id; a closed chat's go (state.js perChat) */
perChat({
  rekey(from, to) { for (const o of [rn, gp, hm, cc]) if (o.sid === from) o.sid = to; },
  drop(sid) {
    for (const o of [rn, gp, hm]) if (o.sid === sid) o.sid = null;
    if (cc.sid === sid) { cc.sid = null; clearTimeout(cc.timer); }
  },
});
/* the page's one spoken line for it: outside the header, which renders again on each frame, so the change is read */
function sayEl() { // made with the first header, before it speaks, so its first words are read too
  let p = document.getElementById("close-say");
  if (!p) { p = Object.assign(document.createElement("p"), { id: "close-say", className: "sr-only" }); p.setAttribute("role", "status"); document.body.append(p); }
  return p;
}
const say = text => { sayEl().textContent = text; };
export const closeConfirming = () => cc.sid !== null && cc.sid === cur()?.id;
const list = xs => xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0];
/* what closing stops, in the background line's counts and words (rail.js bgCounts, runningWords): "Stops Claude's
   turn, 2 helpers, 1 command and 1 monitor." and "Cancels 1 scheduled task."; "" when nothing would stop or another process drives the chat */
export function closeStops(s) {
  if (!s.state.driven || s.state.detail?.terminal) return "";
  const n = bgCounts(s);
  const work = [...(s.state.light !== "amber" && s.state.status !== "idle" ? ["Claude's turn"] : []), ...runningWords(n)];
  return [...(work.length ? [`Stops ${list(work)}.`] : []), ...(n.cron ? [`Cancels ${kindCount("cron", n.cron)}.`] : [])].join(" ");
}
/* the button asks: its chat shows, has had a message, and closing would still stop something */
function closeLook(s, empty = isEmptyChat(s)) {
  const words = closeConfirming() && !empty ? closeStops(s) : "", on = !!words;
  return { on, words, label: on ? "Confirm?" : "Close chat", alt: on ? "Close chat" : "Confirm?", title: on ? `${WARN} ${words}` : "Close chat (⌘W)" };
}
/* the button and its note follow the state in place: a redraw would swap the button a press is on */
function paintClose() {
  const s = cur(), b = document.querySelector(".c-head [data-close-chat]"), n = document.getElementById("close-note");
  if (!s || !b || b.disabled) return;
  const c = closeLook(s);
  b.classList.toggle("confirm", c.on); b.title = c.title; b.dataset.alt = c.alt; b.querySelector(".lab").textContent = c.label;
  if (c.on) b.setAttribute("aria-describedby", "close-note"); else b.removeAttribute("aria-describedby");
  if (n) { n.textContent = c.words; n.hidden = !c.on; }
}
export function closeChat() {
  const s = cur(); if (!s) return;
  const words = closeStops(s);
  if (!words || closeConfirming()) { endConfirm(); closeSession(s); return; }
  cc.sid = s.id; clearTimeout(cc.timer); cc.timer = setTimeout(endConfirm, CONFIRM_MS);
  paintClose(); say(`${WARN} ${words}`);
}
/* back to "Close chat", nothing closed (Esc in keys.js, a press or the focus elsewhere, the timeout); true when it asked */
export function endConfirm() {
  if (cc.sid === null) return false;
  cc.sid = null; clearTimeout(cc.timer);
  paintClose(); say("");
  return true;
}
document.addEventListener("mousedown", e => { if (cc.sid !== null && !e.target.closest?.("[data-close-chat]")) endConfirm(); }, true);
document.addEventListener("focusin", e => { if (cc.sid !== null && !e.target.closest?.("[data-close-chat]")) endConfirm(); });
/* the main conversation's header; `nowLine` is the view's own (transcript.js) */
export function headHTML(s, { nowLine }) {
  const empty = isEmptyChat(s);
  const acts = actsHTML(s, empty);
  if (empty) return `${titleHTML(s, true)}${acts}`;
  return `${titleHTML(s, false)}${acts}${nowLine}${worksHTML(s)}${groupListShown() ? groupListHTML(s) : ""}`;
}

/* After a header is drawn (the builders above only build its HTML): a main conversation's header has its spoken
   line, made before it speaks so its first words are read too, and a Close chat that asks no more (another chat
   shows, or nothing would stop now) is back to its plain state. */
function afterHead(head) {
  if (!head?.querySelector("[data-close-chat]")) return;
  const s = cur(); if (!s) return;
  if (!isEmptyChat(s)) sayEl();
  if (cc.sid !== null && !closeLook(s).on) endConfirm();
}
/* a header render while you type keeps the field, its text and caret; a focused button or menu item keeps the focus */
export function keepFields(head, render) {
  const keep = ["title-input", "gp-input"].map(id => { const el = document.getElementById(id); return el && { id, value: el.value, a: el.selectionStart, b: el.selectionEnd, focus: document.activeElement === el }; }).filter(Boolean);
  const a = document.activeElement, k = head?.contains(a) ? a.dataset?.k : null;
  render();
  afterHead(head);
  for (const k of keep) {
    const el = document.getElementById(k.id); if (!el) continue;
    el.value = k.value; if (k.focus) { el.focus({ preventScroll: true }); el.setSelectionRange(k.a, k.b); }
  }
  if (k) head.querySelector(`[data-k="${k}"]`)?.focus({ preventScroll: true });
}

/* the chat's menu: open with the focus on an item (the first, or the last for ↑), so its keys work at once */
const menuItems = () => [...(document.getElementById("head-menu")?.querySelectorAll('.hm-it:not(:disabled):not([aria-disabled="true"])') ?? [])];
function openHeadMenu(at = 0) {
  const s = cur(); if (!s) return;
  hm.sid = s.id;
  const m = document.getElementById("head-menu"); if (!m) return;
  closeModelList(); closeModeList();
  const v = m.querySelector('[data-h="model"] .hm-v'); if (v) v.textContent = modelName(s); // the folder's menu may have come since the render
  m.hidden = false; document.querySelector("[data-head-menu]")?.setAttribute("aria-expanded", "true");
  const its = menuItems(); its[at < 0 ? its.length - 1 : 0]?.focus({ preventScroll: true });
}
/* closes it in place (no redraw, so an item's own click handler still finds it); `refocus` puts the focus on the arrow */
export function closeHeadMenu(refocus = false) {
  if (hm.sid === null) return false;
  const was = headMenuShown(); hm.sid = null;
  const m = document.getElementById("head-menu"), more = document.querySelector("[data-head-menu]");
  if (m) m.hidden = true; more?.setAttribute("aria-expanded", "false");
  if (refocus && was) more?.focus({ preventScroll: true });
  return was;
}

let redraw = () => {};
/* transcript.js: the header renders again */
export function onHeadChange(fn) { redraw = fn; }
const newId = () => "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* Rename…, the chat menu's item and the box's list (composer.js) */
export function startRename() {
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
/* Move to group…, the chat menu's item and the `/` list's (composer.js): the group list, the focus on the chat's group */
export function openGroupList() {
  const s = cur(); if (!s || isEmptyChat(s)) return;
  gp.sid = s.id; gp.naming = false; redraw();
  document.querySelector("#group-list .fo.on .fo-pick")?.focus({ preventScroll: true });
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
/* Esc (keys.js): the model or mode list, the chat's menu, the Rename field or the group list closes first; true when one did */
export function escapeHead() {
  if (closeModelList(true) || closeModeList(true) || closeHeadMenu(true)) return true;
  if (renaming()) { endRename(false); return true; }
  if (groupListShown()) { if (gp.naming) { gp.naming = false; redraw(); } else { gp.sid = null; redraw(); } return true; }
  return false;
}

const conv = document.getElementById("conv");
/* a press on a header button keeps the field's focus and text; its click acts */
conv.addEventListener("mousedown", e => { if (e.target.closest(".c-head .c-edit button, .c-head .gp-new button, .c-head .hm")) e.preventDefault(); });
/* a press anywhere but the menu and its arrow closes the menu (WebKit doesn't focus a clicked button, so no blur does) */
document.addEventListener("mousedown", e => { if (hm.sid !== null && !e.target.closest?.("#head-menu, [data-head-menu]")) closeHeadMenu(); }, true);
/* the focus leaving the menu and its arrow (Tab, a letter typed into the box) closes it */
conv.addEventListener("focusout", e => {
  if (hm.sid === null || !e.target.closest?.(".c-split")) return;
  const to = e.relatedTarget;
  if (to && !to.closest?.(".c-split")) closeHeadMenu();
});
/* a Mac menu button's keys: ↓ or ↑ on the arrow opens the menu; in it ↓ ↑ move (stopping at the ends), Home and
   End, Enter and Space do the item, Tab closes it; Esc is keys.js's (escapeHead) */
conv.addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const more = e.target.closest?.("[data-head-menu]"), inMenu = e.target.closest?.("#head-menu");
  if (more && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); openHeadMenu(e.key === "ArrowUp" ? -1 : 0); return; }
  if (!inMenu) return;
  const its = menuItems(), i = its.indexOf(e.target);
  const to = e.key === "ArrowDown" ? Math.min(i + 1, its.length - 1) : e.key === "ArrowUp" ? Math.max(i - 1, 0) : e.key === "Home" ? 0 : e.key === "End" ? its.length - 1 : null;
  if (to !== null) { e.preventDefault(); its[to]?.focus({ preventScroll: true }); return; }
  if ((e.key === "Enter" || e.key === " ") && i >= 0) { e.preventDefault(); its[i].click(); return; } // on the key's press, as a Mac menu
  if (e.key === "Tab") closeHeadMenu();
});
conv.addEventListener("click", e => {
  const more = e.target.closest(".c-head [data-head-menu]");
  if (more) { if (headMenuShown()) closeHeadMenu(true); else openHeadMenu(); return; }
  if (e.target.closest('.c-head #head-menu .hm-it[aria-disabled="true"]')) return; // greyed: nothing, the menu stays
  if (e.target.closest(".c-head #head-menu .hm-it")) closeHeadMenu(); // then the item's own handler acts on it
  const b = e.target.closest(".c-head [data-h], .c-head [data-gp-pick]"); if (!b) return;
  const s = cur(); if (!s) return;
  const h = b.dataset.h;
  if (b.dataset.gpPick) toGroup(b.dataset.gpPick);
  else if (h === "rename") startRename();
  else if (h === "cd") changeFolder();
  else if (h === "model") openModelList();
  else if (h === "mode") openModeList();
  else if (h === "wake") wakeChat();
  else if (h === "copy-id") copySessionId();
  else if (h === "rename-save") endRename(true);
  else if (h === "rename-cancel") endRename(false);
  else if (h === "open-folder") request({ t: "openFolder", sid: s.id });
  else if (h === "groups") openGroupList();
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
