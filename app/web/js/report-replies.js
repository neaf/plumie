/* Claude's reply to a helper's report (Plumie P3.20, decision 55, prototype/plumie/reports-storyboard.html option A):
   worked out here alone, from the order of a conversation's items, for the chat's "On the report from" line
   (transcript.js) and the "Reports to read" card (rail.js).
   The reply is Claude's first message after the report that is longer than two lines; one or two short lines while
   Claude keeps working ("Report's in, merging now.") don't count. With none, it is the message that ends Claude's
   turn: the last one before the next turn opens (your prompt, a message from another chat, a `!` command, a
   scheduled task, a resume) or, the session idle, the last one. A reply covers every report before it that has no
   reply yet, so two reports in a row share one. A message of yours between the report and that message, typed or
   taken in from the queue, takes it: Claude's next message answers you, so the report has no reply (the author,
   2026-12-10: "I asked a question more or less at the same time the report came, and the report and reply didn't
   'touch'"; no link beats a wrong one, even when the message covers both). A report reads:
     reading   no reply yet and Claude still works
     replied   `id` and `ts`: the reply's item
     none      the turn ended with no message after it
   A line counts as one per LINE characters of text, so one long paragraph is a reply and not one short line. */
const LINE = 100;
export const lineCount = text => String(text || "").split("\n").map(l => l.trim()).filter(Boolean)
  .reduce((n, l) => n + Math.ceil(l.length / LINE), 0);
/* an item that opens a new turn; one the running turn took in from its queue doesn't */
const OPENS = new Set(["you", "peer", "bang", "sched", "resumed"]);
const opens = it => OPENS.has(it.k) && !it.queued;
/* Claude's text the chat shows as a message: not a plan (its card shows it) nor a reply folded into a waiting line */
const message = it => it.k === "claude" && !it.folded && !String(it.id).startsWith("plan:");

/* items: one conversation's, in order; busy: Claude's turn still runs.
   { of: report item id -> { state, id, ts }, reports: reply item id -> [report items] } */
export function reportReplies(items, busy) {
  const of = new Map(), reports = new Map();
  let open = [], short = null;
  const settle = reply => {
    for (const r of open) of.set(r.id, reply ? { state: "replied", id: reply.id, ts: reply.ts } : { state: "none" });
    if (reply) reports.set(reply.id, open);
    open = []; short = null;
  };
  for (const it of items || []) {
    if (it.k === "report") { open.push(it); continue; }
    if (!open.length) continue;
    if (message(it)) { if (lineCount(it.text) > 2) settle(it); else short = it; }
    else if (it.k === "you" && it.queued) settle(null); // Claude's next message answers you, not the report
    else if (opens(it)) settle(short);
  }
  if (open.length) { if (busy) for (const r of open) of.set(r.id, { state: "reading" }); else settle(short); }
  return { of, reports };
}
