/* Protocol: the one schema of the WebSocket between the page and the backend, the source for every field.
   DOM-free: the page imports it (connection.js), and so does the backend (router.ts, publisher.ts and their
   tests). A frame is JSON `{t, ...}`. The backend's `hello` carries VERSION; a page whose VERSION differs
   waits for a daemon of its own version (connection.js). An action carries an `id` and gets one
   `ack {id, ok, error, result}` back, to the page that sent it; `result` is what the action made (the `sid` of
   the chat it made, opened or woke), so the page shows that chat and no other. A request that fails gets a reply
   the page shows (router.ts).

   Field types: "str", "num", "bool", "obj", "arr", "any"; a trailing "?" also takes a missing field or null. */
export const VERSION = 12; // one more on every change a page of the other version can't read (connection.js waits or reloads)

/* page to backend */
export const PAGE = {
  /* the token, first and only once (server.ts) */
  auth: { token: "str" },
  /* requests: answered by data */
  /* a conversation (agent null for the main one), or a background shell's or monitor's output (bg, its tool use id;
     from: where the output the page had loaded began) */
  view: { sid: "str", agent: "str?", from: "str?", bg: "str?" },
  earlier: { sid: "str", agent: "str?", before: "str" },
  earlierOutput: { sid: "str", bg: "str", before: "num" },
  toolOutput: { sid: "str", agent: "str?", toolUseId: "str" },
  /* ⌘F in the transcript (R5.12e): the matches of q in the whole view (view: a subagent's, shell's or monitor's id, null
     for the main conversation); seq comes back in `found` */
  find: { sid: "str", view: "str?", q: "str", seq: "num?" },
  /* idPrefix: the session id, or its first 8 characters and more, that the search names (past-chats.js idQuery),
     lowercased; with it the rows are the past sessions whose id starts with it, and `filter` only comes back */
  listRecent: { filter: "str?", idPrefix: "str?" },
  /* the folder list (R3.3, R3.13): whether named paths are gone (a path inside a protected folder only when `chosen`) */
  checkFolders: { paths: "arr", chosen: "bool?" },
  /* a folder picker for a page with no native one (dev and checks; the app's shell has its own): answered by
     `picked` from the backend's fallback (main.ts, <state>/pick-folder) */
  pickFolder: {},
  preview: { path: "str" },
  /* reveal: the file selected in its Finder folder, whatever it is */
  open: { path: "str?", url: "str?", reveal: "bool?" },
  /* the session's folder itself, opened in Finder (`open` on a folder shows it in the one above) */
  openFolder: { sid: "str" },
  /* inline-code paths in a reply (R5.9, path-links.js): resolved against the session's folder and home, answered by `pathState` */
  resolvePaths: { sid: "str", paths: "arr" },
  /* /mcp (R5.15): the session's MCP servers, read now; answered by `mcp` */
  mcp: { sid: "str" },
  /* the recent events and the versions, for a diagnostic text, answered by `events` (events.ts); whether Claude Code is
     there now, answered by `claude` */
  events: {},
  claude: {},
  /* state the page holds: the last one wins; sent again whole on a reconnect */
  ui: { patch: "obj" },
  /* actions: each with an id, acked */
  send: { id: "str?", sid: "str", text: "str?", images: "arr?", uuid: "str?" },
  bang: { id: "str?", sid: "str", command: "str", uuid: "str?" },
  answer: { id: "str?", sid: "str", requestId: "str", answer: "obj?" },
  interrupt: { id: "str?", sid: "str" },
  background: { id: "str?", sid: "str" },
  /* f, f (R9.8): send the queued messages now; `draft` the box's message as a send's {text, images, uuid}, if any */
  sendNow: { id: "str?", sid: "str", draft: "obj?" },
  close: { id: "str?", sid: "str" },
  /* Wake (Plumie decision 54): the chat's process starts with no message, so other sessions reach it again */
  wake: { id: "str?", sid: "str" },
  /* a folder as the page shows it (`~/…` or absolute); `create`: mkdir -p it first, the create row's. `newFolder`:
     the session works in a new folder of its own made inside `cwd`, named by the date and time (folders.ts
     makeDated): for newSession with its first message (no folder until then), for continueSession now. `first`:
     the new session goes first under Not in a group, not last */
  newSession: { id: "str?", cwd: "str", create: "bool?", newFolder: "bool?", first: "bool?" },
  continueSession: { id: "str?", sid: "str", cwd: "str", create: "bool?", newFolder: "bool?" },
  /* a new session's folder before its first message: one that is there, or with `newFolder` the folder its own new
     folder will be made in */
  chooseFolder: { id: "str?", sid: "str", cwd: "str", newFolder: "bool?" },
  /* the session's own title (renameSession), which the written titles no longer replace */
  rename: { id: "str?", sid: "str", title: "str" },
  openSession: { id: "str?", sid: "str" },
  cancelTakeover: { id: "str?", sid: "str" },
  setModel: { id: "str?", sid: "str", model: "str", effort: "str?" },
  /* the chat's permission mode (Change mode…): a running process takes it from Claude's next step, a stopped
     chat at its next start; refused while a terminal holds the chat */
  setMode: { id: "str?", sid: "str", mode: "str" },
  reviewed: { id: "str?", agentId: "str" },
  /* the sidebar's layout, which the backend owns (layout.ts): a session moves before or after another, or last
     into a group ("others" is Not in a group); a new group of a session not in a group and the one dropped on it;
     a new group of one session alone, before the group `before` or last (a drop in the gap between groups);
     a group moved whole, before the group `before` or last (a heading dragged between groups) */
  moveSession: { id: "str?", sid: "str", before: "str?", after: "str?", group: "str?" },
  newGroup: { id: "str?", sid: "str", onto: "str", group: "str", name: "str?" },
  ownGroup: { id: "str?", sid: "str", group: "str", name: "str?", before: "str?" },
  moveGroup: { id: "str?", group: "str", before: "str?" },
  renameGroup: { id: "str?", group: "str", name: "str" },
  /* a session into a group ("others": Not in a group) at the place its start gives it, newest first; a group
     removed, its sessions to Not in a group */
  moveToGroup: { id: "str?", sid: "str", group: "str" },
  removeGroup: { id: "str?", group: "str" },
  /* /mcp (R5.15): one server's action: login, logout, reconnect, enable, disable, or cancel (kills a running sign-in) (mcp.ts); its outcome comes as `mcp` */
  mcpAction: { id: "str?", sid: "str", name: "str", action: "str" },
  /* the terminal of a run Plumie holds a pty for (terms.ts, 2026-11-27; bg: the run's id, a `!` run's): keys as typed in insert mode, raw ("\x03" is Ctrl-C), and the size the view gives it.
     Not actions: no ack, as a terminal's keys have none */
  termInput: { sid: "str", bg: "str", data: "str" },
  termSize: { sid: "str", bg: "str", cols: "num", rows: "num" },
  /* stop your `!` command, or Claude's background shell or monitor (stopTask, Esc, Esc in its shell view, R9.4), by its id */
  bangStop: { id: "str?", sid: "str", bg: "str" },
  /* Send to background on your running `!` command (Plumie decision 56): it goes on, the box is free; bg: its run id */
  bangBackground: { id: "str?", sid: "str", bg: "str" },
  stopTask: { id: "str?", sid: "str", bg: "str" },
  /* stop a detached process (detached.ts, x, x in its view, 2026-11-30): SIGTERM, SIGKILL after 3 s; bg: its run id */
  detachedStop: { id: "str?", sid: "str", bg: "str" },
  /* the rules card (assess.ts, FR-HAR-06): act "decide", a conflict's key, choice <the app's id> (identity.ts: plumie; an older version's id loads as it, store.ts), mine or merged (text: the merged wording) */
  harness: { id: "str?", act: "str", key: "str", choice: "str", text: "str?" },
};

