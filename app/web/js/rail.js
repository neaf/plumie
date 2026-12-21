/* Rail: the background work panel (requirements R7.1, R7.2): Main conversation, the running forks,
   subagents, shells and monitors as a tree, To review, and Past. Built whole on each render, then only the cards
   that changed are redrawn (patch.js); its cards tween in and out (tween.js). Every row opens its item in the pane: a subagent or fork its transcript, a
   shell or monitor its output (bg-view.js). Claude's background shells and monitors have their card from their
   start; its foreground Bash, the turn's own step, has none (R7.1, 2026-11-26, the user's decision). Your runs
   (runs.js): a card once it is due (3 s, or waiting for input), with who started it by its sign; one
   over sooner gets no card and no Past line. Your run waiting for input (`input`) is quiet: the still shell mark,
   "waiting for input" (R8.2, 2026-12-01). A detached process Claude left running (state.js detachedBg,
   2026-11-30) is a command card from when it is found. */
import { store, cur, view, mounted, nowish, agentsOf, agentById, agentName, bgById, bgAll, agentMs, isClaudeBg, isEmptyChat } from "./state.js";
import { bgState, cardDue, whoHTML, canStop } from "./runs.js";
import { esc, live, took, hhmm, cronWords, still } from "./format.js";
import { patchKids } from "./patch.js";
import { ind, kind, KG, kindKey, kindCount, kindTitle, bgMarkKey, sessionMark } from "./marks.js";
import { lineTweens, graceScan, inGrace } from "./tween.js";
import { rowState } from "./row-state.js";
import { reportReplies } from "./report-replies.js";

export const bgOf = bgAll; // Claude's shells and monitors and foreground Bash steps, your `!` runs (state.js); the steps get no card
export { bgState };
const whoOf = b => b.own ? "you" : "claude";
/* a run with a card now or once (its Past line): Claude's background work always, yours once due
   (runs.ts cardAt), never Claude's foreground Bash */
const timed = b => !isClaudeBg(b) && !b.step && b.cardAt !== null && b.cardAt !== undefined;
const carded = b => isClaudeBg(b) || timed(b);
const due = b => isClaudeBg(b) || cardDue(b);
const cronsOf = s => Array.isArray(s.crons) ? s.crons : [];
const hasBackground = s => agentsOf(s).length || cronsOf(s).length || bgOf(s).some(b => carded(b) && (bgState(b) !== "running" || due(b)));
/* a run's card came due since `from` (main.js's tick renders the panel then) */
export const cardsDue = (s, from, to) => bgOf(s).some(b => timed(b) && b.cardAt > from && b.cardAt <= to);
const bgMs = b => (b.end ? new Date(b.end) : (bgState(b) === "timed out" ? new Date(new Date(b.start).getTime() + b.timeout) : nowish)) - new Date(b.start);
/* every subagent, shell and monitor the panels show, with whether it runs, for the finish grace (tween.js) */
export function scanGrace() {
  if (pass) { if (pass.grace) return; pass.grace = true; }
  graceScan([...store.sessions.values()].flatMap(s => [
    ...agentsOf(s).map(a => [s.id + "|" + a.id, !a.finished]),
    ...bgOf(s).map(b => [s.id + "|" + b.toolUseId, bgState(b) === "running"]),
  ]));
}
/* The panel's items for one session (R7.1): every subagent and fork, and each run with a card. `tree` is the Main
   conversation tree, each item with its `kids`: a subagent's own shells, monitors and subagents (2026-11-27) under it,
   the main thread's (or an orphan's) at the top, in the panel's order (forks, subagents, shells, monitors, then oldest
   first). One that just finished stays in it for its grace; a run shows once its card is due. A subagent waiting on its
   own background work runs: it stays with the still kind mark, its shells under it (docs/Claude Code transcripts.md,
   "A subagent waiting on its own background work"). `past`: the rest, newest first. The sidebar's sub-lines draw this
   same tree (R4.2, 2026-11-27), so the two can't drift apart. The session's scheduled tasks come last, one still line
   each with its schedule in words, for as long as its process has them (2026-11-30): they run nothing until they fire,
   and a fired one's turn is the main conversation's. */
