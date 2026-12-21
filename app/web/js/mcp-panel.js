/* Connections (Plumie P6, decisions 21 and 23; the MCP panel, FR-BOX-05, R5.15): "Connections" in the chat
   header's menu opens this list over the chat, in its place under the header, and "Close" (or the button again, or Esc)
   brings the chat back as it was. The backend owns what it shows (mcp.ts): each connection's status, the action
   running on it, its last action's error, sent whole as one `mcp` frame per chat; this module keeps the last
   frame of every chat (the chat's error lines read it too, trouble.js) and draws the shown one.
   A row: a mark whose shape carries the status, its word (Connected, Connecting, Needs sign-in, Not working,
   Off), a second line when there is something to say, and only the buttons its state allows. "Sign in" waits on
   the row ("Waiting for the browser…", the turning mark, Cancel); success shows "Signed in", which fades. A failed
   action leaves one sentence on its row until the next action on it. A folder's shared connection says "Shared
   by this folder". The header button carries no mark (decision 23). */
import { request, act } from "./connection.js";
import { esc } from "./format.js";
import { ind } from "./marks.js";
import { current, perChat, rekeyIn, dropIn } from "./state.js";
import { OFFICIAL } from "./official.js";
import { copyWhatHappened, HINT } from "./diag-copy.js";
import { registerHeaderSlot } from "./chat-head.js";

export const mp = { el: null, sid: null, details: new Set(), signing: new Set(), signed: new Map(), ro: null };
const frames = new Map(); // sid -> its last `mcp` frame
export const mcpOf = sid => frames.get(sid) || null;
/* the list open for a chat, its rows' Details and sign-ins, and its last frame follow a new id; a closed chat's go,
   with the list when it shows that chat (state.js perChat) */
perChat({
  rekey(from, to) {
    if (mp.sid === from) mp.sid = to;
    for (const c of [frames, mp.details, mp.signing, mp.signed]) rekeyIn(c, from, to);
    const f = frames.get(to); if (f) frames.set(to, { ...f, sid: to });
  },
  drop(sid) {
    if (mp.sid === sid) { hideMcp(); mp.sid = null; }
    dropIn(mp.signed, sid, clearTimeout);
    for (const c of [frames, mp.details, mp.signing]) dropIn(c, sid);
  },
});
const SIGNED_MS = 2600, FADE_MS = 400;

/* status -> [mark, word, class] */
const STATUS = {
  connected: ["s_agent", "Connected", "ok"],
  pending: ["work", "Connecting", "busy"],
  "needs-auth": ["creds", "Needs sign-in", "lock"],
  failed: ["failed", "Not working", "bad"],
  disabled: ["mcp_off", "Off", "off"],
};
const BUSY = { login: "Waiting for the browser…", logout: "Signing out…", reconnect: "Reconnecting…", enable: "Turning on…", disable: "Turning off…" };
const TERMINAL = "This chat is open in Terminal, so its connections are changed there.";
const UNREAD = "Plumie couldn't read this chat's connections.";
const VERB = { login: "sign in to", logout: "sign out of", reconnect: "reconnect", enable: "turn on", disable: "turn off" };
const bare = s => String(s || "").trim().replace(/\.$/, "");
/* a row's last action's error (mcp.ts Fail), as one sentence */
export function failText(r) {
  const f = r.fail; if (!f) return "";
  if (f.kind === "timeout") return `Signing in to ${r.name} didn't finish within ${f.minutes || 5} minutes.`;
  if (f.kind === "reconnect") return `Signed in, but ${r.name} didn't reconnect${f.why ? `: ${bare(f.why)}` : ""}.`;
  if (f.kind === "noanswer") return `Couldn't ${VERB[f.action] || f.action} ${r.name}: it didn't answer in time.`;
  if (f.kind === "unread") return `Couldn't ${VERB[f.action] || f.action} ${r.name}: Plumie couldn't reach it.`;
  return `Couldn't ${VERB[f.action] || f.action} ${r.name}${f.why ? `: ${bare(f.why)}` : ""}.`;
}
export const LABEL = { cancel: "Cancel", login: "Sign in", logout: "Sign out", reconnect: "Reconnect", enable: "Turn on", disable: "Turn off", details: "Details" };

