/* Transcript: the session view (requirements R5): its frame, the header, and the log as keyed blocks, as the
   Claude Code CLI shows a conversation: prompts, Claude's text, tool steps and runs, subagent waves and
   reports, files changed, the turn's "Worked for" line, the live line, queued and held messages, `!`
   commands. renderLog patches the blocks by key, so open steps, diffs and folds stay as they are. */
import { store, current, view, cur, isViewed, selectView, requestsOf, waitingOf, queuedOf, mounted, setMounted, nowish, agentsOf, agentById, agentName, agentMs, ownBg, bgById, keepOnly, folderName } from "./state.js";
import { request, act } from "./connection.js";
import * as ui from "./ui-state.js";
import { openSteps } from "./ui-state.js";
import { esc, lineHTML, markAt, took, hhmm, day, live, age, until, still, bytes } from "./format.js";
import { md, linkText } from "./md.js";
import { toast } from "./toast.js";
import { ind, kind, KG, kindCount } from "./marks.js";
import { bgOf, bgState, renderRail } from "./rail.js";
import { shownBg, bgHeaderHTML, titleWithCrumb, bgLogEntries, loadEarlierOutput, syncRunDock, runDockHTML, typesTo, applyStepOutput, leaveRuns } from "./bg-view.js";
import { ownRowHTML, ownRun } from "./runs.js";
import { thumbsHTML } from "./images.js";
import { previewClick } from "./preview.js";
import { plainClick } from "./plain-click.js";
import { filesBlockHTML, onFilesRedraw } from "./made-files.js";
import { renderCard, resetCard, withPending, extAsk, withAnswered, answeredLocal, inDock, onAnswered, onSending, permSending, doneHTML, permLineHTML, doneOfAsk, doneOfPlan, doneOfStep, wireDone } from "./card.js";
import { mountComposer, paintBash, unattach, takeSent, canSendNow, sendNowNow, syncActs } from "./composer.js";
import { openFind } from "./find.js";
import { canStop, stopRun } from "./runs.js";
import { FIND_BTN } from "./bg-view.js";
import { renderDockOwn } from "./folder-list.js";
import { ensureChat } from "./new-chat.js";
import { headHTML, keepFields, onHeadChange, closeChat } from "./chat-head.js";
import { fitTables, watchTables } from "./table-fit.js";
import { connLines, signedOutHTML } from "./trouble.js"; // plain errors (P1.3, P7.2): lines in the log
import { mcpOf } from "./mcp-panel.js";
import { reportReplies } from "./report-replies.js";

/* ---------- conversation, rendered like the CLI ---------- */

/* a foreground Bash or Agent still running: b, b can send it to the background, and the first b marks it (R9) */
const REPLY = { copy: true }; // Claude's text, a report and the streaming reply: their code blocks have a copy button (R5.10)
const STREAMING = { copy: true, live: true }; // the streaming reply's text changes each frame: md.js doesn't keep it
const isFg = t =>!!t.fg && t.state === "running";
/* such a step named on the live line carries the mark there, and only there: its own row, group row or
   subagent name doesn't (R9.5). Set by logEntries before it renders. */
let onLive = null;
const fgMark = t => isFg(t) && t.id !== onLive ? " data-fg" : "";
/* a step a permission check denied with no card answer above it says who said no: auto mode, or you at a terminal */
const deniedWord = t => t.state === "denied" && !t.answer ? (t.denied === "auto" ? "Blocked by auto mode" : "Denied") : "";
/* a start_session step that started a session (R3.15): its result line links to it, as a subagent's name does */
/* a message from another Claude session (2026-12-09): "Message from <name>" on a quiet card, the name a link when Plumie
   has that chat, and the message under it as a reply is drawn. The CLI's envelope and its paragraph for Claude never
   reach the page (claude-jsonl.ts peerOf) */
function peerHTML(it) {
  const name = it.from || "another session", s = peerChat(it.from, it.fromSession);
  return `<div class="ln peer${it.queued ? " mid" : ""}"><span class="g"${markAt(it.ts)}>${ind("s_peer")}</span><div class="peer-card"><div class="peer-head">Message from ${chatLink(name, s)}</div><div class="md">${md(it.text || "", REPLY)}</div></div></div>`;
}
const startedHTML = t => `<span class="started">Started <button class="alink" data-session="${esc(t.session)}" title="Open this chat">${esc(t.obj || "the new chat")}</button></span>`;
let showSession = () => {};
export function onSession(fn) { showSession = fn; } // main.js: selects it, or opens it again
/* Claude's Bash and Monitor steps, foreground and background, are steps like the others (R5.6, 2026-11-26, the
   user's decision; it replaces the same day's run rows): they fold with the steps around them and expand in place.
   The live line naming a Bash opens its shell view (R5.5). */
const isShell = t => t.name === "Bash" || t.name === "Monitor";
let rowOf = () => null; // the session the `!` rows are drawn for: its runs (set by itemsHTML)
/* the source the viewer names for a step's images: a Read's file path, otherwise the step as its line reads */
const imgFrom = t => t.name === "Read" && t.obj ? t.obj : `${connOf(t) ? t.verb : toolName(t)}${t.obj ? `(${t.obj})` : ""}`;

/* ---------- a step, expanded (R5.6): its command or input, then its result under the drawn corner ----------
   The page has the result's first 20 lines (4 KB at most); "Show all" asks the server for the rest
   (`toolOutput`), which reads it again from the transcript file. Open steps are kept by item id. */
const fullOut = new Map();
let stepAsked = null; // the step whose full result was asked for, until the reply (or a toast)
/* a toast came instead of a reply (a failed toolOutput), or a new hello (a reply lost with the old socket never comes):
   "Show all" and "Show N earlier" may ask again (main.js) */
export function clearAsked() { stepAsked = null; earlierAsked = null; }
const stepKey = id => `${current}|${view || ""}|${id}`;
const hasStep = t => !!(t.input || t.out || editOf(t));
/* an Edit, MultiEdit or Write that went through expands to its diff (R5.6, 2026-11-25), in the view a Files
   changed row opens (diffBox), and its line shows the counts; a failed or denied one keeps its error and has no patch */
const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write"]);
const editOf = t => EDIT_TOOLS.has(t.name) && t.state === "done" && t.patch && !t.patch.bare && t.patch.hunks?.length ? t.patch : null;
const editCounts = t => editOf(t) ? ` <span class="dc">${countsHTML(t.patch.add, t.patch.del)}</span>` : "";
/* the diff is on the page (400 lines at most), so the 20-line cut is made here and "Show all" (key `diff:<id>`) opens it in place */
const DIFF_LINES = 20, openDiffs = new Set();
function editHTML(t) {
  const p = editOf(t), total = p.hunks.reduce((n, h) => n + h.lines.length, 0), key = `diff:${t.id}`;
  const cut = total > DIFF_LINES && !openDiffs.has(stepKey(key));
  const more = cut ? `<p class="earlier more"><button data-full="${esc(key)}">Show all ${total} lines</button></p>` : "";
  return `<div class="step-out"><div class="res"><span class="lcorner" aria-hidden="true"></span>${diffBox([p], "", cut ? DIFF_LINES : Infinity)}</div>${more}</div>`;
}
const stepOpen = t => openSteps.has(stepKey(t.id)) ? ` open data-step="${esc(t.id)}"` : ` data-step="${esc(t.id)}"`;
/* One run, expanded: a tool step (R5.6, running or finished) and a `!` command share it.
   runView({ key, input, desc, out, err, truncatedTotal, running, startedAt, note, exit, stopped })
     key            the id "Show all" asks the server for (`toolOutput`, data-full)
     input, desc    the command or input on top, and a quiet description over it ("" for none)
     out, err       the output and stderr so far (null: none yet; "" when finished: "No output")
     truncatedTotal the full line count when out is the first 20 lines (0: not cut)
     running        a live "Running, 42s" (from startedAt, ISO or ms; plain "Running" without it)
     note           a quiet line under the running one, such as "Output shows when it finishes"
     shell          the running line starts with the moving shell mark: the command the session runs, past 3 s (R5.6)
     exit, stopped  "Exit code N" when non-zero, "Stopped" when interrupted
   The result rows sit under the drawn guide: the first carries the corner, the rest align with it. */
function runView({ key = "", input = "", desc = "", out = null, err = "", truncatedTotal = 0, running = false, startedAt = null, note = "", shell = false, exit = null, stopped = false } = {}) {
  const rows = [], row = (html, cls = "") => rows.push([html, cls]);
  if (out) row(`<span class="out">${linkText(out)}</span>`); // a URL in it is a link (an MCP server's sign-in link)
  if (err) row(`<span class="out err">${linkText(err)}</span>`);
  const more = truncatedTotal ? `<p class="earlier more"><button data-full="${esc(key)}">Show all ${+truncatedTotal} lines</button></p>` : "";
  const after = [];
  if (running) {
    const at = startedAt === null || startedAt === undefined || startedAt === "" ? null : new Date(startedAt);
    const words = `<span class="run">Running${at && !isNaN(at) ? `, ${live(at.toISOString(), Date.now() - at)}` : ""}</span>`;
    after.push(shell ? [`<span>${ind("k_shell")}${words}</span>`, "running rst"] : [words, "running"]);
    if (note) after.push([`<span class="note">${esc(note)}</span>`, "note"]);
  } else {
    if (out === "" && !err) row(`<span>No output</span>`);
    if (stopped) after.push([`<span>Stopped</span>`, ""]);
    else if (exit !== null && exit !== undefined && +exit !== 0) after.push([`<span>Exit code ${esc(exit)}</span>`, "failed"]);
  }
  const all = [...rows, ...after];
  const res = ([html, cls], i) => `<div class="res${cls ? ` ${cls}` : ""}">${i === 0 ? `<span class="lcorner" aria-hidden="true"></span>` : "<span></span>"}${html}</div>`;
  const head = `${desc ? `<div class="desc">${esc(desc)}</div>` : ""}${input ? `<div class="cmd">${esc(input)}</div>` : ""}`;
  return `<div class="step-out${running ? " running" : ""}">${head}${rows.map(res).join("")}${more}${after.map((r, i) => res(r, rows.length + i)).join("")}</div>`;
}
function stepHTML(t) {
  if (editOf(t)) return editHTML(t);
  /* a message Claude sent (2026-12-09): the text it sent, drawn as a reply is; the tool's own receipt isn't shown */
  if (t.name === "SendMessage" && t.input) return `<div class="step-out"><div class="res sent"><span class="lcorner" aria-hidden="true"></span><div class="md">${md(t.input, REPLY)}</div></div></div>`;
  const o = t.out, full = fullOut.get(stepKey(t.id)), running = t.state === "running" && !o;
  /* the SDK's tool_progress carries only the elapsed time (sdk.d.ts SDKToolProgressMessage), so a
     driven session's step says its output comes at the end; a session Plumie doesn't drive has no progress.
     The command the session runs, once past 3 s (status.ts commandOf), has the shell mark on its state line, and
     the main turn's own says how to watch it (R5.6, 2026-11-27, prototype/storyboards/working-vs-running-storyboard.html):
     with its task id (`fg`) the live line opens its shell view, which shows its output as it comes (decision 41) */
  const st = cur()?.state, c = running && st?.command?.id === t.id ? st.command : null;
  const note = !running || !st?.driven ? "" : c && !c.agent && t.fg ? "Output shows when it finishes · Click the live line to watch it" : "Output shows when it finishes";
  return runView({
    key: t.id, input: t.input || "", out: o ? (full !== undefined ? full : o.text || "") : null,
    truncatedTotal: o && o.cut && full === undefined ? +o.lines : 0,
    running, startedAt: t.since || c?.since || null, note, shell: !!c, stopped: !!(o && o.interrupted),
  });
}
function showAll(id) {
  const key = stepKey(id);
  if (id.startsWith("diff:")) { openDiffs.add(key); renderLog(); return; } // so is an edit's diff
  if (stepAsked === key) return;
  if (request({ t: "toolOutput", sid: current, agent: view || null, toolUseId: id })) stepAsked = key;
}
export function applyToolOutput(m) {
  applyStepOutput(m); // a step's shell view has its whole result too (bg-view.js)
  const key = `${m.sid}|${m.agent || ""}|${m.toolUseId}`;
  if (stepAsked === key) stepAsked = null;
  fullOut.set(key, String(m.text ?? ""));
  if (isViewed(m.sid, m.agent)) renderLog();
}
/* Steps fold into one line, a single step too ("1 Bash command", R5.6, 2026-11-26, the user's decision); a click lists
   them, each on its own line, which expands to its command and result. Every such line is one line (lineHTML). */