const KIND_ORDER = { fork: 0, sub: 1, shell: 2, mon: 3 };
/* One render pass (main.js) scans each session's items once: the sidebar's row, the panel, the background line and
   the counts all read the same scan, and the finish grace is scanned once. Outside a pass every call scans afresh. */
let pass = null; // { items: Map(session -> its scan), grace: scanned }
export function inPass(draw) { pass = { items: new Map(), grace: false }; try { draw(); } finally { pass = null; } }
function itemsOf(s) {
  if (!pass) return scanItems(s);
  let r = pass.items.get(s); if (!r) pass.items.set(s, r = scanItems(s));
  return r;
}
function scanItems(s) {
  const all = [
    ...agentsOf(s).map(a => ({ key: a.id, agent: a, name: agentName(a), kind: a.fork ? "fork" : (a.type || "subagent"), start: a.start, end: a.finished ? a.end : null, running: !a.finished, waiting: !!a.waiting, failed: false, st: a.stopped ? "stopped" : "done", ms: agentMs(a) })),
    ...bgOf(s).filter(carded).map(b => { const st = bgState(b); return { key: b.toolUseId, bg: b, name: b.own ? b.command : b.description || b.command, kind: b.kind, start: b.start,
      end: st === "running" ? null : (b.end || new Date(new Date(b.start).getTime() + (b.timeout || 0)).toISOString()), running: st === "running", failed: st === "failed", st, ms: bgMs(b),
      who: whoOf(b), waits: st === "running" && !!b.waiting && !b.own, input: st === "running" && !!b.waiting && !!b.own, due: due(b), detached: !!b.detached }; })
  ];
  for (const x of all) x.shown = x.bg ? (x.running ? x.due : inGrace(s.id, x.key)) : x.running || inGrace(s.id, x.key);
  const past = all.filter(x => !x.shown && !(x.bg && x.running)).sort((p, q) => new Date(q.end) - new Date(p.end));
  const running = all.filter(x => x.shown).sort((p, q) => (KIND_ORDER[kindKey(p)] - KIND_ORDER[kindKey(q)]) || (new Date(p.start) - new Date(q.start)));
  const up = x => x.bg ? x.bg.agentId : x.agent ? x.agent.parent : null;
  const parentOf = x => up(x) && running.some(y => y.agent && y.agent.id === up(x)) ? up(x) : null;
  for (const x of running) x.kids = x.agent ? running.filter(y => parentOf(y) === x.agent.id) : [];
  const crons = cronsOf(s).map(c => ({ key: "cron:" + c.id, cron: c, name: String(c.prompt || "").split("\n")[0], when: cronWords(c.schedule, c.recurring !== false), running: false, shown: true, kids: [] }));
  return { tree: [...running.filter(x => !parentOf(x)), ...crons], past };
}
/* the word after a card's name: its kind, "command left running" for a process Claude left running past its Bash
   call (2026-11-30) */
const kindWord = x => x.detached ? `${KG.shell[0]} left running` : KG[kindKey(x)][0];
/* a Past line's tooltip, the same word: "Monitor" */
const capWord = x => x.detached ? "Command left running" : kindTitle(kindKey(x));
/* the Main conversation tree of a session (the sidebar's sub-lines, R4.2) */
export const mainTree = s => itemsOf(s).tree;
/* a scheduled task's line: the clock, its prompt's first line, "scheduled" and its schedule in words. No timer and
   nothing to open: it is a plan, not work (2026-11-30) */
const cronHTML = x => `<div class="kid" data-line="${esc(x.key)}"><i class="tg"></i><div class="card kc-cron sched" title="${esc(x.cron.schedule)}">${ind("s_cron")}<span class="n">${esc(x.name)}</span><span class="m"><span class="kw">scheduled</span>, ${esc(x.when)}</span><span class="d"></span></div></div>`;
/* Past draws its newest PAST lines (2026-11-30): the panel is rebuilt on each change, and a long day's Past grew
   without end. The one on screen stays, however old; an older one opens from its step in the transcript, and the
   count says how many there are. */
