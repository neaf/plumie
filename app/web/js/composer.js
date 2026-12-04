/* Composer: the message box, pasted images, the Actions list and the model picker (split from prototype/app.html),
   bash mode, the box's row of buttons and its one question (Close chat), and the terminal-held line. mountComposer runs once per
   session view (transcript.js renderConv), so data never resets what you type. */
import { store, cur, current, view, mounted, queuedOf, requestsOf, folderName } from "./state.js";
import { act } from "./connection.js";
import { esc, modelLabel } from "./format.js";
import { thumbHTML } from "./images.js";
import * as ui from "./ui-state.js";
import { closeStops, closeSession } from "./sidebar.js";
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

/* ---------- slash commands and /model, from the menu of the session's folder (the backend leaves out internal ones, sdk.ts) ---------- */
const MENU = () => store.menu[cur()?.cwd ?? ""] || { models: [], commands: [] };
/* the session's model (its choice, else the transcript's requestedModel) matched to a menu row by value or resolved id */
const modelOf = s => { const v = s?.model; const ms = MENU().models; return (v && (ms.find(x => x.value === v) || ms.find(x => x.resolved === v))) || (!v ? ms.find(x => x.value === "default") : null) || null; };
const modelValue = () => modelOf(cur())?.value ?? cur()?.model ?? "default";
export const modelName = () => {
  const s = cur(), m = modelOf(s);
  const cm = (m?.description || "").match(/currently ([^()]+)/);
  // no menu row yet (a folder's first launch): a name from the id (format.js); Default names what runs, the list marks Default
  const name = !m ? modelLabel(s?.model) : m.value === "default" && cm ? cm[1].trim() : m.name;
  /* "Opus 5.5 · Thinking: High" on the box row, its tooltip "Claude version" (Plumie P3.16, the word table) */
  return `${name}${s?.effort ? ` · Thinking: ${s.effort.charAt(0).toUpperCase()}${s.effort.slice(1)}` : ""}`;
};
/* the commands by name, then the one matcher (fuzzy.js, R3.14): ties keep that order */
/* Plumie's own commands (R5.15, R5.17): Plumie runs them, the message goes nowhere; a session's row of the same name gives way */
const OWN = [
  { name: "rules", description: "Where your rules and Plumie's disagree, and what you decided", hint: "" },
];
/* Claude's commands a Plumie button does (P6.1: "Connections" in the header is the one way in): not listed, and
   not sent when typed */
const BUTTONED = new Set(["mcp"]);
const commandsOf = () => [...OWN, ...MENU().commands.filter(c => !OWN.some(o => o.name === c.name) && !BUTTONED.has(c.name))];
const commandsFor = q => rank(commandsOf().sort((a, b) => a.name.localeCompare(b.name)), q, c => c.name);
/* A typed `/name` the session can't run (R5.16): not Plumie's, not in the session's command list (the menu; the
   backend leaves out only `__` names and server-side ones, sdk.ts toCommands). A path (`/Users/…`) is no command,
   and with no menu read yet nothing is refused. Returns the name refused, else null. */