function toolsHTML(run) {
  /* counted by Plumie's word for each step (stepKey): a connection's steps by its name, any step Plumie has no word
     for as "did a step" (P9.4) */
  const counts = {}, runs = new Set(); run.forEach(t => { const k = stepCount(t); counts[k] = (counts[k] || 0) + 1; if (t.state === "running") runs.add(k); });
  const label = { Plan: n => `showed ${n} plans`, "Loaded tools": n => "got ready", Ran: n => `ran ${n} commands`, Read: n => `read ${n} files`, Edited: n => `edited ${n} files`, Wrote: n => `wrote ${n} files`,
    Searched: n => `searched ${n} times`, "Searched the web": n => `searched the web ${n} times`, Subagent: n => `started ${n} helpers`, Fetched: n => `fetched ${n} pages`, Skill: n => `used ${n} actions`, Watched: n => `started ${kindCount("mon", n)}`, "Start session": n => `started ${n} chats` };
  const one = { Plan: "showed a plan", "Loaded tools": "got ready", Ran: "ran a command", Read: "read 1 file", Edited: "edited 1 file", Wrote: "wrote 1 file", Searched: "searched once", "Searched the web": "searched the web", Subagent: "started a helper", Fetched: "fetched 1 page", Skill: "used an action", Watched: `started a ${KG.mon[0]}`, "Start session": "started a chat" };
  /* a single step that still runs says so in the present, in the live line's words: "Running a command", never
     "Ran a command" while it runs (2026-12-04, the author: "weird working line"); a count of several stays past */
  const doing = { Plan: "showing a plan", "Loaded tools": "getting ready", Ran: "running a command", Read: "reading 1 file", Edited: "changing 1 file", Wrote: "writing 1 file", Searched: "searching",
    "Searched the web": "searching the web", Subagent: "starting a helper", Fetched: "reading a web page", Skill: "using an action", Watched: `starting a ${KG.mon[0]}`, "Start session": "starting a chat" };
  const said = new Set(Object.values(SAID)), now = v => counts[v] === 1 && runs.has(v);
  /* html: a connection's name is the user's own, in its span (words.mjs skips it) */
  let text = Object.entries(counts).map(([v, n]) => v.startsWith(CONN) ? `${now(v) ? "looking" : "looked"} in <span class="theirs">${esc(v.slice(CONN.length))}</span>${n === 1 ? "" : ` ${n} times`}`
    : v.startsWith(MSG) ? `${now(v) ? "sending" : "sent"} ${n === 1 ? "a message" : `${n} messages`} to <span class="theirs">${esc(v.slice(MSG.length))}</span>`
    : esc(said.has(v) ? `${v}${n === 1 ? "" : ` ${n} times`}` : now(v) ? (doing[v] || "doing a step") : n === 1 ? (one[v] || "did a step") : (label[v] || (n => `did ${n} steps`))(n))).join(", ");
  text = text.charAt(0).toUpperCase() + text.slice(1);
  /* "1 running" counts only the running steps the words don't name in the present already */
  const fails = run.filter(t => t.state === "failed").length, running = run.filter(t => t.state === "running").length - Object.keys(counts).filter(now).length;
  /* one step's dot reads its state, as the step's own. "done" adds no class: it is the day separator's (.done, its
     margin and grey), which made a single done step's line 3.5px taller and grey, so it jumped when a second step came
     (2026-11-27, the user: "Changing from 1 Bash command to 2 Bash commands changes the row height by a pixel or two") */
  const cls = run.length === 1 ? (run[0].state !== "done" ? esc(run[0].state) : "") : fails ? "failed" : "";
  return `<div class="ln tool ${cls}"><span class="g"${markAt(run[0].ts)}>●</span><details class="fold"><summary${run.some(fgMark) ? " data-fg" : ""}>${lineHTML("", `<span class="name">${text}</span>`, `${fails ? ` <span style="color:var(--red)">${fails} failed</span>` : ""}${running ? ` <span style="color:var(--green)">${running} running</span>` : ""} <span class="hint">(click to expand)</span>`)}</summary>
    <div class="body">${run.map(t => {
      const o = objOf(t), row = `<span class="lcorner" aria-hidden="true"></span>${lineHTML(`<span class="name" style="font-weight:400;color:inherit">${esc(toolName(t))}</span>${o ? "(" : ""}`, o, `${o ? ")" : ""}${editCounts(t)}${t.state === "failed" ? ", failed" : deniedWord(t) ? `, ${deniedWord(t).toLowerCase()}` : t.state === "stopped" ? ", stopped" : t.state === "running" ? ", running" : ""}${t.session ? `: ${startedHTML(t)}` : ""}`)}`, cls = `res ${t.state === "failed" ? "failed" : ""}`;
      return hasStep(t) ? `<details class="step"${stepOpen(t)}><summary class="${cls}"${fgMark(t)}>${row}</summary>${stepHTML(t)}</details>` : `<div class="${cls}"${fgMark(t)} data-item="${esc(t.id)}">${row}</div>`;
    }).join("")}</div></details>${thumbsHTML(run.flatMap(t => (t.imgs || []).map(m => ({ ...m, from: imgFrom(t) }))), current, view)}</div>`; // one row for the run's images (R5.12b)
}

/* a step's display name in the opened list: the tool's Claude Code CLI name, as in the terminal, its raw form; a
   connection's step names the connection ("Looked in calendar", Plumie P6.3) */
function toolName(t) { const c = connOf(t); return c ? `Looked in ${c}` : t.name && !t.name.startsWith("mcp__") ? (t.name === "Task" ? "Agent" : t.name) : t.verb; }
/* the connection a step looked in: its name as the chat's Connections list has it (mcp-panel.js), else the
   step's name's part for it; null for any other step, and for Plumie's own tools (own-tools.ts), under today's
   server name and the predecessor's that older transcripts hold */
const CONN = "\u0001conn:";
const MSG = "\u0001msg:"; // a SendMessage step, counted by whom it went to: "Sent a message to <name>"
const OWN_SERVERS = new Set(["plumie", "synopia"]);
function connOf(t) {
  const sv = /^mcp__(.+?)__/.exec(t?.name || "")?.[1]; if (!sv || OWN_SERVERS.has(sv)) return null;
  const r = (mcpOf(current)?.servers || []).find(x => String(x.name).replace(/[^A-Za-z0-9_-]/g, "_") === sv);
  return r ? r.name : sv.split("_").join(" ");
}
/* the words the folded line counts a step by (toolsHTML); the backend's own sentence verbs in Plumie's words */
const KNOWN = new Set(["Plan", "Loaded tools", "Ran", "Read", "Edited", "Wrote", "Searched", "Searched the web", "Subagent", "Fetched", "Skill", "Watched", "Start session"]);
const SAID = { "Asked you": "asked you", "Scheduled a check-in": "scheduled a check-in", "Checked a background task": "checked on a command in the background" };
function stepCount(t) {
  const c = connOf(t); if (c) return CONN + c;
  if (t.name === "SendMessage") return MSG + sentTo(t).name;
  return KNOWN.has(t.verb) ? t.verb : SAID[t.verb] ? SAID[t.verb] : "other";
}
/* Messages between sessions (2026-12-09): another Claude session Plumie knows, by the session id its message gave, else
   by its name, the chat's title (one chat of that title only); null for a session Plumie has no chat of */
export function peerChat(name, sid) {
  const all = [...store.sessions.values()].filter(x => x.id !== current);
  if (sid) { const s = all.find(x => x.id === sid); if (s) return s; }
  const n = String(name || "").trim(); if (!n) return null;
  const hits = all.filter(x => String(x.title || "").trim() === n);
  return hits.length === 1 ? hits[0] : null;
}
/* the name of a chat Plumie knows, as a link that shows it; any other name as text */
const chatLink = (name, s) => s ? `<button class="alink" data-session="${esc(s.id)}" title="Show this chat">${esc(name)}</button>` : esc(name);
/* whom a SendMessage went to: one of this chat's helpers (by its id or name), else another session (its name; a reply to an
   address with no name known here reads "another session") */