/* the buttons a row's state allows (storyboard, scenario 1), in one order */
export function actionsOf(r) {
  if (r.busy) return r.busy === "login" ? ["cancel"] : [];
  switch (r.status) {
    case "connected": return [...(r.signIn ? ["logout"] : []), ...(r.reconnect ? ["reconnect"] : []), "disable"];
    case "pending": return ["disable"];
    case "needs-auth": return [...(r.signIn ? ["login"] : r.reconnect ? ["reconnect"] : []), "disable"];
    case "failed": return [...(r.reconnect ? ["reconnect"] : r.signIn ? ["login"] : []), ...(r.raw ? ["details"] : []), "disable"];
    case "disabled": return ["enable"];
    default: return [];
  }
}
/* one action on one connection, from the list or a chat's line; its outcome comes as `mcp`. The backend acks it once
   it ran, a sign-in after the browser flow (mcp.ts LOGIN_TIMEOUT_MS, 5 minutes): the ack may take that long. */
const MCP_ACK_MS = 6 * 60_000;
export function connAction(sid, name, action) {
  if (action === "details") { const k = `${sid}|${name}`; if (mp.details.has(k)) mp.details.delete(k); else mp.details.add(k); draw(); return; }
  act({ t: "mcpAction", sid, name, action }, { ackMs: MCP_ACK_MS });
}

export const mcpShown = () => !!mp.el?.isConnected;

/* the item in the header's chat menu, in its `connections` slot (chat-head.js), no mark; the list's Close is its pressed state */
const connectionsButton = () => `<button class="hm-it" type="button" role="menuitem" tabindex="-1" data-connections data-k="connections" title="This chat's connections"><span>Connections</span></button>`;
registerHeaderSlot("connections", connectionsButton);

export function showMcp(sid) {
  const thread = document.querySelector("#conv .thread"), head = thread?.querySelector(".c-head");
  if (!sid || !thread || !head) return;
  if (!mcpShown()) {
    mp.el?.remove();
    thread.insertAdjacentHTML("beforeend", `
      <section class="conns" id="mcp-list" role="dialog" aria-label="Connections">
        <header class="cn-head"><b>Connections</b><span class="for">for this chat</span><button class="btn" type="button" id="mcp-close">Close</button></header>
        <p class="cn-note" id="mcp-note" hidden></p>
        <div class="cn-rows" id="mcp-rows"></div>
        <footer class="cn-foot"><span class="sp" id="mcp-count"></span><a class="lnk" href="${OFFICIAL.connections}" title="The Claude Code page on adding a connection, in your browser">How to add a connection</a></footer>
      </section>`);
    mp.el = document.getElementById("mcp-list");
    /* it lies over everything under the header, which changes its height as the title or the now line change */
    const place = () => { if (mp.el) mp.el.style.top = `${head.offsetTop + head.offsetHeight}px`; };
    place();
    mp.ro?.disconnect(); mp.ro = new ResizeObserver(place); mp.ro.observe(head);
  }
  if (mp.sid !== sid) mp.details.clear();
  mp.sid = sid;
  draw();
  document.activeElement?.blur?.();
  request({ t: "mcp", sid });
}
export function hideMcp() {
  mp.ro?.disconnect(); mp.ro = null;
  mp.el?.remove(); mp.el = null;
}

/* a new hello: the shown list asks again (a frame lost with the old socket never comes) */
export function mcpAgain() { if (mcpShown() && mp.sid) request({ t: "mcp", sid: mp.sid }); }

export function applyMcp(m) {
  /* a sign-in that ended well: "Signed in" on its row for a while (a confirmation, so it fades). Its end comes
     over a few frames (busy gone, then the status read again), so a sign-in seen is kept until one settles it. */
  for (const r of m.servers || []) {
    const k = `${m.sid}|${r.name}`;
    if (r.busy === "login") { mp.signing.add(k); continue; }
    if (!mp.signing.has(k) || r.busy) continue;
    if (r.status === "connected" && !r.fail) {
      mp.signing.delete(k);
      clearTimeout(mp.signed.get(k));
      mp.signed.set(k, setTimeout(() => {
        document.querySelector(`#mcp-rows .cr[data-name="${CSS.escape(r.name)}"] .sub.okm`)?.classList.add("fading");
        mp.signed.set(k, setTimeout(() => { mp.signed.delete(k); draw(); }, FADE_MS));
      }, SIGNED_MS));
    } else if (!m.reading || r.fail) mp.signing.delete(k);
  }
  frames.set(m.sid, m);
  if (m.sid === mp.sid) draw();
}

