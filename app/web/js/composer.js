/* Composer: the message box, pasted images, the box's list (`/` and Actions; split from prototype/app.html),
   bash mode, the box's row of buttons, and the terminal-held line. mountComposer runs once per
   session view (transcript.js renderConv), so data never resets what you type. */
import { cur, current, view, mounted, queuedOf, requestsOf, folderName, isEmptyChat, needsFolder, perChat, rekeyIn, dropIn } from "./state.js";
import { focusList, onPicked, changeFolder, movable } from "./folder-list.js";
import { act } from "./connection.js";
import { esc } from "./format.js";
import { menuOf, openModelList, modelName } from "./model-list.js";
import { openModeList, modeName } from "./mode-list.js";
import { startRename, renaming, closeChat, openGroupList, wakeChat, unreachable, copySessionId, hasSessionId } from "./chat-head.js";
import { toggleMcp, mcpShown } from "./mcp-panel.js";
import { openFind } from "./find.js";
import { thumbHTML } from "./images.js";
import * as ui from "./ui-state.js";
import { toast } from "./toast.js";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_TOTAL_IMAGE_BYTES } from "./protocol.js";
import { rank, marked } from "./fuzzy.js";
import { openRules } from "./rules.js";
import { shownBg } from "./bg-view.js";
import { canStop, stopRun } from "./runs.js";

/* pasted images: { id, n (its [Image #n] tag in the text), mediaType, url (an object URL, for the thumbnail), data (its data: URL, for sending) } */
export const attachments = [];
const newUuid = () => crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const conv = () => document.getElementById("conv");
const KEPT = "Plumie is reconnecting. Your message is still in the box.";

/* ---------- slash commands, from the menu of the session's folder (model-list.js; /model opens the header's model list) ---------- */
const MENU = () => menuOf(cur());
/* the commands by name, then the one matcher (fuzzy.js, R3.14): ties keep that order */
/* Plumie's own commands (R5.15, R5.17): Plumie runs them, the message goes nowhere; a session's row of the same name gives way */
const OWN = [
  { name: "rules", description: "Where your rules and Plumie's disagree, and what you decided", hint: "" },
];
/* Claude's commands one of the chat's actions does (Change model…, Rename…, Connections, Change folder…): not listed,
   so the list has one row for each thing; typed, they do the action and nothing goes to Claude (/model opens the
   model list, /rename with a name renames at once, /mcp opens Connections, /cd changes the folder: decision 61) */
const AS_ACTION = new Set(["model", "rename", "mcp", "cd"]);
const commandsOf = () => [...OWN, ...MENU().commands.filter(c => !OWN.some(o => o.name === c.name) && !AS_ACTION.has(c.name))];
/* the chat's actions (decision 39): the items of the chat's menu (chat-head.js), and Close chat, each run by the
   function its item or button runs; `when` shows it as the menu does (an empty chat has nothing to find or close) */
const ACTIONS = [
  { name: "Rename…", description: "Give this chat a new name, here and in Claude Code", when: s => !isEmptyChat(s) && !renaming(), run: startRename },
  { name: "Move to group…", description: "Put this chat in a group, a new group or none", when: s => !isEmptyChat(s), run: openGroupList },
  { name: "Change folder…", keys: "cd", description: s => isEmptyChat(s) ? "Choose the folder this chat works in" : "Continue this chat in another folder", when: s => isEmptyChat(s) || movable(s), run: () => changeFolder() }, // greyed in the menu while a terminal holds it, left out here
  { name: "Change model…", description: s => `Choose which Claude answers and how hard it thinks; now ${modelName(s)}`, run: openModelList },
  { name: "Change mode…", description: s => `Choose when Claude asks before it acts${modeName(s) ? `; now ${modeName(s)}` : ""}`, run: openModeList },
  { name: "Connections", keys: "mcp", description: "This chat's connections: sign in, reconnect or turn one off", run: toggleMcp },
  { name: "Wake", description: "Start this chat's Claude without sending anything, so other chats can reach it", when: s => !isEmptyChat(s) && unreachable(s), run: wakeChat },
  { name: "Copy session ID", description: "Put this chat's Claude Code session ID on the clipboard", when: hasSessionId, run: copySessionId }, // greyed in the menu, left out here
  { name: "Find", hint: "⌘F", description: "Find words in this chat", when: s => !isEmptyChat(s), run: openFind },
  { name: "Close chat", hint: "⌘W", description: "Close this chat; Past chats brings it back", run: closeChat }, // an empty chat too: it goes, leaving nothing (decision 47)
].map(a => ({ ...a, act: true }));
/* the list: the chat's actions, then the skills and commands by name; then the one matcher (fuzzy.js, R3.14), on
   an action's label without its "…" and the command it stands for (Connections is /mcp, Change folder… /cd): ties
   keep that order */
const commandsFor = q => {
  const s = cur();
  return rank([...ACTIONS.filter(a => !a.when || a.when(s)), ...commandsOf().sort((a, b) => a.name.localeCompare(b.name))], q, r => r.act ? `${r.name.replace("…", "")}${r.keys ? ` ${r.keys}` : ""}` : r.name);
};
/* A typed `/name` the session can't run (R5.16): not Plumie's, not in the session's command list (the menu; the
   backend leaves out only `__` names and server-side ones, sdk.ts toCommands). A path (`/Users/…`) is no command,
   and with no menu read yet nothing is refused. Returns the name refused, else null. */