function sentTo(t) {
  const s = cur(), a = s && t.to ? agentById(s, t.to) || agentsOf(s).find(x => x.name && x.name === t.to) : null;
  if (a) return { name: agentName(a), agent: a };
  const to = String(t.to || "");
  if (!to || /^uds:/.test(to)) return { name: "another session" };
  return { name: to, chat: peerChat(to) };
}
/* a step's target, the part of its line in brackets. SendMessage names whom it went to and its summary */
function objOf(t) {
  if (t.name === "SendMessage" && t.to) {
    const w = sentTo(t);
    return `to “${w.chat ? chatLink(w.name, w.chat) : esc(w.name)}”${t.obj ? `: ${esc(t.obj)}` : ""}`;
  }
  return t.obj ? esc(t.obj) : "";
}
/* ---------- files changed ---------- */
/* the digits of the largest line number in these patches, so the diff's number column fits them */
function diffDigits(ps) {
  let max = 1;
  for (const p of ps) if (!p.unnumbered) for (const h of p.hunks || []) max = Math.max(max, (h.o || 0) + h.lines.length, (h.n || 0) + h.lines.length);
  return String(max).length;
}
/* unnumbered: a diff from the tool's input (a subagent's edit), whose place in the file isn't known: no numbers */
/* max: the rows to show, for an expanded step's cut (editHTML) */
function diffHTML(p, max = Infinity) {
  const out = [], num = k => p.unnumbered ? "" : k;
  let left = max;
  p.hunks.forEach((h, hi) => {
    if (left <= 0) return;
    if (hi) out.push(`<div class="dgap">⋯</div>`);
    let o = h.o, n = h.n;
    for (const l of h.lines) {
      if (left-- <= 0) break;
      const sg = l[0], txt = esc(l.slice(1));
      if (sg === "+") out.push(`<div class="dl a"><span class="no">${num(n++)}</span><span class="sg">+</span><span>${txt}</span></div>`);
      else if (sg === "-") out.push(`<div class="dl d"><span class="no">${num(o++)}</span><span class="sg">-</span><span>${txt}</span></div>`);
      else { out.push(`<div class="dl c"><span class="no">${num(n)}</span><span class="sg"> </span><span>${txt}</span></div>`); o++; n++; }
    }
  });
  if (p.cut && max === Infinity) out.push(`<div class="dgap">⋯ diff cut at 400 lines</div>`);
  return out.join("");
}
/* one diff view, for a file line (hidden: the preview's Details, made-files.js) and an expanded edit step */
const diffBox = (ps, attrs = "", max = Infinity) => `<div class="diff"${attrs} style="--dn:${diffDigits(ps)}ch">${ps.map(p => diffHTML(p, max)).join(`<div class="dgap">⋯ next edit</div>`)}</div>`;
const countsHTML = (add, del) => `<span class="add">+${add}</span> <span class="del">−${del}</span>`;
/* The patches of a turn's steps (each an Edit's or Write's `patch`, or a Bash command's `patches`) with the files that
   have no net change left out (2026-11-27). Why such files came out as "+16 −16" or with no counts: Files changed adds up
   each step's diff of a file, and a command that undoes an earlier one (a git merge, then `git merge --abort`) records
   the reverse diff, so the counts add up to the same number both ways; a file both list as changed with no diff (bare)
   shows no counts. So: a step whose files are an earlier step's and whose diffs are its exact reverse undid it, and both
   go, their bare files too. Of the rest, a file with several diffs whose added and removed lines cancel has no net
   change. */
const diffed = p => !p.bare;
/* a patch's changed lines as counts per line (+1 added, -1 removed); null when the patch is cut and they aren't all here */
function lineCounts(p, into = new Map()) {
  if (p.cut) return null;
  for (const h of p.hunks || []) for (const l of h.lines) if (l[0] === "+" || l[0] === "-") into.set(l.slice(1), (into.get(l.slice(1)) || 0) + (l[0] === "+" ? 1 : -1));
  return into;
}
const balanced = m => !!m && [...m.values()].every(n => n === 0);
/* whether b's diff of a file is a's reversed: the counts swapped, and the lines cancel when both are whole */
function reverses(a, b) {
  if (a.add !== b.del || a.del !== b.add || a.add + a.del === 0) return false;
  if (a.cut || b.cut) return true; // a long diff is cut on the page: the counts are its whole
  return balanced(lineCounts(b, lineCounts(a)));
}
export function netPatches(steps) {
  const lists = steps.map(t => (t.patches || [t.patch]).filter(Boolean)), gone = new Set();
  const files = ps => [...new Set(ps.map(p => p.abs || p.file))].sort().join("\n");
  const undoes = (a, b) => files(a) === files(b) && a.some(diffed) && b.filter(diffed).every(q => { const p = a.find(x => (x.abs || x.file) === (q.abs || q.file) && diffed(x)); return p ? reverses(p, q) : true; })
    && a.filter(diffed).some(p => b.some(q => diffed(q) && (q.abs || q.file) === (p.abs || p.file)));
  for (let j = 0; j < lists.length; j++) {
    if (!lists[j].length) continue;
    for (let i = j - 1; i >= 0; i--) if (!gone.has(i) && lists[i].length && undoes(lists[i], lists[j])) { gone.add(i); gone.add(j); break; }
  }
  const left = lists.filter((_, i) => !gone.has(i)).flat(), byFile = new Map();
  for (const p of left) { const k = p.abs || p.file; (byFile.get(k) || byFile.set(k, []).get(k)).push(p); }
  const none = new Set([...byFile].filter(([, ps]) => ps.length > 1 && ps.every(diffed) && balanced(ps.reduce((m, p) => m && lineCounts(p, m), new Map()))).map(([k]) => k));
  return left.filter(p => !none.has(p.abs || p.file));
}
/* patches: an Edit's or Write's, and those of a Bash command (bashEditDiff). A bare one is a file the
   shell changed with no diff. more: files the shell changed past its list. A line per file, folded under the heading, its name a
   link (made-files.js, Plumie P5.2); its diff rides along hidden, for the preview's marks and Details. */
export function filesHTML(patches, key, more = 0, ts = null, s = null) { // key: stable ids, so a redraw keeps "Show N more"
  let fileSeq = 0;
  more = Math.max(0, +more || 0);
  if (!patches.length && !more) return "";
  const byFile = new Map();
  for (const p of patches) {
    const f = byFile.get(p.file) || { file: p.file, abs: "", add: 0, del: 0, created: false, list: [] };
    f.add += p.add; f.del += p.del; f.created = f.created || p.created; f.abs = f.abs || p.abs || ""; f.list.push(p); byFile.set(p.file, f);
  }
  const files = [...byFile.values()].filter(f => f.abs).map(f => {
    const diffs = f.list.filter(p => !p.bare);
    if (!diffs.length) return { ...f, diff: "" };
    const lines = diffs.reduce((n, p) => n + p.hunks.reduce((m, h) => m + h.lines.length, 0), 0);
    // shown in place from the counts, cut as an edit step's (editHTML)
    return { ...f, diff: diffBox(diffs, ` id="${esc(`diff-${key}-${fileSeq++}`)}" hidden`), lines, cuts: lines > DIFF_LINES, view: full => diffBox(diffs, "", full ? Infinity : DIFF_LINES) };
  });
  return filesBlockHTML(files, key, s, more + byFile.size - files.length, markAt(ts));
}

/* ---------- subagents ---------- */
const agentByTool = (s, tid) => agentsOf(s).find(a => a.toolUseId === tid);
const agentType = a => a.fork ? "fork" : (a.type || "agent");
function waveHTML(tools, s) {
  const rows = tools.map(t => ({ t, a: agentByTool(s, t.toolUseId) }));
  // A subagent whose turn ended but whose own background shell or monitor still runs isn't done: it
  // resumes when that work reports, so it reads as running.
  const busy = a => a && (!a.finished || bgOf(s).some(b => b.agentId === a.id && bgState(b) === "running"));
  // motion means it is doing something itself (2026-11-26): one waiting on its own background work is still
  const markOf = a => !a ? "done" : busy(a) && !a.waiting ? (a.fork ? "k_fork" : "k_sub") : a.review && !busy(a) ? "review" : (a.fork ? "s_fork" : "s_sub");
  // in a wave the name carries the b, b mark (R9); a single line carries it on the whole line
  const nameOf = (t, a, mark = fgMark(t)) => a ? `<button class="alink"${mark} data-agent="${esc(a.id)}" data-item="${esc(t.id)}" title="Show this helper's steps">${esc(agentName(a))}</button>` : `<span${mark} data-item="${esc(t.id)}">${esc(t.obj)}</span>`;
  const time = a => a ? (busy(a) ? live(a.start, a.finished ? nowish - new Date(a.start) : agentMs(a)) : took(agentMs(a))) : "";
  if (rows.length === 1) {
    const { t, a } = rows[0];
    return `<div class="ln agent one"${fgMark(t)}><span class="g"${markAt(t.ts)}>${ind(markOf(a))}</span><div>${nameOf(t, a, "")} <span class="adur">${time(a)}</span></div></div>`;
  }
  // No duration bars (author, 2026-11-24): each row is its mark, its name and its time.
  const t0 = Math.min(...rows.map(r => r.a?.start ? +new Date(r.a.start) : Infinity));
  const parallel = rows.every(r => r.a) && Math.max(...rows.map(r => +new Date(r.a.start))) - t0 < 120000;
  return `<div class="ln agent wave"><span class="g"></span><div><span class="name">${rows.length} helpers${parallel ? " at once" : ""}</span>
    <div class="wgrid">${rows.map(({ t, a }) => {
      return `${ind(markOf(a))}${nameOf(t, a)}<span class="adur">${time(a)}</span>`;
    }).join("")}</div></div></div>`;
}


/* the quiet line over Claude's reply to one or more helpers' reports (P3.20, decision 55): "On the report from
   <helper>", "On the reports from <a> and <b>"; each name goes to its report, which stays folded where it landed */
function aboutHTML(reports, s) {
  const names = reports.map(r => (a => `<button class="alink" data-to-report="${esc(r.id)}">${esc(a ? agentName(a) : "a helper")}</button>`)(s && agentById(s, r.agent)));
  return `<div class="about">On the report${names.length > 1 ? "s" : ""} from ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]}</div>`;
}
/* The log as keyed blocks: [key, html], one root element each. Keys come from item ids, so renderLog
   can keep the blocks that didn't change and replace the ones that did. */
