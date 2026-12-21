# Architecture

How Synopia is built: modules, data flow, threading, interfaces and who owns what. Behaviour is in [requirements.md](requirements.md) (R-numbers) and [functional-requirements.md](functional-requirements.md) (FR ids, decisions Q1-Q11, known gaps). External systems have one topic doc each (table under "External-system adapters").

## Overview

```
 macOS app (Swift, thin)                         Node daemon (one event loop)                          Claude Code
 +--------------------------+  daemon.json   +--------------------------------------------------+
 | AppDelegate  Menus       |<---------------| daemon-files  (daemon.json, lock, log, handover) |
 | TitleBar     WebView     |  HTTP /api/*   | daemon (lifecycle, idle exit, update, handover)  |
 | Backend  DaemonFiles     |--------------->| server (HTTP, WS, auth, CSP, backpressure)       |
 +------------+-------------+                |   router (page->server, validated, acks)         |
              | WKWebView                    |   publisher (server->page, one flush)            |
 +------------v-------------+   /ws JSON     |                                                  |
 | page (ES modules)        |<-------------->| sessions / session / cards / bang  --- sdk -------+--> query() CLI children
 | connection  state        |  protocol.js   | status (the one derivation, badge)               |
 | ui-state  render modules |  (shared)      | transcripts -> transcript <- claude-jsonl <- tail-+--> ~/.claude/projects/*.jsonl
 +--------------------------+                | cli-terminals <- macos (ps, signals, tty) -------+--> ~/.claude/sessions/<pid>.json
                                             | detached <- macos (ps -E, lsof) -----------------+--> detached jobs (the mark)
                                             | resources <- macos (footprint, taskpolicy) ------+--> each session's tree
                                             | menu  writer  (through sdk)                      |
                                             | store (state.json)  ui-state  layout             |
                                             | open  preview(hljs)  login-env  paths  log       |
                                             +--------------------------------------------------+
```

Rules the design keeps:
- Each external system's quirks sit in one adapter module named after it, mapped to one topic doc (table under "External-system adapters").
- Pure logic (claude-jsonl, transcript, status, layout, cards mapping, bang format, md, format, protocol) has no I/O and is tested without a CLI, browser or app.
- One owner per piece of state (table under "State ownership").
- Nothing blocks the Node loop: no synchronous child process anywhere; file reads stay sliced at 4 MB per turn.
- The page stays plain JavaScript served by the backend, no build step: native ES modules plus one classic head script (`theme.js`, first paint). No import cycles; only `test-api.js` writes `window` (`check-web.mjs` fails otherwise).
- The Swift shell does window, menus, title bar, web view, and finding or starting the daemon. No product logic, no log scraping, no product words.

## Modules

### Backend (`app/backend/src`, TypeScript run with `--experimental-strip-types`)

