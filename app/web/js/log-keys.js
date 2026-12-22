/* The log's block keys: every block of `.log-inner` carries one in `data-key`, and renderLog patches the blocks by
   it (transcript.js). An item's block is keyed by the item's id, alone or after its kind; the other blocks have
   fixed names. The keys are built and read here only: ui-state.js reads them for the anchor and the line above
   what you hadn't seen, find.js for the item a block shows. A key that comes twice in one render gets `#<n>`. */

/* blocks keyed by an item's id after their kind */
export const key = {
  you: id => `you:${id}`, // your prompt, or a slash command that changes the chat
  bang: id => `bang:${id}`, // a `!` command; also a scheduled task's line, the resumed line and a queued message from another chat
  ans: id => `ans:${id}`, // an answered card
  peer: id => `peer:${id}`, // a message from another chat
  run: id => `run:${id}`, // a run of steps, by its first step
  wave: id => `wave:${id}`, // helpers started together, by the first
  files: id => `files:${id}`, // the files a turn changed, by its first step with a patch
  done: id => `done:${id}`, // a turn's "Worked for" line, by the turn's key
  day: id => `day:${id}`, // the day separator over a turn
  perm: id => `perm:${id}`, // an answered permission's line, by its step
  wait: id => `wait:${id}`, // "Waiting for you", by its ask
  na: id => `na:${id}`, // a plan nobody answered
  held: (i, n) => `held:${i}:${n}`, // a message held behind a card: its place and length
  q: id => `q:${id}`, // a sent or queued message, by its outbox id
};
/* the blocks with a fixed name */
export const EARLIER = "earlier", STREAM = "stream", LIVE = "live", QUEUE = "queue";

/* blocks that are no item: where the log is (its anchor) and what you saw are told by items only */
export const notAnchor = k => /^(earlier|day:|live|stream|held:|queue)/.test(k);
/* blocks a prepend can regroup: the place kept over an earlier page is an item's block */
export const regroups = k => /^(earlier|day:|queue)/.test(k);
/* what you wrote: your messages and `!` commands are seen, they never start what's new */
export const isYours = k => /^(you|bang):/.test(k);
/* the item a block names, for its time: [the key without `#<n>`, that without its kind]; an item whose own id has a
   colon (`report:<helper>`, `plan:<step>`) is keyed by its id alone, so the first is tried first */
export const itemOf = k => { const id = k.replace(/#\d+$/, ""); return [id, id.replace(/^(you|ans|run|wave|files|bang|wait|na):/, "")]; };
/* the item whose text a block holds whole, for find: a run, a wave or a files block holds several items, whose rows
   carry their own ids (data-item, data-step) */
export const foundIn = k => /^(you|bang|ans|peer):/.test(k) ? k.slice(k.indexOf(":") + 1) : k;
/* a stored value of what you saw: a block's key; an older version stored "<key>@<offset>" for a line of a run's
   output, read here as its block's key and the offset (ui-state.js uses the key only) */
export const splitSeen = v => { const m = /^(.*)@(\d+)$/.exec(v); return m ? { key: m[1], at: +m[2] } : { key: v, at: null }; };
