/* Claude's steps in the log: a run of steps folded on one line ("Ran 2 commands, read 1 file"), each step's line in
   the opened list, and a step expanded in place to its command and result (or its diff). Also the words for a
   step (its name, the connection it looked in, what the live line says it does), which the live line and the
   aside line use too. Holds the steps' whole results that "Show all" fetched. */
import { store, current, view, cur, agentById, agentsOf, agentName, folderName } from "./state.js";
import { request } from "./connection.js";
import { openSteps } from "./ui-state.js";
import { esc, lineHTML, markAt, live } from "./format.js";
import { md, linkText } from "./md.js";
import { ind, kind, KG, kindCount } from "./marks.js";
import { thumbsHTML } from "./images.js";
import { mcpOf } from "./mcp-panel.js";
import { DIFF_LINES, diffBox, countsHTML, lineTotal, diffWhole, showWholeDiff } from "./diff.js";

export const REPLY = { copy: true }; // Claude's text, a report and the streaming reply: their code blocks have a copy button (R5.10)
/* a foreground Bash or Agent still running */
export const isFg = t => !!t.fg && t.state === "running";
/* such a step named on the live line (`onLive`, its id) carries the mark there, and only there: its own row, group
   row or helper name doesn't (R9.5) */
export const fgMark = (t, onLive) => isFg(t) && t.id !== onLive ? " data-fg" : "";
/* a step a permission check denied with no card answer above it says who said no: auto mode, or you at a terminal */
const deniedWord = t => t.state === "denied" && !t.answer ? (t.denied === "auto" ? "Blocked by auto mode" : "Denied") : "";
/* a start_session step that started a session (R3.15): its result line links to it, as a helper's name does */
const startedHTML = t => `<span class="started">Started <button class="alink" data-session="${esc(t.session)}" title="Open this chat">${esc(t.obj || "the new chat")}</button></span>`;
/* Claude's Bash and Monitor steps, foreground and background, are steps like the others (R5.6): they fold with the
   steps around them and expand in place. The live line naming a Bash opens its shell view (R5.5). */
export const isShell = t => t.name === "Bash" || t.name === "Monitor";
export const isAgent = t => t.name === "Agent" || t.name === "Task";
export const agentByTool = (s, tid) => agentsOf(s).find(a => a.toolUseId === tid);
/* the source the viewer names for a step's images: a Read's file path, otherwise the step as its line reads */
const imgFrom = t => t.name === "Read" && t.obj ? t.obj : `${connOf(t) ? t.verb : toolName(t)}${t.obj ? `(${t.obj})` : ""}`;

/* ---------- a step, expanded (R5.6): its command or input, then its result under the drawn corner ----------
   The page has the result's first 20 lines (4 KB at most); "Show all" asks the server for the rest
   (`toolOutput`), which reads it again from the transcript file. Open steps are kept by item id. */
const fullOut = new Map();
let stepAsked = null; // the step whose full result was asked for, until the reply (or a toast)
export function clearStepAsked() { stepAsked = null; }
/* the page holds the whole results of the chat on screen only */
export function keepOutputs(sid) { for (const k of fullOut.keys()) if (!k.startsWith(`${sid}|`)) fullOut.delete(k); }
/* a `toolOutput` reply: the step's whole result */
export function gotToolOutput(m) {
  const key = `${m.sid}|${m.agent || ""}|${m.toolUseId}`;
  if (stepAsked === key) stepAsked = null;
  fullOut.set(key, String(m.text ?? ""));
}
export const stepKey = id => `${current}|${view || ""}|${id}`;
export const hasStep = t => !!(t.input || t.out || editOf(t));
/* an Edit, MultiEdit or Write that went through expands to its diff, in the view a file line opens (diff.js), and its
   line shows the counts; a failed or denied one keeps its error and has no patch */
