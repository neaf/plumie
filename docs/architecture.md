# Architecture

How Plumie is built: processes, modules, data flow, concurrency, interfaces and who owns what. Behaviour is in [requirements.md](requirements.md); requirement ids (FR-…, NFR-…, CON-…) are its ids. Each external system has one topic doc (table under "External-system adapters").

## Overview

Three processes and one wire:

```
 macOS app (Swift shell, app/shell)                      Claude Code (external)
 +-------------------------------------+                 +-------------------------------+
 | AppDelegate  Menus  TitleBar        |                 | CLI processes (SDK children)  |
 | Backend: find or start the daemon,  |  spawn, HTTP    | ~/.claude/projects/*.jsonl    |
 |   badge poll, stop, restart         |---------------+ | ~/.claude/sessions/<pid>.json |
 | WebView: one WKWebView, pickFolder  |               | | terminals (interactive CLIs)  |
 | HostState  DaemonFiles              |               | +---------------^---------------+
 +------------------|------------------+               |                 | query(), files, pid files
                    | loads /?token=                    |                 |
 +------------------v------------------+  WebSocket  +--v-----------------|--------------------------+
 | Page (app/web/js, plain ES modules) |<----------->| Daemon (app/backend/src, one Node loop)       |
 |  connection -> state -> render      |  protocol.js|  server -> router -> sessions -> session parts|
 |  main.js: one render per frame      |  frames,    |  publisher (+ output views) -> pages          |
 |  sidebar, rail, header, box, cards  |  acks       |  transcripts -> transcript reducer parts      |
 |  transcript.js + log-* builders     |             |  status, session-state, store (state.json)    |
 +-------------------------------------+             |  adapters: sdk, claude-jsonl, cli-terminals,  |
                                                     |  macos (+ process table, child), daemon-files,|
                                                     |  highlight (highlight.js), mcp                |
                                                     +-----------------------------------------------+
```

The daemon has three layers, each importing only downward:

1. Adapters: the only code that knows an external system's format or quirks, one topic doc each.
2. Pure logic: reducers, derivations, formats, policies. No I/O and no timers; tested with plain values.
3. Owners and wiring: one owner per piece of state, timers, fan-out. `main.ts` is the composition root.

Rules the design keeps:
- One owner per piece of state (table under "State ownership").
- Nothing blocks the Node loop: no synchronous child process outside the crash exit; file reads are sliced at 4 MiB per loop turn (NFR-01).
- The page is plain JavaScript served by the backend with no build step: native ES modules plus one classic head script (`theme.js`, first paint). No import cycles; only `test-api.js` writes `window` (`check-web.mjs` fails otherwise).
- The Swift shell does the window, menus, title bar, web view, and finding or starting the daemon. No product logic, no log scraping, no product words.

## Modules

### Backend: platform (`app/backend/src`, TypeScript run with `--experimental-strip-types`)

