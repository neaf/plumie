/* Diffs in the log: an expanded Edit, MultiEdit or Write step (log-steps.js) and a file line of the files Claude
   made (made-files.js) show the same view, cut at 20 lines with "Show all N lines". The page has a patch's first
   400 lines (the backend cuts the rest). This module draws the view, works out which patches of a turn change
   anything (netPatches), and owns which diffs are open and which are shown past their cut. */
import { esc } from "./format.js";

export const DIFF_LINES = 20;

/* ---------- open and shown whole ----------
   By a key the caller makes (a step's `<chat>|<view>|diff:<id>`, a file line's `<block>|<path>`). Each set keeps
   the newest MAX keys, so a long session's clicks don't pile up. */
const MAX = 200;
const open = new Set(), whole = new Set();
const keep = (set, k) => { set.delete(k); set.add(k); if (set.size > MAX) set.delete(set.values().next().value); };
let redraw = () => {};
export function onDiffRedraw(fn) { redraw = fn; } // transcript.js: renderLog, after a diff opens, closes or shows whole
export const diffOpen = k => open.has(k);
export const diffWhole = k => whole.has(k);
export function toggleDiff(k) { if (!open.delete(k)) keep(open, k); redraw(); }
export function showWholeDiff(k) { keep(whole, k); redraw(); }

/* ---------- the view ---------- */
/* the rows of these patches */
export const lineTotal = ps => ps.reduce((n, p) => n + p.hunks.reduce((m, h) => m + h.lines.length, 0), 0);
/* the digits of the largest line number in these patches, so the diff's number column fits them */
function diffDigits(ps) {
  let max = 1;
  for (const p of ps) if (!p.unnumbered) for (const h of p.hunks || []) max = Math.max(max, (h.o || 0) + h.lines.length, (h.n || 0) + h.lines.length);
  return String(max).length;
}
/* unnumbered: a diff from the tool's input (a subagent's edit), whose place in the file isn't known: no numbers.
   max: the rows to show, for the cut */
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
export const diffBox = (ps, attrs = "", max = Infinity) => `<div class="diff"${attrs} style="--dn:${diffDigits(ps)}ch">${ps.map(p => diffHTML(p, max)).join(`<div class="dgap">⋯ next edit</div>`)}</div>`;
export const countsHTML = (add, del) => `<span class="add">+${add}</span> <span class="del">−${del}</span>`;

/* ---------- what a turn changed ----------
   The patches of a turn's steps (each an Edit's or Write's `patch`, or a Bash command's `patches`) with the files that
   have no net change left out. Files changed adds up each step's diff of a file, and a command that undoes an earlier
   one (a git merge, then `git merge --abort`) records the reverse diff, so the counts would add up to the same number
   both ways ("+16 −16"); a file both list as changed with no diff (bare) would show no counts. So: a step whose files
   are an earlier step's and whose diffs are its exact reverse undid it, and both go, their bare files too. Of the rest,
   a file with several diffs whose added and removed lines cancel has no net change. */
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
