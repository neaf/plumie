/* Patch: brings a part of the page to new HTML by changing only the nodes that differ, for the sidebar and the
   background panel, which build their whole markup on every render. A node that reads the same stays in place, so
   its running mark keeps moving, a row under the pointer keeps its hover and a focused one its focus
   (docs/WKWebView and AppKit.md, "a rebuilt element restarts its animation"). Children are matched by their key
   attribute where they have one (a row's `data-id`, a line's `data-line`, …), else by position among the unkeyed
   ones. Ticking spans compare without their text (format.js `still`): the 1 s ticker owns it. */
import { still } from "./format.js";

const KEYS = ["data-id", "data-group", "data-gap", "data-line", "data-agent", "data-bg"];
const keyOf = n => { if (n.nodeType !== 1) return null; for (const a of KEYS) if (n.hasAttribute(a)) return a + "=" + n.getAttribute(a); return null; };
/* a node's HTML as built, its transient classes left out */
function sigOf(n, keep) {
  if (n.nodeType !== 1) return n.nodeValue;
  if (!keep.size || ![...keep].some(c => n.querySelector("." + c) || n.classList.contains(c))) return still(n.outerHTML);
  const c = n.cloneNode(true);
  for (const k of keep) { c.classList.remove(k); c.querySelectorAll("." + k).forEach(e => e.classList.remove(k)); }
  c.querySelectorAll("[class='']").forEach(e => e.removeAttribute("class")); if (c.getAttribute("class") === "") c.removeAttribute("class");
  return still(c.outerHTML);
}
/* the attributes of `to` on `from`; classes in `keep` (a tween's, a drag's) that `from` has stay */
function syncAttrs(from, to, keep) {
  for (const a of [...from.attributes]) if (!to.hasAttribute(a.name) && a.name !== "class") from.removeAttribute(a.name);
  for (const a of [...to.attributes]) if (a.name !== "class" && from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value);
  const want = [...to.classList, ...[...keep].filter(c => from.classList.contains(c))].join(" ");
  if ((from.getAttribute("class") || "") !== want) { if (want) from.setAttribute("class", want); else from.removeAttribute("class"); }
}
/* the children of `live` become those of `fresh` (a parsed element); returns whether anything changed */
export function patchKids(live, fresh, keep = new Set()) {
  const byKey = new Map(), loose = [];
  for (const n of live.childNodes) {
    if (n.inert) continue; // a line tween.js put back while it leaves: never reused, it goes and tween.js places it again
    const k = keyOf(n); if (k !== null && !byKey.has(k)) byKey.set(k, n); else loose.push(n);
  }
  const used = new Set(); let at = live.firstChild, changed = false;
  for (const f of [...fresh.childNodes]) {
    const k = keyOf(f);
    let m = k !== null ? byKey.get(k) : null;
    if (k === null && loose.length) {
      const c = loose[0];
      if (keyOf(c) === null && c.nodeType === f.nodeType && (c.nodeType !== 1 || c.tagName === f.tagName)) m = loose.shift();
    }
    if (m && !used.has(m)) {
      if (m.nodeType !== 1) { if (m.nodeValue !== f.nodeValue) { m.nodeValue = f.nodeValue; changed = true; } }
      else if (sigOf(m, keep) !== still(f.outerHTML)) {
        if (m.tagName === f.tagName) { syncAttrs(m, f, keep); patchKids(m, f, keep); }
        else { if (at === m) at = f; m.replaceWith(f); m = f; }
        changed = true;
      }
    } else { m = f; changed = true; }
    used.add(m);
    if (m === at) at = at.nextSibling; else { live.insertBefore(m, at); changed = true; }
  }
  for (const n of [...live.childNodes]) if (!used.has(n)) { n.remove(); changed = true; }
  return changed;
}
