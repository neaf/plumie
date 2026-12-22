/* Card: the needs-you card for Claude's asks (Plumie P4, prototype/plumie/asks-storyboard.html). It renders the
   oldest pending request of the chat (`pending` from the server), turned into the ask shape the card reads, above
   the message box. Every choice is a labelled button in the footer or a clickable row; the card's text fields are
   its only typing, and what a field holds is kept as it is typed, with no save step (P4.2).
   - Questions one at a time, the others as lines with their answer; Back and Next move, a pick never jumps (P4.3).
   - A permission: Plumie's own sentence, then Claude's reason; three equal buttons that act on one click (P4.4).
   - A plan: rendered in the card, scrolling inside it with a scroll bar always drawn (P4.5).
   - Another app's ask: read-only (P4.6). A send that fails keeps every pick (P4.10, P4.11). */
import { view, cur, mounted, agentById, bgById, requestsOf, folderName, perChat, rekeyIn, dropIn } from "./state.js";
import { serverOf } from "./log-steps.js";
import { copyWhatHappened, HINT } from "./diag-copy.js";
import { act } from "./connection.js";
import { esc, age, still, hhmm, markAt } from "./format.js";
import { md, parseAnswers, parseNotes } from "./md.js";
import { ind } from "./marks.js";
import * as ui from "./ui-state.js";
import { signedOut } from "./trouble.js";
import { rulesCardHTML, rulesLineHTML, wireRules, onRulesChange } from "./rules.js";

/* ask key "<sid>:<request id>" -> the card's state, kept with the UI state (ui-state.js), so a half-answered card
   comes back after a reload:
   { qi: the open question, picks: {qi: [labels]}, other: {qi: "Something else…" picked}, own: {qi: its text},
     notes: {qi: text}, noteOpen: {qi: true}, field: null | "deny" | "changes", text: that field's text,
     details: Details open, focus: the id of the card's field that has the focus } */
export const qstate = {};
ui.useCards(qstate);
const BLANK = () => ({ qi: 0, picks: {}, other: {}, own: {}, notes: {}, noteOpen: {}, field: null, text: "", details: false, focus: null });
/* sends in flight or failed, by ask key: { state: "sending" | "failed" | "stopped", why, at, ask, st, sid, answer }.
   Not kept over a reload. It holds the ask, so the card stays while the answer is on its way and after Claude
   stopped (its request is gone by then). */
const sends = new Map();
/* the sends, the answers sent from here and the cards that had their focus back follow a new id and go with a
   closed chat (state.js perChat); its picks are ui-state.js's */
perChat({
  rekey(from, to) {
    rekeyIn(sends, from, to); rekeyIn(refocused, from, to);
    for (const v of [...sends.values(), ...answeredHere.values()]) if (v.sid === from) v.sid = to;
  },
  drop(sid) {
    dropIn(sends, sid); dropIn(refocused, sid);
    for (const [tid, v] of [...answeredHere]) if (v.sid === sid) answeredHere.delete(tid);
  },
});

/* ---------- Plumie's sentence for a permission (decision 3): a fixed sentence per kind of step ---------- */
const READS = ["Read", "Glob", "Grep", "LS", "NotebookRead"];
const CHANGES = ["Edit", "Write", "MultiEdit", "NotebookEdit"];
const connOf = r => serverOf(r.toolName);
const START_CHAT = /__start_session$/;
/* a step's plain name: "NotebookEdit" -> "Notebook edit", "mcp__notes__create_page" -> "Create page" */
const plainName =t => { const w = String(t || "").replace(/^mcp__.+?__/, "").replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim().toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };
/* a path inside the chat's folder (the request's folder is shown with ~, so its tail is compared) */
const inFolder = (r, p) => { if (!p || !String(p).startsWith("/")) return true; const c = String(r.cwd || "").replace(/^~/, ""); return !c || p === c || p.includes(c + "/"); };
/* the kind of step: its sentence after "<who> wants to", and the short form for the chat's "Waiting for you" line */
function stepKind(r) {
  const t = r.toolName || "", inp = r.input || {};
  /* one of the app's own tools (agent-tools.ts): starting a chat reads as P4.8; another one by its plain name */
  if (r.own) { const w = START_CHAT.test(t) ? "start a new chat to continue this work" : `do a step called “${plainName(t)}”`; return { k: "own", wants: w, short: w }; }
  if (t === "Bash") return { k: "command", wants: "run a command in this chat's folder", short: "run a command" };
  if (READS.includes(t)) { const p = inp.file_path || inp.notebook_path || inp.path; return { k: "read", wants: `read files ${inFolder(r, p) ? "in" : "outside"} this chat's folder`, short: "read files" }; }
  if (CHANGES.includes(t)) { const p = inp.file_path || inp.notebook_path; return { k: "change", wants: `change files ${inFolder(r, p) ? "in" : "outside"} this chat's folder`, short: "change files" }; }
  if (t === "WebSearch") return { k: "web", wants: "search the web", short: "search the web" };
  if (t === "WebFetch") { let host = ""; try { host = new URL(inp.url).host; } catch { /* no host: the sentence goes without it */ } return { k: "web", wants: host ? `open a web page on ${host}` : "open a web page", short: "open a web page" }; }
  const conn = connOf(r);
  if (conn) return { k: "connection", wants: `use the connection “${conn}”: ${plainName(t)}`, short: `use the connection “${conn}”` };
  const name = plainName(t);
  return { k: "other", wants: `do a step called “${name}”`, short: `do a step called “${name}”` };
}
/* the helper a request came from, for the line its answer leaves in the main conversation; "" for Claude's own */
const helperOf = (s, r) => { const A = r?.agentId && s && agentById(s, r.agentId); return A ? `the helper “${A.description}”` : r?.agentId ? "a helper" : ""; };
/* who asks: Claude, or the helper the request came from */
const whoOf = (s, r) => { const A = r.agentId && s && agentById(s, r.agentId); return A ? `The helper “${A.description}”` : r.agentId ? "A helper" : "Claude"; };
/* what "Allow for this chat" remembers, from the CLI's suggestions (shown under Details) */
const RULE_MODES = { acceptEdits: "changing files without asking", default: "asking before each step", plan: "planning before each change", dontAsk: "not asking", bypassPermissions: "not asking at all" };
function ruleWords(rule) {
  const t = rule.toolName || "", c = rule.ruleContent || "";
  if (t === "Bash") return !c ? "every command" : / ?[:]?\*$/.test(c) ? `commands that start with ${c.replace(/ ?:?\*$/, "")}` : `the command ${c}`;
  if (READS.includes(t)) return c ? `reading files in ${c}` : "reading files";
  if (CHANGES.includes(t)) return c ? `changes to files in ${c}` : "changes to files";
  if (t === "WebFetch") return c.startsWith("domain:") ? `web pages on ${c.slice(7)}` : "opening web pages";
  if (t === "WebSearch") return "searching the web";
  const m = /^mcp__(.+?)(?:__(.+))?$/.exec(t);
  if (m) return m[2] ? `“${plainName(m[2])}” in the connection “${m[1]}”` : `the connection “${m[1]}”`;
  return `“${plainName(t)}” steps`;
}
function remembers(r) {
  if (!r.always) return "";
  if (r.own) return `${START_CHAT.test(r.toolName || "") ? "new chats from this chat" : `“${plainName(r.toolName)}” steps`}, until you close this chat`;
  const parts = (r.suggestions || []).flatMap(u => u.type === "addRules" || u.type === "replaceRules" ? (u.behavior === "allow" ? u.rules.map(ruleWords) : [])
    : u.type === "setMode" ? [RULE_MODES[u.mode] || "a different way of asking"] : u.type === "addDirectories" ? [`access to ${u.directories.map(folderName).join(", ")}`] : []);
  const uniq = [...new Set(parts)];
  if (!uniq.length) return "this kind of step, until you close this chat";
  return `${uniq.length > 1 ? uniq.slice(0, -1).join(", ") + " and " + uniq.at(-1) : uniq[0]}, until you close this chat`;
}

