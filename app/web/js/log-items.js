/* The log's blocks from a conversation's items, as the Claude Code CLI shows a conversation: prompts, Claude's text,
   runs of steps, helper waves and reports, files changed, the turn's "Worked for" line, `!` commands, messages
   from other chats, and your messages held, sent or queued. Each builder takes what it shows as arguments and
   returns [key, html] blocks (keys: log-keys.js) for transcript.js to patch; nothing here keeps state. */
import { current, view, waitingOf, queuedOf, agentById, agentName, agentMs, ownBg, nowish, folderName } from "./state.js";
import { esc, markAt, took, hhmm, day, live } from "./format.js";
import { md } from "./md.js";
import { ind } from "./marks.js";
import { bgOf, bgState } from "./rail.js";
import { ownRowHTML, ownRun } from "./runs.js";
import { thumbsHTML } from "./images.js";
import { filesHTML } from "./made-files.js";
import { inDock, answeredLocal, doneHTML, permLineHTML, doneOfAsk, doneOfPlan, doneOfStep } from "./card.js";
import { canSendNow } from "./composer.js";
import { connLines } from "./trouble.js"; // plain errors (P1.3, P7.2): lines in the log
import { reportReplies } from "./report-replies.js";
import { netPatches } from "./diff.js";
import { REPLY, fgMark, isAgent, toolsHTML, peerChat, chatLink, agentByTool, liveName } from "./log-steps.js";
import { key, QUEUE } from "./log-keys.js";

/* a message from another Claude session: "Message from <name>" on a quiet card, the name a link when Plumie has that
   chat, and the message under it as a reply is drawn. The CLI's envelope and its paragraph for Claude never reach
   the page (claude-jsonl.ts peerOf) */
function peerHTML(it) {
  const name = it.from || "another session", s = peerChat(it.from, it.fromSession);
  return `<div class="ln peer${it.queued ? " mid" : ""}"><span class="g"${markAt(it.ts)}>${ind("s_peer")}</span><div class="peer-card"><div class="peer-head">Message from ${chatLink(name, s)}</div><div class="md">${md(it.text || "", REPLY)}</div></div></div>`;
}

/* ---------- helpers ---------- */
function waveHTML(tools, s, onLive) {
  const rows = tools.map(t => ({ t, a: agentByTool(s, t.toolUseId) }));
  // A helper whose turn ended but whose own background shell or monitor still runs isn't done: it
  // resumes when that work reports, so it reads as running.
  const busy = a => a && (!a.finished || bgOf(s).some(b => b.agentId === a.id && bgState(b) === "running"));
  // motion means it is doing something itself: one waiting on its own background work is still
  const markOf = a => !a ? "done" : busy(a) && !a.waiting ? (a.fork ? "k_fork" : "k_sub") : a.review && !busy(a) ? "review" : (a.fork ? "s_fork" : "s_sub");
  // in a wave the name carries the foreground mark (R9); a single line carries it on the whole line
  const nameOf = (t, a, mark = fgMark(t, onLive)) => a ? `<button class="alink"${mark} data-agent="${esc(a.id)}" data-item="${esc(t.id)}" title="Show this helper's steps">${esc(agentName(a))}</button>` : `<span${mark} data-item="${esc(t.id)}">${esc(t.obj)}</span>`;
  const time = a => a ? (busy(a) ? live(a.start, a.finished ? nowish - new Date(a.start) : agentMs(a)) : took(agentMs(a))) : "";
  if (rows.length === 1) {
    const { t, a } = rows[0];
    return `<div class="ln agent one"${fgMark(t, onLive)}><span class="g"${markAt(t.ts)}>${ind(markOf(a))}</span><div>${nameOf(t, a, "")} <span class="adur">${time(a)}</span></div></div>`;
  }
  // No duration bars: each row is its mark, its name and its time.
  const t0 = Math.min(...rows.map(r => r.a?.start ? +new Date(r.a.start) : Infinity));
  const parallel = rows.every(r => r.a) && Math.max(...rows.map(r => +new Date(r.a.start))) - t0 < 120000;
  return `<div class="ln agent wave"><span class="g"></span><div><span class="name">${rows.length} helpers${parallel ? " at once" : ""}</span>
    <div class="wgrid">${rows.map(({ t, a }) => {
      return `${ind(markOf(a))}${nameOf(t, a)}<span class="adur">${time(a)}</span>`;
    }).join("")}</div></div></div>`;
}
/* the quiet line over Claude's reply to one or more helpers' reports (P3.20): "On the report from <helper>", "On the
   reports from <a> and <b>"; each name goes to its report, which stays folded where it landed */
