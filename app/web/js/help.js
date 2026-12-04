/* Help (Plumie P8.6): the "Help" button in the sidebar's footer opens one page on how the controls work, in the
   conversation card's place, with "Back to chat" (Esc too, keys.js). It names each control and what it does, in
   Plumie's words, and never says what to use Claude for (principle 7). It holds no state of its own: Past chats,
   a row's click and New chat close it (sidebar.js, new-chat.js), and opening it closes Past chats. */
import { hidePastChats } from "./past-chats.js";
import { HOW } from "./diag-copy.js";
import { esc } from "./format.js";

/* [heading, [[control, what it does], …]], in the order a chat goes */
const PARTS = [
  ["Chats", [
    ["New chat", "Starts a chat. It works in a new folder of its own, in the Plumie folder. ⌘N does the same."],
    ["Change", "Above the message box, before the first message: picks the folder the chat works in. Add a folder… adds one of yours to the list."],
    ["Past chats", "The chats you closed. Search them, then click one to open it again."],
    ["Edit", "On a group's heading: rename the group, move it up or down, or remove it."],
  ]],
  ["Writing to Claude", [
    ["Send", "Gives Claude your message. Enter sends; Shift+Enter starts a new line."],
    ["Attach", "Adds files or pictures to your message. Pasting or dropping them does the same."],
    ["Actions", "Lists what your Claude can do on request, and what is built into Claude. Pick one, add what it's for, and press Send."],
    ["Claude version", "The button beside Actions, named for the version that runs and how hard it thinks: picks the Claude version for this chat, and how hard it thinks."],
    ["Stop", "Stops Claude's work in this chat. Esc does the same. Messages Claude hadn't read go back into the box."],
    ["Send now", "Gives Claude the messages under \"Claude reads this next\" at once."],
  ]],
  ["When Claude asks you", [
    ["The card above the box", "Says what Claude needs. Click your answer; Back and Next move between questions, and Send answers sends them."],
    ["Allow once, Allow for this chat, Don't allow", "Answer a permission. Allow for this chat is forgotten when you close the chat."],
    ["Approve, Ask for changes", "Answer a plan."],
  ]],
  ["The chat's header", [
    ["Close chat", "Moves the chat to Past chats. ⌘W does the same."],
    ["The arrow beside Close chat", "Opens the chat's menu: Find, Rename… and Connections."],
    ["Find", "Finds words in the chat. ⌘F does the same."],
    ["Rename…", "Gives the chat a name of your own."],
    ["Connections", "The places Claude can look in for you, with Sign in, Reconnect and Turn off."],
    ["Open folder", "Shows the chat's folder in Finder."],
    ["Move to group…", "Puts the chat in a group of the list."],
  ]],
  ["What Claude made", [
    ["Open", "Opens a file Claude made or changed."],
    ["Show in Finder, Copy file", "Show the file in Finder, or copy it to paste somewhere else."],
    ["Done reading", "Clears \"Ready for you\" from a file."],
  ]],
  ["When something goes wrong", [
    ["Copy what happened", `Copies a plain text of what went wrong, without your chats. ${HOW}`],
    ["Details", "Shows the message behind a line, as Claude gave it."],
    ["Try again", "Tries the same thing once more."],
  ]],
];

let el = null;

function build() {
  document.querySelector(".app").insertAdjacentHTML("beforeend", `
    <div class="open-list help-view" id="help-view" role="dialog" aria-labelledby="help-title" hidden>
      <section class="panel help-panel">
        <header class="c-head"><h2 class="c-title" id="help-title">Help</h2><p class="c-now">What each button does</p>
          <div class="c-acts"><button class="btn quiet" type="button" id="help-back">Back to chat</button></div></header>
        <div class="help-body" tabindex="-1">${PARTS.map(([h, rows]) => `<h3>${esc(h)}</h3><dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`).join("")}</div>
      </section>
    </div>`);
  el = document.getElementById("help-view");
  document.getElementById("help-back").addEventListener("click", () => hideHelp());
}

export const helpShown = () => Boolean(el && !el.hidden);
export function showHelp() {
  hidePastChats();
  if (!el) build();
  el.hidden = false;
  document.getElementById("help")?.setAttribute("aria-pressed", "true");
  el.querySelector(".help-body").focus({ preventScroll: true });
}
/* Back to chat (its button, Esc, a row, New chat, Past chats); false when it wasn't shown */
export function hideHelp() {
  if (!helpShown()) return false;
  el.hidden = true;
  document.getElementById("help")?.setAttribute("aria-pressed", "false");
  return true;
}
/* its keys while it is shown (keys.js): Esc is Back to chat; the rest scroll the page as usual */
export function helpKey(e) {
  if (e.key !== "Escape") return;
  e.preventDefault(); e.stopPropagation(); hideHelp();
}
document.getElementById("help").onclick = () => { if (helpShown()) hideHelp(); else showHelp(); };
document.getElementById("past-chats").addEventListener("click", () => hideHelp());
