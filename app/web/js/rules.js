/* Rules: the rules line and the rules card (R3.17, R5.17, FR-HAR-06, FR-HAR-07; the accepted design is option B of
   prototype/storyboards/conflict-card-storyboard.html). The backend's `harness` frame of the session's folder
   (assess.ts, state.js harnessOf) is the one source; this module only draws it and sends your choice.
   - The line: one quiet grey line above the box while a conflict is undecided, "Rules differ: N points in your
     CLAUDE.md". No mark, no red: it never makes the session Needs you, and it has no Later.
   - The card, opened in place by a click on the line or by /rules: the undecided conflicts one at a time ("1 of 2"),
     both rules quoted, why they clash, and Use Plumie's, Keep mine or a merged wording. Nothing is preselected:
     Choose stays off until you pick. With nothing undecided, /rules lists every finding to change a decision.
   card.js puts the line or the card in the dock when no question card or status line is up; every choice is a
   click, and Esc closes the card as its Close does (keys.js). */
import { cur, view, harnessOf, perChat } from "./state.js";
import { act } from "./connection.js";
import { esc } from "./format.js";
import { ind } from "./marks.js";
import { toast } from "./toast.js";

/* the card's state, the page's only: open, for which session; list: /rules's list of every finding (row: its row
   under the cursor, key: the row open); in a decide view oi is the row under the cursor, sel the picked one (-1
   none), edit the merged wording's field open; merged: the wording you edited, by conflict key; n and done count
   the conflicts of this opening for "1 of 2" and the toast */
export const rc = { open: false, sid: null, list: false, row: 0, key: null, oi: 0, sel: -1, edit: false, merged: {}, n: 0, done: 0, sending: false };
/* the card follows a new id; a closed chat's closes (state.js perChat) */
perChat({ rekey(from, to) { if (rc.sid === from) rc.sid = to; }, drop(sid) { if (rc.sid === sid) { rc.open = false; rc.sid = null; } } });
let redraw = () => {};
/* card.js's renderCard: rules.js can't import card.js (it imports this) */
export function onRulesChange(f) { redraw = f; }

const CHOICES = ["plumie", "mine", "merged"];
const NEXT = "Sessions use it from their next start.";
const code = s => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
const held = s => Boolean(s?.state?.detail?.terminal);
const undecided = f => (f?.conflicts || []).filter(c => !c.choice);
/* the one file compared is your CLAUDE.md: a project's AGENTS.md wins by the bundled rule itself (2026-12-01) */
const WHO = "Your CLAUDE.md", WHO_LOW = "your CLAUDE.md";
const day = at => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const shown = s => !!s && !view && rc.open && rc.sid === s.id;
export const rulesOpen = () => shown(cur());

/* ---------- the line ---------- */
export function rulesLineHTML(s) {
  const f = harnessOf(s), open = undecided(f);
  if (!open.length || held(s) || view) return "";
  return `<div class="status rules-line" id="rules-line" role="button" aria-label="Rules differ"><b>Rules differ</b><span>${open.length === 1 ? "1 point" : `${open.length} points`} in ${WHO_LOW}</span><button class="link" id="rules-decide">Decide</button></div>`;
}

/* ---------- the card ---------- */
const mergedOf = c => rc.merged[c.key] ?? (c.choice === "merged" && c.text ? c.text : c.merged);
function optsHTML(c) {
  const rows = [["Use Plumie's", "Plumie's rule applies in Plumie sessions.", "radio"], ["Keep mine", "Your rule applies in Plumie sessions.", "radio"], ["Use a merged wording", null, "pen"]];
  return `<div class="opts">${rows.map(([l, d, sh], i) => `<button class="o${rc.sel === i ? " on" : ""}" type="button" data-oi="${i}"><span class="k"></span><span class="${sh}"></span><span class="l">${l}</span><span class="d">${i === 2
    ? rc.edit ? `<input class="qa-own" id="qa-own" value="${esc(mergedOf(c))}" placeholder="The wording to use, Enter saves, Esc cancels" aria-label="Merged wording">` : code(mergedOf(c))
    : esc(d)}</span></button>`).join("")}</div>`;
}
const decideBody = c => `<p class="qt"><b>${code(c.topic)}</b></p>
  <div class="rq"><span class="rq-who">Plumie's rules</span><span class="cmd">${code(c.ours)}</span></div>
  <div class="rq"><span class="rq-who">${WHO}, line ${c.line}</span><span class="cmd">${code(c.theirs)}</span></div>
  ${c.why ? `<p class="why2">${code(c.why)}</p>` : ""}${optsHTML(c)}`;