const PAST = 50;
const pastShown = (list, A, B) => list.length <= PAST ? list
  : list.filter((x, i) => i < PAST || (A && x.agent && x.agent.id === A.id) || (B && x.bg && x.bg.toolUseId === B.toolUseId));
/* No Stop row (author, 2026-11-24): it moved the panel when switching subagents. Instead a run that can be
   stopped (runs.js canStop) has Stop on its own card, always drawn, beside its time (Plumie P3.9); a press on it
   stops the run and doesn't open it. A subagent has none: Plumie has no way to stop one on its own. */
const stopHTML = (s, x) => x.bg && x.running && canStop(s, x.bg) ? `<button class="btn kstop" type="button" data-stop-bg="${esc(x.key)}" title="Stop it">Stop</button>` : "";
/* the Main chat line's mark and word, the row's (row-state.js): a finished turn with no row word (P8.2, decision 27)
   shows the row's still mark and no word, only the queued count if there is one; an empty chat reads New chat */
const mainMark = s => rowState(s).mark ? ind(rowState(s).mark) : sessionMark(s);
const mainWord = s => [rowState(s).word || (isEmptyChat(s) ? "New chat" : ""), s.state.detail?.queued ? `${s.state.detail.queued} queued` : ""].filter(Boolean).join(", ");
/* a "Reports to read" card's second line after "helper finished 14:32" (P3.20, decision 55): where Claude is with the
   report, the turning mark while it reads; nothing when the report isn't among the items on the page */
const claudeOn = r => !r ? "" : `, <span class="rw">${r.state === "reading" ? `${ind("work")}Claude is reading it`
  : r.state === "replied" ? `Claude replied ${hhmm(r.ts)}` : "Claude didn't reply"}</span>`;