/* ---------- pending requests to asks ----------
   request: {id, kind, toolName, toolUseId, agentId, since, input, cwd, description, title,
   decisionReason, defaultToNo, always (null when "Allow for this chat" can't be offered), suggestions, own}.
   own: a call of one of Plumie's own tools (R3.15), worded by the backend (agent-tools.ts): {header, wants, text, once} */
const nQs = n => n === 1 ? "a question" : `${n} questions`;
export function askOf(r) {
  const base = { id: r.id, k: "ask", ts: new Date(r.since).toISOString(), state: "pending", kind: r.kind === "question" ? undefined : r.kind, request: r };
  const inp = r.input || {};
  if (r.kind === "permission") {
    const sk = stepKind(r);
    const cmd = r.own ? r.own.text : inp.command || inp.file_path || inp.notebook_path || inp.url || inp.query || inp.pattern || (Object.keys(inp).length ? JSON.stringify(inp, null, 1).slice(0, 1200) : r.toolName);
    /* Claude's own words for the step (its input's description); the CLI's subtitle for a step Plumie has no sentence for */
    const reason = inp.description || (sk.k === "other" || sk.k === "connection" ? r.description || "" : "");
    return { ...base, cmd, qs: [], perm: { kind: sk.k, wants: sk.wants, reason, ps: r.toolName === "Bash", folder: folderName(r.cwd), why: r.decisionReason || "", remembers: remembers(r), canChat: !!r.always },
      wait: `permission to ${sk.short}, below` };
  }
  if (r.kind === "plan") return { ...base, plan: inp.plan || "", qs: [], wait: "approval of the plan, below" };
  const qs = (inp.questions || []).map(q => ({ q: q.question, header: q.header, multi: !!q.multiSelect, opts: (q.options || []).map(o => [o.label, o.description || ""]) }));
  return { ...base, qs, wait: `${nQs(qs.length)} from Claude, below` };
}
/* The items with the chat's pending requests as asks: a request takes the place of its tool (or the transcript's ask)
   for the same tool use, the others go at the end. A plan waiting on its card shows there, not in the chat too. */
/* an answer on its way keeps its ask in the log as it was, its "Waiting for you" line, until the answer is in: the
   request can go first, and the log then moved under the card still on the dock (2026-12-17) */
export function withPending(items, requests, ext = null, sid = null) {
  const going = [...sends.values()].filter(v => v.sid === sid && v.state === "sending" && v.ask.request && !requests.some(r => r.id === v.ask.id)).map(v => v.ask.request);
  requests = [...unanswered(requests), ...going];
  if (!requests.length && !ext) return items;
  const asks = ext ? [ext] : requests.map(askOf), byTool = new Map(asks.map(a => [a.request.toolUseId, a]));
  const onCard = new Set(asks.filter(a => a.kind === "plan").map(a => `plan:${a.request.toolUseId}`));
  const out = items.filter(it => !onCard.has(it.id)).map(it => (it.k === "ask" && it.state === "pending" || it.k === "tool" && it.state === "running") && byTool.has(it.id) ? byTool.get(it.id) : it);
  for (const a of asks) if (!out.includes(a)) out.push(a);
  return out;
}
export const pendingAsk = s => { const r = unanswered(requestsOf(s))[0]; return r ? askOf(r) : null; };
/* A question or plan another app's Claude asks (R6.8): the server's `ask` fact, sent only while it is why the chat
   needs you and no request of ours waits. Shown read-only: no buttons, rows that don't answer to the pointer. */
export function extAsk(s) {
  const x = s.ask; if (!x || requestsOf(s).length) return null;
  const r = { id: `ext:${x.toolUseId}`, kind: x.kind, toolName: x.kind === "plan" ? "ExitPlanMode" : "AskUserQuestion", toolUseId: x.toolUseId, agentId: x.agentId, since: x.since || s.state.since, input: { plan: x.plan || "" } };
  const a = { ...askOf(r), ext: true };
  if (x.kind !== "plan") a.qs = (x.qs || []).map(q => ({ q: q.q, header: q.header, multi: !!q.multi, opts: q.opts || [] }));
  a.wait = `${x.kind === "plan" ? "approval of the plan" : `${nQs(a.qs.length)} from Claude`}, asked in another app`;
  return a;
}
export const askKey = (s, a) => `${s.id}:${a.id}`;
const stOf = (s, a) => { const st = (qstate[askKey(s, a)] ||= BLANK()); for (const [f, v] of Object.entries(BLANK())) if (st[f] === undefined) st[f] = v; return st; };

/* ---------- answers ---------- */
const REC = /\s*\(recommended\)\s*$/i;
const labelOf = l => l.replace(REC, "");
const answered = (st, qi) => (st.picks[qi] || []).length > 0 || (!!st.other[qi] && !!(st.own[qi] || "").trim());
const allAnswered = (st, a) => a.qs.every((q, qi) => answered(st, qi));
const answerOf = (st, qi) => [...(st.picks[qi] || []).map(labelOf), ...(st.other[qi] && (st.own[qi] || "").trim() ? [st.own[qi].trim()] : [])].join(", ");
/* The answer to the server, which turns it into the canUseTool result (cards.ts): one shape per card.
   What "Something else…" holds goes as one more pick, so it joins a multi-select's picks and keeps its note (the
   backend joins picks with ", " and takes a note only with picks). */
