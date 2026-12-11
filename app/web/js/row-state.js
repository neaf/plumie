/* A chat's status in Plumie's words, with Synopia's marks and details (R4.2, R8.2, Plumie P8.2, decision 30), from the
   backend's state (status.ts sessionState), which stays the one derivation: this only names it, for the sidebar's
   row (sidebar.js) and the background panel's chat line (rail.js). The mark is the backend's (marks.js sessionMark):
   the turning arc while Claude thinks, the moving `>_` while the turn waits on a command, the lines pressed together while it
   tidies up, the dashes turning backwards while it tries again, the frozen arc with no sign of progress, the two red
   bars when it needs you, the still ring while it waits on what runs in the background, the squares once stopped or
   failed. The words are Synopia's where they are plain ("Running a command, 2m 14s", "Thinking, 2 queued"), and the
   live line's where it already says the same thing ("Tidying up a long chat", "Trying again (4 of 10) in 3s", "No
   sign of progress for 16 min"), so one state reads one way.
   Signed out (P1.3) keeps the red bars, and a finished turn whose connection waits on a sign-in reads "Needs you,
   sign-in" (trouble.js signInFor). Done shows only in Past chats (past-chats.js). A finished turn that is none of
   these, Synopia's "Your turn" and "Idle", has no word and no age but keeps Synopia's mark, the backend's: the still
   grey square, or the still agent ring while a report waits (P8.2; decision 27, 2026-12-04, "Completely remove your
   turn indicator", then "I lost idle status indicators": the word goes, the mark stays). An empty chat has no row. */
import { isEmptyChat, signInFor, nowish } from "./state.js";
import { esc, age, until, live } from "./format.js";

/* a running command's timer, from its start (ms) */
export const cmdTimer = c => live(new Date(c.since).toISOString(), nowish - c.since);

/* Waiting for Claude (P8.2, 6163d81): the turn is over, not stopped or failed, and Claude's background work runs, as the
   backend counts it (status.ts backgroundOf: helpers, background commands and watchers), whatever the writer says.
   Synopia's own "Waiting" also asks the writer and counts scheduled jobs; Plumie doesn't: a helper running after the
   turn reads Waiting for Claude at once (the author saw a blank row otherwise), and a scheduled task alone shows no word. */
const waitsForClaude = st => st.status === "idle" && !st.stopped && (st.background || 0) > 0;

/* "Trying again (4 of 10)", the live line's words (P7.4) */
const retryWord = r => r && r.attempt ? `Trying again (${r.attempt}${r.max ? ` of ${r.max}` : ""})` : "Trying again";

export function rowState(s) {
  const st = s.state, d = st.detail || {};
  if (isEmptyChat(s)) return { word: "", text: "", mark: null, tone: "grey" };
  /* the queue is in these words only, never in the mark, short so the line stays whole (R8.2, 2026-12-02) */
  const queued = d.queued ? `, ${esc(d.queued)} queued` : "";
  const out = st.needsYou === "signin" || st.status === "signedout" || st.status === "refreshing";
  const r = out ? { word: "Signed out", mark: "pause", tone: "red", text: w => `${w}, ${age(st.since)}` }
    : st.light === "red" ? { word: "Needs you", text: w => `${w}, ${age(st.since)}` }
    : st.light !== "green" && signInFor.has(s.id) ? { word: "Needs you, sign-in", mark: "pause", tone: "red", text: w => `${w}, ${age(st.since)}` }
    : st.command ? { word: "Running a command", text: w => `${w}, ${cmdTimer(st.command)}${queued}` }
    : st.status === "busy" ? { word: "Thinking", text: w => `${w}${queued}` }
    : st.status === "compacting" ? { word: "Tidying up a long chat" }
    : st.status === "retrying" ? { word: retryWord(d.retry), text: w => `${w}${d.retry ? ` ${until(d.retry.at)}` : ""}` }
    : st.status === "stale" ? { word: "No sign of progress", text: () => `No sign of progress for ${age(st.since)}` }
    : waitsForClaude(st) ? { word: "Waiting for Claude", mark: "s_agent", tone: "grey" }
    : st.status === "failed" ? { word: "Failed", text: w => `${w}, ${age(st.since)}` }
    : st.stopped ? { word: "Stopped", text: w => `${w}, ${age(st.since)}` }
    : null;
  if (!r) return { word: "", text: "", mark: st.mark, tone: st.tone };
  const w = esc(r.word);
  return { word: r.word, text: r.text ? r.text(w) : w, mark: r.mark || st.mark, tone: r.tone || st.tone };
}
