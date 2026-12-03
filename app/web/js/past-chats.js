/* Past chats (Plumie P8.3, P8.2): the "Past chats" button under the list opens them in the conversation card's place,
   with a search field and "Back to chat". The rows are the backend's listSessions() (sessions.ts searchRecent):
   newest first, each with the grey check of Done (shown only here), its title, its folder's name and its day.
   Typing searches every past chat in the backend with the one matcher (fuzzy.js). When nothing matches, one plain
   line says so and the field keeps its text. A click on a row (or ↑↓ and Enter, as extras) opens it: it is back in
   the list, in its old group, and shows; it resumes on its first message. Esc is Back to chat. The rows on screen
   get one gone check per opening ("Moved or deleted"). New chat and the opened chat both show when their `session`
   frame arrives (main.js, `want`). */
import { request, act } from "./connection.js";
import { esc } from "./format.js";
import { ind } from "./marks.js";
import { folderName } from "./state.js";

/* the chat asked for, until it arrives: a new one (any `new-` id) or the id opened. A refused or failed ack
   clears it, so a later frame doesn't switch the view. */
export const want = { new: false, open: null };
export const openList = { el: null, rows: [], sel: 0, filter: "", loading: false, failed: false, timer: null, totals: null, gone: new Map(), asked: new Set() };

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
/* a past chat's day: Today, Yesterday, else "28 Nov" (with the year when it isn't this one) */
function dayOf(ts) {
  const d = new Date(ts), now = new Date(), start = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString([], { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

export function showPastChats() {
  if (!openList.el) {
    document.querySelector(".app").insertAdjacentHTML("beforeend", `
      <div class="open-list past-view" id="past-view" role="dialog" aria-labelledby="pc-title">
        <section class="panel past-panel">
          <header class="c-head"><h2 class="c-title" id="pc-title">Past chats</h2><p class="c-now" id="pc-meta">Chats you closed, newest first</p>
            <div class="c-acts"><button class="btn quiet" type="button" id="pc-back">Back to chat</button></div></header>
          <input class="search" id="pc-q" type="search" autocomplete="off" spellcheck="false" placeholder="Search past chats" aria-label="Search past chats" aria-controls="pc-list">
          <div class="pcs" id="pc-list" role="listbox" aria-label="Past chats"></div>
          <p class="pc-note" id="pc-note" hidden></p>
        </section>
      </div>`);
    openList.el = document.getElementById("past-view"); // not "past": the rail's list of what ended has that id
    const inp = document.getElementById("pc-q");
    inp.addEventListener("input", () => {
      openList.filter = inp.value; openList.sel = 0;
      clearTimeout(openList.timer); openList.timer = setTimeout(askRecent, 120);
    });
    document.getElementById("pc-list").addEventListener("click", e => { const it = e.target.closest(".pc"); if (it) pickRecent(+it.dataset.i); });
    document.getElementById("pc-list").addEventListener("scroll", () => { clearTimeout(openList.scrollTimer); openList.scrollTimer = setTimeout(checkOnScreen, 150); });
    document.getElementById("pc-back").addEventListener("click", () => hidePastChats());
  }
  openList.el.hidden = false;
  document.getElementById("past-chats")?.setAttribute("aria-pressed", "true");
  const inp = document.getElementById("pc-q");
  inp.value = openList.filter = ""; openList.sel = 0; openList.rows = []; openList.totals = null;
  openList.gone = new Map(); openList.asked = new Set(); // one check per row on screen, per opening
  askRecent();
  inp.focus();
}
/* what a reload had open (ui-state.js), with its search */
export function restorePastChats(filter) {
  showPastChats();
  if (filter) { document.getElementById("pc-q").value = openList.filter = filter; askRecent(); }
}
export const pastChatsShown = () => Boolean(openList.el && !openList.el.hidden);
/* Back to chat (its button, Esc, a row of the list, New chat); false when they weren't shown */
export function hidePastChats() {
  if (!pastChatsShown()) return false;
  openList.el.hidden = true; clearTimeout(openList.timer);
  document.getElementById("pc-q").blur();
  document.getElementById("past-chats")?.setAttribute("aria-pressed", "false");
  return true;
}
/* asks for the list; offline the list says it could not be read, so it never stays on "Reading…" */
function askRecent() {
  openList.failed = !request({ t: "listRecent", filter: openList.filter }); openList.loading = !openList.failed;
  draw();
}
/* a new hello: a list still reading or refused offline asks again (a reply lost with the old socket never comes) */
export function recentAgain() { if (pastChatsShown() && (openList.loading || openList.failed)) askRecent(); }

/* the backend's reply; a reply for an older search is dropped */
export function applyRecent(m) {
  if (!pastChatsShown() || (m.filter || "") !== openList.filter) return;
  openList.rows = m.sessions || []; openList.loading = false; openList.failed = Boolean(m.error);
  if (typeof m.total === "number") openList.totals = { total: m.total, folders: m.folders ?? 0, matched: m.matched ?? 0 };
  openList.sel = Math.min(openList.sel, Math.max(0, openList.rows.length - 1));
  draw();
}
/* the gone checks' replies (main.js) */
export function applyOpenFolderState(m) {
  for (const st of m.states || []) openList.gone.set(st.path, Boolean(st.gone));
  if (pastChatsShown()) draw();
}
function checkOnScreen() {
  const box = document.getElementById("pc-list"); if (!box || !pastChatsShown()) return;
  const top = box.scrollTop, bottom = top + box.clientHeight, paths = [];
  box.querySelectorAll(".pc").forEach(el => {
    if (el.offsetTop + el.offsetHeight < top || el.offsetTop > bottom) return;
    const p = openList.rows[+el.dataset.i]?.cwd;
    if (p && !openList.asked.has(p)) { openList.asked.add(p); paths.push(p); }
  });
  if (paths.length) request({ t: "checkFolders", paths });
}
function draw() {
  const box = document.getElementById("pc-list"); if (!box) return;
  const { rows, sel } = openList, t = openList.totals;
  document.getElementById("pc-meta").textContent = t ? `${plural(t.total, "chat")} you closed, newest first` : "Chats you closed, newest first";
  const note = document.getElementById("pc-note");
  note.textContent = !t || openList.loading || !rows.length ? "" : openList.filter ? (t.matched > rows.length ? `The best ${rows.length} of ${t.matched} that match show.` : "")
    : t.total > rows.length ? `The newest ${rows.length} of ${t.total} show. Search to find the others.` : "";
  note.hidden = !note.textContent;
  if (!rows.length) {
    box.innerHTML = `<p class="none">${openList.failed ? "Plumie couldn't read your past chats. Go back to the chat and try again."
      : openList.loading ? "Reading your past chats…"
      : openList.filter ? `No past chats match “${esc(openList.filter)}”.` : "No past chats yet."}</p>`;
    return;
  }
  box.innerHTML = rows.map((r, i) => {
    const gone = openList.gone.get(r.cwd) === true;
    return `<div class="pc" role="option" data-i="${i}" aria-selected="${i === sel}" title="Open this chat">${ind("done")}<span class="t">${esc(r.title)}</span>`
      + `<span class="f${gone ? " gone" : ""}">${gone ? "Folder moved or deleted" : esc(folderName(r.cwd))}${r.terminal ? ", open in Terminal" : ""}</span><span class="d">${esc(dayOf(r.lastModified))}</span></div>`;
  }).join("");
  box.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  checkOnScreen();
}
function pickRecent(i) {
  const r = openList.rows[i]; if (!r) return;
  if (!act({ t: "openSession", sid: r.id }, { done: ok => { if (!ok && want.open === r.id) want.open = null; } })) return; // the list stays, to try again
  want.open = r.id; hidePastChats();
}
/* its keys while it is shown (keys.js: the layer over the chat's keys); the rest type into the search */
export function pastChatsKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) { if (e.metaKey && e.shiftKey && /^Bracket(Left|Right)$/.test(e.code)) e.preventDefault(); return; }
  const n = openList.rows.length;
  const move = step => { if (n) { openList.sel = (openList.sel + step + n) % n; draw(); } };
  if (e.key === "Escape") hidePastChats();
  else if (e.key === "Enter") pickRecent(openList.sel);
  else if (e.key === "ArrowDown") move(1);
  else if (e.key === "ArrowUp") move(-1);
  else return;
  e.preventDefault(); e.stopPropagation();
}
document.getElementById("past-chats").onclick = () => { if (pastChatsShown()) hidePastChats(); else showPastChats(); };
