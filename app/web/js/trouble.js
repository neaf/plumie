/* Plain errors (Plumie P1.2, P1.3, P7.2, decision 22): each where it happened, in Plumie's words, with the button
   that fixes it, staying until it is fixed or dismissed.
   - A connection that fails during a turn: a line at that step (transcript.js puts it after the step's run) that
     names the connection, with its fix (Reconnect, or Sign in, as on its row), "Open Connections" and "Copy what
     happened". No "Try again": Claude answered without it, and the user says what next. Once fixed it reads
     "<name> works again" and stays as a record (for as long as the page lives). A step's failure that isn't the
     connection's (it is Connected and never seen broken) gets no line. The status is the chat's `mcp` frame
     (mcp-panel.js), asked for once a failed step of a connection is shown.
   - Signed out of Claude: a line at the message that wasn't answered, with "How to sign in" (the official page),
     "Try again" (sends that message again) and "Copy what happened"; the draft stays in the box.
   - Claude Code missing: the chat card's whole area says so, with "How to install Claude Code", "Try again"
     (asks the backend to look again) and "Copy what happened". */
import { request, act } from "./connection.js";
import { esc, hhmm } from "./format.js";
import { ind } from "./marks.js";
import { store, signInFor, perChat, rekeyIn, dropIn } from "./state.js";
import { mcpOf, showMcp, connAction, failText } from "./mcp-panel.js";
import { OFFICIAL } from "./official.js";
import { copyWhatHappened, HINT } from "./diag-copy.js";

export const trouble = { claude: true, broken: new Map(), asked: new Set(), raw: new Set() };
const fails = new Map(); // sid -> its last failed step per connection (lastFails), kept while its items are off the page
/* keyed "<sid>|…" or by sid: they follow a new id and go with a closed chat (state.js perChat) */
perChat({
  rekey(from, to) { for (const c of [trouble.broken, trouble.asked, trouble.raw, fails, signInFor]) rekeyIn(c, from, to); },
  drop(sid) { for (const c of [trouble.broken, trouble.asked, trouble.raw, fails, signInFor]) dropIn(c, sid); },
});
const COPY = `<button class="btn" type="button" data-tr="copy" title="${esc(HINT)}">Copy what happened</button>`;
const folderOf = s => String(s?.cwd || "").split("/").filter(Boolean).pop() || "";
/* a tool name's server part, and a connection's name as the CLI puts it in tool names */
const serverOf = name => /^mcp__(.+?)__/.exec(name || "")?.[1] || null;
const norm = n => String(n).replace(/[^A-Za-z0-9_-]/g, "_");
const toolOf = name => String(name || "").split("__").pop().split("_").join(" ");

/* ---------- a connection that failed during a turn (P7.2) ---------- */
/* the last failed step per connection in the chat: only it gets the line */
function lastFails(s) {
  const by = new Map();
  for (const it of s.items || []) if (it.k === "tool" && it.state === "failed" && serverOf(it.name)) by.set(serverOf(it.name), it.id);
  return by;
}
function rowFor(s, server) {
  const rows = mcpOf(s.id)?.servers || [];
  return rows.find(r => r.kind !== "sdk" && norm(r.name) === server) || null;
}
/* The chat's items or its `mcp` frame changed (main.js): what its lines and its row show, worked out here and not
   while drawing, so a chat not on screen gets its row's word too. Per last failed step of a connection: its status
   asked for once; whether it was seen broken, and when it worked again; the row reads "Needs you, sign-in" while a
   connection such a step needed waits on a sign-in (row-state.js). */
