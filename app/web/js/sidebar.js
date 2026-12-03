/* Sidebar: the chat rows and the groups tree (requirements R4, Plumie P8). The backend owns the layout
   (backend layout.ts): the page draws the one it got (state.js store.layout) and sends intents, as acked
   actions: `moveSession`, `newGroup`, `ownGroup` and `moveGroup` from a drop (dnd.js, an extra), `renameGroup`,
   `moveGroup` and `removeGroup` from a group's Edit, `moveToGroup` from the header's "Move to group…" (chat-head.js).
   Nothing here changes the layout itself, so a refused or unsent intent leaves the sidebar as the backend has it. */
import { store, data, current, select, isEmptyChat } from "./state.js";
import { esc, live } from "./format.js";
import { act } from "./connection.js";
import { ind } from "./marks.js";
import { lineTweens } from "./tween.js";
import { bgOf, bgState, scanGrace } from "./rail.js";
import { nowish } from "./state.js";
import { rowState } from "./row-state.js";
import { hidePastChats } from "./past-chats.js";
import { hideHelp } from "./help.js";

/* the chats in sidebar order (⌘⇧[ ], keys.js; the chat after a closed one, main.js) */
export let KEYS = [];

/* one chat row (exported for the escape test) */
export function rowHTML(s) {
  const st = rowState(s), empty = isEmptyChat(s);
  return `<button class="row${empty ? " empty" : ""}" data-id="${esc(s.id)}" data-state="${st.tone}" aria-current="${s.id === current}">
    <span class="r-main">
      <span class="r-title">${esc(empty ? "New chat" : s.title)}</span>
      ${st.word ? `<span class="r-state">${st.text}</span>` : ""}
      ${s.now && !empty ? `<span class="r-now" data-line="now">${esc(s.now)}</span>` : ""}
      ${s.gone ? `<span class="r-note">Folder moved or deleted</span>` : ""}
      ${(n => n ? `<span class="r-agent r-review" data-line="review"><i class="el"></i>${ind("review")} Ready for you: ${n} file${n === 1 ? "" : "s"}</span>` : "")(s.state.ready || 0)}
    </span>
    <span class="tg" aria-hidden="true"></span><span class="cap ct" aria-hidden="true"></span><span class="cap cb" aria-hidden="true"></span>
    <span class="merge-hint">+ New group</span>
    <span class="r-side"${st.word ? ` title="${esc(st.word)}"` : ""}>${st.mark ? ind(st.mark) : ""}</span>
  </button>`;
}
/* No sub-lines (Plumie P3.9, section 4 "Dropped": R4.2's background sub-lines): what runs in the background is the
   chat's own background line, between its log and its box (bg-line.js). The row's word says whether it waits on
   Claude ("Waiting for Claude") or on you. */
export { rowState };

/* a running command's timer, from its start (ms) */
export const cmdTimer = c => live(new Date(c.since).toISOString(), nowish - c.since);

/* ---------- the groups: the backend's layout, closed chats' ids in it hidden ---------- */
const layout = () => store.layout || { groups: [], others: [] };
/* whether the chat is under Not in a group (a drop on its middle makes a new group, dnd.js) */
export const inOthers = id => layout().others.includes(id);
/* whether the chat is already alone in its group (the gaps between groups offer it nothing, dnd.js) */
export const aloneInGroup = id => { const g = layout().groups.find(x => x.ids.includes(id)); return !!g && g.ids.filter(x => store.sessions.has(x)).length === 1; };
/* the chat's title (a drop in a gap names its new group after it, dnd.js) */
export const titleOf = id => store.sessions.get(id)?.title || "";
/* the groups that show (each with an open chat), in order: the header's "Move to group…" lists them (chat-head.js) */
export const shownGroups = () => layout().groups.map(g => ({ ...g, ids: g.ids.filter(id => store.sessions.has(id)) })).filter(g => g.ids.length);
/* the group a chat is in, or null for Not in a group */
export const groupOf = id => layout().groups.find(g => g.ids.includes(id)) || null;
let editing = null; // the group whose Edit is open (P8.4)
/* opens the Edit of a group, now or once the backend's layout has it (a new group from a drop, dnd.js) */
export function startRename(group) { editing = group; }
let picked = () => {};
/* called after a row's click selected its chat (main.js: the whole page renders) */
export function onPick(fn) { picked = fn; }
const rendered = [];
/* called after every render with the sidebar's element (dnd.js keeps a dragged row dimmed) */
export function onRendered(fn) { rendered.push(fn); }

