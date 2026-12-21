/* New chat (Plumie P2.1, P1.1): the button at the sidebar's foot, ⌘N (keys.js), and the empty chat the window
   always has when no chat is open. While a new chat with no folder yet exists it shows that one instead of making a
   second; else it asks the backend for one (`newSession` with no folder: none is chosen for you, decision 45), which
   shows by the id its ack names (past-chats.js showWhenThere). Either way, it opens the folder list with the focus
   in it (folder-list.js askFolder; the box takes typing only after the pick, decision 57). A new chat with its folder
   picked is a chat of the sidebar like any other (decision 57): New chat makes another. */
import { data, needsFolder, select, store } from "./state.js";
import { act } from "./connection.js";
import { showWhenThere, hidePastChats } from "./past-chats.js";

let shown = () => {};
let asking = false; // a newSession sent and not acked yet: a second press makes no second chat
/* main.js: the whole page renders and the box takes the focus */
export function onNewChat(fn) { shown = fn; }

export function newChat() {
  if (document.getElementById("new").disabled) return; // greyed while Claude Code is missing (trouble.js, P1.2)
  hidePastChats();
  const empty = data.find(needsFolder);
  if (empty) { select(empty.id); shown(); return; }
  if (asking) return; // asked already
  /* no folder until you pick one; first in the list (P8.9) */
  asking = act({ t: "newSession", cwd: "", first: true }, { done: (ok, _error, res) => { asking = false; if (ok) showWhenThere(res?.sid, () => shown()); } });
}
/* connected with no chat open (the first launch, or the last chat closed): an empty chat, once */
export function ensureChat() {
  if (store.ui.connected && !data.length && !asking) newChat();
}
document.getElementById("new").onclick = () => newChat();