/* the footer: Close always (Esc does the same), then Choose while a conflict is open; the merged wording's field
   opens with a click on its row and has its own Enter and Esc */
const foot = (choose = true) => `<div class="nd-foot"><span class="hint">${rc.edit ? `<span><kbd>Enter</kbd> save</span><span><kbd>Esc</kbd> cancel</span>` : ""}</span><button class="btn quiet" type="button" id="rules-close" title="Close (Esc)">Close</button>${choose ? `<button class="btn${rc.sel >= 0 ? " primary" : ""}" type="button" id="rules-choose"${rc.sel >= 0 ? "" : " disabled"}>Choose</button>` : ""}</div>`;
const card = (label, head, sub, prog, body, choose) => `<div class="qa-card rules-card" aria-label="${label}"><div class="nd-head rules-head"><b>${head}</b><span class="why">${sub}</span>${prog}</div><div class="qbody">${body}</div>${foot(choose)}</div>`;
const note = (body, sub = "For this session") => card("Rules", "Rules", sub, "", `<p class="rules-none">${body}</p>`, false);

/* what needs no decision: each name clash, overlap and effect, one line each */
function alsoLines(f) {
  return [
    ...(f.clashes || []).map(x => `${x.where === "user" ? "Your" : "This folder's"} ${x.what} <code>${esc(x.name)}</code> is hidden in Plumie sessions; the bundled one runs.`),
    ...(f.overlaps || []).map(o => `${WHO} line ${o.line} and Plumie's rules both say ${code(o.both.replace(/\.$/, ""))}.`),
    ...(f.effects || []).map(code),
  ];
}
const alsoHTML = (lines, top = true) => lines.length ? `<div class="rules-also${top ? "" : " first"}"><p class="rules-h">Also found, nothing to decide</p>${lines.map(l => `<p>${l}</p>`).join("")}</div>` : "";
const compared = f => (f.files || []).length
  ? `Plumie's rules compared with ${WHO_LOW} on ${day(Math.max(...f.files.map(x => x.at)))}` : "For this session";

/* the decide view's conflict: the open row in the list, else the first undecided one */
function current(f) {
  if (rc.list) return rc.key ? (f.conflicts || []).find(c => c.key === rc.key) || null : null;
  return undecided(f)[0] || null;
}

export function rulesCardHTML(s) {
  if (!shown(s)) return "";
  const f = harnessOf(s);
  if (held(s)) return note("This session runs in a terminal, so Plumie's rules don't reach it. Open a session Plumie runs to see its rules.");
  if (!f) return note("This Plumie runs without its bundled rules, so there is nothing to compare.");
  const busy = f.comparing || [], failed = f.failed || [];
  if (!rc.list) {
    const c = current(f);
    if (c) {
      const n = Math.max(rc.n, rc.done + undecided(f).length);
      return card("Rules differ", "Rules differ", `${WHO} and Plumie's rules disagree`, n > 1 ? `<span class="prog">${rc.done + 1} of ${n}</span>` : "", decideBody(c), true);
    }
  }
  const all = f.conflicts || [], also = alsoLines(f);
  if (!all.length) {
    if (busy.length) return note(`${ind("work")} Comparing ${WHO_LOW} with Plumie's rules`);
    if (failed.length) return note(failed.map(x => `Couldn't compare ${WHO_LOW}: ${x.reason === "quotes" ? "the reply quoted text that isn't in the file" : x.reason === "reply" ? "the reply wasn't the findings asked for" : "the call failed"}. Plumie tries again when it next starts.`).join(" "));
    if (!also.length) {
      const what = (f.files || []).length ? `Plumie compared its rules with ${WHO_LOW} on ${day(Math.max(...f.files.map(x => x.at)))}.` : "Plumie found no rules file of yours to compare with its own.";
      return note(`No differences. ${what}`, "For this session");
    }
    return card("Rules", "Rules", compared(f), "", `<p class="rules-none">No conflicts.</p>${alsoHTML(also, false)}`, false);
  }
  if (rc.row >= all.length) rc.row = all.length - 1;
  const ans = c => c.choice === "plumie" ? "Use Plumie's" : c.choice === "mine" ? "Keep mine" : c.choice === "merged" ? "Merged wording" : "";
  const rows = all.map((c, i) => c.key === rc.key
    ? `<div class="acc open"><div class="acc-h"><span class="am cur">●</span><span class="hd">${code(c.topic)}</span></div><div class="acc-b">${decideBody(c)}</div></div>`
    : `<button class="acc${i === rc.row && !rc.key ? " focus" : ""}" data-row="${i}">${c.choice ? `<span class="am ok">✓</span>` : `<span class="am">○</span>`}<span class="hd">${code(c.topic)}</span><span class="${c.choice ? "ans" : "miss"}">${c.choice ? ans(c) : "Not decided"}</span></button>`).join("");
  return card("Rules", "Rules", compared(f), "", rows + alsoHTML(also), true);
}

