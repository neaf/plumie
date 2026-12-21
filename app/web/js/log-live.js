/* The live line: the "working" line that closes the transcript, like the CLI's spinner line. Inside a turn it can
   read compacting, rate limited or no updates instead, and say a message you sent is queued. When it names the
   newest step and that step runs, a click expands it: the same open state as the step's own line (openSteps, by
   item id), so opening either opens both (R5.6). Built from the session (and the helper in view) alone. */
import { queuedOf, nowish, bgById } from "./state.js";
import { esc, lineHTML, markAt, live, age, until } from "./format.js";
import { ind } from "./marks.js";
import { stepHTML, stepOpen, hasStep, isShell, isAgent, isFg, liveWord, liveName } from "./log-steps.js";

const liveStep = t => !!t && t.state === "running" && hasStep(t) && !isAgent(t);
/* the step named on the live line: the turn's own newest step only while it runs, as the CLI's spinner line.
   Once it's done (Claude writing, thinking, between steps) the line just says Thinking, rather than naming a
   finished step. Background work (`bg`, a background subagent) is never the turn's step: the panel shows it. */
const runningStep = items => { const last = [...(items || [])].reverse().find(x => x.k === "tool" && !x.bg); return last && last.state === "running" ? last : null; };
/* the main conversation's foreground step the live line names: it carries the step's mark there (log-steps.js fgMark) */
export const liveFg = s => { const t = s.state.light === "green" && !phaseWord(s) && !phaseText(s) ? runningStep(s.items) : null; return t && isFg(t) ? t.id : null; };
/* MCP and web tools keep the arc while they run, with their timer on the line (R8.2): their time goes to a server */
const isRemote = t => !!t && t.state === "running" && (t.name?.startsWith("mcp__") || t.name === "WebFetch" || t.name === "WebSearch");
const stepTimer = t => { const at = new Date(t.since || t.ts); return isNaN(at) ? "" : ` ${live(at.toISOString(), nowish - at)}`; };
/* s: the session; A: the helper in view, if any; onLive: the step liveFg named */
export function liveLine(s, A, onLive) {
  const line = (mark, t, word = "Thinking", extra = "", state = A ? "green" : s.state.tone, cls = "") => {
    const [pre, mid, post0] = extra ? ["", extra, ""] : t ? liveName(s, t) : ["", "", ""];
    const post = !extra && (isRemote(t) || (cls && t)) ? `${post0}${stepTimer(t)}` : post0;
    const head = lineHTML(`<b>${esc(word)}</b>${pre || mid ? " " : ""}<span class="dim">${pre}</span>`, mid && `<span class="dim">${mid}</span>`, post && `<span class="dim">${post}</span>`); // one line (R5.6)
    /* a Bash step named here opens its shell view (R5.5), even while its own line folds and expands in
       place; a step with no view (a subagent's own Bash, any other tool) expands from here as from its line */
    const opens = !A && !extra && t && isShell(t) && bgById(s, t.id) ? ` data-bg="${esc(t.id)}" title="Show its output"` : "";
    const body = !extra && liveStep(t) && !opens ? `<details class="step live"${stepOpen(t)}><summary>${head}</summary>${stepHTML(t)}</details>` : `<div><span class="lh">${head}</span></div>`;
    return `<div class="ln liveln rule${cls}" data-state="${state}"${!A && !extra && t && t.id === onLive ? " data-fg" : ""}${opens}><span class="g"${markAt(t ? t.since || t.ts : A ? A.start : s.state.since)}>${ind(mark)}</span>${body}</div>`;
  };
  // a subagent waiting on its own background work: still, it runs nothing itself (its shells move in the panel)
  if (A) return A.finished ? "" : A.waiting ? line(A.fork ? "s_fork" : "s_sub", null, "Waiting", "on its own background work") : line(A.fork ? "k_fork" : "k_sub", runningStep(A.items));
  /* the main turn over: no live line, even while background work runs: the panel and the sidebar show it */
  if (s.state.light !== "green") return "";
  /* a command on your machine (R8.2): the moving shell mark and "Running Bash(…) 2m 14s", the word in the shell
     colour; a foreground subagent's own command names it: "Running Bash(Build the docs) 4s in Draft the release notes" */
  const c = s.state.command;
  if (c && c.agent) return line("k_shell", null, "Running", `${esc(c.obj)} ${live(new Date(c.since).toISOString(), nowish - c.since)}, in the helper ${esc(c.agent)}`, s.state.tone, " cmd");
  if (c) return line("k_shell", runningStep(s.items), "Running", "", s.state.tone, " cmd");
  /* a phase of the turn (tidying up, trying again, no sign of progress) or a waiting message names no step */
  const t = runningStep(s.items), phase = phaseWord(s), extra = phaseText(s);
  if (phase || extra) return line(s.state.mark, null, phase || "Thinking", extra);
  return line(s.state.mark, t, (t && liveWord(t)) || "Thinking", t ? "" : modelText(s.state));
}
/* what Claude does, after "Thinking", while no step of the turn runs (status.ts Phase, R5.5,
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