/* a group's Edit (P8.4): its name as a field with Save and Cancel, Move up and Move down, and Remove group, with
   where its chats go. Enter saves and Esc cancels in the field, as extras. */
function editHTML(g, i, n) {
  const all = layout().groups.find(x => x.id === g.id)?.ids.length ?? g.ids.length;
  return `<div class="g-edit" data-group="${esc(g.id)}">
    <input class="g-input" id="g-input" data-group="${esc(g.id)}" value="${esc(g.name)}" aria-label="Group name">
    <div class="acts"><button class="btn sm primary" type="button" data-g="save">Save</button><button class="btn sm" type="button" data-g="cancel">Cancel</button>
      <button class="btn sm quiet" type="button" data-g="up"${i === 0 ? " disabled" : ""}>Move up</button><button class="btn sm quiet" type="button" data-g="down"${i === n - 1 ? " disabled" : ""}>Move down</button>
      <button class="btn sm quiet" type="button" data-g="remove">Remove group</button></div>
    <span class="note">Remove group moves its ${all === 1 ? "chat" : `${all} chats`} to Not in a group.</span>
  </div>`;
}

export function renderSide() {
  scanGrace();
  const l = layout(), byId = id => store.sessions.get(id);
  const shown = ids => ids.filter(id => store.sessions.has(id));
  const placed = new Set([...l.groups.flatMap(g => g.ids), ...l.others]);
  const groups = l.groups.map(g => ({ ...g, ids: shown(g.ids) })).filter(g => g.ids.length);
  /* a chat the backend's layout doesn't hold yet (its `layout` frame is on the way) shows last here */
  const others = [...shown(l.others), ...data.map(s => s.id).filter(id => !placed.has(id))];
  KEYS = [...groups.flatMap(g => g.ids), ...others];
  if (editing && !groups.some(g => g.id === editing) && l.groups.some(g => g.id === editing && !g.ids.some(id => store.sessions.has(id)))) editing = null;
  const typing = document.getElementById("g-input"), typed = typing && typing.dataset.group === editing ? typing.value : null;
  /* the gap before a group (after the first) and after the last group: a drop target only while a chat is
     dragged (dnd.js), a new group of that chat alone there (R4.5, 2026-12-01) */
  const gap = before => `<div class="g-gap" data-gap="${esc(before)}" aria-hidden="true">New group</div>`;
  let html = "";
  for (const [i, g] of groups.entries()) {
    if (i) html += gap(g.id);
    html += `<section class="group tree" data-group="${esc(g.id)}">
      ${editing === g.id ? editHTML(g, i, groups.length) : `<div class="th"><span class="g-name">${esc(g.name)}</span><button class="btn sm quiet g-edit-btn" type="button" data-g="edit" aria-label="Edit ${esc(g.name)}">Edit</button></div>`}
      ${g.ids.map(id => rowHTML(byId(id))).join("")}
    </section>`;
  }
  /* "Not in a group" shows only once a group exists (P8.9) */
  if (groups.length || others.length) html += gap("") + `<section class="group tree others${groups.length ? "" : " flat"}" data-group="others">${groups.length ? `<div class="th"><span class="g-name">Not in a group</span></div>` : ""}
    ${others.length ? others.map(id => rowHTML(byId(id))).join("") : `<div class="g-empty" data-drop-group="others">Drop a chat here to take it out of its group</div>`}</section>`;
  const el = document.getElementById("groups"), before = lineSnap(el); el.innerHTML = html;
  tweenLines(el, before);
  rendered.forEach(f => f(el));
  el.querySelectorAll(".row").forEach(b => { b.onclick = () => { hidePastChats(); hideHelp(); select(b.dataset.id); picked(); }; });
  const inp = document.getElementById("g-input");
  if (inp) {
    if (typed === null) { inp.focus(); inp.select(); } else { inp.value = typed; inp.focus(); } // a render while you type keeps what you typed
    // Enter and Esc are taken: one left to WKWebView reaches AppKit, which beeps (docs/WKWebView and AppKit.md)
    inp.onkeydown = e => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); groupAct(e.key === "Enter" ? "save" : "cancel", inp.dataset.group); } };
  }
}