const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write"]);
const editOf = t => EDIT_TOOLS.has(t.name) && t.state === "done" && t.patch && !t.patch.bare && t.patch.hunks?.length ? t.patch : null;
const editCounts = t => editOf(t) ? ` <span class="dc">${countsHTML(t.patch.add, t.patch.del)}</span>` : "";
/* the diff is on the page (400 lines at most), so the 20-line cut is made here and "Show all" (key `diff:<id>`) opens it in place */
function editHTML(t) {
  const p = editOf(t), total = lineTotal([p]), key = `diff:${t.id}`;
  const cut = total > DIFF_LINES && !diffWhole(stepKey(key));
  const more = cut ? `<p class="earlier more"><button data-full="${esc(key)}">Show all ${total} lines</button></p>` : "";
  return `<div class="step-out"><div class="res"><span class="lcorner" aria-hidden="true"></span>${diffBox([p], "", cut ? DIFF_LINES : Infinity)}</div>${more}</div>`;
}
export const stepOpen = t => openSteps.has(stepKey(t.id)) ? ` open data-step="${esc(t.id)}"` : ` data-step="${esc(t.id)}"`;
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
export function runView({ key = "", input = "", desc = "", out = null, err = "", truncatedTotal = 0, running = false, startedAt = null, note = "", shell = false, exit = null, stopped = false } = {}) {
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
export function stepHTML(t) {
  if (editOf(t)) return editHTML(t);
  /* a message Claude sent: the text it sent, drawn as a reply is; the tool's own receipt isn't shown */
  if (t.name === "SendMessage" && t.input) return `<div class="step-out"><div class="res sent"><span class="lcorner" aria-hidden="true"></span><div class="md">${md(t.input, REPLY)}</div></div></div>`;
  const o = t.out, full = fullOut.get(stepKey(t.id)), running = t.state === "running" && !o;
  /* the SDK's tool_progress carries only the elapsed time (sdk.d.ts SDKToolProgressMessage), so a
     driven session's step says its output comes at the end; a session Plumie doesn't drive has no progress.
     The command the session runs, once past 3 s (status.ts commandOf), has the shell mark on its state line, and
     the main turn's own says how to watch it (prototype/storyboards/working-vs-running-storyboard.html):
     with its task id (`fg`) the live line opens its shell view, which shows its output as it comes */
  const st = cur()?.state, c = running && st?.command?.id === t.id ? st.command : null;
  const note = !running || !st?.driven ? "" : c && !c.agent && t.fg ? "Output shows when it finishes · Click the live line to watch it" : "Output shows when it finishes";
  return runView({
    key: t.id, input: t.input || "", out: o ? (full !== undefined ? full : o.text || "") : null,
    truncatedTotal: o && o.cut && full === undefined ? +o.lines : 0,
    running, startedAt: t.since || c?.since || null, note, shell: !!c, stopped: !!(o && o.interrupted),
  });
}
/* "Show all" on a step: its whole result from the server, or an edit's whole diff */
export function showAll(id) {
  const key = stepKey(id);
  if (id.startsWith("diff:")) { showWholeDiff(key); return; }
  if (stepAsked === key) return;
  if (request({ t: "toolOutput", sid: current, agent: view || null, toolUseId: id })) stepAsked = key;
}
/* Steps fold into one line, a single step too ("1 Bash command", R5.6); a click lists them, each on its own line,
   which expands to its command and result. Every such line is one line (lineHTML). `onLive`: the step the live line
   names. */
export function toolsHTML(run, onLive = null) {
  /* counted by Plumie's word for each step (stepCount): a connection's steps by its name, any step Plumie has no word
     for as "did a step" (P9.4) */
  const counts = {}, runs = new Set(); run.forEach(t => { const k = stepCount(t); counts[k] = (counts[k] || 0) + 1; if (t.state === "running") runs.add(k); });
  const label = { Plan: n => `showed ${n} plans`, "Loaded tools": n => "got ready", Ran: n => `ran ${n} commands`, Read: n => `read ${n} files`, Edited: n => `edited ${n} files`, Wrote: n => `wrote ${n} files`,
    Searched: n => `searched ${n} times`, "Searched the web": n => `searched the web ${n} times`, Subagent: n => `started ${n} helpers`, Fetched: n => `fetched ${n} pages`, Skill: n => `used ${n} actions`, Watched: n => `started ${kindCount("mon", n)}`, "Start session": n => `started ${n} chats` };
  const one = { Plan: "showed a plan", "Loaded tools": "got ready", Ran: "ran a command", Read: "read 1 file", Edited: "edited 1 file", Wrote: "wrote 1 file", Searched: "searched once", "Searched the web": "searched the web", Subagent: "started a helper", Fetched: "fetched 1 page", Skill: "used an action", Watched: `started a ${KG.mon[0]}`, "Start session": "started a chat" };
  /* a single step that still runs says so in the present, in the live line's words: "Running a command", never
     "Ran a command" while it runs; a count of several stays past */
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
     margin and grey), which made a single done step's line 3.5px taller and grey, so it jumped when a second step came */
  const cls = run.length === 1 ? (run[0].state !== "done" ? esc(run[0].state) : "") : fails ? "failed" : "";
  return `<div class="ln tool ${cls}"><span class="g"${markAt(run[0].ts)}>●</span><details class="fold"><summary${run.some(t => fgMark(t, onLive)) ? " data-fg" : ""}>${lineHTML("", `<span class="name">${text}</span>`, `${fails ? ` <span style="color:var(--red)">${fails} failed</span>` : ""}${running ? ` <span style="color:var(--green)">${running} running</span>` : ""} <span class="hint">(click to expand)</span>`)}</summary>
    <div class="body">${run.map(t => {
      const o = objOf(t), row = `<span class="lcorner" aria-hidden="true"></span>${lineHTML(`<span class="name" style="font-weight:400;color:inherit">${esc(toolName(t))}</span>${o ? "(" : ""}`, o, `${o ? ")" : ""}${editCounts(t)}${t.state === "failed" ? ", failed" : deniedWord(t) ? `, ${deniedWord(t).toLowerCase()}` : t.state === "stopped" ? ", stopped" : t.state === "running" ? ", running" : ""}${t.session ? `: ${startedHTML(t)}` : ""}`)}`, cls = `res ${t.state === "failed" ? "failed" : ""}`;
      return hasStep(t) ? `<details class="step"${stepOpen(t)}><summary class="${cls}"${fgMark(t, onLive)}>${row}</summary>${stepHTML(t)}</details>` : `<div class="${cls}"${fgMark(t, onLive)} data-item="${esc(t.id)}">${row}</div>`;
    }).join("")}</div></details>${thumbsHTML(run.flatMap(t => (t.imgs || []).map(m => ({ ...m, from: imgFrom(t) }))), current, view)}</div>`; // one row for the run's images (R5.12b)
}