function terminalOnly(text) {
  const m = /^\/([^\s/]+)(?:\s|$)/.exec(text.trimStart()); if (!m) return null;
  const name = m[1], cmds = MENU().commands;
  if (!cmds.length || name.startsWith("__") || OWN.some(o => o.name === name) || cmds.some(c => c.name === name)) return null;
  return name;
}
/* A typed bare `/name` of a bundled harness skill (R5.14, FR-HAR-03): a Plumie session hides the bare copy, so
   the CLI would refuse it; it goes as the row the menu's alias names (`/handoff x` as `/harness:handoff x`). */
function unaliased(text) {
  const m = /^(\s*)\/([^\s/]+)(?=\s|$)/.exec(text), to = m && MENU().aliases?.[m[2]];
  return to ? `${m[1]}/${to}${text.slice(m[0].length)}` : text;
}
/* /rules: the rules card (rules.js). What you typed stays in the box */
function runOwn(name) {
  if (cur() && name === "rules") openRules();
}
/* ---------- the box's list (P3.14, from R5.14): one list above the box, two ways in ----------
   The slash menu: a `/` typed first in the box opens it and the text after it narrows it. The box's Actions
   button opens the same list unfiltered: into an empty box it types the `/` itself, so typing narrows it as well
   (and Esc or Close take that `/` away again); over your text it opens on all rows, and the next key you type
   closes it. ↑↓ move, Enter or Tab picks, a click picks; Esc (keys.js escapeBox) or Close closes it and keeps the
   text. An action runs at once and the `/` you typed for it goes; a skill or a command goes into the box as
   `/<name> ` text, before your words; Plumie's own command opens its card. Enter on a command typed
   in full sends it, and Enter with nothing matching sends what you typed (a refused one gets its toast). */
let menu = null; // the box's list: { close(refocus), mode() "cmd" while shown }
const GROUP = label => `<div class="grp" role="presentation">${label}</div>`;
const describe = it => typeof it.description === "function" ? it.description(cur()) : it.description || "";
function attachMenu(ta) {
  const box = document.getElementById("slash");
  let mode = null, items = [], ats = [], sel = 0, q = "", seeded = false; // ats: each row's matched letters; seeded: the box's `/` is the Actions button's
  const fill = hits => { items = hits.map(h => h.row); ats = hits.map(h => h.at); };
  const setBox = (v, at = v.length) => { ta.value = v; ta.setSelectionRange(at, at); ta.dispatchEvent(new Event("input")); ui.changed(); };
  const close = (refocus = false) => {
    if (box.hidden) return false;
    box.hidden = true; mode = null; box.innerHTML = "";
    const lone = seeded && ta.value === "/"; seeded = false;
    if (lone) setBox("");
    syncActs();
    if (refocus) ta.focus();
    return true;
  };
  const rowHTML = (it, i) => `<div class="it${it.act ? " act" : ""}" role="option" data-i="${i}" aria-selected="${i === sel}"><span class="n">${it.act ? "" : "/"}${marked(it.name, ats[i])}${it.hint ? ` <span class="h">${esc(it.hint)}</span>` : ""}</span><span class="d">${esc(describe(it))}</span></div>`;
  const draw = () => {
    const r = box.querySelector(".rows"); if (!r) return;
    if (!items.length) { r.innerHTML = `<div class="empty">No matching action</div>`; return; }
    /* unfiltered, the two kinds under their names; narrowed, one ranked list */
    r.innerHTML = items.map((it, i) => (q ? "" : i === 0 && it.act ? GROUP("This chat") : !it.act && (i === 0 || items[i - 1].act) ? GROUP("From your Claude") : "") + rowHTML(it, i)).join("");
    r.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    /* a press keeps the focus in the box; the click picks, so what an action focuses keeps it after the release */
    r.querySelectorAll(".it").forEach(el => { el.onmousedown = e => e.preventDefault(); el.onclick = () => { sel = +el.dataset.i; pick(); }; });
  };
  /* the list's frame: its head and Close, then its rows */
  const open = query => {
    if (box.hidden) {
      box.innerHTML = `<div class="head"><span class="title">Actions</span><button class="btn quiet" type="button" data-menu-close>Close</button></div><div class="rows" role="listbox" aria-label="Actions"></div>`;
      box.hidden = false;
      const c = box.querySelector("[data-menu-close]");
      c.onmousedown = e => e.preventDefault(); c.onclick = () => close(true);
    }
    mode = "cmd"; q = query; fill(commandsFor(q)); sel = 0; draw(); syncActs();
  };
  /* the box's text is `/` and a word, else the list goes (bash mode has none) */
  const update = () => {
    const m = !ta.dataset.bash && ta.value.match(/^\/(\S*)$/);
    if (!m) { close(); return; }
    if (m[1]) seeded = false;
    open(m[1]);
  };
  const pick = () => {
    const it = items[sel]; if (!it) return;
    const typed = /^\/\S*$/.test(ta.value); // the box holds only the list's `/` query
    if (it.act || OWN.some(o => o.name === it.name)) {
      seeded = false; close();
      if (typed) setBox("");
      if (it.act) it.run(); else runOwn(it.name);
      return;
    }
    seeded = false; close();
    /* before your words; a command already leading them gives way */
    const lead = /^\/([^\s/]+)\s*/.exec(ta.value), rest = typed ? "" : lead && commandsOf().some(c => c.name === lead[1]) ? ta.value.slice(lead[0].length) : ta.value;
    const head = `/${it.name} `;
    setBox(head + rest, head.length); ta.focus();
  };
  ta.openActions = () => {
    if (!box.hidden) { close(true); return; }
    ta.focus();
    if (!ta.value) { seeded = true; setBox("/"); return; } // the input opens it (update)
    open("");
  };
  ta.addEventListener("input", update);
  /* while the list shows it has the box's arrows, Tab and Enter; first of the box's listeners, so its Enter comes
     before the send's */
  ta.addEventListener("keydown", e => {
    if (box.hidden || e.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); e.stopImmediatePropagation();
      if (items.length) { sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; draw(); }
    }
    else if ((e.key === "Tab" || e.key === "Enter") && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const it = items[sel];
      if (!it || (e.key === "Enter" && !it.act && ta.value.trim() === `/${it.name}`)) { if (e.key === "Tab") e.preventDefault(); close(); return; } // Enter sends it
      e.preventDefault(); e.stopImmediatePropagation(); pick();
    }
  });
  ta.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== ta && !box.contains(document.activeElement)) close(); }, 120));
  menu = { close, mode: () => (box.hidden ? null : mode) };
}