/* a group's buttons: Edit, and in its Edit Save, Cancel, Move up, Move down and Remove group */
function groupAct(what, group) {
  const l = layout(), groups = shownGroups(), i = groups.findIndex(g => g.id === group), g = l.groups.find(x => x.id === group);
  if (what === "edit") { editing = group; renderSide(); return; }
  const inp = document.getElementById("g-input"), name = inp?.value.trim() ?? "";
  if (what === "save" || what === "cancel") {
    editing = null;
    if (what === "save" && g && name && name !== g.name) act({ t: "renameGroup", group, name });
  } else if (what === "up" && i > 0) act({ t: "moveGroup", group, before: groups[i - 1].id });
  else if (what === "down" && i >= 0 && i < groups.length - 1) act({ t: "moveGroup", group, ...(groups[i + 2] ? { before: groups[i + 2].id } : {}) });
  else if (what === "remove") { editing = null; act({ t: "removeGroup", group }); }
  renderSide();
}
const sideEl = document.getElementById("groups");
/* a press on a group's button keeps the name field's focus and text (its click acts) */
sideEl.addEventListener("mousedown", e => { if (e.target.closest(".g-edit button")) e.preventDefault(); });
sideEl.addEventListener("click", e => {
  const b = e.target.closest("[data-g]"); if (!b || b.disabled) return;
  const group = b.closest("[data-group]")?.dataset.group; if (!group) return;
  e.stopPropagation(); groupAct(b.dataset.g, group);
});
/* Esc with the Edit open and its field not focused (keys.js): it closes, as Cancel */
export function closeGroupEdit() { if (!editing) return false; editing = null; renderSide(); return true; }

/* sub-line tweens (R8.1, tween.js): keyed by chat id and line (data-line), re-applied after every render */
const sideTw = lineTweens({
  sel: ".r-main > [data-line]", id: "side-line", cls: { tw: "tw", gone: "r-gone" },
  groups: el => new Map([...el.querySelectorAll(".row")].map(r => [r.dataset.id, r])),
  box: (n, h) => ({ open: { height: h, marginTop: "0px" }, shut: { height: "0px", marginTop: "-1px" } }), // -1px takes back the grid gap
  place: (r, n, after) => (after || r.querySelector(".r-state") || r.querySelector(".r-title")).after(n),
});
export const tweens = sideTw.tweens;
const lineSnap = sideTw.snap, tweenLines = sideTw.run;

/* what closing a chat stops: its turn, subagents, shells and monitors, as one sentence ("" when nothing
   runs); the close question adds it (composer.js) */
export function closeStops(s) {
  const n = k => bgOf(s).filter(b => !b.agentId && bgState(b) === "running" && b.kind === k).length; // a subagent's own stop with it
  const plural = (c, one, many) => c ? [`${c} ${c === 1 ? one : many}`] : [];
  const work = [...(s.state.light !== "amber" ? ["Claude's turn"] : []), ...plural(agentsOfS(s).filter(a => !a.finished).length, "helper", "helpers"),
    ...plural(n("shell") + n("monitor"), "command in the background", "commands in the background")];
  if (!work.length) return "";
  return `${work.length > 1 ? `${work.slice(0, -1).join(", ")} and ${work.at(-1)}` : work[0]} will stop.`;
}
const agentsOfS = s => s?.agents || [];
/* Close chat: hides the chat and ends its process (or, one another process drives, only removes it from Plumie) */
export function closeSession(s) {
  if (s) act({ t: "close", sid: s.id });
}