| Module | Responsibility |
|---|---|
| `main.ts` | Composition root: parses flags, builds every owner once, wires callbacks, starts. Also holds the small glue no module owns: the `/api/image` handler that wraps every image source, the dev folder picker (`pickFolder`), whether Claude Code is there (`claudeFound`), the daemon's `busy` test. |
| `daemon.ts` | Daemon lifecycle as one `startDaemon()` with explicit states (starting, ready, stopping): lock, ready, idle exit, the code hash and update rule (`CodeHasher`; its start snapshot holds the page files the daemon serves, `Daemon.page`), handover to a successor, one 10 s reading tick that also runs `Parts.read` (the bundle watch), stop order with a 10 s watchdog, the crash exit (`reaper.endAllSync`, flush, exit 1). Pure units `IdleExit`, `UpdateCheck`. |
| `daemon-files.ts` | Adapter for the daemon's own files shared with the shell: `daemon.json` (with `handover`), `backend.lock` (an `O_EXLOCK` kernel lock), `daemon.log` rotation, exit codes. `DaemonFiles.swift` is the only other reader. |
| `login-env.ts` | The login shell's environment, captured once before anything spawns: marker, allow-list, fallback PATH. |
| `identity.ts` | Plumie's constants (`APP`): name, id, env prefix, state and log folders, session mark, MCP server name, temp prefix, the app's name in sentences, the new-chat mode. No switch, nothing derived from a name. |
| `log.ts` | `backend.log` event lines with quoted, capped values; the file 0600 in a 0700 folder. |
| `events.ts` | The last 60 events for "Copy what happened" (time, folder name, kind, raw error through `mcp.ts` `scrub`) and the versions (backend, Claude Code, macOS), answered as `events`. Data only; the page words it. |
| `open.ts` | Everything opened on the Mac, through `/usr/bin/open` by `execFile` with argv: absolute existing paths, http and https URLs only, a bundle revealed, `reveal` for Show in Finder. |
| `paths.ts` | Display paths (`~`, `/tmp`) with rules and regexes built once per home; the absolute path as cache key; a real-path cache that keeps no failure but ENOENT; `isDir`. |
| `folders.ts` | Folders on disk: `~` expansion, gone checks (one stat each, with the protected-folder rule), `mkdir -p` of a typed path, and `makeDated` (a new chat's own folder, `mkdir` per name, `EEXIST` taken as used). It lists no folder. |
| `child.ts` | One child command to a settled end (`runChild`): a spawn error resolves it, past its timeout or an abort SIGTERM then SIGKILL after a grace, output capped per chunk. Every child goes through it except the CLI (`sdk.ts`), the pty (`pty.ts`) and its `stty`, the successor daemon (`daemon.ts`), the login shell (`login-env.ts`), `open` (`open.ts`, `execFile` with a 10 s timeout) and the crash exit's listing (`macos.ts`). |
| `text-limit.ts` | Pure: `limit` (one line cut at a word), `MAX_TITLE`, `cutAt` (a cut that never splits a surrogate pair). |

### Backend: wire and state

| Module | Responsibility |
|---|---|
| `server.ts` | HTTP and WebSocket on 127.0.0.1: token, Host and Origin checks, CSP, static files (the daemon's `page` snapshot, or `app/web` from disk under `--no-parent`), 32 MB frame cap, back-pressure per page (past 1 MB waiting, `stream` previews drop and that chat's next one goes whole through `sendStream`; past 64 MB the socket closes). A frame for several pages is serialised once (`sentOnce`, `frameJson`). No routing logic. |
| `router.ts` | Validates each page frame against `protocol.js` `PAGE`, hands the handler the parsed copy (`parsed`), resolves id aliases once, calls one module, answers one `ack {id, ok, error?, result?}` per action. A request that fails gets a reply the page shows. One guard per frame. |
| `publisher.ts` | The only frame sender for chat state: subscriptions, the `session` meta when it changed, `items` reset, upsert and prepend, `agents`, `background`, `pending`, `stream` (viewer only), `layout`, `removed`, `restore` and `toast` to the acting page. One re-entrancy-guarded flush with a fixed frame order, each chat in its own guard. Reads (`meta`, `sessions`, `hello`) arm no timer; the 60 s recheck flushes only chats whose state can change with time alone. `findSource` gives `find.ts` a view's text. |
| `output-views.ts` | The output views (a shell's or foreground Bash's file, a monitor's events, a `!` run, a terminal): one reset, then appends from the file size or event index, merged at the tick's end and sent only while the page reads its socket; past 256 KiB waiting, or a `gap` from a terminal, one reset instead. The 1 s look runs only while a page shows one. |
| `session-state.ts` | Pure derivation of the page's `session.state` (light, tone, word, mark, command, background, resting, stopped, needsYou, review, ready, driven), `commandOf`, `backgroundOf`, `needsOf`; the Dock badge (`parseBadge`, `BadgeCounter`, kept incrementally) and the quit-check sentence (`quitSummary`). The clock comes in as `now`. |
| `store.ts` | `state.json`: load and normalise every entry, migrations, caps, atomic compact write at most once a second, retry after a failed write, sync flush on any exit; a parse or shape error sets the file aside as `.bad-<ms>`, a read error fails the start (exit 1). `ReviewedMarks`; the bound of 500 closed chats over every per-session section (`pruneClosed`); the key moves of an id change (`moveEntries`). |
| `ui-state.ts` | The page's UI state inside state.json (`patchUi`, caps, prune on close and at start, rekey on an id change); draft images as files; a draft over 1 MB is refused with a toast. |
| `layout.ts` | The sidebar layout's one owner (`Layouts`): page intents in, whole layout out; reconciles with the open list, keeps closed ids in place, renames on an id change. |
| `menu.ts` | Slash commands and models per folder: cache, `menu-cache.json` (written async 1 s after the last change, atomically, and at quit), back-off after a failed fill, one read of a running process per folder at a time, `aliases` with the bundled harness. |

### Backend: chats

| Module | Responsibility |
|---|---|
| `sessions.ts` | The set of open chats: open list, new (in a folder, or with `newFolder`), choose a new chat's folder, rename, open, close, continue (fork into another folder or a new dated one), `listRecent` (the fuzzy matcher over every past session), id aliases, one `rekey` that moves the whole per-chat record, peers and wake, the agent tool host (`toolHost`), the idle class. Prunes its per-id maps at close: aliases, id waits, Open list rows (at most `RECENT_KEPT`). |
| `session.ts` | One chat's state machine (idle, starting, running, ending, yielded, takingOver) over at most one SDK process: the one input path (`input`), held-behind-card and after-exit messages, the SDK message dispatch in its fixed order, folder moves, wake, interrupt, its process's pid for `resources.ts`, Bash starts and ends for `detached.ts`. A folder move, a wake or a fork asked for before the process could start is one next-start intent (`next`). Every process end runs one `teardown(kind)` (`exit`, `yield`, `close`, `stop`). Only `rekeyTo` changes its `id` and `placeholder`. It holds its parts as objects: `outbox.ts`, `stream-preview.ts`, `idle.ts`, `chat-settings.ts`, `bash-mode.ts`, `takeover.ts`, `controls.ts`. `start('scripted')` is the scripted SDK's start with no message. |
| `session-types.ts` | The types a chat shares with its parts and the publisher (`Phase`, `SendResult`, `By`, `Reach`, `Prompt`, `Context`, `BangEnd`, `Input`, `TerminalSource`, `QueuedMessage`, `ShownBang`, `BangMeta`, `ModelChoice`, `ModeView`, `SessionMeta`, `Shown`, `UUID`) and the one model resolver `resolveModel`, so `publisher.ts` imports no `session.ts`. |
| `outbox.ts` | Queued messages: pending until their prompt lands (by uuid, else text and time), unlanded ones dropped 5 s after the turn stopped, on the chat's clock and timer; a message given back leaves by its uuid. |
| `stream-preview.ts` | The text Claude is writing, from the SDK's stream events, until its record lands: `StreamPreview` (the blocks), `StreamPusher` (at most one push per 50 ms, at once on a landed block or a clear) into `publisher.ts` `setStream`, which sends an append from an offset. |
| `bash-mode.ts` | A chat's `!` runs: one in the foreground, others sent to the background, the shown run until its records land, the last 10 for the panel, a run's output for its view; a run's end goes to Claude as a turn (`share`, through `session.ts` `input`) or, typed into, as one context line (`note`). `end` (close, quit) kills them all and drops their ends. |
| `takeover.ts` | A terminal holding the chat: read-only while it holds it, your message waiting (`queue`, `cancel`), the take-back once the terminal's CLI is idle (the note on its tty), the terminal gone. The process side of a yield is `session.ts` `yieldTo`. |
| `controls.ts` | Turn controls that ask the running process only: b, b (`background`), Stop of Claude's background shell (`stopTask`), Send now (`nowRoute` picks the route). |
| `chat-settings.ts` | A chat's model, effort and permission mode: the stored choice, `setModel` and `setMode` on a running process or for the next start, the mode before plan mode, the folder's mode settings. Writes `state.json` `models`. |
| `idle.ts` | The idle end of a chat's process: 30 min in view, 10 away, 2 under pressure, counted from the turn's end; the process's scheduled tasks (from the Stop hook, `sdk.ts` `cronsOf`), which hold the idle end while any is scheduled. |
| `status.ts` | One chat's status machine from SDK messages, transcript facts, cards and terminal state: busy, idle, waiting, stopped, failed, signed out, stale, retrying, compacting, with `settling`; `restored` maps a stored status at start. |
| `cards.ts` | Needs-you requests: `canUseTool` parked in arrival order, abort cleanup, answers to a `PermissionResult`, "Always allow" chat rules that clear on close and stay at quit. |
| `writer.ts` | Claude-written title and Now line: 20 s debounce, one call at a time, a chat's next call 2 min after its last, none under hard memory pressure; its queue and timers of a chat go at close and move at rekey. `WrittenText` is the one writer of `state.json` `written`. |
| `assess.ts` | The rules comparison of your CLAUDE.md with the bundled rules and its card state, owner of `state.json` `harness`: one call per unseen hash pair, one at a time, quote checks, name clashes, decisions, `decidedLines` for the append, the `harness` frame per folder. Every read async through `SmallFiles` (by size and mtime, 512 files at most); the clashes of the 32 folders last used are kept. |
| `bundle.ts` | The bundled agent-harness plugin, the one reader of the `--harness` folder: `load` (name, skills, agents, rules and their hashes, `filesHash`), `appendFor` (the system-prompt append from the one CLAUDE.md read at a process start, at most 1 MiB), `BundleWatch` (reads again when its stamp changes and holds still for two readings). |
| `agent-tools.ts` | Plumie's in-process tool server (`start_session`, `wake_session`): description, zod input, run; served per process through `sdk.ts` `toolServer`. |
| `own-tools.ts` | Pure names and words of Plumie's own tools: `SERVER`, `fullName`, `WORDS`, the result texts, `cardOf`, `stepOf`, `sessionOf`, `currentRule`. Reads `mcp__plumie__*` and the predecessor's `mcp__synopia__*` (FR-REN-05). |
| `mcp.ts` | Connections: per chat its MCP servers' rows, the action running on each and the last error, sent whole as `mcp`; status and control calls from the chat's process, else one idle probe per folder shared by its panels (closed 3 min after the last ask or with its last panel); sign-in and sign-out run the bundled CLI through `child.ts` under `script`. |
| `find.ts` | Find in a view, the owner of what ⌘F searches: an item's search text (`itemText`), case-ignoring matches with offsets, capped at 10,000; a shell's last 4 MB of output. |
| `file-refs.ts` | Paths named in replies: `resolvePaths` against the chat's folder and home, one stat each, protected folders skipped, a link into one read as a link; the viewer's image of a path it answered for. Forgets a chat at close. |
| `made-files.ts` | The files Claude made in a chat: created and changed files from the steps' patches, whether each is still there, per chat, cached per reducer revision; the `session` frame's `files {gone}` and the state's `ready`. |
| `thumbs.ts` | Thumbnails for `/api/image?thumb=1`: an image taller than 240 px scaled by `sips` through `child.ts`, one run per image hash, kept by hash within 16 MB, a failed run remembered (500 at most); a transcript image found again by `Transcripts.imageKey`. |
| `preview.ts` | File preview: plan (text or open) and the read, both async, caps (5,000 lines, 2 MB); highlight on the loop up to 128 K characters, longer in `highlight-child.ts` through `child.ts` (5 s, then plain text). |
| `highlight.ts`, `highlight-child.ts` | Adapter for highlight.js: the language from the file name and extension, `hljs-*` class spans closed and reopened per line, nothing but spans; the child runs the same on stdin. The page colours the classes. |

### Backend: Agent SDK adapter

| Module | Responsibility |
|---|---|
| `sdk.ts` | Adapter for the Claude Agent SDK, the only value importer of `@anthropic-ai/claude-agent-sdk`: `query()` with its input queue (a push after the input ended is refused), start options (env with the state-events flag and the session mark, the plugin options, the `claude_code` preset append), the CLI spawn (`cliSpawner`: detached, stderr into a 20-line tail, a spawn error a failed start), control calls, the Stop hook's `session_crons` (`cronsOf`), idle menu and MCP probes, the writer's one-shot options, `toolServer`, `listSessions`, command filters, `bundledCli` and `claudeCodeVersion` found once. `SessionProcess.close()` ends the CLI's tree, `end()` its idle end (`reap.ts`). |
| `prompt-content.ts` | Pure: a sent message's content (`userContent`: one text block with its `[Image #N]` tags, then the images in tag order), which images it sends (`imagesIn`, by tag), the image checks (`imageError`: type, size first, data, two images with one number, the total). |
| `dev/scripted-sdk.ts` | The scripted SDK for dev and page checks: the `query()` and `listSessions()` surface `sdk.ts` uses, per-session scripts of SDK messages and `canUseTool` calls, CLI records appended to the fixture transcript, control call answers; records parsed once per file change. Loaded only with `--sdk-script`. |

### Backend: Claude Code transcripts adapter

| Module | Responsibility |
|---|---|
| `claude-jsonl.ts` | Adapter for transcript records: raw JSON lines to one classified record union; every CLI text prefix and record quirk; task notes from notification and system bodies only; Plumie's own context lines (writes `<plumie-moved`, reads `<synopia-moved` too, FR-REN-04); the `!` record format (`bashInput`, `bashOutput`, `bashNote`, `splitBash`, `BANG_CAP`); the CLI's setting commands. Pure. |
| `transcript-types.ts` | The wire shapes `Item`, `Patch`, `Agent`, `Background`, `PendingAsk`, `OutEvent`, `BgOutput`: types only, one definition. |
| `step-display.ts` | Pure: a step's line (verb, object), input and result previews, patches capped by line count and bytes per line, `clip` with whole characters. |
| `image-header.ts` | Pure: image type and size from header bytes (PNG, GIF, WebP, JPEG), image refs, the served image types. |
| `transcript.ts` | The reducer facade for one file: `push`, `reset`, `takeChanges`, user and assistant records, turns, the pending ask; a revision moves on at every change. No I/O. |
| `task-ledger.ts` | How tasks ended (notes, ends, the SDK's live set and task ids, the process end) and `ReadCore`, the base every part reads. |
| `transcript-tools.ts` | A step's state machine (running, done, failed, stopped, denied) with explicit links to background work and helpers, and a change notifier. |
| `transcript-background.ts` | Shells and monitors of one file, output files, a monitor's events (`EventRing`: 20,000 and 4 MiB per task), the last 200 Bash calls, the SDK's moves to the background. |
| `transcript-agents.ts` | Helpers of a main conversation: liveness, reports recovered from hand-backs, leftovers (`leftoverOf`, `setLeftover`), carried "For review" ones over `/clear`; `agents()` and `background()` cached per revision. |
| `transcript-titles.ts` | Title items (Retitled lines) and your rename's held line. |
| `transcripts.ts` | The reading set: one Tailer and Transcript per open chat and helper, the 1 s poll with each step guarded, SDK event pass-through, facts for other modules, async re-reads for `toolOutput` and `/api/image`; any number of listeners hear `changed`, `closed`, `rekeyed`. |
| `transcript-files.ts` | A chat's files: `findTranscript` (at open and rekey), `findTranscriptLater` with back-off (`nextLookAt`: each tick for 10 s, every 2 s to a minute, then every 5 s), `sessionDirOf`, `readLine` and `readImage` by span. |
| `tail.ts` | Byte-offset tailing in 4 MiB slices, one per loop turn (`afterBacklog` waits for the last), `fs.watch` debounced 20 ms plus the 1 s poll, reset on shrink, inode change or rewrite; the helper folder watcher (listed only on a stamp change). |
| `task-output.ts` | A shown shell's output file by byte window (whole lines, whole UTF-8 characters) and a monitor's events by window. |

### Backend: processes and macOS adapter

| Module | Responsibility |
|---|---|
| `macos.ts` | Adapter for macOS process tools, all through `child.ts`: the process table (`procTable.snapshot(maxAgeMs)`: one `ps -wwx -U <uid> -o pid=,ppid=,pgid=,stat=,lstart=,command=` that serves every reader asking within its age), the environment listing (`procTable.withEnv`, `procsWithEnv`: `ps -wwxE`), `stdoutOf` (`lsof -Ftn`), `footprints`, `setBackground` (`taskpolicy`), `osVersion` (`sw_vers`), process-group signals; `procRowsSync` for the crash exit only. Failures are not cached. |
| `cli-terminals.ts` | Adapter for terminal-run Claude Code: pid files (scanned at most every 500 ms, a file re-read only when its stamp changed), liveness, `procStart` match, ours or theirs, take-over signals (SIGTERM, SIGINT, never SIGKILL), the tty note. |
| `reap.ts` | Ends process trees Plumie started, owner of the live roots and the ends in flight: `take` and `treeOf` over the process table (`kidsOf` builds one children index), `end` (SIGCONT, SIGTERM leaves first, `kill(pid, 0)` every 100 ms and the table every second, SIGKILL after 3 s), `track` for other ends the daemon waits for, `settled`, `endAllSync`. Users: `sdk.ts`, `pty.ts`, `orphans.ts`. |
| `orphans.ts` | At start, the bundled CLIs a previous daemon left (under launchd, with the mark of a chat of this state folder), ended through `reap.ts`. |
| `detached.ts` | Processes that outlive their Bash call: `MARK` (`PLUMIE_SESSION`), a scan every 3 s for a minute after a Bash call's start or end, else every 15 s; one run per Bash call, shown 30 s after the call's end; where its stdout goes, a file's tail into a read-only `terms.ts` terminal; `stopRun` (SIGTERM to the members and what they started, SIGKILL after 3 s held by `reap.ts` `track`); a closed chat's runs go at the next scan. |
| `leftovers.ts` | A helper left with work the CLI still lists: every 15 s the process table walked from the chat's Claude Code; a task's process runs its whole command (`runs`: the command, or `eval <command>`); an unmatched task ends by the 30-minute fallback. Reads only. |
| `resources.ts` | What the chats cost the Mac: the chat in view, each chat's processes (tree walk every 5 s), memory (`footprints` every 15 s), memory pressure (the shell's level or the chats above half of RAM; the `memory` frame), background priority (`setBackground`, 8 calls at a time). |
| `pty.ts` | A command in one pseudo-terminal for its whole run (`script(1)` behind a `cat` pipe), keys as typed, size by `stty -f` and SIGWINCH, exit code, `stop()` ending the tree; `PlainText` (the pty's CRLF and escapes, a chunk at a time); `InputWatch` and `looksLikePrompt` (waits for input). |
| `bang.ts` | One `!` run: its pty as its own process group, its terminal in `terms.ts`, `waiting` and `cardAt`, plain text capped by code point (30,000), its stop ending its tree. |
| `terms.ts` | The terminals of runs with a pty or a followed file: each run's raw stream (the last 512 KB), handed to `output-views.ts` every 16 ms in parts of at most 256 KB (`TERM_FRAME_MAX`; more is a `gap`), every cut on a character and escape boundary (`web/js/raw-cut.js`); keys and size to the run's pty; `typedInto`; the last 20 ended kept. |
| `runs.ts` | When your `!` run gets its panel card (`cardAt`: 3 s after the start, or when it first waited). |

Dev and test only:
- `app/backend/test/`: `node --test` files, `daemon-harness.ts` (real daemons on temp state), invented fixtures, protocol and items goldens, `budgets.test.ts` (opt-in with `PLUMIE_BUDGETS=1`), `k-checks.test.ts` (external facts pinned), `upgrade.sh` with `upgrade.ts` (opt-in: a `rearch-base` daemon hands over to this tree).
- `app/backend/perf/*.mjs`: opt-in measuring probes, outside `check.sh`.

### Page (`app/web`, served by the backend)

`index.html` loads `theme.js` (classic, in `<head>`) and `main.js` (module), which imports the rest.

| Module | Responsibility |
|---|---|
| `js/protocol.js` | The wire schema (section "Protocol"): `VERSION`, `PAGE`, `SERVER`, `ACTIONS`, `PARSE` and `parsed`, `problem()`, the image limits. DOM-free; the backend imports it. |
| `js/connection.js` | The WebSocket: auth, reconnect back-off, version check ("Updating…", reload once for a newer daemon), server frame validation, `send()` that returns false when down, actions with ids awaiting `ack` (`done(ok, error, result)`; no ack within 15 s fails as a loss does, `ackMs` for a sign-in), `request()` for read frames, refusal toast while down. |
| `js/state.js` | The one page store: applies server frames, holds the current chat and view (`select`, `selectView`), the ticker's `nowish`; keeps items of the view on screen only (`keepOnly`); `applyStream` takes an append only at its own length; `perChat` (each module that keeps page state by chat id registers `rekeyChat` and `dropChat`); `bgAll` (Claude's background entries, foreground Bash steps `stepBg`, your `!` runs `ownBg`, `detachedBg`). |
| `js/main.js` | Entry: wires modules and hooks, the frame dispatch, the render scheduler (`render(...parts)` marks parts dirty, one pass per animation frame, a 0 ms timeout while hidden; `renderNow()`), the 1 s ticker, start. |
| `js/test-api.js` | `window.__plumie`: read-only state getters, `ready()`, sent-frame spy, `inject`, `deliver`, `settled()`, `passes()`, counters. Page checks use only this and the DOM. |
| `js/ui-state.js` | Restore of what was on screen: collect, debounce, patch, apply hello, scroll anchors, the window trim, `readImage` for draft images; hooks `useLog`, `useBox`, `useCards` so it imports no view module. |
| `js/patch.js` | `patchKids`: a keyed DOM patch, so kept nodes keep their running marks, hover and focus. |
| `js/format.js` | Time and duration formatters, the ticking spans, model label, `still`, `stillSig` (a short hash of a block's HTML), `cronWords`. Pure. |
| `js/md.js` | Markdown as the CLI renders it, table column kinds, copy buttons on reply code blocks; a cache of whole texts, at most 6 MB counted two bytes a character, least recently used first. |
| `js/table-fit.js` | Fits a markdown table to its reply, again on resize. |
| `js/marks.js` | Mark drawing per mark key and the animation phase pin of a started animation. |
| `js/tween.js` | Layout tweens (place, read every height, then animate) and the 5 s grace for finished lines. |
| `js/sidebar.js` | Rows and the groups tree, each group's Edit, layout intents; builds HTML, then patches only rows that changed; delegated listeners. A row's sub-lines draw `rail.js` `mainTree`. |
| `js/row-state.js` | A chat's row word and mark from the backend's state: Signed out, Needs you, "Needs you, sign-in", Running a command, Thinking (with "N queued"), Tidying up a long chat, Trying again, No sign of progress, Waiting for Claude, Failed, Stopped; the backend's "Your turn" and "Idle" get no word. |
| `js/dnd.js` | Pointer-event drag and drop, ghost moved by `transform`, drop-zone geometry, the intent on drop. |
| `js/rail.js` | The background panel: helpers, Claude's background shells and monitors from their start, your runs once due (`cardAt`), the waiting card, scheduled tasks last; patched as the sidebar is. |
| `js/runs.js` | Your `!` run's row and state line; `bgState` and the who sign for the panel. |
| `js/report-replies.js` | Claude's reply to a helper's report: which reports a reply answers. Pure. |
| `js/bg-view.js` | A run's view: header, `titleWithCrumb`, command, output in a terminal (`term.js`), earlier output; keys go to the program while it has focus (`termInput`, `termSize`); the `!` band in the box's place (`runDockHTML`). |
| `js/term.js` | The view's terminal emulator: xterm.js from `vendor/xterm` (pinned, documented API only), theme from the palette, fit, keys out, `termFind`; its 1 MB per run cut by `raw-cut.js`, the terminal on screen keeping its lines. |
| `js/raw-cut.js` | Where a raw terminal stream is cut: after a whole character and a whole escape sequence. DOM-free; `terms.ts` imports it. |
| `js/transcript.js` | The conversation panel (header, log, the box as its last row): mounts the view, `renderLog` (patch by key, signatures as short hashes, `logBuilds`), `renderStream` (only the streaming block), earlier pages, the Send now tween (`tweenQueueHead`), `copyCode` (the page is the clipboard's one writer), jump marking, the log's click handlers; wires `onDiffRedraw`. |
| `js/log-keys.js` | The block-key vocabulary (`you:`, `bang:`, `ans:`, `peer:`, `run:`, `wave:`, `files:`, `done:`, `day:`, `perm:`, `wait:`, `na:`, `held:`, `q:`, `earlier`, `stream`, `live`, `queue`) and its parsers, used by `transcript.js`, `ui-state.js` and `find.js`. |
| `js/log-items.js` | Pure: items to `[key, html]` blocks (`itemsHTML`): the turn state machine, prompts, peers, waves, report lines, Retitled lines, `!` run placement (`placeBangs`), the held, sent and queued bands with Send now's button. Inputs are arguments; no module state. |
| `js/log-steps.js` | Steps: the folded run line, a step expanded in place (`runView`), "Show all" for a step's result (`toolOutput`), `connOf` and `serverOf` (Plumie's own server names excluded), `liveName`. |
| `js/log-live.js` | The live line only: its phase words and the newest running step. |
| `js/log-scroll.js` | Where the log stands after each render (room, tail, held, chasing, `toEnd`); `transcript.js` hands it `renderLog` through `onRenderLog`. |
| `js/diff.js` | Diff views cut at 20 lines, `netPatches`, and the one owner of open and shown-whole diffs (newest 200 keys each). |
| `js/made-files.js` | The file lines under a reply (`filesHTML`), opening by kind (`openFile`), Show in Finder. |
| `js/images.js` | Thumbnails (sized before load) and the image viewer. |
| `js/preview.js` | The file preview pane and its find (`findIn`, the page's one matcher), the note and Details for a file Claude changed. |
| `js/find.js` | ⌘F: the bar, `find` and `found`, each match's range by block key, the jump through `ui-state.js` `jumpTo`, CSS Custom Highlights; 8 ms slices. |
| `js/path-links.js` | Paths in replies: `resolvePaths` once per render for new spans, answers kept for the chat on screen; links open through `made-files.js` `openFile`. |
| `js/composer.js` | The message box and its row of buttons, the Actions list, `!` mode, image paste, a refused send given back. |
| `js/card.js` | The needs-you card and status line, every choice a click; picks kept until the answer is acked. |
| `js/keys.js` | The one keyboard dispatcher: layers in a fixed order (preview, image viewer, Past chats, Connections, sidebar drag), then the chat keys; no keyboard modes. |
| `js/toast.js`, `js/plain-click.js`, `js/mark-time.js` | The toast line; a click that acts only when no text was selected and no double-click follows; a gutter mark's time on hover. |
| `js/fuzzy.js` | The one fuzzy matcher (fzf v2 style ranking and highlight). DOM-free; the backend imports it for the Open list. |
| `js/past-chats.js` | Past chats: search, rows, Back to chat, `openSession`; the session-id parser (`idQuery`); `showWhenThere(sid, show)` shows a chat the ack named once its `session` frame is there. |
| `js/new-chat.js` | New chat: shows the empty chat there is, else sends `newSession {cwd: "", first: true}` (the folder comes with the pick); `ensureChat`. |
| `js/chat-head.js` | The conversation header: title or Rename, Close chat and its menu, Close chat's "Confirm?", "Works in <folder>" with Open folder, the group line and its list; `registerHeaderSlot`. |
| `js/model-list.js`, `js/mode-list.js` | The model list (first 40 models) and the mode list under the header's arrow; `setModel`, `setMode`. |
| `js/folder-list.js` | Where a chat works: "Works in: …" with Change, the folder list (added folders, last used first, Remove from list, Add a folder…, Make a new folder for this chat); owns the added folders, stored as `ui.folders`. |
| `js/folder-pick.js` | The Mac folder picker through the shell, else the backend's dev fallback (`pickFolder`, `picked`). |
| `js/mem-line.js` | The memory warning line above the chat list. |
| `js/mcp-panel.js` | Connections: the header button, the list over the chat, each row's word and buttons, `mcpAction`; a keys layer. |
| `js/trouble.js` | Plain errors: the connection line after a failed step (`connLines`, drawing only), `followConns` (asks the chat's `mcp` once per failed step, writes `signInFor`), the signed-out line, the Claude Code missing screen. |
| `js/diag-copy.js` | "Copy what happened": asks `events`, words them, hands the text to the clipboard. |
| `js/official.js` | The official Claude Code pages (install, sign in, connections). |
| `js/rules.js` | The rules line and card from the folder's `harness` frame; `harness {act: "decide"}`. |
| `js/theme-switch.js`, `js/theme.js` | The theme choice (switch, system listener, UI state `theme`, the localStorage copy); the head script that applies it before first paint. |
| `css/app.css`, `css/dark.css`, `css/preview.css`, `fonts/` | The look; bundled fonts; preview token colours from highlight.js's GitHub and GitHub Dark themes. |

Page unit tests: `app/web/test/*.test.js` (`node --test`; `stub-dom.js` gives inert browser globals), with `app/web/dev/check-web.mjs` (syntax, imports resolve, no cycles, no stray `window` writes, no unloaded file).

### Shell (`app/shell`, Swift, built with swiftc)

| Module | Responsibility |
|---|---|
| `main.swift` | Starts AppKit on the main actor. |
| `AppDelegate.swift` | Window, quit vs Stop All Work vs Restart Backend, one sheet at a time, the error view; awaits a daemon still starting before the quit check; shows the backend's `summary` sentence. |
| `Menus.swift` | Menu bar (App, Edit, View with zoom, Window). |
| `TitleBar.swift` | Integrated title bar, drag strip, double-click action. |
| `WebView.swift` | One WKWebView, chrome injection (`in-app`, `fullscreen`, `--titlebar`, `PLUMIE_CLOCK24`), page zoom (`pageZoom` in UserDefaults), navigation policy, snapshot hook, `pickFolder`. |
| `DaemonFiles.swift` | Reader of `daemon.json` (with `handover`), the HTTP reply types, the `daemon.log` tail for the error view. |
| `Backend.swift` | Finds or starts the daemon (posix_spawn, always `--state-dir`, `--harness` when `config.json` names one, a `Child` box only while it waits), async HTTP with timeouts, slow vs gone, handover; the badge poll every 2 s in the common run-loop modes with `HostState`'s query. |
| `HostState.swift` | What the Mac reports that the backend can't read: memory-pressure level, thermal state, whether the app is front. |

Shell test: `app/shell/test/DaemonFilesTest.swift` decodes the goldens in `app/shell/test/golden`; `shell-contract.test.ts` checks a real daemon's files and replies against the same goldens.

### Tooling

- `app/check.sh [--page|--changed|--queue|--times|--shell]`: parts backend (tsc, tests, leak guard), shell, web, merge, then page; five pass lines with `--page`. `PLUMIE_BUDGETS=1` adds the budgets part. Heavy page runs queue machine-wide (`app/web/dev/check-queue.sh`).
- `app/backend/tsconfig.json`: the `noEmit` type check of `src`, `dev` and `test`.
- `app/web/dev/merge-guard.mjs`: the merge guard (under "Interfaces"); its test is `app/web/test/merge-guard.test.js`.
- `app/web/dev/cdp/`: `run.sh`, `cdp.mjs`, `helpers.mjs`, `chrome.sh`, `backend.sh` and one `.mjs` per suite; `app/web/dev/chrome-bin.sh` fails without chrome-headless-shell. See [Page checks](Page%20checks.md).
- `app/build.sh` (builds `build/Plumie.app` in a temp bundle, copies the harness bundle unless `app/.harness-live` names a checkout, checks it, swaps it in), `app/harness/pin.sh` (pins agent-harness into `app/harness/bundle/`), `app/dev.sh [--script]` (the backend for a browser).
- `.github/workflows/check.yml`: CI on every push to main and every pull request.

## Data flow

1. A page action: DOM event -> `keys`/`composer`/`card`/`sidebar` -> `connection.act()` with an id -> WebSocket -> `router.ts` (schema check, parsed fields, aliases) -> one handler (`sessions.ts`, `session.ts`, `cards.ts`, `layout.ts`, `ui-state.ts`, `open.ts`, `preview.ts`, …) -> state change -> `publisher.changed(sid)` -> the handler's `session` frame, then `ack {id, ok, error?, result?}` to the sender. The page selects a chat it made or opened by the ack's `sid` (`past-chats.js` `showWhenThere`). While down, an action is refused with a toast and local state stays.
2. A message: `session.ts` `input` -> `sdk.ts` input queue -> CLI. SDK messages come back to `session.ts` dispatch, which feeds `status.ts`, `transcripts.ts` (SDK events), `stream-preview.ts` and `publisher.ts` in the fixed order below.
3. Transcript: the CLI writes JSONL. `tail.ts` reads new bytes (one 4 MiB slice per loop turn) -> `claude-jsonl.ts` classifies -> `transcript.ts` and its parts reduce to items -> `takeChanges()` -> `publisher.ts` flush -> `items` to pages viewing that conversation. The SDK stream carries only control and live state; the stream preview clears when its record lands.
4. Status: `status.ts` per chat plus transcript facts -> `session-state.ts` derives `session.state` -> a `session` frame only when the meta changed; the badge count follows in `BadgeCounter`.
5. Terminals: `cli-terminals.ts` watches pid files -> `session.ts` yields or takes back (`takeover.ts`); `macos.ts` gives process facts. With neither Plumie's process nor a terminal on a chat, `session.ts` tells `transcripts.ts` the process ended, so nothing reads running.
6. Page render: frame -> `state.js` applies it -> parts marked dirty -> one pass per animation frame in the order conv, header, log, stream, card, rail, side (the sidebar last: it reads `signInFor`, which `trouble.js` sets), each part patching only what changed. Frames whose follow-up code reads the drawn log (an `items` reset during a restore, an `output` or `term` reset) render at once.
7. UI state: page changes -> `ui {patch}` 300 ms after the last change -> `ui-state.ts` -> `state.json`; `hello` returns it.
8. Folders: the folder list is the page's own (`ui.folders`); `checkFolders` checks the rows on screen once per opening; `newSession` and `continueSession` with `create` make the folder first. A continue starts the process with `resume`, `forkSession` and the new `cwd`; its init id goes through `rekey`.
9. Shell: `Backend.swift` reads `daemon.json`, pings, polls `/api/badge` every 2 s, calls `/api/quit-check`, `/api/stop`, `/api/restart`; on a loss it reads `daemon.json` `handover` to wait for the successor.

Order inside `session.ts` dispatch: `noteBash` and `notePeer` before the init rekey; rekey before `turnStarted`; on `result`, `transcripts.sdkResult` (which waits for the turn's own records, `Tailer.afterBacklog`) before `status.result`, then the turn end, notes, release of held messages. On exit: `ended()` before `status.processEnded`, before the queue starts the next process.

## Concurrency model

- Daemon: one Node event loop owns all state. Frames, acks, SDK messages, timers and file reads run one at a time. No worker threads.
  - No synchronous child process outside the crash exit's one listing (`macos.ts` `procRowsSync`). Every child goes through `child.ts` or one of the listed exceptions, each with its own end.
  - Synchronous file work on the loop only for small files (state.json, pid files, metas, the menu cache at start) and one transcript slice of at most 4 MiB per loop turn. Preview reads, the menu cache write and the rules reads are async. `folders.ts` `makeDated` is synchronous (`mkdir` of one name), as its caller, `session.ts` `start`, is.
  - Timers: transcripts poll 1 s; publisher recheck 60 s (only chats whose state changes with time); publisher retry 1 s after a failed flush; output views 1 s while shown; terms 16 ms; stream preview 50 ms; store write at most 1 s; menu cache 1 s after the last change; idle end per chat; writer debounce 20 s and spacing 2 min; process table readers (resources 5 s tree and 15 s footprint, detached 3 s or 15 s, leftovers 15 s) on one shared listing; pid files 2 s with a 500 ms minimum between scans; the code hash and bundle reading on one 10 s tick; daemon idle exit check up to 60 s. Timers that must not hold the process are `unref`.
  - A flush runs after the synchronous run that changed state, each chat in its own `try`, so one failure re-queues only that chat. A change during a flush marks the chat dirty and re-runs after it, so frame order is fixed.
  - Async handlers can reply out of order; each request carries its id or `seq`, and the page matches replies by it.
- Real-time paths: none is hard real-time. Soft real-time paths (NFR-22) are streaming text, terminal output, running marks and live timers. None waits on file or process I/O: the stream preview is fed from SDK messages in memory, terminal parts from pty data in memory, marks run on the compositor (each moving part an `<svg>` box of its own), and the 1 s ticker writes only text that changed. Process listings and file stats run on their own timers, never inside these paths.
- Page: one main thread. Frames apply to state in arrival order; rendering is coalesced to one pass per animation frame, a 0 ms timeout while the page is hidden (a hidden page gets no frames); find works in 8 ms slices; fetch and FileReader results land between passes.
- Shell: the AppKit main actor for UI and callbacks; `URLSession` async with 2 s timeouts for polls (3 s for stop and restart); `ps` and spawn on one serial queue; the badge timer in the common run-loop modes, so a held menu or a resize does not pause it.
- Between processes: the shell and the daemon are independent. The shell waits up to 20 s for a daemon. A handover passes the state folder's lock from the old daemon to its successor (`--after <pid>`).

## Interfaces

### Protocol

`app/web/js/protocol.js` is the one schema of the WebSocket; the page (`connection.js`) and the backend (`router.ts`, `publisher.ts` and their tests) import it. A frame is JSON `{t, …}`. Field types are `str`, `num`, `bool`, `obj`, `arr`, `any`; a trailing `?` also takes a missing field or null. At run time a field more is ignored both ways; `problem(from, msg, strict)` refuses it in tests. A frame that doesn't fit is dropped with a log line or a console warning.

Current facts:
- `VERSION` is 12. It goes up by one on every change a page of the other version can't read. A page meeting a newer daemon reloads once per version; one meeting an older daemon shows "Updating…", sends nothing and waits. Removing a frame or field the page never sends or reads needs no bump (an older page's extra field is ignored).
- Transport: `/ws` on 127.0.0.1, `auth {token}` first within 10 s, 32 MB frame cap (close 1009), close 4001 on a failed auth.
- Handshake: `auth {token}`, then `hello {v, code, sessions, pending, layout, menu, ui?, update?}`, key order pinned by the goldens (FR-WIRE-17). Hello's sessions also carry `agents`, `background` and `stream`.
- Actions carry an `id` and get exactly one `ack {id, ok, error?, result?}`, to the page that sent it. `result` is what the handler returned besides `ok` and `error`: `{sid}` for `newSession`, `openSession`, `continueSession`, `wake` and the chat actions that return a send result. A handler that throws acks `ok: false` with a plain sentence (`FAILED`); after a stop began every action acks `STOPPING`. The page fails an action with no ack after 15 s (6 minutes for `mcpAction`, whose sign-in waits up to 5 minutes).
- A request that isn't an action and fails (Open folder on a chat closed meanwhile, a handler that throws) is a `toast` to that page; `mcp` on a closed chat is an `mcp` frame with the error and no servers.
- Array and object fields of page frames are read by one parser each (`PARSE`: `send.images` and `sendNow.draft.images` by `imagesOf`, `sendNow.draft` by `draftOf`, `checkFolders.paths` and `resolvePaths.paths` by `stringsOf`); the router hands its handlers the parsed copy (`parsed`). `ui.patch` has its own parser, `ui-state.ts` `patchUi`.
- Images in a send: PNG or JPEG, 5 MB each, 20 MB together (`IMAGE_TYPES`, `MAX_IMAGE_BYTES`, `MAX_TOTAL_IMAGE_BYTES`), so a frame stays under the 32 MB cap. The page checks before it sends, the backend again (`prompt-content.ts` `imageError`).
- `item`, `agent` and `background` shapes are `transcript-types.ts`'s, field for field.
- Contract tests: golden frames in `app/backend/test/golden/` checked strictly against the schema (`protocol-golden.test.ts`).

Page to backend, requests answered by data (no ack):

| Frame | Fields | Meaning |
|---|---|---|
| `auth` | `token` | First and only once. |
| `view` | `sid, agent?, from?, bg?` | A conversation (`agent` null for the main one) or a run's output (`bg`: a tool use id, a `!` run's or a detached run's id); `from` is where the page's loaded part begins. Answered by an `items`, `output` or `term` reset. |
| `earlier` | `sid, agent?, before` | The 160 items before `before`. |
| `earlierOutput` | `sid, bg, before` | Output before a byte or event offset. |
| `toolOutput` | `sid, agent?, toolUseId` | A step's whole result, answered by `toolOutput`. |
| `find` | `sid, view?, q, seq?` | The matches of `q` in the whole view (`view` a helper's, shell's or monitor's id, null for the main conversation); answered by `found` with the same `seq`. |
| `listRecent` | `filter?, idPrefix?` | The Open list; with `idPrefix` (an id's first 8 or more characters, lowercased) the past sessions whose id starts with it. Answered by `recent`. |
| `checkFolders` | `paths, chosen?` | Whether named paths are gone; a path in a protected folder only when `chosen`. Answered by `folderState`. |
| `pickFolder` | | The dev fallback of the folder picker (`<state>/pick-folder`), answered by `picked`. |
| `preview` | `path` | A file's preview, answered by `preview`. |
| `open` | `path?, url?, reveal?` | Opens a path or an http(s) URL; `reveal` selects it in Finder. |
| `openFolder` | `sid` | The chat's folder itself in Finder. |
| `resolvePaths` | `sid, paths` | Inline-code paths of a render, against the chat's folder and home; answered by `pathState`. |
| `mcp` | `sid` | The chat's MCP servers, read now; answered by `mcp`. |
| `events` | | The recent events and versions, answered by `events`. |
| `claude` | | Whether Claude Code is there, answered by `claude`. |
| `ui` | `patch` | UI state the page holds; the last writer wins; sent again whole on a reconnect. |
| `termInput` | `sid, bg, data` | Keys typed into a run's terminal, raw (`\x03` is Ctrl-C). No ack. |
| `termSize` | `sid, bg, cols, rows` | The size the view gives a run's terminal. No ack. |

Page to backend, actions (each with `id`, acked; listed in `ACTIONS`):

| Frame | Fields | Meaning |
|---|---|---|
| `send` | `sid, text?, images?, uuid?` | A message. |
| `bang` | `sid, command, uuid?` | A `!` command. |
| `answer` | `sid, requestId, answer?` | An answer to a needs-you card. |
| `interrupt`, `background` | `sid` | Stop Claude; send the running step to the background. |
| `sendNow` | `sid, draft?` | Send the queued messages now; `draft` the box's `{text, images, uuid?}`. `controls.ts` `nowRoute` picks the route. |
| `close` | `sid` | Close the chat. |
| `wake` | `sid` | Start the chat's process with no message, so other chats reach it again. |
| `newSession` | `cwd, create?, newFolder?, first?` | A new chat; `create` makes the folder first; `newFolder` makes a dated folder of its own inside `cwd` with its first message; `first` places it first under Not in a group. |
| `continueSession` | `sid, cwd, create?, newFolder?` | Continue a chat in another folder (a fork there); its idle process ends first. |
| `chooseFolder` | `sid, cwd, newFolder?` | A new chat's folder before its first message. |
| `rename` | `sid, title` | The chat's own title at once, mid-turn too; refused while a terminal holds it. |
| `openSession` | `sid` | Open a past chat. |
| `cancelTakeover` | `sid` | Drop the message waiting to take a chat back from a terminal. |
| `setModel` | `sid, model, effort?` | Model and thinking level, now or for the next start. |
| `setMode` | `sid, mode` | Permission mode: a running process takes it from Claude's next step, a stopped chat at its next start; refused while a terminal holds the chat. |
| `reviewed` | `agentId` | A helper's report or a file marked read. |
| `moveSession` | `sid, before?, after?, group?` | A chat moved before or after another, or last into a group (`others` is Not in a group). |
| `newGroup` | `sid, onto, group, name?` | A group of a chat not in a group and the one dropped on it. |
| `ownGroup` | `sid, group, name?, before?` | A group of one chat alone, before group `before` or last. |
| `moveGroup` | `group, before?` | A group moved whole. |
| `renameGroup` | `group, name` | |
| `moveToGroup` | `sid, group` | Into a group at the place its start gives it, newest first. |
| `removeGroup` | `group` | Its chats, closed ones too, go to Not in a group. |
| `mcpAction` | `sid, name, action` | `login`, `logout`, `reconnect`, `enable`, `disable` or `cancel` (ends a running sign-in); acked once it ran, its outcome in the next `mcp`; refused while that server is busy or a terminal holds the chat. |
| `bangStop` | `sid, bg` | Stop your `!` command. |
| `bangBackground` | `sid, bg` | Send your running `!` command to the background; the box is free. |
| `stopTask` | `sid, bg` | Stop Claude's background shell or monitor through the SDK. |
| `detachedStop` | `sid, bg` | Stop a detached run: SIGTERM, SIGKILL after 3 s. |
| `harness` | `act, key, choice, text?` | The rules card: `act: "decide"`, a conflict's key, choice `plumie` (a stored `synopia` loads as it, FR-REN-06), `mine` or `merged` with `text`. The new frame goes to every page before the ack. |

Backend to page:

| Frame | Fields | Meaning |
|---|---|---|
| `hello` | `v, code, sessions, pending, layout, menu, ui?, update?` | After auth: everything the page needs. |
| `session` | `id, replaces?, title?, name?, now?, cwd?, prs?, state?, model, effort, ask?, outbox?, bang?, bangs?, held?, agents?, background?, stream?, layout?, gone?, mode, modes?, crons?, detached?, mem?, files?, newFolder?, reach?, peer?` | A chat's meta, to every page when it changed. `replaces` and `layout` once on an id change; `{id, held}` alone for messages held behind a card. `state` from `session-state.ts`. `mode` is the SDK's permission mode (null until known), `modes` what Change mode offers. `crons` `[{id, schedule, recurring, prompt}]`. `detached` `[{id, pid, pids, description, cmd, at, end, stopped, out, path}]`, one per Bash call, `out` one of `file`, `null`, `pipe`, `tty`, `other`, `none` or null. `mem` the processes' bytes, null with no process. `files {gone}`. `newFolder`: works in a folder of its own made with its first message (`cwd` is '' until then). `reach`: `awake` while its process runs, `asleep` when Wake can start one, '' neither; `peer`: it took part in cross-chat messaging. |
| `memory` | `low, total, sid?, bytes?` | Memory pressure, to every page; under it the largest chat. |
| `started` | `sid, from` | A chat started another (`start_session`): a page viewing `from` shows `sid`. |
| `layout` | `layout` | The sidebar's groups and order, whole, closed ids included (hidden). |
| `removed` | `id` | A chat closed. |
| `items` | `sid, agent?, upsert, total, reset, prepend?` | A conversation's items, to its viewers. |
| `agents`, `background` | `sid, upsert` | Helpers (with `review`) and background entries. |
| `pending` | `sid, request?, cleared?` | A needs-you card came or went. |
| `stream` | `sid, text?, from?, clear?` | The text Claude is writing, to the viewer: `text` goes at offset `from` of the page's text, `from: 0` is the whole text (on view, after a block landed, after the page missed a frame). The page applies an append only when `from` equals its length. `{sid, clear}` to every page. |
| `menu` | `cwd, commands, models, aliases?` | A folder's commands and models; `aliases` maps a bundled skill's bare name to its `harness:` row. |
| `toast` | `text` | |
| `toolOutput` | `sid, agent?, toolUseId, text` | A step's whole result. |
| `found` | `sid, view?, q, seq?, hits, total, more?` | `hits [{id, at: [[from, to]]}]` in transcript order (`id` an item's, or the view's for a shell), offsets in `find.ts` `itemText`; `more` past 10,000. |
| `output` | `sid, bg, text, err?, from, to, total, reset?, prepend?, lost?` | A part `[from, to)` of a shell's output (bytes) or a monitor's events: a reset, the part before what the page has (`prepend`), else what came after. `lost`: `none` (no output file yet) or `gone`. |
| `term` | `sid, bg, data, from, to, live, reset?` | A run's raw terminal stream `[from, to)` in characters: a reset with all that is kept, then each part; `live` false once it ended. |
| `recent` | `filter, sessions, total?, folders?, matched?, error?` | The Open list: at most 50 rows and the totals. |
| `picked` | `path?, error?` | The dev folder picker's answer. |
| `folderState` | `states` | Per path asked: `{path, gone}`. |
| `pathState` | `sid, states` | Per path asked: `{p, path, kind}`, `path` absolute and `kind` `file` or `folder` when it is there, both null when not. |
| `preview` | `path, opened?, display?, lang?, html?, lines?, truncated?, size?` | A text file's preview with `hljs-*` spans, or `opened` for a file the Mac's app opened. |
| `restore` | `sid, texts, images?` | Messages that didn't go, back in the box, with their images (`{mediaType, data, n?}`). |
| `update` | `pending` | A code update waits for the daemon to be free. |
| `mcp` | `sid, servers, error?, note?, reading?` | A chat's servers `[{name, status, kind, scope, signIn, reconnect, busy, raw, fail}]` (`raw` a failed one's scrubbed status error, `fail {action, kind, why, minutes?}` the row's last action's error), the last action's error, a note instead of the list (a terminal holds it), `reading` while asked. To every page, whole. |
| `events` | `app, claude, os, events` | The versions (null when not known) and the recent events `[{at, folder, kind}]`, kinds `mcp`, `signedout`, `claude`. To the page that asked. |
| `claude` | `found` | Whether Claude Code is there: after hello, and when asked. |
| `harness` | `cwd, files, conflicts, overlaps, effects, clashes, comparing, failed` | A folder's rules assessment, whole: to a page viewing a chat there, and to every page after a change. |
| `ack` | `id, ok, error?, result?` | The one reply to an action. |

Version history:

| Version | Change |
|---|---|
| 1 | The first schema. |
| 2 | The backend owns the sidebar layout. |
| 3 | Folders, a new chat in a folder, search over every past session, continue as a fork. |
| 4 | An open-items frame and action (removed in 5). |
| 5 | Open items removed. |
| 6 | Terminals: `term`, `termInput`, `termSize`. |
| 7 | `menu.aliases`. |
| 8 | The rules card: `harness`. |
| 9 | Memory: `session.mem`, `memory`. |
| 10 | New folders and groups (`newFolder`, `first`, `chooseFolder`, `rename`, `moveToGroup`, `removeGroup`, `openFolder`, `pickFolder` and `picked`, `ui.folders`), Connections and plain errors (`events`, `claude`, `mcp` rows' `raw` and `fail`), the files Claude made (`session.files`, `open.reveal`), a permission's chat choice in `answer`, search by id (`listRecent.idPrefix`). |
| 11 | `ack.result`; replies for failed requests. Removed: page frames `listFolders`, `completeFolder`, `fileRead`; server frames `folders`, `completion`; the meta's `files.ready`. |
| 12 | `stream {sid, text, from}` appends from an offset. |

### HTTP (token in the query)

| Endpoint | Reply |
|---|---|
| GET `/api/ping` | `{ok, pid, code, v}` |
| GET `/api/badge` | `{badge}` from the cached count; the query carries the shell's `pressure` (normal, warning, critical), `thermal` (nominal, fair, serious, critical) and `front` (1, 0) for `resources.ts`. |
| GET `/api/quit-check` | `{running, background: [{sid, kind}], counts: {<kind>: n}, summary}`; `summary` is the sentence after the alert's question, empty when nothing runs; `background` keeps its list shape for older shells. |
| POST `/api/stop`, `/api/restart` | 200 |
| GET `/api/image` | Image bytes: a transcript ref, `file:<abs>` (a path the chat answered for), or `draft:<id>`; `thumb=1` for a thumbnail. |

The log never holds a request URL or the token.

### Files

| File | Owner | Readers |
|---|---|---|
| `<state>/daemon.json` `{pid, procStart, port, token, version, code, v, handover?: {reason, successor}}`, 0600, atomic | `daemon-files.ts` | `DaemonFiles.swift`, tests |
| `<state>/backend.lock` (kernel lock, never removed) | `daemon-files.ts` | |
| `<state>/daemon.log` (+`.1`, copytruncate at 5 MB) | the daemon's stdout and stderr | `DaemonFiles.swift` (last line, error view) |
| `<state>/state.json`, `drafts/` | `store.ts` (sections by their owners, "State ownership") | |
| `<state>/menu-cache.json` | `menu.ts` | |
| `<state>/footprint.json` (overwritten every 15 s) | `footprint`, run by `macos.ts` | `macos.ts` `parseFootprint` |
| `backend.log`: `~/Library/Logs/Plumie/` for the app's state folder, else `<state>/backend.log`; 0600 in a 0700 folder | `log.ts` | page checks |
| `~/.claude/projects/**` | Claude Code | `tail.ts`, `claude-jsonl.ts`, `transcript-files.ts` |
| `~/.claude/sessions/<pid>.json` | Claude Code | `cli-terminals.ts` (never `*.key`) |
| `app/harness/bundle/` and `app/harness/PIN`, committed | `app/harness/pin.sh` | `build.sh`, `bundle.ts` |
| `Contents/Resources/harness/` in the app, or the checkout `app/.harness-live` names (gitignored) | `build.sh` | `bundle.ts` through `--harness` |
| `Contents/Resources/config.json` `{node, backend, harness}` | `build.sh` | `Backend.swift` |

`<state>` is `~/Library/Application Support/Plumie/` for the app, `app/.dev-state/` for `dev.sh`, a temp folder per page-check run. Details are in [Daemon files](Daemon%20files.md).

Handover: once the successor reports `loaded`, the old daemon rewrites its `daemon.json` with `handover: {reason, successor: <pid>}` and exits without removing it; the successor overwrites `daemon.json` when it listens. The shell treats "daemon gone, `daemon.json` has `handover`" (or names another pid) as a handover. A failed successor leaks no descriptor and logs `handover.failed` with its cause; the old daemon stays and toasts. No log text is a signal.

### state.json

Written atomically (temp file, then rename), 0600, compact, at most once per second, only by the daemon that holds the lock (`store.ts`):

```json
{
  "version": 1,
  "open":     [{"id": "…", "cwd": "…", "openedAt": 0, "closedAt": null}],
  "layout":   {"groups": [{"id": "g…", "name": "…", "ids": ["…"]}], "others": ["…"]},
  "reviewed": ["<agentId>", "file:<item id>|<path>"],
  "models":   {"<sid>": {"model": "…", "effort": "…"}},
  "rules":    {"<sid>": ["Bash(npm run test:*)"]},
  "answers":  {"<toolUseId>": "Allow once"},
  "plans":    {"<toolUseId>": "<plan text the card showed>"},
  "status":   {"<sid>": {"status": "idle", "at": 0}},
  "ended":    {"<sid>": 0},
  "endedFailed": {"<sid>": true},
  "peers":    {"<sid>": 0},
  "wake":     ["<sid>"],
  "written":  {"<sid>": {"title": "…", "now": "…", "waiting": true, "at": 0, "history": [{"title": "…", "at": 0}]}},
  "settings": {"writerModel": "…", "assessModel": "…", "model": "…"},
  "harness": {
    "assessed":  {"user": {"rules": "<sha256>", "file": "<sha256>", "at": 0, "conflicts": [], "overlaps": [], "effects": []}},
    "decisions": {"<conflict key>": {"choice": "plumie|mine|merged", "text": "…", "ours": "…", "theirs": "…", "scope": "user", "at": 0}}
  },
  "ui": {
    "current": "<sid>", "view": "<agentId>|null", "theme": "light|dark|null", "folders": ["…"],
    "openList": {"filter": "…"}, "folderList": {"filter": "…", "sid": "<sid>|null"}, "preview": {"path": "…", "scroll": 0, "find": "…"},
    "viewer": {"srcs": ["/api/image?sid=…&ref=…"], "froms": ["…"], "i": 0},
    "sessions": {"<sid>": {
      "scroll":  {"<view>": {"id": "<block key>", "off": 0, "seen": "<block key>[@<output end>]", "seenAt": 0, "newAt": {"id": "…", "at": 0}}},
      "earlier": {"<view>": "<oldest item id loaded>"},
      "steps": ["<view>|<item id>"], "folds": ["<view>|<block key>#<n>"],
      "draft": {"text": "…", "cursor": [0, 0], "images": [{"id": "…", "mediaType": "image/png", "size": 0, "n": 1}]},
      "cards": {"<requestId>": {}}
    }}
  }
}
```

- Caps: `reviewed` keeps the newest 4000, `answers` 2000, `plans` 100, trimmed on write and on load; `written.history` 50 titles; `harness` at most 12 conflicts. Every map entry is validated on load; a wrong one is dropped.
- Closed chats (`pruneClosed`, at each start and close): the newest 500 closed keep their `open` entry and their entries in `written`, `status`, `models`, `ended`, `endedFailed`, `rules` and `peers`. Older ones leave `open` (so the layout) and every section, as does any id that is neither open, a draft nor a new chat of this run.
- `harness`: `assessed` holds only successful comparisons; findings show while both hashes match. A decision applies while both its quotes are in their files.
- `peers`: chats that took part in cross-chat messaging, with when they first did; moved with an id change, dropped at close. `wake`: peer chats whose process ran at a handover, which the next daemon starts again with no message, then clears.
- `ui`: `<view>` is `""` for the main conversation, else the agent id. The page sends `ui {patch}` 300 ms after the last change (2 s at most) and at once on hide, `pagehide` and a send. A top-level field replaces the stored one; `sessions` merges per chat and field, `null` removing it; unknown fields and bad values are dropped. Never broadcast; the last writer wins.
- The window: `ui-state.js` owns which items a view holds, through `earlier`. Back at the end of a view for 1.5 s with more than 320 items loaded, it drops `earlier` and asks `view` with no `from`, so the reset is the last 160.
- Restore: the page applies `ui` before its first render; the scroll waits for the view's reset items, asks earlier pages up to the stored oldest id, then goes to the anchor (up to 5 more pages to find it, else the bottom). `seen` is the furthest block whose first line was on screen 1 s in a row with the window focused (`run@<offset>` for a run's output); `newAt` is the block the "New since" line sits above.
- Draft images: the page sends an image's base64 once; the backend writes `<state>/drafts/<sid>/<id>.png|jpg` (5 MB each, 20 MB per chat) and keeps `{id, mediaType, size, n}`; a patch that no longer lists an image removes its file; a send clears the draft; the page loads them back from `/api/image?ref=draft:<id>`.
- Nothing is in localStorage except the theme's first-paint copy. Never stored: transcript text beyond titles and Now lines, environment values, credentials.

### CLI flags and env

| Flag | Meaning |
|---|---|
| `--claude-dir <dir>` | Claude Code's folder (default `~/.claude`). |
| `--state-dir <dir>` | The state folder (0700); the shell always passes it. |
| `--port <n>` | 0 to 65535, default 0. |
| `--no-parent` | Dev: first stdout line `{port, token}`, no idle exit, no updates; static files from disk. |
| `--sdk-script <file>` | The scripted SDK over `--claude-dir` (needs it). |
| `--dry-run` | `open` and a take-over's signal log and act on nothing. |
| `--no-open` | `open` only logs (every page check). |
| `--after <pid>` | Set by the daemon this one replaces: wait for its pid to go. |
| `--harness <dir>` | The agent-harness plugin folder; a successor inherits it. |
| `--badge <list>` | What the Dock badge counts: any of `needs`, `review`, `ready` (default `needs,review`; the shell passes `needs`); a successor inherits it. |
| `--idle-ms`, `--exit-idle-ms`, `--update-read-ms`, `--successor-ms` | Test-only durations, positive ms. |

An unknown flag, a missing value, or a bad `--port`, `--badge`, duration or `--after` exits 2 (`Plumie backend: bad --<flag> <value>`).

Env read by the shell: `PLUMIE_STATE_DIR`, `PLUMIE_SDK_SCRIPT` (a fixture tree: `--claude-dir <tree> --sdk-script <tree>/sdk-script.json`), `PLUMIE_EXIT_IDLE_MS`, `PLUMIE_SNAPSHOT`, `PLUMIE_DEBUG_DRAG`. The backend's own: `PLUMIE_SESSION` (the process mark), `PLUMIE_LOGIN_ENV` (a successor skips the login capture); tests: `PLUMIE_TEST_RUN`, `PLUMIE_TEST_LEDGER`, `PLUMIE_GOLDEN`, `PLUMIE_BUDGETS`, `PLUMIE_PERF`.

### Backend internal seams

- Chat parts: `Session` builds each part once and holds it (`outbox`, `stream`, `idle`, `settings`, `bash`, `takeover`, `controls`). Each part gets a small object of the values and callbacks it needs (`BashCore`, `TakeoverCore`, `ControlsCore`, `SettingsCore`, the outbox's and idle's options with the chat's clock and timer), never a copy of the chat's fields. `Session`'s public calls (`runBang`, `stopBang`, `backgroundBang`, `cancelTakeover`, `terminalChanged`, `background`, `stopTask`, `sendNow`) delegate to them.
- `teardown(kind)` in `session.ts`: the one list of what ends with a process (idle timer, stream, cards, scheduled tasks, mode state, the next-start intent unless the kind keeps it). `onExit`, `yieldTo`, `close` and `stop` call it; `stop` and `close` also end `!` runs and drop held and queued messages; `start()` refuses a closed chat ("This chat is closed.").
- Next-start intent: `next: {kind: 'move', cwd} | {kind: 'wake'} | {kind: 'fork'} | null`. A yield drops a move or a wake and keeps a fork already asked for.
- `Session.rekeyTo(id)`: the only writer of `id` and `placeholder` (getters over private fields); it writes `status[newId]` and returns `{from, wasNew}`. `Sessions.rekey` calls it and moves the rest with `store.ts` `moveEntries`.
- `ReadCore` (in `task-ledger.ts`, the base every reducer part imports): `items`, `item`, `changed`, `put`, `rev`, `touch`. Each part keeps its file state in a class rebuilt on `reset()`. One `takeChanges()` merges every part's changes; `agents()`, `getAgent()` and `background()` are cached by the newest revision of the conversation and its linked helper files.
- `Shown` (`publisher.attach`): the one view of a chat the publisher reads. `Transcripts.listen({changed, closed, rekeyed})`: `closed` makes `FileRefs`, `MadeFiles`, `Thumbs`, the publisher and the output views forget the chat; `rekeyed` moves their entries.
- `server.ts`: `Client.send(frame)` writes `frameJson(frame)` (the JSON kept for a frame marked by `sentOnce`); `sendStream(client, {sid, full, from})` sends an append, or the whole text after this page dropped one.
- Process table (`macos.ts`): `procTable.snapshot(maxAgeMs)` returns one parsed listing (resources 2.5 s, leftovers 5 s, a tree's end 0); `procTable.withEnv` only for the detached scan.
- Daemon parts (`daemon.ts` `Parts`): `stop`, `flush`, `settled` and the optional `read` that runs with each 10 s code reading.

### Page internal seams

- Render scheduler (`main.js`): `render(...parts)` adds to a dirty set and asks for one pass; `renderNow()` for code that reads layout right after (restore, find jump). `test-api.js` `settled()` and `passes()` let page checks wait for the pass; `inject` and `render` draw before they return.
- Log hooks: `ui.useLog(render, earlier)`, `onAnswered`, `onSending`, `onSession`, `diff.js` `onDiffRedraw`, `log-scroll.js` `onRenderLog`. `log-items.js` takes its inputs as arguments (the live line's step among them).
- Block keys: built and parsed only in `log-keys.js`.
- Per-chat page state: `state.js` `perChat({rekey, drop})`, with `rekeyIn` and `dropIn` for Maps, Sets and objects keyed by the id or `<id>|…`/`<id>:…`.
- Page check contract: suites use `window.__plumie` and DOM ids and classes. Page modules change freely behind it; ids and classes the suites select stay stable or move with the suite. `cdp.mjs` `check()` passes only on `=== true` or an explicit comparison; `ev()` throws on a page exception. Details in [Page checks](Page%20checks.md).

### Merge guard

`app/web/dev/merge-guard.mjs`, read-only git commands only. Facts and limits in [Merge guard](Merge%20guard.md).

- A merge M with parents P1, P2 and base B: for each side S, lines added in `git diff B S` that are absent from M's file, and that the other side's commits did not remove or change, are lost. Line counts are per file and three-way; a line the merge edited (60% alike), a base line both sides changed, a file the other side deleted, and a path named in a `Merge-guard-drops: <path>` line are not reported.
- A plain commit is checked against the 10 first-parent commits before it: it fails when it removes at least 10 and at least half of one commit's added lines and puts back at least half of what that commit removed. A `This reverts commit <hash>` or `Drops: <hash>` line excuses it.
- Output: `file:line` and the commit that added each line. Default (no argument) checks HEAD or the merge in progress (`MERGE_HEAD`); `--range A..B` and `--last N` check every commit.
- Runs: `check.sh` part `merge`; CI job `merge-guard` (`--range origin/<base>..HEAD` on a pull request, `<before>..HEAD` on a push, `fetch-depth: 0`) before the Linux job.

## Error handling

- Router: each frame in its own guard. A throwing action logs `router.failed t=<t>` by error name and acks `FAILED`; a throwing request toasts `FAILED` to that page; after stop began every action acks `STOPPING`. Unknown or unreadable frames are logged and the socket stays open. The server wraps `onMessage` and the HTTP handler as a last guard.
- Publisher: each chat's flush in its own `try`; a failure keeps the batch, logs `publisher.flushFailed` once until a flush of that chat works, and retries after 1 s; other chats flush.
- Output views: a failed read logs `output.readFailed` (error name) and the next look serves.
- Transcripts: every Tailer and watcher callback and each tick's per-chat step run guarded; a throw logs `transcripts.failed` once per step until it works again. A bad line is skipped; a rewrite resets the reducer.
- Chat process: a throw while handling one SDK message logs `session.messageFailed` and the stream reads on. A CLI that can't start is a failed start with "Claude Code couldn't start: <reason>" in its stderr tail.
- Children: `child.ts` resolves every child with its code, signal, output and error; no promise waits for ever.
- Store: a failed write keeps the dirty flag and retries next tick, logged once per error code. A parse or shape error sets the file aside (`.bad-<ms>`); a read error logs `store.unreadable` and fails the start with exit 1, leaving the file.
- Stop: the router stops first; modules stop; the daemon waits for every process tree (`reap.ts` `settled`: the 3 s grace and SIGKILL), flushes `state.json`, closes the server. A 10 s watchdog (under the shell's 15 s SIGTERM window) ends a stuck stop: it logs `backend.stopTimeout` with what it waited on, signals every owned tree, writes state.json, releases the lock and exits 0.
- Crash: `uncaughtException` and `unhandledRejection` log, send SIGCONT and SIGTERM to every owned tree (`reap.ts` `endAllSync`), flush `state.json` synchronously, remove `daemon.json`, exit 1; the shell restarts once, and that daemon ends the CLIs left over (`orphans.ts`).
- Page: an action refused while down toasts and keeps local state; an action not acked after 15 s, or when the socket drops, toasts that it may not have happened; a send refused or lost comes back to the box; card picks go only on an `ok` ack; a bad server frame is dropped with a console warning.
- Shell: a failed quit-check shows a confirm ("Plumie could not tell what is running") instead of stopping unasked; one sheet at a time; stop re-checks `procStart` before SIGTERM.

## External-system adapters

| Adapter module | External system | Topic doc |
|---|---|---|
| `sdk.ts`, `dev/scripted-sdk.ts`, `bundle.ts` (the plugin format), `mcp.ts` (control calls) | Agent SDK and the bundled CLI | [Agent SDK](Agent%20SDK.md) |
| `claude-jsonl.ts` (read through `tail.ts`, `transcript-files.ts`, `task-output.ts`) | Claude Code transcript files | [Claude Code transcripts](Claude%20Code%20transcripts.md) |
| `cli-terminals.ts`, `mcp.ts` (`claude mcp login`, `logout`) | Claude Code pid files and terminals | [Claude Code terminals](Claude%20Code%20terminals.md) |
| `daemon-files.ts`, `DaemonFiles.swift` | The daemon's own files shared with the shell | [Daemon files](Daemon%20files.md) |
| `macos.ts` (+ `child.ts`; `reap.ts`, `orphans.ts`, `resources.ts`, `detached.ts`, `leftovers.ts` use it), `open.ts`, `login-env.ts`, `pty.ts` (`script(1)`, `stty`), `folders.ts` and `file-refs.ts` (privacy folders), `thumbs.ts` (`sips`), `HostState.swift` | `ps`, `footprint`, `taskpolicy`, `lsof`, `sw_vers`, `script`, `sips`, `open`, memory pressure, privacy folders | [macOS](macOS.md) |
| `highlight.ts`, `highlight-child.ts` (used by `preview.ts`) | highlight.js | [highlight.js](highlight.js.md) |
| `WebView.swift`, `TitleBar.swift`, `AppDelegate.swift`, page `marks.js`, `dnd.js`, `composer.js` (`field-sizing`) | WKWebView and AppKit | [WKWebView and AppKit](WKWebView%20and%20AppKit.md) |
| `app/web/dev/cdp/*`, `chrome-bin.sh` | chrome-headless-shell | [Page checks](Page%20checks.md) |
| `app/web/dev/merge-guard.mjs` | git | [Merge guard](Merge%20guard.md) |

Plumie drives chats only through the SDK's typed API (`query`, its options, `canUseTool`, the `Query` methods, the typed messages, `listSessions`). These dependencies sit outside it, each in one module with a test that pins it and a safe failure:

| Dependency | Module | Facts and failure mode |
|---|---|---|
| The JSONL transcript records | `claude-jsonl.ts`, `tail.ts` | [Claude Code transcripts, the wording it depends on](Claude%20Code%20transcripts.md#quirk-the-reader-depends-on-the-clis-wording) |
| `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS` | `sdk.ts` (flag), `status.ts` (events) | [Agent SDK, "State events need an undocumented flag"](Agent%20SDK.md#state-events-need-an-undocumented-flag) |
| `cancelQueued` on interrupt | `sdk.ts` | [Agent SDK, "`interrupt()` takes no argument in the typings"](Agent%20SDK.md#quirk-interrupt-takes-no-argument-in-the-typings) |
| A background task's process as `ps` shows it | `macos.ts` (`procTable`), matched in `leftovers.ts` | [Claude Code transcripts, "a background task's process is known only by its command line"](Claude%20Code%20transcripts.md#quirk-a-background-tasks-process-is-known-only-by-its-command-line) |
| `ps -E` environments, `lsof -Ftn` | `macos.ts` (`procsWithEnv`, `stdoutOf`), used by `detached.ts` | [macOS, "Processes by an environment variable"](macOS.md#processes-by-an-environment-variable) |
| The CLI's pid files | `cli-terminals.ts` | [Claude Code terminals, "Pid files"](Claude%20Code%20terminals.md#pid-files) |
| The predecessor's names in old transcripts and state (`<synopia-moved`, `mcp__synopia__*`, choice `synopia`) | `claude-jsonl.ts`, `own-tools.ts`, `log-steps.js`, `store.ts` | [Claude Code transcripts, "transcripts hold the predecessor's names"](Claude%20Code%20transcripts.md#quirk-transcripts-hold-the-predecessors-names) |

Facts the documented surface leaves open are settled by one scripted check and recorded in the topic doc as shapes, never values.

## State ownership

| State | Owner (only writer) | Others |
|---|---|---|
| A chat's live status (busy, idle, waiting, …) | `status.ts` | `session-state.ts` derives `session.state`; the publisher sends it |
| `session.state` words, light, mark, needs-you, review count; the badge count; the quit sentence | derived by `session-state.ts` (pure); the count held by its `BadgeCounter` | page renders `session.state`; `/api/badge` reads the counter |
| "Interrupted" vs "turned down" | `claude-jsonl.ts` classification | |
| A main turn ended, and its "Worked for" time | `transcript.ts` (turn-end records; `sdkResult` from `session.ts` for Plumie's own process) | page draws "Worked for"; `status.ts` reads `turnRunning` for a chat no Plumie process drives |
| A helper running, waiting, stopped, left with work | `transcript-agents.ts` (facts) and `leftovers.ts` (the finding) | page renders `agents[]`; `backgroundOf` counts |
| Pending cards, chat rules (`state.json` `rules`), answer labels, answered plans | `cards.ts` | page shows `pending` |
| `state.json` `written` | `writer.ts` `WrittenText` | `sessions.ts` asks it to seed, move or drop; publisher and transcripts read it |
| `state.json` `peers`, `wake`; the Open list | `sessions.ts` | `session.ts` reports a peer through `onPeer` |
| `state.json` `status`, `ended`, `endedFailed` | `session.ts` | |
| `state.json` `models` (model and effort choice) | `chat-settings.ts`, held by `session.ts`; one resolver `session-types.ts` `resolveModel` | header and process read it |
| `state.json` `harness` (comparisons, decisions) | `assess.ts` | page renders `harness` (`rules.js`) |
| `state.json` `ui` | `ui-state.ts` (patches from the page; prune and rekey here) | page `ui-state.js` collects and applies |
| `state.json` `layout` | `layout.ts` | page renders it and sends intents |
| `state.json` `reviewed` | `store.ts` `ReviewedMarks` (through the router) | page via `agents[].review` |
| The closed-chat bound (500) and the key moves of an id change | `store.ts` (`pruneClosed`, `moveEntries`) | `store.test.ts` "ownership" checks one writer per section |
| A chat's `id` and `placeholder` | `session.ts` `rekeyTo` (called by `sessions.ts` `rekey`) | |
| A chat's folder (`cwd`); a new chat's own folder until its first message | `session.ts` (`newFolderIn`; made by `folders.ts` `makeDated`) | `transcripts.ts` receives it on open and move |
| Held and after-exit messages; the next-start intent | `session.ts` | |
| Queued messages | `outbox.ts`, held by `session.ts` | page shows `session.outbox` |
| A chat's `!` runs and their ends held behind a card | `bash-mode.ts`, held by `session.ts` | page shows `session.bang`, `session.bangs` |
| The terminal that holds a chat, the message waiting to take it back | `takeover.ts`, held by `session.ts` | page shows the take-over mark |
| A process's scheduled tasks | `idle.ts` (set through `session.ts` `setCrons`; cleared when the process ends) | page renders `session.crons` |
| A run's raw terminal stream, keys and size in | `terms.ts` | page `term.js` holds what it was sent; the plain text is `bang.ts`'s |
| Detached runs | `detached.ts` (in memory; found again by the mark after a restart); Bash calls from `transcript-background.ts` | publisher puts `detached` in the `session` frame |
| Process trees Plumie started, their live roots and ends in flight | `reap.ts` | `daemon.ts` waits on `settled` |
| The chat in view, each chat's memory, pressure, background priority | `resources.ts` | publisher sends `mem` and `memory`; `sessions.ts` asks the idle class; `writer.ts` pauses |
| Connections: servers, running action, each row's last error | `mcp.ts` | page keeps each chat's last `mcp` (`mcp-panel.js`) |
| The recent events | `events.ts` | page asks `events` (`diag-copy.js`) |
| Claude Code there or not | `main.ts` (`claudeFound`) | page renders `claude` (`trouble.js`) |
| Thumbnails | `thumbs.ts` (in memory, by hash, 16 MB) | page `images.js` |
| The files Claude made, gone or there | `made-files.ts` | publisher puts `files {gone}` in the meta and `ready` in the state |
| Token and port | `daemon-files.ts` | page URL |
| What the page holds of views (items, output, raw stream, step results) | the view on screen only (`state.js` `keepOnly`, `bg-view.js` `leaveRuns`, `term.js` `keepStream`, `log-steps.js` `keepOutputs`) | the backend has the rest; a view coming back asks with `from` |
| The page's own state per chat (drafts, scroll, card picks and sends, open lists and panels, the take-back wait, connection lines) | the page module that keeps it, registered with `state.js` `perChat` | |
| The folder list's added folders | page `folder-list.js` | the backend keeps them as `ui.folders`, unread |
| Theme | backend `ui.theme` | the localStorage first-paint copy |

## Known limits and ruled out

- Every open item of every open transcript stays in the backend's memory; the budgets measure it (`budgets.test.ts`).
- Undocumented dependencies change with any CLI update; each fails visibly in one module.
- The same chat open in a terminal and in Plumie: two writers on one transcript can interleave records; the take-over keeps one writer for chats Plumie holds.
- Ruled out: Electron (a second engine, about 150 MB); native SwiftUI (no Swift Agent SDK); listing terminal sessions in the sidebar; rendering from SDK messages (two render paths, no diffs in the SDK's history); a stdio relay through the shell (the page couldn't run in Chrome for checks); `permissionMode: 'default'` (every edit would stop for you); `node-pty` (a native module per Node version; `script(1)` gives the pty); a hand-written ANSI renderer (xterm.js's ESM build needs no build step); a `pbcopy` route for copy buttons (the web view's `navigator.clipboard.writeText` works on `http://127.0.0.1`); the SDK's `bridge` and `browser` exports (they need remote endpoints); worker threads (a long highlight runs in a child instead).

## FR to module traceability

| Requirements | Modules |
|---|---|
| FR-PLAT-01, 02 | daemon-files.ts, DaemonFiles.swift, daemon.ts |
| FR-PLAT-03, 16, 17 | Backend.swift, WebView.swift, TitleBar.swift |
| FR-PLAT-04, 05 | Backend.swift, HostState.swift, AppDelegate.swift, server.ts, session-state.ts |
| FR-PLAT-06 | main.ts |
| FR-PLAT-07 | login-env.ts |
| FR-PLAT-08, 09, 10 | daemon.ts, sessions.ts (`busy`), server.ts, store.ts, reap.ts |
| FR-PLAT-11 | daemon.ts, server.ts |
| FR-PLAT-12 | AppDelegate.swift, Backend.swift, server.ts, session-state.ts (`quitSummary`) |
| FR-PLAT-13 | daemon.ts, Backend.swift |
| FR-PLAT-14 | Backend.swift, identity.ts, main.ts |
| FR-PLAT-15 | WebView.swift, folder-pick.js, main.ts |
| FR-PLAT-18 | WebView.swift, Backend.swift, test-api.js, connection.js |
| FR-PLAT-19 | daemon-files.ts, daemon.ts, log.ts |
| FR-PLAT-20 | open.ts |
| FR-WIRE-01, 02, 03 | server.ts |
| FR-WIRE-04 | server.ts, publisher.ts |
| FR-WIRE-05 | protocol.js, connection.js |
| FR-WIRE-06, 07, 08, 09 | router.ts, protocol.js |
| FR-WIRE-10, 11 | connection.js, main.js, past-chats.js, mcp-panel.js |
| FR-WIRE-12, 13, 14, 16 | publisher.ts |
| FR-WIRE-15 | output-views.ts, task-output.ts, terms.ts |
| FR-WIRE-17 | test/protocol-golden.test.ts, test/golden |
| FR-STORE-01, 02, 03 | store.ts |
| FR-STORE-04, 05 | store.ts, sessions.ts, writer.ts, chat-settings.ts, cards.ts, layout.ts, ui-state.ts |
| FR-UI-01, 03, 04, 05, 08 | ui-state.js, ui-state.ts, state.js |
| FR-UI-02 | ui-state.js, log-scroll.js |
| FR-UI-06 | state.js (`perChat`), ui-state.js, card.js, mcp-panel.js, trouble.js, chat-head.js, model-list.js, mode-list.js, folder-list.js, rules.js, composer.js |
| FR-UI-07 | composer.js, ui-state.js |
| FR-SES-01, 05, 12 | session.ts, sessions.ts |
| FR-SES-02 | new-chat.js, folder-list.js, folders.ts, sessions.ts |
| FR-SES-03, 04 | chat-settings.ts, sdk.ts, mode-list.js, model-list.js |
| FR-SES-06 | writer.ts |
| FR-SES-07, 08, 15, 16 | chat-head.js, sessions.ts, past-chats.js, fuzzy.js |
| FR-SES-09 | session.ts, sessions.ts, folders.ts |
| FR-SES-10, 14, 17 | sessions.ts, session.ts |
| FR-SES-11 | takeover.ts, session.ts, cli-terminals.ts |
| FR-SES-13 | idle.ts |
| FR-BOX-01, 02, 03 | composer.js, keys.js, menu.ts |
| FR-BOX-04 | composer.js, prompt-content.ts, protocol.js |
| FR-BOX-05 | bash-mode.ts, bang.ts, pty.ts, composer.js |
| FR-BOX-06 | bang.ts, pty.ts, terms.ts |
| FR-BOX-07, 08 | outbox.ts, controls.ts, session.ts, log-items.js, transcript.js |
| FR-BOX-09 | keys.js, session.ts, sdk.ts |
| FR-BOX-10 | controls.ts, sdk.ts, composer.js |
| FR-LOG-01 | transcript.js, log-keys.js, log-items.js, format.js (`stillSig`) |
| FR-LOG-02, 13, 14, 15 | log-items.js, report-replies.js, transcript-titles.ts |
| FR-LOG-03 | log-steps.js, diff.js, step-display.ts |
| FR-LOG-04 | made-files.js, made-files.ts, diff.js |
| FR-LOG-05, 05a | preview.ts, highlight.ts, highlight-child.ts, preview.js, preview.css, dark.css |
| FR-LOG-06 | path-links.js, file-refs.ts |
| FR-LOG-07 | md.js, table-fit.js, transcript.js (`copyCode`) |
| FR-LOG-08 | images.js, thumbs.ts |
| FR-LOG-09 | find.js, find.ts, log-keys.js |
| FR-LOG-10 | transcript.js, log-scroll.js |
| FR-LOG-11 | stream-preview.ts, publisher.ts, server.ts, state.js, transcript.js |
| FR-LOG-12 | log-live.js |
| FR-LOG-16 | mark-time.js, plain-click.js |
| FR-LOG-17 | events.ts, main.ts, diag-copy.js |
| FR-LOG-18 | bg-view.js, term.js, terms.ts, output-views.ts |
| FR-NEED-01, 02, 03, 04, 06 | card.js, cards.ts |
| FR-NEED-05 | app.css |
| FR-NEED-07 | cards.ts |
| FR-NEED-08 | agent-tools.ts, own-tools.ts, sessions.ts, card.js |
| FR-BG-01, 02, 04, 08 | rail.js, state.js, runs.ts, runs.js |
| FR-BG-03 | sidebar.js |
| FR-BG-05 | sdk.ts (`cronsOf`), idle.ts, rail.js |
| FR-BG-06 | detached.ts |
| FR-BG-07 | transcript-agents.ts, leftovers.ts |
| FR-STAT-01 | status.ts |
| FR-STAT-02, 04 | session-state.ts |
| FR-STAT-03, 05 | row-state.js, marks.js |
| FR-READ-01, 02 | transcripts.ts, transcript-files.ts, tail.ts |
| FR-READ-03 | claude-jsonl.ts, transcript.ts and its parts, step-display.ts, image-header.ts |
| FR-READ-04, 05 | claude-jsonl.ts |
| FR-READ-06, 07, 08 | file-refs.ts, task-output.ts, find.ts |
| FR-READ-09 | transcripts.ts, tail.ts |
| FR-PROC-01, 02, 03, 04 | reap.ts, orphans.ts, cli-terminals.ts, resources.ts, macos.ts |
| FR-PROC-05 | pty.ts, terms.ts |
| FR-PROC-06 | child.ts, mcp.ts, preview.ts (`highlight-child.ts`), thumbs.ts, macos.ts |
| FR-PROC-07 | test/end/leaks.test.ts, test/support/procs.ts |
| FR-SDK-01, 02, 04, 06 | sdk.ts, agent-tools.ts |
| FR-SDK-03, 05 | sdk.ts, menu.ts |
| FR-SDK-07 | dev/scripted-sdk.ts |
| FR-CONN-01 | mcp.ts, mcp-panel.js |
| FR-CONN-02 | trouble.js |
| FR-HAR-01 | bundle.ts, pin.sh, build.sh, Backend.swift, main.ts |
| FR-HAR-02 | assess.ts, rules.js |
| FR-SIDE-01, 02, 04, 05 | sidebar.js, layout.ts, keys.js |
| FR-SIDE-03 | dnd.js |
| FR-SIDE-06 | app.css, web/test/no-scrollbar.test.js |
| FR-SIDE-07 | sidebar.js, rail.js, patch.js |
| FR-ERR-01, 02, 03 | trouble.js, official.js, status.ts, row-state.js |
| FR-REN-01, 02, 03, 10 | identity.ts, main.ts, Backend.swift, detached.ts, orphans.ts |
| FR-REN-04, 05, 06 | claude-jsonl.ts, own-tools.ts, log-steps.js (`connOf`), store.ts |
| FR-REN-07 | open.ts, cli-terminals.ts, daemon.ts, bundle.ts, router.ts |
| FR-REN-08 | check.sh, package.json, cdp.mjs, helpers.mjs, test/support |
| FR-REN-09 | AGENTS.md, docs, code comments (the predecessor's name only in the read-both names) |
| FR-REN-11 | identity.ts, ui-state.js, connection.js, WebView.swift |
| FR-TOOL-01, 05, 06 | check.sh, tsconfig.json, package.json |
| FR-TOOL-02, 07, 08 | run.sh, cdp.mjs, helpers.mjs, the suites |
| FR-TOOL-03, 04 | check.yml, merge-guard.mjs |
| FR-TOOL-09 | check.sh, check.yml |
| FR-TOOL-10, 11 | run.sh perf, perf/*.mjs, build.sh, dev.sh |
| FR-TOOL-12 | fixtures, prototypes, docs (invented data only) |
| FR-DOC-01, 02 | docs/requirements.md, topic docs, AGENTS.md, README.md |
| NFR-01 | tail.ts, preview.ts, highlight-child.ts, menu.ts, assess.ts, child.ts |
| NFR-02, 03 | transcript.ts and its parts (`budgets.test.ts`) |
| NFR-04 | transcript-background.ts, file-refs.ts, made-files.ts, thumbs.ts, sessions.ts, writer.ts, publisher.ts, detached.ts, assess.ts |
| NFR-05 | store.ts |
| NFR-06 | stream-preview.ts, publisher.ts, server.ts, state.js |
| NFR-07 | publisher.ts, server.ts, transcript-agents.ts |
| NFR-08 | macos.ts, reap.ts, resources.ts, detached.ts, leftovers.ts |
| NFR-09 | tail.ts, transcripts.ts, transcript-files.ts, cli-terminals.ts, daemon.ts |
| NFR-10 | sdk.ts, mcp.ts, menu.ts, writer.ts |
| NFR-11 | md.js, transcript.js, state.js |
| NFR-12 | main.js, patch.js, sidebar.js, rail.js, marks.js, images.js, tween.js, composer.js |
| NFR-13 | `run.sh perf` |
| NFR-14 | find.js |
| NFR-15 | server.ts, output-views.ts, terms.ts |
| NFR-16 | daemon.ts, login-env.ts, Backend.swift |
| NFR-17, 18 | app.css, dark.css, marks.js, tween.js |
| NFR-19 | tsconfig.json, check-web.mjs, Info.plist |
| NFR-20 | server.ts, open.ts, daemon-files.ts, log.ts |
| NFR-21 | router.ts, publisher.ts, connection.js, child.ts, daemon.ts |
| NFR-22 | the concurrency model above |
| CON-SDK-01 to 13 | sdk.ts (CON-SDK-07, 08 with bundle.ts; CON-SDK-12 with mcp.ts) |
| CON-CC-01 to 07 | claude-jsonl.ts, transcript-files.ts, tail.ts, task-output.ts |
| CON-CC-08 | cli-terminals.ts |
| CON-MAC-01 | daemon-files.ts, log.ts |
| CON-MAC-02, 03 | macos.ts |
| CON-MAC-04 | Backend.swift |
| CON-MAC-05 | pty.ts, mcp.ts |
| CON-MAC-06 | folders.ts, file-refs.ts |
| CON-WK-01 | keys.js, WebView.swift |
| CON-CHROME-01 | app/web/dev/cdp/*, main.js (hidden-page timeout) |
| CON-NODE-01 | check.sh, package.json |