const questionsAnswer = (st, a) => ({ questions: a.qs.map((q, qi) => ({ picks: [...(st.picks[qi] || []), ...(st.other[qi] && (st.own[qi] || "").trim() ? [st.own[qi].trim()] : [])], own: "", note: (st.notes[qi] || "").trim() })) });
/* the backend's label for an answer (cards.ts), in Plumie's words, for your turn in the chat (P4.9) */
function answerWords(label) {
  const l = String(label || "");
  if (l === "Allow once") return "Allowed once";
  if (l === "Allowed for this session") return "Allowed for this chat";
  if (l === "Always allow") return "Always allowed";
  if (l === "Approved") return "Approved the plan";
  if (l === "Denied") return "Not allowed";
  if (l.startsWith("Denied: ")) return `Not allowed: ${l.slice(8)}`;
  return l;
}
/* the answers in words, for the message box after Claude stopped (P4.11); "" when there is nothing to put there */
function answersText(st, a, answer) {
  if (a.kind === "permission") return answer?.choice === "deny" && answer.text ? `Not allowed: ${answer.text}` : "";
  if (a.kind === "plan") return answer?.choice === "changes" ? `Changes: ${answer.text}` : "";
  return a.qs.map((q, qi) => `${q.header || q.q}: ${answerOf(st, qi)}${(st.notes[qi] || "").trim() ? ` (note: ${st.notes[qi].trim()})` : ""}`).join(". ") + ".";
}
function send(s, a, answer) {
  const key = askKey(s, a), st = stOf(s, a), at = Date.now(); // the answer's time: the click, before Claude's next records
  const fail = (state, why) => { sends.set(key, { state, why, at: Date.now(), ask: a, st, sid: s.id, answer }); lastCard = null; renderCard(); };
  if (a.kind === "permission") sendingHook(s.id); // the log holds still from the click (transcript.js)
  sends.set(key, { state: "sending", ask: a, st, sid: s.id, answer });
  const sent = act({ t: "answer", sid: s.id, requestId: a.id, answer }, {
    quiet: true,
    done: (ok, error) => {
      if (ok) {
        /* the card stays (decision 50): the log draws it answered where the answer lands, in the same frame the dock lets it go */
        const tid = a.request?.toolUseId;
        if (tid) answeredHere.set(tid, { sid: s.id, d: doneOfLocal(s, a, st, answer), at });
        sends.delete(key); if (qstate[key] === st) delete qstate[key];
        const was = document.querySelector("#conv .dock-inner > .qa-card.ask")?.getBoundingClientRect() || null;
        answeredHook(s.id, tid, was); renderCard(); return;
      }
      const waits = requestsOf(s).some(r => r.id === a.id);
      fail(waits ? "failed" : "stopped", waits ? (error || "Plumie didn't get an answer from Claude.") : "");
    },
  });
  if (!sent) fail("failed", "Plumie can't reach Claude right now.");
  else renderCard();
}
/* the send whose request went (on its way, or Claude stopped first): its card stays. A failed one whose request
   went reads as stopped: Claude can no longer take it. A read, so the send itself is left as it is. */
function heldOf(s) {
  for (const v of sends.values()) {
    if (v.sid !== s.id || requestsOf(s).some(r => r.id === v.ask.id)) continue;
    return v.state === "failed" ? { ...v, state: "stopped" } : v;
  }
  return null;
}

/* ---------- the card's HTML ---------- */
const btn = (id, label, { primary = false, disabled = false, quiet = false, title = "" } = {}) =>
  `<button class="btn sm${primary ? " primary" : ""}${quiet ? " quiet" : ""}" type="button" id="${id}"${disabled ? " disabled" : ""}${title ? ` title="${esc(title)}"` : ""}>${label}</button>`;