function aboutHTML(reports, s) {
  const names = reports.map(r => (a => `<button class="alink" data-to-report="${esc(r.id)}">${esc(a ? agentName(a) : "a helper")}</button>`)(s && agentById(s, r.agent)));
  return `<div class="about">On the report${names.length > 1 ? "s" : ""} from ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]}</div>`;
}

/* ---------- the turns ----------
   The log as keyed blocks: [key, html], one root element each. Keys come from item ids, so renderLog can keep the
   blocks that didn't change and replace the ones that did. s: the session; onLive: the step the live line names. */
export function itemsHTML(items, sessionBusy, s, onLive = null) {
  const out = []; let run = []; let turnStart = null; let turnKey = null; let turnMs = null; let lastTs = null; let lastDay = null; let turnPatches = []; let waiting = false;
  /* title changes wait for the next block: one between turns goes after the turn's "Worked for" line */
  let titles = [];
  const putTitles = () => { out.push(...titles); titles = []; };
  const flush = () => {
    if (!run.length) return;
    const agents = run.filter(isAgent), other = run.filter(t => !isAgent(t));
    if (other.length) out.push([key.run(other[0].id), toolsHTML(other, onLive)], ...(view ? [] : connLines(s, other))); // a connection that failed at a step (P7.2)
    if (agents.length) out.push([key.wave(agents[0].id), waveHTML(agents, s, onLive)]);
    run = [];
  };
  const flushFiles = () => {
    flush();
    const patches = netPatches(turnPatches), more = turnPatches.reduce((n, t) => n + (+t.moreFiles || 0), 0);
    if (patches.length || more) { const id = turnPatches[0].id; out.push([key.files(id), filesHTML(patches, id, more, lastTs, s)]); }
    turnPatches = [];
  };
  const endTurn = () => { flushFiles(); if (turnStart && lastTs && (turnMs || new Date(lastTs) > new Date(turnStart))) out.push([key.done(turnKey), `<div class="ln doneln"><span class="g"${markAt(lastTs)}>${ind("s_agent")}</span><div>Worked for ${took(turnMs || new Date(lastTs) - new Date(turnStart))}, done ${hhmm(lastTs)}</div></div>`]); };
  /* A block that opens a turn: [its key, its html], under the turn's key `id`. `mid`: a message the running turn took
     in from its queue (R5.5): the turn goes on through it, so no "Worked for" line before it */
  const prompt = (block, ts, id, mid = false) => {
    flush(); if (!mid) endTurn(); putTitles();
    if (ts && day(ts) !== lastDay) { out.push([key.day(id), `<div class="done">${day(ts)}</div>`]); lastDay = day(ts); }
    out.push(block);
    if (!mid) { turnStart = ts; turnKey = id; turnMs = null; }
  };
  /* An answered card is your turn, where your answer lands: the card itself, read-only, from what this page sent
     (card.js answeredLocal) or from the records. A plan answered on its card shows there, not as Claude's reply too. */
  const card = (it, html) => { const k = key.ans(it.id); prompt([k, html], it.ts, k); lastTs = it.ts; };
  /* an answered permission: one quiet line in Claude's turn, not your turn's card; one key live and from the records,
     so the line stays the same block when its step comes */
  const permLine = (id, d, ts) => { flush(); out.push([key.perm(id), permLineHTML(d, ts)]); };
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
    if (it.k === "tool" && it.name === "ExitPlanMode" && it.state === "running" && !sessionBusy) { flush(); out.push([key.na(it.id), notAnswered(it.ts)]); continue; }
    if (it.k === "tool") { run.push(it); if (it.patch || it.patches) turnPatches.push(it); if (it.ts) lastTs = it.ts; continue; }
    /* the resumed line, a scheduled task and a queued message from another chat open Claude's turn under the `bang:`
       key, so the line above what you hadn't seen (ui-state.js) passes them as it passes your messages */
    /* an older version of Plumie resumed a turn the credentials failed (R8.2; only old transcripts hold it): a quiet
       line, not your band, that opens Claude's turn */
    if (it.k === "resumed") { prompt([key.bang(it.id), `<div class="done retitle resumed">Resumed after the credential refresh</div>`], it.ts, it.id); turnMs = it.workedMs || null; lastTs = it.ts; continue; }
    /* a scheduled task fired: its prompt opens Claude's turn, as the task's line with the clock mark, not your band */
    if (it.k === "sched") { prompt([key.bang(it.id), `<div class="ln sched"><span class="g"${markAt(it.ts)}>${ind("s_cron")}</span><div><span class="name">Scheduled task</span><div class="md">${md(it.text || "")}</div></div></div>`], it.ts, it.id); turnMs = it.workedMs || null; lastTs = it.ts; continue; }
    /* a message from another Claude session: it opens Claude's turn as your prompt does, as that session's message on
       a quiet card, not your band; a running turn that took it in goes on through it */
    if (it.k === "peer") { const mid = !!it.queued && !!turnStart && !turnMs; prompt([it.queued ? key.bang(it.id) : key.peer(it.id), peerHTML(it)], it.ts, it.id, mid); turnMs = it.workedMs || (mid ? turnMs : null); lastTs = it.ts; continue; }
    if (it.k === "you") { const mid = !!it.queued && !!turnStart && !turnMs; prompt([key.you(it.id), it.setting ? settingBand(it.text || "", it.ts) : band(youBody(it, view), it.ts)], it.ts, it.id, mid); turnMs = it.workedMs || (mid ? turnMs : null); lastTs = it.ts; continue; }
    /* a bash-mode command: on your prompt's band. Plumie's end of one starts Claude's turn (R5.13), so its row is that
       turn's start; one a running turn took in from its queue (or that runs during a turn) is `mid`, as a queued
       message is: the turn goes on through it */
    if (it.k === "bang") {
      /* the run Plumie shows until its records land (placeBangs put it where it started); one you sent to the
         background draws from the panel's list, its last lines in `tail` */
      const b = it.live && (it.bgRun || s?.bang);
      if (b) {
        const mid = !!sessionBusy && !!turnStart && !turnMs, t = it.bgRun ? b.tail || { out: "", err: "", cut: false } : b;
        prompt([key.bang(it.id), bangHTML(s, b.id, b.cmd, { out: t.out, err: t.err, cut: t.cut, exit: b.exit }, b, !!ownOf(s, b.id), it.ts)], it.ts, it.id, mid);
        lastTs = it.ts; continue;
      }
      if (!it.sh && (bangLiveOf(s)?.id === it.id || bgLiveOf(s).some(r => r.id === it.id))) continue; // its output isn't in yet: the live run shows it
      const mid = !!it.queued && !!turnStart && !turnMs;
      prompt([key.bang(it.id), bangHTML(s, it.id, it.cmd || "", it.sh, null, !!ownOf(s, it.id), it.ts)], it.ts, it.id, mid);
      turnMs = it.workedMs || (mid ? turnMs : null); lastTs = it.ts; continue;
    }
    /* the shown title changed: a quiet line in place, like a day separator */
    if (it.k === "title") { titles.push([it.id, `<div class="done retitle">Retitled “<span class="t">${esc(it.title)}</span>”${it.by === "you" ? " by you" : ""}</div>`]); continue; }
    if (titles.length && it.k !== "you" && !(it.k === "tool" && it.answer)) { flush(); putTitles(); }
    flush();
    /* it continued in another folder (R3.11): a quiet line in place, as a title change */
    if (it.k === "moved") { out.push([it.id, `<div class="done retitle moved">Continued in <span class="t">${esc(folderName(it.cwd) || "another folder")}</span></div>`]); continue; }
    /* a helper's "waiting on its own background work" notifications: one quiet line with a count, and Claude's
       text-only replies to the repeats folded into it */
    if (it.k === "waitnote") { const a = s && agentById(s, it.agent); out.push([it.id, `<div class="done retitle waitnote">${a ? esc(agentName(a)) : "A helper"} is waiting on its own background work${it.n > 1 ? `, ${it.n} times, last at ${hhmm(it.last)}` : ""}</div>`]); continue; }
    /* a turn set aside for your messages (R9.8): its live line, as it was, still and struck through */
    if (it.k === "aside") { out.push([it.id, asideHTML(it, s, items)]); continue; }
    if (it.k === "claude") out.push([it.id, `<div class="ln claude${it.aside ? " aside" : ""}"><span class="g"${markAt(it.ts)}>●</span>${(rs => rs ? `<div>${aboutHTML(rs, s)}<div class="md">${md(it.text, REPLY)}</div></div>` : `<div class="md">${md(it.text, REPLY)}</div>`)(replies.reports.get(it.id))}</div>`]);
    else if (it.k === "report") {
      const a = s && agentById(s, it.agent);
      out.push([it.id, `<div class="ln agent"><span class="g"${markAt(it.ts)}>${a ? ind(a.review ? "review" : a.fork ? "s_fork" : "s_sub") : "●"}</span><details class="fold"><summary><span class="name">Report from ${a ? esc(agentName(a)) : "a helper"}</span>${a ? ` <span class="dim">${took(agentMs(a))}</span>` : ""} <span class="hint">(click to read)</span></summary><div class="body md quote">${md(it.text, REPLY)}</div>${a ? `<p><button class="alink" data-agent="${esc(a.id)}">Show its steps</button></p>` : ""}</details></div>`]);
    } else if (it.k === "ask" && ((it.state === "pending" && (it.request || sessionBusy) && !answeredLocal(it.id)) || inDock(it.id))) {
      flushFiles();
      out.push([key.wait(it.id), `<div class="ln waitln"><span class="g"${markAt(it.ts)}>${ind("pause")}</span><div><b>Waiting for you:</b> <span class="dim">${esc(it.wait || `${(it.qs || []).length === 1 ? "a question" : `${(it.qs || []).length} questions`} from Claude`)}</span></div></div>`]);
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
const notAnswered = ts => `<div class="ln"><span class="g dim"${markAt(ts)}>○</span><div class="dim">Not answered (Plumie quit)</div></div>`;

/* ---------- bash mode (R5.13): a `!` command, as the CLI shows it ----------
   The command on the prompt band with `!` for `❯`, then the run row's preview under it (runs.js): its last 3 lines
   and its state line. The same for a command run from Plumie (while it runs and until its records land: the
   session's `bang`) or recorded by the CLI. A click on the row opens its shell view (bg-view.js), the only place
   for its whole output, its input and its stop. `opens`: a run the session lists (state.js ownBg); one the CLI
   recorded has its row only. */
function bangHTML(s, id, cmd, sh, run, opens = false, ts = null) {
  const meta = run || (s?.bangs || []).find(r => r.id === id || r.landed === id) || null;
  return ownRowHTML(ownRun(cmd, meta, sh || (run ? null : { out: "", err: "", cut: false, exit: null })), { open: opens ? (run?.id || meta?.id || id) : null, attrs: ` data-bang="${esc(id)}" data-item="${esc(id)}"`, at: ts });
}
/* the panel's run for a bash item: by the run's id, or the item it landed as */
const ownOf = (s, id) => s ? ownBg(s).find(b => b.toolUseId === id || b.landed === id) : null;
/* The line an interrupt set aside (R9.8): the still mark, "Thinking" and the step it named then, struck through, and
   why. Not a running mark: it doesn't move. */
function asideHTML(it, s, items) {
  const t = it.step ? items.find(x => x.k === "tool" && x.id === it.step) : null;
  return `<div class="ln asideln"><span class="g"${markAt(it.ts)}>${ind("s_agent")}</span><div><s><b>Thinking</b>${t ? ` ${liveName(s, t).join("")}` : ""}</s> <span class="why">set aside for your messages</span></div></div>`;
}
/* the reply an aside cut short goes above it, greyed with it, though its partial record lands after */
export function placeAsides(items) {
  if (!items.some(i => i.k === "aside")) return items;
  const list = items.slice();
  for (const a of items.filter(i => i.k === "aside")) {
    const last = list.findLastIndex(i => i.k === "claude" && i.aside === a.id), at = list.indexOf(a);
    if (last > at) { list.splice(at, 1); list.splice(last, 0, a); }
  }
  return list;
}
/* Your `!` runs stay where they ran, in time order (R5.13): the live one (an item `live`), and one whose records
   landed after messages sent while it ran, go before the first item stamped after its start. */
export function placeBangs(items, s) {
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
/* the commands you sent to the background whose records aren't in yet: they keep their row where they ran */
const bgLiveOf = s => (s.bangs || []).filter(r => r.bg != null && r.id !== s.bang?.id && !s.items.some(i => i.id === (r.landed || r.id) && i.k === "bang" && i.sh));

/* ---------- your messages ---------- */
/* messages sent while a card waits: held behind it, sent once you answer */
export const heldHTML = s => (s.held || []).map((t, i) => [key.held(i, t.length), `<div class="prompt"><span class="g">❯</span><div class="md">${md(t)}<p class="dim">Queued until you answer the card above</p></div></div>`]);
/* Your message on the prompt band (R5.5, R5.13), one way for all: a posted prompt item, or a sent one (the outbox)
   until its record lands. Its text, then its images as thumbnails (an outbox message's from the backend,
   `queued:<id>:<n>`), or a count when the transcript holds none of them. A queued one is the same band with a still
   clock in place of `❯` and lighter text: it waits, it doesn't run. */
const band = (body, ts = null) => `<div class="prompt"><span class="g"${markAt(ts)}>❯</span><div class="md">${body}</div></div>`;
/* a slash command that changes the session, not a message to Claude (R5.5): its own colour and a gear */
const settingBand = (text, ts = null) => `<div class="prompt setting"><span class="g"${markAt(ts)}>⚙</span><div class="md"><code>${esc(text)}</code></div></div>`;
const youBody = (m, agent) => `${m.images && !m.imgs?.length ? `<p class="img">[${m.images} pasted image${m.images > 1 ? "s" : ""}]</p>` : ""}${md(m.text || "")}${thumbsHTML(m.imgs, current, agent, "your message")}`;
/* a message sent while idle shows at once as your normal prompt, until its own record replaces it; a slash command
   that changes the chat (`setting`, the backend's one rule) as its command line, never as a prompt first. Once its
   prompt item is in, that shows instead, above the live line. */
export const sentHTML = s => waitingOf(s).filter(q => q.queued === false).map(q => [key.q(q.id), q.setting ? settingBand(q.text || "") : band(youBody(q, null))]);
/* The queue (R5.5): the messages you sent while the turn runs, oldest first, as one block at the log's end, below
   the live line (what's working began before you sent them), as the CLI shows queued input. The block ends the
   transcript and scrolls with it, not pinned. A message Claude takes leaves the block and lands above the live line
   as your band, on Claude's side of it: the band and the line swap places, and nothing else moves. The one Send now
   (P3.5) shows while Claude can take them at once: a button alone, no words. It goes with the latest band, right
   above the box where you just typed, in one block with that band (.q-last) so its middle stays on the band's
   bottom edge whatever the bands' heights, out of the layout. */
const queueHead = s => canSendNow(s) ? `<button class="btn q-now" type="button" data-send-now title="Send the waiting messages now; Claude reads them next">Send now</button>` : "";
/* a queued slash command that changes the chat keeps its command line's look, with the still clock: it waits too */
const queuedBand = m => m.setting
  ? `<div class="prompt setting qc" data-key="${esc(key.q(m.id))}"><span class="g">${ind("waiting")}</span><div class="md"><code>${esc(m.text || "")}</code></div></div>`
  : `<div class="prompt qc" data-key="${esc(key.q(m.id))}"><span class="g">${ind("waiting")}</span><div class="md">${youBody(m, null)}</div></div>`;
export const queuedHTML = s => { const q = queuedOf(s); return q.length ? [[QUEUE, `<div class="qpin">${q.slice(0, -1).map(queuedBand).join("")}<div class="q-last">${queueHead(s)}${queuedBand(q[q.length - 1])}</div></div>`]] : []; };