export function itemsHTML(items, sessionBusy, s) {
  rowOf = () => s;
  const out = []; let run = []; let turnStart = null; let turnKey = null; let turnMs = null; let lastTs = null; let lastDay = null; let turnPatches = []; let waiting = false;
  /* title changes (R5.x) wait for the next block: one between turns goes after the turn's "Worked for" line */
  let titles = [];
  const putTitles = () => { out.push(...titles); titles = []; };
  const flush = () => {
    if (!run.length) return;
    const agents = run.filter(t => t.name === "Agent" || t.name === "Task"), other = run.filter(t => !(t.name === "Agent" || t.name === "Task"));
    if (other.length) out.push([`run:${other[0].id}`, toolsHTML(other)], ...(view ? [] : connLines(s, other))); // a connection that failed at a step (P7.2)
    if (agents.length) out.push([`wave:${agents[0].id}`, waveHTML(agents, s)]);
    run = [];
  };
  const flushFiles = () => {
    flush();
    const patches = netPatches(turnPatches), more = turnPatches.reduce((n, t) => n + (+t.moreFiles || 0), 0);
    if (patches.length || more) { const key = turnPatches[0].id; out.push([`files:${key}`, filesHTML(patches, key, more, lastTs, s)]); }
    turnPatches = [];
  };
  const endTurn = () => { flushFiles(); if (turnStart && lastTs && (turnMs || new Date(lastTs) > new Date(turnStart))) out.push([`done:${turnKey}`, `<div class="ln doneln"><span class="g"${markAt(lastTs)}>${ind("s_agent")}</span><div>Worked for ${took(turnMs || new Date(lastTs) - new Date(turnStart))}, done ${hhmm(lastTs)}</div></div>`]); };
  /* `mid`: a message the running turn took in from its queue (R5.5): the turn goes on through it, so no
     "Worked for" line before it */
  const prompt = (html, ts, key, whole, mid = false) => {
    flush(); if (!mid) endTurn(); putTitles();
    if (ts && day(ts) !== lastDay) { out.push([`day:${key}`, `<div class="done">${day(ts)}</div>`]); lastDay = day(ts); }
    out.push(whole ? [whole.startsWith('<div class="ans-card') ? key : whole.startsWith('<div class="prompt setting"') ? `you:${key}` : whole.startsWith('<div class="ln peer"') ? `peer:${key}` : `bang:${key}`, whole] : [`you:${key}`, band(html, ts)]);
    if (!mid) { turnStart = ts; turnKey = key; turnMs = null; }
  };
  /* An answered card (decision 50) is your turn, where your answer lands (R6.7): the card itself, read-only, from
     what this page sent (card.js answeredLocal) or from the records. A plan answered on its card shows there, not
     as Claude's reply too. `at`: when the answer came, the time of the record after the ask. */
  const card = (it, html) => { prompt(null, it.ts, `ans:${it.id}`, html); lastTs = it.ts; };
  /* an answered permission (2026-12-17): one quiet line in Claude's turn, not your turn's card; one key live and from
     the records, so the line stays the same block when its step comes */
  const permLine = (id, d, ts) => { flush(); out.push([`perm:${id}`, permLineHTML(d, ts)]); };
  const nextTs = i => { for (let j = i + 1; j < items.length; j++) if (items[j].ts && items[j].k !== "title") return items[j].ts; return null; };
  const planText = new Map(items.filter(x => x.k === "claude" && x.id.startsWith("plan:")).map(x => [x.id.slice(5), x.text]));
  const replies = reportReplies(items, sessionBusy); // Claude's reply to each helper's report (P3.20)
  const plansOnCard = new Set(items.filter(x => x.k === "tool" && x.name === "ExitPlanMode" && !inDock(x.id) && (answeredLocal(x.id) || (planText.has(x.id) && (x.state !== "running" || !sessionBusy)))).map(x => `plan:${x.id}`));
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.folded) continue; // a reply folded into its "waiting" line
    if (it.k === "done" && it.d.kind === "permission") { permLine(it.id, it.d, it.ts); continue; } // its step not in yet, or a helper's: at the answer's time
    if (it.k === "done") { card(it, doneHTML(it.d, it.d.kind === "plan" ? `plan:${it.id}` : "")); continue; } // sent from here, its records not in yet
    if (it.k === "claude" && (plansOnCard.has(it.id) || (it.id.startsWith("plan:") && inDock(it.id.slice(5))))) continue; // on its card, at its step
    if (it.k === "tool" && plansOnCard.has(`plan:${it.id}`)) { card(it, doneHTML(answeredLocal(it.id) || doneOfPlan(it, planText.get(it.id), { quit: !sessionBusy, at: nextTs(i) }), `plan:${it.id}`)); continue; }
    /* a permission's line stays, before the step it let run */
    if (it.k === "tool" && it.name !== "ExitPlanMode" && (it.answer || answeredLocal(it.id)) && !inDock(it.id)) permLine(it.id, answeredLocal(it.id) || doneOfStep(s, it), it.ts);
    /* a plan whose process ended before you answered reads "Not answered (Plumie quit)", as a question does */
    if (it.k === "tool" && it.name === "ExitPlanMode" && it.state === "running" && !sessionBusy) { flush(); out.push([`na:${it.id}`, notAnswered(it.ts)]); continue; }
    if (it.k === "tool") { run.push(it); if (it.patch || it.patches) turnPatches.push(it); if (it.ts) lastTs = it.ts; continue; }
    /* Plumie resumed a turn the credentials failed (R8.2, 2026-11-26): a quiet line, not your band, that opens Claude's turn */
    if (it.k === "resumed") { prompt(null, it.ts, it.id, `<div class="done retitle resumed">Resumed after the credential refresh</div>`); turnMs = it.workedMs || null; lastTs = it.ts; continue; }
    /* a scheduled task fired (2026-11-30): its prompt opens Claude's turn, as the task's line with the clock mark, not your band */
    if (it.k === "sched") { prompt(null, it.ts, it.id, `<div class="ln sched"><span class="g"${markAt(it.ts)}>${ind("s_cron")}</span><div><span class="name">Scheduled task</span><div class="md">${md(it.text || "")}</div></div></div>`); turnMs = it.workedMs || null; lastTs = it.ts; continue; }
    /* a message from another Claude session (2026-12-09): it opens Claude's turn as your prompt does, as that session's
       message on a quiet card, not your band; a running turn that took it in goes on through it */
    if (it.k === "peer") { const mid = !!it.queued && !!turnStart && !turnMs; prompt(null, it.ts, it.id, peerHTML(it), mid); turnMs = it.workedMs || (mid ? turnMs : null); lastTs = it.ts; continue; }
    if (it.k === "you") { const mid = !!it.queued && !!turnStart && !turnMs; prompt(youBody(it, view), it.ts, it.id, it.setting ? settingBand(it.text || "", it.ts) : null, mid); turnMs = it.workedMs || (mid ? turnMs : null); lastTs = it.ts; continue; }
    /* a bash-mode command: on your prompt's band. Plumie's end of one starts Claude's turn (R5.13, 2026-11-27),
       so its row is that turn's start; one a running turn took in from its queue (or that runs during a turn)
       is `mid`, as a queued message is: the turn goes on through it */
    if (it.k === "bang") {
      /* the run Plumie shows until its records land (placeBangs put it where it started); one you sent to the
         background (decision 56) draws from the panel's list, its last lines in `tail` */
      const b = it.live && (it.bgRun || s?.bang);
      if (b) {
        const mid = !!sessionBusy && !!turnStart && !turnMs, t = it.bgRun ? b.tail || { out: "", err: "", cut: false } : b;
        prompt(null, it.ts, it.id, bangHTML(b.id, b.cmd, { out: t.out, err: t.err, cut: t.cut, exit: b.exit }, b, !!ownOf(s, b.id), it.ts), mid);
        lastTs = it.ts; continue;
      }
      if (!it.sh && (bangLiveOf(s)?.id === it.id || bgLiveOf(s).some(r => r.id === it.id))) continue; // its output isn't in yet: the live run shows it
      const mid = !!it.queued && !!turnStart && !turnMs;
      prompt(null, it.ts, it.id, bangHTML(it.id, it.cmd || "", it.sh, null, !!ownOf(s, it.id), it.ts), mid);
      turnMs = it.workedMs || (mid ? turnMs : null); lastTs = it.ts; continue;
    }
    /* the shown title changed (R5.x): a quiet line in place, like a day separator */
    if (it.k === "title") { titles.push([it.id, `<div class="done retitle">Retitled “<span class="t">${esc(it.title)}</span>”${it.by === "you" ? " by you" : ""}</div>`]); continue; }
    if (titles.length && it.k !== "you" && !(it.k === "tool" && it.answer)) { flush(); putTitles(); }
    flush();
    /* it continued in another folder (R3.11): a quiet line in place, as a title change */
    if (it.k === "moved") { out.push([it.id, `<div class="done retitle moved">Continued in <span class="t">${esc(folderName(it.cwd) || "another folder")}</span></div>`]); continue; }
    /* a subagent's "waiting on its own background work" notifications (2026-12-01): one quiet line with a count, and
       Claude's text-only replies to the repeats folded into it */
    if (it.k === "waitnote") { const a = s && agentById(s, it.agent); out.push([it.id, `<div class="done retitle waitnote">${a ? esc(agentName(a)) : "A helper"} is waiting on its own background work${it.n > 1 ? `, ${it.n} times, last at ${hhmm(it.last)}` : ""}</div>`]); continue; }
    /* f, f set the turn aside for your messages (R9.8, 2026-11-26): its live line, as it was, still and struck through */
    if (it.k === "aside") { out.push([it.id, asideHTML(it, s, items)]); continue; }
    if (it.k === "claude") out.push([it.id, `<div class="ln claude${it.aside ? " aside" : ""}"><span class="g"${markAt(it.ts)}>●</span>${(rs => rs ? `<div>${aboutHTML(rs, s)}<div class="md">${md(it.text, REPLY)}</div></div>` : `<div class="md">${md(it.text, REPLY)}</div>`)(replies.reports.get(it.id))}</div>`]);
    else if (it.k === "report") {
      const a = s && agentById(s, it.agent);
      out.push([it.id, `<div class="ln agent"><span class="g"${markAt(it.ts)}>${a ? ind(a.review ? "review" : a.fork ? "s_fork" : "s_sub") : "●"}</span><details class="fold"><summary><span class="name">Report from ${a ? esc(agentName(a)) : "a helper"}</span>${a ? ` <span class="dim">${took(agentMs(a))}</span>` : ""} <span class="hint">(click to read)</span></summary><div class="body md quote">${md(it.text, REPLY)}</div>${a ? `<p><button class="alink" data-agent="${esc(a.id)}">Show its steps</button></p>` : ""}</details></div>`]);
    } else if (it.k === "ask" && ((it.state === "pending" && (it.request || sessionBusy) && !answeredLocal(it.id)) || inDock(it.id))) {
      flushFiles();
      out.push([`wait:${it.id}`, `<div class="ln waitln"><span class="g"${markAt(it.ts)}>${ind("pause")}</span><div><b>Waiting for you:</b> <span class="dim">${esc(it.wait || `${(it.qs || []).length === 1 ? "a question" : `${(it.qs || []).length} questions`} from Claude`)}</span></div></div>`]);
      waiting = true; continue;
    } else if (it.k === "ask") {
      /* the questions' card, answered or not (a card's ask is pending with its request, above) */
      card(it, doneHTML(answeredLocal(it.id) || doneOfAsk(it, { quit: it.state === "pending", at: nextTs(i) }))); continue;
    }
    if (it.ts) lastTs = it.ts;
  }
  flush();
  /* a message sent while idle (R5.5) starts the next turn: the one before it is over, so its "Worked for" stays
     while the send waits for its record, which then lands below it, with nothing moving */
  const ended = !sessionBusy || (!!s && !view && waitingOf(s).some(q => q.queued === false));
  if (waiting) flushFiles(); else if (ended) endTurn(); else flushFiles();
  putTitles();
  return out;
}
/* ---------- bash mode (R5.13): a `!` command, as the CLI shows it ----------
   The command on the prompt band with `!` for `❯`, then the run row's preview under it (runs.js, 2026-11-26): its
   last 3 lines and its state line. The same for a command run from Plumie (while
   it runs and until its records land: the session's `bang`) or recorded by the CLI. A click on the row opens its
   shell view (bg-view.js), the only place for its whole output, its input and its stop. `opens`: a run the
   session lists (state.js ownBg); one the CLI recorded has its row only. */
