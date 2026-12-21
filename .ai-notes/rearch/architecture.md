# Architecture (target)

Plumie, 2026-12-21, base 753aadc, from `requirements.md` (with the author's answers), the 21 reports in `audit/`, STATE.md and code reads. Requirement ids are those of `requirements.md`. Phase numbers are those of `phases.md`.

The design keeps the three processes and the wire, and changes the inside of each: the three large modules split along the seams the audits mapped, Synopia's second identity and its dead paths go, every per-session map gets a bound or an owner that prunes it, and the page renders at most once per frame. Nothing the user sees changes.

## Overview

```
 macOS app (Swift shell, app/shell)                      Claude Code (external)
 +-------------------------------------+                 +-------------------------------+
 | AppDelegate  Menus  TitleBar        |                 | CLI processes (SDK children)  |
 | Backend: find or spawn the daemon,  |  spawn, HTTP    | ~/.claude/projects/*.jsonl    |
 |   badge poll, stop, restart         |---------------+ | ~/.claude/sessions/<pid>.json |
 | WebView: one WKWebView, pickFolder  |               | | terminals (interactive CLIs)  |
 +------------------|------------------+               | +---------------^---------------+
                    | loads /?token=                    |                 | query(), files, pid files
 +------------------v------------------+  WebSocket  +--v-----------------|--------------------------+
 | Page (app/web/js, plain ES modules) |<----------->| Daemon (app/backend/src, one Node loop)       |
 |  connection -> state -> render      |  protocol.js|  server -> router -> sessions -> session parts|
 |  main.js: one render per frame      |  frames,    |  publisher (+ output views) -> pages          |
 |  sidebar, rail, header, box, cards  |  acks       |  transcripts -> transcript reducer parts      |
 |  transcript.js + log-* builders     |             |  status, session-state, store (state.json)    |
 +-------------------------------------+             |  adapters: sdk, claude-jsonl, cli-terminals,  |
                                                     |  macos (+ proc table, child), daemon-files,   |
                                                     |  preview (bat), mcp                           |
                                                     +-----------------------------------------------+
```

Three layers in the daemon, each importing only downward:

1. Adapters: the only code that knows an external system's format or quirks (one topic doc each).
2. Pure logic: reducers, derivations, formats, policies. No I/O, no timers; tested with plain values.
3. Owners and wiring: one owner per piece of state, timers, fan-out. `main.ts` is the composition root.

## Modules

One line each: responsibility. `new` marks a module this run creates, `split` a module cut from a larger one. Unmarked modules keep their file and responsibility (with fixes).

### Backend: platform

- `main.ts`: composition root. Parses flags, builds every owner once, wires callbacks; holds no logic of its own.
- `daemon.ts`: daemon lifecycle: lock, ready, idle exit, code hash and update rule, handover to a successor, stop with a watchdog (FR-PLAT-11).
- `daemon-files.ts` (adapter: Daemon files): `daemon.json`, `backend.lock`, `daemon.log` rotation, exit codes.
- `login-env.ts`: capture of the login environment before anything spawns.
- `identity.ts`: Plumie's constants (name, id, env prefix, folders, mark, MCP server name, temp prefix, new-chat mode). No switch, no derivation from a name.
- `log.ts`: the sanitised backend log. `events.ts`: the 60-event ring for "Copy what happened".
- `open.ts`: everything opened on the Mac, through `/usr/bin/open` by execFile only.
- `paths.ts`: path display (`~`, chat folder) with compiled rules cached; real-path cache that does not cache failures.
- `folders.ts`: dated chat folders and folder checks, async.
- `child.ts` (new): runs one child command to a settled end: spawn errors resolve, SIGTERM then SIGKILL after a grace, output caps per chunk, a timeout. Every child command except the CLI and the pty goes through it (FR-PROC-06).

### Backend: wire and state

- `server.ts`: HTTP and WebSocket on 127.0.0.1, auth, CSP, static snapshot, back-pressure. A frame is serialised once for all pages; a dropped stream preview makes that page's next preview a full one.
- `router.ts`: validates each page frame against `PAGE` and dispatches it; one `ack` per action carrying the handler's result; a reply for every request, failures included.
- `protocol.js` (in `app/web/js`, imported by the backend): the schema `PAGE`, `SERVER`, `ACTIONS`, `VERSION`, `problem()`, image caps. Data only.
- `publisher.ts`: subscriptions and the per-session flush: `session` meta when changed, `agents`, `background`, `items` windows; `pending`, `held`, `removed`, `restore`, `toast`. One failing session never blocks another.
- `output-views.ts` (split from publisher.ts): the shell, monitor, `!` run and terminal views: reset, appends coalesced per tick within a byte budget, the 1 s timer only while a page shows one.
- `session-state.ts` (split from status.ts): pure derivation of the page's `session.state` (light, word, mark, command, counts), the Dock badge count and the quit-check sentence.
- `store.ts`: state.json: load and normalise, migrations, atomic write at most once a second, caps, the bound of 500 closed chats. Every other module writes through the owner of its field (table under "State ownership").
- `ui-state.ts`: the page's UI state inside state.json, draft images as files.
- `layout.ts`: the sidebar layout: one owner, intents in, whole layout out.
- `menu.ts`: commands and models per folder, the menu cache file (async atomic write, debounced).

### Backend: chats

- `sessions.ts`: the set of open chats: open, new, close, rekey by alias, search of past chats, peers and wake, the agent tool host. Prunes every per-id map on close and rekey.
- `session.ts`: one chat's state machine over at most one SDK process: phases, the one input hub (send, deliver, held), SDK message dispatch in its fixed order, folder moves and wake as one "next start" intent, one teardown used by exit, yield, close and stop.
- `session-types.ts` (split): the shared types (`Phase`, `QueuedMessage`, `BangMeta`, `ModelChoice`, `SendResult`, `Reach`, `By`) and `resolveModel`. Breaks the type cycle with publisher.ts.
- `outbox.ts` (split): queued bands, landed matching by uuid, give-back of the right message, the 5 s drop on one clock.
- `stream-preview.ts` (split): the text being streamed, pushed at most every 50 ms as an append from an offset.
- `bash-mode.ts` (split): a chat's `!` runs: start, background, share with Claude or note, settle, the last 10.
- `takeover.ts` (split): a terminal holding the chat: yield, take-back, the note to the terminal.
- `chat-settings.ts` (split): model, effort and permission mode of a chat, the plan-mode return, the folder's mode settings.
- `idle.ts` (split): idle policy and timer of a chat's process, gated by scheduled tasks, work, waiting and settling.
- `status.ts`: one chat's status machine from SDK messages (busy, idle, waiting, stopped, failed, signed out, stale, retrying, compacting, settling).
- `cards.ts`: permission requests parked in order, answers, chat rules.
- `writer.ts`: titles and the Now line through one-shot calls, one at a time, with its maps pruned on close.
- `assess.ts`: the rules comparison and its card state, file reads cached by mtime, folders bounded.
- `bundle.ts`: the bundled agent-harness plugin and the system-prompt append.
- `agent-tools.ts`: Plumie's in-process tool server (`start_session`, `wake_session`).
- `own-tools.ts` (split from agent-tools.ts): pure names and words of Plumie's own tools: `fullName`, `stepOf`, `sessionOf`, `cardOf`, matching `mcp__plumie__*` and `mcp__synopia__*` (FR-REN-05).

### Backend: Agent SDK adapter

- `sdk.ts` (adapter: Agent SDK): the only value importer of the SDK. `query()` with its input queue, start options, CLI spawn, control calls, idle probes, the writer's one-shot.
- `prompt-content.ts` (split from sdk.ts): pure: a message's content blocks from text and tagged images, image checks (size first), which images were sent (FR-BOX-04).
- `mcp.ts`: connections panel state and actions; `claude mcp login` and logout through `child.ts` under `script`.
- `dev/scripted-sdk.ts`: the scripted SDK for page checks (format stable).

### Backend: Claude Code transcripts adapter

- `claude-jsonl.ts` (adapter: Claude Code transcripts): the record format: classification, task notes from notification bodies only, Plumie's own context lines (`<plumie-moved`, read `<synopia-moved` too), and the `!` run record format (moved from bang.ts).
- `transcript-types.ts` (split): the wire types `Item`, `Patch`, `Agent`, `Background`, `PendingAsk`, `OutEvent`, field names unchanged.
- `step-display.ts` (split): pure: a step's line (verb, object), previews, diffs with lines capped by count and bytes, `clip` that never splits a character.
- `image-header.ts` (split): pure: image type and size from header bytes (PNG, GIF, WebP with its start code, JPEG), image refs.
- `transcript.ts`: the reducer facade for one file: `push`, `reset`, `takeChanges`, user and assistant records, turns, titles, the pending ask. Same public surface as today.
- `transcript-tools.ts` (split): the tool state machine (running, done, failed, stopped, denied) with explicit links tool to background and to helper, and a change notifier.
- `task-ledger.ts` (split): task notes, ends, live set and SDK task events, shared by background and helpers.
- `transcript-background.ts` (split): shells, monitors (events in a ring with a byte budget), output windows, the last 200 Bash calls.
- `transcript-agents.ts` (split): helper liveness, hand-back recovery, leftovers, carry over `/clear`; `agents()` cached per reducer revision.
- `transcripts.ts`: the reading set: open, close, rekey, the 1 s poll, SDK event pass-through, facts for other modules.
- `transcript-files.ts` (split): finding a chat's file (with back-off while missing), line and image re-reads by span, mtime, the session folder.
- `tail.ts`: byte-offset tailing with rewrite detection, helper folder watching.
- `file-refs.ts`, `made-files.ts`, `find.ts`, `thumbs.ts`, `task-output.ts`: path checks, made-file checks, backend find, thumbnails (one `sips` per image), task output windows. Closed chats are forgotten.

### Backend: processes and macOS adapter

- `macos.ts` (adapter: macOS): `ps`, `footprint`, `taskpolicy`, `lsof`, memory pressure. Gains the process table: one listing per tick shared by resources, detached runs and leftovers (NFR-08).
- `cli-terminals.ts` (adapter: Claude Code terminals): pid files, scanned at a minimum interval, changed files read only.
- `reap.ts`: ending process trees (linear tree build, `kill -0` polling). `orphans.ts`: CLIs a previous daemon left.
- `detached.ts`: processes that outlive their Bash call: scan, card, stop (fresh member list, SIGKILL awaited), pruned on close.
- `leftovers.ts`: helper leftover work by whole command and start time.
- `resources.ts`: memory per chat, pressure, `taskpolicy` in small parallel batches.
- `bang.ts`: one `!` run: pty, plain text kept incrementally, cut by plain size. `pty.ts`: the pty wrapper. `terms.ts`: terminal history, bounded frames, cuts on a character and escape boundary. `runs.ts`: run counts.
- `preview.ts` (adapter: bat): file preview through bat, async read, plain fallback.

### Page (`app/web/js`)

The page keeps its modules (state.js, connection.js, ui-state.js, sidebar.js, rail.js, chat-head.js, composer.js, card.js, find.js, md.js, …). Changes:

- `main.js`: frames update state at once and mark parts dirty; one scheduler renders the dirty parts once per animation frame (a timeout while the page is hidden, where no frames come).
- `transcript.js`: mounts the conversation, `renderLog` (patch by key, signatures as short hashes), `renderStream`, earlier pages, the log's click handlers in `install()`. Keeps `logBuilds`.
- `log-keys.js` (new): the block-key vocabulary and its parsers, used by transcript.js, ui-state.js and find.js (fixes find for `peer:` blocks).
- `log-items.js` (new): pure: items to `[key, html]` blocks: the turn state machine, prompts, peers, waves, report lines, Retitled lines. No module state.
- `log-steps.js` (new): step runs and step expansion, step words, `connOf` with Plumie's own server names, "Show all" for step output.
- `diff.js` (new): pure diff HTML, `netPatches`, and the one owner of "Show all N lines" for diffs (steps and made files).
- `log-live.js` (new): the live line, queued, held and sent bands, Send now placement and tween, `!` run placement.
- `log-scroll.js` (new): the scroll choreography at the log's end (room, tail, held, chasing).
- `sidebar.js`, `rail.js`: build HTML, then patch only rows whose HTML changed; delegated listeners; hover and focus survive.
- `md.js`: markdown with a cache bounded in bytes, list items not cached apart.

### Shell (`app/shell`)

Unchanged files. `Backend.swift` always passes `--state-dir` and no `--app`, keeps no per-spawn leftovers, schedules the badge timer in the common run-loop mode. `AppDelegate.swift` stops a daemon that is still starting.

### Tooling

- `app/check.sh`: parts backend (tsc then tests then the leak guard), shell, web, merge, then page. Five pass lines with `--page`.
- `app/backend/tsconfig.json` (new): `noEmit` type check of `src`, `dev`, `test`.
- `app/web/dev/merge-guard.mjs` (new): the merge guard (algorithm under "Interfaces"). Its test is `app/web/test/merge-guard.test.js`.
- `app/web/dev/cdp/*`: page checks, unchanged contract (`window.__plumie`, the DOM).

## Data flow

1. A page action: page `act()` -> WebSocket -> `router.ts` (schema check) -> handler (`sessions.ts`, `layout.ts`, …) -> state change -> `publisher.changed(sid)` -> after the handler, `ack {id, ok, error?, result?}` to the sender. The page's `done(result)` selects the chat it asked for (FR-WIRE-07).
2. A message: `session.ts` input hub -> `sdk.ts` input queue -> CLI. SDK messages come back to `session.ts` dispatch, which feeds `status.ts`, `transcripts.ts` (SDK events), `stream-preview.ts` and `publisher.ts` in the fixed order below.
3. Transcript: `tail.ts` reads new bytes (at most one 4 MiB slice per loop turn) -> `claude-jsonl.ts` classifies -> `transcript.ts` and its parts reduce to items -> `takeChanges()` -> `publisher.ts` flush -> `items` to pages viewing that conversation.
4. Status to page: `status.ts` (per chat) + transcript facts -> `session-state.ts` derives `session.state` -> `session` frame only when the meta changed.
5. Page render: frame -> `state.js` applies it -> parts marked dirty -> one render per frame: sidebar, header, log, card, rail, each patching only what changed.
6. UI state: page changes -> `ui {patch}` after 300 ms -> `ui-state.ts` -> state.json; hello returns it.
7. Shell: `Backend.swift` reads daemon.json, pings, polls `/api/badge` every 2 s, calls `/api/quit-check`, `/api/stop`, `/api/restart`.

Order kept inside `session.ts` dispatch (seams split map): `noteBash` and `notePeer` before the init rekey; rekey before `turnStarted`; on `result`: `transcripts.sdkResult` (which waits for the turn's own records) before `status.result`, then turn end, notes, release of held messages. On exit: `ended()` before `status.processEnded`, before the queue starts the next process.

## Concurrency model

- Daemon: one Node event loop. Every frame, ack, SDK message, timer and file read is serialised. Rules:
  - No synchronous child process. Every child goes through `child.ts` (async) or the SDK's spawn.
  - Synchronous file work on the loop only for small files (state.json, pid files, metas) and one transcript slice of at most 4 MiB per loop turn. File preview, menu cache and the rules reads are async or cached by mtime (NFR-01).
  - Timers: transcripts poll 1 s; publisher recheck 60 s (only chats with a running or transcript-only state); output views 1 s while shown; terms tick 16 ms; stream preview 50 ms; idle timers per chat; writer debounce 20 s; process table tick (resources 5 s, detached 3 s or 15 s, leftovers 15 s) reading one shared listing; pid-file scan 2 s with a minimum interval; code hash and bundle watch on one 10 s tick.
  - A flush runs after the synchronous run that changed state (microtask), per session in its own `try`, so one failure re-queues only that session.
  - Async handlers can reply out of order; each request carries its id or `seq`, the page matches replies by it.
- Real-time model: there is no hard real-time path. Soft real-time paths (NFR-22): streaming text, terminal output, running marks, live timers. None waits on file or process I/O: the stream preview is fed from SDK messages in memory; terminal frames come from pty data in memory; marks run on the compositor; the 1 s ticker touches only changed text. Process listings and file stats run on their own timers and never inside these paths.
- Page: one main thread. Frames apply to state in arrival order; rendering is coalesced to one pass per animation frame; find works in 8 ms slices; FileReader and fetch results land between frames.
- Shell: the AppKit main actor; network calls by async URLSession; `ps` and spawn on one serial queue; the badge timer in the common run-loop mode so menus and resizes do not pause it.
- Between processes: the shell and the daemon are independent; the shell waits up to 20 s for a daemon; a handover passes the state folder lock from the old daemon to the successor (`--after`).

## Interfaces

### Wire (protocol.js)

- Handshake: `auth {token}` then `hello {t, v, code, sessions, pending, layout, menu, ui, update}` (key order pinned by goldens).
- `VERSION` 11 (Phase 14): `ack {id, ok, error?, result?}` where `result` is what the handler returned (`{sid}` for new, open, continue, wake). Requests that are not actions get a reply with `ok:false` and `error` when the handler fails. Removed: page frames `listFolders`, `completeFolder`, `fileRead`, `credsSave`, `credsCancel`; server frames `folders`, `completion`, `creds`; meta field `files.ready`.
- `VERSION` 12 (Phase 15): `stream {sid, text, from}`: `text` is appended at offset `from`; `from: 0` replaces. The page applies an append only when `from` equals its length; otherwise it keeps its text until the next full frame. `stream {sid, clear:true}` unchanged.
- Array and object fields of page frames (`images`, `draft.images`, `paths`, `ui.patch`) are checked by one parser per field in protocol.js, used by the router (FR-WIRE-09).
- The item shapes (`Item`, `Agent`, `Background`) stay field for field; `transcript-types.ts` is their one definition.

### Backend internal seams

- `SessionCore` (session.ts to its parts): `id`, `phase`, `proc`, `deps`, `input(msg)`, `start(reason)`, `changed()`, `store` writes through the owners. Parts (`outbox`, `stream-preview`, `bash-mode`, `takeover`, `chat-settings`, `idle`) are objects held by `Session`, given the core, never a copy of its fields. `Sessions.rekey` sets `id` and `placeholder` through one `Session.rekeyTo(id)` method.
- `teardown(kind)` in session.ts: the one list of what ends with a process (idle timer, stream, cards, scheduled tasks, mode state, the next-start intent unless the kind keeps it). `onExit`, `yieldTo`, `close` and `stop` call it; `stop` and `close` also end `!` runs and held and queued messages, and `start()` refuses a closed chat (FR-SES-12).
- Next start intent: `next: {kind: 'move', cwd} | {kind: 'wake'} | {kind: 'fork', cwd} | null` replaces `moveNext`, `wakeNext`, `forkNext`; a yield clears it (FR-SES-11).
- `ReadCore` (transcript.ts to its parts): the record being reduced, `changed(ids)`, the `task-ledger`, the injected `answerOf`, `planOf`, `titlesOf`. One `takeChanges()` merges all parts' changes (publisher.ts and transcripts.ts read it as one unit). A revision counter bumps on every change; `agents()` and `background()` are cached per revision.
- `Shown` (publisher.attach): the one view of a session for the publisher. `Transcripts.listen({changed, closed, rekeyed})`: `closed` drives `FileRefs.forget`, `MadeFiles.forget`, publisher and output-view cleanup.
- `Client` (server.ts): `send(frame)` takes a frame serialised once (`Frame` with its string cached); `sendStream(sid, full, from)` sends an append or, after this page dropped one, the full text.
- Process table (macos.ts): `procTable.snapshot(maxAgeMs)` returns one parsed listing; `withEnv` listing separate and only for the detached scan.

### Page internal seams

- Render scheduler (main.js): `render(...parts)` adds to a dirty set and asks for one pass; `renderNow()` for code that must read layout after a render (restore, find jump). `test-api.js` exposes a settled promise so page checks wait for the pass.
- Log hooks stay the cut points: `ui.useLog(render, earlier)`, `onAnswered`, `onSending`, `onFilesRedraw`, `onSession`. `log-items.js` takes its inputs as arguments (no `onLive`, `rowOf` singletons).
- Block keys: built and parsed only through `log-keys.js`.

### Merge guard

For a merge M with parents P1, P2 and base B, for each side S: lines added in `git diff B S` that are absent from M's file, and that the other side's commits in `B..other` did not remove or change, are lost. Reports `file:line` and the commit that added each. Runs: CI job `merge-guard` (pull request on GitHub's merge commit, push to main when HEAD is a merge, `fetch-depth: 0`) before the Linux job; `check.sh` part `merge` when HEAD is a merge or a merge is in progress (`MERGE_HEAD`), else "merge: pass (not a merge)". Read-only git commands only.

## Error handling

- Router: a throwing handler is logged by error name and acked `FAILED`; after stop every action is acked `STOPPING`; unknown or unreadable frames are logged, the socket stays open.
- Publisher: each session's flush in its own `try`; a failure logs once per session and re-queues that session's batch; other sessions flush.
- Page: an action without an ack after 15 s fails as a lost connection would (`done(false)`, toast unless quiet). A bad server frame is dropped with a console warning.
- Children: `child.ts` resolves every child with `{code, signal, out, err, error}`; no promise waits for ever; the CLI spawn reports a spawn error as a failed start.
- Daemon stop: a watchdog ends the stop after 10 s (under the shell's 15 s SIGTERM window): it logs what was still open, flushes state.json, releases the lock and exits 0. A crash writes the trace, ends owned trees synchronously, flushes, exits 1.
- Transcript reading: a failure in the per-second look is caught and logged; a bad line is skipped; a rewrite resets the reducer.
- Handover: a failed successor leaks no descriptor and logs its cause in `handover.failed`; the old daemon stays and toasts.
- The one refused handover after the rename (FR-REN-02): the old daemon's successor exits 2 on the removed `--app` flag, the old daemon stays on the old code and toasts. Recovery: the author rebuilds the app, uses "Stop All Work…", relaunches; the new shell starts a fresh daemon with the new flags and the open chats come back from state.json. See open question 1 for the automatic alternative.

## External-system adapters

| Adapter module | External system | Topic doc |
|---|---|---|
| `sdk.ts` (+ `dev/scripted-sdk.ts` for checks) | Agent SDK and the bundled CLI | `docs/Agent SDK.md` |
| `claude-jsonl.ts` (read through `tail.ts`, `transcript-files.ts`, `task-output.ts`) | Claude Code transcript files | `docs/Claude Code transcripts.md` |
| `cli-terminals.ts` | Claude Code pid files and terminals | `docs/Claude Code terminals.md` |
| `daemon-files.ts`, `DaemonFiles.swift` | the daemon's own files shared with the shell | `docs/Daemon files.md` |
| `macos.ts` (+ `child.ts`, `reap.ts` use it) | `ps`, `footprint`, `taskpolicy`, `lsof`, `script`, `sips`, memory pressure, privacy folders | `docs/macOS.md` |
| `WebView.swift`, `TitleBar.swift` | WKWebView and AppKit | `docs/WKWebView and AppKit.md` |
| `preview.ts` | bat | `docs/bat.md` (new) |
| `app/web/dev/cdp/cdp.mjs` | chrome-headless-shell | `docs/Page checks.md` |
| `app/web/dev/merge-guard.mjs` | git | `docs/Merge guard.md` (new) |

`mcp.ts` uses the SDK's MCP calls and `claude mcp login` (facts in `docs/Agent SDK.md`). `thumbs.ts` calls `sips` through `child.ts` (facts in `docs/macOS.md`).

## State ownership

| State | Owner (only writer) | Others |
|---|---|---|
| state.json `written` (titles, Now) | `writer.ts` (`seedTitle` becomes a writer method) | sessions.ts asks it to move or drop an entry |
| `peers`, `wake` | `sessions.ts` | session.ts reports a peer message through a callback |
| `status`, `ended`, `endedFailed`, `models` | `session.ts` | status.ts holds the live status; the publisher reads it |
| `rules` | `cards.ts` | |
| `ui` | `ui-state.ts` (page writes patches; prune and rekey happen here) | the page mirror is rebuilt from the hello |
| `layout` | `layout.ts` | |
| chat folder (`cwd`) | `session.ts` | transcripts.ts receives it on open and move |
| closed-chat bound (500) | `store.ts` prunes the closed chats' entries of every per-session field | |

## FR to module traceability

| Requirements | Modules | Phase |
|---|---|---|
| FR-PLAT-01, 02 | daemon-files.ts, DaemonFiles.swift, daemon.ts | kept |
| FR-PLAT-03, 16, 17 | Backend.swift, WebView.swift, TitleBar.swift | kept |
| FR-PLAT-04 | Backend.swift, AppDelegate.swift, session-state.ts | 13 |
| FR-PLAT-05, 12, 13 | Backend.swift, AppDelegate.swift, daemon.ts | 21 |
| FR-PLAT-06 | main.ts | 8 |
| FR-PLAT-07 | login-env.ts | kept |
| FR-PLAT-08, 09, 10 | daemon.ts, sessions.ts (`busy`), server.ts | kept |
| FR-PLAT-11 | daemon.ts, server.ts | 21 |
| FR-PLAT-14 | Backend.swift, identity.ts | 8 |
| FR-PLAT-15 | WebView.swift, folder-pick.js, main.ts | kept |
| FR-PLAT-18, 19 | WebView.swift, Backend.swift, daemon.ts, daemon-files.ts, log.ts | kept |
| FR-PLAT-20 | open.ts | 21 |
| FR-WIRE-01, 02, 03 | server.ts | kept |
| FR-WIRE-04 | server.ts | 13 |
| FR-WIRE-05 | protocol.js, connection.js | 14, 15 |
| FR-WIRE-06 | router.ts | kept |
| FR-WIRE-07, 08, 09, 11 | router.ts, protocol.js, connection.js, main.js, mcp-panel.js | 14 |
| FR-WIRE-10 | connection.js | kept |
| FR-WIRE-12, 13, 14, 16 | publisher.ts | 13 |
| FR-WIRE-15 | output-views.ts | 13 |
| FR-WIRE-17 | test/protocol-golden.test.ts, test/golden | 14, 15 |
| FR-STORE-01, 02, 03 | store.ts | 17 |
| FR-STORE-04, 05 | store.ts, sessions.ts, writer.ts | 17 |
| FR-UI-01, 03, 04, 05, 08 | ui-state.js, ui-state.ts, state.js | kept |
| FR-UI-02 | ui-state.js, log-scroll.js | 24 |
| FR-UI-06, 07 | ui-state.js, main.js, mcp-panel.js, trouble.js, path-links.js, composer.js | 25 |
| FR-SES-01, 05, 12 | session.ts | 16 |
| FR-SES-02 | folder-list.js, folders.ts, sessions.ts | 21 (folders async) |
| FR-SES-03, 04 | chat-settings.ts, sdk.ts, mode-list.js, model-list.js | 15, 25 |
| FR-SES-06 | writer.ts | 17 |
| FR-SES-07, 08, 15, 16 | chat-head.js, sessions.ts, past-chats.js | 25 (chat-head), kept |
| FR-SES-09 | session.ts | 2 (fix), 16 |
| FR-SES-10, 14, 17 | sessions.ts, session.ts | 17 |
| FR-SES-11 | takeover.ts, session.ts | 16 |
| FR-SES-13 | idle.ts | 15 |
| FR-BOX-01, 02, 03, 10 | composer.js, sdk.ts | kept |
| FR-BOX-04 | composer.js, prompt-content.ts | 20 |
| FR-BOX-05 | bash-mode.ts, bang.ts, pty.ts | 16 |
| FR-BOX-06 | bang.ts, pty.ts, terms.ts | 19 |
| FR-BOX-07, 08 | outbox.ts, session.ts, log-live.js | 15, 24 |
| FR-BOX-09 | keys.js, session.ts, sdk.ts | kept (K6 in 2) |
| FR-LOG-01 | transcript.js, log-keys.js | 23, 24 |
| FR-LOG-02, 13, 14, 15 | log-items.js, report-replies.js, transcript.ts (titles) | 23 |
| FR-LOG-03 | log-steps.js, diff.js | 23 |
| FR-LOG-04 | made-files.js, made-files.ts, diff.js | 12, 23 |
| FR-LOG-05 | preview.ts, preview.js | 20, 25 |
| FR-LOG-06 | path-links.js, file-refs.ts | 12, 22 |
| FR-LOG-07 | md.js, table-fit.js | 24 |
| FR-LOG-08 | images.js, thumbs.ts | 12, 22 |
| FR-LOG-09 | find.js, find.ts, log-keys.js | 23 |
| FR-LOG-10 | transcript.js | 24 |
| FR-LOG-11 | stream-preview.ts, state.js, transcript.js | 15, 24 |
| FR-LOG-12 | log-live.js | 24 |
| FR-LOG-16, 17 | mark-time.js, plain-click.js, events.ts, diag-copy.js | kept |
| FR-LOG-18 | bg-view.js, term.js, terms.ts | 19 |
| FR-NEED-01, 02, 03, 04, 06 | card.js | 25 |
| FR-NEED-05 | app.css | 25 |
| FR-NEED-07 | cards.ts | 16 (stop closes cards) |
| FR-NEED-08 | agent-tools.ts, own-tools.ts, sessions.ts | 7, 17 |
| FR-BG-01, 02, 04, 08 | rail.js, state.js, runs.ts | 22 |
| FR-BG-03 | sidebar.js | 22 |
| FR-BG-05 | sdk.ts, idle.ts | 15 |
| FR-BG-06 | detached.ts | 18 |
| FR-BG-07 | transcript-agents.ts, leftovers.ts | 11, 18 |
| FR-STAT-01 | status.ts | 13 |
| FR-STAT-02, 04 | session-state.ts | 13 |
| FR-STAT-03, 05 | row-state.js, marks.js | 22, 25 |
| FR-READ-01, 02 | transcripts.ts, transcript-files.ts, tail.ts | 12 |
| FR-READ-03 | claude-jsonl.ts, transcript.ts and parts, step-display.ts, image-header.ts | 10, 11 |
| FR-READ-04, 05 | claude-jsonl.ts | 11 |
| FR-READ-06, 07, 08 | file-refs.ts, task-output.ts, find.ts | 12 |
| FR-READ-09 | transcripts.ts, tail.ts, step-display.ts | 10, 12 |
| FR-PROC-01, 02, 03, 04 | reap.ts, orphans.ts, cli-terminals.ts, resources.ts, macos.ts | 18 |
| FR-PROC-05 | pty.ts, terms.ts | 19 |
| FR-PROC-06 | child.ts, mcp.ts, preview.ts, thumbs.ts, macos.ts | 18, 20 |
| FR-PROC-07 | test/end/leaks.test.ts, test/support/procs.ts | 6 |
| FR-SDK-01, 02, 04, 06 | sdk.ts, agent-tools.ts | kept |
| FR-SDK-03, 05 | sdk.ts, menu.ts | 20 |
| FR-SDK-07 | dev/scripted-sdk.ts | kept |
| FR-CONN-01 | mcp.ts, mcp-panel.js | 20 |
| FR-CONN-02 | trouble.js | 25 |
| FR-HAR-01 | bundle.ts | kept (K9 in 2) |
| FR-HAR-02 | assess.ts, rules.js | 20 |
| FR-SIDE-01, 02, 04, 05 | sidebar.js, layout.ts, keys.js | kept |
| FR-SIDE-03 | dnd.js | 22 |
| FR-SIDE-06 | app.css (no change), test/no-scrollbar.test.js | 3 |
| FR-SIDE-07 | sidebar.js, rail.js | 22 |
| FR-ERR-01, 02, 03 | trouble.js, official.js, status.ts | kept |
| FR-REN-01, 02, 03, 10 | identity.ts, main.ts, Backend.swift, detached.ts, orphans.ts | 8 |
| FR-REN-04, 05, 06 | claude-jsonl.ts, own-tools.ts, log-steps.js (`connOf`), store.ts | 7 |
| FR-REN-07 | open.ts, cli-terminals.ts, daemon.ts, bundle.ts | 8 |
| FR-REN-08 | check.sh, package.json, cdp.mjs, helpers.mjs, test support | 4, 6 |
| FR-REN-09 | AGENTS.md, same-backend.sh, every file naming Synopia | 7 to 26 |
| FR-REN-11 | identity.ts, ui-state.js, connection.js, WebView.swift (names unchanged) | kept |
| FR-TOOL-01, 05, 06 | check.sh, tsconfig.json, package.json | 2 |
| FR-TOOL-02, 07, 08 | run.sh, cdp.mjs, helpers.mjs, suites | 4, 5 |
| FR-TOOL-03, 04 | check.yml, merge-guard.mjs | 2 |
| FR-TOOL-09 | every phase (precondition: main green before the base) | all |
| FR-TOOL-10, 11 | run.sh perf, perf/*.mjs, build.sh, dev.sh | 8, 26 (names) |
| FR-TOOL-12 | topic docs, prototypes, docs, history | 1, 26, 27 |
| FR-DOC-01 | docs/requirements.md (Plumie) | Stage 6 (not a phase) |
| FR-DOC-02 | topic docs, AGENTS.md, README.md | 1, Stage 6 |
| NFR-01 | tail.ts, preview.ts, menu.ts, assess.ts | 12, 20 |
| NFR-02, 03 | transcript.ts and parts (measured) | 3, 11 |
| NFR-04 | transcript-background.ts, file-refs.ts, made-files.ts, sessions.ts, writer.ts, publisher.ts, detached.ts, assess.ts | 11, 12, 13, 17, 18, 20 |
| NFR-05 | store.ts | 17 |
| NFR-06 | stream-preview.ts, server.ts, state.js | 15 |
| NFR-07 | publisher.ts, server.ts, transcript-agents.ts | 11, 13 |
| NFR-08 | macos.ts, reap.ts, resources.ts, detached.ts, leftovers.ts | 18 |
| NFR-09 | tail.ts, transcripts.ts, transcript-files.ts, cli-terminals.ts, daemon.ts | 12, 18, 21 |
| NFR-10 | sdk.ts, mcp.ts, menu.ts, writer.ts | 20 |
| NFR-11 | md.js, transcript.js, state.js | 24 |
| NFR-12 | main.js, sidebar.js, rail.js, marks.js, images.js, composer.js | 22 |
| NFR-13 | `run.sh perf` | 22, 24 (measured) |
| NFR-14 | find.js | kept |
| NFR-15 | server.ts, output-views.ts, terms.ts | 13, 19 |
| NFR-16 | daemon.ts, login-env.ts (measured) | 3, 21 |
| NFR-17, 18 | app.css, dark.css, marks.js, tween.js | kept (motion, tween, dark suites) |
| NFR-19 | tsconfig.json; platform unchanged | 2 |
| NFR-20 | server.ts, open.ts, daemon-files.ts | kept |
| NFR-21 | router.ts, publisher.ts, connection.js, child.ts, daemon.ts | 13, 14, 18, 21 |
| NFR-22 | this concurrency model | all |
| CON-* | the adapter of each topic doc | 1 |

## Audit bugs: where each is fixed

"Design" means the target structure removes it. Test-only and doc items included.

- backend-session: B1 16 (teardown, `start()` refuses closed); B2 2 (`bang.running`); B3 16 (next-start intent cleared by yield); B4 17; B5 17; B6 15 (one clock); B7 17; B8 17 (writer owns `written`); B9 17; B10 15 (uuid match); B11 16 (teardown closes cards, clears held and queue).
- backend-transcripts: B1 11; B2 12; B3 10; B4 10 (`clip`); B5 12; B6 12 (K3); B7 12; B8 12; B9 12; B10 11; B11 12; B12 12; B13 10; B14 10.
- backend-sdk: B1 20 (K1); B2, B3, B13 9 (deleted with creds.ts); B4, B5, B6 18 and 20 (`child.ts`, K2); B7, B8 20; B9 20; B10 20; B11 20; B12 20; B14 8 (tests on the Plumie identity); B15 20 (scripted SDK caches its records).
- backend-server: B1 17; B2 17; B3 17 (check callers, drop if none); B4 20; B5 20; B6 not a defect (no request log; kept so in 21 by a test that the log never holds a URL); B7 not a defect (checked); B8 21 (K5); B9 not a defect (by design); B10 20.
- backend-server-tests: B1 14 (router test builds real options); B2 14; B3 not a defect.
- backend-status: B1 13; B2 13 (no timer armed by a read); B3 13; B4 13; B5 13; B6 not a defect (intended, test-pinned); B7 not a defect (test-pinned name); B8 13 (fake clock).
- backend-processes: B1, B2, B3 19; B4 19; B5 18; B6 19; B7 18; B8 19; B9 18; B10 18; B11 6 (test support names).
- daemon-and-shell: B1 21; B2 21; B3 21; B4 21; B5 21; B6 21; B7 21; B8 21; B9 not a defect (comment reworded in 21); B10 21; B11 20 (test moves to preview.test.ts).
- build-and-tooling: B1 2; B2, B3, B5, B6 not defects (checked by the audit); B4 4; B7 8 (by design: one identity), 26 (state version from the store); B8 26 (prints numbers only; documented); B9 2 (macos filter); B10 2.
- seams: B1 14; B2 14; B3 2 (K4), fix in 17 if it reproduces; B4 13 and 19; B5 14.
- web-app: B1 22; B2 14; B3, B4 25; B5 25; B6 19; B7 25; B8 25; B9 25; B10 25; B11 22; B12 25; B13 25.
- web-log: B1 23; B2 22; B3 25; B4 22; B5 23; B6 22; B7 22; B8 2 (K7, not verifiable headless: deviations); B9 25.
- web-look: B1 2 (K8), fix in 25; B2 25; B3 25; B4 25; B5 25 (comment); B6 26; B7 26.
- page-suites-1: B1 4; B2 4; B3 4; B4 4; B5 5; B6 5.
- page-suites-2 (memory rss): 5. page-suites-2a: B1 4 (or fix/red-main); B2 5; B3 4; B4 5; B5 5; B6 5; B7 5; B8 4.
- page-suites-2b: B1 4; B2 5; B3 5; B4 5; B5 5; B6 4; B7 5; B8 5; B9 4.
- plumie-storyboards: B1 dropped (Attach, answer Q1); B2 Stage 6 (doc); B3 23 (comment); B4 2 (K6).
- docs-requirements: B1 8; B2 to B7 Stage 6 (the fold); its S10 items 26.
- design-history-1, -2: none.

## Old to new file mapping

| Old | New |
|---|---|
| backend/src/session.ts | session.ts (core), session-types.ts, outbox.ts, stream-preview.ts, bash-mode.ts, takeover.ts, chat-settings.ts, idle.ts |
| backend/src/transcript.ts | transcript.ts (facade, reducers), transcript-types.ts, step-display.ts, image-header.ts, transcript-tools.ts, task-ledger.ts, transcript-background.ts, transcript-agents.ts |
| backend/src/transcripts.ts | transcripts.ts, transcript-files.ts |
| backend/src/publisher.ts | publisher.ts, output-views.ts |
| backend/src/status.ts | status.ts, session-state.ts |
| backend/src/sdk.ts | sdk.ts, prompt-content.ts |
| backend/src/agent-tools.ts | agent-tools.ts (server), own-tools.ts (names and words) |
| backend/src/bang.ts lines 180-261 (record format) | claude-jsonl.ts |
| backend/src/identity.ts | identity.ts (constants only) |
| child spawning in mcp.ts, macos.ts, preview.ts, thumbs.ts | child.ts |
| web/js/transcript.js | transcript.js, log-keys.js, log-items.js, log-steps.js, diff.js, log-live.js, log-scroll.js |
| web/js/main.js `render` | main.js (render scheduler) |
| backend/test/transcript.test.ts | transcript.test.ts, transcript-tools.test.ts, transcript-agents.test.ts, transcript-background.test.ts, step-display.test.ts |
| — | backend/tsconfig.json, web/dev/merge-guard.mjs, web/test/merge-guard.test.js, backend/test/items-golden.test.ts, backend/test/budgets.test.ts, backend/test/k-checks.test.ts, web/test/log-golden.test.js, web/test/no-scrollbar.test.js, docs/bat.md, docs/Merge guard.md |

## What gets deleted

- `app/backend/src/creds.ts`, `app/backend/test/creds.test.ts`, `app/web/dev/cdp/creds.mjs` and the `creds` frames, status `refreshing` and the resume after a refresh (DROP-02), Phase 9.
- Page frames `listFolders`, `completeFolder`, `fileRead` and their handlers, server frames `folders`, `completion`, `files.ready`, UI-state fields `mode`, `openBg`, `diffs` (DROP-03), Phase 14.
- `app/backend/dev/same-backend.sh`, the `--app`, `--fake`, `--dry-open` flags, `DEFAULT_APP`, `identityFrom`, `APP_ERROR`, the `SYNOPIA_SESSION` mark (DROP-01, FR-REN-02, -03), Phase 8; `SYNOPIA_*` tooling names (FR-REN-08), Phase 6.
- Dead code of DROP-10, each in the phase that touches its file: `isOurs` (10), `Transcripts.pathOf`, `Tailer.catchingUp`/`skipped` outside tests (12), `outFrom` (25), `blurTerm`, `sendKeys` (19), `format.js ago` (23), the shell-view branch of scroll.mjs (5), `startIdle` moves to the scripted SDK side (15).
- `prototype/shell-inventory.md` after its facts are in topic docs, Phase 1.
- `prototype/app.html`, `prototype/menu.js`, `app/web/dev/compare.sh`, `app/web/dev/build-proto-fixture.ts` (open question 4, default delete), Phase 26.
- Docs folded or deleted at Stage 6: see `docs-plan.md`.

## Verified and refuted audit findings

Checked for this design (2026-12-21, base 753aadc):

- Verified: the page renders synchronously per frame, with no coalescing (main.js:62-130, `render(...)` per case). Drives the render scheduler.
- Verified: `setStream` sends the whole text so far to each viewing page (publisher.ts:282-288). Drives the stream append (VERSION 12).
- Verified: the server drops only `stream` frames past the soft limit and serialises per client (server.ts:249-263). Drives `sendStream` and serialise-once.
- Verified: headless Chrome gives hidden pages no frames (docs/Page checks.md "Quirk: hidden or unfocused pages get no frames"). Drives the scheduler's timeout while hidden.
- Verified: a failed successor marks the new hash failed and the old daemon stays on its code (daemon.ts `UpdateCheck.fail`, `startSuccessor`). Drives the one-time recovery of FR-REN-02.
- Refuted: audit/seams.md A5 (state.json flushed before sessions stop and `onExit` writes lost). daemon.ts `stop()` calls `parts.stop()`, awaits `reaper.settled()`, then `parts.flush()`, so the flush comes after every process ended.

## Open questions

Each has a recommended default; accepting all defaults is a valid answer.

Answered by the author on 2026-12-21: A to all six (manual recovery after the rename; re-sign the scrubbed history; measure backend memory per transcript and set the bound from it; delete `prototype/app.html` and `prototype/menu.js` with the tools that serve them; render once per animation frame with a 0 ms timeout while hidden; keep four Synopia-era storyboards with a banner, delete the rest).

1. Recovery from the one refused handover after the rename (FR-REN-02). [A: one manual step for the author: rebuild, "Stop All Work…", relaunch; chats come back from state.json / B: the shell replaces a daemon older than protocol 11 by itself when nothing runs (a stop then a fresh start, about 40 lines of Swift)]. Recommended: A. One user runs the old daemon, and B adds code that is dead after one use.
2. The history scrub rewrites every commit, which drops their signatures. [A: re-sign the rewritten history with the author's key (`git rebase -r --root --exec 'git commit --amend --no-edit -S'` after the rewrite, committer dates kept) / B: leave the rewritten commits unsigned and sign only new ones]. Recommended: A, since commits here must be signed and the machine time is cheap.
3. Backend memory per open transcript (NFR-03, audit/backend-transcripts.md Q5): every item of every open file stays in memory. [A: measure only in this run (Phase 3 budgets) and set the bound from it / B: evict items older than the page window and re-read them by byte span for earlier pages]. Recommended: A; B is a change of its own after the split.
4. `prototype/app.html` and `prototype/menu.js` hold day-job data and are no longer the look's source (DROP-09). [A: delete them with `compare.sh` and `build-proto-fixture.ts`, which only serve them / B: keep them with invented data]. Recommended: A; the tag `rearch-base-2026-12-21` keeps them for reference until the scrub.
5. Render timing on the page (NFR-12). [A: one render per animation frame, a 0 ms timeout while the page is hidden / B: coalesce only frames that arrive in the same task]. Recommended: A; it bounds work to the display rate and the timeout keeps hidden pages and headless checks current.
6. Synopia-era storyboards in `prototype/` (design-history audits). [A: keep kind, needs-you, composer and folders as design history with a one-line banner, delete the rest as `docs-plan.md` lists / B: delete every Synopia-era storyboard; git keeps them]. Recommended: A, as the audits proposed.
