/* The files Claude made, under the reply that made them (Plumie P5.2 to P5.7, prototype/plumie/files-storyboard.html).
   A heading line ("2 files: 1 new, 1 changed"), then one line per file: its
   name as a link (its path inside the chat's folder, or its name and "in <folder>" outside it), "new" or its `+N −M`
   line counts, and a loupe that shows it in Finder. The counts ("new" too) toggle the diff in place, in the view an Edit
   step expands to, cut at 20 lines with "Show all N lines" (diff.js). The lines start folded under the heading,
   as the folded steps, with a fold's quiet "(click to expand)"; it opens and folds them all. The heading names each
   kind with its count, so they add up: new, changed, moved or deleted, and unnamed (files a shell command changed that
   Claude Code counted but didn't list; they have no line). One the backend lists
   as gone (made-files.ts, the session's `files.gone`) is grey with a dashed square, "Moved or deleted" and no link.
   The name (openFile, also a path link's plain click, path-links.js): a page to the browser, an image or a document
   to its usual app (`open`), anything else to the preview, which marks what Claude changed (preview.js). The loupe is
   `open {reveal}`. There is no Ready for you, Done reading or Copy file. */
import { request } from "./connection.js";
import { current } from "./state.js";
import { esc, markAt } from "./format.js";
import { ind } from "./marks.js";
import { previewClick } from "./preview.js";
import { DIFF_LINES, diffBox, countsHTML, lineTotal, diffOpen, diffWhole, toggleDiff, showWholeDiff } from "./diff.js";

/* what opens outside the preview, by the file's name: a page, an image, a document */
const OUTSIDE = /\.(html?|png|jpe?g|gif|webp|svg|heic|tiff?|bmp|pdf|rtf|docx?|xlsx?|pptx?|odt|ods|odp|pages|numbers|key|epub)$/i;
const LEAD = `<span class="lcorner" aria-hidden="true"></span>`; // the transcript's one drawn guide, as under a step (R5.6)
const base = p => p.replace(/\/+$/, "").split("/").pop() || p;
/* the loupe: a lens and its handle, 1px lines as the other icons */
const LOUPE = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" aria-hidden="true"><circle cx="5" cy="5" r="3.5"/><path d="M7.6 7.6l3 3"/></svg>';

/* The files block of a turn (log-items.js), from the patches netPatches kept: an Edit's or Write's, and those of a
   Bash command (bashEditDiff), a bare one being a file the shell changed with no diff. more: files the shell changed
   past its list. key: the block's stable id, which keys its lines' open diffs. A file's diff rides along hidden, for
   the preview's marks and Details. */
export function filesHTML(patches, key, more = 0, ts = null, s = null) {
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
    const lines = lineTotal(diffs);
    return { ...f, diff: diffBox(diffs, ` id="${esc(`diff-${key}-${fileSeq++}`)}" hidden`), lines, cuts: lines > DIFF_LINES, view: full => diffBox(diffs, "", full ? Infinity : DIFF_LINES) };
  });
  return filesBlockHTML(files, key, s, more + byFile.size - files.length, markAt(ts));
}

/* One block of file lines. files: [{abs, file (as the transcript shows it, `~/…`), created, add, del, diff (its hidden
   diff's markup, "" for none, the preview's), view(full) (the diff shown in place, cut unless full; absent for none),
   lines (its line count), cuts (whether it is cut)}], in order; s: the session (its folder and `files`); g: the gutter's attributes (its time). */