/* A: the subagent shown, B: the shell or monitor shown (R7.2: each opens in the pane, no card expands) */
export function railHTML(s, A, B = null) { // exported for the escape test
  if (!hasBackground(s)) return "";
  scanGrace();
  const { tree: now, past } = itemsOf(s);
  const nameOfAgent = id => (a => a ? agentName(a) : "a helper")(agentsOf(s).find(a => a.id === id));
  /* the cards follow Claude's reply to each report (report-replies.js), from the main conversation's items on the page */
  const replies = past.some(x => bgMarkKey(x) === "review") ? reportReplies(s.items, s.state.light === "green") : null;
  const attrs = x => x.agent ? `data-agent="${esc(x.agent.id)}" aria-current="${!!(A && A.id === x.agent.id)}"` : `data-bg="${esc(x.key)}" aria-current="${!!(B && B.toolUseId === x.key)}"`;
  return `<aside class="rail panel" aria-label="Background work" data-sid="${esc(s.id)}">
    <div class="now">
      <button class="main-row" data-back-main data-state="${s.state.light}" aria-current="${!A && !B}">${mainMark(s)}<b>Main chat</b><span class="m">${(n => n ? `${n} running in the background` : "Nothing running in the background")(now.filter(x => x.running && (!x.bg || isClaudeBg(x.bg))).length)}</span><span class="w">${esc(mainWord(s))}</span></button>
      ${(function kids(xs) { return xs.length ? `<div class="kids">${xs.map(x => { if (x.cron) return cronHTML(x); const ks = x.kids, stop = stopHTML(s, x); return `<div class="kid${ks.length ? " parent" : ""}" data-line="${esc(x.key)}"><i class="tg"></i><button class="card kc-${kindKey(x)}${x.running ? "" : " ended"}${x.waiting ? " waiting" : ""}${x.waits ? " waits" : ""}${x.input ? " input" : ""}${stop ? " has-stop" : ""}" ${attrs(x)}>${x.waits ? ind("pause") : x.waiting || x.input ? ind("s_" + kindKey(x)) : x.running ? ind(bgMarkKey(x)) : `<span class="pm">${ind(bgMarkKey(x))}${ind("s_" + kindKey(x))}</span>`}<span class="n">${whoHTML(x.who)}${esc(x.name)}</span><span class="m"><span class="kw">${esc(kindWord(x))}</span>, ${x.waits ? "waits for input" : x.input ? "waiting for input" : `started ${x.who === "you" ? "by you " : ""}${hhmm(x.start)}`}${x.waiting ? ", waiting on its background work" : ""}${x.agent && x.agent.noReport ? ", ended without a report" : ""}</span><span class="d">${x.running ? live(x.start, x.ms) : took(x.ms)}</span></button>${stop}${kids(ks)}</div>`; }).join("")}</div>` : ""; })(now)}
    </div>
    ${(rv => rv.length ? `<div class="review"><h3>Reports to read <span class="cnt">${rv.length}</span></h3>
      ${rv.map(x => (r => `<div class="rv"${r?.state === "replied" ? ` data-reply="${esc(r.id)}"` : ""}><button class="rv-open" ${attrs(x)}>${ind("review")}<span class="n">${esc(x.name.replace(/^for review:\s*/i, ""))}</span><span class="m">${kind(kindKey(x))} finished ${hhmm(x.end)}${claudeOn(r)}</span></button>
        <button class="btn quiet rv-done" data-reviewed="${esc(x.agent.id)}">Got it</button></div>`)(replies?.of.get(`report:${x.agent.id}`))).join("")}</div>` : "")(past.filter(x => bgMarkKey(x) === "review"))}
    <div class="past" id="past">
      ${past.length ? `<h3>Past <span class="cnt">${past.length}</span></h3>` : ""}
      ${pastShown(past.filter(x => bgMarkKey(x) !== "review"), A, B).map(x => `<button class="pr ${x.failed ? "failed" : ""}" ${attrs(x)} title="${esc(capWord(x))}"><span class="pm">${ind(bgMarkKey(x))}${ind("s_" + kindKey(x))}</span><span class="n">${whoHTML(x.who)}${esc(x.name)}${x.st === "timed out" ? ` <span class="k">timed out</span>` : x.detached ? ` <span class="k">left running, ${x.st === "killed" ? "stopped" : "ended"}</span>` : x.failed ? ` <span class="k">failed</span>` : x.bg && x.bg.leftover ? ` <span class="k">left over</span>` : x.agent && x.agent.noReport ? ` <span class="k">ended without a report</span>` : ""}${x.bg && x.bg.agentId ? ` <span class="in">in ${esc(nameOfAgent(x.bg.agentId))}</span>` : ""}</span><span class="d">${took(x.ms)}</span></button>`).join("")}
    </div>
  </aside>`;
}
/* running items coming into and leaving the tree tween like the sidebar's sub-lines (tween.js); each child holds
   its own guide, so the guides follow its height on every frame */
const railTw = lineTweens({
  sel: ".kid", groups: el => new Map([[el.dataset.sid, el]]), id: "rail-line", cls: { tw: "tw", gone: "gone" },
  box: (n, h) => ({ open: { height: h, paddingTop: "5.5px" }, shut: { height: "0px", paddingTop: "0px" } }),
  fade: n => [...n.children].filter(c => !c.classList.contains("tg")),
  place: (g, n, after, parent, find) => {
    if (after) { after.after(n); return; }
    const host = parent ? find(parent) : g.querySelector(".now"); if (!host) return;
    let ks = host.querySelector(":scope > .kids");
    if (!ks) { ks = document.createElement("div"); ks.className = "kids"; host.append(ks); }
    ks.prepend(n);
  },
});

/* The chat's background line (Plumie P3.9, the chat storyboard's scenario 4): one line between the log and the box,
   while something runs or a scheduled task is set up, "2 helpers, 1 command and 1 monitor running, 1 scheduled task"
   ("2 helpers working" alone), with each kind's mark (the running ones move, the task's clock is still), the words and
   marks by kind from marks.js (KG, decision 42). Its "Hide" puts the panel above away and
   "Show" brings it back, for every chat until the page reloads; the panel holds the list (each item opens its steps
   or output, with Stop on a command), what ended, and the reports to read. The sidebar's sub-lines (R4.2, P8.10) name each item under its row. */