/* a row's second lines: where it comes from, then what to know now */
function subs(sid, r) {
  const out = [];
  if (r.scope === "project") out.push(["", "Shared by this folder"]);
  if (r.busy === "login") out.push(["", "Finish signing in in your browser."]);
  else if (r.fail) out.push(["err", failText(r)]);
  else if (mp.signed.has(`${sid}|${r.name}`)) out.push(["okm", "Signed in"]);
  else if (!r.busy && r.status === "failed") out.push(["err", `${r.name} stopped answering.`]);
  else if (!r.busy && r.status === "needs-auth" && r.signIn) out.push(["", "Sign in through your browser to use it."]);
  return out;
}
function rowHTML(sid, r, buttons) {
  const [mark, word, cls] = r.busy ? ["work", BUSY[r.busy] || "Working…", "busy"] : STATUS[r.status] || ["stopped", r.status, "off"];
  const open = mp.details.has(`${sid}|${r.name}`);
  const acts = !buttons ? "" : actionsOf(r).map(a => a === "details"
    ? `<button class="btn" type="button" data-act="details" aria-expanded="${open}">${open ? "Hide details" : "Details"}</button>`
    : `<button class="btn" type="button" data-act="${a}">${LABEL[a]}</button>`).join("")
    + (r.fail ? `<button class="btn" type="button" data-copy title="${esc(HINT)}">Copy what happened</button>` : "");
  return `<div class="cr st-${esc(cls)}" data-name="${esc(r.name)}">
    <span class="g">${ind(mark)}</span><div class="tx"><div class="nl"><span class="nm" title="${esc(r.name)}">${esc(r.name)}</span><span class="wd">${esc(word)}</span></div>
    ${subs(sid, r).map(([c, t]) => `<div class="sub ${c}">${esc(t)}</div>`).join("")}
    ${open && r.raw ? `<div class="raw">${esc(r.raw)}</div>` : ""}</div>
    <div class="bt">${acts}</div></div>`;
}

function draw() {
  if (!mcpShown()) return;
  const f = frames.get(mp.sid), box = document.getElementById("mcp-rows"), note = document.getElementById("mcp-note"), count = document.getElementById("mcp-count");
  /* the backend's sentences are its own; the list says these in Plumie's words. A row's error is on its row, so the
     panel's `error` shows only when no row has one (its status couldn't be read) */
  const servers = f?.servers || [], lost = !f?.note && !!f?.error && !servers.some(r => r.fail);
  const say = f?.note ? TERMINAL : lost ? UNREAD : "";
  note.textContent = say; note.hidden = !say; note.classList.toggle("err", lost);
  count.textContent = servers.length > 3 ? `${servers.length} connections` : "";
  if (!servers.length) {
    /* a failed read (the chat closed meanwhile, router.ts) says so in the note, and nothing more */
    box.innerHTML = f?.note || lost ? "" : `<p class="cn-empty">${!f || f.reading ? "Reading this chat's connections…" : "This chat has no connections."}</p>`;
    return;
  }
  box.innerHTML = servers.map(r => rowHTML(mp.sid, r, !f.note)).join(""); // a terminal holds the chat: its rows, no buttons
}

/* Connections, the chat menu's item and the box's list (composer.js): opens the list, or closes it when it shows */
export function toggleMcp() { if (mcpShown()) hideMcp(); else showMcp(current); }

/* one click handler: the header's button, the list's Close, a row's buttons */
document.addEventListener("click", e => {
  const t = e.target.closest?.("[data-connections], #mcp-close, #mcp-rows [data-act], #mcp-rows [data-copy]"); if (!t) return;
  if (t.matches("[data-connections]")) { toggleMcp(); return; }
  if (t.id === "mcp-close") { hideMcp(); return; }
  const name = t.closest(".cr")?.dataset.name; if (!name || !mp.sid) return;
  if (t.matches("[data-copy]")) copyWhatHappened(t);
  else connAction(mp.sid, name, t.dataset.act);
});

/* its keys while it is shown (keys.js: the layer over the chat's keys): Esc closes; Tab, Enter and Space work its
   buttons; a letter does nothing (no keyboard modes), and is taken so AppKit doesn't beep */
export function mcpKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) { if (e.metaKey && e.shiftKey && /^Bracket(Left|Right)$/.test(e.code)) e.preventDefault(); return; }
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); hideMcp(); return; }
  if (e.key === "Tab" || ((e.key === "Enter" || e.key === " ") && e.target.closest?.("button, a[href]"))) return;
  if (e.key.length !== 1) return;
  e.preventDefault(); e.stopPropagation();
}