function filesBlockHTML(files, key, s, more = 0, g = "") {
  const total = files.length + more;
  if (!total) return "";
  const gone = new Set(s?.files?.gone || []), cwd = s?.cwd || "";
  /* each kind its word, so the heading adds up: a gone file is neither new nor changed now; `more` are the files a
     shell command changed past the list Claude Code names (bashEditDiff's moreFiles), which have no line */
  const n = { new: 0, changed: 0, gone: 0 };
  for (const f of files) n[gone.has(f.abs) ? "gone" : f.created ? "new" : "changed"]++;
  const kinds = [[n.new, "new"], [n.changed, "changed"], [n.gone, "moved or deleted"], [more, "unnamed"]].filter(([k]) => k);
  const what = kinds.length > 1 ? kinds.map(([k, w]) => `${k} ${w}`).join(", ") : kinds[0][1];
  const unnamed = more ? ` title="A command changed ${more > 1 ? `${more} more files` : "1 more file"} that Claude Code counted but didn't name"` : "";
  const lines = files.map(f => lineHTML(f, { gone: gone.has(f.abs), cwd, key }));
  /* folded, as the folded steps: the heading and a fold's quiet "(click to expand)", the hint gone while
     open; a click, or Enter or Space on it, opens every line and a second folds them. A fold like the
     steps', so their owners keep it open across a redraw and a return to the chat (transcript.js carryState,
     ui-state.js folds); a new reply's starts folded */
  return `<div class="ln tool files"><span class="g"${g}>●</span><details class="fold"><summary><span class="name">${total} file${total > 1 ? "s" : ""}</span><span class="dim"${unnamed}>: ${what}</span> <span class="hint">(click to expand)</span></summary><div class="fxs">${lines.join("")}</div></details></div>`;
}

function lineHTML(f, { gone, cwd, key }) {
  const inside = cwd && f.file.startsWith(cwd + "/");
  const name = inside ? f.file.slice(cwd.length + 1) : base(f.abs);
  const where = inside || !cwd ? "" : ` <span class="dim fw">in ${esc(base(f.abs.slice(0, f.abs.length - base(f.abs).length - 1)) || "your Mac")}</span>`;
  const changedN = f.created ? 0 : Math.max(f.add, f.del);
  const attrs = ` data-file="${esc(f.abs)}"${changedN && f.diff ? ` data-changed="${changedN}"` : ""}`;
  const lead = LEAD;
  if (gone) return `<div class="fx gone"${attrs}>${lead}<span class="fx-n">${ind("gone")}<span class="fn">${esc(name)}</span></span><span class="gw">Moved or deleted</span>${f.diff || ""}</div>`;
  const counts = f.created ? `<span class="new">new</span>` : f.add || f.del ? countsHTML(f.add, f.del) : `<span class="new">changed</span>`;
  /* the counts (or "new") toggle the diff in place, in the view an Edit step expands to (R5.6, R5.9); the name opens the file */
  const dk = `${key}|${f.abs}`, open = !!f.view && diffOpen(dk), full = diffWhole(dk);
  const fc = f.view ? `<button class="fc" type="button" data-fx="diff" data-dk="${esc(dk)}" aria-expanded="${open}" title="${open ? "Hide changes" : "Show changes"}">${counts}</button>` : `<span class="fc">${counts}</span>`;
  const shown = open ? `<div class="fx-dv">${f.view(full)}${f.cuts && !full ? `<p class="earlier more"><button type="button" data-fx="all" data-dk="${esc(dk)}">Show all ${f.lines} lines</button></p>` : ""}</div>` : "";
  return `<div class="fx"${attrs}>${lead}<span class="fx-n"><button class="fn" type="button" data-fx="open" data-path="${esc(f.abs)}">${esc(name)}</button>${where}</span>${fc}`
    + `<button class="fx-find" type="button" data-fx="reveal" title="Show in Finder" aria-label="Show in Finder">${LOUPE}</button>${f.diff || ""}${shown}</div>`;
}

/* the name's click and a path link's (path-links.js): el carries data-path, and for a file line its diff */
export function openFile(el, abs = el.dataset.path) {
  if (!abs) return;
  if (OUTSIDE.test(abs) || !previewClick(el)) request({ t: "open", path: abs }); // the preview, or the backend opens what isn't text
}

document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("#log [data-fx]"); if (!b || !current) return;
  e.preventDefault(); e.stopPropagation();
  const fx = b.closest(".fx"), abs = fx?.dataset.file;
  switch (b.dataset.fx) {
    case "open": openFile(b, abs); break;
    case "reveal": request({ t: "open", path: abs, reveal: true }); break;
    case "diff": toggleDiff(b.dataset.dk); break;
    case "all": showWholeDiff(b.dataset.dk); break;
  }
}, true);