let railOff = false;
/* what runs or is set up in the background, by kind (a fork counts as a helper), counted once for this line and for
   Close chat's note (chat-head.js): { sub, shell, mon, cron } */
export function bgCounts(s) {
  const all = [], walk = xs => xs.forEach(x => { all.push(x); walk(x.kids || []); });
  walk(itemsOf(s).tree);
  const n = { sub: 0, shell: 0, mon: 0, cron: 0 };
  for (const x of all) if (x.cron) n.cron++; else if (x.running) n[kindKey(x) === "fork" ? "sub" : kindKey(x)]++;
  return n;
}
/* the running kinds in words, in the panel's order: ["2 helpers", "1 command", "1 monitor"] */
export const runningWords = n => ["sub", "shell", "mon"].filter(k => n[k]).map(k => kindCount(k, n[k]));
const andList = xs => xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0];
export function bgLineHTML(s) {
  const n = bgCounts(s), run = runningWords(n);
  if (!run.length && !n.cron) return "";
  const words = [...(run.length ? [`${andList(run)} ${run.length === 1 && n.sub ? "working" : "running"}`] : []), ...(n.cron ? [kindCount("cron", n.cron)] : [])];
  const marks = ["sub", "shell", "mon"].filter(k => n[k]).map(k => ind("k_" + k)).join("") + (n.cron ? ind("s_cron") : "");
  return `<div class="bgline" role="status"><span class="marks" aria-hidden="true">${marks}</span><span class="txt">${esc(words.join(", "))}</span>`
    + `<button class="btn sm quiet" type="button" data-bgline aria-expanded="${!railOff}" title="${railOff ? "Show the list of what runs in the background" : "Hide the list of what runs in the background"}">${railOff ? "Show" : "Hide"}</button></div>`;
}
function renderBgLine(s) {
  const slot = document.getElementById("bgline"); if (!slot) return;
  const html = view ? "" : bgLineHTML(s);
  if (slot.dataset.html === html) return; // the same line keeps its marks moving
  /* the line coming or going changes the log's height: a log at its end stays there */
  const log = document.getElementById("log"), atEnd = !!log && log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  slot.innerHTML = html; slot.dataset.html = html;
  if (log && atEnd) log.scrollTop = log.scrollHeight;
}
document.addEventListener("click", e => { if (!e.target.closest?.("[data-bgline]")) return; railOff = !railOff; renderRail(); });

export function renderRail() {
  const s = cur(), conv = document.getElementById("conv"); if (!s || !mounted) return;
  renderBgLine(s);
  const A = view && agentById(s, view), B = view && !A ? bgById(s, view) : null;
  const shown = hasBackground(s) && !(railOff && !view);
  const old = conv.querySelector(".rail"), html = shown ? railHTML(s, A, B) : "", sig = still(html);
  if (old && old._sig === sig) return; // the same panel keeps its marks moving and its hover
  const before = old ? railTw.snap(old) : new Map();
  /* the panel coming or going changes the log's width: a log at its end stays there (a run's card comes 3 s in);
     read only when the panel comes or goes: the read lays out the log, which a long one's render just changed */
  const log = document.getElementById("log"), was = conv.classList.contains("no-rail"), atEnd = !!log && was === shown && log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  if (old && html) { // only the cards that changed (patch.js)
    const tpl = document.createElement("template"); tpl.innerHTML = html.trim();
    const fresh = tpl.content.firstElementChild;
    for (const a of [...old.attributes]) if (!fresh.hasAttribute(a.name)) old.removeAttribute(a.name);
    for (const a of [...fresh.attributes]) if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
    patchKids(old, fresh, KEEP);
  } else if (old) old.remove(); else if (html) conv.insertAdjacentHTML("beforeend", html);
  conv.classList.toggle("no-rail", !shown);
  if (log && atEnd && was !== conv.classList.contains("no-rail")) log.scrollTop = log.scrollHeight;
  const rail = conv.querySelector(".rail"); if (rail) { rail._sig = sig; railTw.run(rail, before); } // its children tween in and out
}
/* classes a tween puts on the panel's lines (tween.js): a redraw keeps them */
const KEEP = new Set(["tw"]);