function terminalOnly(text) {
  const m = /^\/([^\s/]+)(?:\s|$)/.exec(text.trimStart()); if (!m) return null;
  const name = m[1], cmds = MENU().commands;
  if (BUTTONED.has(name)) return name;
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
/* ---------- the Actions list (P3.14) and the model picker, one list above the box ----------
   Actions opens from the box's Actions button only, with its own find field and Close; typing `/` in the box is
   just text. Picking an action puts it in the box as a piece with Remove (the chip, below); Plumie's own commands
   open their panel at once. The header's model button opens the model picker in the same place. Esc closes
   either (keys.js escapeBox). */
let menu = null; // the box's list: { close(refocus), shown(), mode() "cmd" or "model" while shown }
function attachMenu(ta, onModel) {
  const box = document.getElementById("slash");
  let mode = null, items = [], ats = [], sel = 0, eff = null; // eff: the effort level picked on the selected model row; ats: each row's matched letters
  const fill = hits => { items = hits.map(h => h.row); ats = hits.map(h => h.at); };
  const shown = () => !box.hidden;
  const close = (refocus = false) => {
    if (box.hidden) return false;
    box.hidden = true; mode = null; box.innerHTML = ""; syncActs();
    if (refocus) ta.focus();
    return true;
  };
  const rows = () => box.querySelector(".rows");
  const draw = () => {
    const r = rows(); if (!r) return;
    if (!items.length) { r.innerHTML = `<div class="empty">${mode === "model" ? "No Claude versions to choose from yet" : "No matching action"}</div>`; return; }
    r.innerHTML = items.slice(0, 40).map((it, i) => mode === "model"
      ? `<div class="it" role="option" data-i="${i}" aria-selected="${i === sel}"><span class="n">${it.value === modelValue() ? "❯ " : "  "}${marked(it.name, ats[i])}</span><span class="d">${esc(it.description || "")}</span>${i === sel && (it.effort || []).length ? effortRow(it) : ""}</div>`
      : `<div class="it" role="option" data-i="${i}" aria-selected="${i === sel}"><span class="n">${marked(it.name, ats[i])}${it.hint ? ` <span class="h">${esc(it.hint)}</span>` : ""}</span><span class="d">${esc(it.description)}</span></div>`).join("");
    r.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    r.querySelectorAll(".it").forEach(el => el.onmousedown = e => {
      e.preventDefault(); const lv = e.target.closest("[data-eff]");
      if (lv && +el.dataset.i === sel) eff = lv.dataset.eff; else if (+el.dataset.i !== sel) { sel = +el.dataset.i; eff = effortFor(items[sel]); }
      pick();
    });
    /* in the model picker the pointer moves the selection, so the effort row follows it and can be clicked */
    if (mode === "model") r.querySelectorAll(".it").forEach(el => el.onmousemove = () => { const i = +el.dataset.i; if (i !== sel) { sel = i; eff = effortFor(items[sel]); draw(); } });
  };
  /* the effort levels of the selected model, a second row of choices; the chosen one is boxed */
  const effortFor = m => { const s = cur(), lv = m?.effort || []; return s?.effort && lv.includes(s.effort) ? s.effort : null; };
  const effortRow = m => `<span class="eff" role="radiogroup" aria-label="Thinking"><span class="eff-l">Thinking</span>${m.effort.map(l =>
    `<span class="eff-o" role="radio" data-eff="${esc(l)}" aria-checked="${l === eff}">${esc(l)}</span>`).join("")}</span>`;
  /* the list's frame: its head (the find field or the title) and Close, then its rows */
  const frame = head => {
    box.innerHTML = `<div class="head">${head}<button class="btn quiet" type="button" data-menu-close>Close</button></div><div class="rows" role="listbox"></div>`;
    box.hidden = false;
    const c = box.querySelector("[data-menu-close]");
    c.onmousedown = e => e.preventDefault(); c.onclick = () => close(true);
  };
  const pick = () => {
    const it = items[sel]; if (!it) return;
    if (mode === "model") { close(true); onModel(it, (it.effort || []).includes(eff) ? eff : null); return; }
    if (it.name === "model") { openModels(); return; }
    if (OWN.some(o => o.name === it.name)) { close(); runOwn(it.name); return; }
    close(true); setAction(ta, it.name);
  };
  const openActions = () => {
    mode = "cmd"; frame(`<input id="act-q" autocomplete="off" spellcheck="false" placeholder="Find an action" aria-label="Find an action">`);
    const q = document.getElementById("act-q");
    q.addEventListener("input", () => { fill(commandsFor(q.value)); sel = 0; draw(); });
    q.addEventListener("keydown", menuKey);
    q.addEventListener("blur", () => setTimeout(() => { if (mode === "cmd" && !box.contains(document.activeElement) && document.activeElement !== ta) close(); }, 120));
    fill(commandsFor("")); sel = 0; draw(); syncActs();
    q.focus();
  };
  const openModels = () => {
    mode = "model"; frame(`<span class="title">Claude version</span>`);
    items = MENU().models; ats = []; sel = Math.max(0, items.findIndex(m => m.value === modelValue())); eff = effortFor(items[sel]); draw(); syncActs();
    ta.focus();
  };
  ta.openModels = openModels;
  ta.openActions = () => { if (mode === "cmd") close(true); else openActions(); };
  /* while the list shows it has the arrows, Tab and Enter of its field (the Actions find field, or the box for the
     model picker); first of the box's listeners, so its Enter comes before the send's */
  function menuKey(e) {
    if (box.hidden) return;
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !items.length) { e.preventDefault(); e.stopImmediatePropagation(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; if (mode === "model") eff = effortFor(items[sel]); draw(); }
    else if (mode === "model" && (e.key === "ArrowLeft" || e.key === "ArrowRight") && (items[sel]?.effort || []).length) {
      e.preventDefault(); e.stopImmediatePropagation();
      const lv = items[sel].effort, i = lv.indexOf(eff), step = e.key === "ArrowRight" ? 1 : -1;
      eff = i < 0 ? lv[step > 0 ? 0 : lv.length - 1] : lv[Math.min(lv.length - 1, Math.max(0, i + step))]; draw();
    }
    else if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); e.stopImmediatePropagation(); pick(); }
  }
  ta.addEventListener("keydown", e => { if (mode === "model") menuKey(e); });
  ta.addEventListener("blur", () => setTimeout(() => { if (mode === "model" && document.activeElement !== ta && !box.contains(document.activeElement)) close(); }, 120)); // the model button refocuses it
  menu = { close, shown, mode: () => (shown() ? mode : null) };
}

