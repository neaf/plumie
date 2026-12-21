/* Log scroll: where the log stands after each render (transcript.js renderLog and renderStream call `settle`). It
   follows the end, goes to it after a send (`toEnd`, with a short chase of an end that grows), and keeps what you
   see in place while a question's or a permission's answer swaps the dock's card for its line in the log (`room`,
   `tail`, `held`). Owns that state; transcript.js hands it the log's render (`onRenderLog`), so no import goes back. */
import { cur, view } from "./state.js";
import * as ui from "./ui-state.js";
import { renderCard, answeredLocal, onAnswered, onSending, permSending } from "./card.js";
import { takeSent } from "./composer.js";
import { key as keyOf } from "./log-keys.js";

let renderLog = () => {};
export function onRenderLog(fn) { renderLog = fn; } // transcript.js

/* after a render: the room under an answered permission's line filled by what came, the end followed, the screen
   held as at the click while a permission's answer is on its way, and (`release`, not for a stream frame) the room
   above an answered card let go */
export function settle(log, follow, release = true) {
  fillTail(log);
  atEndAgain(log, follow);
  keepHeld(log);
  if (release && room) releaseRoom();
}

/* Send answers: the log draws the answered card at its end and goes to its end, and the dock lets its card go, in one
   task, so the log's card is where the dock's was (`was`, its box) in the next frame. In a short chat the log's
   blocks end above the box: the card keeps the room above it (its own top margin), so it still sits where it was.
   That room goes right after (`releaseRoom`): it left an empty band above the card under every later turn. */
let room = null; // the answered card that keeps room above it and the blocks under it then, until releaseRoom
onAnswered((sid, tid, was) => {
  const log = document.getElementById("log"); if (!log || cur()?.id !== sid || view) return;
  if (answeredLocal(tid)?.kind === "permission") { permAnswered(log, tid); return; }
  renderLog();
  chasing = 0; log.scrollTop = log.scrollHeight;
  renderCard();
  const el = log.querySelector(`.log-inner > [data-key="${CSS.escape(keyOf.ans(tid))}"]`);
  const off = () => was && el ? was.top - el.getBoundingClientRect().top : 0;
  for (let i = 0, o = off(); i < 2 && o > 0.25; i++, o = off()) el.style.marginTop = `${(parseFloat(el.style.marginTop) || parseFloat(getComputedStyle(el).marginTop) || 0) + o}px`; // a margin collapses with the block's above: measured again
  ui.note(log);
  if (el?.style.marginTop) { room = { el, under: new Set(keysAfter(el)) }; setTimeout(releaseRoom, ROOM_MS); }
});
const ROOM_MS = 300;
/* The card's room goes without moving what you see: the log scrolls up by the room's height, so the card stays where
   it is on screen. A log that can't scroll that far (a short chat) keeps the room until a block comes under the card,
   then lets it go. Tried after a moment, on a scroll of the log and after each render. */
const keysAfter = el => { const ks = []; for (let n = el.nextElementSibling; n; n = n.nextElementSibling) if (n.offsetHeight) ks.push(n.dataset.key); return ks; };
function releaseRoom() {
  const el = room?.el, log = document.getElementById("log");
  if (!el || !log || !el.isConnected || !el.style.marginTop) { room = null; return; }
  const kept = el.style.marginTop, top = el.getBoundingClientRect().top, was = log.scrollTop;
  el.style.marginTop = "";
  log.scrollTop += el.getBoundingClientRect().top - top;
  if (Math.abs(el.getBoundingClientRect().top - top) > 0.5 && keysAfter(el).every(k => room.under.has(k))) { el.style.marginTop = kept; log.scrollTop = was; return; }
  room = null;
  ui.note(log);
}
document.addEventListener("scroll", e => { if (e.target.id !== "log") return; if (room) releaseRoom(); if (tail) dropTail(e.target); }, true);
/* Allow once, Allow for this chat or Don't allow: the dock's card goes and the permission's line comes in, in one
   task, with what was on screen staying where it was. The block above the line keeps its place on screen (the line
   goes in under it, its step, when there, one line lower); where the log's end can't scroll that far (the dock's
   card was taller than the line, so the log's end would come down), the log keeps that much room under its blocks
   (`tail`), which the next blocks fill as they come, so the log's end stays put until they have filled it. The
   screen is as it was at the click (`held`): Claude's next lines can come before the answer is in. */
