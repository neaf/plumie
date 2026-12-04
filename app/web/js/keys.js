/* Keys (Plumie P3, "Standard Mac keys"): the page's one keyboard dispatcher. There are no keyboard modes and no
   single-letter keys: every action is a button, and these standard Mac keys do what a button does, as extras.
   What is on top takes the keys, and nothing under it sees them: the file preview, then the image viewer, Past
   chats, Help, the Connections panel, a sidebar drag; with none of them up, the chat keys below.
   Typing always goes to the message box unless another field has focus (a card's field, the find bar, a
   group's name, the chat's name, a run's terminal). Esc closes the nearest open thing first (a card's field, the
   Actions or version list, the find bar, a question in the box, the folder list, the group list or Rename, a
   group's Edit, the rules card) and only then stops Claude. ⌘N is New chat (P2.1). */
import { current, cur, select } from "./state.js";
import { KEYS, renderSide, closeGroupEdit } from "./sidebar.js";
import { drag, dragKey } from "./dnd.js";
import { renderConv } from "./transcript.js";
import { escapeBox, stopClaude, closeChat, focusBox, leaveBash } from "./composer.js";
import { closeRules, rulesOpen } from "./rules.js";
import { pastChatsShown, pastChatsKey } from "./past-chats.js";
import { helpShown, helpKey } from "./help.js";
import { hideFolderList } from "./folder-list.js";
import { escapeHead } from "./chat-head.js";
import { newChat } from "./new-chat.js";
import { previewShown, previewKey } from "./preview.js";
import { viewer, viewerKey } from "./images.js";
import { mcpShown, mcpKey } from "./mcp-panel.js";
import { focusTerm } from "./term.js";
import { findKey, findShown, closeFind } from "./find.js";

/* top first: while one is shown it has every key */
const LAYERS = [
  { shown: previewShown, key: previewKey },
  { shown: () => !!viewer, key: viewerKey },
  { shown: pastChatsShown, key: pastChatsKey },
  { shown: helpShown, key: helpKey },
  { shown: mcpShown, key: mcpKey },
  { shown: () => !!drag?.started, key: dragKey },
];
const inField = t => /INPUT|TEXTAREA|SELECT/.test(t.tagName) || !!t.isContentEditable;

/* the window in the capture phase: before any element's own listener, so a layer's keys never reach the
   field under it */
window.addEventListener("keydown", e => {
  const top = LAYERS.find(l => l.shown());
  if (top) top.key(e); else sessionKey(e);
}, true);

/* the whole page, the sidebar and the conversation shown; the box takes the focus when nothing else has it */
export function renderAll() {
  renderSide(); renderConv();
  const a = document.activeElement;
  if (!a || a === document.body || !a.isConnected) focusBox();
}

function sessionKey(e) {
  /* ⌘F finds in the transcript; with its bar up, ⌘G and its field's Enter and Esc (find.js, P3.10) */
  if (findKey(e)) return;
  /* ⌘⇧[ and ⌘⇧] move to the previous or next session, like tabs in Safari */
  if (e.metaKey && e.shiftKey && (e.code === "BracketLeft" || e.code === "BracketRight")) { e.preventDefault(); stepSession(e.code === "BracketRight" ? 1 : -1); return; }
  /* ⌘W: Close chat, as the header's button (P3.15) */
  if (e.metaKey && !e.shiftKey && !e.altKey && !e.ctrlKey && e.key.toLowerCase() === "w") { e.preventDefault(); closeChat(); return; }
  /* ⌘N: New chat, as the sidebar's button (P2.1) */
  if (e.metaKey && !e.shiftKey && !e.altKey && !e.ctrlKey && e.key.toLowerCase() === "n") { e.preventDefault(); newChat(); return; }
  /* a run's terminal has every key but ⌘'s, Esc too, as a terminal does (bg-view.js) */
  if (e.target.id === "term-in") return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Escape") { escape(e); return; }
  /* Backspace outside a field reaches the box as a letter does: on the empty box it leaves bash mode (composer.js) */
  if (e.key === "Backspace" && !inField(e.target) && leaveBash(false)) { e.preventDefault(); return; }
  /* a field types its own keys; a focused button takes its Space and Enter */
  if (inField(e.target)) return;
  if (e.target.closest?.("button, [role=button], a[href], summary") && (e.key === " " || e.key === "Enter")) return;
  /* its folder is gone: no field to type in; "Continue in another folder" is its button (P7.8) */
  if (cur()?.gone) return;
  if (e.key.length !== 1) return;
  /* a printable key: the message box takes the focus and the key types there; a run's shell view types to its
     terminal when it takes input; a view with neither takes the key, since one left to WKWebView makes AppKit beep */
  if (focusBox() || focusTerm()) return;
  e.preventDefault();
}

/* Esc: the nearest open thing first. A field that owns its Esc (a card's text field, the find field, a group's
   name, the credentials field) keeps it; then the Actions or version list, a question in the box or a
   take-back from the terminal, bash mode (composer.js), the find bar, the rules card, and only then Claude's turn. */
function escape(e) {
  const t = e.target;
  if (inField(t) && t.id !== "msg" && !t.closest?.(".slash")) return;
  if (escapeBox() || (findShown() && (closeFind(), true)) || hideFolderList() || escapeHead() || closeGroupEdit() || (rulesOpen() && (closeRules(), true)) || stopClaude()) e.preventDefault();
}

/* ⌘⇧[ ]: the next or previous shown session, in sidebar order (KEYS, from renderSide) */
function stepSession(step) {
  if (!KEYS.length) return;
  const i = KEYS.indexOf(current);
  select(i < 0 ? KEYS[step > 0 ? 0 : KEYS.length - 1] : KEYS[(i + step + KEYS.length) % KEYS.length]); renderAll();
}
