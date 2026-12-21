/* The view of a background shell or monitor (requirements R7.2): it opens from the background panel as a
   subagent does, in the same pane. The header says what it is and how it runs; the log is its command, then its
   output in a terminal (term.js, 2026-11-27: colours, cursor moves and progress bars drawn, its own scrollback;
   earlier output loads on asking, as earlier items do), growing while it runs, then how it ended. The backend
   sends the output (`output` frames for Claude's shells and monitors, `term` frames for a run Plumie holds a
   pty for, publisher.ts); this module holds what the page has of it, per shell or monitor. Every run opens here
   (2026-11-26, runs.js): a `!` command of yours (state.js ownBg, R5.13), Claude's foreground Bash step
   (state.js stepBg) with its result. Yours is
   a real terminal while it runs (2026-11-27, the user: "It should behave more like normal terminal"): in
   insert mode (i, a, a click in it) every key goes to the program as typed, Ctrl-C too; one Esc goes to normal
   mode, where an Esc goes to the program as ESC. The box's place says which mode it is (runDockHTML). Claude's
   shells and monitors are read-only. Claude's command line has the grey `$` in the gutter. */
import { store, cur, view, bgById, agentById, agentName, nowish } from "./state.js";
import { request, send } from "./connection.js";
import { esc, lineHTML, markAt, live, took, hhmm } from "./format.js";
import { ind, KG } from "./marks.js";
import { bgState } from "./runs.js";
import { feed, mountTerm, unmountTerm, keepStream, focusTerm } from "./term.js";

/* "<sid>|<tool use id>" -> { text, from, to, total, lost }: the part of the output the page has, [from, to)
   of total (bytes for a shell, events for a monitor). Only the view on screen's (leaveRuns). */
const outs = new Map();
/* A view went on screen (transcript.js renderConv, 2026-11-30): the terminal of the one that left is disposed, and
   what the page held of other runs goes: their output, raw streams, whole step results of other sessions. Coming
   back asks for the output again from where the page's had begun (ui-state.js `from`), as one reset. */
export function leaveRuns(sid, bg) {
  const key = `${sid}|${bg || ""}`;
  for (const k of outs.keys()) if (k !== key) outs.delete(k);
  for (const k of stepFull.keys()) if (!k.startsWith(`${sid}|`)) stepFull.delete(k);
  keepStream(bg || null);
}
let earlierAsked = null; // "<sid>|<bg>|<before>" until its reply, so a second click sends nothing

/* the shell or monitor on screen, or null */
export const shownBg = () => { const s = cur(); return s && view ? bgById(s, view) || null : null; };
/* where the output the page has of it begins, for the view request after a reload (ui-state.js) */
export const outFrom = (sid, bg) => outs.get(`${sid}|${bg}`)?.from ?? null;

/* Where each line of the output the page has ends: the offset after its line feed (bytes for a shell, events for
   a monitor), for what you saw of it (ui-state.js). The line still being written ends at `to`. Kept as the output
   grows: an append scans only what it added; a reset or earlier output scans again. */
export function outEnds(sid, bg) {
  const o = outs.get(`${sid}|${bg}`); if (!o) return [];
  const mon = bgById(store.sessions.get(sid), bg)?.kind === "monitor";
  let e = o.endsOf;
  if (!e || e.from !== o.from || e.mon !== mon || e.n > o.text.length) e = o.endsOf = { from: o.from, mon, n: 0, at: o.from, ends: [] };
  const { text } = o, ends = e.ends;
  let at = e.at;
  for (let i = e.n; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (mon) { if (c === 10) ends.push(e.from + ends.length + 1); continue; }
    at += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xDC00 && c < 0xE000 ? 2 : c >= 0xD800 && c < 0xDC00 ? 2 : 3; // UTF-8: a surrogate pair is 4
    if (c === 10) ends.push(at);
  }
  e.n = text.length; e.at = at;
  return ends;
}
/* the line of the output the page has that begins at `at`; -1 when that isn't on the page */
export function lineAt(sid, bg, at) {
  const o = outs.get(`${sid}|${bg}`); if (!o || at < o.from || at > o.to) return -1;
  const ends = outEnds(sid, bg); let n = 0;
  while (n < ends.length && ends[n] <= at) n++;
  return n;
}