let tail = null; // { inner, sid, h: the blocks' height when the room was made, room }
let held = null; // { sid, tops: each block's top on screen at the click }, until the answer is in or fails
const blocksH = inner => inner.getBoundingClientRect().height - (parseFloat(inner.style.paddingBottom) || 0);
const topsOf = inner => new Map([...inner.children].filter(b => b.offsetHeight).map(b => [b.dataset.key, b.getBoundingClientRect().top]));
onSending(sid => {
  const log = document.getElementById("log"); if (!log || cur()?.id !== sid || view) return;
  held = { sid, tops: topsOf(log.querySelector(".log-inner")) };
});
function permAnswered(log, tid) {
  const tops = held?.sid === cur()?.id ? held.tops : topsOf(log.querySelector(".log-inner"));
  held = null;
  renderLog(); renderCard();
  holdStill(log, tops, tid);
  ui.note(log);
}
/* the block above the line (or the last one) back where it was on screen, with room under the blocks if the log's
   end can't scroll that far */
function holdStill(log, tops, tid = null) {
  const inner = log.querySelector(".log-inner");
  const kept = [...inner.children].filter(b => b.offsetHeight && tops.has(b.dataset.key));
  const line = tid && inner.querySelector(`:scope > [data-key="${CSS.escape(keyOf.perm(tid))}"]`);
  const keep = (line && kept.filter(b => b.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).pop()) || kept.pop();
  if (!keep) return;
  chasing = 0;
  const moved = () => keep.getBoundingClientRect().top - tops.get(keep.dataset.key);
  log.scrollTop += moved();
  const short = moved();
  if (short > 0.5) {
    const r = (parseFloat(inner.style.paddingBottom) || 0) + short;
    inner.style.paddingBottom = `${r}px`; log.scrollTop += moved(); tail = { inner, sid: cur()?.id, h: blocksH(inner), room: r };
  }
}
/* while the answer is on its way: each render holds the screen as at the click; a send that failed lets it go */
function keepHeld(log) {
  if (!held) return;
  if (held.sid !== cur()?.id || view || !permSending(held.sid)) { held = null; return; }
  holdStill(log, held.tops);
}
/* the room shrinks by what the blocks grew, so the log's height stays until they fill it; gone with its view */
function fillTail(log) {
  const t = tail; if (!t) return;
  if (!t.inner.isConnected || t.inner !== log.querySelector(".log-inner") || t.sid !== cur()?.id || view) { t.inner.style.paddingBottom = ""; tail = null; return; }
  const r = Math.min(log.clientHeight, Math.max(0, t.room - (blocksH(t.inner) - t.h)));
  t.inner.style.paddingBottom = r > 0.5 ? `${r}px` : "";
  if (r <= 0.5) tail = null;
}
/* scrolled up past it: the room goes, nothing on screen moving */
function dropTail(log) {
  const r = parseFloat(tail.inner.style.paddingBottom) || 0;
  if (!tail.inner.isConnected) { tail = null; return; }
  if (log.scrollTop + log.clientHeight <= log.scrollHeight - r - 1) { tail.inner.style.paddingBottom = ""; tail = null; }
}
/* after a render: the log follows its end, and where you are is noted */
function atEndAgain(log, follow) {
  const sent = follow && takeSent(id => log.querySelector(`[data-key="${CSS.escape(keyOf.q(id))}"]`) || landedBlock(id));
  if (sent) toEnd({ smooth: true }); // a message you sent at the end: you see it and the Working line (R5.5)
  /* the end it scrolls to grew meanwhile: on to the new end, within the same moment. Each render started the moment
     again, so while a reply streamed (a render every 50 ms) the log chased its end for the whole reply and pulled you
     back down when you scrolled up */
  else if (performance.now() < chasing) { const until = chasing; toEnd({ smooth: true }); chasing = until; }
  else if (follow) log.scrollTop = log.scrollHeight;
  ui.note(log); // where you are and what you saw (ui-state.js)
}
/* a sent message's prompt block, once its record replaced the sent band */
const landedBlock = id => { const o = (cur()?.outbox || []).find(q => q.id === id); return o?.landed ? document.querySelector(`#log [data-key="${CSS.escape(keyOf.you(o.landed))}"]`) : null; };
/* G, and a message you send: the end of the log. `smooth` scrolls there (a jump with reduced motion), and for a
   moment after, a render that makes the log longer scrolls on to its new end */
let chasing = 0;
export function toEnd({ smooth = false } = {}) {
  const log = document.getElementById("log"); if (!log) return;
  smooth &&= !matchMedia("(prefers-reduced-motion: reduce)").matches;
  chasing = smooth ? performance.now() + 600 : 0;
  if (smooth) log.scrollTo({ top: log.scrollHeight, behavior: "smooth" }); else log.scrollTop = log.scrollHeight;
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") ui.note(document.getElementById("log")); });