function headHTML(s, { plain = null, why }) {
  const all = requestsOf(s).length;
  return `<div class="nd-head${plain ? " plain" : ""}"><b>${plain ? `${ind("stopped")} ${plain}` : `${ind("pause")} Needs you`}</b><span class="why">${why}</span>${all > 1 && !plain ? `<span class="prog">1 of ${all} asks</span>` : ""}</div>`;
}
const whyOf = (s, a) => `${esc(whoOf(s, a.request))} ${a.kind === "permission" ? "asks for permission" : a.kind === "plan" ? "wrote a plan and waits for your approval" : `asks ${nQs(a.qs.length)}`}${a.ext ? " in another app" : ""}, for ${age(a.request.since)}`;
/* an option row: a round mark picks one, a square mark picks any (P4.3) */
function optRow(q, l, d, oi, on, ro) {
  const tag = ro ? "div" : "button";
  return `<${tag} class="o${on ? " on" : ""}${ro ? " ro" : ""}"${ro ? "" : ` type="button" data-oi="${oi}"`}><span class="${q.multi ? "box" : "radio"}"></span><span class="l">${esc(labelOf(l))}${REC.test(l) ? `<span class="rc-t">Recommended</span>` : ""}</span><span class="d">${esc(d)}</span></${tag}>`;
}
/* one question not on screen: a plain line with its answer or "Not answered" (no button: Back and Next move) */
function lineHTML(st, q, qi) {
  const ok = answered(st, qi), note = (st.notes[qi] || "").trim();
  return `<div class="acc" data-line="${qi}"><span class="am${ok ? " ok" : ""}">${ok ? "✓" : "○"}</span><span class="hd">${esc(q.header || `Question ${qi + 1}`)}</span>${ok
    ? `<span class="ans">${esc(answerOf(st, qi))}${note ? `<span class="nt"> (note: ${esc(note)})</span>` : ""}</span>` : `<span class="miss">Not answered</span>`}</div>`;
}
function questionHTML(st, a, q, qi, ro) {
  const n = a.qs.length, picks = ro ? [] : st.picks[qi] || [], otherOn = !ro && !!st.other[qi];
  const rows = q.opts.map(([l, d], oi) => optRow(q, l, d, oi, picks.includes(l), ro)).join("");
  const other = ro ? "" : `<div class="o other${otherOn ? " on" : ""}" data-other role="button"><span class="pen"></span><span class="l">Something else…</span><span class="d">${otherOn
    ? `<input class="field" id="qa-own" value="${esc(st.own[qi] || "")}" placeholder="Type your answer" aria-label="Something else…" autocomplete="off" spellcheck="false">` : ""}</span></div>`;
  /* "Add a note" (P4.3): one quiet button under the options once something is picked; its field opens there */
  const noteShown = st.noteOpen[qi] || (st.notes[qi] || "").trim();
  const note = ro || !(picks.length || otherOn) ? "" : `<div class="note-row">${noteShown
    ? `<label class="fl" for="qa-note">Note for Claude</label><input class="field" id="qa-note" value="${esc(st.notes[qi] || "")}" autocomplete="off" spellcheck="false">`
    : btn("qa-add-note", "Add a note", { quiet: true })}</div>`;
  return `<div class="acc-open${n > 1 ? "" : " solo"}">${n > 1 ? `<div class="acc"><span class="am cur">●</span><span class="hd">${esc(q.header || `Question ${qi + 1}`)}</span></div>` : ""}<div class="acc-b"><div class="qt md">${md(q.q || "")}${q.multi ? ` <span class="hint">Pick any.</span>` : ""}</div><div class="opts">${rows}${other}</div>${note}</div></div>`;
}
const errHTML = (title, why, buttons) => `<div class="nd-err" role="alert">${ind("failed")}<b>${title}</b>${why ? `<span class="why">${esc(why)}</span>` : ""}<span class="fb">${buttons}</span></div>`;
const roFoot = () => `<div class="nd-foot ro"><span class="ext-note">Claude asked this in another app. Answer it there.</span></div>`;
const sendingHTML = () => `<span class="sending">${ind("work")} Sending…</span>`;
function questionsHTML(s, a, st, snd) {
  const n = a.qs.length; if (st.qi >= n) st.qi = Math.max(0, n - 1);
  const stopped = snd?.state === "stopped";
  /* another app's questions: every one open, read-only; after Claude stopped: every answer as a line */
  const body = a.ext ? a.qs.map((q, qi) => questionHTML(st, a, q, qi, true)).join("")
    : a.qs.map((q, qi) => qi === st.qi && !stopped ? questionHTML(st, a, q, qi, false) : lineHTML(st, q, qi)).join("");
  const open = a.qs.filter((q, qi) => !answered(st, qi)).map(q => q.header || q.q), all = !open.length;
  const left = n > 1 ? `<span class="left"><span>Question ${st.qi + 1} of ${n}</span><span>${all ? "All answered" : `Still to answer: <b>${esc(open.join(", "))}</b>`}</span></span>` : "";
  const sending = snd?.state === "sending";
  const moves = n > 1 ? btn("qa-back", "Back", { disabled: st.qi === 0 || sending }) + btn("qa-next", "Next", { disabled: st.qi === n - 1 || sending }) : "";
  const fb = sending ? moves + sendingHTML() : snd?.state === "failed" ? moves : moves + btn("qa-send", n > 1 ? "Send answers" : "Send answer", { primary: all, disabled: !all });
  return { body: `<div class="qbody">${body}</div>`, foot: a.ext ? roFoot() : stopped ? "" : `<div class="nd-foot">${left}<span class="fb">${fb}</span></div>` };
}
function permissionHTML(s, a, st, snd) {
  const p = a.perm, deny = st.field === "deny";
  const det = st.details
    ? `${btn("qa-details", "Hide details", { quiet: true })}<div class="details"><code class="cmd">${p.ps ? `<span class="ps">$ </span>` : ""}${esc(a.cmd)}</code>
      <div class="kv"><span class="k">Folder:</span> ${esc(p.folder)}</div>
      <div class="kv"><span class="k">“Allow for this chat” remembers:</span> ${p.canChat ? `${esc(p.remembers)}. Closing this chat forgets it.` : "nothing; Claude can't keep this step for the chat, so it asks each time."}</div>
      ${p.why ? `<div class="kv"><span class="k">Why Claude asks:</span> ${esc(p.why)}</div>` : ""}</div>`
    : btn("qa-details", "Details", { quiet: true });
  const reason = deny ? `<label class="fl" for="qa-reason">Why, or what Claude should do instead (you can leave this empty)</label><input class="field" id="qa-reason" value="${esc(st.text)}" autocomplete="off" spellcheck="false">` : "";
  const body = `<div class="qbody perm"><p class="lead">${esc(whoOf(s, a.request))} wants to ${esc(p.wants)}.</p>${p.reason ? `<p class="why2"><span class="who">Claude's reason:</span> ${esc(p.reason)}</p>` : ""}<div class="disc-row${st.details ? " open" : ""}">${det}</div>${reason}</div>`;
  const fb = snd?.state === "sending" ? sendingHTML() : snd ? ""
    : deny ? btn("qa-back", "Back") + btn("qa-deny-send", "Don't allow")
    : btn("qa-once", "Allow once") + btn("qa-chat", "Allow for this chat", p.canChat ? {} : { disabled: true, title: "Claude can't keep this step for the chat; it asks each time" }) + btn("qa-deny", "Don't allow");
  return { body, foot: snd?.state === "stopped" ? "" : `<div class="nd-foot"><span class="fb">${fb}</span></div>` };
}
function planHTML(s, a, st, snd) {
  const changes = st.field === "changes" && !a.ext;
  const field = changes ? `<label class="fl" for="qa-change">What should Claude change?</label><textarea class="field" id="qa-change" rows="2" spellcheck="false">${esc(st.text)}</textarea>` : "";
  const body = `<div class="qbody plan"><div class="plan-h">Claude's plan<span class="plan-more"></span></div><div class="plan-wrap"><div class="plan-box md" tabindex="0" aria-label="Claude's plan">${md(a.plan || "")}</div><div class="track" aria-hidden="true"><div class="thumb"></div></div></div>${field}</div>`;
  const fb = snd?.state === "sending" ? sendingHTML() : snd ? ""
    : changes ? btn("qa-back", "Back") + btn("qa-changes-send", "Send changes", { primary: !!st.text.trim(), disabled: !st.text.trim() })
    : btn("qa-changes", "Ask for changes") + btn("qa-approve", "Approve");
  return { body, foot: a.ext ? roFoot() : snd?.state === "stopped" ? "" : `<div class="nd-foot"><span class="fb">${fb}</span></div>` };
}
export function qaHTML(s, a, snd = null) { // exported for the escape test
  const st = a.ext ? BLANK() : stOf(s, a);
  const { body, foot } = a.kind === "permission" ? permissionHTML(s, a, st, snd) : a.kind === "plan" ? planHTML(s, a, st, snd) : questionsHTML(s, a, st, snd);
  const many = !a.kind && a.qs.length > 1, words = many ? "answers" : "answer";
  const err = snd?.state === "failed" ? errHTML(`Your ${words} ${many ? "weren't" : "wasn't"} sent.`, snd.why, btn("qa-copy", "Copy what happened", { title: HINT }) + btn("qa-again", "Send again", { primary: true }))
    : snd?.state === "stopped" ? errHTML(`Claude stopped before your ${words} arrived.`, "", btn("qa-close", "Close") + (answersText(st, a, snd.answer) ? btn("qa-put", `Put ${words} in the message box`) : "")) : "";
  const head = snd?.state === "stopped" ? headHTML(s, { plain: "Not sent", why: "Claude stopped" }) : headHTML(s, { why: whyOf(s, a) });
  return `<div class="qa-card ask ${a.kind || "questions"}${a.ext ? " ro" : ""}" aria-label="${a.ext ? "Claude's ask, in another app" : "Claude's ask"}">${head}${body}${err}${foot}</div>`;
}