/* ---------- opening, choosing ---------- */
/* the line's click and /rules: the undecided conflicts one at a time, else the list of every finding */
export function openRules() {
  const s = cur(); if (!s || view) return;
  const f = harnessOf(s), n = undecided(f).length;
  Object.assign(rc, { open: true, sid: s.id, list: n === 0, row: 0, key: null, oi: 0, sel: -1, edit: false, n, done: 0, sending: false });
  redraw();
}
/* Close and Esc (keys.js) */
export function closeRules() { if (!rc.open) return; rc.open = false; rc.edit = false; redraw(); }

function choose(s) {
  const f = harnessOf(s), c = f && current(f);
  if (!c || rc.sel < 0 || rc.sending) return;
  const choice = CHOICES[rc.sel], text = choice === "merged" ? mergedOf(c) : null, was = c.choice, list = rc.list;
  rc.sending = true;
  const sent = act({ t: "harness", act: "decide", key: c.key, choice, ...(text ? { text } : {}) }, {
    done: (ok, error) => {
      rc.sending = false;
      if (!ok) { if (error) toast(error); redraw(); return; }
      delete rc.merged[c.key];
      if (list) { rc.open = false; toast(was ? `Changed to ${choice === "plumie" ? "Plumie's" : choice === "mine" ? "yours" : "the merged wording"}. ${NEXT}` : `Decided. ${NEXT}`); }
      else {
        rc.done++; rc.oi = 0; rc.sel = -1;
        if (!undecided(harnessOf(cur())).length) { rc.open = false; toast(rc.n === 1 && choice === "merged" ? `Merged wording saved. ${NEXT}` : `Decided ${rc.done} of ${Math.max(rc.n, rc.done)}. ${NEXT}`); }
      }
      redraw();
    },
    refused: "Not connected to the Plumie backend, so the choice wasn't sent.",
  });
  if (!sent) rc.sending = false;
}

function startEdit() { rc.oi = 2; rc.sel = 2; rc.edit = true; redraw(); }
function stopEdit(c, value, save, again = true) {
  if (!rc.edit) return;
  rc.edit = false;
  if (save && value.trim()) rc.merged[c.key] = value.trim();
  if (again) redraw();
}
/* a row of /rules's list: that finding's decide view */
function openRow(f, i) {
  const r = (f?.conflicts || [])[i]; if (!r) return;
  rc.row = i; rc.key = r.key; rc.oi = rc.sel = r.choice ? CHOICES.indexOf(r.choice) : 0; if (!r.choice) rc.sel = -1; redraw();
}

/* after card.js put the line or the card in the dock: every way in is a click. A row picks its choice; "Use a
   merged wording" opens its field at once; Choose sends, Close closes. A press keeps the focus in the open field,
   and a click saves what it holds first. */
export function wireRules(s) {
  document.getElementById("rules-line")?.addEventListener("click", openRules);
  if (!shown(s)) return;
  const f = harnessOf(s), c = f && current(f);
  const conv = document.getElementById("conv"), own = document.getElementById("qa-own");
  const save = () => { if (own && c) stopEdit(c, own.value, true, false); };
  conv.querySelectorAll(".rules-card button").forEach(b => b.onmousedown = e => { if (!e.target.closest("input")) e.preventDefault(); });
  conv.querySelectorAll(".rules-card .o").forEach(b => b.onclick = e => { if (e.target.closest("input")) return; if (rc.edit && +b.dataset.oi === 2) return; save(); const i = +b.dataset.oi; if (i === 2) startEdit(); else { rc.oi = rc.sel = i; redraw(); } });
  conv.querySelectorAll(".rules-card .acc[data-row]").forEach(b => b.onclick = () => openRow(f, +b.dataset.row));
  const btn = document.getElementById("rules-choose"); if (btn) btn.onclick = () => { save(); choose(s); redraw(); };
  const close = document.getElementById("rules-close"); if (close) close.onclick = () => closeRules();
  if (own && c) {
    own.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); stopEdit(c, own.value, true); } if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stopEdit(c, own.value, false); } });
    own.addEventListener("blur", () => { if (own.isConnected) stopEdit(c, own.value, true); });
    own.addEventListener("click", e => e.stopPropagation());
    const end = own.value.length; own.focus(); own.setSelectionRange(end, end);
  }
}