/* ---------- pasted images and their [Image #N] tags, as in the Claude Code CLI (R5.13) ---------- */
/* A paste puts the image's tag at the caret; the number counts up through the session, as the CLI's does
   (one more than any tag in this session's prompts or the draft). The ✕ removes the image and its tag; the
   other tags keep their numbers. An image whose tag is deleted from the text stays in the row, dimmed, and
   is not sent unless the tag comes back. */
const imageTag = n => `[Image #${n}]`;
const tagged = (a, text) => a.n > 0 && text.includes(imageTag(a.n));
function nextImageNumber(s, text) {
  let max = 0;
  for (const t of [text, ...(s?.items || []).filter(it => it.k === "you").map(it => it.text || "")])
    for (const m of String(t).matchAll(/\[Image #(\d+)\]/g)) max = Math.max(max, +m[1]);
  for (const a of attachments) max = Math.max(max, a.n || 0);
  return max + 1;
}
/* the tag goes in at the caret, a space before it when it touches text, and a space after it unless one
   follows already, so typing goes on as a new word */
function insertTag(ta, n) {
  const v = ta.value, i = ta.selectionStart, j = ta.selectionEnd;
  const tag = (i > 0 && !/\s/.test(v[i - 1]) ? " " : "") + imageTag(n) + (/\s/.test(v[j] || "") ? "" : " ");
  ta.setRangeText(tag, i, j, "end");
  ta.dispatchEvent(new Event("input"));
}
/* the ✕ (or Backspace or Delete on its thumbnail): the image goes, with its tag and one space beside it. Removed
   from the keyboard, the focus goes to the next thumbnail, or back to the box (decision 48); a click leaves it */
export function unattach(i) {
  const keyed = Boolean(document.activeElement?.closest?.(".composer .attach"));
  const [a] = attachments.splice(i, 1), ta = document.getElementById("msg");
  if (a && ta && a.n) {
    const v = ta.value, k = v.indexOf(imageTag(a.n));
    if (k >= 0) {
      let from = k, to = k + imageTag(a.n).length;
      if (v[to] === " ") to++; else if (from > 0 && v[from - 1] === " ") from--;
      ta.value = v.slice(0, from) + v.slice(to); ta.setSelectionRange(from, from);
      ta.dispatchEvent(new Event("input"));
    }
  }
  renderAttachments(); ui.changed();
  if (keyed) { const next = conv().querySelectorAll(".composer .attach .thumb")[i]; if (next) next.focus({ preventScroll: true }); else focusBox(); }
}
/* a draft kept before tags (its images without a number): each gets one, its tag at the end of the text */
function tagLoose(s, ta) {
  const loose = attachments.filter(a => !(a.n > 0)); if (!loose.length) return;
  for (const a of loose) { a.n = nextImageNumber(s, ta.value); ta.value += (ta.value && !/\s$/.test(ta.value) ? " " : "") + imageTag(a.n); }
  ta.dispatchEvent(new Event("input")); renderAttachments(); ui.changed();
}
/* the thumbnails of images whose tag is gone from the text: dimmed, a dashed line, not sent */
function markUntagged() {
  const ta = document.getElementById("msg"); if (!ta) return;
  conv().querySelectorAll(".composer .attach .thumb-wrap").forEach((f, i) => {
    const a = attachments[i], off = Boolean(a) && !tagged(a, ta.value);
    f.classList.toggle("untagged", off);
    f.title = off ? `Not sent: ${imageTag(a.n)} is no longer in the message` : "";
  });
}
/* Object URLs: freed once no box shows the image, no draft holds it (ui-state.js) and no send waits for its
   ack (a refused send gives it back). An image given back by the backend shows from its `data:` URL, which is no
   object URL: nothing to free. */
let shown = [];
const flying = new Set();
const free = list => { for (const a of list) if (a.url.startsWith("blob:") && !attachments.includes(a) && !flying.has(a) && !ui.held(a.url)) URL.revokeObjectURL(a.url); };
/* the pasted images as thumbnails (images.js), each with a round ✕ on its top-right corner, shown on hover, on
   focus and always where there is no hover (P3.2, decision 48) */
const CROSS = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 2.5l5 5M7.5 2.5l-5 5"/></svg>';
function renderAttachments() {
  free(shown); shown = attachments.slice();
  const box = conv().querySelector(".composer .attach"); if (!box) return;
  box.classList.add("thumbs");
  box.innerHTML = attachments.map((a, i) => { const name = `pasted image ${a.n || i + 1}`;
    return `<figure class="thumb-wrap" data-n="${a.n || 0}">${thumbHTML(a.url, 0, 0, `Pasted image ${a.n || i + 1}`)}<button class="unattach" type="button" data-unattach="${i}" title="Remove ${name}" aria-label="Remove ${name}">${CROSS}</button></figure>`; }).join("");
  markUntagged(); syncActs();
}
/* the box's text as a draft keeps it: with the `!` of bash mode */
const boxValue = ta => (ta.dataset.bash ? "!" : "") + ta.value;
ui.useBox({ attachments, value: boxValue, render: renderAttachments });

/* ---------- the box's buttons (P3.1, P3.3, P3.5, P3.15) ----------
   A row under the box: Actions on the left (the model is the header's, P3.16); on the right "Send to background" while Claude's foreground command
   or subagent runs, Stop while Claude works (beside Send, which stays), and Send. A view with no box (a subagent,
   a shell or monitor) has the row in the box's place with what acts on what it shows: Stop for a run that can be
   stopped, or for Claude's turn in its foreground step's view. Each acts on one click (Close chat's confirm is the
   header's, chat-head.js). */
/* a running turn, or one waiting on a card; never for a session another process runs. Your `!` command keeps
   running: it stops in its shell view (2026-11-26) */
const canInterrupt = s => Boolean(s) && s.state.driven && !termPid(s) && (s.state.light === "green" || s.state.light === "red" && s.state.status === "waiting");
/* the run whose shell view is shown and that its Stop stops (runs.js canStop): your `!` command, a
   detached process, or Claude's background shell or monitor in a session Plumie drives. Claude's foreground step
   is the turn: its view's Stop stops the turn. */
const stoppable = s => { const b = shownBg(); return b && canStop(s, b) ? b : null; };
/* the main conversation's steps that can go: a running foreground Bash or Agent (the backend's `fg`), in a
   running turn of a session Plumie drives */
const bgSteps = s => !s || !s.state.driven || termPid(s) || (view && !shownBg()?.step) || s.state.light !== "green" ? [] : s.items.filter(it => it.k === "tool" && it.fg && it.state === "running"); // its foreground step's shell view too
/* the box's draft as a message: text or a tagged image, not a `!` command (that runs, it isn't sent) */
const draftIn = ta => Boolean(ta) && !ta.dataset.bash && Boolean(ta.value.trim() || attachments.some(a => tagged(a, ta.value)));
/* Send now: the main turn of a session Plumie drives runs, no card waits (it comes first), and messages are
   queued or a draft is in the box; the backend picks how the turn changes (controls.ts nowRoute) */
export const canSendNow = s => Boolean(s) && s.state.driven && !termPid(s) && !view && s.state.light === "green" && !requestsOf(s).length
  && (queuedOf(s).length > 0 || draftIn(document.getElementById("msg")));
/* Stop, and Esc when nothing nearer is open (keys.js): the turn stops at once, with no question; the messages it
   hadn't read come back to the box (restoreTexts). False when there is no turn to stop here. */
export function stopClaude() {
  const s = cur();
  if (view && !shownBg()?.step) return false; // a subagent's or a run's view: its own Stop is the row's
  if (!canInterrupt(s)) return false;
  act({ t: "interrupt", sid: s.id });
  return true;
}
/* Stop in the shell view of a run that can be stopped */
function stopShown() { const s = cur(), b = s && stoppable(s); if (b) stopRun(s, b); }
/* your `!` command that ties up the box (the backend's foreground `bang`), shown here: the main conversation, or its
   own shell view. Send to background frees the box for the next one (Plumie decision 56) */
const ownFg = s => { const b = s?.bang; return b?.running && b.bg == null && (!view || view === b.id) ? b : null; };
/* Send to background: Claude's foreground steps (backgroundTasks() on the session's process; the backend says so
   only when nothing moved), and your `!` command that ties up the box, the same click for both */
function toBackground() {
  const s = cur(); if (!s) return;
  const own = ownFg(s);
  if (own) act({ t: "bangBackground", sid: s.id, bg: own.id }, { done: (ok, error) => { if (!ok && error) toast(error); } });
  if (bgSteps(s).length) act({ t: "background", sid: s.id });
}
const bgTitle = s => ownFg(s) ? (bgSteps(s).length ? "Your command and Claude's go on in the background, and the box is free" : "Your command goes on in the background, and the box is free for the next one")
  : "Claude's running command goes on in the background, and Claude goes on";
/* Send now, on the waiting messages' heading (transcript.js) */
export function sendNowNow() { const s = cur(); if (canSendNow(s)) sendNow(s); }
/* Esc (keys.js): the Actions list, then a take-back from the terminal, then bash mode; true when one of them closed */
export function escapeBox() {
  if (menu?.close(true)) return true;
  if (takeoverWait && takeoverWait.sid === current) { cancelTakeBack(); return true; }
  return leaveBash(true);
}
/* typing goes to the box (keys.js): false when this view has none to type in. A chat with no folder yet takes no
   typing: the focus goes to its folder list instead (decision 57) */
export function focusBox() {
  const ta = document.getElementById("msg");
  if (!ta || cur()?.gone) return false;
  if (needsFolder(cur())) { focusList(); return false; }
  if (document.activeElement !== ta) ta.focus({ preventScroll: true });
  return true;
}

const NO_FOLDER = "Select a folder for this chat first";
/* the row, drawn once per box; each frame shows or hides its buttons from the state */
const ROW = `<div class="c-row"><button class="btn" type="button" data-box="actions" aria-haspopup="listbox" title="This chat's actions and your Claude's (or type / first in the box)">Actions</button><span class="grow"></span><button class="btn" type="button" data-box="bg" hidden title="Claude's running command goes on in the background, and Claude goes on">Send to background</button><button class="btn" type="button" data-box="stop" hidden title="Stop Claude (Esc)">Stop</button><button class="btn primary" type="button" data-box="send" disabled title="Send (Enter)">Send</button></div>`;
const VROW = `<div class="c-row"><span class="grow"></span><button class="btn" type="button" data-box="bg" hidden title="Claude's running command goes on in the background, and Claude goes on">Send to background</button><button class="btn" type="button" data-box="stop" hidden>Stop</button></div>`;
export function syncActs() {
  const box = conv()?.querySelector(".dock .composer"); if (!box) return;
  const s = cur(), ta = document.getElementById("msg");
  let row = box.querySelector(":scope > .c-row");
  if (!row) { box.insertAdjacentHTML("beforeend", ta ? ROW : VROW); row = box.querySelector(":scope > .c-row"); }
  /* this runs on each key: only what changed is written, as any write to the dock restyles the panel around it
     (its `:has()` rules) and lays it out (2026-12-15) */
  const set = (el, k, v) => { if (el && el[k] !== v) el[k] = v; return el; };
  const show = (k, on) => set(row.querySelector(`[data-box="${k}"]`), "hidden", !on);
  const bg = show("bg", bgSteps(s).length > 0 || Boolean(ownFg(s)));
  set(bg, "title", bgTitle(s));
  if (ta) {
    show("stop", canInterrupt(s));
    const send = show("send", true), noFolder = needsFolder(s);
    set(send, "disabled", noFolder || !(draftIn(ta) || Boolean(ta.dataset.bash && ta.value.trim()))); // no folder: nothing to send yet (decision 57)
    set(send, "textContent", ta.dataset.bash ? "Run" : "Send");
    set(send, "title", noFolder ? NO_FOLDER : "Send (Enter)");
    const a = show("actions", true); set(a, "disabled", Boolean(ta.dataset.bash) || noFolder);
    const open = String(Boolean(menu?.mode() === "cmd")); if (a.getAttribute("aria-expanded") !== open) a.setAttribute("aria-expanded", open);
  } else {
    const b = s && stoppable(s), step = Boolean(shownBg()?.step) && canInterrupt(s);
    const stop = show("stop", Boolean(b || step));
    set(stop, "title", b ? "Stop this command" : "Stop Claude (Esc)");
  }
  box.classList.toggle("has-acts", Boolean(row.querySelector("button:not([hidden])")));
}
/* the row's clicks, one handler for the page (the box is rebuilt with each view); a press keeps the focus where it was */
document.addEventListener("mousedown", e => { if (e.target.closest?.(".dock .c-row [data-box]")) e.preventDefault(); });
document.addEventListener("click", e => {
  const b = e.target.closest?.(".dock .c-row [data-box]"); if (!b || b.disabled) return;
  const k = b.dataset.box, ta = document.getElementById("msg"), s = cur();
  if (k === "send" && ta && s) sendMsg(s, ta);
  else if (k === "stop") { if (ta || shownBg()?.step) stopClaude(); else stopShown(); }
  else if (k === "bg") toBackground();
  else if (k === "actions" && ta) ta.openActions?.();});

/* ---------- what didn't go comes back to its session's box, before what you typed since ----------
   Messages an interrupt cancelled (the server's `restore`), and a send or `!` command the backend refused
   or whose ack the connection lost, with its pasted images (requirements Q9). */
const returned = new Map(); // sid -> { texts, atts }
function giveBack(sid, texts, atts = []) {
  const r = returned.get(sid) || { texts: [], atts: [] };
  r.texts.push(...texts); r.atts.push(...atts);
  returned.set(sid, r);
  if (mounted && mounted.startsWith(sid + "|")) takeReturned(sid);
}
export function restoreTexts(sid, texts, images = []) {
  if (!texts?.length) return;
  // the backend's restore carries a queued message's images as base64 (protocol.js): back into pasted-image form
  const atts = (images || []).map(im => { const url = `data:${im.mediaType};base64,${im.data}`; return { id: ui.newId(), n: im.n, mediaType: im.mediaType, url, data: url }; });
  giveBack(sid, texts, atts);
  toast(texts.length === 1 ? "Your waiting message is back in the message box." : `Your ${texts.length} waiting messages are back in the message box.`);
}
function takeReturned(sid) {
  const r = returned.get(sid), ta = document.getElementById("msg");
  if (!r || !ta) return;
  returned.delete(sid);
  ta.bashBefore = ta.value; // a `!` command back in an empty box is bash mode again (mountBash)
  ta.value = [...r.texts, ta.value].filter(t => t.trim()).join("\n\n");
  for (const a of r.atts) { flying.delete(a); if (!attachments.includes(a)) attachments.push(a); }
  ta.dispatchEvent(new Event("input"));
  renderAttachments(); ui.changed();
}

/* ---------- sending: Enter sends the text and the tagged images (R5.13) ---------- */
/* the images a send carries, in the shape the backend reads (prompt-content.ts userContent: the text, then these in
   tag order), or null after a toast when one can't go; the backend checks the same caps (prompt-content.ts
   imageError), but a frame over the socket's cap would close the socket instead of answering. An image whose read
   failed is read again, so the next Enter can send it; or you remove it. */
function imagesOf(going) {
  const images = []; let total = 0;
  for (const a of going) {
    if (!a.data && a.failed) { ui.readImage(a); toast(`Plumie couldn't read pasted image ${a.n}. Press Enter again in a moment, or remove it.`); return null; }
    if (!a.data) { toast("An image is still being read. Press Enter again in a moment."); return null; }
    const m = /^data:([^;,]+);base64,(.*)$/.exec(a.data);
    if (!m || !IMAGE_TYPES.includes(m[1])) { toast("Only PNG and JPEG images can be sent. Remove the others first."); return null; }
    const bytes = m[2].length * 3 / 4;
    if (bytes > MAX_IMAGE_BYTES) { toast("An image is over 5 MB. Remove it, or paste a smaller one."); return null; }
    total += bytes;
    images.push({ mediaType: m[1], data: m[2], n: a.n });
  }
  if (total > MAX_TOTAL_IMAGE_BYTES) { toast(`These images are ${Math.ceil(total / 1048576)} MB together, over ${MAX_TOTAL_IMAGE_BYTES / 1048576} MB. Send fewer at a time.`); return null; }
  return images;
}
function clearBox(ta) {
  ta.value = "";
  attachments.length = 0; renderAttachments();
  ui.flush(); // the sent draft is gone from the backend at once, its images too
}
/* s.id follows the session when its id changes (a new session's real id), so the message reaches it */
function sendMsg(s, ta) {
  if (needsFolder(s)) return; // no folder yet: the box takes nothing (decision 57)
  if (ta.dataset.bash) { if (ta.value.trim()) runBang(s, ta); return; }
  const going = attachments.filter(a => tagged(a, ta.value)); // an image whose tag was deleted stays behind
  const v = ta.value;
  if (!v.trim() && !going.length) return;
  const emptied = () => { ta.value = ""; ta.dispatchEvent(new Event("input")); ui.changed(); };
  if (v.trim() === "/model" && !going.length) { emptied(); openModelList(); return; } // typed in full: the header's model list, not a message
  if (v.trim() === "/mcp" && !going.length) { emptied(); if (!mcpShown()) toggleMcp(); return; } // Connections, never Claude's own /mcp (decision 61)
  const cd = /^\/cd(?:\s+([\s\S]*))?$/.exec(v.trim()); // Change folder…, with a path or none (decision 61)
  if (cd && !going.length) { emptied(); changeFolder(cd[1] || ""); return; }
  const rn = /^\/rename\s+(\S[\s\S]*)$/.exec(v.trim()); // with a name: Rename's own action, at once, never to Claude (decision 49)
  if (rn && !going.length) { act({ t: "rename", sid: s.id, title: rn[1] }, { done: ok => { if (ok && ta.value === v) { clearBox(ta); ui.changed(); } } }); return; }
  const own = OWN.find(o => v.trim() === `/${o.name}`);
  if (own && !going.length) { ta.value = ""; ta.dispatchEvent(new Event("input")); ui.changed(); runOwn(own.name); return; } // Plumie's panel or card, not a message (R5.15, R5.17)
  const sending = unaliased(v); // before the R5.16 check: the alias names a row the session runs
  const only = terminalOnly(sending);
  if (only) { toast(`/${only} works only in a terminal`); return; } // the box keeps it (R5.16)
  const images = imagesOf(going); if (!images) return;
  const text = v, held = Boolean(termPid(cur())) || takeoverWait?.sid === s.id;
  const done = ok => {
    if (held) { if (!ok && takeoverWait?.sid === s.id && takeoverWait.text === text) { takeoverWait = null; syncTakeover(); } return; }
    for (const a of going) flying.delete(a);
    if (ok) free(going); else giveBack(s.id, [text], going);
  };
  const uuid = newUuid();
  if (!act({ t: "send", sid: s.id, text: sending, images, uuid }, { done, refused: KEPT })) return;
  if (held) { takeoverWait = { sid: s.id, text, seen: false }; syncTakeover(); return; } // the box keeps it until the session is back from the terminal
  for (const a of going) flying.add(a);
  const log = document.getElementById("log"); // sent at the end, the log scrolls on to show it; scrolled up, it stays where you read
  sent = log && ui.atEnd(log) ? { id: uuid, at: performance.now() } : null;
  clearBox(ta);
}
/* The message just sent (R5.5): once its band shows (its `q:<uuid>` block, or its prompt once landed), transcript.js
   scrolls the log smoothly to the end, so you see it and the Working line below it. `shown(id)`: its block is in the log. */
let sent = null; // { id, at }
export function takeSent(shown) {
  if (!sent) return null;
  if (performance.now() - sent.at > 3000) { sent = null; return null; } // refused, or another view: no scroll
  if (!shown(sent.id)) return null;
  const s = sent; sent = null; return s;
}

/* Send now (R9.8, P3.5): one `sendNow`; the draft goes with it as a send's would (its band shows as queued), and
   comes back to the box when the backend couldn't do it */
function sendNow(s) {
  const ta = document.getElementById("msg");
  if (!draftIn(ta)) { act({ t: "sendNow", sid: s.id }); return; }
  const going = attachments.filter(a => tagged(a, ta.value));
  const images = imagesOf(going); if (!images) return;
  const text = ta.value, uuid = newUuid();
  const done = ok => { for (const a of going) flying.delete(a); if (ok) free(going); else giveBack(s.id, [text], going); };
  if (!act({ t: "sendNow", sid: s.id, draft: { text: unaliased(text), images, uuid } }, { done, refused: KEPT })) return;
  for (const a of going) flying.add(a);
  const log = document.getElementById("log"); // as a send: at the end, the log scrolls on to show its band (takeSent)
  sent = log && ui.atEnd(log) ? { id: uuid, at: performance.now() } : null;
  clearBox(ta);
}

/* the folder picked (folder-list.js): the box takes the focus */
onPicked(() => { paintBash(cur()); focusBox(); });
export function mountComposer(s) {
  const ta = document.getElementById("msg");
  menu = null;
  if (!ta) { syncActs(); return; } // a subagent, shell or monitor view has no box (R5.12): only its row; the draft waits for Main conversation
  ta.closest(".composer").classList.add("msgbox");
  renderAttachments();
  attachMenu(ta);
  /* Enter sends, Shift+Enter breaks the line (the list above takes Enter while it shows); Esc is keys.js's */
  ta.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMsg(s, ta); }
    /* ↑ on the first line goes up to the folder list while it shows (decision 47) */
    else if (e.key === "ArrowUp" && !e.shiftKey && !e.metaKey && !e.altKey && !e.ctrlKey && !ta.value.slice(0, ta.selectionStart).includes("\n") && focusList()) e.preventDefault();
  });
  mountBash(s, ta);
  ta.addEventListener("input", () => { markUntagged(); syncActs(); }); // its height follows its text by CSS (`field-sizing`, app.css)
  /* the whole box is the touch target: a press anywhere in it that isn't on a control focuses the field,
     with the caret at the end when it lands outside the text */
  const box = ta.closest(".composer");
  /* Backspace or Delete on a focused thumbnail removes it, as its ✕ does (decision 48) */
  box.querySelector(".attach")?.addEventListener("keydown", e => {
    const t = e.target.closest?.(".thumb-wrap > .thumb");
    if (!t || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (e.key !== "Backspace" && e.key !== "Delete")) return;
    const u = t.parentElement.querySelector("[data-unattach]"); if (!u) return;
    e.preventDefault(); unattach(+u.dataset.unattach);
  });
  box.addEventListener("mousedown", e => {
    if (e.target === ta || e.target.closest("button, a, input, .slash, .attach img")) return;
    e.preventDefault(); ta.focus(); const n = ta.value.length; ta.setSelectionRange(n, n);
  });
  ta.addEventListener("paste", e => {
    for (const item of e.clipboardData?.items || []) if (item.type.startsWith("image/")) {
      e.preventDefault(); const file = item.getAsFile(), a = { id: ui.newId(), n: nextImageNumber(cur(), ta.value), mediaType: file.type, url: URL.createObjectURL(file), data: null };
      attachments.push(a); insertTag(ta, a.n); renderAttachments();
      /* then kept with the draft; an image removed (or sent away) before the read ends leaves nothing to keep */
      const r = new FileReader(); r.onload = () => { a.data = r.result; if (attachments.includes(a) || ui.held(a.url)) ui.changed(); }; r.onerror = () => { a.failed = true; }; r.readAsDataURL(file);
    }
  });
  ui.enterComposer(s, ta); // this session's draft: its text, cursor and pasted images (ui-state.js)
  tagLoose(s, ta);
  takeReturned(s.id);
  mountTakeover(s, ta);
  mountGone(s, ta);
  syncActs();
}