export function followConns(sid) {
  const s = store.sessions.get(sid); if (!s) return;
  /* only the chat on screen has its items on the page (state.js keepOnly): another keeps the last fails seen */
  if (s.items.length) fails.set(sid, lastFails(s));
  const names = new Set();
  for (const [server, id] of fails.get(sid) || []) {
    const key = `${sid}|${id}`;
    if (!trouble.asked.has(key)) { trouble.asked.add(key); request({ t: "mcp", sid }); } // the status now, once per failed step
    const r = rowFor(s, server); if (!r) continue;
    if (r.status === "needs-auth") names.add(r.name);
    if (r.busy) continue; // its line says what runs; seen broken or not stays as it was
    const was = trouble.broken.get(key);
    if (r.status === "connected" || r.status === "pending") { if (was && !was.fixedAt) was.fixedAt = Date.now(); }
    else if (!was) trouble.broken.set(key, { fixedAt: null });
    else was.fixedAt = null;
  }
  if (names.size) signInFor.set(sid, names); else signInFor.delete(sid);
}
/* the lines for a run of steps (log-items.js itemsHTML flush): [key, html] after it. Drawing only: followConns keeps
   the state they read. */
export function connLines(s, run) {
  /* a run with no failed connection step has no line: the chat's last fails aren't looked for (each run of a long
     log looked through all its items on every render) */
  if (!s || !run.some(t => t.state === "failed" && serverOf(t.name))) return [];
  const out = [], last = lastFails(s);
  for (const t of run) {
    const server = serverOf(t.name);
    if (!server || t.state !== "failed" || last.get(server) !== t.id) continue;
    const r = rowFor(s, server); if (!r) continue;
    const html = lineHTML(s, t, r, `${s.id}|${t.id}`);
    if (html) out.push([`conn:${t.id}`, html]);
  }
  return out;
}
function lineHTML(s, t, r, key) {
  const name = esc(r.name), was = trouble.broken.get(key), acts = [];
  const line = (mark, msg, buttons, o = {}) => `<div class="eline${o.ok ? " ok" : ""}" data-trouble="conn" data-sid="${esc(s.id)}" data-step="${esc(t.id)}" data-name="${name}" data-at="${esc(t.ts || "")}" data-tool="${esc(toolOf(t.name))}"><span class="g">${ind(mark)}</span><div><div class="msg">${msg}</div>${o.raw ? `<div class="raw">${esc(o.raw)}</div>` : ""}${buttons.length ? `<div class="acts">${buttons.join("")}</div>` : ""}</div></div>`;
  if (r.busy === "reconnect") return line("work", `Reconnecting ${name}…`, []);
  if (r.busy === "login") return line("work", `Waiting for the browser to sign in to ${name}…`, [`<button class="btn" type="button" data-tr="cancel">Cancel</button>`]);
  if (r.status === "connected" || r.status === "pending") {
    if (!was?.fixedAt) return ""; // connected, never seen broken: the step failed for another reason, its own line says so
    return line("done", `<b>${name} works again</b> <span class="dim">(${r.status === "pending" ? "connecting" : `reconnected at ${hhmm(was.fixedAt)}`})</span>`, [], { ok: true });
  }
  const open = trouble.raw.has(key), raw = open ? r.raw : null;
  const btn = (a, label) => `<button class="btn" type="button" data-tr="${a}">${label}</button>`;
  let mark = "failed", msg;
  if (r.status === "needs-auth") { mark = "creds"; msg = `<b>${name} needs you to sign in again</b>, so Claude couldn't look in it.`; if (r.signIn) acts.push(btn("login", "Sign in")); else if (r.reconnect) acts.push(btn("reconnect", "Reconnect")); }
  else if (r.status === "disabled") { mark = "mcp_off"; msg = `<b>${name} is off</b>, so Claude couldn't look in it.`; acts.push(btn("enable", "Turn on")); }
  else { msg = r.fail || was?.tried ? `<b>${name} still isn't working.</b> Reconnecting didn't help.` : `<b>${name} stopped working</b>, so Claude couldn't look in it.`; if (r.reconnect) acts.push(btn("reconnect", "Reconnect")); else if (r.signIn) acts.push(btn("login", "Sign in")); }
  if (r.fail && r.status !== "failed") msg += ` <span class="err">${esc(failText(r))}</span>`;
  acts.push(btn("open", "Open Connections"), COPY);
  if (r.raw) acts.push(`<button class="btn quiet" type="button" data-tr="raw" aria-expanded="${open}">${open ? "Hide details" : "Details"}</button>`);
  return line(mark, msg, acts, { raw });
}