function bangHTML(id, cmd, sh, run, opens = false, ts = null) {
  const s = rowOf(), meta = run || (s?.bangs || []).find(r => r.id === id || r.landed === id) || null;
  return ownRowHTML(ownRun(cmd, meta, sh || (run ? null : { out: "", err: "", cut: false, exit: null })), { open: opens ? (run?.id || meta?.id || id) : null, attrs: ` data-bang="${esc(id)}" data-item="${esc(id)}"`, at: ts });
}
/* the panel's run for a bash item: by the run's id, or the item it landed as */
const ownOf = (s, id) => s ? ownBg(s).find(b => b.toolUseId === id || b.landed === id) : null;
/* The line f, f's interrupt set aside (R9.8): the still mark, "Thinking" and the step it named then, struck
   through, and why. Not a running mark: it doesn't move. */
function asideHTML(it, s, items) {
  const t = it.step ? items.find(x => x.k === "tool" && x.id === it.step) : null;
  return `<div class="ln asideln"><span class="g"${markAt(it.ts)}>${ind("s_agent")}</span><div><s><b>Thinking</b>${t ? ` ${liveName(s, t).join("")}` : ""}</s> <span class="why">set aside for your messages</span></div></div>`;
}
/* the reply an aside cut short goes above it, greyed with it, though its partial record lands after */
function placeAsides(items) {
  if (!items.some(i => i.k === "aside")) return items;
  const list = items.slice();
  for (const a of items.filter(i => i.k === "aside")) {
    const last = list.findLastIndex(i => i.k === "claude" && i.aside === a.id), at = list.indexOf(a);
    if (last > at) { list.splice(at, 1); list.splice(last, 0, a); }
  }
  return list;
}
/* Your `!` runs stay where they ran, in time order (R5.13, 2026-11-26): the live one (an item `live`), and one
   whose records landed after messages sent while it ran, go before the first item stamped after its start. */
function placeBangs(items, s) {
  const runs = s.bangs || [], live = bangLiveOf(s); if (!runs.length && !live) return items;
  const startOf = new Map(runs.map(r => [r.landed || r.id, r.at]));
  const moved = items.filter(i => i.k === "bang" && i.sh && startOf.has(i.id) && i.id !== live?.id).map(i => [i, startOf.get(i.id)]);
  if (live) moved.push([{ id: live.id, k: "bang", ts: new Date(live.at).toISOString(), cmd: live.cmd, live: true }, live.at]);
  for (const r of bgLiveOf(s)) moved.push([{ id: r.id, k: "bang", ts: new Date(r.at).toISOString(), cmd: r.cmd, live: true, bgRun: r }, r.at]);
  if (!moved.length) return items;
  const list = items.filter(i => !moved.some(([m]) => m === i));
  for (const [m, at] of moved.sort((p, q) => p[1] - q[1])) {
    const n = list.findIndex(i => i.ts && !i.live && Date.parse(i.ts) > at);
    list.splice(n < 0 ? list.length : n, 0, m);
  }
  return list;
}
/* the command that runs or just ran, until its records are in the transcript */
const bangLiveOf = s => { const b = s.bang; return b && !s.items.some(i => i.id === (b.landed || b.id) && i.k === "bang" && i.sh) ? b : null; };
/* the commands you sent to the background (decision 56) whose records aren't in yet: they keep their row where they ran */
const bgLiveOf = s => (s.bangs || []).filter(r => r.bg != null && r.id !== s.bang?.id && !s.items.some(i => i.id === (r.landed || r.id) && i.k === "bang" && i.sh));
const notAnswered = ts => `<div class="ln"><span class="g dim"${markAt(ts)}>○</span><div class="dim">Not answered (Plumie quit)</div></div>`;
/* messages sent while a card waits: held behind it, sent once you answer */
export const heldHTML = s => (s.held || []).map((t, i) => [`held:${i}:${t.length}`, `<div class="prompt"><span class="g">❯</span><div class="md">${md(t)}<p class="dim">Queued until you answer the card above</p></div></div>`]);
/* Your message on the prompt band (R5.5, R5.13), one way for all: a posted prompt item, or a sent one
   (the outbox) until its record lands. Its text, then its images as thumbnails (an outbox message's
   from the backend, `queued:<id>:<n>`), or a count when the transcript holds none of them. A queued one
   is the same band with a still clock in place of `❯` and lighter text: it waits, it doesn't run. */
const band = (body, ts = null) => `<div class="prompt"><span class="g"${markAt(ts)}>❯</span><div class="md">${body}</div></div>`;
/* a slash command that changes the session, not a message to Claude (R5.5, 2026-12-02): its own colour and a gear */
const settingBand = (text, ts = null) => `<div class="prompt setting"><span class="g"${markAt(ts)}>⚙</span><div class="md"><code>${esc(text)}</code></div></div>`;
const youBody = (m, agent) => `${m.images && !m.imgs?.length ? `<p class="img">[${m.images} pasted image${m.images > 1 ? "s" : ""}]</p>` : ""}${md(m.text || "")}${thumbsHTML(m.imgs, current, agent, "your message")}`;
/* messages you sent while the turn runs, oldest first, below the live line (what's working began before
   it), as the CLI shows queued input. Once its prompt item is in, that shows instead, above the live line. */
/* a message sent while idle shows at once as your normal prompt, until its own record replaces it; a slash command
   that changes the chat (`setting`, the backend's one rule) as its command line, never as a prompt first (2026-12-08) */
const sentHTML = s => waitingOf(s).filter(q => q.queued === false).map(q => [`q:${q.id}`, q.setting ? settingBand(q.text || "") : band(youBody(q, null))]);
/* The queue (R5.5): the messages you sent while the turn runs, oldest first, as one block at the log's end,
   below the live line (what's working began before you sent them; the author, 2026-11-24), as the CLI shows
   queued input. The block ends the transcript and scrolls with it, not pinned (2026-11-25). A message Claude takes leaves the block and
   lands above the live line as your band, on Claude's side of it: the band and the line swap places, and nothing else
   moves (2026-11-25). The one Send now (P3.5) shows while Claude can take them at once: a button alone, no words
   (the author, 2026-12-10). It goes with the latest band, right above the box where you just typed (Plumie decision
   34), in one block with that band (.q-last) so its middle stays on the band's bottom edge whatever the bands'
   heights, out of the layout. */
const queueHead = s => canSendNow(s) ? `<button class="btn q-now" type="button" data-send-now title="Send the waiting messages now; Claude reads them next">Send now</button>` : "";
/* a queued slash command that changes the chat keeps its command line's look, with the still clock: it waits too */
const queuedBand = m => m.setting
  ? `<div class="prompt setting qc" data-key="q:${esc(m.id)}"><span class="g">${ind("waiting")}</span><div class="md"><code>${esc(m.text || "")}</code></div></div>`
  : `<div class="prompt qc" data-key="q:${esc(m.id)}"><span class="g">${ind("waiting")}</span><div class="md">${youBody(m, null)}</div></div>`;
const queuedHTML = s => { const q = queuedOf(s); return q.length ? [["queue", `<div class="qpin">${q.slice(0, -1).map(queuedBand).join("")}<div class="q-last">${queueHead(s)}${queuedBand(q[q.length - 1])}</div></div>`]] : []; };
/* a message joining the queue takes Send now from the band before it: the button slides down to the new band
   (a layout tween, 2026-12-04) instead of jumping. Its place is read in the log's content, so the log's own scroll
   to its end doesn't count; the animation starts before the frame is drawn, so it never shows at its new place first. */
const QHEAD_TW = 180;
const qHeadAt = inner => { const h = inner?.querySelector(".qpin .q-now"); return h ? h.getBoundingClientRect().top - inner.getBoundingClientRect().top : null; };
function tweenQueueHead(inner, was) {
  const now = qHeadAt(inner); if (was == null || now == null || Math.abs(now - was) < 0.5) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  inner.querySelector(".qpin .q-now").animate([{ transform: `translateY(${was - now}px)` }, { transform: "none" }], { duration: QHEAD_TW, easing: "ease-out" });
}
/* the "working" line closes the transcript, like the CLI's spinner line. Inside a turn it can read
   compacting, rate limited or no updates instead, and say a message you sent is queued. When it names
   the newest step and that step runs, a click expands it: the same open state as the step's own line
   (openSteps, by item id), so opening either opens both (R5.6). */
const isAgent = t => t.name === "Agent" || t.name === "Task";
const liveStep = t => !!t && t.state === "running" && hasStep(t) && !isAgent(t);
/* the step named on the live line: the turn's own newest step only while it runs, as the CLI's spinner line.
   Once it's done (Claude writing, thinking, between steps) the line just says Thinking, rather than naming a
   finished step. Background work (`bg`, a background subagent) is never the turn's step: the panel shows it. */
const runningStep = items => { const last = [...(items || [])].reverse().find(x => x.k === "tool" && !x.bg); return last && last.state === "running" ? last : null; };
/* the main conversation's step the live line names, when b, b could send it */
const liveFg = s => { const t = s.state.light === "green" && !phaseWord(s) && !phaseText(s) ? runningStep(s.items) : null; return t && isFg(t) ? t.id : null; };
/* what the live line says a running step does, in Plumie's words (P3.4, P6.3): its word ("Reading", "Looking in")
   and what it works on (a file by its name, a command by its description, a connection by its name); a helper by
   the panel's kind tag and its name */
const ING = { Read: "Reading", Edit: "Changing", MultiEdit: "Changing", Write: "Writing", NotebookEdit: "Changing", Grep: "Searching", Glob: "Searching",
  WebFetch: "Reading a web page", WebSearch: "Searching the web", Bash: "Running", Skill: "Using an action", Monitor: `Starting a ${KG.mon[0]}`, ToolSearch: "Getting ready" };