/* an `output` frame; returns whether it is the view on screen */
export function applyOutput(m) {
  const key = `${m.sid}|${m.bg}`, o = outs.get(key);
  const mon = bgById(store.sessions.get(m.sid), m.bg)?.kind === "monitor";
  const join = (a, b) => mon && a && b ? `${a}\n${b}` : a + b; // a monitor's events are lines
  if (m.reset || !o) { outs.set(key, { text: m.text, err: m.err || "", from: m.from, to: m.to, total: m.total, lost: m.lost || null }); feed(m.bg, m.text, { reset: true, eol: true }); }
  else if (m.prepend) {
    earlierAsked = null;
    if (m.to !== o.from) return false;
    o.text = join(m.text, o.text); o.from = m.from; o.total = Math.max(o.total, m.total);
    feed(m.bg, o.text, { reset: true, eol: true, keep: true }); // a terminal draws from the start: all of it again, the place kept
  } else {
    if (m.from !== o.to) return false; // a part after one this page missed: the next reset has it
    feed(m.bg, mon && o.text && m.text ? `\n${m.text}` : m.text, { eol: true });
    o.text = join(o.text, m.text); o.to = m.to; o.total = Math.max(o.total, m.total);
  }
  const s = cur();
  return !!s && s.id === m.sid && view === m.bg;
}

/* A `term` frame: the raw stream of a run Plumie holds a pty for (terms.ts), for its terminal. Returns whether
   its view is on screen and the log should be drawn again (its first frame, its end). */
const termLive = new Map(); // run id -> its pty still runs
export function applyTerm(m) {
  const was = termLive.get(m.bg);
  feed(m.bg, m.data, { reset: !!m.reset });
  termLive.set(m.bg, !!m.live);
  const s = cur();
  return !!s && s.id === m.sid && view === m.bg && (!!m.reset || was !== !!m.live);
}

/* Asks for the output before what the page has (the link, or g at the top); false when it has it all. */
export function loadEarlierOutput() {
  const s = cur(), b = shownBg(); if (!s || !b) return false;
  const o = outs.get(`${s.id}|${b.toolUseId}`); if (!o || o.from <= 0) return false;
  const key = `${s.id}|${b.toolUseId}|${o.from}`;
  if (earlierAsked !== key && request({ t: "earlierOutput", sid: s.id, bg: b.toolUseId, before: o.from })) earlierAsked = key;
  return true;
}

const kb = n => n < 1024 ? `${n} bytes` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
/* what it is, in Plumie's words: a command, yours or Claude's, in its turn or in the background, or a monitor (KG) */
const kindWord = b => b.own ? "Your command" : b.step ? "A command in Claude's turn" : b.detached ? "A command Claude left running"
  : `A ${KG[b.kind === "monitor" ? "mon" : "shell"][0]} running in the background${b.kind === "monitor" && b.persistent ? ", until the chat closes" : ""}`;
/* how it ended, as the panel words it (rail.js bgState): the word, its status mark */
const ENDS = { done: ["Finished", "done"], failed: ["Failed", "failed"], stopped: ["Stopped", "stopped"], killed: ["Stopped", "stopped"], "timed out": ["Timed out", "timeout"], ended: ["Ended", "done"] };
const endOf = st => ENDS[st] || ["Finished", "done"];
const msOf = (b, st) => (b.end ? new Date(b.end) : st === "timed out" ? new Date(new Date(b.start).getTime() + b.timeout) : nowish) - new Date(b.start);

/* The title line of every view but the main conversation (R5.12, R7.2, 2026-11-26): "‹ <session title>", the
   one way back to Main conversation in the header, then the view's own title. It sits on the title's line, so
   the header keeps the main conversation's three lines (R5.1). */
export const titleWithCrumb = (s, title, shown = title) => `<h2 class="c-title"><button class="link c-crumb" data-back title="Back to the chat">‹ ${esc(s.title)}</button><span class="c-name" title="${esc(title)}">${esc(shown)}</span></h2>`;

