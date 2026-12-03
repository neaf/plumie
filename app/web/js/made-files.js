/* The files Claude made, under the reply that made them (Plumie P5.2 to P5.7, prototype/plumie/files-storyboard.html).
   A heading line ("2 files: 1 new, 1 changed"), then a line per file: its name (its path inside the chat's folder, or
   its name and "in <folder>" outside it), its kind and "new" or "changed", and under it Open, Show in Finder and Copy
   file, always drawn. The first FIRST show, then "Show N more". A created file the backend lists as Ready for you
   (made-files.ts, the session's `files.ready`) has the blue mark, "Ready for you" and "Done reading"; one it lists as
   gone (`files.gone`) is grey with a dashed square, "Moved or deleted" and no buttons.
   Open (openFile, also a path link's plain click, path-links.js): a page to the browser, an image or a document to
   its usual app (`open`), anything else to the preview, which marks what Claude changed (preview.js). Open and Done
   reading send `fileRead`, the only two that clear Ready for you. Show in Finder is `open {reveal}`. Copy file asks
   the shell (WebView.swift `copyFile`) to put the file on the pasteboard; in a browser, with no shell, its path. */
import { request, act } from "./connection.js";
import { current, cur } from "./state.js";
import { esc } from "./format.js";
import { ind } from "./marks.js";
import { previewClick } from "./preview.js";
import { toast } from "./toast.js";

export const FIRST = 5; // P5.2, decision 24
const COPIED_MS = 1500;
const shownAll = new Set(); // the file blocks whose "Show N more" was clicked, by block key, so a redraw keeps them open
export const copied = { path: null }; // the last file Copy file asked for (the test API)

/* the kind P5.2 names, by the file's name */
const KINDS = [["Page", /\.html?$/i], ["Image", /\.(png|jpe?g|gif|webp|svg|heic|tiff?|bmp)$/i],
  ["Document", /\.(pdf|rtf|docx?|xlsx?|pptx?|odt|ods|odp|pages|numbers|key|epub)$/i]];
export const kindOf = abs => (KINDS.find(([, re]) => re.test(abs)) || ["Text"])[0];
const base = p => p.replace(/\/+$/, "").split("/").pop() || p;

/* One block of file lines. files: [{abs, file (as the transcript shows it, `~/…`), created, add, del, diff (its hidden
   diff's markup, "" for none)}], in order; s: the session (its folder and `files`); g: the gutter's attributes (its time). */
export function filesBlockHTML(files, key, s, more = 0, g = "") {
  const total = files.length + more;
  if (!total) return "";
  const ready = new Set(s?.files?.ready || []), gone = new Set(s?.files?.gone || []), cwd = s?.cwd || "";
  const made = files.filter(f => f.created).length, changed = files.length - made;
  const what = made && changed ? `${made} new, ${changed} changed` : made ? "new" : "changed";
  const all = shownAll.has(key);
  const lines = files.map((f, i) => lineHTML(f, { ready: f.created && ready.has(f.abs) && !gone.has(f.abs), gone: gone.has(f.abs), cwd, hidden: !all && i >= FIRST })).join("");
  const rest = files.length - FIRST;
  const moreBtn = rest > 0 && !all ? `<div class="fx fx-more"><span></span><div class="fx-b"><button class="btn" type="button" data-fx="more" data-key="${esc(key)}">Show ${rest} more</button></div></div>` : "";
  const unlisted = more ? `<div class="fx"><span class="dim" aria-hidden="true">⎿</span><div class="fx-l"><span class="dim">and ${more} more file${more > 1 ? "s" : ""}</span></div></div>` : "";
  return `<div class="ln tool files"><span class="g"${g}>●</span><div><span class="name">${total} file${total > 1 ? "s" : ""}</span> <span class="dim">${what}</span>${lines}${moreBtn}${unlisted}</div></div>`;
}

function lineHTML(f, { ready, gone, cwd, hidden }) {
  const inside = cwd && f.file.startsWith(cwd + "/");
  const name = inside ? f.file.slice(cwd.length + 1) : base(f.abs);
  const where = inside || !cwd ? "" : `, in ${base(f.abs.slice(0, f.abs.length - base(f.abs).length - 1)) || "your Mac"}`;
  const word = `${kindOf(f.abs)}, ${f.created ? "new" : "changed"}${where}`;
  const changedN = f.created ? 0 : Math.max(f.add, f.del);
  const attrs = ` data-file="${esc(f.abs)}"${changedN && f.diff ? ` data-changed="${changedN}"` : ""}${hidden ? " hidden" : ""}`;
  if (gone) return `<div class="fx gone"${attrs}><span class="dim" aria-hidden="true">⎿</span><div class="fx-l">${ind("gone")}<span class="fn">${esc(name)}</span><span class="gw">Moved or deleted</span></div>${f.diff || ""}</div>`;
  return `<div class="fx${ready ? " ready" : ""}"${attrs}><span class="dim" aria-hidden="true">⎿</span><div class="fx-l">${ready ? ind("review") : ""}<span class="fn">${esc(name)}</span><span class="dim fk">${esc(word)}</span>${ready ? `<span class="rdy">Ready for you</span>` : ""}</div>
    <div class="fx-b"><button class="btn" type="button" data-fx="open" data-path="${esc(f.abs)}">Open</button><button class="btn" type="button" data-fx="reveal">Show in Finder</button><button class="btn" type="button" data-fx="copy">Copy file</button>${ready ? `<button class="btn" type="button" data-fx="read">Done reading</button>` : ""}</div>${f.diff || ""}</div>`;
}

/* Open, for a file line's button and a path link (path-links.js): el carries data-path, and for a file line its diff */
export function openFile(el, abs = el.dataset.path) {
  if (!abs) return;
  const k = kindOf(abs);
  if (k === "Text" && previewClick(el)) {} // the preview, or the backend opens what isn't text
  else request({ t: "open", path: abs });
  readFile(abs);
}
/* no longer Ready for you: only for a file the shown chat lists as ready */
function readFile(abs) {
  const s = cur();
  if (s && (s.files?.ready || []).includes(abs)) act({ t: "fileRead", sid: s.id, path: abs });
}
function copyFile(btn, abs) {
  copied.path = abs;
  const shell = globalThis.webkit?.messageHandlers?.copyFile;
  const done = () => {
    btn.textContent = "Copied"; btn.classList.add("ok");
    clearTimeout(btn._done); btn._done = setTimeout(() => { btn.textContent = "Copy file"; btn.classList.remove("ok"); }, COPIED_MS);
  };
  if (shell) { shell.postMessage(abs); done(); return; }
  navigator.clipboard.writeText(abs).then(done, () => toast("Couldn't copy the file")); // a browser has no shell: the path, as text
}

document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("#log [data-fx]"); if (!b || !current) return;
  e.preventDefault(); e.stopPropagation();
  const fx = b.closest(".fx"), abs = fx?.dataset.file;
  switch (b.dataset.fx) {
    case "open": openFile(b, abs); break;
    case "reveal": request({ t: "open", path: abs, reveal: true }); break;
    case "copy": copyFile(b, abs); break;
    case "read": readFile(abs); break;
    case "more": {
      shownAll.add(b.dataset.key);
      const block = b.closest(".files");
      block.querySelectorAll(".fx[hidden]").forEach(l => { l.hidden = false; });
      fx.remove();
      break;
    }
  }
}, true);
