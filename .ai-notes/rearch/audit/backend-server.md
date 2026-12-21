# Audit: backend-server

Scope: the daemon entry (main.ts), the HTTP/WS server, the frame router, the state store, UI state, layout, menu cache, file preview, and the shared protocol schema. 25 files, 5,116 lines. Source files read line by line. Tests: read the header, imports, test names, and the golden harness in full; test bodies skimmed by name (not line by line). Golden JSON: skimmed (grep for names/paths), not read in full.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/backend/src/layout.ts | 292 | yes |
| app/backend/src/main.ts | 391 | yes |
| app/backend/src/menu.ts | 198 | yes |
| app/backend/src/preview.ts | 292 | yes |
| app/backend/src/router.ts | 316 | yes |
| app/backend/src/server.ts | 347 | yes |
| app/backend/src/store.ts | 322 | yes |
| app/backend/src/ui-state.ts | 285 | yes |
| app/web/js/protocol.js | 243 | yes |
| app/backend/test/layout.test.ts | 187 | partial (outline) |
| app/backend/test/menu.test.ts | 210 | partial (outline) |
| app/backend/test/preview.test.ts | 151 | partial (outline) |
| app/backend/test/protocol-golden.test.ts | 102 | yes |
| app/backend/test/router.test.ts | 233 | partial (outline) |
| app/backend/test/server.test.ts | 330 | partial (outline) |
| app/backend/test/store.test.ts | 177 | partial (outline) |
| app/backend/test/ui-state.test.ts | 159 | partial (outline) |
| app/backend/test/golden/agents.json | 24 | yes |
| app/backend/test/golden/pending-cleared.json | 5 | yes |
| app/backend/test/golden/hello.json, hello-menu.json, items-agent.json, items-session.json, pending-request.json, session.json | 567/72/22/115/24/52 | partial (grep for names, paths) |

The inventory lists 25 files in this aspect (the 9 sources plus protocol.js count as 9 of them; tests and goldens the rest). Test and golden bodies are marked partial above.