/* ---------- the answered card (decision 50) ----------
   Once answered, the card stays: the log draws it where the answer lands, read-only, in the same layout, the one
   renderer for a card answered a moment ago and one in a past chat; a permission collapses to one line instead
   (permLineHTML, 2026-12-17). It reads one shape, built from the card's own state at Send (while the page holds it)
   or from the transcript's records (a reload, a chat opened later):
   { kind: undefined | "plan" | "permission", end: {word, ok, at},
     questions: qs, picks: [[labels]], own: [your words], notes: [text], qi: the question open at Send;
     plan: plan, text: the changes asked for; permission: lead, wants, reason, cmd, helper, text: why not allowed } */
const answeredHere = new Map(); // tool use id -> { sid, d }: the answers sent from this page, until it reloads
let answeredHook = () => {}, sendingHook = () => {};
export function onAnswered(fn) { answeredHook = fn; } // transcript.js: the log draws the card before the dock lets it go
export function onSending(fn) { sendingHook = fn; } // transcript.js: a permission's answer leaves: the log holds still
/* a permission's answer on its way in this chat */
export const permSending = sid => [...sends.values()].some(v => v.sid === sid && v.state === "sending" && v.ask.kind === "permission");
export const answeredLocal = tid => answeredHere.get(tid)?.d || null;
/* an answer on its way: its card stays on the dock until the answer is in, even when the records come first */
export const inDock = tid => [...sends.values()].some(v => v.ask.request?.toolUseId === tid);
/* the items with each answer sent from this page whose ask has no item yet (its records haven't come, or never come
   here: a helper's step is in the helper's own transcript): a `done` item at the answer's time, before the first item
   after it, so the conversation's next turns come under it and it never sticks to the log's end (2026-12-11) */
export function withAnswered(items, sid) {
  const add = [...answeredHere].filter(([tid, v]) => v.sid === sid && !items.some(x => x.id === tid));
  if (!add.length) return items;
  const out = [...items];
  for (const [tid, v] of add) {
    const i = out.findIndex(x => x.ts && Date.parse(x.ts) > v.at);
    out.splice(i < 0 ? out.length : i, 0, { id: tid, k: "done", ts: new Date(v.at).toISOString(), d: v.d });
  }
  return out;
}
const unanswered = rs => rs.filter(r => !answeredHere.has(r.toolUseId)); // a request answered here, until its clearing comes
const PERM_WORD = { once: "Allowed once", session: "Allowed for this chat", deny: "Not allowed" };
function doneOfLocal(s, a, st, answer) {
  const at = Date.now(), c = answer?.choice;
  if (a.kind === "permission") return { kind: "permission", helper: helperOf(s, a.request), lead: `${whoOf(s, a.request)} wants to ${a.perm.wants}.`, wants: a.perm.wants, reason: a.perm.reason, cmd: a.cmd, text: c === "deny" ? answer.text || "" : "", end: { ok: c !== "deny", word: PERM_WORD[c] || "Answered" } };
  if (a.kind === "plan") return { kind: "plan", plan: a.plan || "", text: c === "changes" ? answer.text || "" : "", end: { ok: c === "approve", word: c === "approve" ? "Approved" : "Changes asked", at } };
  return { qs: a.qs, picks: a.qs.map((q, i) => [...(st.picks[i] || [])]), own: a.qs.map((q, i) => st.other[i] ? (st.own[i] || "").trim() : ""),
    notes: a.qs.map((q, i) => (st.notes[i] || "").trim()), qi: st.qi, end: { ok: true, word: "Answered", at } };
}
/* an answer as the backend sent it (cards.ts settleQuestion): one label, a multi-select's labels joined with ", ",
   your own words as one more pick or alone */
function splitAnswer(q, value) {
  const labels = q.opts.map(o => o[0]);
  if (labels.includes(value)) return { picks: [value], own: "" };
  if (!q.multi) return { picks: [], own: value };
  const parts = value.split(", "), picks = [], rest = [];
  for (let i = 0; i < parts.length;) {
    let j = parts.length; // the longest run of parts that is one label (a label may hold ", ")
    while (j > i && !labels.includes(parts.slice(i, j).join(", "))) j--;
    if (j > i) { picks.push(parts.slice(i, j).join(", ")); i = j; } else rest.push(parts[i++]);
  }
  return { picks, own: rest.join(", ") };
}
const unq = t => String(t || "").replace(/\\(.)/g, "$1");
/* A question set from the transcript: its ask item, answered or not (`quit`: its process ended first, P4.7), and when
   the answer came (`at`, the record after it) */
export function doneOfAsk(it, { quit = false, at = null } = {}) {
  const qs = it.qs || [], vals = it.state === "answered" ? parseAnswers(it.answer).map(unq) : [], notes = parseNotes(it.answer || "").map(unq);
  const got = qs.map((q, i) => vals[i] !== undefined ? splitAnswer(q, vals[i]) : { picks: [], own: "" });
  const ok = vals.length > 0, them = qs.length === 1 ? "it" : "them";
  const word = ok ? "Answered" : quit || it.state !== "answered" ? "Not answered (Plumie quit)"
    : /interrupt|AbortError|request failed/i.test(it.answer || "") ? "Not answered: Claude stopped" : `Not answered: you turned ${them} down`;
  return { qs, picks: got.map(g => g.picks), own: got.map(g => g.own), notes: qs.map((q, i) => ok ? notes[i] || "" : ""), qi: qs.length - 1, end: { ok, word, at: ok ? at : null } };
}
/* A plan from the transcript: its ExitPlanMode step with the answer Plumie stored ("Approved", "Changes: …"), or the
   step's own state when it was answered elsewhere */
export function doneOfPlan(it, plan, { quit = false, at = null } = {}) {
  const l = it.answer || "", changes = l.startsWith("Changes: ") ? l.slice(9) : "";
  const ok = l === "Approved" || (!l && it.state === "done");
  const word = ok ? "Approved" : changes ? "Changes asked" : quit || it.state === "running" ? "Not answered (Plumie quit)" : "Not approved";
  return { kind: "plan", plan, text: changes, end: { ok, word, at: ok || changes ? at : null } };
}
/* A permission from the transcript: its step and the answer Plumie stored. The sentence is rebuilt from the step's
   name and target (decision 3), as the card wrote it; a Bash step's target is its description when it has one */
