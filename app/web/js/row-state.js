/* A chat's status in Plumie's words and marks (P8.1, P8.2), from the backend's state (status.ts sessionState), which
   stays the one derivation: this only names it, for the sidebar's row (sidebar.js) and the background panel's
   chat line (rail.js). Working: any running turn (thinking, a command, tidying up, a retry, no sign of progress;
   what it does stays on the chat's live line), the turning mark. Needs you: the two red bars; so does Signed out
   (P1.3), never "Working", and a finished turn whose connection waits on a sign-in reads "Needs you, sign-in"
   (trouble.js signInFor). Waiting for Claude: the turn is over and a helper or command still runs for it, the
   still green ring. Stopped: the grey square; Failed: the red one. Done shows only in Past chats (past-chats.js).
   A finished turn that is none of these has no word, no age and an empty mark box, as an empty chat (P1.1, P8.2;
   2026-12-04, "Completely remove your turn indicator"). The words that wait on you have how long; the moving ones
   none. */
import { isEmptyChat, signInFor } from "./state.js";
import { esc, age } from "./format.js";

/* Waiting for Claude (P8.2): the turn is over, not stopped or failed, and Claude's background work runs, as the
   backend counts it (status.ts backgroundOf: helpers, background commands and watchers). Synopia's own "Waiting"
   (`resting`, `word`) also asks the writer whether the user is blocked, and counts scheduled jobs; Plumie asks neither:
   a running helper is Waiting for Claude at once, a scheduled task alone shows no word, and the last job ending
   leaves no word again. */
const waitsForClaude = st => st.status === "idle" && !st.stopped && (st.background || 0) > 0;

export function rowState(s) {
  const st = s.state;
  if (isEmptyChat(s)) return { word: "", text: "", mark: null, tone: "grey" };
  const out = st.needsYou === "signin" || st.status === "signedout" || st.status === "refreshing";
  const r = out ? { word: "Signed out", mark: "pause", tone: "red", age: true }
    : st.light === "red" ? { word: "Needs you", mark: "pause", tone: "red", age: true }
    : st.light !== "green" && signInFor.has(s.id) ? { word: "Needs you, sign-in", mark: "pause", tone: "red", age: true }
    : st.light === "green" ? { word: "Working", mark: "work", tone: "green" }
      : waitsForClaude(st) ? { word: "Waiting for Claude", mark: "s_agent", tone: "grey" }
        : st.status === "failed" ? { word: "Failed", mark: "failed", tone: "red", age: true }
          : st.stopped ? { word: "Stopped", mark: "stopped", tone: "amber", age: true }
            : { word: "", mark: null, tone: "grey" };
  return { ...r, text: r.age ? `${esc(r.word)}, ${age(st.since)}` : esc(r.word) };
}