/* ---------- its folder is gone (R3.11, Plumie P7.8): the box's one line instead of the field ----------
   Its button opens the folder list to continue in (folder-list.js, which handles its click); the chat stays readable. */
function mountGone(s, ta) {
  const box = ta.closest(".composer");
  box.insertAdjacentHTML("beforeend", `<p class="gone-line" role="status">This chat's folder was moved or deleted. <button class="btn" type="button" data-gone>Continue in another folder</button></p>`);
  box.querySelector(".gone-line").addEventListener("mousedown", e => { e.preventDefault(); e.stopPropagation(); }); // the field doesn't take the focus
  syncGone();
}
export function syncGone() {
  const s = cur(), ta = document.getElementById("msg"), box = ta?.closest(".composer");
  if (!s || !box) return;
  const gone = Boolean(s.gone);
  box.classList.toggle("gone", gone);
  if (gone && document.activeElement === ta) ta.blur();
}

/* ---------- bash mode (R5.13): `!` as the first character runs a shell command, as in the Claude Code CLI ----------
   The `!` itself leaves the text and becomes the box's mark; Backspace on the empty box leaves the mode, wherever
   the focus is, and so does Esc; the placeholder and the mark's tooltip say so (P3.1a). Enter
   runs the command in the session's folder (`bang`); its output shows in the transcript and goes to Claude as
   context, with no turn. Not in a session another process runs, nor one a terminal holds. */