const FILE_STEP = new Set(["Read", "Edit", "MultiEdit", "Write", "NotebookEdit"]);
const liveWord = t => connOf(t) ? "Looking in" : ING[t?.name] || null;
const liveName = (s, t) => {
  if (isAgent(t)) { const a = agentByTool(s, t.toolUseId); return [`${kind(a?.fork ? "fork" : "sub")} `, esc(a ? a.description : t.obj || ""), ""]; }
  const c = connOf(t); if (c) return ["", `<span class="theirs">${esc(c)}</span>`, ""];
  /* a command with no description nor command yet (its input still on its way) is "a command": "Running a command" */
  const o = String(t.obj || ""), shown = FILE_STEP.has(t.name) ? folderName(o) : t.name === "Bash" ? o || "a command" : ING[t.name] ? o : "";
  return ["", esc(shown), ""];
};
/* MCP and web tools keep the arc while they run, with their timer on the line (R8.2, 2026-11-27): their time goes to a server */
const isRemote = t => !!t && t.state === "running" && (t.name?.startsWith("mcp__") || t.name === "WebFetch" || t.name === "WebSearch");
const stepTimer = t => { const at = new Date(t.since || t.ts); return isNaN(at) ? "" : ` ${live(at.toISOString(), nowish - at)}`; };
function liveLine(s, A) {
  const line = (mark, t, word = "Thinking", extra = "", state = A ? "green" : s.state.tone, cls = "") => {
    const [pre, mid, post0] = extra ? ["", extra, ""] : t ? liveName(s, t) : ["", "", ""];
    const post = !extra && (isRemote(t) || (cls && t)) ? `${post0}${stepTimer(t)}` : post0;
    const head = lineHTML(`<b>${esc(word)}</b>${pre || mid ? " " : ""}<span class="dim">${pre}</span>`, mid && `<span class="dim">${mid}</span>`, post && `<span class="dim">${post}</span>`); // one line (R5.6)
    /* a Bash step named here opens its shell view (R5.5, 2026-11-26), even while its own line folds and expands in
       place; a step with no view (a subagent's own Bash, any other tool) expands from here as from its line */
    const opens = !A && !extra && t && isShell(t) && bgById(s, t.id) ? ` data-bg="${esc(t.id)}" title="Show its output"` : "";
    const body = !extra && liveStep(t) && !opens ? `<details class="step live"${stepOpen(t)}><summary>${head}</summary>${stepHTML(t)}</details>` : `<div><span class="lh">${head}</span></div>`;
    return `<div class="ln liveln rule${cls}" data-state="${state}"${!A && !extra && t && t.id === onLive ? " data-fg" : ""}${opens}><span class="g"${markAt(t ? t.since || t.ts : A ? A.start : s.state.since)}>${ind(mark)}</span>${body}</div>`;
  };
  // a subagent waiting on its own background work: still, it runs nothing itself (its shells move in the panel)
  if (A) return A.finished ? "" : A.waiting ? line(A.fork ? "s_fork" : "s_sub", null, "Waiting", "on its own background work") : line(A.fork ? "k_fork" : "k_sub", runningStep(A.items));
  /* the main turn over: no live line, even while background work runs (2026-11-26): the panel and the sidebar show it */
  if (s.state.light !== "green") return "";
  /* a command on your machine (R8.2, 2026-11-27): the moving shell mark and "Running Bash(…) 2m 14s", the word in the shell
     colour; a foreground subagent's own command names it: "Running Bash(Build the docs) 4s in Draft the release notes" */
  const c = s.state.command;
  if (c && c.agent) return line("k_shell", null, "Running", `${esc(c.obj)} ${live(new Date(c.since).toISOString(), nowish - c.since)}, in the helper ${esc(c.agent)}`, s.state.tone, " cmd");
  if (c) return line("k_shell", runningStep(s.items), "Running", "", s.state.tone, " cmd");
  /* a phase of the turn (tidying up, trying again, no sign of progress) or a waiting message names no step */
  const t = runningStep(s.items), phase = phaseWord(s), extra = phaseText(s);
  if (phase || extra) return line(s.state.mark, null, phase || "Thinking", extra);
  return line(s.state.mark, t, (t && liveWord(t)) || "Thinking", t ? "" : modelText(s.state));
}
/* what Claude does, after "Thinking", while no step of the turn runs (status.ts Phase, R5.5, 2026-11-27,
   prototype/storyboards/working-vs-running-storyboard.html scenario 2). Its thinking needs no words: the word says it. */
function modelText(st) {
  const d = st.status === "busy" ? st.detail : {};
  if (d.phase === "model") return "waiting for Claude";
  if (d.phase === "reply") return "writing the reply";
  if (d.phase === "step" && d.tool) return "getting the next step ready";
  return "";
}
/* the live line's word for a phase of the turn, in Plumie's words (the word table, P3.17, P7.4, P7.5); null while
   Claude just works */
function phaseWord(s) {
  const st = s.state.status, r = s.state.detail?.retry;
  if (st === "compacting") return "Tidying up a long chat";
  if (st === "retrying") return `Trying again${r?.attempt ? ` (${r.attempt}${r.max ? ` of ${r.max}` : ""})` : ""}`;
  if (st === "refreshing") return "Waiting for the sign-in";
  if (st === "stale") return "No sign of progress";
  return null;
}
/* what the phase means, after its word (status.ts: the source of each) */
function phaseText(s) {
  const st = s.state.status, d = s.state.detail;
  if (st === "stale") return `for ${age(s.state.since)}`;
  if (st === "retrying") return d.retry ? `${until(d.retry.at)}${d.retry.text ? ` · ${esc(d.retry.text)}` : ""}` : "";
  if (st === "busy" && d.queued && !queuedOf(s).length) return queuedText(d.queued); // shown as themselves above
  return "";
}
const queuedText = n => `Claude reads ${n === 1 ? "your message" : `your ${esc(n)} messages`} at its next step`;
/* ---------- the session view: one panel (header, log, queue, the box as its last row), and the rail ---------- */
export const conv = document.getElementById("conv");
/* Builds the view's frame when the session or the subagent changed (the composer is made here, once
   per view, so data never resets typing, focus or attachments), then renders every panel. */
export function renderConv() {
  const s = cur();
  if (!s) {
    setMounted(null);
    conv.innerHTML = `<div class="missing"><p>${store.ui.connected ? "Starting a new chat…" : "Connecting to Plumie…"}</p></div>`;
    ensureChat(); // no chat open: an empty one (Plumie P1.1, new-chat.js)
    return;
  }
  if (view) selectView(view); // dropped when the session no longer has that subagent, shell or monitor
  const key = `${s.id}|${view || ""}`;
  if (mounted !== key) {
    ui.leave(); // the draft of the view going away is kept (ui-state.js)
    /* the page holds what is on screen, not every view it showed (2026-11-30): the other conversations' items
       (state.js keepOnly), the runs' output and terminal (bg-view.js leaveRuns), other sessions' whole results */
    keepOnly(s.id, view); leaveRuns(s.id, view);
    for (const k of fullOut.keys()) if (!k.startsWith(`${s.id}|`)) fullOut.delete(k);
    setMounted(key);
    /* one panel from the title down (R5): the header, the log, and the box as its last row, under a 1px line */
    conv.innerHTML = `
    <div class="thread panel">
    <header class="c-head"></header>
    <div class="log" id="log"><div class="log-inner"></div></div>
    <div class="dock${view ? (typesTo(shownBg()) ? " runbox" : " nobox") : ""}">${view ? "" : `<div class="bgline-slot" id="bgline"></div><div class="dock-own" id="dock-own"></div>`}<div class="dock-inner">${view
      /* a subagent, shell or monitor view has no message box (R5.12): the dock shows only the prompt of a key
         that acts on the session (Esc, Esc; x, x), on the box's line. A run you or Plumie started has, while it
         runs, a `!` band in the box's place that types into it (bg-view.js runDockHTML, 2026-11-26). */
      ? (typesTo(shownBg()) ? runDockHTML(shownBg()) : `<div class="composer noinput"><span class="g">❯</span></div>`)
      : `<div class="composer"><div class="slash" id="slash" role="listbox" hidden></div>
        <div class="attach" style="grid-column:2"></div>
        <span class="g">❯</span><textarea id="msg" rows="1" aria-label="Message"></textarea>
      </div>`}
    </div></div>
    </div>`;
    resetCard(); // the new dock has no card yet (card.js)
    mountComposer(s);
    watchTables(document.getElementById("log")); // markdown tables fit their reply (table-fit.js)
    ui.requestView(s.id, view);
    ui.expectReset(); // its stored scroll goes on once the items are in
  }
  renderHeader(); renderLog(); renderCard(); renderRail();
}
export function renderHeader() {
  const s = cur(); if (!s || !mounted) return;
  const A = view && agentById(s, view), B = !A && shownBg();
  const head = conv.querySelector(".c-head");
  keepFields(head, () => { head.innerHTML = B ? bgHeaderHTML(s, B) // a shell or monitor (bg-view.js)
    : A
    ? `${titleWithCrumb(s, agentName(A))}
      <div class="c-acts">${FIND_BTN}</div>
        <p class="c-now">${A.finished ? `${A.stopped ? "Stopped" : "Finished"}, ${took(agentMs(A))}` : `Working, ${live(A.start, agentMs(A))}`}. A helper${A.type && !A.fork ? ` (${esc(agentType(A))})` : ""}${A.model ? `, Claude version ${esc(A.model)}` : ""}${A.fork ? ", started with all of this chat so far" : ""}</p>
        <p class="c-meta">Helper in “<span class="theirs">${esc(s.title)}</span>”. Its report goes back to that chat.</p>`
    /* the main conversation (chat-head.js: Close chat and its menu, the Works in line, the group list) */
    : headHTML(s, {
      nowLine: `<p class="c-now" data-now${s.now ? ` title="${esc(s.now)}"` : ""}>${isEmpty(s) || !s.now ? "&nbsp;" : `Now: ${esc(s.now)}`}</p>`,
    }); });
  /* the subagent view's composer still sends to the main conversation, so it names the session */
  paintBash(s); // the placeholder: the message's, or bash mode's (composer.js)
  renderDockOwn(); // "Works in" and the folder list over the box (folder-list.js)
  syncActs(); // the box row follows the chat's state (composer.js)
}
onHeadChange(renderHeader);
/* a new session before its first turn: the header has the title and folder, the transcript nothing yet */
const isEmpty = s => !s.total && !s.items.length && !s.stream && !s.now;
function logEntries(s, A) {
  const items = A ? (A.items || []) : placeBangs(placeAsides(withPending(withAnswered(s.items, s.id), requestsOf(s), extAsk(s), s.id)), s);
  const hidden = A ? (A.total || 0) - (A.items || []).length : s.total - s.items.length;
  const out = [];
  onLive = A ? null : liveFg(s);
  if (hidden > 0) out.push(["earlier", earlierHTML(hidden)]);
  out.push(...itemsHTML(items, A ? !A.finished : s.state.light === "green", s));
  if (!A) out.push(...heldHTML(s));
  if (!A && s.stream) out.push(["stream", streamHTML(s)]);
  if (!A) out.push(...sentHTML(s)); // sent while idle: the new turn's prompt, at once, until its record lands
  const so = !A && signedOutHTML(s); if (so) out.push(so); // signed out: at the message that wasn't answered (P1.3)
  /* the live line closes the transcript: a message the turn took in from its queue lands above it (R5.5) */
  out.push(["live", liveLine(s, A)]);
  if (!A) out.push(...queuedHTML(s)); // last: the block sticks to the log's bottom
  return out;
}
/* Earlier items: the server sends the page's last 160; the link asks for the 160 before the oldest
   shown (`earlier`, R5.12a), and they come back as `items` with `prepend`. */