| Module | One responsibility |
|---|---|
| `main.ts` | Composition root: parse flags, build modules, wire callbacks, start. No message handling, no state. |
| `daemon.ts` | Daemon lifecycle as one `startDaemon()` with explicit states (starting, ready, stopping): idle exit, update check, handover orchestration, shutdown order (refuse, every module's stop, the wait for every process tree's end in `reap.ts`, flush, close), crash handler that sends SIGCONT and SIGTERM to the owned trees (`reaper.endAllSync`) and flushes state. Pure units `IdleExit`, `UpdateCheck`; async `CodeHasher`, whose start snapshot holds the page files the daemon serves under the app (`Daemon.page`, the one copy). |
| `daemon-files.ts` | Adapter for Synopia's own on-disk daemon contract: `daemon.json` (incl. the `handover` field), `backend.lock` (an `O_EXLOCK` kernel lock), `daemon.log` rotation, exit codes. Swift's `DaemonFiles.swift` is the only other reader. |
| `server.ts` | HTTP and WebSocket transport: 127.0.0.1, token, Host/Origin, CSP, static files (the daemon's `page` snapshot, or `app/web` from disk under `--no-parent`), 32 MB cap, per-client backpressure (drop `stream` first; the page's next one goes whole, `sendStream`), a frame for several pages turned into JSON once (`sentOnce`, `frameJson`), error handlers. No routing logic. |
| `router.ts` | Page-to-server dispatch table keyed by `t`: validates each frame against `protocol.js` and parses its array and object fields there (`parsed`), resolves id aliases once, calls one module, answers `ack {id, ok, error, result}` (`result`: the rest of what the handler returned, a new or opened chat's `sid`); a request that fails gets a toast; one try/catch per frame. |
| `publisher.ts` | Server-to-page, the only frame sender: per-client subscriptions, meta diffs, `items` reset/upsert/prepend, `agents`, `background`, `pending`, `stream` (viewer only), `layout`, `restore`/`toast` to the acting client; one re-entrancy-guarded flush with a fixed frame order, each chat's in its own guard (one that throws keeps its batch, logs `publisher.flushFailed` once and retries after 1 s; the others go on). Reads (`meta`, `sessions`) arm no timer. The 60 s recheck flushes only chats whose state can change with time alone. |
| `output-views.ts` | The output views (a shell's or foreground Bash's file, a monitor's events, a `!` run, a terminal): one reset, then appends from the file size or event index; reads serialised per page; the 1 s look only while a page shows one. Appends wait for the tick's end and go merged, only while the page reads its socket; past 256 KB waiting, one reset instead. A `!` run's output goes as appends while what was sent is still its start. |
| `store.ts` | `state.json`: load, validate every entry, cap growing maps, atomic compact write at most 1/s, retry after a failed write, sync flush on any exit, `.bad-<ms>` on corrupt; `ReviewedMarks`; the bound of 500 closed chats over every per-session section (`pruneClosed`) and the key moves of an id change (`moveEntries`). |
| `ui-state.ts` | UI state (R3.9): patch, caps, drafts as files, prune on close and at start, rekey on id swap; never clears `current`/`view` on an empty entry. |
| `layout.ts` | The one layout owner: applies page intents (move, new group, own group, move group, rename group, into a group by start order, remove group; a new session first on request), reconciles with the open list, renames on id swap, keeps closed ids in place. Pure functions plus the `Layouts` owner. |
| `sessions.ts` | The set of open sessions: open list, new (in a folder, made first on request, or `newFolder`: a dated folder of its own made with its first message)/choose a new session's folder/rename (renameSession)/open/close/continue (fork into another folder, or a new dated one), `listRecent` (the matcher over every past session, with totals), id aliases, one `rekey` that moves the whole per-session record, the writer of `peers` and `wake`. At a close it prunes what it keeps per id: the chat's aliases, its id waits, and an Open list row leaves when its chat opens (at most `RECENT_KEPT` rows). |
| `folders.ts` | Folders on disk, the only module that touches them for the folder list (R3.13, NFR-13), and it lists no folder: `~` expansion, gone checks (one stat each, injectable for the test that counts them) of named paths with the protected-folder rule, and the two writes, `mkdir -p` of a typed path and `makeDated` (a new session's own folder, "2026-12-03 14.05", inside a folder the page names). |
| `session.ts` | One open session as a state machine (idle, starting, running, ending, yielded, takingOver) over one `sdk` process: the one input (`input`), held-behind-card, after-exit queue, the SDK message dispatch, folder moves, wake, interrupt; its process's pid (`pid`) for `resources.ts`; a Bash call's start or end (`onBash`) for `detached.ts`. A folder move, a wake and a fork asked for before the process could start are one next-start intent (`next`); a yield drops a move or wake. Every end of a process runs one `teardown(kind)` (`exit`, `yield`, `close`, `stop`); close and stop also end the `!` commands, cards, held and queued messages, and `start` refuses a closed chat. Only `rekeyTo` changes its `id` and `placeholder` (`sessions.ts` `rekey`). It holds its parts as objects: `outbox.ts`, `stream-preview.ts`, `idle.ts`, `chat-settings.ts`, `bash-mode.ts`, `takeover.ts`, `controls.ts`. `start('scripted')` is the scripted SDK's start with no message and no folder check (`dev/scripted-sdk.ts` `startIdle`). |
| `session-types.ts` | The types a chat shares with its parts and the publisher (`Phase`, `SendResult`, `By`, `Reach`, `Prompt`, `Context`, `BangEnd`, `Input`, `TerminalSource`, `QueuedMessage`, `ShownBang`, `BangMeta`, `ModelChoice`, `ModeView`, `SessionMeta`, `Shown`), `UUID`, and the one model resolver `resolveModel`, so `publisher.ts` imports no `session.ts`. |
| `bash-mode.ts` | A chat's `!` commands: one in the foreground at a time, others sent to the background, the shown run until its records land (`settle`), the panel's last 10 and every running one (`list`), a run's output for its shell view (`output`); a run's end goes to Claude as a turn (`share`) or, typed into, as one context line (`note`, kept for the next message or the turn's end), behind a card with the held messages. `end` (close, quit) kills them all and drops their ends. |
| `takeover.ts` | A terminal that holds the chat: `took` (read-only), your message waiting in the box (`queue`, `cancel`), the take-back once the terminal's CLI is idle (the note on its tty, `cli-terminals.ts` `end`), the terminal gone (`changed`). The process side of a yield is `session.ts` `yieldTo`. |
| `controls.ts` | Turn controls that ask the running process only: b, b (`background`), Stop of Claude's background shell (`stopTask`), send-now (f, f: `nowRoute` picks the route). |
| `outbox.ts` | A chat's queued messages: pending until their prompt lands (by uuid, else text and time), landed ones gone after a flush, unlanded ones dropped 5 s after the turn stopped, all on the chat's clock (`now`, `timer`); a message given back leaves by its uuid, so two equal texts stay apart; `queuedImage` reads their pasted images. |
| `stream-preview.ts` | The text Claude is writing in the main conversation, from the SDK's stream events, until its record lands: `StreamPreview` (the blocks), `StreamPusher` (at most one push per 50 ms, at once on a landed block or a clear) into `publisher.ts` `setStream`. |
| `idle.ts` | The idle end of a chat's process: the time by class (`idleTime`: 30 min in view, 10 not, 2 under pressure, from `resources.ts` through `sessions.ts` `idleClass`), counted from the turn's end and re-armed by `idleChanged`; a peer chat only at forced pressure; the process's scheduled tasks (from the Stop hook through `sdk.ts` `cronsOf`), the one owner, which hold the idle end while any is scheduled. |
| `chat-settings.ts` | A chat's model, effort and permission mode: the choice stored per chat, `setModel` and `setMode` on a running process or for the next start, the start's model and mode, the mode before plan mode, the folder's mode settings. |
| `agent-tools.ts` | Plumie's tools for agents (R3.15): the tool list (name, description, zod input, run), the server per process (through `sdk.ts` `toolServer`), the `Host` it needs from `sessions.ts`. A tool is one entry of `TOOLS`. |
| `own-tools.ts` | Pure names and words of Plumie's own tools: `fullName`, the card and step words (`WORDS`), the result texts, `cardOf`, `stepOf`, `sessionOf`, and `currentRule` for stored rules. Matches `mcp__plumie__*` and the predecessor's `mcp__synopia__*`. The transcript, the cards and the store read it without the server. |
| `text-limit.ts` | Pure: `limit` (one line cut at a word) and `MAX_TITLE`, shared by the writer, `own-tools.ts` and `assess.ts`. |
| `cards.ts` | Needs-you requests: park `canUseTool` FIFO per session, abort cleanup, answer mapping (questions, permission, plan), "always allow" session rules that clear on close (Q6). |
| `bang.ts` | `!` commands: run in one pty (`pty.ts`, 2026-11-26) as their own process group, their terminal opened in `terms.ts` (2026-11-27: the raw stream, stderr in red; your keys and the view's size go to the pty from there; Ctrl-C then exit 130 reads as interrupted), stoppable (`kill`, `session.ts` `stopBang`, no key since 2026-11-27), `waiting`/`quiet`/`waitedAt` from `pty.ts` `InputWatch` and `cardAt` from `runs.ts` (2026-11-26), plain text capped by code point, its stop ending its whole tree (`pty.ts` `stop`, 2026-11-30), the CLI's `<bash-input>`/`<bash-stdout>` format is `claude-jsonl.ts`'s, both ways. `bash-mode.ts` owns the runs: the shown one (`shown`), the last 10 for the panel (`list`, no output) and their output for the shell view (`output`, sent by `output-views.ts` as `output` frames). The page only reshapes `bangs` into panel shells (`state.js` `ownBg`). A run's end goes to Claude as a turn: `bash-mode.ts` `share` makes one message of its command and output and sends it through `session.ts`'s one `input` path, as a prompt goes (`sdk.ts` `pushBang`, `client_composed`), so a running turn queues it and `status.ts` counts it; behind a waiting card it waits with the held messages (`takeHeld`); one an interrupt cancels, or left behind a card that ended, goes in as `shouldQuery: false` context (`session.ts` `quietBangs`). It never gets an outbox entry: the run row is its only row. A run you typed into (`terms.ts` `Term.typedInto`, read at its end into `BangRun.typed`) wakes no one: `bash-mode.ts` `note` sends `claude-jsonl.ts` `bashNote`, one line in the `!` record shape, as `shouldQuery: false` context, at once with no turn running, else kept until the turn's `result` or your next message (`input` puts them first). The page reads the line back (`sh.typed`) and draws the row quiet, "Ended after …" with no output (`runs.js` `ownRun`). |
| `sdk.ts` | Adapter for the Claude Agent SDK, the only value import of `@anthropic-ai/claude-agent-sdk`: start options, the state-events env flag, the Stop hook that reads the scheduled tasks (`session_crons`, `cronsOf`, 2026-11-30), `interrupt({cancelQueued})`, `setModel`/`applyFlagSettings`, `setPermissionMode` and the modes a folder's settings allow (`modeSettingsOf`, 2026-12-09), plan `setMode`, idle menu probe with timeout, writer one-shot options, the in-process tool server (`toolServer`), `listSessions`, command filters (`__*`, `workflow-launch-exec`, HTML unescape). Nothing throws outside a start: a spawn failure is a failed start with its reason in the stderr tail (each of its 20 lines capped), and a push after the input ended is refused and not counted. The bundled plugin's options (`pluginOptions`, R3.17): `plugins`, `skillOverrides: off` for each bundled skill's bare copy, `Agent(<name>)` in `disallowedTools` for each bundled agent, and the append as `systemPrompt: {type: 'preset', preset: 'claude_code', append, snapshot: false}`, on a session's process; the plugin alone on the idle menu probe; neither on the writer or the MCP probe. `pluginErrorsOf` picks this plugin's `init.plugin_errors`; `menuOf` drops a bundled skill's bare row and gives the `aliases`. Takes an injectable `query`/`listSessions` pair. A session's CLI is spawned through `spawnClaudeCodeProcess` (`cliSpawner`, detached, stderr piped, 2026-11-30), so `SessionProcess` knows its pid: `close()` ends its whole tree, `end()` (the idle end) continues what is stopped and ends what the CLI leaves (`reap.ts`). |
| `prompt-content.ts` | Pure: the content of a message you send (FR-BOX-04): one text block with its `[Image #N]` tags, then the images in tag order (`userContent`), which images that sends, matched by tag (`imagesIn`), and the image checks (`imageError`: type, size first, data, two images with one number, the total). |
| `menu.ts` | Slash commands and model list per folder: cache, persisted models (`menu-cache.json`, written async 1 s after the last change, atomically, and at quit), backoff after a failed fill, one read of a running process per folder at a time, one send per folder per connection. With the bundle, the idle probe loads the plugin and each menu carries `aliases` (FR-HAR-03). |
| `mcp.ts` | `/mcp` (R5.15): per session, its MCP servers' rows, the action running on each and the last error (one sentence), sent whole as `mcp` to every page; each row also carries its last action's error as data (`fail`: action, kind, why, until the next action on it) and a failed one's status error (`raw`, through `scrub`), so a client can word them. Each status change and failed action goes to `events.ts`. Status and control calls from the session's process (`Session.mcpControl`), else the idle probe of its folder (`sdk.ts` `mcpProbe`, one per folder shared by its panels, closed 3 min after the last ask or when its last panel goes); a fresh source's empty first answer and `pending` rows are read again every 0.5 s. Sign-in and sign-out run the bundled CLI (`sdk.ts` `bundledCli`) through `child.ts` as `claude mcp login <name>` (under `script`) or `logout` in the session's folder, 5 min for a sign-in, then `reconnectMcpServer`. The runner and the probe are injected (tests; the scripted SDK's pretend CLI). |
| `find.ts` | Find in the transcript (R5.12e, 2026-11-26), the one owner of what ⌘F searches: an item's search text (`itemText`, what the page renders for it), case-ignoring matches with offsets in the text, every match of a view in order, capped at 10,000. The view's source comes from `publisher.ts` `findSource` (its items, or a shell's last 4 MB of output, a monitor's events, a `!` run's output); `router.ts` answers `find` with `found`. |
| `events.ts` | The recent events, for a client's diagnostic text: the last 60 (time, the folder's name, kind: a server's status or failed action from `mcp.ts`, a session signed out and Claude Code not found from `main.ts`, each raw error through `scrub`) and the versions (`main.ts`: package version, `sdk.ts` `claudeCodeVersion`, `macos.ts` `osVersion`), answered as `events` to the page that asks. Data only: the client words it. No message text, path or secret. `main.ts` also owns whether Claude Code is there (`bundledCli`; a `no-claude` file under the script), sent as `claude` after hello and on the page's `claude` ask. |
| `pty.ts` | A command in one pseudo-terminal for its whole run (`script(1)` behind a `cat` pipe), its output to a callback only (stderr apart on request), keys written to it as typed (the pty's line discipline makes Ctrl-C a SIGINT), its size (`resize`: `stty -f` on the device the pty names, SIGWINCH; 2026-11-27), its exit code; `stop()` ends the tree under the group's leader, whose id the pty reports (`reap.ts`, 2026-11-30).
| `reap.ts` | The end of a process tree Plumie started, the one owner of the ends in flight and of the live roots: `take` walks the tree by parent pid (`treeOf` over the process table, `macos.ts` `procTable`; linear, `kidsOf` builds one children index for any number of roots) while its root lives; `end` sends SIGCONT to the stopped, SIGTERM leaves first, polls each member with `kill(pid, 0)` every 100 ms and the table every second, and SIGKILL after 3 s to what kept its pid and start; `track` holds any other end the daemon waits for (a detached run's SIGKILL); `settled` is the daemon's wait before it exits; `endAllSync` the crash exit. Users: `sdk.ts` (a session's CLI), `pty.ts` (`!` runs, the credential refresh), `orphans.ts`. Not `detached.ts`: a detached job left the tree before it was taken. |
| `orphans.ts` | A previous backend's Claude Code, once at start: the bundled CLI under launchd with a mark of this state folder's sessions (`macos.ts` `procsWithEnv`), its tree ended through `reap.ts`; counts logged. Not under the script or `--dry-run`. |
| `terms.ts` | The terminals of the runs Plumie holds a pty for (2026-11-27): the one owner of each run's raw stream (the last 512 KB, with its offset), handed to `output-views.ts` as parts every 16 ms, at most 256 KB a part (`TERM_FRAME_MAX`; more in one tick goes as its last part, a `gap`, which a page gets as a reset once its socket has room), every cut on a character and escape boundary (`js/raw-cut.js`); `termInput`/`termSize` go from here to the run's pty, and whether any key reached it (`typedInto`, 2026-12-01: a `!` run you typed into is yours, R5.13); the size last given is the next run's start size; the last 20 ended ones kept. | `PlainText` (and `plainText` for a whole text): the one place the pty's CRLF and escape sequences go, a chunk at a time. `InputWatch` and `looksLikePrompt` (2026-11-26, live run IN-1 in docs/Claude Code terminals.md): the one rule for "waits for input" (a prompt-shaped last line, 1 s quiet) and the 10 s "may wait" hint. Used by `bang.ts`. |
| `leftovers.ts` | A subagent left with work the CLI still lists, the one owner of the finding that none of its tasks runs: while `Transcript.leftovers` names one (its report sent, its latest notification "waiting", tasks of its own with no end), every 15 s the process table (`macos.ts` `procTable`, at most 5 s old) walked from the session's Claude Code (`Session.workRoot`: Plumie's, else the terminal's) with `reap.ts` `treeOf`; a task's process runs its whole command (`runs`: the command itself, or `eval <command>` in the CLI's shell, ending at a space or the end), the one started within 10 s of it first; a task it can't match ends by the 30-minute fallback. Sets `Transcript.setLeftover`; reads only, signals nothing |
| `detached.ts` | Detached processes, the one owner: `MARK` (`PLUMIE_SESSION`, put in each session process's `env` by `sdk.ts`); a scan every 3 s for a minute after a Bash call's start or end and at once on each (`bash`; one during a scan gets one more after it), else every 15 s (`macos.ts` `procTable.withEnv`) that finds each marked process's top under launchd (through marked and env-hidden processes, never through this daemon or a process showing an environment without the mark, never the bundled CLI); one run per Bash call (2026-12-01): each top tied to a call of `Transcript.bashCalls` by its shell's process group (lineage), else its start window and the mark; nothing while the call runs, a run only 30 s after the call's end (`MIN_LIFE_MS`), its members every top of that call, ended when none is left; where its first member's stdout goes (`macos.ts` `stdoutOf`), a file's tail pushed into a read-only `terms.ts` terminal each second; `stopRun` (SIGTERM to every member and its descendants in a listing taken then, SIGKILL after 3 s to those with the same start and what they started since, held by `reap.ts` `track` so a quit waits for it); a closed session's runs go at the next scan. In memory only: after a restart the next scan finds the same ids from the same transcript. |
| `runs.ts` | When your `!` run gets its panel card (R7.1, 2026-11-26): `cardAt` (3 s after the start, or when it first waited; none for a run over sooner). `bang.ts` sends it; the page shows a card once its clock passes it. Claude's background shells and monitors carry none: their card shows from their start (`rail.js`). |
| `writer.ts` | Claude-written title and Now line: 20 s debounce, one call at a time, a session's next 2 min after its last began, none under hard memory pressure (`setPressure`, resources.ts `forced`), distinct log for error results; its queue, debounce and spacing of a chat dropped at its close (`closed`). `WrittenText`: the one writer of `state.json` `written` (the answers, a seeded first title, the move or drop `sessions.ts` asks for). |
| `resources.ts` | What the sessions cost the Mac, the one owner of: the session in view (`viewed` from the router's `view`, `inView`), each session's processes (its CLI's pid and its live detached jobs' trees, by `reap.ts` `treeOf` over the process table, at most 2.5 s old, every 5 s), each one's memory (`macos.ts` `footprints` every 15 s, summed and rounded as shown, `memOf` for the `session` frame), memory pressure (the shell's kernel level, `setHost`, or the sessions above half of RAM; the `memory` frame; `onPressure` to the writer and the idle ends), and background priority (`macos.ts` `setBackground` per pid on a change, 8 calls at a time). |
| `bundle.ts` | The bundled agent-harness plugin (R3.17, FR-HAR-01, FR-HAR-04), the one reader of the folder `--harness` names: `load(dir)` gives `{dir, name, skills, agents, agentFiles, rules, rulesHash, filesHash}` (`filesHash`: of every agent file's and SKILL.md's text) (plugin.json `name`, the `skills/*/SKILL.md` folders, the plugin.json `agents` names and files, `instructions/global.md` and its sha256); a missing or unreadable bundle is `null` and one `harness.missing` line. `appendFor(bundle, claudeDir, decided)`, at each process start: the name line, then the rules unless `<claude dir>/CLAUDE.md` holds them whole (`holdsRules`: line ends, trailing spaces and blank edges aside), then the decided conflicts' lines, with the parts it used. `BundleWatch` (FR-HAR-08, 2026-12-09) holds the current bundle and reads it again in place when its files' stamp (the folders, and each agent file and SKILL.md, so an edit in place counts) changes and holds still for two readings (10 s apart), then calls `onChange`. `appendFor` reads your CLAUDE.md once and hands that text to the decided lines. `main.ts` turns the current bundle into the `Plugin` that `sdk.ts` and the menu probe load and the `harness(cwd)` that `sessions.ts` hands each session, and passes a change to `assess.ts` `rulesChanged`. |
| `assess.ts` | The rules assessment (R3.17, FR-HAR-05 to -07), the one owner of `state.json` `harness`: the file compared (your CLAUDE.md only; a project's `CLAUDE.md`, `.claude/CLAUDE.md` and `AGENTS.md` not since 2026-12-01, as a project's AGENTS.md wins by the bundled rule itself), one `oneShot` call per unseen hash pair, one at a time (`writerOptions`, `settings.assessModel`), the verbatim-quote checks, name clashes from the file system, `decide`, `decidedLines()` for the append, and the `harness` frame per folder (a folder's own part is its name clashes). `start()` at daemon start, `rulesChanged(bundle)` when the bundle changes (a call on the old rules dropped, your CLAUDE.md compared again, every folder's frame sent), `folderStarted(cwd)` at each process start (through `harness(cwd)`: your CLAUDE.md again, the folder's clashes), `viewed(cwd)` from the router's `view`. Every file read is async and kept by size and change time (`SmallFiles`); the clashes of the 32 folders last viewed or started are kept, each with a frame on a change; a reply's first whole JSON object is read, prose around it left out. |
| `claude-jsonl.ts` | Adapter for Claude Code transcript records: turns raw JSON lines into one typed, classified record union (prompt, interrupt marker with `forToolUse`, queued command, task notification, turn end, tool use/result, bash edit diff, title, PR link, mode, meta). Every CLI text prefix and record-shape quirk lives here, the `!` record format (`bashInput`, `bashOutput`, `bashNote`, `splitBash`) and the CLI's setting commands too. Pure. |
| `transcript.ts` | Pure reducer, the facade over its parts: classified records to items, turn state, the pending ask. Tracks tool uses per `message.id` across records (one block per record). Each part's file state is rebuilt by construction on reset. A revision moves on at every change. No I/O. |
| `task-ledger.ts` | How tasks ended: notifications, ends, the SDK's live set and task ids, the process's end; the `ReadCore` the parts read. Shared by the parts below. |
| `transcript-tools.ts` | A step's state machine (running, done, failed, stopped, denied) from its result, patch, answer and denial; its links to background work and its helper come in as callbacks. |
| `transcript-background.ts` | Shells and monitors of one file, their output files, a monitor's events (a ring of at most 20,000 and 4 MiB per task), Bash calls for `detached.ts`, the SDK's moves to the background. |
| `transcript-agents.ts` | Helpers of a main conversation: liveness, reports recovered from hand-backs, leftovers, carried "For review" ones; `agents()` and `background()` cached per revision. |
| `transcript-titles.ts` | Title items ("Retitled" lines) and your rename's held line. |
| `transcript-types.ts` | The reducer's wire shapes (`Item`, `Patch`, `Agent`, `Background`, `PendingAsk`, `OutEvent`, `BgOutput`): types only, one definition. |
| `step-display.ts` | Pure: a step's line (verb, object), its input and result preview, patches with lines capped by count and by bytes, cuts that keep whole characters. |
| `image-header.ts` | Pure: image size from header bytes (PNG, GIF, WebP, JPEG), image refs, the served image types. |
| `tail.ts` | File tailing by byte offset and the subagent folder watcher: 4 MB slices, `fs.watch` plus the 1 s poll, reset on shrink, inode change or content rewrite (not on a bare touch). |
| `transcripts.ts` | The reading set: one Tailer + Transcript per open session and subagent, the one 1 s poll (each session's work guarded: a throw is logged, never thrown out of a timer), facts for other modules, async rereads for `toolOutput` and `/api/image`; any number of listeners hear `changed`, `closed`, `rekeyed`. |
| `transcript-files.ts` | A chat's files: `findTranscript` (sync, at open and rekey) and `findTranscriptLater` (async, from the poll, each tick for 10 s, then every 2 s, after a minute every 5 s, `nextLookAt`), `sessionDirOf`, and the re-reads of one record's line by its span (`readLine`, `readImage`). |
| `task-output.ts` | A shown shell's output file read by byte window (whole lines, whole UTF-8 characters) and a monitor's events cut the same way (R7.2); the publisher sends them as `output`. |
| `status.ts` | One chat's status machine: SDK events, transcript facts, pending cards and terminal state to a status (busy, idle, waiting, stopped, failed, signed out, stale, retrying, compacting) with its detail and `settling`. |
| `session-state.ts` | The page's `session.state` from a status and its facts (light, tone, word, mark, command, background, resting, stopped, needsYou, review, ready, driven), `commandOf`, `backgroundOf`; the badge count kept incrementally (`BadgeCounter`) and the quit-check sentence (`quitSummary`). Pure: the clock comes in as `now`, no timer. |
| `cli-terminals.ts` | Adapter for terminal-run Claude Code CLIs: pid files, liveness, procStart match, ours-vs-theirs, take-over signals (SIGTERM, SIGINT, never SIGKILL), tty note, transcript stable wait; logs a live pid whose procStart mismatches. |
| `macos.ts` | Process probes, all async through `child.ts`: `ps -o lstart=` under `LC_ALL=C TZ=UTC`, `ps -o tty=`, liveness, process-group signals, ancestry; the process table (`procTable.snapshot(maxAgeMs)`: one `ps -wwx -U <uid> -o pid=,ppid=,pgid=,stat=,lstart=,command=` that serves every reader asking within its age, in flight or done, for `resources.ts`, `detached.ts`, `leftovers.ts` and `reap.ts`); the user's processes with one variable of their environment (`procTable.withEnv`, `procsWithEnv`: `ps -wwxE` joined with the table) and where a process's stdout goes (`stdoutOf`, `lsof -Ftn`); a blocking tree listing (`procRowsSync`) for the crash exit only; each pid's physical footprint (`footprints`, `footprint -j --pid`) and its background state (`setBackground`, `taskpolicy -b|-B -p`) for `resources.ts`. Transient failures are not cached. |
| `child.ts` | One child command to a settled end (`runChild`): a spawn error resolves it, past its timeout SIGTERM then SIGKILL after a grace, a child that exited while a grandchild holds its stdout resolves a grace later, each stream capped per chunk. An abort signal ends it as the timeout does. Every child but the CLI and the pty goes through it: `macos.ts`, `mcp.ts`, `preview.ts`, `thumbs.ts`. |
| `open.ts` | `/usr/bin/open` via argv: allow-list, reveal otherwise (and always with `reveal`, "Show in Finder", Plumie P5.2), http/https URLs only. |
| `made-files.ts` | The files Claude made in a session (used by Plumie P5.2 to P5.7): the main conversation's created and changed files (`madeOf`, from each step's `patch`/`patches`), whether each is still there (a stat when first seen and on every `view` of the chat, protected folders skipped as in `folders.ts`), and which created ones are Ready for you (not read; read marks `file:<item id>\|<path>` in `ReviewedMarks`). Gives the `session` frame's `files {ready, gone}` and the state's `ready` count. Generic, no client branch: a page that doesn't draw file lines ignores both. |
| `preview.ts` | File preview: plan (text vs open) and the file read, both async, caps (5,000 lines, 2 MB), and the highlight: on the event loop up to 128 K characters, longer in `highlight-child.ts` through `child.ts` (5 s, then plain text). |
| `highlight.ts`, `highlight-child.ts` | The highlight.js adapter: the language from the file name and extension, its `hljs-*` class spans one line per `\n`, nothing but spans; the child runs the same on stdin. The colours are the page's (`preview.css`, `dark.css`). |
| `file-refs.ts` | Paths named in replies: `resolvePaths` against the session's folder and home, one stat each (there or not, file or folder; protected folders skipped as in `folders.ts`, a link into one read as a link); the viewer's image of a file it answered for that session (`/api/image` ref `file:<abs>`: image name and bytes, real path outside a protected folder, 20 MB at most). Opening goes through `preview` and `open`. Forgets a chat when it closes. |
| `thumbs.ts` | The log's thumbnails: `/api/image` with `thumb=1` (`server.ts` passes it, `main.ts` wraps every image source), an image taller than 240 px scaled to that height by macOS `sips` (`--resampleHeight`, `-s format`; the sips adapter), one run at a time and one per image for requests at once, kept by the image's hash within 16 MB; a transcript image's thumbnail is found again by where it sits (`Transcripts.imageKey`, kept per chat until it closes) without a re-read; a GIF, a small image or a failed run goes as it is. |
| `login-env.ts` | Login shell environment merge once at start, allow-list, fallback PATH. |
| `identity.ts` | The app's identity, Plumie's constants (`APP`): the one owner of every name the backend gives itself (state and log folders, env names, session mark, MCP server, temp prefix, the app's name in sentences, the new-chat mode); no switch (docs/Daemon files.md "The app's identity"). |
| `paths.ts` | Display paths (`~`, `/tmp`) with left boundaries; also the absolute path used as cache key (display strings are never keys); `isDir`. |
| `log.ts` | `backend.log` event lines with quoted, capped values. |

Dev and test only (not loaded in production):
- `app/backend/dev/scripted-sdk.ts`: the scripted SDK (Q5). Implements the `query()` and `listSessions()` surface `sdk.ts` consumes: plays per-session scripts of SDK messages and `canUseTool` calls, appends the CLI's JSONL records to the fixture transcript like a CLI would, answers control calls (`supportedCommands`, `supportedModels`, `interrupt`, `setModel`, `setPermissionMode`, `backgroundTasks`). Loaded by `main.ts` only with `--sdk-script <file>`; it also seeds state.json for a fixture tree.
- `app/backend/test/`: `node --test` files, `daemon-harness.ts` (real daemons on temp state), fixtures (invented data), goldens for the protocol; `upgrade.sh` with `upgrade.ts` (opt-in: a `rearch-base` daemon hands over to this tree, FR-TOOL-08).
- `app/backend/perf/*.mjs`: opt-in measurement batch (Q10), outside `check.sh`.

### Page (`app/web`, served by the backend; `app/web/package.json` is `{"type":"module"}`)

`index.html` loads two scripts: `theme.js` (classic, in `<head>`) and `main.js` (module), which imports the rest.

| Module | One responsibility |
|---|---|
| `js/protocol.js` | The shared message schema: protocol version, every message type and its fields, the validator, action types that need an ack, the image limits. Imported by the page and by `router.ts`/`publisher.ts`/`sdk.ts`. DOM-free. |
| `js/connection.js` | The WebSocket: auth, reconnect backoff, version check (another version: "Updating…", reload once for a newer one, else wait), frame validation, `send()` that returns false when down, actions with ids awaiting `ack` (`done(ok, error, result)`; no ack within 15 s fails as a loss does, `ackMs` for a sign-in), `request()` for read frames, refusal toast while disconnected (Q9). |
| `js/state.js` | The one page store: applies server messages, holds current session and view (`select`, `selectView` are the only writers), the ticker's `nowish`, exposes server-derived fields only. It holds the items of the view on screen only (`keepOnly`, 2026-11-30): the session in view's main conversation and the view's own; every other session keeps what its sidebar row draws. `perChat`: each module that keeps page state by chat id outside the store (drafts and scroll, card picks and sends, the open lists and panels, the take-back wait, the connection lines' state) registers how it follows a new id (`rekeyChat`, on a `session` with `replaces`) and how it goes at a close (`dropChat`, on `removed` and for a chat a new hello lacks). `bgAll`: a session's runs for the panel and the shell view, as one shape (Claude's background entries, its foreground Bash steps `stepBg`, your `!` runs `ownBg`). |
| `js/ui-state.js` | Restore of exactly what was on screen (R3.9): collect, debounce, patch, apply hello, scroll anchors; hooks `useLog`, `useBox`, `useCards` so it imports no view module. |
| `js/main.js` | Entry: wires modules and hooks, the message dispatch, the 1 s ticker, start. |
| `js/test-api.js` | `window.__synopia`: read-only state getters, ready signal, sent-frame spy, message injection. The page checks use only this plus the DOM. |
| `js/format.js` | Time and duration formatters, the ticking spans, model label, `still`, a cron schedule in words (`cronWords`). Pure. |
| `js/md.js` | Markdown as the CLI renders it, and the kind and stated alignment of each table column; with `{ copy: true }` (Claude's replies) each code block carries the copy button (2026-12-01, R5.10). Pure; a cache of whole texts (not list items apart), at most 6 MB counted two bytes a character, least recently used first. |
| `js/table-fit.js` | Fits a markdown table in the log to its reply (only the long text wraps, then the first column, then it scrolls in its box), again when the log resizes or a fold opens. |
| `js/marks.js` | Mark drawing per mark key and the animation phase pin (CON-WK-05). |
| `js/tween.js` | Layout tweens and the 5 s grace for finished lines. |
| `js/sidebar.js` | Rows, groups tree, each group's Edit (name field with Save and Cancel, Move up, Move down, Remove group); sends layout intents. A row names the backend's state in Plumie's words and marks (`rowState`, P8.2: Working, Needs you, Waiting for Claude, Your turn, Stopped, Failed; an empty chat none); "Not in a group" shows once a group exists. A row's sub-lines draw rail.js `mainTree`, the panel's own Main conversation tree, so the two can't drift (R4.2). |
| `js/dnd.js` | Pointer-event drag and drop, drop-zone geometry, intent on drop. |
| `js/rail.js` | Background work panel: agents, Claude's background shells and monitors as cards from their start, your runs and the refresh once due (`cardAt`), no card for Claude's foreground Bash; who started each by its sign, the waiting card; the session's scheduled tasks as still lines last in the tree (2026-11-30, `session.crons`, worded by `format.js` `cronWords`). |
| `js/runs.js` | Runs (R5.13, R7.1, 2026-11-26): your `!` command (`ownRowHTML` on the `!` band in the transcript), its state line; `bgState` and the who sign for the panel; draws only what the backend sent. Claude's Bash and Monitor steps are steps (`transcript.js`). |
| `js/report-replies.js` | Claude's reply to a helper's report (Plumie P3.20, decision 55), the one place it is worked out: from a conversation's items in order, each report reading, replied (the reply's id and time) or with no reply, and each reply's reports. `transcript.js` draws "On the report from" over the reply; `rail.js` gives the "Reports to read" card its second line and its click target. Pure, no imports. |
| `js/bg-view.js` | A run's shell view (R7.2): its header, and `titleWithCrumb`, the title line with "‹ <session title>" that every view but Main conversation uses (R5.1), its command, then its output in a terminal (`term.js`, 2026-11-27), earlier output; holds the `output` the page has and feeds it, and the `term` frames, to `term.js`. Every run opens here (2026-11-26): Claude's background shells and monitors (from their card or Past line, read-only), its foreground Bash (from the live line, its result as text), your `!` runs and the refresh (terminals that take keys: `termInput`, `termSize`); the `!` band in the box's place shows the terminal's mode (`runDockHTML`); `termKey` takes normal mode's Esc (to the program), j/k, g/G there (keys.js). |
| `js/term.js` | The shell view's terminal emulator (2026-11-27): xterm.js 6.0.0 from `vendor/xterm` (ESM build, MIT, pinned; addon-fit 0.11.0), its documented API only. Holds the raw stream the page has per run, draws the one on screen, its theme from the palette (it follows `data-theme`), fit to its box (onSize), keys out (onKeys), Esc as the way out of insert mode, find (`termFind`) and the test API's lines. Its 1 MB of a run's stream is cut by `raw-cut.js`; the terminal on screen keeps its lines when that cut comes. |
| `js/raw-cut.js` | Where a terminal's raw stream is cut to keep its last part: after a whole character and a whole escape sequence. DOM-free; `terms.ts` imports it too. |
| `js/transcript.js` | The conversation panel (header, log, the box as its last row) and the keyed log: it mounts the view, builds the live line and the earlier link, and patches the blocks `log-items.js` builds by key; the log's click handlers. `copyCode` copies a reply's code block with the web view's `navigator.clipboard.writeText` (2026-12-01, the user: "I want a clipboard/copy button on top right hover for such things so I can paste easily"): the page is the clipboard's one writer, with no backend or shell route. `renderLog` builds every block's HTML and replaces the blocks whose HTML changed (each block keeps a short hash of it, `format.js` `stillSig`, not the HTML); a `stream` frame (up to 20 a second) goes to `renderStream`, which replaces only the streaming reply's block (2026-12-09: a long chat stuttered and went white while Claude wrote, each frame about 100 ms at 2,000 items; `flicker.mjs` pins it). |
| `js/log-scroll.js` | Where the log stands after each render: it follows the end when you were within 40 px of it and the window is visible, goes to the end after a send (`toEnd`, a short chase of an end that grows), and keeps what you see in place while an answer swaps the dock's card for its card or line in the log (the room above an answered card, the room under a permission's line, the screen held as at the click). Owns that state; `transcript.js` hands it the log's render. |
| `js/log-keys.js` | The log's block keys (`you:<id>`, `bang:`, `ans:`, `peer:`, `run:`, `wave:`, `files:`, `done:`, `day:`, `perm:`, `wait:`, `na:`, `held:`, `q:`, and `earlier`, `stream`, `live`, `queue`) and their parsers: the anchor and what you saw (`ui-state.js`), the item a block holds (`find.js`). No imports. |
| `js/log-items.js` | The log's blocks from a conversation's items, `[key, html]`: the turn state machine (prompts, Claude's text, runs, helper waves and reports, files changed, "Worked for", Retitled lines), `!` commands, messages from other chats, and your held, sent and queued messages. Its inputs are arguments (the live line's step among them); no module state. |
| `js/log-steps.js` | Steps: the folded run line and its counting words, a step expanded in place (`runView`, also the shell view's), "Show all" for a step's whole result (`toolOutput`, kept for the chat on screen), `connOf` and `serverOf` (Plumie's own server names excluded; `card.js` uses `serverOf`), the words for a running step (`liveName`). |
| `js/diff.js` | Diff views (an edit step's and a file line's), cut at 20 lines; `netPatches`, a turn's patches that change anything; the one owner of which diffs are open and shown past their cut, the newest 200 keys each. |
| `js/images.js` | Thumbnails and the image viewer. |
| `js/preview.js` | File preview pane and find (`findIn`, the page's one matcher); for a file Claude changed, opened from its line, the note "Claude changed N lines in this file", the first change in view and Details (the line's diff in the file's place). |
| `js/find.js` | Find in the transcript (R5.12e, R9.9): the ⌘F bar, `find`/`found`, each match's Range from the rendered blocks (an item's block by key, a step's `data-item`), going to a match through `ui-state.js` `jumpTo`, the marks (CSS Custom Highlights `tf-find`, `tf-cur`). |
| `js/path-links.js` | Paths in replies (R5.9, 2026-11-25; Plumie P5.4): asks `resolvePaths` for the new `data-pc` code spans once per render, cached per session until the chat is shown again; a span that is there is a link, and a plain click opens it as a file line's Open (`made-files.js` `openFile`), a folder through `open`. |
| `js/made-files.js` | The file lines under a reply (Plumie P5.2 to P5.7): the heading, one line per file as the Files changed row (the name a link, where it is, "new" or `+N −M`, the Show in Finder loupe), all folded under the heading as a run of steps is (a `details.fold`, so `transcript.js` carryState and `ui-state.js` folds keep it open or folded), gone from the session's `files`. The name opens by kind (`openFile`: a page, image or document to `open`, text to the preview with the line's hidden diff); the loupe is `open {reveal}`. `filesHTML` builds the block from the turn's net files (`log-items.js`); the diffs come from `diff.js`. |
| `js/composer.js` | Message box and its row of buttons (Actions, Send to background, Stop, Send), the Actions list and its picked action (the chip), `!` mode, image paste, giving a refused send back. |
| `js/card.js` | Needs-you card and the status line, every choice a click; keeps picks until the answer is acked. |
| `js/keys.js` | The one keyboard dispatcher (window capture), with no keyboard modes (Plumie P3): layers in a fixed order (preview, image viewer, Past chats, MCP panel, sidebar drag), then the session keys: a printable key focuses the box (or a run's terminal) and types there, Esc closes the nearest open thing (the folder list, Rename, the group list, a group's Edit among them) before it stops Claude, ⌘F, ⌘W, ⌘N, ⌘⇧[ ]; `renderAll`. |
| `js/toast.js` | The toast line. |
| `js/plain-click.js` | A row that acts on a click acts on a plain click only: not on a drag, double or triple click that selected its text; a mouse click waits out the double-click time. |
| `js/mark-time.js` | The marks in the transcript's bullet column: no click, and on hover the tip with the time their row appeared (`data-at`). |
| `js/fuzzy.js` | The one matcher (R3.14): a port of nota's `FuzzyMatch` and `SearchIndex.search` (fzf v2), ranking and the highlight markup. DOM-free; the backend imports it for the Open list. |
| `js/past-chats.js` | Past chats, opened by "Open chat" (Plumie P8.3, decision 40), in the conversation card's place (`#past-view`, over the main area): the search field, one row per past chat (Done's check, title, folder name, day), gone rows on screen, "Back to chat"; opening one (`openSession`). Owns the one session-id parser (`idQuery`): an id search asks the backend with `idPrefix` for the past ones and finds the open ones in `state.js`, which it shows as a row's click does. Owns `want` (the new or opened chat to show when its `session` frame comes). |
| `js/row-state.js` | A chat's status word and mark in Plumie's words (P8.2): Working, Needs you, Signed out, "Needs you, sign-in", Waiting for Claude, Your turn, Stopped, Failed, from the backend's state; the sidebar's row and the panel's chat card both name it. |
| `js/new-chat.js` | New chat (Plumie P2.1, P1.1): the sidebar foot's button and ⌘N show the empty chat there is, else send `newSession {cwd: <chats folder>, newFolder, first}`; `ensureChat` makes one when no chat is open. |
| `js/chat-head.js` | The main conversation's header (Plumie P3, P2.5, P5.6, P8.4): the title or Rename's field, Close chat and its arrow's menu (Find, Rename…, Change model…, the `connections` slot), Close chat's in-place "Confirm?" with its note of what stops (`closeChat`, ⌘W too; decision 36), "Works in <folder>" with Open folder, the group line and "Move to group…"'s list (groups, Not in a group, New group…). Page-only state: which chat is renamed, whether its group list is open, which chat's Close chat asks and its 4 s timer. `registerHeaderSlot(name, html)` lets another module draw into a header slot. |
| `js/model-list.js` | The model list (Plumie P3.16, decision 31): opened by the header menu's "Change model…" or a typed `/model`, drawn under the header's arrow (`chat-head.js` draws `modelListHTML`), its keys and pointer, `setModel` on a pick; `modelName` for the menu item. Page-only state: which chat's list is open, its selected row and level. |
| `js/mode-list.js` | The mode list (Plumie P3.18, decision 44): opened by the header menu's "Change mode…" or the Actions list's row, drawn under the header's arrow, the modes `session.modes` offers by their plain names, the current `session.mode` marked, `setMode` on a pick; `modeName` for the menu item. The backend owns the mode (`session.ts` `setMode`). Page-only state: which chat's list is open, its selected row. |
| `js/folder-pick.js` | The Mac folder picker (P2.3): the shell's `pickFolder` message handler in the app, else the backend's dev fallback (`pickFolder` / `picked`). |
| `js/mem-line.js` | The memory warning line above the session list (R2.9, FR-RES-07, 2026-11-30): draws `state.js` `memory` (the last `memory` frame), the largest session by its title; hidden while memory is fine. |
| `js/mcp-panel.js` | Connections (Plumie P6): the header's "Connections" button (`connectionsButton`, registered as the header's `connections` slot, `chat-head.js` registerHeaderSlot) opens the list over the chat under its header, inside `.thread` (gone with it when the view is rebuilt); keeps each chat's last `mcp` frame (`mcpOf`), draws each row's mark, word, second lines and the buttons its state allows (`actionsOf`), sends `mcpAction`; a layer in `keys.js` for Esc. |
| `js/trouble.js` | Plain errors (Plumie P1.2, P1.3, P7.2): the connection line after a failed step's run (`connLines`, called from `log-items.js` itemsHTML, drawing only); `followConns`, from `main.js` on a chat's `items` and `mcp` frames, asks for the chat's `mcp` frame once per failed step, remembers which lines it saw broken, so "works again" shows, and writes `state.js` `signInFor` for the row's "Needs you, sign-in"; the signed-out line at the end of the log (`signedOutHTML`), the Claude Code missing screen over the conversation card (`applyClaude`). |
| `js/diag-copy.js` | "Copy what happened": asks `events` at the click, words them with the page's own step lines (`diagText`) and hands the text to the clipboard as a `ClipboardItem` promise; "Copied" fades beside the button. |
| `js/official.js` | The official Claude Code pages (install, sign in, connections), pinned by `test/official.test.js`. |
| `js/rules.js` | The rules line and card (R3.17, R5.17, FR-HAR-06/07): draws the folder's `harness` frame (`state.js` `harnessOf`) into the dock through `card.js` when no question card or status line is there, every choice a click, Close (or Esc from `keys.js`) closing it, opens on the line's click or `/rules` (`composer.js`), sends `harness {act: "decide"}` and toasts the outcome. Its cursor, picks and edited wording are the page's only. |
| `js/folder-list.js` | Where a chat works (Plumie P2.2, P2.3, P7.8), the dock's own part (`#dock-own`): "Works in: …" with Change over a new chat's box, and the folder list in place (choose for a new chat, continue for a moved folder): the added folders, the one used last first, with "Remove from list" (one `checkFolders` per opening), "Add a folder…", and last "Make a new folder for this chat" (`newFolder` inside the chats folder, `chatsDir()`: `window.PLUMIE_CHATS_DIR` or `~/Plumie`); nothing preselected, and a key picks a row only when pressed on it (decision 47). Owns the added-folders list, stored as the page's `ui.folders`. |
| `js/theme-switch.js` | The theme choice: footer switch, system listener, UI state `theme`, the localStorage copy for first paint. |
| `js/theme.js` | Classic head script: theme before first paint from the localStorage copy; no globals. |
| `css/app.css`, `css/dark.css`, `css/preview.css`, `fonts/` | Look; fonts bundled (Q8, OFL), no Google Fonts. |

Page unit tests: `app/web/test/*.test.js` (`node --test`; `stub-dom.js` gives inert browser globals), run in the `web` line of `check.sh` with `app/web/dev/check-web.mjs` (syntax, imports resolve, no cycles, no stray `window` writes, no unloaded file).

### Shell (`app/shell`, Swift, built with swiftc)

| Module | One responsibility |
|---|---|
| `main.swift` | Start AppKit on the main actor. |
| `AppDelegate.swift` | Window, quit vs Stop All Work vs Restart Backend flows, one sheet at a time, error view. Shows the backend's `summary` sentence in the confirm; never names work kinds. |
| `Menus.swift` | Menu bar (App, Edit, View with the zoom items, Window); no ⌘⇧[ ]. |
| `TitleBar.swift` | Integrated title bar, drag strip (as wide as the zoomed sidebar), double-click action. |
| `WebView.swift` | WKWebView, chrome injection (`in-app`, `fullscreen`, `--titlebar`, `SYNOPIA_CLOCK24`), the page zoom's one owner (`pageZoom`, kept in UserDefaults), navigation policy, snapshot hook. No `confirm()` bridge. |
| `DaemonFiles.swift` | The Swift reader of `daemon.json` (incl. `handover`), the HTTP reply types (ping, badge, quit-check) and the `daemon.log` tail for the error view. |
| `Backend.swift` | Find or start the daemon (posix_spawn, with `--harness` when `config.json` names one), async HTTP with timeouts (ping, badge, quit-check, stop, restart), slow vs gone, loss handling with the handover field. The badge poll carries `HostState`'s query (2026-11-30). |
| `HostState.swift` | What the Mac reports that the backend can't read (2026-11-30, FR-RES-02): the memory-pressure dispatch source's last level, `ProcessInfo.thermalState`, `NSApp.isActive`, as the badge poll's query items. No product logic. |

Shell test: `app/shell/test/DaemonFilesTest.swift` decodes the goldens in `app/shell/test/golden` through `DaemonFiles.swift`; `shell-contract.test.ts` checks a real daemon's files and replies against the same goldens.

### Tooling

`app/build.sh` (builds `build/Synopia.app` in a temp bundle, copies the harness bundle into it unless `app/.harness-live` names a checkout, checks it, swaps it in), `app/harness/pin.sh` (pins agent-harness into `app/harness/bundle/`), `app/check.sh [--page]`, `app/dev.sh [--script]`, `app/web/dev/cdp/` (run.sh, cdp.mjs, helpers.mjs, chrome.sh, backend.sh, 35 suites), `app/web/dev/chrome-bin.sh` (fails without chrome-headless-shell), `app/web/dev/compare.sh` with `build-proto-fixture.ts`. See [Page checks](Page%20checks.md).

## Data flow

1. Page action: DOM event -> `keys`/`composer`/`card`/`sidebar` -> `connection.send(action)` with an id. Disconnected: refused with a toast, local state untouched (Q9).
2. `server` -> `router`: validate against `protocol.js`, resolve aliases, call `sessions`/`session`/`cards`/`layout`/`ui-state`/`open`/`preview`; reply `ack` with the handler's result. A thrown handler becomes `ack {ok:false}` plus a log line. The page selects a chat it made or opened by the ack's `sid` (past-chats.js `showWhenThere`); its `session` frame goes before the ack.
3. `session` drives one `sdk` process. SDK messages flow `sdk` -> `session` (control state) -> `status` (derived state) and `cards` (requests) -> `publisher`.
4. The CLI writes JSONL. `tail` -> `claude-jsonl` (classify) -> `transcript` (reduce) inside `transcripts` -> `status` (transcript facts) and `publisher` (items). The SDK stream carries only control and live state (R12); the stream preview is cleared when its record lands.
5. `cli-terminals` watches pid files -> `session` yields or takes over; `macos` gives process facts. `cli-terminals` alone says whether any Claude Code outside Synopia has a session open (`free`); `session` alone knows its own process, and with neither it tells `transcripts` the transcript's process ended (`processEnded`), so nothing reads running.
6. `publisher` flushes once per change batch: `session` meta (with `state` from `status`), then `agents`/`background`, then `items`. Every module that changes visible state tells the publisher; nobody else sends frames.
7. `store` persists open list, layout, models, rules, answers, plans, status, ended, written titles, reviewed, settings and UI state.
8. Folders: the folder list is the page's own (`ui.folders`); the page asks `checkFolders` for the rows on screen once per opening and for a typed path when typing stops; `newSession`/`continueSession` with `create` make the folder first. A continue starts the session's process with `resume`, `forkSession` and the new `cwd`; its `system/init` id goes through `rekey` ('moved'), which also moves the open entry to the new folder. `layout` and `ui-state` own their sections; `store` owns the file.
9. Shell: `Backend` polls `/api/badge` (cached count from `status`, O(1)) every 2 s on an async session; on loss reads `daemon.json` `handover` to wait for the successor.

## Threading and timing model

- Backend: one Node event loop owns all state. No worker threads. No synchronous child process outside the crash exit's one `ps` (`reap.ts` `endAllSync`) (`ps`, the code hash and `procStart` are async; the hash skips files whose size, mtime, ctime and inode are unchanged). Child processes: one CLI per active session, transient menu probes and writer calls, `!` shells, the preview's highlighter for a long file (`highlight-child.ts`), open, ps, the login shell once, a successor daemon during handover.
- Timers: stream throttle 50 ms, publisher recheck 60 s, transcript poll 1 s, pid-file poll 2 s, store write 1 s, writer debounce 20 s, update tick 1 s (hash every 10 s), idle exit check up to 60 s, session idle end 30 min in view, 10 min not, 2 min under memory pressure (not while a scheduled task waits; 2026-11-30), writer spacing 2 min per session, detached scan 3 s while Bash calls run else 15 s, process-tree walk 5 s and footprint 15 s (`resources.ts`). All `unref` where they must not hold the process.
- Re-entrancy: `publisher.flush` sets a guard; a change during a flush marks dirty and re-runs after, so frame order is fixed. A flush that throws does not stop the loop over the other dirty chats.
- Page: one main thread. Rendering per panel; the log patches by key; marks pin `startTime` inside re-rendered containers only (no document-wide observer walking all animations). No blocking calls.
- Shell: AppKit main actor for UI and callbacks; `URLSession` async with 2 s timeouts for polls (3 s for stop and restart), so a hung daemon never blocks stop or restart; one serial queue only for spawn and `ps`; one waitpid thread per spawned daemon.
- Real-time paths: marks move linearly forever (CSS, compositor: each moving part is an `<svg>` box of its own, never a shape inside one, 2026-11-30, docs/WKWebView and AppKit.md "Marks move as boxes"); nothing on the backend loop may block longer than one 4 MB slice parse (NFR-06, NFR-09).

## Interfaces

### WebSocket protocol (`app/web/js/protocol.js` is the source, `VERSION` 12)

- Transport: `/ws`, `auth` first within 10 s, 32 MB cap, close 4001 on auth failure, 1009 on oversize.
- `hello` carries `v` (protocol version) and `code` (daemon code hash). A page of another version shows "Updating…", sends nothing and waits; it reloads once for a newer daemon.
- Server to page: `started` (a session started another, R3.15: a page viewing `from` shows `sid`), `hello`, `session` (meta plus `state` from `status`, `gone` and `crons` (its process's scheduled tasks, `[{id, schedule, recurring, prompt}]`, 2026-11-30); `replaces` and `layout` once on an id swap), `layout`, `removed`, `items`, `agents` (with `review`), `background`, `pending`, `stream {sid, text, from}` (subscribed viewer only: `text` goes at offset `from` of the page's text, `from: 0` is the whole text, sent on view, when the text changed otherwise, and after the page missed a frame; `{sid, clear}` to every page), `menu` (`aliases` with the bundled harness: a bundled skill's bare name and its `harness:` row, which `composer.js` sends a typed bare `/name` as), `toast`, `toolOutput`, `found {sid, view, q, seq, hits: [{id, at: [[from, to]]}], total, more}` (⌘F, R5.12e, 2026-11-26: the matches of `find` in transcript order, `id` an item's or, in a shell's view, the view's, `at` offsets in that item's search text, find.ts `itemText`), `output` (a shown shell's or monitor's output part: reset, prepend or append), `recent` (rows plus `total`, `folders`, `matched`), `folderState` (gone or not, per path asked), `picked` (the dev folder picker's answer), `mcp` (R5.15, to every page: `{sid, servers: [{name, status, kind, scope, signIn, reconnect, busy}], error, note, reading}`, whole each time), `preview` (also for non-text files: `{opened:true}`), `pathState {sid, states: [{p, path, kind}]}` (2026-11-25), `restore` (texts and images, acting client only), `update`, `harness {cwd, files, conflicts, overlaps, effects, clashes, comparing, failed}` (the rules assessment of a folder, whole: to the page that views a session there, and to every page after a change; `assess.ts` `frame`), `ack`.
- Page to server: actions with `id` and an `ack`: `send`, `bang`, `bangStop {sid, bg}` (your `!` command; no key sends it since 2026-11-27) and `stopTask {sid, bg}` (Esc, Esc in the shell view of Claude's background shell or monitor, through the SDK's `stopTask`, 2026-11-26), `answer`, `interrupt`, `background`, `sendNow {sid, draft?}` (f, f, R9.8: `controls.ts` `nowRoute` picks how the turn changes, from what runs and what is queued; `draft` is the box's `{text, images, uuid}`, sent as a `send` would be), `close`, `newSession {cwd, create?, newFolder?, first?}` (`newFolder`: no folder until its first message, which makes a dated one inside `cwd`; `first`: first under Not in a group, 2026-12-03), `openSession {sid}`, `continueSession {sid, cwd, create?, newFolder?}` (a gone folder's chat forks there, R3.11; one whose folder is still there moves there the same way, its idle process ended first: Change folder, Plumie decision 61, `session.ts` `moveTo`), `chooseFolder {sid, cwd, newFolder?}` (a new session's folder before its first message), `rename {sid, title}` (renameSession at once, mid-turn too, nothing into the process; also a typed `/rename <title>`; refused while a terminal holds it; before the first message the process's `title`; Plumie decisions 37 and 48), `cancelTakeover`, `setModel`, `reviewed`, `moveSession`, `newGroup`, `ownGroup {sid, group, name?, before?}` (a drop in the gap between groups: a group of that session alone, before the group `before` or last, R4.5), `moveGroup {group, before?}` (a heading dragged between groups: the group whole, before the group `before` or last, R4.5, 2026-12-02), `renameGroup`, `moveToGroup {sid, group}` (into a group, or `others`, at the place its start gives it, newest first), `removeGroup {group}` (its sessions, closed ones too, to Not in a group), `mcpAction {sid, name, action}` (R5.15: `login`, `logout`, `reconnect`, `enable`, `disable`; acked once it ran, its outcome and error in the next `mcp`; refused while that server is busy or a terminal holds the session), `harness {act: "decide", key, choice, text?}` (the rules card: `plumie`, `mine` or `merged` with its wording; the new frame goes to every page before the ack). Requests answered by data: `mcp {sid}` (the MCP panel opened: read now), `view {sid, agent, from, bg?}` (`bg`: a shell's or monitor's tool use id), `earlier`, `earlierOutput {sid, bg, before}`, `toolOutput`, `find {sid, view, q, seq}` (⌘F, R5.12e, 2026-11-26: the whole view searched by find.ts; `view` a subagent's, shell's or monitor's id, null for the main conversation), `listRecent`, `checkFolders {paths, chosen?}`, `pickFolder` (a page with no native folder picker: `picked {path?, error?}` from the dev fallback, `<state>/pick-folder`), `preview`, `open`, `openFolder {sid}` (the session's folder itself in Finder), `resolvePaths {sid, paths}` (R5.9, 2026-11-25: the inline-code paths of a render). State sync: `ui {patch}` (resent on reconnect; its `folders`, a page's own folder list, 2026-12-03).
- A run's terminal (protocol 6, 2026-11-27): page to server `termInput {sid, bg, data}` (keys as typed) and `termSize {sid, bg, cols, rows}`, no ack; server to page `term {sid, bg, data, from, to, live, reset?}`, a reset with what `terms.ts` keeps when the view opens, then each part.
- Detached processes (2026-11-30, FR-BG-09): the `session` frame's `detached [{id, pid, pids, description, cmd, at, end, stopped, out, path}]` (2026-12-01: `id` `detached:<tool use id>`, one per Bash call, `description` and `cmd` the call's, `pid` its first member, `pids` its running members; until then `detached:<pid>:<start ms>` per process; `out` where stdout goes: `file`, `null`, `pipe`, `tty`, `other`, `none` or null unknown); its view is `view {bg: id}`, answered with `term` frames when its stdout is a file and nothing otherwise; page to server `detachedStop {sid, bg}`, an action.
- The files Claude made (Plumie P5.2 to P5.7): the `session` frame's `files {gone}` (absolute paths, made-files.ts); page to server `open {path, reveal: true}` (Show in Finder).
- Acks and replies: `ack {id, ok, error?, result?}` to the page that acted; `result` is the rest of what the handler returned (`{sid}` for `newSession`, `openSession`, `continueSession`, `wake` and the chat actions). A request that isn't an action and fails (`openFolder` on a chat closed meanwhile) is a `toast` to that page; `mcp` on one is an `mcp` frame with the error and no servers. The page fails an action whose ack doesn't come within 15 s.
- At run time a field more is ignored both ways; a frame that doesn't fit is dropped with a log line or console warning.
- Contract tests: golden frames in `app/backend/test/golden/`, checked strictly against the schema by `protocol-golden.test.ts`.

### HTTP (token in query)

| Endpoint | Reply |
|---|---|
| GET `/api/ping` | `{ok, pid, code, v}` |
| GET `/api/badge` | `{badge}` from the cached count; its query also carries the shell's `pressure` (normal, warning, critical), `thermal` (nominal, fair, serious, critical) and `front` (1, 0) for `resources.ts` (2026-11-30) |
| GET `/api/quit-check` | `{running, background: [{sid, kind}], counts: {<kind>: n}, summary}`; `summary` is the sentence after the alert's question, empty when nothing runs; `background` stays a list for the shells before `summary` |
| POST `/api/stop`, `/api/restart` | 200 |
| GET `/api/image` | image bytes (transcript ref or `draft:<id>`) |

### Files

| File | Owner | Readers |
|---|---|---|
| `<state>/daemon.json` `{pid, procStart, port, token, version, code, v, handover?: {reason, successor}}`, 0600, atomic | `daemon-files.ts` | `DaemonFiles.swift`, tests |
| `<state>/backend.lock` (kernel lock, never removed) | `daemon-files.ts` | |
| `<state>/daemon.log` (+`.1`) | daemon stdout/stderr | `DaemonFiles.swift` (last line for the error view only) |
| `<state>/state.json`, `drafts/` | `store.ts` (sections by `layout`, `ui-state`, `sessions`, `cards`, `writer`) | |
| `<state>/menu-cache.json` | `menu.ts` | |
| `<state>/footprint.json` (overwritten every 15 s) | `footprint`, run by `macos.ts` `footprints` | `macos.ts` `parseFootprint` |
| `<state>/backend.log` | `log.ts` | page checks (preview, open) |
| `~/.claude/projects/**` | Claude Code | `tail.ts` / `claude-jsonl.ts` |
| `~/.claude/sessions/<pid>.json` | Claude Code | `cli-terminals.ts` (never `*.key`) |
| `app/harness/bundle/` (`.claude-plugin/plugin.json`, `skills/`, `build/agents/`, `instructions/global.md`) and `app/harness/PIN`, committed | `app/harness/pin.sh` | `build.sh` (copies it), `bundle.ts` |
| `Contents/Resources/harness/` in the app, or the checkout `app/.harness-live` names (gitignored, one path) | `build.sh` | `bundle.ts` through `--harness` |
| `Contents/Resources/config.json` `{node, backend, harness}` | `build.sh` | `Backend.swift` (`BackendConfig`; `harness` optional) |
| Your folders | you | `folders.ts`: one `readdir` on Tab, stats of named paths, `mkdir -p` of a typed path on its create row; `session.ts` stats its own folder |

`<state>` is `~/Library/Application Support/Synopia/` for the app, `app/.dev-state/` for `dev.sh`, a temp folder per page-check run. The daemon's files are in [Daemon files](Daemon%20files.md).

Handover: once the successor reports `loaded`, the old daemon rewrites its `daemon.json` with `handover: {reason, successor: <pid>}` and exits without removing it; the successor overwrites `daemon.json` when it listens. The shell treats "daemon gone, `daemon.json` has `handover`" (or names another pid) as a handover. No log text is a signal.

### state.json

Written atomically (temp file, then rename), 0600, at most once per second, only by the daemon that holds the lock (`store.ts` `State`):

```json
{
  "version": 1,
  "open":     [{"id": "…", "cwd": "…", "openedAt": 0, "closedAt": null}],
  "layout":   {"groups": [{"id": "g…", "name": "…", "ids": ["…"]}], "others": ["…"]},
  "reviewed": ["<agentId>"],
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
  "settings": {"writerModel": "haiku", "assessModel": "sonnet", "model": "…"},
  "harness": {
    "assessed":  {"user": {"rules": "<sha256 of global.md>", "file": "<sha256 of the file>", "at": 0,
      "conflicts": [{"key": "<16 hex: sha256 of both quotes>", "topic": "…", "ours": "…", "theirs": "…", "line": 8, "why": "…", "merged": "…"}],
      "overlaps": [{"ours": "…", "theirs": "…", "line": 4, "both": "to …"}], "effects": ["…"]}},
    "decisions": {"<conflict key>": {"choice": "synopia|mine|merged", "text": "<merged wording>", "ours": "…", "theirs": "…", "scope": "user", "at": 0}}
  },
  "ui": {
    "current": "<sid>", "view": "<agentId>|null", "mode": "normal|insert", "theme": "light|dark|null",
    "openList": {"filter": "…"}, "folderList": {"filter": "…", "sid": "<sid continued>|null"}, "preview": {"path": "…", "scroll": 0, "find": "…"},
    "viewer": {"srcs": ["/api/image?sid=…&ref=…"], "froms": ["…"], "i": 0},
    "sessions": {"<sid>": {
      "scroll":  {"<view>": {"id": "<block key>", "off": 0, "seen": "<block key>[@<output end>]"}, "<view>": {"bottom": true, "id": "<last block on screen>", "off": -300}},
      "earlier": {"<view>": "<oldest item id loaded>"},
      "steps": ["<view>|<item id>"], "diffs": ["<view>|<diff id>"], "folds": ["<view>|<block key>#<n>"],
      "draft": {"text": "…", "cursor": [0, 0], "images": [{"id": "…", "mediaType": "image/png", "size": 0, "n": 1}]},
      "cards": {"<requestId>": {}}
    }}
  }
}
```

- `harness` (`assess.ts`, its one owner): `assessed` holds only successful comparisons (a failed one runs again at the next start); its findings show only while both hashes still match. A decision applies while both its quotes are in their files (the bundled rules and your CLAUDE.md), and goes into the append with or without the rules. A project file's entries and decisions (scope: its path, before 2026-12-01) are dropped on load: a project's AGENTS.md wins by the bundled rule itself. At most 12 conflicts.
- `peers` (`session.ts` `notePeer` tells `sessions.ts`, which writes it): the chats that took part in cross-session messaging, with when they first did; a new chat's goes in with its id; moved with an id swap, dropped at close. `wake` (`sessions.ts` `stop`): the peer chats whose process ran at a handover, which the next backend starts again with no message and then clears.
- Caps: `reviewed` (subagent ids, and `file:<item id>|<path>` for the files you opened or marked "Done reading", made-files.ts) keeps the newest 4000, `answers` 2000, `plans` 100 (`store.ts`), trimmed on write and on load. `written.history` keeps 50 titles. Every map entry is validated on load; a wrong one is dropped.
- Closed chats (`store.ts` `pruneClosed`, at the start and at each close): the newest 500 closed keep their `open` entry and their entries in `written`, `status`, `models`, `ended`, `endedFailed`, `rules` and `peers`, so one reopened from the Open list comes back with its title and model. Older closed ones leave `open` (and so the layout) and every one of those sections; so does any id that is neither open, a draft, nor a new chat of this run (a new chat's seeded title that never got its id).
- The file is written compact (one line).
- `ui` (R3.9, `ui-state.ts`; page side `ui-state.js`): `<view>` is `""` for the main conversation, else the agent id. The page sends `ui {patch}` with the fields that changed, 300 ms after the last change (2 s at most) and at once on `visibilitychange` (hidden), `pagehide` and a send. A top-level field replaces the stored one; `sessions` merges per session and per field, `null` removing it. Unknown fields and malformed values are dropped. It is never broadcast: the last writer wins. `hello` returns it.
- The window (2026-12-15, Plumie P3.12a): `ui-state.js` owns which items a view holds, through `earlier`. Back at the end of a view for 1.5 s with more than 320 items loaded (`trimLater`), it drops `earlier` and sends `view` with no `from`, so the backend's reset is the last 160 and its `from` follows; a view left at its end (`scroll.bottom`) is asked for without `from` too. Find and the report cards load pages again through `jumpTo`.
- The page applies `ui` before its first render. The scroll waits for the view's reset items, re-requests earlier items up to the stored oldest id, then goes to the anchor (the first block whose bottom is below the top of the log, and the pixels into it; at the end, the last block on screen, so what came since is below it), loading up to 5 more pages of earlier items to find it. A missing anchor block goes to the bottom. A view follows its end only while the window is visible. `seen` is the furthest block whose first line was on screen 1 s in a row with the window focused (`run@<offset>` for a line of a shell's or monitor's output, `bg-view.js` `outEnds`), `seenAt` when you last had it on screen, and `newAt` `{id, at}` the block the "New since" line sits above: placed when you come back to the view or the window is shown again, kept over a reload (`watchSeen`, `placeNew`, `drawNew`; 2026-11-25).
- Draft images: the page sends an image's base64 once, with the first patch that lists it; the backend writes `<state>/drafts/<sid>/<id>.png|jpg` (5 MB each, 20 MB per session; past that a toast and it isn't kept) and keeps only `{id, mediaType, size, n}`. A patch that no longer lists an image removes its file; a send clears the draft. After a restore the page loads them from `GET /api/image?sid&ref=draft:<id>`.
- A card's state is dropped once its request is gone. `close` prunes the session's data and its drafts folder; the start drops entries of sessions that are not open; an id swap moves both.
- Layout: the backend owns it (`layout.ts`). New and reopened sessions with no place go last under "Not in a group"; closed ids stay in their group, hidden, so a reopened session keeps its place; an id that changes keeps its place; a group goes only when it has no ids at all, hidden ones included.
- Nothing is in localStorage except the theme's first-paint copy. Never stored: transcript text beyond the written title and Now line, environment values, credentials.

### CLI flags and env

`--claude-dir`, `--state-dir`, `--port`, `--no-parent`, `--sdk-script <file>` (dev and checks: the scripted SDK over `--claude-dir`), `--dry-run` (`open` and a take-over's signal log and act on nothing), `--after <pid>` (set by the daemon this one replaces), `--harness <dir>` (the agent-harness plugin folder, from `config.json`; a successor inherits it; `dev.sh` and the page checks pass none, except the `menu` check, which passes the invented `test/fixtures/harness/`), `--badge <list>` (what the Dock badge counts per session, any of `needs`, `review`, `ready`, session-state.ts `parseBadge`; default `needs,review`; Plumie's shell passes `needs` (2026-12-04; `needs,ready` until Plumie dropped "Ready for you"); a successor inherits it). Test-only: `--idle-ms`, `--exit-idle-ms`, `--update-read-ms`, `--successor-ms`. An unknown flag exits 2, the removed `--app`, `--fake` and `--dry-open` included (docs/Daemon files.md "The one refused handover after the rename").

Env read by the shell: `SYNOPIA_STATE_DIR`, `SYNOPIA_SDK_SCRIPT` (a fixture tree: `--claude-dir <tree> --sdk-script <tree>/sdk-script.json`), `SYNOPIA_EXIT_IDLE_MS`, `SYNOPIA_SNAPSHOT`, `SYNOPIA_DEBUG_DRAG`.

### Page check contract

Suites use `window.__synopia` (state getters, `ready()`, `spy()`/`sent()`, `inject(msg)`, `acting()`) and DOM ids and classes. Page modules may change freely behind it; DOM ids and classes the suites select stay stable or move with the suite. `cdp.mjs` `check()` passes only on `=== true` or an explicit comparison; `ev()` throws on a page exception. Details in [Page checks](Page%20checks.md).

## State ownership

| State | Owner | Others hold |
|---|---|---|
| Session status, word, light, mark, needs-you, stopped, review count, badge | `status.ts` | page renders `session.state`; badge reads the counter |
| "Interrupted" vs "turned down" | `claude-jsonl.ts` classification | none |
| A main turn ended, and its "Worked for" time | `transcript.ts` (`turnEnd` from the turn-end records and markers; `sdkResult` from the SDK's `result` for Synopia's own process, which `session.ts` passes on) | page draws "Worked for" from `workedMs`; status.ts reads `turnRunning` for a session no process of Synopia's drives |
| A subagent running, waiting, stopped or resumed after its end | `transcript-agents.ts` `agentRunning` (the main conversation's Transcript) | page renders `agents[]` (nested by `parent`, 2026-11-27); session-state.ts `backgroundOf` counts what runs and a report that waits |
| Pending cards, session rules, answer labels, answered plans | `cards.ts` | page shows `pending`; half-answers in UI state |
| `state.json` `written` (titles, Now lines, `waiting`) | `writer.ts` `WrittenText` | `sessions.ts` asks it to seed, move or drop an entry; publisher and transcripts read it |
| `state.json` `peers`, `wake` | `sessions.ts` | `session.ts` holds the live peer mark and reports it (`onPeer`) |
| `state.json` `status`, `ended`, `endedFailed` | `session.ts` | `models`: `chat-settings.ts`, held by `session.ts` |
| The closed-chat bound (500) and the key moves of an id change | `store.ts` (`pruneClosed`, `moveEntries`) | `store.test.ts` "ownership" checks that each section has one writer |
| Held and after-exit messages; the next-start intent (a folder move, a wake, a fork) | `session.ts` | |
| A chat's `!` runs (foreground, background, the last 10), their ends held behind a card, the lines for runs you typed into | `bash-mode.ts`, held by `session.ts` | page shows `session.bang`, `session.bangs` |
| The terminal that holds a chat, and the message waiting to take it back | `takeover.ts`, held by `session.ts` | page shows `state.detail.terminal` and the take-over mark |
| A chat's `id` and `placeholder` | `session.ts` (`rekeyTo`, called by `sessions.ts` `rekey`) | |
| Queued messages (outbox) | `outbox.ts`, held by `session.ts` | page shows `session.outbox` |
| A process's scheduled tasks | `idle.ts`, set by `session.ts` `setCrons` (from the Stop hook's `session_crons`, `sdk.ts` `cronsOf`; cleared when the process ends) | page renders `session.crons` (rail.js, sidebar.js); a fired task's prompt is the transcript's `sched` item (`transcript.ts`) |
| Layout | `layout.ts` | page renders the server layout, sends intents |
| Open list (Past chats) | `sessions.ts` | page `past-chats.js` draws the reply |
| A new session's own folder (`newFolder`): the folder it is made in until the first message, then made | `session.ts` `newFolderIn`, made by `folders.ts` `makeDated` | page shows "a new folder for this chat" while the meta's `cwd` is '' |
| The folder list's added folders (Plumie P2.3) | page `folder-list.js` | backend keeps them as `ui.folders` (`ui-state.ts`), unread |
| A chat's Rename field, its Move to group… list | page `chat-head.js` | |
| The open model list, its selected row and level | page `model-list.js` | the choice itself: the backend's per-session `models` |
| Connections: servers, running action, each row's last error | `mcp.ts` | page keeps each chat's last `mcp` (`mcp-panel.js`), renders the list and the chat's lines |
| The recent events, for "Copy what happened" | `events.ts` | page asks `events` at a click and words them (`diag-copy.js`) |
| Claude Code there or not | `main.ts` (`claudeFound`) | page renders `claude` (`trouble.js`) |
| A connection line seen broken, for "works again" | page `trouble.js` (for the page's life) | |
| Rules assessment: what each comparison found (by hash pair), your decisions, what is being compared or failed | `assess.ts` (`state.json` `harness`) | page renders `harness` (`rules.js`); the card's cursor and picks are the page's only |
| A run's raw terminal stream (escapes and all); its keys and size in | `terms.ts` (bang.ts pushes into it) | page `term.js` holds what it was sent, to draw; the plain text stays the run's own (`bang.ts`, `pty.ts` `plainText`) |
| The session in view, each session's memory, memory pressure, each process's background state (2026-11-30, the user: "First let's optimize what we can in Synopia itself") | `resources.ts` (in memory) | `publisher.ts` puts `mem` in the `session` frame and broadcasts `memory`; page `state.js` `memory`, `mem-line.js`, `transcript.js` header; `sessions.ts` asks the idle class; `writer.ts` is paused |
| Detached processes (2026-11-30): which jobs a session left running, one run per Bash call (2026-12-01), their end, stop, where their output goes | `detached.ts` (in memory; found again by the mark after a restart); the Bash calls themselves are the transcript's (`transcript-background.ts` `bashCalls`) | `publisher.ts` puts them in the `session` frame (`detached`); page `state.js` `detachedBg` reshapes them; their file's tail is a terminal in `terms.ts` |
| The process trees Synopia started (2026-11-30): their live roots, the ends in flight | `reap.ts` (`reaper`, in memory; a session's CLI pid is `sdk.ts` `SessionProcess`'s, a pty's group `pty.ts`'s) | `daemon.ts` waits on `settled` and calls `endAllSync`; `orphans.ts` ends a previous backend's through it |
| A subagent left with work the CLI still lists (2026-12-01): which subagents count as left so, and that none of their tasks has a process | `transcript-agents.ts` (`leftoverOf`, `leftovers`: the facts from the files; `setLeftover`: what was found, kept over a rewrite) and `leftovers.ts` (the finding, in memory) | `agentRunning`, `background()`, so the panel, the sidebar, the status and `stopTask` all read the one answer |
| A run waits for input; when a run's card shows | `pty.ts` `InputWatch`; `runs.ts` `cardAt` (your runs) | `bang.ts` sends them; the page compares `cardAt` with its clock |
| UI state | `ui-state.ts` (backend) | page `ui-state.js` collects and applies |
| What the page holds of the views (2026-11-30, the web view held 1.1 GB after a day): items, a run's output and raw stream, its terminal, whole step results | the view on screen only: `transcript.js` `renderConv` drops the rest as a view mounts (`state.js` `keepOnly`, `bg-view.js` `leaveRuns`, `term.js` `keepStream`, `log-steps.js` `keepOutputs`) | the backend (`transcripts.ts`, `task-output.ts`, `terms.ts`) has them; a view coming back asks with `from` (`ui-state.js`) and shows nothing until the reset |
| The log's thumbnails, scaled | `thumbs.ts` (in memory, by hash, 16 MB) | page `images.js` asks with `thumb=1`; the viewer loads the image itself |
| Theme | backend `ui.theme` | localStorage first-paint copy |
| Reviewed marks | `store.ts` `ReviewedMarks` via router: only a subagent an open session has, the 4000 newest kept (file marks too), not pruned with closed sessions (a closed session can be reopened) | page via `agents[].review` |
| The files Claude made (Plumie P5.2 to P5.7): which a chat's steps created or changed, which are gone, and how many created ones are still there | `made-files.ts` (`there`: in memory, looked at when first seen and on each `view`; read marks kept from before in `ReviewedMarks`) | `publisher.ts` puts `files {gone}` in the `session` frame and `ready` in the state (the Dock badge with `--badge …,ready`; the shell passes `--badge needs`); page `made-files.js` draws the lines |
| Model and effort choice | `chat-settings.ts`; one resolver (`session-types.ts` `resolveModel`), used for header and process | |
| Token and port | `daemon-files.ts` | page URL |

## Error handling

- Router: each frame in try/catch; a failure logs `router.failed t=<t>` and acks `{ok:false, error}`; the daemon keeps running (NFR-07). The server wraps `onMessage` and the HTTP handler as a last guard.
- Session process: a throw while handling one SDK message is logged `session.messageFailed` and the stream reads on.
- Process: `uncaughtException` and `unhandledRejection` log, send SIGCONT and SIGTERM to every process tree Synopia owns (`reap.ts` `endAllSync`, FR-PRC-03), flush `state.json` synchronously, remove `daemon.json`, exit 1; the shell restarts once (FR-PLAT-10), and that backend ends a Claude Code left over (`orphans.ts`, FR-PRC-04).
- Shutdown: the router stops first and acks in-flight actions `{ok:false, error:"Synopia is restarting…"}`; after that the pages get no frames; then the teardown, which waits for every process tree to end (`reap.ts` `settled`: at most the 3 s grace and the SIGKILL) before `state.json` is flushed and the server closes.
- Store: a failed write keeps the dirty flag and retries on the next tick; logs once per error code.
- Page: an action refused while disconnected toasts and keeps local state; an action not acked when the socket drops toasts that it may not have happened; a send refused or lost comes back to the box; card picks are deleted only on an `ok` ack.
- Shell: a failed quit-check shows a confirm with "Synopia could not tell what is running" instead of stopping unasked; one sheet at a time; stop re-checks `procStart` before SIGTERM.

## External-system adapters

| Adapter module | Topic doc |
|---|---|
| `claude-jsonl.ts`, `tail.ts` | [Claude Code transcripts](Claude%20Code%20transcripts.md) |
| `cli-terminals.ts` | [Claude Code terminals](Claude%20Code%20terminals.md) |
| `sdk.ts`, `dev/scripted-sdk.ts`, `mcp.ts` (control calls), `bundle.ts` (the plugin format) | [Agent SDK](Agent%20SDK.md) |
| `mcp.ts` (`claude mcp login`, `logout`) | [Claude Code terminals](Claude%20Code%20terminals.md) |
| `daemon-files.ts`, `DaemonFiles.swift` | [Daemon files](Daemon%20files.md) |
| `macos.ts`, `open.ts`, `login-env.ts`, `pty.ts` (`script(1)`), `folders.ts` (privacy folders), `thumbs.ts` (`sips`); `detached.ts` uses `macos.ts` for `ps -E` and `lsof`; `reap.ts` and `orphans.ts` for process trees; `resources.ts` for `footprint` and `taskpolicy`; `HostState.swift` | [macOS](macOS.md) |
| `highlight.ts`, `highlight-child.ts`, `preview.ts` (highlight.js) | [highlight.js](highlight.js.md) |
| `WebView.swift`, `TitleBar.swift`, `AppDelegate.swift`, page `marks.js`/`dnd.js` platform quirks | [WKWebView and AppKit](WKWebView%20and%20AppKit.md) |
| `app/web/dev/cdp/*`, `chrome-bin.sh` | [Page checks](Page%20checks.md) |

Synopia drives sessions only through the SDK's typed API (`query`, its options, `canUseTool`, the `Query` methods, the typed messages, `listSessions`). Four dependencies are outside it, each in one module with fixtures and a safe failure:

| Dependency | Module | Facts and failure mode |
|---|---|---|
| The JSONL transcript records | `claude-jsonl.ts`, `tail.ts` | [Claude Code transcripts](Claude%20Code%20transcripts.md), [the wording it depends on](Claude%20Code%20transcripts.md#quirk-the-reader-depends-on-the-clis-wording) |
| `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS` | `sdk.ts` (flag), `status.ts` (events) | [Agent SDK, "State events need an undocumented flag"](Agent%20SDK.md#state-events-need-an-undocumented-flag) |
| A background task's process as `ps` shows it | `macos.ts` (`procTable`), matched in `leftovers.ts` (`flat`, `runs`, `processOf`) | [Claude Code transcripts, "A subagent left with work the CLI still lists"](Claude%20Code%20transcripts.md#quirk-a-background-tasks-process-is-known-only-by-its-command-line) |
| `ps -E` showing a process's environment, `lsof -Ftn` | `macos.ts` (`procsWithEnv`, `stdoutOf`), used by `detached.ts` | [macOS, "Processes by an environment variable"](macOS.md#processes-by-an-environment-variable) |
| The CLI's pid files `~/.claude/sessions/<pid>.json` | `cli-terminals.ts` | [Claude Code terminals, "Pid files"](Claude%20Code%20terminals.md#pid-files) |
| `cancelQueued` on interrupt | `sdk.ts` | [Agent SDK, "Quirk: `interrupt()` takes no argument in the typings"](Agent%20SDK.md#quirk-interrupt-takes-no-argument-in-the-typings) |

Facts the documented surface leaves open are settled by one scripted check and recorded in the topic doc as shapes, never values.

## Risks

- Memory per SDK process: each active session is a CLI process, 256 MB just after a turn, 100 to 175 MB within two minutes idle (five haiku sessions, 2026-11-23), so ten active sessions use 1.5 to 2.6 GB of 16 GB. The idle end frees them (30 min in view, 10 not, 2 under pressure, 2026-11-30). On 2026-11-30 five session processes held 244 to 273 MB of footprint each, and one language server a session's plugin started held about 2 GB; `resources.ts` now shows each session's sum. Not measured: folders whose settings start MCP servers, growth over a long session.
- Large transcripts: the 15 largest sessions on the author's machine (309 MB of files, the largest 96.9 MB) open at once: first view in 15 to 515 ms, fully parsed within 654 ms, backend under 200 MB RSS with 42 MB of heap, 0.7 % CPU idle. Not measured: transcripts several times larger, many more than 15 open sessions.
- Undocumented dependencies change with any CLI update; each fails visibly in one module.
- The same session open in a terminal and in Synopia: two writers on one transcript can interleave records; the take-over keeps one writer only for sessions Synopia holds (CON-CC-12).

## Ruled out

- Electron: a downloaded runtime of about 150 MB, and a second browser engine.
- Native SwiftUI: there is no Swift Agent SDK, and the custom UI would be a rewrite.
- Listing terminal sessions in the sidebar: only sessions open in Synopia show.
- Rendering from SDK messages: two paths that must render identically, and the SDK's history readers carry no diffs.
- A stdio relay through the shell: secure without a port, but more Swift, and the page couldn't run in Chrome for checks.
- `permissionMode: 'default'`: every edit and command would stop for you, unlike the terminal.
- `node-pty` for a run's terminal (2026-11-27): a native module, so a build per Node version and a binary in the app; `script(1)` gives the pty, `stty -f` its size.
- A hand-written ANSI-to-HTML renderer for shell views (2026-11-27): cursor moves, clears and progress bars need a real emulator; xterm.js's ESM build loads with no build step.
- A `copy` action that runs `pbcopy`, or a shell message handler, for the code block's copy button (2026-12-01): the web view's own `navigator.clipboard.writeText` works on `http://127.0.0.1` (see docs/WKWebView and AppKit.md), so a second route would be a second way.
- The SDK's `bridge` and `browser` exports: both need claude.ai Remote Control endpoints, not local sessions.

## FR to module traceability

| FR | Modules |
|---|---|
| FR-PLAT-01 | AppDelegate.swift, WebView.swift |
| FR-PLAT-02 | sdk.ts |
| FR-PLAT-03 | sdk.ts, log.ts |
| FR-PLAT-04 | daemon-files.ts, Backend.swift, DaemonFiles.swift |
| FR-PLAT-05 | daemon-files.ts |
| FR-PLAT-06 | AppDelegate.swift, server.ts (quit-check), session-state.ts (`quitSummary`) |
| FR-PLAT-07 | daemon.ts |
| FR-PLAT-08 | daemon.ts, daemon-files.ts |
| FR-PLAT-09 | daemon.ts, AppDelegate.swift |
| FR-PLAT-10 | connection.js, Backend.swift, daemon-files.ts, daemon.ts |
| FR-PLAT-11 | status.ts, server.ts, Backend.swift |
| FR-PLAT-12 | TitleBar.swift, app.css |
| FR-PLAT-13 | WebView.swift |
| FR-PLAT-14 | WebView.swift, transcript.js, open.ts |
| FR-PLAT-15 | server.ts, router.ts, protocol.js, connection.js |
| FR-PLAT-16 | daemon.ts, dev.sh |
| FR-PLAT-17 | login-env.ts |
| FR-PLAT-18 | build.sh, app/web/icon |
| FR-PLAT-19 | daemon-files.ts, log.ts, daemon.ts |
| FR-SES-01 | sessions.ts, store.ts |
| FR-SES-02 | sessions.ts, folders.ts, folder-list.js, fuzzy.js |
| FR-SES-03 | sessions.ts, sdk.ts, fuzzy.js, past-chats.js |
| FR-SES-04 | sessions.ts, session.ts, cards.ts, ui-state.ts |
| FR-SES-05 | writer.ts, sdk.ts |
| FR-SES-06 | transcript.ts, claude-jsonl.ts, publisher.ts |
| FR-SES-07 | session.ts, sdk.ts, menu.ts, composer.js |
| FR-SES-08 | cli-terminals.ts, macos.ts |
| FR-SES-09 | session.ts, cli-terminals.ts |
| FR-SES-10 | session.ts, cli-terminals.ts |
| FR-SES-11 | session.ts, cli-terminals.ts |
| FR-SES-12 | session.ts, sdk.ts |
| FR-SES-13 | sdk.ts |
| FR-SES-14 | session.ts, sdk.ts, protocol.js, composer.js |
| FR-SES-15 | none (future) |
| FR-SES-16 | session.ts, sessions.ts, folders.ts, sdk.ts (`forkSession`), claude-jsonl.ts (the context line), publisher.ts, composer.js, folder-list.js |
| FR-SES-17 | folder-list.js, transcript.js |
| FR-SES-18 | fuzzy.js, sessions.ts, past-chats.js, folder-list.js, composer.js |
| FR-SES-19 | folders.ts, sessions.ts, folder-list.js |
| FR-SES-20 | agent-tools.ts, sdk.ts (`toolServer`), sessions.ts (`toolHost`), layout.ts (`placeUnder`), cards.ts, transcript.ts, publisher.ts (`started`), card.js, transcript.js, main.js |
| FR-STATE-01 | ui-state.ts, ui-state.js |
| FR-STATE-02 | store.ts, daemon.ts |
| FR-SIDE-01 | app.css, sidebar.js |
| FR-SIDE-02 | sidebar.js, tween.js |
| FR-SIDE-03 | sidebar.js |
| FR-SIDE-04 | dnd.js, layout.ts |
| FR-SIDE-05 | layout.ts, router.ts, sidebar.js |
| FR-SIDE-06 | none (future) |
| FR-VIEW-01 | transcript.js, publisher.ts |
| FR-VIEW-02 | transcript.js, app.css, fonts |
| FR-VIEW-03 | transcript.ts, transcript.js |
| FR-VIEW-04 | session.ts (outbox), publisher.ts, transcript.js, composer.js, marks.js |
| FR-VIEW-05 | transcript.ts, publisher.ts, transcript.js |
| FR-VIEW-06 | transcript.ts, transcript.js |
| FR-VIEW-07 | transcript.ts, transcript.js |
| FR-VIEW-08 | transcript.ts, claude-jsonl.ts, transcript.js, open.ts |
| FR-VIEW-09 | preview.ts, preview.js |
| FR-VIEW-10 | open.ts |
| FR-VIEW-10a | md.js, path-links.js, file-refs.ts |
| FR-VIEW-11 | md.js, table-fit.js |
| FR-VIEW-11a | md.js, transcript.js (`copyCode`), app.css |
| FR-VIEW-12 | transcript.ts, cards.ts |
| FR-VIEW-13 | transcript.js, publisher.ts, state.js |
| FR-VIEW-14 | publisher.ts, transcripts.ts, transcript.js |
| FR-VIEW-15 | transcript.ts, transcripts.ts, images.js, thumbs.ts |
| FR-VIEW-16 | images.js |
| FR-VIEW-17 | session.ts, publisher.ts |
| FR-VIEW-18 | tail.ts, transcripts.ts |
| FR-VIEW-19 | claude-jsonl.ts, transcript.ts |
| FR-VIEW-20 | paths.ts |
| FR-VIEW-22 | find.ts, publisher.ts, router.ts, find.js, keys.js, ui-state.js, transcript.js |
| FR-BOX-01 | composer.js |
| FR-BOX-02 | composer.js, protocol.js, sdk.ts (content) |
| FR-BOX-03 | bang.ts, session.ts, composer.js |
| FR-BOX-04 | menu.ts, sdk.ts, composer.js |
| FR-BOX-05 (Plumie P6, P7.2) | mcp.ts, events.ts, sdk.ts, session.ts, router.ts, mcp-panel.js, trouble.js, diag-copy.js, official.js, transcript.js, keys.js |
| FR-BOX-06 | composer.js, md.js, transcript.js |
| FR-NEED-01 | marks.js, app.css, card.js, status.ts |
| FR-NEED-02 | transcript.js |
| FR-NEED-03 | card.js |
| FR-NEED-04 | card.js, keys.js, cards.ts |
| FR-NEED-05 | cards.ts, card.js |
| FR-NEED-06 | cards.ts, sdk.ts |
| FR-NEED-07 | cards.ts |
| FR-NEED-08 | transcript.ts, status.ts, card.js |
| FR-NEED-09 | status.ts, transcript.js |
| FR-BG-01 | runs.ts, publisher.ts, rail.js, state.js, tween.js |
| FR-BG-02 | transcript.ts, rail.js |
| FR-BG-03 | rail.js |
| FR-BG-04 | rail.js, app.css |
| FR-BG-05 | publisher.ts, bg-view.js, rail.js |
| FR-BG-06 | session.ts, sdk.ts, router.ts, composer.js, bg-view.js |
| FR-BG-07 | pty.ts, terms.ts, bang.ts, publisher.ts, router.ts, bg-view.js, term.js, keys.js |
| FR-BG-07 | transcript.ts, claude-jsonl.ts, session.ts, publisher.ts |
| FR-BG-08 | sdk.ts (`cronsOf`, the Stop hook), session.ts (`setCrons`, `armIdle`), publisher.ts, protocol.js, claude-jsonl.ts, transcript.ts, find.ts, rail.js, sidebar.js, format.js (`cronWords`), marks.js, transcript.js, dev/scripted-sdk.ts (`crons` step) |
| FR-PRC-01 | reap.ts, macos.ts (`procTable`), sdk.ts (`cliSpawner`, `SessionProcess.close`, `end`), session.ts (`closeProc`), daemon.ts (`settled`) |
| FR-PRC-02 | reap.ts (`continueStopped`, `end`) |
| FR-PRC-03 | reap.ts, pty.ts (`stop`), bang.ts, daemon.ts (`endAllSync`) |
| FR-PRC-04 | orphans.ts, macos.ts (`procsWithEnv`), reap.ts, main.ts |
| FR-BG-10 | leftovers.ts, transcript.ts (`leftoverOf`, `setLeftover`, `agentRunning`, `subBackground`, `setOver`, `passed`, the `waitnote` item, `fold`), macos.ts (`procTable`), reap.ts (`treeOf`), session.ts (`workRoot`, `stopTask`), sessions.ts, transcripts.ts (`setLeftover`), main.ts, transcript.js, rail.js, sidebar.js, composer.js |
| FR-BG-09 | detached.ts, macos.ts (`procsWithEnv`, `stdoutOf`), transcript.ts (`bashCalls`), sdk.ts (the mark, `sessionId`), session.ts (`startOptions`), terms.ts, publisher.ts (`detached`), router.ts (`detachedStop`), protocol.js, main.ts, state.js (`detachedBg`), rail.js, sidebar.js, bg-view.js, composer.js, dev/scripted-sdk.ts (`bash` step) |
| FR-RES-01 | resources.ts (`viewed`, `inView`), router.ts (`view`), main.ts |
| FR-RES-02 | resources.ts (`setHost`, `hostOf`, `weigh`), server.ts (`host`), HostState.swift, Backend.swift |
| FR-RES-03 | session.ts (`idleTime`, `armIdle`, `idleChanged`), sessions.ts (`idleClass`, `idleChanged`), main.ts |
| FR-RES-04 | writer.ts (`SPACING_MS`, `setPressure`, `next`) |
| FR-RES-05 | detached.ts (`bash`, `pace`), session.ts (`noteBash`), dev/scripted-sdk.ts (`bash` step's SDK messages) |
| FR-RES-06 | resources.ts (`sample`, `shown`), macos.ts (`footprints`, `parseFootprint`), reap.ts (`treeOf`), sdk.ts (`cliPid`), publisher.ts (`mem`), protocol.js, format.js (`bytes`), transcript.js |
| FR-RES-07 | resources.ts (`frame`), publisher.ts, protocol.js, state.js (`memory`), mem-line.js, main.js, index.html, app.css |
| FR-RES-08 | resources.ts (`walk`, `prioritise`), macos.ts (`setBackground`) |
| FR-RES-09 | marks.js (`MOVE`, `addsMark`), app.css, main.js (the ticker) |
| FR-RES-10 | state.js (`keepOnly`), transcript.js (`renderConv`, `fullOut`), bg-view.js (`leaveRuns`), term.js (`keepStream`), images.js, thumbs.ts, server.ts, main.ts, rail.js (`pastShown`) |
| FR-STAT-01 | marks.js, tween.js, app.css |
| FR-STAT-02 | session-state.ts (`commandOf`, `backgroundOf`), claude-jsonl.ts, transcript.ts, publisher.ts (`commandOf`, `backgroundOf`), bang.ts, pty.ts |
| FR-STAT-03 | marks.js |
| FR-STAT-04 | app.css, dark.css |
| FR-STAT-05 | status.ts |
| FR-STAT-06 | none (future; would read `state.status` `signedout`) |
| FR-KEY-01 | keys.js (no modes since Plumie P3) |
| FR-KEY-02 | composer.js, app.css (the box's focus style) |
| FR-KEY-03 | Menus.swift, AppDelegate.swift |
| FR-KEY-04 | composer.js, session.ts, sdk.ts |
| FR-KEY-05 | composer.js, session.ts |
| FR-KEY-06 | composer.js, keys.js |
| FR-KEY-07 | keys.js, folder-list.js, past-chats.js |
| FR-REV-01 | status.ts, store.ts, router.ts, publisher.ts, transcript.js, rail.js |
| FR-HAR-01 | pin.sh, build.sh, Backend.swift, main.ts, bundle.ts |
| FR-HAR-02 | main.ts, sessions.ts, session.ts, sdk.ts, menu.ts |
| FR-HAR-03 | sdk.ts, menu.ts, protocol.js, state.js, composer.js |
| FR-HAR-04 | bundle.ts, assess.ts, session.ts, sdk.ts |
| FR-HAR-05 | assess.ts, sdk.ts, main.ts, store.ts |
| FR-HAR-06 | assess.ts, router.ts, protocol.js, state.js, rules.js, card.js, keys.js |
| FR-HAR-07 | rules.js, composer.js |
| FR-HAR-08 | bundle.ts, assess.ts, main.ts, menu.ts |
| FR-LOOK-01 | app.css, fonts |
| FR-LOOK-02 | theme.js, theme-switch.js, dark.css, ui-state.ts |
| FR-LOOK-03 | all page modules, prototype/app.html |
| FR-TOOL-01 | check.sh, run.sh, cdp.mjs, check-web.mjs, app/web/test, DaemonFilesTest.swift |
| FR-TOOL-02 | run.sh, chrome.sh, chrome-bin.sh, backend.sh |
| FR-TOOL-03 | dev/scripted-sdk.ts, dev.sh |
| FR-TOOL-04 | test-api.js, connection.js (`?agent`, `?open`), Backend.swift, WebView.swift |
| FR-TOOL-05 | compare.sh, build-proto-fixture.ts |
| FR-TOOL-06 | perf/*.mjs |
| FR-TOOL-07 | none (dropped, Q10) |
| FR-TOOL-08 | test/upgrade.sh, test/upgrade.ts |

NFRs: NFR-01 the adapters table above; NFR-02 `sdk.ts` and the topic docs; NFR-03 the page modules and the `motion` suite; NFR-04 `chrome-bin.sh` and the cdp harness; NFR-05 `check.sh`; NFR-06 `macos.ts`, `daemon.ts` (async hash), `transcripts.ts` (async rereads); NFR-07 `router.ts`, `server.ts`, `daemon.ts`, `session.ts`; NFR-08 `server.ts`, `open.ts`, `log.ts`, `WebView.swift`; NFR-09 `tail.ts` (perf test in `tail.test.ts`), `session.ts` idle end; NFR-10 `build.sh`, `app/web/fonts`; NFR-11 fixtures with invented data, `cli-terminals.ts` (never `*.key`); NFR-12 `store.ts`; NFR-13 `folders.ts` (`folders.test.ts` counts the reads).