const bashOk = s => Boolean(s) && s.state.driven && !termPid(s);
function setBash(ta, on) {
  if (on) ta.dataset.bash = "1"; else delete ta.dataset.bash;
  paintBash(cur());
}
export function paintBash(s) {
  const ta = document.getElementById("msg"), box = ta?.closest(".composer"); if (!ta || !s) return;
  if (ta.dataset.bash && !bashOk(s)) { delete ta.dataset.bash; ta.value = "!" + ta.value; } // it became read-only: the text stays as typed
  const on = Boolean(ta.dataset.bash);
  box.classList.toggle("bash", on);
  const g = box.querySelector(":scope > .g");
  g.textContent = on ? "!" : "❯";
  if (on) g.title = BASH_BACK; else g.removeAttribute("title");
  ta.setAttribute("aria-label", on ? "Command" : "Message");
  /* while messages wait for the turn (R5.5) the empty box says how many; the queue above the box shows which */
  const waiting = queuedOf(s).length, noFolder = needsFolder(s);
  /* a chat with no folder yet: the box is inactive until the pick, which gives it the focus (decision 57) */
  const was = ta.disabled, a = document.activeElement;
  ta.disabled = noFolder; box.classList.toggle("nofolder", noFolder);
  if (was && !noFolder && (!a || a === document.body || !a.isConnected)) ta.focus({ preventScroll: true });
  ta.placeholder = noFolder ? "Select a folder to start" : on ?`Run a shell command in ${folderName(s.cwd)} · ${BASH_BACK}` : waiting ? `${waiting} waiting for Claude's next step` : "Ask Claude…";
  syncActs();
}
const BASH_BACK = "Backspace or Esc to go back to Claude";
/* out of bash mode: Backspace on the empty box (the box's own key, or keys.js's when the focus is elsewhere), or
   Esc with `any` (escapeBox); true when the box was in it. A command left in the box stays as typed, `!` and all,
   as text */
