/* "Copy what happened" (P7.9): one click puts a plain diagnostic text on the clipboard. The backend keeps the recent
   events as data (events.ts: names, states, scrubbed raw errors, the folder's name) and the versions; this module
   asks for them at the click (`events`), words them in Plumie's words, merges in the page's own lines (the failing
   step it shows, by its names only) and hands the text to the clipboard as a promise (ClipboardItem), so the
   click's gesture still holds when it comes; without ClipboardItem it is written once it is in. "Copied" shows
   next to the button and fades: a confirmation. The error line it sits on stays. No chat text, no path, no secret. */
import { request } from "./connection.js";
import { toast } from "./toast.js";

export const HINT = "Copies a plain text of what went wrong. Paste it into a Claude chat and ask what went wrong.";
export const HOW = "Paste this into a Claude chat and ask what went wrong.";
const COPIED_MS = 1500, WAIT_MS = 5000;
const waiting = []; // the clicks waiting for an `events` frame, oldest first

const WORD = { connected: "connected", pending: "connecting", "needs-auth": "needs sign-in", failed: "not working", disabled: "off" };
const VERB = { login: "sign in to", logout: "sign out of", reconnect: "reconnect", enable: "turn on", disable: "turn off" };
const two = n => String(n).padStart(2, "0");
const hms = at => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; };
const one = s => String(s ?? "").replace(/\s+/g, " ").trim();

/* an event as one line of words */
function what(e) {
  if (e.kind === "mcp" && e.action) return `connection ${one(e.name)}: couldn't ${VERB[e.action] || e.action}${e.fail === "timeout" ? " (the sign-in didn't finish in time)" : ""}`;
  if (e.kind === "mcp") return `connection ${one(e.name)} ${WORD[e.status] || one(e.status)}`;
  if (e.kind === "signedout") return "message not answered, signed out of Claude";
  if (e.kind === "claude") return e.found ? "Claude Code found" : "Claude Code not found";
  return one(e.kind);
}
/* the text: the versions, the hint, then every line oldest first; `extra`, the page's own [{at, folder, what}] */
export function diagText(m, extra = []) {
  const head = `Plumie ${one(m.app)}, Claude Code ${m.claude ? one(m.claude) : "not found"}${m.os ? `, macOS ${one(m.os)}` : ""}`;
  const lines = [...(m.events || []).map(e => ({ at: e.at, folder: e.folder, what: what(e), raw: e.raw })), ...extra]
    .sort((a, b) => a.at - b.at)
    .map(e => `${hms(e.at)}${e.folder ? ` folder "${one(e.folder)}":` : ""} ${e.what}${e.raw ? `\n  raw: ${one(e.raw)}` : ""}`);
  return [head, HOW, ...lines].join("\n") + "\n";
}

/* the `events` frame: to the oldest click waiting */
export function applyEvents(m) { waiting.shift()?.(m); }

export function copyWhatHappened(btn, extra = []) {
  const text = new Promise((res, rej) => {
    if (!request({ t: "events" })) { rej(new Error("offline")); return; }
    const got = m => res(diagText(m, extra));
    waiting.push(got);
    setTimeout(() => { const i = waiting.indexOf(got); if (i >= 0) { waiting.splice(i, 1); rej(new Error("timeout")); } }, WAIT_MS);
  });
  const clip = navigator.clipboard;
  const wrote = typeof ClipboardItem === "function" && clip?.write
    ? clip.write([new ClipboardItem({ "text/plain": text.then(t => new Blob([t], { type: "text/plain" })) })])
    : text.then(t => clip.writeText(t));
  wrote.then(() => copied(btn), () => toast("Couldn't copy what happened to the clipboard"));
}

function copied(btn) {
  if (!btn?.isConnected) return;
  btn.parentElement.querySelector(".copied")?.remove();
  const el = document.createElement("span");
  el.className = "copied"; el.setAttribute("role", "status"); el.textContent = "Copied";
  btn.after(el);
  setTimeout(() => { el.classList.add("fading"); setTimeout(() => el.remove(), 400); }, COPIED_MS);
}