export function doneOfStep(s, it) {
  const n = it.name || "", obj = it.obj || "", cmd = n === "Bash" ? it.input || obj : obj, l = it.answer || "";
  const sk = stepKind({ toolName: n, input: { command: cmd, file_path: obj, url: obj }, cwd: s?.cwd || "" });
  const deny = /^Denied/.test(l);
  return { kind: "permission", lead: `Claude wants to ${sk.wants}.`, wants: sk.wants, reason: n === "Bash" && obj !== cmd ? obj : "", cmd, text: deny ? l.replace(/^Denied:? ?/, "") : "", end: { ok: !deny, word: deny ? "Not allowed" : answerWords(l) } };
}
const roField = (text, cls = "") => `<span class="field ro${cls}">${esc(text)}</span>`;
/* one question, read-only: its picks marked, your words in "Something else…", your note where you wrote it */
function doneQuestionHTML(d, q, i) {
  const picks = d.picks[i] || [], own = d.own[i] || "", note = d.notes[i] || "", any = picks.length || own;
  const rows = q.opts.map(([l, ds], oi) => optRow(q, l, ds, oi, picks.includes(l), true)).join("");
  const other = `<div class="o other ro${own ? " on" : ""}"><span class="pen"></span><span class="l">Something else…</span><span class="d">${own ? roField(own) : ""}</span></div>`;
  const noteRow = !any ? "" : `<div class="note-row">${note ? `<span class="fl">Note for Claude</span>${roField(note)}` : `<span class="btn sm quiet nb">No note</span>`}</div>`;
  return `<div class="qt md">${md(q.q || "")}${q.multi ? ` <span class="hint">Pick any.</span>` : ""}</div><div class="opts">${rows}${other}</div>${noteRow}`;
}
function doneQuestionsBody(d) {
  const n = d.qs.length, qi = Math.max(0, Math.min(d.qi ?? n - 1, n - 1));
  const ans = i => [...(d.picks[i] || []).map(labelOf), ...(d.own[i] ? [d.own[i]] : [])].join(", ");
  const hd = (q, i) => esc(q.header || `Question ${i + 1}`);
  const mark = i => ans(i) ? `<span class="am ok">✓</span>` : `<span class="am">○</span>`;
  /* the question open at Send stays open; each other one keeps its line, which opens it (a fold, as a step's) */
  return `<div class="qbody">${d.qs.map((q, i) => i === qi
    ? `<div class="acc-open${n > 1 ? "" : " solo"}">${n > 1 ? `<div class="acc">${mark(i)}<span class="hd">${hd(q, i)}</span></div>` : ""}<div class="acc-b">${doneQuestionHTML(d, q, i)}</div></div>`
    : `<details class="acc-d"><summary class="acc" data-line="${i}">${mark(i)}<span class="hd">${hd(q, i)}</span>${ans(i)
      ? `<span class="ans">${esc(ans(i))}${d.notes[i] ? `<span class="nt"> (note: ${esc(d.notes[i])})</span>` : ""}<span class="more"> (click to expand)</span></span>`
      : `<span class="miss">Not answered<span class="more"> (click to expand)</span></span>`}</summary><div class="acc-b">${doneQuestionHTML(d, q, i)}</div></details>`).join("")}</div>`;
}
function donePlanBody(d, item) {
  return `<div class="qbody plan"><div class="plan-h">Claude's plan<span class="plan-more"></span></div><div class="plan-wrap"><div class="plan-box md" tabindex="0" aria-label="Claude's plan"${item ? ` data-item="${esc(item)}"` : ""}>${md(d.plan || "")}</div><div class="track" aria-hidden="true"><div class="thumb"></div></div></div>${d.text
    ? `<span class="fl">What should Claude change?</span>${roField(d.text, " ta")}` : ""}</div>`;
}
/* the head's two parts, as the Needs you head has them (the same line box): "Claude asked" and what */
const doneWhat = d => d.kind === "plan" ? ["Claude wrote", "a plan"] : ["Claude asked", nQs(d.qs.length)];
/* An answered permission (2026-12-17, the author: "OK, let's collapse all accepted permissions."): one quiet line, the
   chat's own before the step it let run, a helper's at the answer's time (its step is in the helper's own transcript,
   2026-12-11). A check mark for allowed, a cross for not allowed; Claude's reason, or the request's own words when it
   gave none. The line is a fold, closed by default: it opens on the request as the card asked it, read-only. */
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const permWords = d => {
  const why = (d.reason || cap(d.wants || "") || d.cmd || "").replace(/\.\s*$/, "");
  return `${d.end.word}${d.helper ? ` for ${d.helper}` : ""}${why ? `: ${why}` : ""}.${d.text ? ` Your reason: ${d.text}` : ""}`;
};
export function permLineHTML(d, ts) {
  const req = `<p class="lead">${esc(d.lead)}</p>${d.reason ? `<p><span class="who">Claude's reason:</span> ${esc(d.reason)}</p>` : ""}${d.cmd ? `<div class="step-out"><div class="cmd">${esc(d.cmd)}</div></div>` : ""}${d.text
    ? `<p><span class="who">Your reason:</span> ${esc(d.text)}</p>` : ""}`;
  return `<div class="ln ansln${d.end.ok ? "" : " no"}"><span class="g"${markAt(ts)}>${ind(d.end.ok ? "done" : "denied")}</span><details class="fold"><summary><span class="dim">${esc(permWords(d))}</span> <span class="hint">(click to expand)</span></summary><div class="body perm-req">${req}</div></details></div>`;
}
/* `item`: the plan's own item id, so Find finds the plan's text on the card */
export function doneHTML(d, item = "") {
  const [who, what] = doneWhat(d);
  const head = `<div class="nd-head plain"><b>${ind(d.end.ok ? "done" : "stopped")} ${who}</b> <span class="why">${what}</span></div>`;
  const body = d.kind === "plan" ? donePlanBody(d, item) : doneQuestionsBody(d);
  const foot = `<div class="nd-foot answered"><span class="fb"><span class="at">${esc(d.end.word)}${d.end.at ? ` ${hhmm(d.end.at)}` : ""}</span></span></div>`;
  return `<div class="ans-card ask answered ${d.kind || "questions"}" aria-label="Claude's ask, answered">${head}${body}${foot}</div>`;
}
/* a plan card in the log: at most 60% of the chat's height as on the dock, its plan scrolling with the bar drawn */
export function wireDone(el) {
  if (!el?.querySelector?.(".plan-wrap")) return;
  const conv = document.getElementById("conv"); if (conv) el.style.maxHeight = `${Math.floor(conv.clientHeight * 0.6)}px`;
  if (!el._wired) { el._wired = true; wireBar(el); }
  drawBar(el);
}

/* ---------- the dock: the card, or the status line when Claude needs you without one ----------
   The dock's line when Claude needs you without a card: a red state whose request isn't here, or a turn that
   failed with a sentence. Signed out has none: its line is in the log, at the message that wasn't answered
   (trouble.js, P1.3). Working and your turn have no status
   line (R5.5). A command of yours waiting for input is no state of the session's (R8.2, 2026-12-01): its row, its
   card and its sub-line say so, and its shell view takes the input. */
function statusLine(s) {
  if (s.state.status === "failed" && s.state.light !== "red") return `<div class="status" data-state="amber"><b>${ind("failed")} Failed</b><span>${esc(s.state.detail.error)}</span></div>`;
  const why = { plan: "Claude wrote a plan and is waiting for your approval", question: "Claude is asking you something" }[s.state.needsYou] || "Claude is waiting for a permission";
  return `<div class="status" data-state="red"><b>${ind("pause")} Needs you</b><span>${why}, for ${age(s.state.since)}</span></div>`;
}
/* The dock above the composer: the card for the oldest pending request, or the status line when Claude
   needs you without one, else the rules line or card (rules.js). Redrawn only when its HTML changed, so a
   half-typed answer stays. */
/* A card's fields across a redraw: the caret and the focus come back on the field with the same id. */
function keepFields(dock) {
  const was = [...dock.querySelectorAll(".qa-card .field")].map(el => ({ id: el.id, focus: document.activeElement === el, a: el.selectionStart, b: el.selectionEnd }));
  return () => { for (const w of was) { const el = document.getElementById(w.id); if (!el) continue;
    if (w.focus) { el.focus({ preventScroll: true }); el.setSelectionRange(w.a, w.b); } } };
}
/* A card never takes the keyboard from the message box (P4.2): a field gets the focus only when a click opened it,
   or when it had it before a reload (once per page load). */
let lastCard = null, focusNext = null;
const refocused = new Set();
/* the view's frame was rebuilt (transcript.js renderConv): its dock has no card yet */
export function resetCard() { lastCard = null; }
onRulesChange(() => renderCard());
export function renderCard() {
  const s = cur(); if (!s || !mounted) return;
  const A = view && (agentById(s, view) || bgById(s, view)); // a helper, shell or monitor view shows no card
  const held = !A ? heldOf(s) : null;
  const pa = !A && (held ? held.ask : pendingAsk(s)), ea = !A && !pa && extAsk(s);
  const snd = pa ? held || sends.get(askKey(s, pa)) || null : null;
  if (snd) qstate[askKey(s, pa)] ||= snd.st; // a held card keeps its picks after ui-state let its request go
  const html = pa ? qaHTML(s, pa, snd) : ea ? qaHTML(s, ea) : !A && !signedOut(s) && (s.state.light === "red" || (s.state.status === "failed" && s.state.detail?.error)) ? statusLine(s)
    : !A ? rulesCardHTML(s) || rulesLineHTML(s) : ""; // the rules line or card (rules.js) only when nothing else is in the dock
  if (still(html) === lastCard && !focusNext) return; // the same card: its measure holds until the chat's size changes (watchFit)
  lastCard = still(html);
  const conv = document.getElementById("conv"), dock = conv.querySelector(".dock-inner"), composer = dock.querySelector(".composer");
  const scrolled = dock.querySelector(".qa-card .plan-box")?.scrollTop || 0;
  const kept = keepFields(dock);
  [...dock.children].forEach(el => { if (el !== composer) el.remove(); });
  if (html) composer.insertAdjacentHTML("beforebegin", html);
  kept();
  watchFit(conv);
  if (pa || ea) { const nb = dock.querySelector(".qa-card .plan-box"); if (nb) nb.scrollTop = scrolled; }
  if (pa) wire(s, pa, dock.querySelector(".qa-card.ask"), snd);
  else if (ea) wireBar(dock.querySelector(".qa-card.ask"));
  else wireRules(s);
  fitDock(conv);
}
/* The card takes at most 60% of the chat's height (P4.2); a plan box scrolls inside it, with its bar always drawn.
   A new card is measured once; the chat's size changing measures it again, and the answered plan cards in the log
   with it (they keep the dock's measure; a new one is measured as the log draws it, wireDone). */
let observed = null;
function watchFit(conv) {
  if (observed === conv) return;
  observed = conv; new ResizeObserver(() => fit()).observe(conv);
}
function fit() {
  const conv = document.getElementById("conv"); if (!conv) return;
  for (const el of conv.querySelectorAll("#log .ans-card.plan")) wireDone(el);
  fitDock(conv);
}
function fitDock(conv) {
  const card = conv.querySelector(".dock-inner > .qa-card.ask"); if (!card) return;
  card.style.maxHeight = `${Math.floor(conv.clientHeight * 0.6)}px`;
  drawBar(card);
}
function drawBar(card) {
  const wrap = card.querySelector(".plan-wrap"), b = wrap?.querySelector(".plan-box"); if (!b) return;
  const H = b.clientHeight, S = b.scrollHeight, scrolls = S > H + 1;
  wrap.classList.toggle("scrolls", scrolls);
  const more = card.querySelector(".plan-more"); if (more) more.textContent = !scrolls ? "" : b.scrollTop + H >= S - 2 ? "End of the plan" : "Scroll for more";
  if (!scrolls) return;
  const t = wrap.querySelector(".thumb"), h = Math.max(24, H * H / S);
  t.style.height = `${h}px`; t.style.top = `${2 + (H - h - 4) * (b.scrollTop / Math.max(1, S - H))}px`;
}
/* the plan's scroll bar: the thumb drags and the track pages, as a scroll bar does */
function wireBar(card) {
  const wrap = card?.querySelector(".plan-wrap"), b = wrap?.querySelector(".plan-box"); if (!b) return;
  b.addEventListener("scroll", () => drawBar(card), { passive: true });
  const t = wrap.querySelector(".thumb"), track = wrap.querySelector(".track");
  t.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation(); t.setPointerCapture(e.pointerId);
    const y0 = e.clientY, top0 = b.scrollTop, k = (b.scrollHeight - b.clientHeight) / Math.max(1, b.clientHeight - t.offsetHeight - 4);
    const move = ev => { b.scrollTop = top0 + (ev.clientY - y0) * k; };
    t.addEventListener("pointermove", move);
    t.addEventListener("pointerup", () => t.removeEventListener("pointermove", move), { once: true });
  });
  track.addEventListener("pointerdown", e => { if (e.target !== track) return; e.preventDefault(); b.scrollTop += (e.clientY < t.getBoundingClientRect().top ? -1 : 1) * b.clientHeight * 0.9; });
}
/* one click handler per card: rows pick, buttons act; a press on a button keeps the focus where it is */
function wire(s, a, card, snd) {
  if (!card) return;
  const st = stOf(s, a), key = askKey(s, a), q = a.qs[st.qi];
  const redraw = (focus = null) => { focusNext = focus; renderCard(); };
  /* while a field is typed in, only the footer follows (Send's state, the questions still open) */
  const paintFoot = () => { const fresh = document.createElement("div"); fresh.innerHTML = qaHTML(s, a, snd); const nf = fresh.querySelector(".nd-foot"), of = card.querySelector(".nd-foot");
    if (nf && of) { of.replaceWith(nf); wireFoot(); } lastCard = null; };
  const sendQuestions = () => { if (allAnswered(st, a)) send(s, a, questionsAnswer(st, a)); };
  const goNext = () => { if (st.qi < a.qs.length - 1) { st.qi++; redraw(); } };
  const deny = () => send(s, a, { choice: "deny", text: st.text.trim() });
  const changes = () => { if (st.text.trim()) send(s, a, { choice: "changes", text: st.text.trim() }); };
  const close = () => { sends.delete(key); delete qstate[key]; lastCard = null; renderCard(); };
  const back = () => { st.field = null; st.focus = null; st.text = ""; redraw(); document.getElementById("msg")?.focus({ preventScroll: true }); };
  const ACTS = {
    "qa-back": () => { if (st.field) back(); else if (st.qi > 0) { st.qi--; redraw(); } },
    "qa-next": goNext,
    "qa-send": sendQuestions,
    "qa-add-note": () => { st.noteOpen[st.qi] = true; redraw("qa-note"); },
    "qa-details": () => { st.details = !st.details; redraw(); },
    "qa-once": () => send(s, a, { choice: "once" }),
    "qa-chat": () => send(s, a, { choice: "session" }), // "Allow for this chat": kept for this chat only (decision 12)
    "qa-deny": () => { st.field = "deny"; redraw("qa-reason"); },
    "qa-deny-send": deny,
    "qa-approve": () => send(s, a, { choice: "approve" }),
    "qa-changes": () => { st.field = "changes"; redraw("qa-change"); },
    "qa-changes-send": changes,
    "qa-again": () => send(s, a, snd.answer),
    "qa-copy": () => copyFailed(s, a, snd),
    "qa-close": close,
    "qa-put": () => { putInBox(answersText(st, a, snd.answer)); close(); },
  };
  function wireFoot() { card.querySelectorAll(".nd-foot button[id]").forEach(b => { b.onclick = () => ACTS[b.id]?.(); }); }
  card.addEventListener("mousedown", e => { if (e.target.closest("button, [data-other]") && !e.target.closest("input, textarea")) e.preventDefault(); });
  card.addEventListener("click", e => {
    if (e.target.closest("input, textarea")) return;
    const b = e.target.closest("button[id]");
    if (b) { if (!b.closest(".nd-foot")) ACTS[b.id]?.(); return; }
    if (snd || !q) return;
    const row = e.target.closest(".o[data-oi]");
    if (row) {
      const l = q.opts[+row.dataset.oi][0], picks = st.picks[st.qi] || [];
      if (q.multi) st.picks[st.qi] = picks.includes(l) ? picks.filter(x => x !== l) : [...picks, l];
      else { st.picks[st.qi] = [l]; st.other[st.qi] = false; }
      redraw(); return;
    }
    /* "Something else…" opens its field in the row at once, focused (P4.3); with the field empty, a second click takes it back */
    if (e.target.closest("[data-other]")) {
      if (st.other[st.qi] && (st.own[st.qi] || "").trim()) { document.getElementById("qa-own")?.focus(); return; }
      st.other[st.qi] = !st.other[st.qi];
      if (st.other[st.qi] && !q.multi) st.picks[st.qi] = [];
      redraw(st.other[st.qi] ? "qa-own" : null);
    }
  });
  wireFoot();
  wireBar(card);
  /* the fields: what they hold is the answer as typed (no save step); Enter does the button beside it, Esc does Back
     or leaves the field (P4.2). An Enter the page acts on is preventDefault'ed, else WKWebView hands it to AppKit,
     which beeps. */
  const leave = el => { el.blur(); document.getElementById("msg")?.focus({ preventScroll: true }); };
  const field = (id, onInput, onEnter, onEsc) => {
    const el = card.querySelector(`#${id}`); if (!el) return;
    el.addEventListener("input", () => { onInput(el.value); paintFoot(); });
    el.addEventListener("focus", () => { st.focus = id; });
    el.addEventListener("blur", () => { if (document.hasFocus() && st.focus === id) st.focus = null; });
    el.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); onEnter(); }
      else if (e.key === "Escape") { e.preventDefault(); onEsc(el); }
    });
  };
  const enterQ = () => { if (allAnswered(st, a)) sendQuestions(); else goNext(); };
  field("qa-own", v => { st.own[st.qi] = v; }, enterQ, leave);
  field("qa-note", v => { st.notes[st.qi] = v; }, enterQ, el => { if ((st.notes[st.qi] || "").trim()) { leave(el); return; } st.noteOpen[st.qi] = false; delete st.notes[st.qi]; st.focus = null; redraw(); document.getElementById("msg")?.focus({ preventScroll: true }); });
  field("qa-reason", v => { st.text = v; }, deny, back);
  field("qa-change", v => { st.text = v; }, changes, back);
  /* the focus a click asked for, or the one this card's field had before a reload */
  const want = focusNext || (!refocused.has(key) ? st.focus : null);
  refocused.add(key); focusNext = null;
  const f = want && card.querySelector(`#${want}`);
  if (f && document.activeElement !== f) { f.focus({ preventScroll: true }); const end = f.value.length; f.setSelectionRange(end, end); }
}
/* "Put answers in the message box" (P4.11): after what the box holds, the box focused */
function putInBox(text) {
  const ta = document.getElementById("msg"); if (!ta || !text) return;
  ta.value = ta.value.trim() ? `${ta.value.replace(/\s+$/, "")}\n${text}` : text;
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
}
/* "Copy what happened" (P7.9): the shared log (diag-copy.js) with the failed send as its last line, by the ask's
   kind only, no chat text; the backend's reason as its raw line */
const ASK_WORD = { permission: "a permission", plan: "a plan" };
function copyFailed(s, a, snd) {
  const what = `answer to ${ASK_WORD[a.kind] || "a question"} from Claude not sent`;
  copyWhatHappened(document.getElementById("qa-copy"), [{ at: snd?.at || Date.now(), folder: folderName(s.cwd), what, raw: snd?.why || "" }]);
}