/* ---------- a picked action: a piece in the box with Remove (P3.14) ----------
   The box holds its name apart from your words (ta.dataset.action); it goes as `/<name> <your words>`, as the CLI
   runs it. A draft, a refused send or a message an interrupt gave back that starts with `/<name> ` for one of the
   session's commands becomes the piece again (the same way a leading `!` is bash mode); typing `/` by hand stays text. */
const isAction = name => MENU().commands.some(c => c.name === name) && !OWN.some(o => o.name === name) && !BUTTONED.has(name) && name !== "model";
function setAction(ta, name) {
  if (name) ta.dataset.action = name; else delete ta.dataset.action;
  renderPicked(); syncActs(); ui.changed();
  ta.focus();
}
function renderPicked() {
  const ta = document.getElementById("msg"), el = ta?.closest(".composer")?.querySelector(".picked"); if (!el) return;
  const name = ta.dataset.action;
  el.innerHTML = name ? `<span class="chip act"><span class="k">Action</span> <b>${esc(name)}</b> <button class="link" type="button" data-unpick>Remove</button></span>` : "";
}
/* the box's message as it goes: the action, then your words */
const boxText = ta => (ta.dataset.action ? `/${ta.dataset.action} ` : "") + ta.value;
function mountPicked(ta) {
  const box = ta.closest(".composer");
  box.insertAdjacentHTML("afterbegin", `<div class="picked"></div>`);
  box.querySelector(".picked").addEventListener("click", e => { if (e.target.closest("[data-unpick]")) setAction(ta, null); });
  ta.addEventListener("input", () => {
    if (ta.dataset.action || ta.dataset.bash || (ta.bashBefore ?? "") !== "") return;
    const m = /^\/([^\s/]+)(?: |$)/.exec(ta.value); if (!m || !isAction(m[1])) return;
    ta.value = ta.value.slice(m[0].length); ta.dataset.action = m[1]; ta.bashBefore = ta.value;
    renderPicked(); ui.changed();
  });
  renderPicked();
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
/* the ✕: the image goes, with its tag and one space beside it */
export function unattach(i) {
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
   ack (a refused send gives it back) */
let shown = [];
const flying = new Set();
const free = list => { for (const a of list) if (!attachments.includes(a) && !flying.has(a) && !ui.held(a.url)) URL.revokeObjectURL(a.url); };
/* the pasted images as thumbnails (images.js), each with Remove under it, always drawn (P3.2) */
function renderAttachments() {
  free(shown); shown = attachments.slice();
  const box = conv().querySelector(".composer .attach"); if (!box) return;
  box.classList.add("thumbs");
  box.innerHTML = attachments.map((a, i) => `<figure class="thumb-wrap" data-n="${a.n || 0}">${thumbHTML(a.url, 0, 0, `Pasted image ${a.n || i + 1}`)}<button class="unattach link" type="button" data-unattach="${i}" aria-label="Remove pasted image ${a.n || i + 1}">Remove</button></figure>`).join("");
  markUntagged(); syncActs();
}
/* the box's text as a draft keeps it: with the `!` of bash mode, or the picked action */
const boxValue = ta => (ta.dataset.bash ? "!" : "") + boxText(ta);
ui.useBox({ attachments, value: boxValue, render: renderAttachments });
/* the box row's Claude version button and /model open the same picker */
export function openModelPicker() {
  const ta = document.getElementById("msg"); if (!ta) return;
  ta.focus(); ta.openModels?.();
}

/* ---------- the box's buttons (P3.1, P3.3, P3.5, P3.15) ----------
   A row under the box: Actions and the Claude version ("Opus 5.5 · Thinking: Medium", P3.16) on the left; on the right "Send to background" while Claude's foreground command
   or subagent runs, Stop while Claude works (beside Send, which stays), and Send. A view with no box (a subagent,
   a shell or monitor) has the row in the box's place with what acts on what it shows: Stop for a run that can be
   stopped, or for Claude's turn in its foreground step's view. Each acts on one click; only Close chat asks, in
   the box, and only when closing would stop work. A view switch takes the question away. */
let ask = null; // the box's one question: { kind: "close", sid }
export const prompt = () => ask?.kind || null;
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
/* the box's draft as a message: text, an action or a tagged image, not a `!` command (that runs, it isn't sent) */
const draftIn = ta => Boolean(ta) && !ta.dataset.bash && Boolean(ta.value.trim() || ta.dataset.action || attachments.some(a => tagged(a, ta.value)));
/* Send now: the main turn of a session Plumie drives runs, no card waits (it comes first), and messages are
   queued or a draft is in the box; the backend picks how the turn changes (session.ts nowRoute) */
export const canSendNow = s => Boolean(s) && s.state.driven && !termPid(s) && !view && s.state.light === "green" && !requestsOf(s).length
  && (queuedOf(s).length > 0 || draftIn(document.getElementById("msg")));
function askInBox(kind, html) {
  const box = conv().querySelector(".dock .composer"); if (!box) return false;
  dismiss();
  ask = { kind, sid: current };
  const p = box.querySelector(".int-ask") || box.appendChild(Object.assign(document.createElement("p"), { className: "int-ask" }));
  p.setAttribute("role", "alert"); p.innerHTML = html;
  box.classList.add("asking");
  syncActs();
  return true;
}
function dismiss() {
  ask = null;
  conv().querySelectorAll(".composer.asking").forEach(b => b.classList.remove("asking"));
  syncActs();
}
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
/* Send to background: backgroundTasks() on the session's process; the backend says so only when nothing moved */
function toBackground() { const s = cur(); if (bgSteps(s).length) act({ t: "background", sid: s.id }); }
/* Send now, on the waiting messages' heading (transcript.js) */
export function sendNowNow() { const s = cur(); if (canSendNow(s)) sendNow(s); }
/* Close chat (the header's button, ⌘W): at once when nothing would stop, else one question in the box with
   Close and Cancel. A session another process drives is only removed from Plumie, at once. The session keeps
   its place and comes back from the Open list. */
export function closeChat() {
  const s = cur(); if (!s) return;
  const other = !s.state.driven || Boolean(termPid(s)), stops = other ? "" : closeStops(s);
  if (!stops) { dismiss(); closeSession(s); return; }
  askInBox("close", `<b>Close this chat?</b> Claude stops working on it. ${esc(stops)} <span class="ask-acts"><button class="btn" type="button" data-ask="yes">Close</button><button class="btn quiet" type="button" data-ask="no">Cancel</button></span>`);
}
function confirm() {
  const a = ask; dismiss();
  const s = cur(); if (!a || a.sid !== current || !s) return;
  if (a.kind === "close") closeSession(s);
}
/* Esc (keys.js): the Actions or model list, then the box's question, then a take-back from the terminal, then
   bash mode; true when one of them closed */
export function escapeBox() {
  if (menu?.close(true)) return true;
  if (ask) { dismiss(); focusBox(); return true; }
  if (takeoverWait && takeoverWait.sid === current) { cancelTakeBack(); return true; }
  return leaveBash(true);
}
/* typing goes to the box (keys.js): false when this view has none to type in */
export function focusBox() {
  const ta = document.getElementById("msg");
  if (!ta || cur()?.gone || ta.closest(".composer.asking")) return false;
  if (document.activeElement !== ta) ta.focus({ preventScroll: true });
  return true;
}
/* each session or items frame (main.js): the view changed under the question, and the buttons follow the state */
export function syncPrompt() {
  if (ask && (ask.sid !== current || !conv().querySelector(".composer.asking"))) dismiss();
  syncActs();
}
document.addEventListener("mousedown", e => { if (ask && !e.target.closest?.(".int-ask")) dismiss(); }, true);
document.addEventListener("click", e => {
  const b = e.target.closest?.(".int-ask [data-ask]"); if (!b) return;
  if (b.dataset.ask === "yes") confirm(); else { dismiss(); focusBox(); }
});

/* the row, drawn once per box; each frame shows or hides its buttons from the state */
const ROW = `<div class="c-row"><button class="btn" type="button" data-box="actions" aria-haspopup="listbox" title="Your actions and Claude's commands">Actions</button><button class="btn" type="button" data-box="model" id="model-label" aria-haspopup="listbox" title="Claude version"></button><span class="grow"></span><button class="btn" type="button" data-box="bg" hidden title="Claude's running command goes on in the background, and Claude goes on">Send to background</button><button class="btn" type="button" data-box="stop" hidden title="Stop Claude (Esc)">Stop</button><button class="btn primary" type="button" data-box="send" disabled title="Send (Enter)">Send</button></div>`;
const VROW = `<div class="c-row"><span class="grow"></span><button class="btn" type="button" data-box="bg" hidden title="Claude's running command goes on in the background, and Claude goes on">Send to background</button><button class="btn" type="button" data-box="stop" hidden>Stop</button></div>`;
export function syncActs() {
  const box = conv()?.querySelector(".dock .composer"); if (!box) return;
  const s = cur(), ta = document.getElementById("msg");
  let row = box.querySelector(":scope > .c-row");
  if (!row) { box.insertAdjacentHTML("beforeend", ta ? ROW : VROW); row = box.querySelector(":scope > .c-row"); }
  const show = (k, on) => { const b = row.querySelector(`[data-box="${k}"]`); if (b) b.hidden = !on; return b; };
  if (ta) {
    show("bg", bgSteps(s).length > 0);
    show("stop", canInterrupt(s));
    const send = show("send", true); send.disabled = !(draftIn(ta) || (ta.dataset.bash && ta.value.trim()));
    send.textContent = ta.dataset.bash ? "Run" : "Send";
    const a = show("actions", true); a.disabled = Boolean(ta.dataset.bash); a.setAttribute("aria-expanded", String(Boolean(menu?.mode() === "cmd")));
    const m = show("model", true), label = modelName(); if (m.textContent !== label) m.textContent = label;
    m.setAttribute("aria-expanded", String(menu?.mode() === "model"));
  } else {
    const b = s && stoppable(s), step = Boolean(shownBg()?.step) && canInterrupt(s);
    show("bg", bgSteps(s).length > 0);
    const stop = show("stop", Boolean(b || step));
    stop.title = b ? "Stop this command" : "Stop Claude (Esc)";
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
  else if (k === "actions" && ta) ta.openActions?.();
  else if (k === "model" && ta) { if (menu?.mode() === "model") menu.close(true); else openModelPicker(); }
});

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
/* the images a send carries, in the shape the backend reads (sdk.ts userContent: the text, then these in tag
   order), or null after a toast when one can't go; the backend checks the same caps (sdk.ts imageError), but
   a frame over the socket's cap would close the socket instead of answering */
function imagesOf(going) {
  const images = []; let total = 0;
  for (const a of going) {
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
  ta.value = ""; ta.style.height = "auto";
  delete ta.dataset.action; renderPicked();
  attachments.length = 0; renderAttachments();
  ui.flush(); // the sent draft is gone from the backend at once, its images too
}
/* s.id follows the session when its id changes (a new session's real id), so the message reaches it */
function sendMsg(s, ta) {
  if (ta.dataset.bash) { runBang(s, ta); return; }
  const going = attachments.filter(a => tagged(a, ta.value)); // an image whose tag was deleted stays behind
  const v = boxText(ta); // a picked action goes first, as `/<name> `
  if (!v.trim() && !going.length) return;
  if (v.trim() === "/model" && !going.length) { ta.value = ""; delete ta.dataset.action; renderPicked(); ta.dispatchEvent(new Event("input")); ui.changed(); openModelPicker(); return; } // typed in full: the picker, not a message
  const own = OWN.find(o => v.trim() === `/${o.name}`);
  if (own && !going.length) { ta.value = ""; ta.dispatchEvent(new Event("input")); ui.changed(); runOwn(own.name); return; } // Plumie's panel or card, not a message (R5.15, R5.17)
  const sending = unaliased(v); // before the R5.16 check: the alias names a row the session runs
  const only = terminalOnly(sending);
  if (only) { toast(BUTTONED.has(only) ? "Use the Connections button in the chat's header" : `/${only} works only in a terminal`); return; } // the box keeps it (R5.16)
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
  const text = boxText(ta), uuid = newUuid();
  const done = ok => { for (const a of going) flying.delete(a); if (ok) free(going); else giveBack(s.id, [text], going); };
  if (!act({ t: "sendNow", sid: s.id, draft: { text: unaliased(text), images, uuid } }, { done, refused: KEPT })) return;
  for (const a of going) flying.add(a);
  const log = document.getElementById("log"); // as a send: at the end, the log scrolls on to show its band (takeSent)
  sent = log && ui.atEnd(log) ? { id: uuid, at: performance.now() } : null;
  clearBox(ta);
}

export function mountComposer(s) {
  const ta = document.getElementById("msg");
  ask = null; // switching sessions or views cancels a prompt
  menu = null;
  if (!ta) { syncActs(); return; } // a subagent, shell or monitor view has no box (R5.12): only its row; the draft waits for Main conversation
  ta.closest(".composer").classList.add("msgbox");
  renderAttachments();
  /* a pick is stored per session (the backend's session message updates the header) and applied to a running process (setModel, the effort through applyFlagSettings) */
  attachMenu(ta, (m, effort) => {
    act({ t: "setModel", sid: s.id, model: m.value, effort }); // the header shows it once stored; a running CLI also writes "/model …" to the transcript
  });
  /* Enter sends, Shift+Enter breaks the line (the list above takes Enter while it shows); Esc is keys.js's */
  ta.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMsg(s, ta); }
  });
  mountPicked(ta);
  mountBash(s, ta);
  ta.addEventListener("input", () => { ta.style.height = "auto"; ta.style.height = Math.min(240, ta.scrollHeight) + "px"; markUntagged(); syncActs(); });
  /* the whole box is the touch target: a press anywhere in it that isn't on a control focuses the field,
     with the caret at the end when it lands outside the text */
  const box = ta.closest(".composer");
  box.addEventListener("mousedown", e => {
    if (e.target === ta || e.target.closest("button, a, input, .slash, .attach img")) return;
    e.preventDefault(); ta.focus(); const n = ta.value.length; ta.setSelectionRange(n, n);
  });
  ta.addEventListener("paste", e => {
    for (const item of e.clipboardData?.items || []) if (item.type.startsWith("image/")) {
      e.preventDefault(); const file = item.getAsFile(), a = { id: ui.newId(), n: nextImageNumber(cur(), ta.value), mediaType: file.type, url: URL.createObjectURL(file), data: null };
      attachments.push(a); insertTag(ta, a.n); renderAttachments();
      /* then kept with the draft; an image removed (or sent away) before the read ends leaves nothing to keep */
      const r = new FileReader(); r.onload = () => { a.data = r.result; if (attachments.includes(a) || ui.held(a.url)) ui.changed(); }; r.readAsDataURL(file);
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
  const waiting = queuedOf(s).length;
  ta.placeholder = on ? `Run a shell command in ${folderName(s.cwd)} · ${BASH_BACK}` : waiting ? `${waiting} waiting for Claude's next step` : "Ask Claude…";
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
  if (cur()?.bang?.running) { toast("A shell command is still running in this session. Wait for it, or stop it in its shell view."); return; }
  const done = ok => { if (!ok) giveBack(s.id, ["!" + cmd]); };
  if (!act({ t: "bang", sid: s.id, command: cmd, uuid: newUuid() }, { done, refused: "Plumie is reconnecting. Your command is still in the box." })) return;
  ta.value = ""; ta.style.height = "auto"; setBash(ta, false);
  ui.flush();
}

/* ---------- a terminal holds the session (R3.2): the box's one line, and the message that takes it back ----------
   Enter sends as usual (sendMsg); the backend takes the session back once the terminal is idle, and the box
   keeps the text until then. Any edit, or Esc, cancels the wait. */
let takeoverWait = null; // { sid, text, seen }
const termPid = s => s?.state?.detail?.terminal || 0;
function cancelTakeBack() {
  if (!takeoverWait) return;
  if (!act({ t: "cancelTakeover", sid: takeoverWait.sid })) return; // still waiting, as the backend is
  takeoverWait = null; syncTakeover();
}
function mountTakeover(s, ta) {
  ta.closest(".composer").insertAdjacentHTML("beforeend", `<p class="term-line"></p><p class="term-wait" role="status"></p>`);
  ta.addEventListener("input", () => { if (takeoverWait?.sid === s.id && boxText(ta) !== takeoverWait.text) cancelTakeBack(); });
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
      if (boxText(ta) === w.text) clearBox(ta);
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