/* a send's images (FR-SES-14): PNG or JPEG, 5 MB each and 20 MB together, decoded. Base64 makes 20 MB about
   27 MB, so the frame stays under the socket's 32 MB cap (server.ts MAX_PAYLOAD), which closes the socket
   instead of answering. The page checks before it sends (composer.js), the backend again (prompt-content.ts imageError). */
export const IMAGE_TYPES = ["image/png", "image/jpeg"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_TOTAL_IMAGE_BYTES = 20 * 1024 * 1024;

/* the page's frames that are actions: the router acks each one that has an id */
export const ACTIONS = new Set(["send", "bang", "answer", "interrupt", "background", "sendNow", "close", "wake", "newSession", "continueSession", "openSession", "cancelTakeover", "setModel", "setMode", "reviewed", "moveSession", "newGroup", "ownGroup", "moveGroup", "renameGroup", "mcpAction", "bangStop", "bangBackground", "stopTask", "detachedStop", "harness", "chooseFolder", "rename", "moveToGroup", "removeGroup"]);

/* backend to page */
export const SERVER = {
  hello: { v: "num", code: "str", sessions: "arr", pending: "arr", layout: "obj", menu: "obj", ui: "obj?", update: "bool?" },
  /* a session's meta; `replaces` once when its id changed, with the layout that holds the new id; `{id, held}`
     alone for the messages held behind a card. hello's sessions also carry agents, background and stream. */
  session: {
    id: "str", replaces: "str?", title: "str?", name: "str?", now: "str?", cwd: "str?", prs: "arr?", state: "obj?",
    model: "any", effort: "any", ask: "obj?", outbox: "arr?", bang: "obj?", bangs: "arr?", held: "arr?",
    agents: "arr?", background: "arr?", stream: "str?", layout: "obj?", gone: "bool?",
    /* its permission mode (the SDK's PermissionMode; null until known) and the ones Change mode… offers */
    mode: "any", modes: "arr?",
    /* its process's scheduled tasks (R7.1, 2026-11-30): [{id, schedule, recurring, prompt}] */
    crons: "arr?",
    /* the processes Claude left running past its Bash calls (detached.ts, R7.1, 2026-11-30):
       [{id, pid, cmd, at, end, stopped, out, path}] */
    detached: "arr?",
    /* its processes' memory in bytes, rounded as shown (resources.ts, 2026-11-30); null with no process */
    mem: "num?",
    /* the files Claude made (made-files.ts): {gone: [path]}, the absolute paths of those not where Claude left them */
    files: "obj?",
    /* a new session before its first message that works in a folder of its own, made with that message (`cwd` is
       '' until then); a new session with neither has no folder yet and won't start (Plumie decision 45) */
    newFolder: "bool?",
    /* whether other sessions reach it (session.ts Reach, Plumie decision 54): "awake" while its process runs, "asleep"
       when Wake can start one, "" neither (no conversation yet, a terminal holds it); `peer`: it took part in
       cross-session messaging, so the header says when other sessions can't reach it */
    reach: "str?", peer: "bool?",
  },
  /* memory pressure (resources.ts, 2026-11-30), to every page: `low` while under it, what the sessions use in all
     (bytes), and under it the largest session and its bytes */
  memory: { low: "bool", total: "num", sid: "str?", bytes: "num?" },
  /* a session started another (Plumie's start_session tool, R3.15): a page viewing `from` shows `sid` */
  started: { sid: "str", from: "str" },
  /* the sidebar's groups and order, whole, closed sessions' ids included (hidden), after any change */
  layout: { layout: "obj" },
  removed: { id: "str" },
  items: { sid: "str", agent: "str?", upsert: "arr", total: "num", reset: "bool", prepend: "bool?" },
  agents: { sid: "str", upsert: "arr" },
  background: { sid: "str", upsert: "arr" },
  pending: { sid: "str", request: "obj?", cleared: "str?" },
  /* the text Claude is writing (server.ts sendStream): `text` goes at offset `from` of the page's text, 0 the whole
     text; `clear` ends it */
  stream: { sid: "str", text: "str?", from: "num?", clear: "bool?" },
  /* aliases: with the bundled harness, each of its skills' bare name and the row it runs (`handoff` to `harness:handoff`, FR-HAR-03) */
  menu: { cwd: "str", commands: "arr", models: "arr", aliases: "obj?" },
  toast: { text: "str" },
  toolOutput: { sid: "str", agent: "str?", toolUseId: "str", text: "str" },
  /* the answer to `find` (find.ts): hits [{id, at: [[from, to], …]}] in transcript order (id an item's, or the view's for
     a shell's output), the offsets in that item's search text; total matches, more when past 10,000 */
  found: { sid: "str", view: "str?", q: "str", seq: "num?", hits: "arr", total: "num", more: "bool?" },
  /* a shown shell's or monitor's output (R7.2): a part [from, to) of total, in bytes for a shell, in events for a
     monitor; a reset, the part before what the page has (prepend), else what came after it. lost: "none" (no
     output file to read yet, decision 41) or "gone" (it can't be read) */
  output: { sid: "str", bg: "str", text: "str", err: "str?", from: "num", to: "num", total: "num", reset: "bool?", prepend: "bool?", lost: "str?" },
  /* a run's terminal (terms.ts, 2026-11-27): the raw stream its pty wrote, [from, to) of it in characters; `reset`
     with all that is kept, then each part as it comes; `live` false once the run ended */
  term: { sid: "str", bg: "str", data: "str", from: "num", to: "num", live: "bool", reset: "bool?" },
  /* the Open list: at most 50 rows, and the totals: past sessions, their folders, how many match the filter */
  recent: { filter: "str", sessions: "arr", total: "num?", folders: "num?", matched: "num?", error: "bool?" },
  /* the dev fallback of the folder picker (router.ts pickFolder): the folder chosen, or none with why */
  picked: { path: "str?", error: "str?" },
  /* per path asked: {path, gone} */
  folderState: { states: "arr" },
  /* per path asked: {p, path, kind}; path the absolute one and kind "file" or "folder" when it is there, both null when not */
  pathState: { sid: "str", states: "arr" },
  /* a text file's preview, or `opened` for a file the backend opened instead */
  preview: { path: "str", opened: "bool?", display: "str?", lang: "str?", html: "str?", lines: "num?", truncated: "bool?", size: "num?" },
  /* messages that didn't go, back in the box: their texts, and the pasted images they carried ({mediaType, data, n?}) */
  restore: { sid: "str", texts: "arr", images: "arr?" },
  update: { pending: "bool" },
  /* /mcp (R5.15), to every page, whole: the session's servers ({name, status, kind, scope, signIn, reconnect, busy,
     raw: a failed one's scrubbed status error, fail: the row's last action's error as {action, kind, why, minutes?}}),
     the last action's error (one sentence), a note instead of the list (a terminal holds it), and `reading` while asked */
  mcp: { sid: "str", servers: "arr", error: "str?", note: "str?", reading: "bool?" },
  /* to the page that asked: the versions (app: the backend's, claude, os; null when not known) and the recent events
     [{at, folder (its name), kind: mcp {name, status?, action?, fail?, raw} | signedout {raw} | claude {found}}] (events.ts) */
  events: { app: "str", claude: "any", os: "any", events: "arr" },
  /* whether Claude Code is there: after hello, and to the page that asked again */
  claude: { found: "bool" },
  /* the rules assessment of a folder (assess.ts, FR-HAR-05 to -07), whole: to the page that views a session there, and to
     every page after a change. Each file named {kind: user, name} (only your CLAUDE.md is compared, 2026-12-01): files compared {…, at}; conflicts {…, key,
     topic, ours, theirs, line, why, merged, choice: <the app's id>|mine|merged|null, text}; overlaps {…, line, both}; effects
     (sentences); clashes {what: skill|agent, name, where: user|folder}; comparing; failed {…, reason: call|reply|quotes} */
  harness: { cwd: "str", files: "arr", conflicts: "arr", overlaps: "arr", effects: "arr", clashes: "arr", comparing: "arr", failed: "arr" },
  /* result: what the action returned besides ok and error, when anything ({sid} for newSession, openSession,
     continueSession, wake and the chat actions) */
  ack: { id: "str", ok: "bool", error: "str?", result: "obj?" },
};

/* The page frames' array and object fields whose elements the type check above can't see, each read by one parser:
   the router hands its handlers the parsed value (router.ts). `ui.patch` has its own, field by field (ui-state.ts
   patchUi). */
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
/* a send's images: {mediaType, data, n?} with strings, the rest left out (prompt-content.ts imageError checks the bytes) */
export function imagesOf(v) {
  if (!Array.isArray(v)) return [];
  return v.filter(im => isObj(im) && typeof im.mediaType === "string" && typeof im.data === "string")
    .map(im => ({ mediaType: im.mediaType, data: im.data, ...(typeof im.n === "number" ? { n: im.n } : {}) }));
}
/* sendNow's draft: the box's message as a send's {text, images, uuid?}, or null */
export function draftOf(v) {
  if (!isObj(v)) return null;
  return { text: typeof v.text === "string" ? v.text : "", images: imagesOf(v.images), ...(typeof v.uuid === "string" ? { uuid: v.uuid } : {}) };
}
/* checkFolders' and resolvePaths' paths: the strings only */
export const stringsOf = v => Array.isArray(v) ? v.filter(x => typeof x === "string") : [];
export const PARSE = {
  send: { images: imagesOf },
  sendNow: { draft: draftOf },
  checkFolders: { paths: stringsOf },
  resolvePaths: { paths: stringsOf },
};
/* the frame with its parsed fields (a copy; the frame is left as it came) */
export function parsed(msg) {
  const fields = PARSE[msg.t];
  if (!fields) return msg;
  const out = { ...msg };
  for (const [k, f] of Object.entries(fields)) out[k] = f(msg[k]);
  return out;
}

const TYPES = {
  str: v => typeof v === "string",
  num: v => typeof v === "number" && Number.isFinite(v),
  bool: v => typeof v === "boolean",
  obj: v => !!v && typeof v === "object" && !Array.isArray(v),
  arr: v => Array.isArray(v),
  any: () => true,
};

/* What is wrong with a frame, or null when it fits. `from`: PAGE or SERVER. `strict` also refuses a
   field the schema doesn't name (the tests; at run time a field more is ignored). */
export function problem(from, msg, strict = false) {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return "not an object";
  if (typeof msg.t !== "string") return "no type";
  if (!Object.hasOwn(from, msg.t)) return `unknown type ${msg.t}`;
  const fields = from[msg.t];
  for (const [k, spec] of Object.entries(fields)) {
    const opt = spec.endsWith("?"), type = opt ? spec.slice(0, -1) : spec, v = msg[k];
    if (v === undefined || v === null) { if (opt || type === "any") continue; return `${msg.t}.${k} missing`; }
    if (!TYPES[type](v)) return `${msg.t}.${k} is not ${type}`;
  }
  if (strict) for (const k of Object.keys(msg)) if (k !== "t" && !Object.hasOwn(fields, k)) return `${msg.t}.${k} not in the schema`;
  return null;
}
