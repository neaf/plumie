/* New chat (Plumie P2.1, P1.1): the button at the top of the sidebar, ⌘N (keys.js), and the empty chat the window
   always has when no chat is open. While an empty chat exists it shows that one instead of making a second; else it
   asks the backend for one (`newSession` with `newFolder`: it works in a new folder of its own inside the chats
   folder, made with its first message), which shows when its `session` frame arrives (main.js, `want.new`). */
import { data, isEmptyChat, select, store } from "./state.js";
import { act } from "./connection.js";
import { want, hidePastChats } from "./past-chats.js";
import { hideHelp } from "./help.js";
import { chatsDir } from "./folder-list.js";

let shown = () => {};
/* main.js: the whole page renders and the box takes the focus */
export function onNewChat(fn) { shown = fn; }

export function newChat() {
  if (document.getElementById("new").disabled) return; // greyed while Claude Code is missing (trouble.js, P1.2)
  hidePastChats(); hideHelp();
  const empty = data.find(isEmptyChat);
  if (empty) { select(empty.id); shown(); return; }
  if (want.new) return; // asked already
  /* a folder of its own in the chats folder, made with its first message; first in the list (P8.9) */
  if (act({ t: "newSession", cwd: chatsDir(), newFolder: true, first: true }, { done: ok => { if (!ok) want.new = false; } })) want.new = true;
}
/* connected with no chat open (the first launch, or the last chat closed): an empty chat, once */
export function ensureChat() {
  if (store.ui.connected && !data.length && !want.new) newChat();
}
document.getElementById("new").onclick = () => newChat();