const EARLIER = 160;
let earlierAsked = null; // "<sid>|<agent>|<before>" until its reply, so a second click sends nothing
const earlierHTML = hidden => `<p class="earlier"><button data-earlier>Show ${Math.min(EARLIER, +hidden)} earlier</button>${hidden > EARLIER ? ` (${+hidden} more)` : ""}</p>`;
export function loadEarlier() {
  const s = cur(); if (!s || !mounted) return false;
  if (shownBg()) return loadEarlierOutput(); // a shell's or monitor's earlier output (bg-view.js)
  const A = view && agentById(s, view), t = A || s, items = t.items || [];
  if (!items.length || (t.total || 0) <= items.length) return false;
  const key = `${s.id}|${view || ""}|${items[0].id}`;
  if (earlierAsked !== key && request({ t: "earlier", sid: s.id, agent: view || null, before: items[0].id })) earlierAsked = key;
  return true;
}
/* Renders the log after a prepend so the block you were reading stays where it was on screen. */
export function renderLogKeepingPlace() {
  earlierAsked = null;
  const log = document.getElementById("log"); if (!log) return renderLog();
  const inner = log.querySelector(".log-inner"), top = log.getBoundingClientRect().top;
  // a day separator's key moves with the first item of its day, so the anchor is an item's block
  const anchor = [...inner.children].find(el => !/^(earlier|day:|queue)/.test(el.dataset.key) && el.getBoundingClientRect().bottom > top);
  const key = anchor?.dataset.key, off = anchor ? anchor.getBoundingClientRect().top - top : 0;
  const height = log.scrollHeight, was = log.scrollTop;
  renderLog();
  const el = key && [...inner.children].find(c => c.dataset.key === key);
  if (el) log.scrollTop += el.getBoundingClientRect().top - top - off;
  else log.scrollTop = was + log.scrollHeight - height; // the block was regrouped: keep the distance from the end
}
/* Appends new blocks and replaces changed ones by key; keeps the scroll at the bottom when it was within 40 px of it
   and you are looking (the window visible): a hidden window doesn't follow, so you come back to what you saw. */
onFilesRedraw(() => renderLog()); // a file line's diff opened or closed (made-files.js)
export let logBuilds = 0; // each renderLog that built every block's HTML (the test API's count, flicker.mjs)
export function renderLog() {
  const s = cur(); if (!s || !mounted || ui.holding()) return; // a view just mounted waits for its reset (ui-state.js)
  const log = document.getElementById("log");
  logBuilds++;
  const follow = ui.atEnd(log) && document.visibilityState === "visible";
  const B = shownBg(); // a shell or monitor shows its output (bg-view.js)
  const inner = log.querySelector(".log-inner"), headWas = qHeadAt(inner);
  const fresh = patchChildren(inner, B ? bgLogEntries(s, B, runView) : logEntries(s, view && agentById(s, view)));
  tweenQueueHead(inner, headWas); // Send now follows the latest message
  if (B) syncRunDock(B); // the box's place follows the run: its `!` band while it can type
  syncActs(); // the box's buttons follow the turn, the queue and the run (composer.js)
  ui.afterLog(); // open diffs and folds stay open (ui-state.js)
  /* only the blocks this render made: a kept block's tables were fitted at the log's width, and a new width or an
     opened fold fits them again (table-fit.js watchTables); reading every table's width laid out the whole log */
  for (const el of fresh) { fitTables(el); if (el.classList.contains("ans-card")) wireDone(el); }
  fillTail(log); // the room under an answered permission's line, filled by what came
  atEndAgain(log, follow);
  keepHeld(log); // a permission's answer on its way: the screen as at the click
  if (room) releaseRoom();
  paintBash(s); // the placeholder counts the messages that wait
}
/* Send answers (decision 50): the log draws the answered card at its end and goes to its end, and the dock lets its
   card go, in one task, so the log's card is where the dock's was (`was`, its box) in the next frame. In a short chat
   the log's blocks end above the box: the card keeps the room above it (its own top margin), so it still sits where
   it was. That room goes right after (`releaseRoom`): it left an empty band above the card under every later turn
   (2026-12-17). */
let room = null; // the answered card that keeps room above it and the blocks under it then, until releaseRoom
onAnswered((sid, tid, was) => {
  const log = document.getElementById("log"); if (!log || cur()?.id !== sid || view) return;
  if (answeredLocal(tid)?.kind === "permission") { permAnswered(log, tid); return; }
  renderLog();
  chasing = 0; log.scrollTop = log.scrollHeight;
  renderCard();
  const el = log.querySelector(`.log-inner > [data-key="ans:${CSS.escape(tid)}"]`);
  const off = () => was && el ? was.top - el.getBoundingClientRect().top : 0;
  for (let i = 0, o = off(); i < 2 && o > 0.25; i++, o = off()) el.style.marginTop = `${(parseFloat(el.style.marginTop) || parseFloat(getComputedStyle(el).marginTop) || 0) + o}px`; // a margin collapses with the block's above: measured again
  ui.note(log);
  if (el?.style.marginTop) { room = { el, under: new Set(keysAfter(el)) }; setTimeout(releaseRoom, ROOM_MS); }
});
const ROOM_MS = 300;
/* The card's room goes without moving what you see: the log scrolls up by the room's height, so the card stays where
   it is on screen. A log that can't scroll that far (a short chat) keeps the room until a block comes under the card,
   then lets it go. Tried after a moment, on a scroll of the log and after each render. */
const keysAfter = el => { const ks = []; for (let n = el.nextElementSibling; n; n = n.nextElementSibling) if (n.offsetHeight) ks.push(n.dataset.key); return ks; };
function releaseRoom() {
  const el = room?.el, log = document.getElementById("log");
  if (!el || !log || !el.isConnected || !el.style.marginTop) { room = null; return; }
  const kept = el.style.marginTop, top = el.getBoundingClientRect().top, was = log.scrollTop;
  el.style.marginTop = "";
  log.scrollTop += el.getBoundingClientRect().top - top;
  if (Math.abs(el.getBoundingClientRect().top - top) > 0.5 && keysAfter(el).every(k => room.under.has(k))) { el.style.marginTop = kept; log.scrollTop = was; return; }
  room = null;
  ui.note(log);
}
document.addEventListener("scroll", e => { if (e.target.id !== "log") return; if (room) releaseRoom(); if (tail) dropTail(e.target); }, true);
/* Allow once, Allow for this chat or Don't allow (2026-12-17): the dock's card goes and the permission's line comes
   in, in one task, with what was on screen staying where it was. The block above the line keeps its place on screen
   (the line goes in under it, its step, when there, one line lower); where the log's end can't scroll that far (the
   dock's card was taller than the line, so the log's end would come down), the log keeps that much room under its
   blocks (`tail`), which the next blocks fill as they come, so the log's end stays put until they have filled it.
   The screen is as it was at the click (`held`): Claude's next lines can come before the answer is in. */
let tail = null; // { inner, sid, h: the blocks' height when the room was made, room }
let held = null; // { sid, tops: each block's top on screen at the click }, until the answer is in or fails
const blocksH = inner => inner.getBoundingClientRect().height - (parseFloat(inner.style.paddingBottom) || 0);
const topsOf = inner => new Map([...inner.children].filter(b => b.offsetHeight).map(b => [b.dataset.key, b.getBoundingClientRect().top]));
onSending(sid => {
  const log = document.getElementById("log"); if (!log || cur()?.id !== sid || view) return;
  held = { sid, tops: topsOf(log.querySelector(".log-inner")) };
});
function permAnswered(log, tid) {
  const tops = held?.sid === cur()?.id ? held.tops : topsOf(log.querySelector(".log-inner"));
  held = null;
  renderLog(); renderCard();
  holdStill(log, tops, tid);
  ui.note(log);
}
/* the block above the line (or the last one) back where it was on screen, with room under the blocks if the log's
   end can't scroll that far */
function holdStill(log, tops, tid = null) {
  const inner = log.querySelector(".log-inner");
  const kept = [...inner.children].filter(b => b.offsetHeight && tops.has(b.dataset.key));
  const line = tid && inner.querySelector(`:scope > [data-key="perm:${CSS.escape(tid)}"]`);
  const keep = (line && kept.filter(b => b.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).pop()) || kept.pop();
  if (!keep) return;
  chasing = 0;
  const moved = () => keep.getBoundingClientRect().top - tops.get(keep.dataset.key);
  log.scrollTop += moved();
  const short = moved();
  if (short > 0.5) {
    const r = (parseFloat(inner.style.paddingBottom) || 0) + short;
    inner.style.paddingBottom = `${r}px`; log.scrollTop += moved(); tail = { inner, sid: cur()?.id, h: blocksH(inner), room: r };
  }
}
/* while the answer is on its way: each render holds the screen as at the click; a send that failed lets it go */
function keepHeld(log) {
  if (!held) return;
  if (held.sid !== cur()?.id || view || !permSending(held.sid)) { held = null; return; }
  holdStill(log, held.tops);
}
/* the room shrinks by what the blocks grew, so the log's height stays until they fill it; gone with its view */
function fillTail(log) {
  const t = tail; if (!t) return;
  if (!t.inner.isConnected || t.inner !== log.querySelector(".log-inner") || t.sid !== cur()?.id || view) { t.inner.style.paddingBottom = ""; tail = null; return; }
  const r = Math.min(log.clientHeight, Math.max(0, t.room - (blocksH(t.inner) - t.h)));
  t.inner.style.paddingBottom = r > 0.5 ? `${r}px` : "";
  if (r <= 0.5) tail = null;
}
/* scrolled up past it: the room goes, nothing on screen moving */
function dropTail(log) {
  const r = parseFloat(tail.inner.style.paddingBottom) || 0;
  if (!tail.inner.isConnected) { tail = null; return; }
  if (log.scrollTop + log.clientHeight <= log.scrollHeight - r - 1) { tail.inner.style.paddingBottom = ""; tail = null; }
}
/* after a render: the log follows its end, and where you are is noted */
function atEndAgain(log, follow) {
  const sent = follow && takeSent(id => log.querySelector(`[data-key="q:${CSS.escape(id)}"]`) || landedBlock(id));
  if (sent) toEnd({ smooth: true }); // a message you sent at the end: you see it and the Working line (R5.5)
  /* the end it scrolls to grew meanwhile: on to the new end, within the same moment. Each render started the moment
     again, so while a reply streamed (a render every 50 ms) the log chased its end for the whole reply and pulled you
     back down when you scrolled up (2026-12-09) */
  else if (performance.now() < chasing) { const until = chasing; toEnd({ smooth: true }); chasing = until; }
  else if (follow) log.scrollTop = log.scrollHeight;
  ui.note(log); // where you are and what you saw (ui-state.js)
}
/* Claude's reply as it streams: the main conversation's last block but the live line and the queue */
const streamHTML = s => `<div class="ln claude"><span class="g">●</span><div class="md">${md(s.stream, STREAMING)}</div></div>`;
/* A `stream` frame (up to 20 a second, session.ts STREAM_MS) changes only the streaming reply: that block alone is
   replaced, as renderLog would. Building every block's HTML again for each frame took 20 to 100 ms at 2,000 items, so
   a long chat's view stuttered and went white while Claude wrote (2026-12-09). Anything else (the stream's first or
   last frame, another view, a view waiting for its reset) is a whole renderLog. */