export function leaveBash(any) {
  const ta = document.getElementById("msg");
  if (!ta?.dataset.bash || (!any && ta.value)) return false;
  if (ta.value) { const a = ta.selectionStart + 1, b = ta.selectionEnd + 1; ta.value = "!" + ta.value; ta.bashBefore = ta.value; ta.setSelectionRange(a, b); }
  setBash(ta, false); ui.changed(); focusBox();
  return true;
}
function mountBash(s, ta) {
  ta.addEventListener("beforeinput", () => { ta.bashBefore = ta.value; });
  /* the first character typed (or pasted, or a kept draft) is a `!`: the mode, and the `!` leaves the text */
  ta.addEventListener("input", () => {
    if (ta.dataset.bash || (ta.bashBefore ?? "") !== "" || !ta.value.startsWith("!") || !bashOk(cur())) return;
    const c = ta.selectionStart; ta.value = ta.value.slice(1); ta.setSelectionRange(Math.max(0, c - 1), Math.max(0, c - 1));
    ta.bashBefore = ta.value;
    setBash(ta, true); ui.changed();
  });
  ta.addEventListener("keydown", e => {
    if (e.key === "Backspace" && leaveBash(false)) e.preventDefault();
  });
}
/* Enter in bash mode: one command at a time per session */
function runBang(s, ta) {
  const cmd = ta.value; if (!cmd.trim()) return;
  if (cur()?.bang?.running) { toast("A shell command is still running in this session. Wait for it, send it to the background, or stop it in its shell view."); return; }
  const done = ok => { if (!ok) giveBack(s.id, ["!" + cmd]); };
  if (!act({ t: "bang", sid: s.id, command: cmd, uuid: newUuid() }, { done, refused: "Plumie is reconnecting. Your command is still in the box." })) return;
  ta.value = ""; setBash(ta, false);
  ui.flush();
}