/* The header: its name, how it runs, and whose it is, on the lines a subagent's header uses (R5.1). */
export function bgHeaderHTML(s, b) {
  const st = bgState(b), ms = msOf(b, st), owner = b.agentId && agentById(s, b.agentId);
  const now = st === "running" ? `${b.waiting ? (b.own ? "Waiting for input" : "Waits for input") : "Running"}, ${live(b.start, ms)}` : `${endOf(st)[0]}, ${took(ms)}`;
  const back = `“<span class="theirs">${esc(s.title)}</span>”`; // the title is Claude's words (words.mjs skips them)
  const whose = owner ? `Started by the helper <button class="link" data-agent="${esc(owner.id)}" title="Show its steps">${esc(agentName(owner))}</button> in ${back}.` : `In ${back}.`;
  const hears = b.own ? "Claude gets the command and its output when it ends."
    : b.detached ? `It kept running after Claude's step ended, so Claude isn't told when it ends.${b.path ? ` Its output goes to ${esc(String(b.path).split("/").pop())}.` : ""}`
    : b.step ? (st === "running" ? "Claude waits for it." : "Claude read its result.") : b.kind === "monitor" ? "Claude hears each new line." : "Claude hears when it ends.";
  const title = b.own ? b.command : b.description || b.command;
  return `${titleWithCrumb(s, title)}
        <p class="c-now">${now}. ${kindWord(b)}, started ${hhmm(b.start)}.</p>
        <p class="c-meta">${hears} ${whose}</p>
      <div class="c-acts">${FIND_BTN}</div>`;
}
/* every view's header has Find (P3.10): the find bar over what the view shows, as ⌘F (find.js) */
export const FIND_BTN = `<button class="btn quiet" type="button" data-find title="Find (⌘F)">Find</button>`;

/* The log's blocks, [key, html] as transcript.js patches them: earlier output, the run (its command, then
   its output under the drawn guide, runView's), and the live line while it runs or how it ended. */
export function bgLogEntries(s, b, runView) {
  if (b.own) return ownLogEntries(s, b, runView);
  if (b.step) return stepLogEntries(s, b, runView);
  if (b.detached) return detachedLogEntries(s, b, runView);
  const o = outs.get(`${s.id}|${b.toolUseId}`), st = bgState(b), running = st === "running", out = [];
  if (o && o.from > 0) out.push(["earlier", `<p class="earlier"><button data-earlier>Show earlier output</button> (${b.kind === "monitor" ? `${+o.from} more events` : `${kb(o.from)} more`})</p>`]);
  /* no file to read yet ("none"): while it runs the backend keeps looking (its task id finds the file the CLI writes,
     decision 41), so the empty terminal waits; one that ended with none, or whose file the system cleared, says so */
  const lost = o && o.lost && (o.lost === "gone" || !running) ? (o.lost === "gone" ? "Its output is gone: macOS clears temporary files." : "Plumie found no output for it.") : "";
  const run = runView({ input: b.command, out: null, stopped: false });
  const lostRow = lost ? `<div class="res"><span class="lcorner" aria-hidden="true"></span><span>${esc(lost)}</span></div>` : "";
  out.push(["run", `<div class="ln tool bg-run ${running ? "running" : "done"}"><span class="g"${markAt(b.start)}>●</span><div>${toolLine(b)}</div>${PS}${run.replace(/<\/div>$/, `${lostRow}</div>`)}</div>`]);
  if (o && !lost) out.push(["term", termBox(b)]);
  out.push(running ? ["live", liveRun(b, b.kind === "monitor" && o ? `, ${+o.total} event${o.total === 1 ? "" : "s"}` : "")] : ["end", endLine(b, st)]);
  return out;
}

/* The terminal's place in the log: an empty box term.js draws into, the same html each time so a redraw of the
   log keeps it (transcript.js patchChildren). `data-pty`: a run Plumie holds a pty for, which takes keys. */
const termBox = b => `<div class="term-box${b.own ? " pty" : ""}" data-term="${esc(b.toolUseId)}"></div>`;
/* a run with a terminal that takes keys: yours, while its pty runs */
const ptyLive = b => !!b && !!b.own && bgState(b) === "running" && termLive.get(b.toolUseId) !== false;

/* A run's tool line: "Command(<its description>)", over the command in full; with no description "Command" alone, so
   the command shows once (decision 41, it read `Command(bash two.sh)` over `bash two.sh`). A step's description is its
   line's target (state.js stepBg), which is the command when Claude gave none. */