export function renderStream() {
  const s = cur(), log = document.getElementById("log");
  const el = s && mounted && !view && s.stream && log && !ui.holding() ? streamBlock(log.querySelector(".log-inner")) : null;
  if (!el) return renderLog();
  const follow = ui.atEnd(log) && document.visibilityState === "visible";
  const html = streamHTML(s), sig = still(html); if (el._sig === sig) return;
  const tpl = document.createElement("template"); tpl.innerHTML = html.trim();
  const fresh = tpl.content.firstElementChild; fresh.dataset.key = "stream"; fresh._sig = sig;
  carryState(el, fresh); el.replaceWith(fresh);
  fitTables(fresh);
  fillTail(log);
  atEndAgain(log, follow);
  keepHeld(log);
}
/* the stream's block, looked for from the end, where it is */
function streamBlock(inner) {
  for (let el = inner.lastElementChild; el; el = el.previousElementSibling) if (el.dataset.key === "stream") return el;
  return null;
}
/* a sent message's prompt block, once its record replaced the sent band */
const landedBlock = id => { const o = (cur()?.outbox || []).find(q => q.id === id); return o?.landed ? conv.querySelector(`#log [data-key="you:${CSS.escape(o.landed)}"]`) : null; };
/* G, and a message you send: the end of the log. `smooth` scrolls there (a jump with reduced motion), and for a
   moment after, a render that makes the log longer scrolls on to its new end */
let chasing = 0;
export function toEnd({ smooth = false } = {}) {
  const log = document.getElementById("log"); if (!log) return;
  smooth &&= !matchMedia("(prefers-reduced-motion: reduce)").matches;
  chasing = smooth ? performance.now() + 600 : 0;
  if (smooth) log.scrollTo({ top: log.scrollHeight, behavior: "smooth" }); else log.scrollTop = log.scrollHeight;
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") ui.note(document.getElementById("log")); });
/* returns the blocks it made */
function patchChildren(parent, entries) {
  const old = new Map([...parent.children].map(el => [el.dataset.key, el]));
  const seen = new Set(), made = []; let prev = null;
  for (const [key, html] of entries) {
    if (!html) continue;
    let k = key, n = 1; while (seen.has(k)) k = `${key}#${n++}`;
    seen.add(k);
    let el = old.get(k); const sig = still(html);
    if (!el || el._sig !== sig) {
      const tpl = document.createElement("template"); tpl.innerHTML = html.trim();
      const fresh = tpl.content.firstElementChild; fresh.dataset.key = k; fresh._sig = sig;
      if (el) { carryState(el, fresh); el.replaceWith(fresh); }
      el = fresh; made.push(fresh);
    }
    const want = prev ? prev.nextElementSibling : parent.firstElementChild;
    if (want !== el) parent.insertBefore(el, want);
    prev = el;
  }
  for (const [k, el] of old) if (!seen.has(k)) el.remove();
  return made;
}
/* open <details> (by position) and expanded diffs (by id) survive a redraw of their block; steps
   carry their own open state (openSteps, by item id) */
function carryState(from, to) {
  const was = [...from.querySelectorAll("details:not([data-step])")], now = [...to.querySelectorAll("details:not([data-step])")];
  was.forEach((d, i) => { if (now[i]) now[i].open = d.open; });
  from.querySelectorAll(".diff[id]:not([hidden])").forEach(d => {
    const n = to.querySelector(`#${CSS.escape(d.id)}`); if (!n) return;
    n.hidden = false; to.querySelector(`[aria-controls="${CSS.escape(d.id)}"]`)?.setAttribute("aria-expanded", "true");
  });
}
/* A reply's code block copied by its button (R5.10, 2026-12-01): the block's text exactly as shown, then a still
   check mark for 1.5 s. The web view's own clipboard does it: WKWebView on http://127.0.0.1 is a secure context and
   a click is a user gesture (docs/WKWebView and AppKit.md, "Page platform facts"). */
const COPIED_MS = 1500;
function copyCode(btn) {
  const text = btn.closest("pre").querySelector("code").textContent;
  navigator.clipboard.writeText(text).then(() => {
    btn.classList.add("done"); btn.title = "Copied";
    clearTimeout(btn._done); btn._done = setTimeout(() => { btn.classList.remove("done"); btn.title = "Copy"; }, COPIED_MS);
  }, () => toast("Couldn't copy to the clipboard"));
}
/* a press on Send now, a Stop or Close chat keeps the focus where you type */
conv.addEventListener("mousedown", e => { if (e.target.closest("[data-close-chat], [data-send-now], [data-stop-bg]")) e.preventDefault(); });
/* one click handler for the whole view, so redrawn panels need no rebinding */
conv.addEventListener("click", e => {
  const cp = e.target.closest("[data-copy]");
  if (cp) { e.stopPropagation(); copyCode(cp); return; }
  const rv =e.target.closest(".rail .rv"); // a "To review" card: anywhere on it but "Mark reviewed" goes to the report
  if (rv && !e.target.closest("[data-reviewed]")) { e.preventDefault(); e.stopPropagation(); const id = rv.querySelector(".rv-open").dataset.agent, reply = rv.dataset.reply; plainClick(e, rv, () => reply ? toBlock(reply, () => toReport(id)) : toReport(id)); return; }
  const about = e.target.closest("[data-to-report]"); // a helper's name over Claude's reply: its report
  if (about) { e.preventDefault(); e.stopPropagation(); const key = about.dataset.toReport; plainClick(e, about, () => toBlock(key)); return; }
  /* the header's Find and Close chat, the waiting messages' Send now, a run's Stop on its card in the panel */
  const btn = e.target.closest("[data-find], [data-close-chat], [data-send-now], [data-stop-bg]");
  if (btn) {
    e.preventDefault(); e.stopPropagation();
    if (btn.hasAttribute("data-find")) openFind();
    else if (btn.hasAttribute("data-close-chat")) closeChat();
    else if (btn.hasAttribute("data-send-now")) sendNowNow();
    else { const s = cur(), b = s && bgById(s, btn.dataset.stopBg); if (b && canStop(s, b)) stopRun(s, b); }
    return;
  }
  const t = e.target.closest("[data-earlier], [data-full], [data-agent],[data-back], [data-back-main], [data-reviewed], [data-bg], [data-unattach], [data-session]");
  if (!t || t.closest(".qa-card")) return;
  if (t.hasAttribute("data-earlier")) loadEarlier();
  else if (t.dataset.full) showAll(t.dataset.full);
  else if (t.dataset.session) { e.preventDefault(); e.stopPropagation(); const id = t.dataset.session; plainClick(e, t, () => showSession(id)); }
  else if (t.dataset.agent) {
    e.preventDefault(); e.stopPropagation();
    const id = t.dataset.agent; plainClick(e, t, () => { selectView(id); renderConv(); });
  }
  else if (t.hasAttribute("data-back") || t.hasAttribute("data-back-main")) { selectView(null); renderConv(); }
  else if (t.dataset.reviewed) { e.stopPropagation(); act({ t: "reviewed", agentId: t.dataset.reviewed }); } // the backend sends the subagent back with review false
  else if (t.dataset.bg) { if (e.target.closest("a[href]")) return; const id = t.dataset.bg; plainClick(e, t, () => { selectView(id); renderConv(); }); } // a shell or monitor opens in the pane, as a subagent does (R7.2)
  else if (t.dataset.unattach) unattach(+t.dataset.unattach); // with its [Image #N] tag (composer.js)
});
/* A "Reports to read" card (R7.1, P3.20): Main conversation, scrolled so that Claude's reply to the report is near
   the top, briefly marked; with no reply yet, that subagent's "Report from" block; its own transcript when this
   session's transcript has no report from it. Nothing is marked reviewed. */
function toReport(id) {
  if (id) toBlock(`report:${id}`, () => { selectView(id); renderConv(); });
}
/* Main conversation, scrolled to one block (earlier pages loaded) and briefly marked; `none` when it has no such block */
function toBlock(key, none = null) {
  const s = cur(); if (!s || !key) return;
  if (view) { selectView(null); renderConv(); }
  ui.jumpTo(`${s.id}|`, key, found => {
    if (found) markJump(key);
    else if (none && cur()?.id === s.id) none();
  });
}
/* the block a jump landed on: the selection tint with the 1px blue ring of b, b, held, then faded (css .jump-mark) */
const JUMP_HOLD = 1500, JUMP_FADE = 600;
function markJump(key) {
  const el = document.querySelector(`#log .log-inner > [data-key="${CSS.escape(key)}"]`); if (!el) return;
  clearTimeout(el._jump); el.classList.remove("fading"); el.classList.add("jump-mark");
  el._jump = setTimeout(() => { el.classList.add("fading"); el._jump = setTimeout(() => el.classList.remove("jump-mark", "fading"), JUMP_FADE); }, JUMP_HOLD);
}
/* a step opened or closed by a click: remembered by item id, so a redraw keeps it (toggle doesn't bubble) */
conv.addEventListener("toggle", e => {
  const d = e.target; if (!d.dataset || !d.dataset.step) return;
  if (d.open) openSteps.add(stepKey(d.dataset.step)); else openSteps.delete(stepKey(d.dataset.step));
  // a running step and the live line naming it are one step: both follow
  conv.querySelectorAll(`details[data-step="${CSS.escape(d.dataset.step)}"]`).forEach(o => { if (o !== d && o.open !== d.open) o.open = d.open; });
}, true);
/* the page never navigates: a file goes to the backend as `open` with its path, a link with its URL
   (docs/WKWebView and AppKit.md, "Links and navigation"), so the app and Chrome behave the same */
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest("a[href]"); if (!a) return;
  e.preventDefault();
  if (a.dataset.path) { if (!previewClick(a, e)) request({ t: "open", path: a.dataset.path }); } // text: the preview (preview.js)
  else if (/^https?:/i.test(a.getAttribute("href"))) request({ t: "open", url: a.href });
}, true);