## Functional behavior
- F1: The daemon is one detached Node process that owns all sessions and state and outlives the app; it wires ~35 modules in main.ts. Evidence: main.ts:1-5, 116-391. Status: active.
- F2: Flags: `--claude-dir --state-dir --port --no-parent --sdk-script --idle-ms --exit-idle-ms --update-read-ms --successor-ms --dry-run --no-open --after --harness --badge --app --fake --dry-open`. Unknown flag or bad value exits 2. Evidence: main.ts:52-112. Status: active (`--fake`, `--dry-open` legacy, see L1).
- F3: `--sdk-script` or `--fake` requires `--claude-dir` (fixture tree). Evidence: main.ts:108-112. Status: active.
- F4: State dir created 0700 and chmod 0700 (holds daemon.json token). Evidence: main.ts:113-114. Status: active.
- F5: Under `--no-parent` the first stdout line is `{port, token}`; otherwise the token goes only to daemon.json. Evidence: main.ts:359-362. Status: active.
- F6: Login env (PATH etc.) loaded before anything spawns, except under the script. Evidence: main.ts:136. Status: active.
- F7: Orphaned Claude Code processes from a previous backend are ended once at start (not scripted, not dry-run). Evidence: main.ts:255-261. Status: active.
- F8: Shutdown order: router refuses, `quiet` mutes pages, then writer, bundleWatch, assessor, menus, mcp, creds, terminals, detached, leftovers, resources, sessions, publisher, transcripts stop; store flushes; server closes. Evidence: main.ts:363-383. Status: active.
- F9: `busy()` blocks idle exit and update restart while a turn runs, work is owed, settling, or a card is pending. Evidence: main.ts:305-308. Status: active.
- F10: Server binds 127.0.0.1 only; checks Host on every HTTP request; checks Host, Origin and path on WS upgrade; first frame must be `auth` with the token within 10 s (timing-safe compare). Evidence: server.ts:168, 232-244, 270-293, 99-104. Status: active.
- F11: HTTP API (token in query): `GET /api/ping`, `GET /api/badge` (also carries the shell's host report), `POST /api/stop`, `POST /api/restart`, `GET /api/quit-check`, `GET /api/image` (optional thumb). Evidence: server.ts:176-211. Status: active.
- F12: Static page served from the daemon's start-time copy (`page` map) or from disk; traversal, encoded slashes, NUL, backslash and out-of-root symlinks refused; GET/HEAD only. Evidence: server.ts:113-139, 215-227. Status: active.
- F13: Strict CSP on every response, built from the server's own origin. Evidence: server.ts:81-97, 172. Status: active.
- F14: Slow-page backpressure: past 1 MB buffered, `stream` previews are dropped; past 64 MB the socket is terminated. Max inbound frame 32 MB. Evidence: server.ts:18-21, 251-263, 230. Status: active.
- F15: Router: each page frame is looked up in the handler table, validated against `PAGE` schema, dispatched; actions with `id` get exactly one `ack` to the sender; throwing handlers are logged by error name only and acked `FAILED`; after stop every action is acked `STOPPING`. Evidence: router.ts:98-158. Status: active.
- F16: Router handlers (43 types): view, earlier, earlierOutput, find, toolOutput, listRecent, listFolders, pickFolder, completeFolder, checkFolders, preview, resolvePaths, open, openFolder, fileRead, mcp, events, claude, ui, send, bang, termInput, termSize, bangStop, bangBackground, stopTask, detachedStop, answer, interrupt, background, sendNow, setModel, setMode, cancelTakeover, close, wake, newSession, continueSession, chooseFolder, rename, openSession, reviewed, moveSession, newGroup, ownGroup, mcpAction, moveGroup, renameGroup, moveToGroup, removeGroup, credsSave, credsCancel, harness. Evidence: router.ts:170-314. Status: active.
- F17: `view` also triggers folder check, made-files recheck, resource priority, menu fetch for the folder, and the rules frame for the folder. Evidence: router.ts:172-184. Status: active.
- F18: Layout is owned only by `Layouts`; every change goes whole to all pages; ids are reconciled against the open list; closed ids keep a hidden place; empty groups vanish. Evidence: layout.ts:50-72, 195-291. Status: active.
- F19: Layout operations: move before/after/into group, new group of two, own group of one (optionally before a group), move group, rename group (name max 200), move to group by start order, remove group, first under Not in a group, place under a caller (agent tool), rename id. Evidence: layout.ts:75-185. Status: active.
- F20: Slash menu and model list per folder: from the running process if any, else a one-per-folder idle probe; failed probe retries after 60 s doubling to 30 min; a page gets `menu` once per folder per connection and again on change; model lists persisted in `menu-cache.json` (atomic tmp+rename). Evidence: menu.ts:18-20, 79-91, 113-178. Status: active.
- F21: File preview: absolute path only; regular file, not image/PDF, no NUL in first 8 KB; capped at 2 MB and 5,000 lines; highlighted by `bat` (GitHub or Coldark-Dark theme) via execFile with stdin and 5 s timeout; ANSI SGR converted to escaped spans, one line per `\n`; plain escaped text without bat or on failure; non-text goes to `open`. Evidence: preview.ts:14-18, 44-65, 151-179, 189-194, 248-292. Status: active.
- F22: `bat` found on PATH then `/opt/homebrew/bin`, `/usr/local/bin`; language map read once at start from `bat --list-languages`. Evidence: preview.ts:197-232. Status: active.
- F23: state.json: loaded once, normalized field by field (wrong shapes dropped), kept in memory, written atomically (tmp + chmod 0600 + rename), at most once per second, failed write retried; corrupt file renamed aside `.bad-<ts>`. Evidence: store.ts:160-298. Status: active.
- F24: Caps: reviewed marks 4000, answers 2000, plans 100. Evidence: store.ts:39-43, 179-188. Status: active (constants are used on load; `capRecord` is used elsewhere, unverified, see L4).
- F25: UI state: stored in state.json `ui`, returned in hello, never broadcast; draft text <= 1 MB, card blob <= 64 KB, lists <= 2000, folders <= 100, viewer srcs <= 100; pasted draft images are files under `<state>/drafts/<sid>/` (5 MB each, 20 MB per session, PNG/JPEG only); pruned on close and at start; re-keyed when a session id changes. Evidence: ui-state.ts:12-17, 164-273. Status: active.
- F26: Dev fallback folder picker reads first line of `<state>/pick-folder`. Evidence: main.ts:318-322. Status: active (dev and checks only).
- F27: Dock badge count and the shell's Mac report (memory pressure, thermal, front) ride the same `GET /api/badge` poll. Evidence: server.ts:181-186, main.ts:341. Status: active.
- F28: Protocol: `VERSION = 10`; `PAGE` and `SERVER` schemas; `problem()` validates type and fields (strict mode for tests); a page with another VERSION waits for a matching daemon. Evidence: protocol.js:8-243. Status: active.
- F29: Image endpoint dispatches by ref prefix: `draft:`, `file:`, `queued:`, else transcript image; thumbnails via Thumbs. Evidence: main.ts:346-352. Status: active.

## External facts and quirks
- X1: Umask masks `writeFileSync` mode, so state.json tmp is chmod'ed to 0600 afterward. Code: store.ts:268-269 (cites docs/macOS.md#file-modes). Source: code.
- X2: An app started from the Dock gets launchd's short PATH, so `bat` is also looked up in Homebrew folders and the login env is loaded. Code: preview.ts:196-207, main.ts:133-136. Source: code.
- X3: `bat` has no GitHub Dark theme; `Coldark-Dark` is used because every colour keeps ~4.3:1 on the dark panel. Code: preview.ts:92-94. Source: code comment (contrast figure unverified; check by computing contrast of `bat --list-themes` output on the dark panel colour).
- X4: `COLORTERM=truecolor` is forced so bat emits 24-bit colour regardless of the daemon's environment. Code: preview.ts:185-187. Source: code.
- X5: Ubuntu names the bat binary `batcat`; CI installs `bat` the same way. findBat only looks for `bat`. Code: preview.ts:200; `.github/workflows/check.yml:87-90`. Source: code (the CI line names this).
- X6: The SDK's `commands_changed` events replace a folder's commands but not its models. Code: menu.ts:133-138. Source: code.
- X7: The CLI's old daemon flags (`--fake`, `--dry-open`) must still parse, because a successor gets its old daemon's command line during an update. Code: main.ts:68-72. Source: code.
- X8: WebSocket `ws.bufferedAmount` is the backpressure signal; the page keeps reconnecting and the hello has everything. Code: server.ts:249-263. Source: code.
- X9: `execFile` `maxBuffer` is set to 256 MB for bat output, much above any 2 MB input's highlight output. Code: preview.ts:190. Source: code.

## Doc and code inconsistencies
- D1: server.ts:1 says the page is served "from disk, or the daemon's copy read at start"; code matches (server.ts:216-224). True.
- D2: main.ts:1-5 says the file wires modules and daemon.ts owns the lifecycle; true, but main.ts also holds a lot of policy (idle class, pickFolder, image dispatch, busy). Stale only in emphasis.
- D3: menu.ts:7-9 says "A page gets `menu` ... once per connection". True (sentTo WeakMap, menu.ts:67, 125-129).
- D4: store.ts:2 comment says "Loaded once, kept in memory, and written atomically ... at most once per second". True (store.ts:230, 256-262). It omits that the file is pretty-printed, which matters for size (see I3).
- D5: store.ts:35 `CHOICES = [APP.id, 'mine', 'merged']`. Stored decisions from a Synopia identity hold `synopia` as `choice`; under `--app Plumie` that value would be dropped on load (store.ts:152). Only matters while both identities share a state file (they do not: stateDir differs by app name). Doc and code agree; flagged for the Synopia removal (see A2).
- D6: protocol.js:112 comment says "choice <the app's id> (identity.ts: synopia, plumie)"; after Synopia is gone the comment is stale.
- D7: router.ts:39 `PICK_NONE` says "Choosing a folder needs the app's folder picker." Matches main.ts:321. True.
- D8: router.ts:7 imports `../../web/js/protocol.js` (a page file) into backend code; docs call it "shared" (protocol.js:3). True, but build/packaging must keep the file at that relative path (see A3).

## Assumptions to revalidate
- A1: Default app identity is Synopia when `--app` is missing (main.ts:67, identity.ts `DEFAULT_APP`). If the shell ever omits `--app`, a Plumie daemon silently uses Synopia's state dir and log path (`~/Library/Application Support/Synopia`). Breaks: state split, wrong log file.
- A2: `CHOICES` includes `APP.id` (store.ts:35). A decision stored by one identity is dropped by another; any migration to a single app name must keep `synopia` as a legacy choice or rewrite stored values.
- A3: The daemon imports `app/web/js/protocol.js` by relative path and serves the web dir from `../../web/` (main.ts:47, 330). If the backend is ever packaged apart from web, both break.
- A4: `127.0.0.1:<port>` Host and `http://127.0.0.1:<port>` Origin are exact (server.ts:168, 238). A WKWebView that sends `localhost` or an IPv6 literal would be refused.
- A5: `bat` binary name is `bat` (preview.ts:200). Debian/Ubuntu `batcat` is not found: preview falls back to plain text, no error shown.
- A6: A single state.json write holds the whole state; assumes it stays small (store.ts:268). Draft text (<=1 MB per session), card blobs and unbounded maps (I1) make it grow.
- A7: One user, one machine, localhost trust: the token is the only secret; image URLs carry `?token=` in the query (page `src` attributes, server.ts:175), and `Cache-Control: private, max-age=3600` on images (server.ts:208) lets the webview cache them under the token URL.
- A8: `pickFolder` file read at each call (main.ts:320) is only for dev and checks; assumed never used in the app.
- A9: `ws` `maxPayload` of 32 MB plus 20 MB of images (27 MB base64) leaves ~5 MB for text (protocol.js:116-118). A send with large text plus max images fails by closing the socket, not by ack.

## Bugs
- B1 [medium]: `written`, `status`, `models`, `ended`, `endedFailed`, `rules` in state.json are never pruned when a session is closed or leaves the open list; only `written[placeholder]` and `peers[id]` are deleted on close (sessions.ts:417-419). Scenario: a year of sessions -> thousands of entries, state.json (pretty-printed, rewritten whole) grows; each write is a sync stringify of the whole tree on the event loop. Evidence: store.ts:54-86; grep for deletions found only sessions.ts:417, 419, 564-572.
- B2 [low]: `normalize` keeps `reviewed` capped (4000) but `ReviewedMarks.mark` copies the whole array twice and rebuilds the Set on every mark (store.ts:317-318). O(n) per mark with n<=4000; not a bug in output, only cost.
- B3 [low]: `capRecord` rebuilds `Object.keys(rec)` on every insert (store.ts:46-51): O(n) per answer with n<=2000. Used only if callers use it (unverified: grep `capRecord` callers).
- B4 [low]: `preview.render` reads the file with sync `fs.openSync/readSync` (preview.ts:253-258) on the event loop and returns after bat; with a stuck network file system this blocks the daemon. Scenario: preview of a file on a hung mount -> all sessions' frames stall. planPreview does sync `statSync/realpathSync/readHead` too (preview.ts:50-60).
- B5 [low]: `bat` failure (`err`) with exit code != 0 but with partial stdout is discarded for the plain reply (preview.ts:268). Scenario: bat exits non-zero on one bad line -> highlighted output lost, plain shown. Intended per the comment (preview.ts:247) but not logged with the exit code.
- B6 [low]: server.ts:175 compares the token only for `/api/` paths; static files need none (by design), but `GET /api/image` URLs put the token in the query, which can reach the backend log only if the request is logged. No request log found (log lines carry error names only). Unverified: confirm no access log is written (grep `log('http` shows only errors).
- B7 [low]: `Router.handle` checks `problem(PAGE, m)` only after `handler` exists; for an unknown action type with an `id` the ack says `UNREADABLE` (router.ts:106-109), which matches the doc. No defect; recorded as checked.
- B8 [low]: `server.close()` awaits `Promise.race` with a 1 s `setTimeout(...).unref()` (server.ts:338): the timer is unref'ed, so if nothing else keeps the loop alive the race may never resolve and the process exits before `terminate()` and `http.close`. In practice the sockets keep the loop alive. Unverified; settle by a test where no client closes.
- B9 [low]: `patchUi` drops a session's data when `known(sid)` is false (ui-state.ts:173) but does not toast; a page whose session just closed silently loses its draft. By design (comment at ui-state.ts:1-6 says pruned on close).
- B10 [low]: `Menus.save` writes `menu-cache.json` synchronously on every models change (menu.ts:80-91, 145); for many folders at start this is many small sync writes. Each is the full map (all folders).

## Dead code, leftovers, stale comments
- L1: main.ts:68-72, 89, 108: `--fake` and `--dry-open` legacy flags and `legacyFake`. Kept so a successor can start from an old daemon's command line. Dead once no old daemon can hand over (all running daemons are new).
- L2: store.ts:116-125, 180-182: `reviewedIn` and the `raw.items` migration of the reverted open-items build (2026-11-27). One-shot migration; delete after the fact is in the topic doc.
- L3: store.ts:191-194: per-folder `refresh` to machine `refreshCommand` migration (2026-12-03).
- L4: store.ts:45-51 `capRecord`: exported; confirm callers (grep).
- L5: store.ts:21 comments mention `newSessionCwd`; the field is dropped silently (test store.test.ts:55). No code remains; comment only.
- L6: layout.ts:252 "Synopia's tools for agents" heading (stale name, see Synopia list).
- L7: router.ts:61 comment "(2026-11-30)" and many dated comments; dated notes in code are history, not current behaviour.
- L8: menu.ts:153 and menu.test.ts:153 mention "(L8)", a leftover audit id.
- L9: preview.ts:239-242 `batArgs` passes `--line-range=:5000` when truncated, though `capText` already cut the text to 5,000 lines; redundant.
- L10: ui-state.ts:49 `str(v, max = 4096)` and `strMap` allow keys up to 256: fine; no dead code. `pruneUiTo` `dropSession(...) || had` order: ok.
- L11: server.ts:33 comment "Without it each request reads webRoot": the no-`page` path is only used by server tests and `app/dev.sh`? Unverified (grep `startServer` callers).

## Improvement areas
- I1 [medium]: unbounded persisted maps (B1). Mechanism: closing a session leaves `written`, `status`, `ended`, `endedFailed`, `models`, `rules` entries. Fix by pruning on close (or on a cap, like `answers`) in one owner.
- I2 [medium]: state.json is `JSON.stringify(state, null, 2)` + `writeFileSync` + `chmodSync` + `renameSync`, all sync on the event loop, at most 1/s (store.ts:266-270). During typing the page sends `ui` patches (debounced, router.ts:246) and each marks the state dirty, so a full rewrite happens every second while typing. Draft text (<=1 MB x sessions) and card blobs (<=64 KB each) are part of it. Split `ui` (and drafts) into its own file or stringify compactly; use async write for non-final flushes.
- I3 [low]: pretty-printing doubles the size and parse cost of state.json; compact JSON is enough (the file is private).
- I4 [medium]: server sends `JSON.stringify(msg)` per client per frame (server.ts:263). With N pages and big `items` frames, the same frame is serialized N times. Publisher could serialize once and send the string. (Usually N=1, so low impact.)
- I5 [low]: `router.handle` `reviewed` does `transcripts.ids().some(sid => transcripts.get(sid)?.getAgent(id))` (router.ts:292): linear over all open transcripts per mark. Fine at small N.
- I6 [low]: `Layouts.set` compares by `JSON.stringify` of both layouts each change (layout.ts:287); `startOf` does `entries().find` per id in `intoGroup`/`removeGroup` sort loops (layout.ts:147-153, 247-250): O(n^2) for big groups. `placed()` also scans. Fine for hundreds of sessions.
- I7 [low]: `Menus.put` stringifies old and new menu twice (menu.ts:145-146) per `commands_changed`/view; the menu is a few hundred commands. Small.
- I8 [low]: preview: `capText` does `toString` then `split('\n')` then `join` (preview.ts:75-82): three copies of up to 2 MB per preview; plus `ansiToHtml` builds arrays of runs; reply can reach several MB of HTML as one WS frame (no cap on reply size, bat output up to 256 MB `maxBuffer`, but the input is capped at 2 MB so output is bounded by ~10x).
- I9 [low]: images served with `Cache-Control: private, max-age=3600` but the global `no-store` header is set first (server.ts:170) and `writeHead` overrides it: intended, but confusing; document or set once.
- I10 [medium]: main.ts is a 391-line wiring script with many cross-callbacks (`sessions`, `publisher`, `resources`, `writer`, `creds` each refer to each other via late-bound closures; `const` TDZ is avoided only because closures run later, e.g. main.ts:188, 194, 204, 238). A composition root with explicit ports (and one `Daemon` object) would remove the ordering fragility.
- I11 [low]: router.ts table is one 150-line function mixing parsing, resolution, and logic (view alone does six things, router.ts:172-184). Split per area (requests, folders, sessions, layout, creds/mcp) into handler modules.
- I12 [low]: `protocol.js` carries per-field documentation, dated notes and decision numbers inside the runtime schema (243 lines); the doc could live in a topic doc and the schema stay data only.

## Synopia mentions and dependencies (file:line, kind, what it becomes)
| Location | What | Becomes |
|---|---|---|
| main.ts:1 | comment "The Synopia backend" | "The Plumie backend" |
| main.ts:67 | `--app` option comment "default Synopia" | `--app` removed; name fixed to Plumie (see identity.ts) |
| main.ts:46, 79, 85, 110 etc. | `APP`, `APP_ERROR` from identity.ts (identity switch) | constants (`name = 'Plumie'`); `--app` flag, `APP_ERROR` path and test removed |
| main.ts:117, 92 | `APP.logFile`, `APP.stateDir` defaults (Synopia-derived unless `--app`) | fixed `~/Library/Application Support/Plumie` and `~/Library/Logs/Plumie/backend.log` |
| main.ts:195 | comment "runs Synopia holds a pty for" | "runs Plumie holds" |
| main.ts:47 | imports `../../web/js/protocol.js` | stays (shared schema); or move to a neutral `shared/` folder |
| layout.ts:252 | comment "Synopia's tools for agents" | "Plumie's tools for agents" |
| router.ts:36-38 | `APP.name` in messages (`STOPPING`, `FAILED`, `UNREADABLE`) | literal "Plumie" |
| router.ts:51 | comment "runs Synopia holds a pty for" | "Plumie" |
| router.ts:287, 313 | `APP.name` in error strings | literal "Plumie" |
| store.ts:5, 35 | `APP.id` in `CHOICES` | literal `'plumie'`; keep reading legacy `'synopia'` decisions only if a migration is wanted |
| store.ts:32 | comment "the app's id (identity.ts: its own rule)" | "plumie" |
| ui-state.ts:8, 213 | `APP.name` in a toast | literal "Plumie" |
| protocol.js:99 | comment "Synopia holds a pty for" | "Plumie" |
| protocol.js:112 | comment "<the app's id> (identity.ts: synopia, plumie)" | "plumie" |
| protocol.js:158 | comment "Synopia's start_session tool" | "Plumie's" |
| protocol.js:8 | VERSION note describes feature history | bump only on incompatible change; keep |
| test/protocol-golden.test.ts:5, 35 | env `SYNOPIA_GOLDEN=update` | `PLUMIE_GOLDEN`; update docs and scripts that name it (identity.ts:12-13 notes these tooling names belong to the code, not an app) |
| test/*.test.ts (layout, menu, preview, server, store, ui-state) | tmp dir prefixes `synopia-*-` | `plumie-*-` (cosmetic) |
| test/router.test.ts:109 | expects toast 'Only http and https links open from Synopia.' | text comes from open.ts (another aspect); changes with it |
| tests / dual-backend rule | AGENTS.md "same-backend.sh" | not in these files; `app/backend/dev/same-backend.sh` and the dual-repo rule are outside this aspect; remove with Synopia |
| `SYNOPIA_*` env vars (SESSION, LOGIN_ENV, TEST_RUN, PERF) | referenced from identity.ts and other modules; main.ts imports `MARK` as `DETACHED_MARK` (main.ts:24, 138) | `PLUMIE_*`; note `SYNOPIA_SESSION` is the mark every session process carries and `detached.ts` reads it after a restart, so a rename needs a one-time compatibility read of the old mark for running processes |
| golden JSON | no Synopia strings found in goldens (grep of names) | none |

## Interfaces
- Exposes:
  - HTTP: `/api/ping`, `/api/badge`, `/api/stop`, `/api/restart`, `/api/quit-check`, `/api/image`, static page files (server.ts).
  - WebSocket `/ws`: frames per `PAGE` and `SERVER` in protocol.js; `Client {send, close, buffered}` type; `Server {port, origin, clients, close}`.
  - `Router.handle(client, msg)`, `Router.stop()`.
  - `Store {state, path, changed, flush, close}`, `openStore`, `ReviewedMarks`, `defaultState`, `normalize`, `capRecord`, caps constants.
  - `Layouts` class and layout pure functions (`reconcile`, `moveSession`, ...), `OTHERS`, `NEW_GROUP`.
  - `Menus` (`viewed`, `commandsChanged`, `all`, `stop`).
  - `previewFile`, `loadBat`, `ansiToHtml`, `planPreview`, `render` (preview.ts).
  - `patchUi`, `pruneUi`, `pruneUiTo`, `rekeyUi`, `draftImage`, `normalizeUi` (ui-state.ts).
  - `VERSION`, `PAGE`, `SERVER`, `ACTIONS`, `problem`, image limits (protocol.js): used by the page too.
- Consumes:
  - identity.ts (`APP`, `APP_ERROR`), log.ts, daemon.ts/daemon-files.ts (`startDaemon`, `EXIT`), sessions.ts, session.ts types, publisher.ts, transcripts.ts, sdk.ts (`realSdk`, `probeMenu`, `readMenu`, `menuOf`, `mcpProbe`, `bundledCli`), writer.ts, creds.ts, mcp.ts, terms.ts, detached.ts, leftovers.ts, resources.ts, assess.ts, bundle.ts, file-refs.ts, made-files.ts, open.ts, find.ts, paths.ts, status.ts, thumbs.ts, cli-terminals.ts, orphans.ts, reap.ts, login-env.ts, macos.ts, events.ts, `dev/scripted-sdk.ts` (dynamic import under `--sdk-script`).
  - `bat` binary; `ws` package.
- Concurrency:
  - One Node process, one event loop. All handlers, store writes (sync), preview file reads (sync), menu cache writes (sync) run on it.
  - Child processes: bat (execFile, 5 s), idle probes (SDK query, abortable), session processes (other aspects).
  - `Router.running` tracks async actions per client; a `stop` acks them at once.
  - Store write timer: one `setTimeout`, at most 1/s.
  - Menu probes: one per folder at a time.

## Performance, RAM and drawing notes (backend side)
| # | Severity | Item | Evidence |
|---|---|---|---|
| P1 | medium | Whole-state sync write (pretty-printed) at most 1/s; grows with unbounded maps and drafts | store.ts:266-270; B1; I2 |
| P2 | medium | Per-client JSON.stringify of every frame | server.ts:263 |
| P3 | low | Preview: sync reads and 3 copies of up to 2 MB, plus bat output up to ~10x as a single WS frame | preview.ts:253-258, 75-82, 190 |
| P4 | low | `ReviewedMarks.mark` and `capRecord` O(n) per insert (n<=4000, 2000) | store.ts:46-51, 317-318 |
| P5 | low | `Menus.cache`, `seed`, `failed`, `probed` keyed by folder: never evicted; small (one entry per folder used) | menu.ts:64-70 |
| P6 | low | Router `view` does 6 lookups per view; `reviewed` scans all transcripts | router.ts:172-184, 292 |
| P7 | low | Draft images up to 20 MB per session on disk, read whole into memory per `draft:` image request (no stream) | ui-state.ts:281 |
| P8 | low | Static page served from memory (`page` map, daemon's copy): fine; fallback reads from disk per request | server.ts:218-224 |
| P9 | low | `Layouts.set` and `placed` O(n) scans on each intent | layout.ts:247-250, 275-283, 287 |

No leaks found in these files: per-client state is in `WeakMap` (menu.ts:67) or removed on close (`ws.on('close')`, server.ts:306-309; router `running` entries removed in `end` or `stop`, router.ts:133-158). One check: `Router.running` entries for a client that disconnects before its async action ends stay until that action ends (then `end` removes them); `ack` to a closed client is dropped by `send` (`readyState`, server.ts:250).

## Splitting main.ts (not one of the three named files, but the largest wiring)
- main.ts 1-125: flags, identity, dirs, log, daemon start (candidate: `boot.ts`).
- 126-161: SDK/login env/store/bundle/assessor (candidate: `harness-wiring.ts`).
- 162-262: events, publisher, menus, writer, terminals, sessions, orphans, detached (candidate: `compose.ts`).
- 263-325: leftovers, resources, creds, mcp, router, picker.
- 326-391: server and daemon ready/stop/start order. Seam: one `compose(opts)` returning `{ start, stop, busy }`, with each module's ports typed in one place.

## Open questions for the user
- Q1: Keep the legacy flags `--fake` and `--dry-open` (main.ts:68-72)? Removing needs that no old daemon can hand over to a new one. Recommend: remove now (Synopia is deprecated; Plumie never shipped them).
- Q2: Keep reading `SYNOPIA_SESSION` as a second mark after the rename to `PLUMIE_`, so session processes started before an update are still found by detached.ts? Recommend: read both for one release, then drop.
- Q3: Rename the `--app` flag away (fixed name Plumie), or keep it for test isolation (tests use different state dirs through `--state-dir`, not `--app`)? Recommend: drop it; identity.test.ts goes with it.
- Q4: Should state.json prune closed sessions' per-session maps (B1)? Recommend: yes, on close, in one function.
- Q5: Is the page served ever from disk without the `page` map in the shipped app (server.ts:221-224)? Recommend: confirm; if not, delete the disk path and use only the daemon's copy.