/* a step's display name in the opened list: the tool's Claude Code CLI name, as in the terminal, its raw form; a
   connection's step names the connection ("Looked in calendar", P6.3) */
function toolName(t) { const c = connOf(t); return c ? `Looked in ${c}` : t.name && !t.name.startsWith("mcp__") ? (t.name === "Task" ? "Agent" : t.name) : t.verb; }
/* an MCP tool's server, as its name holds it: `mcp__<server>__<tool>`; "" for any other tool (card.js too) */
export const serverOf = name => /^mcp__(.+?)__/.exec(name || "")?.[1] || "";
/* the connection a step looked in: its name as the chat's Connections list has it (mcp-panel.js), else the
   step's name's part for it; null for any other step, and for Plumie's own tools (own-tools.ts), under today's
   server name and the predecessor's that older transcripts hold */
const CONN = "\u0001conn:";
const MSG = "\u0001msg:"; // a SendMessage step, counted by whom it went to: "Sent a message to <name>"
const OWN_SERVERS = new Set(["plumie", "synopia"]);
export function connOf(t) {
  const sv = serverOf(t?.name); if (!sv || OWN_SERVERS.has(sv)) return null;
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
/* Messages between sessions: another Claude session Plumie knows, by the session id its message gave, else by its
   name, the chat's title (one chat of that title only); null for a session Plumie has no chat of */
export function peerChat(name, sid) {
  const all = [...store.sessions.values()].filter(x => x.id !== current);
  if (sid) { const s = all.find(x => x.id === sid); if (s) return s; }
  const n = String(name || "").trim(); if (!n) return null;
  const hits = all.filter(x => String(x.title || "").trim() === n);
  return hits.length === 1 ? hits[0] : null;
}
/* the name of a chat Plumie knows, as a link that shows it; any other name as text */
export const chatLink = (name, s) => s ? `<button class="alink" data-session="${esc(s.id)}" title="Show this chat">${esc(name)}</button>` : esc(name);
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

/* ---------- what a running step does, in Plumie's words (P3.4, P6.3) ----------
   its word ("Reading", "Looking in") and what it works on (a file by its name, a command by its description, a
   connection by its name); a helper by the panel's kind tag and its name. The live line and the aside line say it. */
const ING = { Read: "Reading", Edit: "Changing", MultiEdit: "Changing", Write: "Writing", NotebookEdit: "Changing", Grep: "Searching", Glob: "Searching",
  WebFetch: "Reading a web page", WebSearch: "Searching the web", Bash: "Running", Skill: "Using an action", Monitor: `Starting a ${KG.mon[0]}`, ToolSearch: "Getting ready" };
const FILE_STEP = new Set(["Read", "Edit", "MultiEdit", "Write", "NotebookEdit"]);
export const liveWord = t => connOf(t) ? "Looking in" : ING[t?.name] || null;
export const liveName = (s, t) => {
  if (isAgent(t)) { const a = agentByTool(s, t.toolUseId); return [`${kind(a?.fork ? "fork" : "sub")} `, esc(a ? a.description : t.obj || ""), ""]; }
  const c = connOf(t); if (c) return ["", `<span class="theirs">${esc(c)}</span>`, ""];
  /* a command with no description nor command yet (its input still on its way) is "a command": "Running a command" */
  const o = String(t.obj || ""), shown = FILE_STEP.has(t.name) ? folderName(o) : t.name === "Bash" ? o || "a command" : ING[t.name] ? o : "";
  return ["", esc(shown), ""];
};