/* ---------- signed out of Claude (P1.3) ---------- */
export const signedOut = s => s?.state?.status === "signedout";
const lastAsk = s => [...(s.items || [])].reverse().find(i => i.k === "you" && typeof i.text === "string" && i.text.trim());
export function signedOutHTML(s) {
  if (!signedOut(s)) return null;
  const key = `${s.id}|signedout`, open = trouble.raw.has(key), why = s.state.detail?.error || "";
  return ["signedout", `<div class="eline" data-trouble="signedout" data-sid="${esc(s.id)}"><span class="g">${ind("failed")}</span><div>
    <div class="msg"><b>You're signed out of Claude</b>, so this message wasn't answered.</div>${open && why ? `<div class="raw">${esc(why)}</div>` : ""}
    <div class="acts"><a class="btn" href="${OFFICIAL.signIn}" title="The Claude Code page on signing in, in your browser">How to sign in</a><button class="btn" type="button" data-tr="again"${lastAsk(s) ? "" : " disabled"}>Try again</button>${COPY}${why ? `<button class="btn quiet" type="button" data-tr="raw" aria-expanded="${open}">${open ? "Hide details" : "Details"}</button>` : ""}</div></div></div>`];
}

/* ---------- Claude Code missing (P1.2) ---------- */
export function applyClaude(m) {
  trouble.claude = m.found !== false;
  /* New chat greyed, with its reason drawn under it, until Claude Code is found */
  const nb = document.getElementById("new"), why = document.getElementById("new-why");
  if (nb) { nb.disabled = !trouble.claude; nb.title = trouble.claude ? "New chat (⌘N)" : why.textContent; }
  if (why) why.hidden = trouble.claude;
  let el = document.getElementById("claude-missing");
  if (trouble.claude) { el?.remove(); return; }
  if (el) { el.querySelector("[data-tr='check']").disabled = false; return; }
  document.querySelector(".app")?.insertAdjacentHTML("beforeend", `<section class="claude-missing" id="claude-missing" role="alert"><div class="panel">
    <h2>Plumie works through Claude Code, which isn't installed on this Mac.</h2>
    <p>Install it from the official page, then come back here.</p>
    <div class="acts"><a class="btn primary" href="${OFFICIAL.install}" title="The Claude Code page on installing it, in your browser">How to install Claude Code</a><button class="btn" type="button" data-tr="check">Try again</button>${COPY}</div></div></section>`);
}

/* ---------- one click handler for every line ---------- */
document.addEventListener("click", e => {
  const b = e.target.closest?.("[data-tr]"); if (!b) return;
  const ln = b.closest("[data-trouble]"), sid = ln?.dataset.sid, a = b.dataset.tr;
  if (a === "check") { b.disabled = true; request({ t: "claude" }); return; }
  if (a === "copy") {
    const extra = ln?.dataset.trouble === "conn" ? [{ at: Date.parse(ln.dataset.at) || Date.now(), folder: folderName(sid), what: `step looked in ${ln.dataset.name} (${ln.dataset.tool}), failed` }] : [];
    copyWhatHappened(b, extra); return;
  }
  if (!sid) return;
  if (a === "raw") { const key = ln.dataset.trouble === "conn" ? `${sid}|${ln.dataset.step}` : `${sid}|signedout`; if (trouble.raw.has(key)) trouble.raw.delete(key); else trouble.raw.add(key); redraw(); return; }
  if (a === "again") { const s = sessionOf(sid), it = s && lastAsk(s); if (it) act({ t: "send", sid, text: it.text }); return; }
  const name = ln.dataset.name;
  if (a === "open") { showMcp(sid); return; }
  if (a === "reconnect") { const w = trouble.broken.get(`${sid}|${ln.dataset.step}`); if (w) w.tried = true; }
  connAction(sid, name, a);
});
const sessionOf = sid => store.sessions.get(sid);
const folderName = sid => folderOf(sessionOf(sid));
/* main.js hands in the log's render, so this module stays below transcript.js */
let redraw = () => {};
export function troubleHooks(o) { redraw = o.redraw; }