const described = b => { const d = (b.description || "").trim(), c = (b.command || "").trim(); return d && d !== c && d !== c.split("\n")[0].trim() ? d : ""; };
const toolLine = b => described(b) ? lineHTML(`<span class="name">Command</span>(`, esc(described(b)), ")") : lineHTML(`<span class="name">Command</span>`);
/* Claude's command line: an empty gutter under the step's dot (Plumie shows no `$`, the word table) */
const PS = `<span class="g ps" aria-hidden="true"></span>`;
/* the live line while it runs: Running; your run waiting for input quietly, with the still shell mark (R8.2,
   2026-12-01); the refresh's Waits for input in red with the pause mark of needs you */
const liveRun = (b, extra = "") => b.waiting && b.own
  ? `<div class="ln liveln" data-state="grey"><span class="g"${markAt(b.start)}>${ind("s_shell")}</span><div><b>Waiting for input</b> <span class="dim">${live(b.start, msOf(b, "running"))}</span></div></div>`
  : b.waiting
  ? `<div class="ln liveln" data-state="red"><span class="g"${markAt(b.start)}>${ind("pause")}</span><div><b>Waits for input</b> <span class="dim">${live(b.start, msOf(b, "running"))}</span></div></div>`
  : `<div class="ln liveln" data-state="green"><span class="g"${markAt(b.start)}>${ind(b.kind === "monitor" ? "k_mon" : "k_shell")}</span><div><b>Running</b> <span class="dim">${live(b.start, msOf(b, "running"))}${extra}</span></div></div>`;
const endLine = (b, st) => { const [word, mark] = endOf(st), sum = (b.summary || "").trim();
  return `<div class="ln doneln bg-end${st === "failed" ? " failed" : ""}"><span class="g"${markAt(b.end || b.start)}>${ind(mark)}</span><div>${word} after ${took(msOf(b, st))}${b.end ? `, ${hhmm(b.end)}` : ""}${sum ? `. ${esc(sum)}` : ""}</div></div>`; };

/* Claude's foreground Bash (a step of its turn): the command, then its output in the terminal while it runs, then its
   result once it has one (decision 41, the author: "Shouldn't we just get stdout in such a case?"). The SDK reports
   only its elapsed time, but in a session Plumie drives the step's task id finds the file the CLI writes its output
   to (the backend's, task-output.ts findTaskFile); until that comes, or with no task id, the view says the output
   shows when it finishes. A cut result is read again whole (`toolOutput`, the reply comes through applyStepOutput). */
const stepFull = new Map(); // "<sid>|<tool use id>" -> the whole result
let stepAsked = null;
export function applyStepOutput(m) { if (!m.agent) stepFull.set(`${m.sid}|${m.toolUseId}`, String(m.text ?? "")); if (stepAsked === `${m.sid}|${m.toolUseId}`) stepAsked = null; }
function stepLogEntries(s, b, runView) {
  const t = (s.items || []).find(i => i.id === b.toolUseId), st = bgState(b), running = st === "running", key = `${s.id}|${b.toolUseId}`;
  const res = t?.out, full = stepFull.get(key), got = running && outs.get(key), streams = !!got && !got.lost;
  if (res?.cut && full === undefined && stepAsked !== key && request({ t: "toolOutput", sid: s.id, agent: null, toolUseId: b.toolUseId })) stepAsked = key;
  const text = full ?? res?.text ?? "";
  const note = streams || !s.state.driven ? "" : "Output shows when it finishes.";
  const run = running ? `<div class="step-out"><div class="cmd">${esc(b.command)}</div>${note ? `<div class="res note"><span class="lcorner" aria-hidden="true"></span><span class="note">${esc(note)}</span></div>` : ""}</div>`
    : st === "failed" ? runView({ input: b.command, err: text }) : runView({ input: b.command, out: text });
  const out = [["run", `<div class="ln tool bg-run ${running ? "running" : st === "failed" ? "failed" : "done"}"><span class="g"${markAt(b.start)}>●</span><div>${toolLine(b)}</div>${PS}${run}</div>`]];
  if (streams) out.push(["term", termBox(b)]);
  out.push(running ? ["live", liveRun(b)] : ["end", endLine(b, st)]);
  return out;
}

