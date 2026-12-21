# Audit: seams

Scope: contracts between aspects. Inputs: Interfaces sections of the 20 reports in this folder, then the boundary files below. Repo at 753aadc. Nothing was run; import cycles were found with a one-off regex scan of import lines (read-only).

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/web/js/protocol.js | 243 | yes |
| app/backend/src/router.ts | 316 | yes |
| app/backend/src/server.ts | 347 | yes |
| app/backend/src/publisher.ts | 903 | yes |
| app/backend/src/sessions.ts | 600 | yes |
| app/backend/src/transcripts.ts | 551 | yes |
| app/backend/src/identity.ts | 69 | yes |
| app/backend/src/main.ts | 391 | yes |
| app/web/js/state.js | 208 | yes |
| app/web/js/ui-state.js | 537 | yes |
| app/web/js/connection.js | 129 | yes |
| app/web/js/test-api.js | 90 | yes |
| app/web/js/main.js (added: the page's one frame handler) | 226 | yes |
| app/shell/Backend.swift | 380 | yes |
| app/shell/WebView.swift | 173 | yes |
| app/backend/src/session.ts | 1738 | no: 100-360, 800-1089, plus grep of the method map and call sites |
| app/backend/src/transcript.ts | 1734 | no: 1-130, 411-550, plus grep for exports and imports |
| app/web/js/transcript.js | 1021 | no: 740-930 (renderLog, patchChildren, stream) |
| app/backend/src/store.ts, ui-state.ts, daemon.ts | - | spot reads only (store.ts 225-330, ui-state.ts 1-60 and 262-300, daemon.ts 60-125) |

The two large reducers (session.ts, transcript.ts) are covered at the seam level only. Their internals belong to the backend-session and backend-transcripts reports.

## Functional behavior
- F1: Every page frame is checked against `PAGE`, an action with an `id` gets exactly one `ack {id, ok, error}`, a handler throw is acked `ok:false`, and after shutdown starts every action is refused or acked as not done. Evidence: router.ts:98-135, :142-144; protocol.js:124. Status: active.
- F2: The first frame is `auth {token}`; the backend answers `hello {v, code, sessions, pending, layout, menu, ui, update}`. A page whose `VERSION` differs shows "Updating…" and waits, or reloads once for a newer daemon. Evidence: server.ts:282-293; publisher.ts:187-189; connection.js:67-100. Status: active.
- F3: Backend fan-out. One `Publisher.changed(sid)` makes one flush that sends, in this order: `session` (only if the meta JSON changed), `agents`, `background`, then `items` (to pages viewing that conversation). `pending`, `stream`, `held` and `removed` bypass the flush. Evidence: publisher.ts:584-652, :263-296. Status: active.
- F4: Per page, one subscription (`subs`: client -> sid, agent or bg). A new `view` replaces the old one, so a page gets item upserts for one view at a time. Evidence: publisher.ts:331-339, :400-402. Status: active.
- F5: Back-pressure: above 1 MB buffered a `stream` frame is dropped; above 64 MB the socket is terminated and the page reconnects to a fresh `hello`. Evidence: server.ts:20-21, :250-264. Status: active.
- F6: The page's UI state (`ui {patch}`) is stored whole in state.json `ui`, returned in `hello`, and never broadcast. The last page to write wins. Evidence: router.ts:246; ui-state.js:1-12, :462-522. Status: active.
- F7: Sessions follow id changes through `aliases`. Page ids resolve in the router (`sessions.resolve`) and `rekey` moves the record across store, layout, UI state, transcript reading and publisher in one synchronous run. Evidence: sessions.ts:184-188, :545-583; publisher.ts:701-723. Status: active.
- F8: The shell finds the daemon via daemon.json plus `GET /api/ping`, polls `GET /api/badge` every 2 s (with the host report `pressure|thermal|front`), asks `/api/quit-check`, and sends `POST /api/stop` and `/api/restart`. The shell always passes `--app Plumie --badge needs`. Evidence: Backend.swift:138-143, :239-258, :308-329; server.ts:176-203. Status: active.
- F9: The backend serves the page from a snapshot of the web folder read at daemon start, so a page always meets the daemon of its own code. The code hash covers `src/*.ts`, package-lock.json and the web files. Evidence: server.ts:216-224; daemon.ts:60-123. Status: active.
- F10: The shell loads `/?token=` and cancels any navigation off the backend origin. Its one script handler is `pickFolder`, answered only for the backend origin. Evidence: WebView.swift:94-124, :156-172. Status: active.

## External facts and quirks
- X1: Persisted and cross-process names that must not drift. Source: code.
  - `<synopia-moved` is the only name shared by both apps and not taken from `identity.ts` (claude-jsonl.ts:322, identity.ts:11-13). It is written into the CLI's own transcript file. Plumie reads Synopia-written files and the reverse.
  - Env mark `${APP.env}SESSION` is `PLUMIE_SESSION` under the shell (identity.ts:40, detached.ts:40). A process started by a Synopia-named daemon carries `SYNOPIA_SESSION` and is invisible to Plumie's detached scan and orphan reaper. The reverse holds too. The two apps do not see each other's leftovers, by design.
  - MCP server name is `mcp__<APP.id>__<tool>`, so `mcp__plumie__*` under the shell (agent-tools.ts:20-22). A transcript written under Synopia holds `mcp__synopia__start_session`. The backend's `stepOf/sessionOf` (via `fullName`) no longer match it, and the page's `connOf` excludes only the literal `"plumie"` (transcript.js:191). So a resumed old chat shows its own-tool steps as a connection named "synopia". Unverified: open a fixture transcript with a `mcp__synopia__start_session` call.
  - The rules-card choice is `APP.id` on the backend (store.ts:35, assess.ts:260) and the literal `"plumie"` in the page (rules.js:26, :104, :132). They agree only when the daemon runs with `--app Plumie`. Shell, dev.sh and the page-check backend.sh pass it. The backend unit tests (daemon-harness.ts has no `--app`) run as Synopia.
  - state.json is `version: 1` with `normalize` and no migration (store.ts:55, :160). State folder is `~/Library/Application Support/<APP.name>`, so a Plumie install never reads Synopia's state.
- X2: `fuzzy.js` is the only page module that is also backend code. sessions.ts:27 imports it from `../../web/js/fuzzy.js`. It works because `app/web/package.json` is `{"type":"module"}` and the file is DOM-free. Source: code. A DOM or `window` use added to fuzzy.js breaks the daemon at import.
- X3: `protocol.js` is imported by the backend in four modules (router.ts:7, publisher.ts:24, main.ts:47, sdk.ts:30) and by the tests. Its image caps are enforced on both sides (composer.js:387-389, sdk.ts:787). This is the one duplication done right: one definition, two enforcers. Source: code.
- X4: Image frames. A send with 20 MB of images is about 27 MB of base64, under `MAX_PAYLOAD` 32 MB, and an oversize frame closes the socket with no ack (protocol.js:116-118, server.ts:18). Source: code comment; not run.
- X5: The shell reaps the daemon it spawned with one thread per spawn. A daemon from a handover is not the shell's child, so `childExits` never fills for it and `running()` uses `kill(pid,0)` plus a `ps` start-time compare (Backend.swift:189-198, :264-270). Source: code.

## Doc and code inconsistencies
- D1: protocol.js:112 says the rules choice is "<the app's id> (identity.ts: synopia, plumie)". The page has only `"plumie"` (rules.js:26). The comment describes a two-app contract the page does not implement.
- D2: protocol.js:99 and :158 call the app "Synopia" ("terminal of a run Synopia holds", "Synopia's start_session tool"). router.ts:51 and many backend comments do too. Names and sentences seen by the user already go through `APP.name`, so these are comment-only.
- D3: made-files.js:13 says `files.ready` and `fileRead` "stay for Synopia's backend and go unused here". The backend still computes `files` for every meta (publisher.ts:757), still handles `fileRead` (router.ts:235-238), and state.js is unaffected. The dead path is on the backend side.
- D4: ui-state.js:9-10 says drafts' pasted images are stored by the backend as files. True (ui-state.ts:3-5, :278-285). But ui-state.ts:29, :37-38, :96, :118, :121 still normalize `diffs`, `mode` and `openBg`, which the page never sends (TOP list at ui-state.js:28 and `sessionNow` at :479-499). test-api.js:21-22 checks that `mode` stays undefined.
- D5: main.js:153 says `creds` is "not shown: Plumie leaves the typed sign-in refresh out". The backend still creates `Creds`, broadcasts `creds` frames to every page and replays them on every `hello` (main.ts:293-300, :336).
- D6: protocol.js:8 VERSION comment lists "4 had the openItems frame (tried and reverted)". That frame is not in the schema (stale history only).
- D7: backend-server-tests.md reports back-pressure limits of 64 KB soft and 1 MB hard. Those are the tests' overrides. Production is 1 MB and 64 MB (server.ts:20-21).

## Assumptions to revalidate
- A1: Backend and page are released from one checkout. build.sh writes `config.json` with the repo path of `main.ts` (build.sh:70). The `.app` is not self-contained, the page is the checkout's `app/web`, and the backend imports `../../web/js/*` by relative path. If the backend is ever packaged apart from the web folder, `protocol.js` and `fuzzy.js` imports break at start.
- A2: One page is the norm. `ui` is last-writer-wins and unbroadcast. `want.new` and `want.open` in the page are set per click and matched on the next `session` frame. Two open pages (a browser tab on dev.sh plus the app) each select on the other's new session.
- A3: Action results other than ok and error never reach the page. Handlers return `{ok, sid}` but `ack` sends only `ok` and `error` (router.ts:143). See B1.
- A4: The backend event loop is never blocked long. The shell treats a 2 s unanswered ping as "slow" and waits 20 s before it gives up (Backend.swift:151-162). Sync reads on the loop (tail slice up to 4 MiB, `findTranscript` readdir plus `existsSync` per project, `sdkResult` forcing `tailer.check()`) delay every ack and frame. Unverified: a 55 MB transcript open with a `sdkResult` call; time the ack gap.
- A5: `store.close()` runs after `sessions.stop()`. `Sessions.stop` flushes, then every `Session.stop` ends its process, and `onExit` can still write `state.ended` after that flush (session.ts:1011-1021). Safe only if daemon.ts calls `flush` last. Unverified: read daemon.ts shutdown order.
- A6: Node 22.13 or later reads `.js` under `app/web` as ESM through `package.json` and strips types (`--experimental-strip-types` in Backend.swift:242). A newer Node that changes strip-types flags breaks the shell's spawn line.
- A7: The page is the only consumer of `session.state` words. The backend builds status words and marks (status.ts) and the page "decides no status itself" (state.js:3-4). Two page rules still repeat backend rules (see I3).

## Bugs
- B1 [medium]: An action's result is dropped at the ack. `Router.ack` sends only `ok` and `error` (router.ts:143). `newSessionIn`, `openSession`, `continueSession`, `wake` return `{ok:true, sid}` (sessions.ts:300-308, :405). The page learns the new id only from the next `session` frame, matched by `want.new` (main.js:66) or `want.open` (main.js:67, past-chats.js:151, new-chat.js:22). Scenario: Claude's `start_session` tool or a second page creates a `new-…` session while the page waits on its own `newSession` -> the page selects the wrong session and opens its folder list there. The ack's `done` also gets no sid.
- B2 [low]: Non-action frames get no reply when the handler returns a failure. `openFolder` and `mcp` return `GONE` through `act()` (router.ts:230-240), but `id` is only read for ACTIONS (router.ts:99), so the result is discarded. Scenario: Open folder or /mcp on a session closed in another page -> nothing happens, no toast, and the Connections panel stays on "reading".
- B3 [low-medium, unverified]: After a `rekey` the publisher resets a viewing page to the main conversation (`sub.agent = null`, publisher.ts:719) while the page keeps `view` (main.js:63-65, state.js:146-158 never clears `view` on `replaces`). A `/clear` with a carried "For review" subagent open in the page's view: the page shows the agent view, the backend streams the main one, and no agent reset comes. Check: fixture with carried agent, `/clear`, watch `received('items')` agent field against `view()`.
- B4 [low]: `hello` is the only recovery from a dropped frame, but only `stream` is ever dropped. `term` and `output` appends, which carry `from/to` offsets, are sent without a drop and the 64 MB hard limit is far above a page's real queue. A terminal run printing fast to a hung page queues 64 MB in the daemon before the cut (server.ts:250-262). Memory bound per slow page is 64 MB times pages.
- B5 [low]: `Router.handle` checks only top-level types (`protocol.js` `problem`). `arr` fields carry unchecked elements: `images` and `draft.images` are filtered by hand in router.ts:250, :268, `paths` is filtered at :215. `ui.patch` is `obj` and is validated later by `patchUi`. A second parser for each such field exists in the router, not in the schema.

## Dead code, leftovers, stale comments
- L1: PAGE frames the page never sends: `listFolders`, `completeFolder`, `fileRead`, `credsSave`, `credsCancel` (grep of `t: "<name>"` over app/web/js). Backend handlers: router.ts:194-216 (`listFolders`, `completeFolder`; `Folders.complete` path), :235-238, :309-310. They are also in ACTIONS (protocol.js:124) and in the SERVER schema.
- L2: SERVER frames the page has no case for: `folders`, `completion`, `creds` (main.js:46-161). `creds` is broadcast to all pages and replayed on each hello (main.ts:336), cost for no reader.
- L3: ui-state.ts normalizes `mode`, `openBg`, `diffs` (D4).
- L4: main.ts:68-72 and :89 keep `--fake` and `--dry-open` for "the daemons before the scripted SDK". A successor gets the old command line, so they matter only across an old-to-new handover. Candidate to drop once no live daemon predates them. Unverified: the earliest shipped build that used them.
- L5: connection.js:19-20 and :89 hard-code "Plumie" in strings and the `plumie.reloadedFor` key. Backend sentences use `APP.name`. The page has no identity module (also rules.js:26, transcript.js:191).
- L6: `identity.ts` carries `DEFAULT_APP = 'Synopia'` and `defaultMode: name === 'Plumie' ? 'auto' : null` (identity.ts:31, :45): behavior keyed on a name string.

## Improvement areas
- I1 (perf, high): No render coalescing on the page, with a frame fan-out per backend change. One flush sends up to four frames (`session`, `agents`, `background`, `items`), and `main.js` renders synchronously per frame (main.js:62-96, :113-123): `session` for the current chat runs header, log, card and rail. `renderLog` builds every block's HTML (markdown included) and compares it to the stored `_sig` (transcript.js:747-767, :909-929). The page already special-cased `stream` for this reason (transcript.js:873-876, "20 to 100 ms at 2,000 items"). Mechanism for a fix at the seam: coalesce page renders to one per animation frame (page side), and have `Publisher.flush` send one batch (backend side), or both. Any `session` meta field change, even `mem` or `state.since`, resends the whole meta (publisher.ts:629-633, `JSON.stringify` compare).
- I2 (perf): `sendUpserts` copies `t.items.slice(sub.from)` and filters by id for every changed batch, per page (publisher.ts:823-828). `dress()` maps the whole slice when any tool runs with a `since`. O(items) per flush per page.
- I3 (duplicated rules page and backend): a monitor's timeout (publisher.ts:866-873 `backgroundOf` and runs.js:18-22 `bgState`, on different clocks: `Date.now()` and the 1 s `nowish`); `own` and `detached` run shapes (state.js:38-70 re-derive status words from `BangMeta` and `DetachedMeta`); slash commands that act locally (composer.js:409 `/model`) and `isSettingCommand` on the backend (transcript.ts:107); effort and mode lists (sdk.ts:66 `EFFORTS`/`MODES`, mode-list.js, model-list.js). Each pair can disagree for up to a tick or after one side changes. The simplest cut: backend sends the derived value (`state` already does this).
- I4 (ownership): `written[sid]` has three writers (writer.ts, `seedTitle` from sessions.ts and session.ts, sessions.ts delete or move). `peers` has two (session.ts `notePeer`, sessions.ts close and rekey). `ui` has the page as writer and the backend as editor (`pruneUi`, `rekeyUi`, `patchUi`), so the page's `sentSess` mirror can disagree with state.json after a rekey (ui-state.js:524-529 repeats `rekeyUi`). `cwd` has three holders: `Session.cwd`, `Transcripts` `Reading.cwd` (`moveCwd`), and `store.open[].cwd`. `status` is held in `Session.status`, `Pub.status` (copied by `setStatus`) and `store.state.status`.
- I5 (state in two places that must stay equal): the frame `session.state` is built from `Pub.status` (set by session.ts) and transcript facts (publisher.ts:743-786). `transcripts.running` feeds `Session.runningChanged`, which feeds `status`, which calls `publisher.setStatus`, which calls `changed` again (publisher.ts:620-625, session.ts:1023-1040). The guards are `flushing`/`dirty` and `ranKey`. This loop is the part of the seam most likely to break when session.ts or transcript.ts is split.
- I6 (memory held twice across a boundary): the backend keeps every item of every open conversation (P1 in backend-transcripts.md) and the page keeps one conversation's items (`keepOnly`, state.js:183-188) up to 320 loaded, so the visible conversation exists twice. `Outbox.pics` base64 in the backend, `a.data` data URL plus an object URL in the page, and the transcript file again after landing. The daemon also holds the whole web folder as `page` buffers (about 2.4 MB with `dev`/`test` skipped; main.ts:331 passes `daemon.page`). The hello's `sessions()` carries every agent and background entry for all sessions on each connect.
- I7 (contracts without a schema): `items.upsert`, `agents.upsert`, `background.upsert`, `session.state`, `bangs`, `detached`, `files`, `crons`, `outbox` and `mcp.servers` are all `arr` or `obj` in protocol.js. The real shapes are TypeScript types (`Item`, `Agent`, `Background`, `SessionMeta`) read directly by page modules. The golden test (protocol-golden.test.ts) pins only the fixture's frames. A field rename in transcript.ts fails in the page with no schema error.
- I8 (page-backend identity): one module per side holding name, id and mcp server (backend has it; page has literals). The page could read it from `hello` (`app: {name, id}`).
- I9 (ack): send `sid` (and any result object) in the ack, drop the `want.*` inference (B1).

## Interfaces
- Exposes (the seams to keep stable):
  - Wire: `PAGE`, `SERVER`, `ACTIONS`, `VERSION`, `problem`, image caps (protocol.js). Handshake: `auth` then `hello` with `v`. Ack contract: one `ack` per action with an `id`, to the sender only.
  - HTTP for the shell: `/api/ping` (`pid`, `code`, `v`), `/api/badge?pressure&thermal&front` (`{badge}`), `/api/quit-check` (`{summary}`), `POST /api/stop`, `POST /api/restart`, `/api/image` (page).
  - Files: daemon.json (token, port, procStart), state.json v1, `<state>/pick-folder` (dev picker), `drafts/<sid>/`, `menu-cache.json`.
  - Page globals for the shell: `PLUMIE_CLOCK24`, `PLUMIE_CHATS_DIR`, `html.in-app`, `html.fullscreen`, `--titlebar`; script handler `pickFolder`.
  - Page test hook: `window.__plumie` (test-api.js), read by the page suites.
  - Backend internal seams: `Publisher.attach(sid, Shown)` (9 getters) and about 35 `publisher.changed|setStatus|setHeld|...` calls from session.ts; `Transcripts.listen({changed, closed, rekeyed})`; `Transcripts` SDK pass-through (`processEnded`, `sdkResult`, `taskEnded`, `taskStarted`, `backgroundTasks`, `foreground`, `setAside`, `setLeftover`); `Sessions.toolHost`; `SessionDeps` (about 25 callbacks); `Router` option bag.
- Consumes: the Agent SDK query stream (session.ts onMessage), Claude's JSONL files via `Tailer`, pid files in `~/.claude/sessions`, `ps`, `lsof`, `footprint` (macos.ts).
- Concurrency:
  - Backend: one Node event loop, so every frame, ack, SDK message, timer and file read serialize. An action's handler is sync or one promise per frame. Order from one page is preserved for sync handlers. Async handlers (`find`, `toolOutput`, `chooseFolder`, `listRecent`, `preview`, `resolvePaths`, `openSession`) can reply out of order with later frames. The page guards `find` with `seq`; the others do not.
  - Ack versus state: for a sync handler the state frames of `changed` (sync) come before the `ack`. For `send` a `restore` frame can follow an ok ack. `pending` and `stream` frames go immediately; `session` goes at the end of the flush or on a microtask (`queue`, publisher.ts:600-608), so a `pending` frame can precede the `session` frame that says "needs you".
  - Backend and SDK: one `SessionProcess.read()` loop per session in the same loop. `onMessage` mutates status, transcripts (SDK-event inputs), publisher and store in one synchronous run, then the tail's next read finds the same turn in the file. `rekey` runs inside `onMessage` (session.ts:959), so everything keyed by id moves before the next frame.
  - Backend and shell: independent processes. The shell polls every 2 s, never blocks the main actor (async `URLSession`, a serial queue for `ps` and spawn). Handover: the old daemon writes daemon.json, exits; the shell waits up to 20 s for a successor (`connect(wait: 20)`) and reloads the page with the new port and token.
  - Page: one main thread, socket frames in arrival order, rendered synchronously per frame; FileReader and fetch results land between frames.

## Split map: cuts that keep the contracts

### app/backend/src/transcript.ts (and transcripts.ts)
- Contract to keep: `Transcript` public surface used by transcripts.ts (`push/pushAll/reset/takeChanges/items/get/view/agents/background/outputOf/bashCalls/turnRunning/pendingAsk/leftovers/setLeftover/recovered/carry/setAgent/imageAt/resultSpan/agentRunning`), the exported helpers (`toolLine`, `imageSize`, `imageRefs`, `parseRef`, `previewOf`, `clip`, `isSettingCommand`, `SERVED_IMAGE_TYPES`, `sessionDirOf`) and the wire shapes `Item`, `Patch`, `Agent`, `Background`, `PendingAsk`.
- First cut: types to `transcript-types.ts`. Today the type-only cycle `agent-tools.ts > sdk.ts > detached.ts > task-output.ts > transcript.ts > agent-tools.ts` runs through `task-output.ts:9` (`import type { OutEvent } from './transcript.ts'`) and `transcript.ts:9` (value import of `stepOf`, `sessionOf` from agent-tools.ts). No runtime value cycle exists (checked). Moving the types, and `stepOf/sessionOf` out of agent-tools, removes the cycle.
- The `Item` type is the wire format. Any split must keep field names as they are, since the page and rail read them (transcript.js, rail.js, state.js `stepBg` reads `t.k`, `t.name`, `t.bg`, `t.state`, `t.out`).
- `refreshTool` is the coupling point (tool state, patches, background, agents), as the backend-transcripts map says. Cut along the callback seam it needs (`changed(ids)`) and keep one `takeChanges` that merges all parts: publisher.ts:613 and transcripts.ts:192-205 read it as one unit.
- `Transcripts` hands `answerOf`, `planOf`, `titlesOf` from `store.state` (main.ts:186-192) into the reducer: these are read-only seams, so they survive the split as constructor options.
- transcripts.ts seams: `transcript-files.ts` (478-551), `session-facts.ts` (207-286 `facts/running/turns/work`), reading set. `Session` calls `facts/running/processEnded/sdkResult/taskEnded/backgroundTasks/foreground/setAside/moveCwd/rekey` (sessions.ts and session.ts), so the facade name `Transcripts` must keep these.

### app/backend/src/session.ts
- Shape (from the method map): process lifecycle (`open/start/launch/onExit/armIdle/close/stop`, 784-1100), outbox and queue (`send/deliver/input/releaseHeld/outbox*/landed`, 394-540 and 1535-1590), bash mode (`runBang/stopBang/backgroundBang/bangList/noteBang/flushNotes/setBang/settleBang`, 542-660 and 1589-1616), terminal take-over (`terminalChanged/yieldTo/queueTakeover/tryTakeover/runTakeover`, 1333-1470), model and mode (`setModel/setMode/noteMode/publishMode/startMode`, 1141-1245), stream preview (1513-1534, `StreamPreview` 1684+), message routing (`onMessage`, 953-1006), f,f (`sendNow/route`, 1280-1320).
- Shared mutable fields that every group touches: `state` (Phase), `proc`, `queue`, `held`, `takeover`, `terminal`, `outbox`. A split needs these in one object (`SessionCore`) that the groups receive, not copy.
- Cut at these existing contracts: (1) `Shown` (publisher.attach) stays the one view of a session for the publisher; (2) `SessionDeps` stays the one dependency bag; (3) `Sessions.rekey` mutates `s.id` and `s.placeholder` directly (sessions.ts:556-559), so id and placeholder must remain plain fields; (4) types `QueuedMessage`, `BangMeta`, `ShownBang`, `ModelChoice`, `SendResult`, `Phase`, `Reach`, `By` and `resolveModel` to `session-types.ts` first: publisher.ts imports `resolveModel` as a value (publisher.ts:20), which is the type cycle `publisher.ts > session.ts > publisher.ts`.
- Ordering to preserve: in `onMessage`, `noteBash` and `notePeer` run before the init rekey; `rekey` before `turnStarted`; in the `result` branch `sdkResult` (forces a tail read) before `status.result`, then `onTurnEnded`, `flushNotes`, `releaseHeld`. In `onExit`: `ended()` (store plus transcripts) before `status.processEnded` and before `queue` restart.
- Write targets: session.ts writes `ended`, `endedFailed`, `models`, `status`, `peers`, `wake` (via sessions.ts) in state.json. Any piece that leaves the class must still go through the one `Store` and `store.changed()`.

### app/web/js/transcript.js
- Partial read only (740-930). Contracts it carries that a split must keep:
  - The block key vocabulary `.log-inner > [data-key]` (`you:`, `bang:`, `ans:`, `peer:`, `run:`, `wave:`, `files:`, `done:`, `day:`, `perm:`, `wait:`, `na:`, `q:`, `queue`, `live`, `stream`, `earlier`, `held:`) is parsed outside this file by ui-state.js:144 (`NOT_ANCHOR`), :291 (`timeOf` prefixes), :301 (`^(you|bang):`), :243 (`run@<offset>`), find.js and the page suites. Put the key builders and these parsers in one module.
  - `_sig` on each block (transcript.js:919, :882) is a private contract with `still()`.
  - Hooks that avoid import cycles: `ui.useLog(render, earlier)`, `onAnswered`, `onSending`, `onFilesRedraw`, `onSession`. Keep them as the cut points between the log builder, the scroll and anchor logic (ui-state.js) and the card logic (card.js).
  - `logBuilds` counter (test-api.js:86, flicker suite) counts `renderLog` calls that built every block. A new split must keep one counter on the build path.
  - State read: `cur`, `view`, `mounted`, `holding()`; written: `ui.note`, `ui.afterLog`, `ui.items`. `renderStream` falls back to `renderLog` (transcript.js:880).

## Open questions for the user
- Q1: Should the ack carry the action's result (`sid`, and the other fields handlers return)? Recommend yes: it removes the `want.new`/`want.open` guessing (B1) and costs one protocol version.
- Q2: Do you still want the unused backend paths (`listFolders`, `completeFolder`, `fileRead`, `files.ready`, `creds` broadcast, `ui` `mode`/`openBg`/`diffs`) kept for the shared Synopia backend? AGENTS.md says a backend change goes to both repos until `same-backend.sh` prints "same backend". Recommend deciding before the rearchitecture whether the two repos still share one backend.
- Q3: Should old transcripts written under the Synopia name (`mcp__synopia__*`) display as own-tool steps in Plumie? Recommend yes: match both ids in `fullName`/`connOf`.
- Q4: Is the rearchitecture allowed to change the wire (a new VERSION), for example one batched frame per flush, or must the page and backend stay frame-compatible with the goldens?