/* ---------- a terminal holds the session (R3.2): the box's one line, and the message that takes it back ----------
   Enter sends as usual (sendMsg); the backend takes the session back once the terminal is idle, and the box
   keeps the text until then. Any edit, or Esc, cancels the wait. */
let takeoverWait = null; // { sid, text, seen }
/* the take-back wait and what came back to a box follow a new id, and go with a closed chat (state.js perChat) */
perChat({
  rekey(from, to) { if (takeoverWait?.sid === from) takeoverWait.sid = to; rekeyIn(returned, from, to); },
  drop(sid) { if (takeoverWait?.sid === sid) takeoverWait = null; dropIn(returned, sid); },
});
const termPid = s => s?.state?.detail?.terminal || 0;
function cancelTakeBack() {
  if (!takeoverWait) return;
  if (!act({ t: "cancelTakeover", sid: takeoverWait.sid })) return; // still waiting, as the backend is
  takeoverWait = null; syncTakeover();
}
function mountTakeover(s, ta) {
  ta.closest(".composer").insertAdjacentHTML("beforeend", `<p class="term-line"></p><p class="term-wait" role="status"></p>`);
  ta.addEventListener("input", () => { if (takeoverWait?.sid === s.id && ta.value !== takeoverWait.text) cancelTakeBack(); });
  syncTakeover();
}
/* each session message: the line, the mark, and the box emptied once the message went to Claude */
export function syncTakeover() {
  const s = cur(), ta = document.getElementById("msg"), box = ta?.closest(".composer");
  if (!s || !box) return;
  const d = s.state.detail, pid = termPid(s), w = takeoverWait?.sid === s.id ? takeoverWait : null;
  if (w && d.takeover) w.seen = true;
  else if (w && (w.seen || !pid)) {
    if (!pid && s.state.light === "green") { // it went, as after any send
      if (ta.value === w.text) clearBox(ta);
      takeoverWait = null;
    } else if (w.seen) takeoverWait = null; // it didn't: the text stays, and the toast said why
  }
  const line = box.querySelector(".term-line"), mark = box.querySelector(".term-wait");
  if (line) line.textContent = pid ? "This chat is open in Terminal. Type there, or send here to bring it back." : "";
  if (mark) mark.textContent = d.takeover === "taking" ? "Bringing it back from the terminal…" : d.takeover || takeoverWait?.sid === s.id ? "Waiting for the terminal to finish…" : "";
  box.classList.toggle("held", Boolean(pid));
  if (ta.dataset.bash && !bashOk(s)) paintBash(s); // no bash mode in a session a terminal holds
  box.classList.toggle("taking", Boolean(mark?.textContent));
}