/* A detached process (state.js detachedBg, 2026-11-30): its command with the grey `$`, then the file its stdout goes
   to in a read-only terminal (the backend's tail of it, growing while it runs), or where its output goes instead,
   then the live line or "Ended" (its exit code is never known). */
const NO_FILE = { null: "Its output is thrown away: there is nothing to show.", pipe: "Its output goes to another program, which Plumie can't read.",
  tty: "Its output goes to a terminal, which Plumie can't read.", none: "It has no output.", other: "Its output doesn't go to a file Plumie can read." };
function detachedLogEntries(s, b, runView) {
  const st = bgState(b), running = st === "running", out = [];
  const say = b.out === "file" ? "" : b.out ? NO_FILE[b.out] || NO_FILE.other : running ? "Looking for where its output goes…" : "Plumie didn't find where its output went.";
  const note = say ? `<div class="res note"><span class="lcorner" aria-hidden="true"></span><span class="note">${esc(say)}</span></div>` : "";
  const run = runView({ input: b.command, out: null, stopped: false });
  out.push(["run", `<div class="ln tool bg-run ${running ? "running" : "done"}"><span class="g"${markAt(b.start)}>●</span><div>${toolLine(b)}</div>${PS}${run.replace(/<\/div>$/, `${note}</div>`)}</div>`]);
  if (b.out === "file") out.push(["term", termBox(b)]);
  out.push(running ? ["live", liveRun(b)] : ["end", endLine(b, st)]);
  return out;
}

/* A `!` run of yours: the command on the prompt band as in the transcript, its terminal, then the live line while
   it runs (the box's place says the terminal's mode, runDockHTML), or how it ended. */
function ownLogEntries(s, b, runView) {
  const st = bgState(b), running = st === "running", out = [];
  out.push(["run", `<div class="bang bg-run ${running ? "running" : "done"}" data-bang="${esc(b.toolUseId)}"><div class="prompt bang-cmd"><span class="g"${markAt(b.start)}>!</span><div class="cmd">${esc(b.command)}</div></div></div>`]);
  out.push(["term", termBox(b)]);
  out.push(running ? ["live", liveRun(b)] : ["end", endLine(b, st)]);
  void runView;
  return out;
}

/* The box's place in the shell view of your running `!` command or the refresh (R5.13, R7.2, 2026-11-27): bash
   mode's `!` band, which says that typing goes to the command. A click there, or any key typed in the view
   (keys.js), types to it, as one in the terminal; while the terminal has the keys the band has the box's fill and
   bash mode's pink edge. The row's Stop stops the run (composer.js). */
export const typesTo = b => ptyLive(b);
export const runDockHTML = () => `<div class="composer bash term-mode" data-term-mode><span class="g">!</span><p class="tm-say">Typing goes to the command, <kbd>Esc</kbd> and <kbd>Ctrl</kbd>-<kbd>C</kbd> too.</p></div>`;
/* After each redraw of the log (renderLog calls it): the dock follows the run, its mode line while it takes keys,
   the plain line once it ended; the terminal is drawn into its box. */
export function syncRunDock(b) {
  syncTerm(b);
  const dock = document.querySelector("#conv .dock.nobox, #conv .dock.runbox"), inner = dock?.querySelector(".dock-inner"); if (!inner) return;
  const want = typesTo(b), has = !!inner.querySelector("[data-term-mode]");
  if (want === has) return;
  dock.classList.toggle("runbox", want); dock.classList.toggle("nobox", !want);
  inner.innerHTML = want ? runDockHTML(b) : `<div class="composer noinput"><span class="g">❯</span></div>`;
}
function syncTerm(b) {
  const box = document.querySelector("#log .term-box");
  if (!box) { unmountTerm(); return; }
  const s = cur(), id = b.toolUseId, writable = ptyLive(b);
  mountTerm(box, { id, writable, eol: !b.own,
    onKeys: d => { if (s) send({ t: "termInput", sid: s.id, bg: id, data: d }); },
    onSize: (cols, rows) => { if (s && b.own) send({ t: "termSize", sid: s.id, bg: id, cols, rows }); } });
}
document.addEventListener("click", e => { if (e.target.closest?.("[data-term-mode]") && !e.target.closest("button")) focusTerm(); });
