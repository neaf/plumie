# Audit: backend-sdk

Repo /Users/twerbicki/dev/plumie, branch rearch/2026-12-21, commit 753aadc. SDK pinned 0.3.330 (package.json:14), bundled CLI 2.1.330 (node_modules package.json:102).

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/backend/src/sdk.ts | 826 | yes |
| app/backend/src/agent-tools.ts | 210 | yes |
| app/backend/src/assess.ts | 407 | yes |
| app/backend/src/mcp.ts | 339 | yes |
| app/backend/src/creds.ts | 284 | yes |
| app/backend/dev/scripted-sdk.ts | 868 | yes |
| app/backend/test/sdk.test.ts | 289 | yes |
| app/backend/test/agent-tools.test.ts | 235 | yes |
| app/backend/test/assess.test.ts | 236 | yes |
| app/backend/test/mcp.test.ts | 202 | yes |
| app/backend/test/creds.test.ts | 195 | yes |
| app/backend/test/scripted-sdk.test.ts | 397 | yes |
| app/backend/test/support/fake-query.ts | 113 | yes |
| docs/Agent SDK.md | 689 | yes |

Total 5290 lines (inventory says 689 for the doc; Read shows 689 plus trailing line).

## Functional behavior
- F1: One module (sdk.ts) is the only value import of the Agent SDK; `query` and `listSessions` (+ optional `rename`, `modeSettings`) are injectable as one `Sdk` pair. Evidence: sdk.ts:17, 55, 59. Status: active.
- F2: A session process is one `query()` fed by an async-iterable input queue, so messages pushed before init and during a turn reach the CLI in order. Evidence: sdk.ts:159-184, 256-293. Status: active.
- F3: Start options: partial messages, per-task stop affordance, `bashEditDiffEnabled`, state-events env flag, per-session mark env, sessionId only for a new session or fork, plugin + skillOverrides + Agent() deny rules, preset system prompt with `snapshot:false`, resume/fork, model, validated effort, validated mode (bypass only with allow), allowedTools, in-process MCP servers, title for a new session. Evidence: sdk.ts:199-235. Status: active.
- F4: A Stop hook reads `session_crons` (main turn only) and passes the list to the session. Evidence: sdk.ts:126-131, 211-217. Status: active.
- F5: The CLI is spawned by us (`spawnClaudeCodeProcess`), detached, stderr piped into a 20-line tail; pid reported to the reaper. Evidence: sdk.ts:243-254, 399-404. Status: active.
- F6: Push variants: normal (optionally `priority:'now'` + human origin), bang (`client_composed`), quiet (`shouldQuery:false`). Last 100 texts kept so an interrupt can hand cancelled messages back. Evidence: sdk.ts:298-322. Status: active.
- F7: Interrupt with `cancelQueued` only when init lists `interrupt_cancel_queued_v1`; receipt maps to restored texts/images, bangs, still-queued count. Plain interrupt keeping the queue for f,f. Evidence: sdk.ts:327-341. Status: active.
- F8: Idle end takes the process tree and continues stopped members; close() ends the tree (SIGCONT, SIGTERM leaves first, SDK close, SIGKILL after 3 s via reaper). Evidence: sdk.ts:351-393. Status: active.
- F9: Typed control calls with "no running process" refusal: setModel, setPermissionMode (validated against MODES), setEffort via applyFlagSettings, backgroundTasks(id?), stopTask. Evidence: sdk.ts:446-478. Status: active.
- F10: Plan approval result carries `setMode` back to the pre-plan mode (default `auto`). Evidence: sdk.ts:501-503. Status: active.
- F11: In-process MCP server for agent tools: every tool `always_ask` + `destructiveHint`, `alwaysLoad`. Evidence: sdk.ts:518-524. Status: active.
- F12: Menu: commands and models from a running process or an idle probe (30 s timeout, abortable); HTML unescape; hides `__` names, `workflow-launch-exec`, and bare copies of bundled skills; builds bare-name aliases to the plugin rows. Evidence: sdk.ts:534-629. Status: active.
- F13: MCP control calls from a process or an idle probe (`mcpProbe`); bundled CLI path from the SDK's platform package. Evidence: sdk.ts:633-668. Status: active.
- F14: `skyAuthRefresh` read via `resolveSettings` over user/project/local, last set wins. Evidence: sdk.ts:688-701. Status: active.
- F15: Mode settings per folder (`usual`, `auto`, `bypass`) via `resolveSettings` + `filterEscalatingDefaultMode`; falls back to `{auto,true; bypass,false}`. Evidence: sdk.ts:714-727. Status: active.
- F16: Writer/assessment one-shot: no tools, no MCP, `dontAsk`, hooks disabled, no persistence, one turn; result classified into reply/failure/apiError/hooks. Evidence: sdk.ts:732-772. Status: active.
- F17: Image checks (type, base64 shape, 5 MB each, total cap) and message content builder (`[Image #N]` tags, image order by tag, untagged images last). Evidence: sdk.ts:776-826. Status: active.
- F18: Plugin error filtering from init (`plugin_errors`) by name or path, message scrubbed to 200 chars. Evidence: sdk.ts:485-497. Status: active.
- F19: Agent tools `start_session` and `wake_session`: card wording, transcript step, result text, refusals (empty prompt, unknown caller, gone folder, bad id). Evidence: agent-tools.ts:86-155. Status: active.
- F20: `start_session` waits up to 30 s for the new session's real id (`idOf`), then answers; the transcript reads the id back from the text. Evidence: agent-tools.ts:78-84, 116. Status: active.
- F21: Rules assessment: one comparison of the user's `~/.claude/CLAUDE.md` against bundled rules, one call at a time, verbatim-quote check, max 12 conflicts/12 overlaps/5 effects, decisions keyed by hash of both quotes, decided lines into the append, name clashes without a call, frames to all pages. Evidence: assess.ts:198-407. Status: active.
- F22: MCP panel: rows, actions (login pty, logout, reconnect, enable, disable, cancel), status polling until not pending, idle probe closed after 3 min, scrubbed raw errors, events. Evidence: mcp.ts:120-319. Status: active.
- F23: Credential refresh: one machine-wide command run in a pty, shared by all signed-out sessions, 60 s no-loop guard, 10 min timeout, prefill from `skyAuthRefresh` then repo `bin/cloud-login`, runs from the script's git top level. Evidence: creds.ts:116-284. Status: active.
- F24: Scripted SDK (dev/page checks): plays a JSON script as `query`/`listSessions`/`rename`/`modeSettings`, writes CLI-shaped transcript records, fake MCP, fake terminals probe, fork, clock shifting. Evidence: scripted-sdk.ts:604-657. Status: active (dev only).

## External facts and quirks
- X1: `options.env` replaces the environment; spread `process.env` first. Code sdk.ts:206. Source: typings, tested sdk.test.ts:40.
- X2: State events need `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1` (undocumented). sdk.ts:62, 206. Source: spike (removed).
- X3: `interrupt()` is typed with no argument; `{cancelQueued:true}` works through a cast when init lists `interrupt_cancel_queued_v1`. sdk.ts:35-37, 59, 328-329. Source: live run S2-2.
- X4: With a custom `spawnClaudeCodeProcess` the SDK never calls `Options.stderr`; stderr must be piped by us. sdk.ts:243-254. Source: typings + one check (doc :39).
- X5: SDK's `signal` for the custom spawn aborts only after stdin-EOF grace (~2 s). sdk.ts:245. Source: typings.
- X6: `sessionId` cannot be combined with resume unless fork. sdk.ts:210. Source: typings.
- X7: Approving ExitPlanMode does not restore the earlier mode; `updatedPermissions setMode` needed. sdk.ts:501. Source: live run S3-1.
- X8: A bare skill is hidden by `settings.skillOverrides {name:'off'}`, not by a deny rule (a deny blocks the plugin copy too). Bare agents only via `Agent(name)` deny, still listed. sdk.ts:105-116. Source: live runs PL-2, SO-1.
- X9: Appended system prompt needs the `claude_code` preset and `snapshot:false`, else a resumed session ignores it. sdk.ts:224. Source: PL-2 e.
- X10: Command descriptions come HTML-escaped. sdk.ts:541. Source: capture.
- X11: `workflow-launch-exec` is listed but server-side only. sdk.ts:538. Source: capture; whether it still appears is unverified (doc :262).
- X12: The module's `exports` hide the SDK package.json, so `claudeCodeVersion` reads it beside the entry file. sdk.ts:675. Source: code.
- X13: `claude mcp login` refuses without a TTY; run under `/usr/bin/script -q /dev/null`; stdin must be `/dev/null` for script. mcp.ts:321-331. Source: live run MC-2.
- X14: `reconnectMcpServer` on an `sdk` server throws; reconnect on a disabled one throws. mcp.ts:92. Source: MC-1.
- X15: First `mcpServerStatus()` right after `query()` can be `[]`; read again. mcp.ts:255. Source: MC-1.
- X16: Machine policy drops user MCP servers silently in tests (why MC-1 could not test sign-in). Source: doc :476-477. Unverified for other machines.
- X17: A scheduled-task Stop hook runs also for subagents (`agent_id`); skipped here. sdk.ts:213. Source: typings.
- X18: `shouldQuery:false` messages merge into the next querying message; a process fed only these emits init and no result. sdk.ts:318-322. Source: typings + RR-1.
- X19: `backgroundTasks()` with no id returns true even when nothing moved; with an id returns false when it matched nothing. sdk.ts:464-471. Source: PR-2.
- X20: `skyAuthRefresh` is not run by an SDK-driven CLI for credentials that fail to load (AR-1); we only read it for prefill. sdk.ts:683-701. Whether it runs for an expired SSO token is unverified (doc :662).
- X21: `resolveSettings()` takes no flag settings, so SO-1 read the merge from `supportedCommands`. Source: doc :634.
- X22: macOS `script(1)` sends `^D` when its stdin ends; stripped in `sentence`. mcp.ts:107-110. Source: code.
- X23: A pty child dies when script exits (hangup). mcp.ts:324. Source: MC-2.

## Doc and code inconsistencies
- D1: doc :24 says `title` is "unset (2026-11-25)"; sdk.ts:233 sets `opts.title` for a new session with a title, and session.ts:891 passes one (a chat renamed before its first message). The agent-tools tests (agent-tools.test.ts:92) pin no title for `start_session`. Doc row needs "only a chat renamed before its first message".
- D2: doc :16 and :21 name `SYNOPIA_SESSION` and the `synopia` server as fixed; code takes them from identity (`MARK`, `APP.mcpServer`, sdk.ts:27, agent-tools.ts:20). Doc side changes.
- D3: doc :540 says the assessment prompt holds rules in `<synopia>`; assess.ts:117-136 uses `<${APP.id}>`. Doc side changes.
- D4: doc :454 has two items joined on one line (`...closes (Q6).- The transcript names...`). Doc formatting.
- D5: doc :18 says the identity's `defaultMode` sets permissionMode "for a new session"; sdk.ts has no such logic, it only validates `StartOptions.mode` (sdk.ts:229). The rule lives in session.ts (not audited here). Doc should point to it.
- D6: doc :443 "Nothing in Synopia uses this since open_items was removed"; correct, kept as a fact. No code left (grep `open_items` in the backend sources: none). Consistent.
- D7: doc :3 says tests use `test/support/fake-query.ts`; true (header comment fake-query.ts:1). Consistent.
- D8: doc :38 says the menu and MCP probes keep the SDK's spawn; code: probeMenu/mcpProbe pass no spawn (sdk.ts:616, 655). True.
- D9: doc :249 gives a 10 s process-menu timeout and `menu.ts` RETRY_MS; menu.ts not in scope. unverified; check: grep `PROCESS_TIMEOUT_MS` in menu.ts.
- D10: doc :686 says under the script the refresh runs with `sh -lc` and 1.5 s again-delay; main.ts, not in scope. unverified.
- D11: doc :676 says the scripted turn writes no turn-end record; scripted-sdk.ts has no `stop_hook_summary` writer, and a `crons` step still writes none (scripted-sdk.ts:459-464). True.
- D12: doc :492 says Cancel "has one action"; page-side, not audited.
- D13: doc :3 calls `.ai-notes/app/README.md at tag rearch-base` the source of live runs; unverifiable inside the working tree. unverified; check: `git show rearch-base:.ai-notes/app/README.md`.
- D14: doc :454 "stored in state.json `rules`" and `cards.ts park`: cards.ts not in scope. unverified.

## Assumptions to revalidate
- A1: `QueryLike.interrupt` cast (sdk.ts:59) and `capabilities` list name `interrupt_cancel_queued_v1` (sdk.ts:64). Breaks: interrupt leaves queued messages running; they run as a turn after the abort.
- A2: `session_crons` in the Stop hook input (sdk.ts:126). Older CLI: null, silently no schedule awareness (idle end kills crons).
- A3: `plugin_errors`, `sessionId`, `title`, `skillOverrides` as flag settings, `perTaskStopAffordance`, `bashEditDiffEnabled`, `snapshot`, `alwaysLoad`, `permission_policy` are SDK/CLI behaviors seen on 0.3.330 only. A bump can change any; the tests use fakes, so only live runs catch it.
- A4: Platform package name `@anthropic-ai/claude-agent-sdk-${platform}-${arch}/claude` (sdk.ts:664). Breaks `claude mcp login/logout` and the "claude found" gate in main.ts:169 on a renamed package.
- A5: SDK package.json holds `claudeCodeVersion` next to the entry file (sdk.ts:672-681). Null on failure; only the events' about line suffers.
- A6: `/usr/bin/script` exists and takes `-q /dev/null cmd` (mcp.ts:25, 330). macOS only.
- A7: A real CLI's `spawnClaudeCodeProcess` SpawnedProcess accepts a Node ChildProcess (sdk.ts:243-253).
- A8: Stored assessment decision choice equals `APP.id` (assess.ts:260; store.ts:35, 152). Under `--app Plumie` an old `'synopia'` choice is dropped by `normalize`. Same data dir for both apps would lose decisions.
- A9: `MODES` list equals the SDK's PermissionMode (sdk.ts:706). A new mode is refused by `setPermissionMode` (sdk.ts:455) until added.
- A10: Fixed fixture shape: `m.type==='result'` with `subtype 'success'` and `result` string (sdk.ts:765-769).
- A11: Two apps run the same backend (identity.ts header); every tool text uses `APP.name`, but agent-tools.test.ts:146, 214, 223 hard-code "Synopia" (default identity). Tests break under another default.
- A12: Assessment quotes must be verbatim; the model is asked for "character for character" copies, and a reply whose quotes all fail is a failed call (assess.ts:366). A model that normalizes whitespace makes the feature fail silently (log only, frame `failed:'quotes'`).
- A13: The writer's `disableAllHooks` honored for managed hooks is unverified (doc :533).

## Bugs
- B1 [medium]: `cliSpawner` attaches no `'error'` listener to the child. sdk.ts:245-252. Scenario: `spawn` fails async (ENOENT for a missing bundled CLI, EACCES) -> an `error` event with no listener throws an uncaught exception in the daemon, unless the SDK attaches its own handler (unverified; check: spawn a bad `command` through `cliSpawner` and watch for `uncaughtException`).
- B2 [medium]: `Creds.run` does not guard `this.d.start(...)`. creds.ts:231. Scenario: `start` throws (no shell, pty failure) -> `f.phase` is `'running'` with a `watch` that never stops and `f.run` null; later `signedOut` calls take the "running" branch (creds.ts:133) and nothing can finish; Save is refused as "still running" (creds.ts:149). Stuck until the daemon restarts.
- B3 [low]: `Creds.run` marks phase `running` before `await this.d.runDir(command)` (creds.ts:214-217). If `runDir` throws (it catches its own errors, so only a bad injected dep) the phase sticks. Latent; same stuck state as B2.
- B4 [low]: `cliRunner` kills only with SIGTERM and never escalates. mcp.ts:334-336. Scenario: `claude mcp login` or its `script` wrapper ignores SIGTERM -> the process lingers; `close` never fires, `act()` never returns, the row stays busy and every later action on it is refused ("still busy"). The Cancel button then does nothing.
- B5 [low]: `cliRunner` caps by `stdout.length < OUT_CAP` but appends the whole chunk (mcp.ts:332-333); one large chunk exceeds the cap. Bounded by chunk size (64 KB pipe), no real harm.
- B6 [low]: `cliRunner` does not remove the `exit`/`stdout` listeners on spawn `error`; on spawn error `close` may not fire (Node emits `close` after `error` only when the process started). Scenario: spawn of `/usr/bin/script` fails (not macOS) -> promise never resolves, `act()` hangs, row busy forever (until the 5 min timer: timer is still armed and calls `kill` on a dead process, still no resolve). mcp.ts:331-338. Unverified for Node 22; check: `cliRunner` with `SCRIPT` set to a missing file.
- B7 [low]: `userContent` drops an image whose tag appears at an index already used by another image, but two images with the same `n` both pass the first check; only the first takes the tag position (sdk.ts:818). The second is silently dropped, not reported. Scenario: page sends two images both numbered 1 -> one image lost without an error.
- B8 [low]: `imagesIn` matches by base64 data (sdk.ts:802-803). Two pasted identical images both count as sent when one is (restored images may duplicate). Scenario: identical image pasted twice, one tag deleted -> both reported as carried.
- B9 [low]: `InputQueue.push` after `end()` is dropped silently (sdk.ts:165). `SessionProcess.push` still records `sent` and calls `onPush` (sdk.ts:301-304), so status counts a message as queued that never reaches the CLI. `ending` exists for callers to check; no guard inside `push`. Scenario: push in the tick between `end()` and exit.
- B10 [low]: `parseReply` takes first `{` to last `}` (assess.ts:150). A reply with prose after the JSON that contains `}` fails parse -> failure `reply`, retried only at next daemon start (assess.ts:317, `retry` false except at start).
- B11 [low]: `Assessor.consider` queue replacement for the same scope keeps position but never calls `next()` (assess.ts:315). Harmless when running, since `next` runs at the end of the running call. Noted only because the branch silently returns.
- B12 [low]: `readMenu` rejects with `Error('timeout')` but leaves `supportedCommands()`/`supportedModels()` pending on a running process. No cancel; harmless but repeated timeouts pile pending control requests. sdk.ts:595.
- B13 [low]: `creds.ts:259` `if (!f.sids.size) f.phase = 'idle'` follows `f.phase = 'idle'` (creds.ts:256): dead statement.
- B14 [low]: test hard-codes: agent-tools.test.ts:146, 214, 223 and assess.test.ts:92, 181, 193 depend on the default identity `Synopia`; any rename of the default fails them (not a product bug).
- B15 [low]: `scripted-sdk.ts` `landed()` re-reads and parses the whole transcript file per queued message on every interrupt/result (scripted-sdk.ts:419-423, 480). Dev-only; see I3.

## Dead code, leftovers, stale comments
- L1: sdk.ts:520-522 `ToolDef.run` casts `args as Record<string, unknown>`; fine, not dead.
- L2: `isOurs` exported (agent-tools.ts:194) with no caller outside the file (grep: none in app/backend/src or dev). Dead export. Check: `grep -rn isOurs app/backend`.
- L3: `MAX_OVERLAPS`, `MAX_EFFECTS`, `MAX_MERGED`, `MAX_FILE` exported (assess.ts:39-43); only `MAX_CONFLICTS` is imported by a test (assess.test.ts:11). Exports could be file-private.
- L4: `Kind` type exported from assess.ts:46 (`'user'` only), a single-valued union kept for "other files later"; `Source.kind`, `Named.kind` carry it through the frame. Leftover of the removed project-file comparison (2026-12-01).
- L5: `assess.ts` `this.sources()` returns one-element array (assess.ts:373-375) after the project files were dropped; `current()`, `frame()` loop over it. Leftover.
- L6: `HarnessFrame.files/conflicts/overlaps` carry `kind`/`name` per row; same leftover as L4.
- L7: `Assessor.start()` comment "Daemon start: your CLAUDE.md, retried if its last call failed." fine.
- L8: `Assessor.viewed` and `folderStarted` are `async` but contain no await (assess.ts:226, 233). Harmless; leftover.
- L9: sdk.ts:98 `mark` doc says `SYNOPIA_SESSION`; env name now `<env>SESSION` from identity (identity.ts header). Stale comment.
- L10: sdk.ts:239-241 comment names "dev.sh's terminal"; fine.
- L11: sdk.ts:707-711 comment; fine.
- L12: sdk.ts:12-14 header: "`creds.ts`'s first guess at the machine's refresh command (2026-12-03)" fine.
- L13: sdk.ts:435-436 `menuSource` casts; fine.
- L14: `QueryLike.setModel` comment at sdk.ts:444-445 says "and the effort (null: the model's default), through the typed setModel and applyFlagSettings"; the effort part is `setEffort` (sdk.ts:459). Comment attaches to the wrong method. Stale.
- L15: sdk.ts:190-198 `buildOptions` comment ends "`spawn`: the process's start (cliSpawner)". The parameter is named `spawnCli`, not `spawn`. Stale.
- L16: scripted-sdk.ts `ScriptedSession.setModel()`/`applyFlagSettings()` accept and ignore their args (scripted-sdk.ts:323, 330). Intended no-ops.
- L17: scripted-sdk.ts:239 `Turn` type fine.
- L18: scripted-sdk.ts:603 `ScriptTarget` fine.
- L19: scripted-sdk.ts:560 `probe` unused loop var `_` fine.
- L20: doc "Live run TL-2" (doc :433-443) describes the removed `open_items` tool; kept as fact. `/tmp/synopia-tl2` path mentioned. Leftover but flagged as intentional.
- L21: doc :3 "SDK spike (2026-11-23; since removed from the repo)" and many "(removed from the repo)" source notes: unreproducible sources.
- L22: sdk.test.ts:3 header and sdk.test.ts:239 "(from content.test.ts)": content.test.ts no longer exists; merged. Stale pointer.
- L23: `fake-query.ts:36` `controls` comment lists "setModel, applyFlagSettings, backgroundTasks" but setPermissionMode is also recorded (fake-query.ts:100). Stale comment.
- L24: fake-query.ts has no `stopTask`, `mcp*` controls; tests for those use their own fakes (mcp.test.ts:13-21). OK.
- L25: `creds.ts:1-20` header embeds a user quote and a long dated history. Leftover narrative; move to doc.
- L26: `scripted-sdk.ts:24-27` header says "a take-over's signal only logs" fine.
- L27: assess.ts:131 `TAGS` regex built at load from `APP.id`; `identity.ts` read at import via process.argv. Fine.
- L28: sdk.ts exports `export { MAX_IMAGE_BYTES, MAX_TOTAL_IMAGE_BYTES, IMAGE_TYPES }` (sdk.ts:779) re-exports from the page's protocol.js; check whether any importer uses it from sdk.ts instead of protocol.js. unverified; check: `grep -rn "MAX_IMAGE_BYTES" app/backend/src`.

## Improvement areas
- I1: Assessor reads files synchronously on each page view. `viewed()` -> `read()` -> `userSource` (stat, read up to 64 KB, SHA-256, `holdsRules` substring) + `clashesOf` (for every bundled skill and agent, two bases: `readSmall` x up to 3, `realpathSync` x up to 5, plus `isProtected`). assess.ts:226-235, 298-301, 88-111. Each runs on the event loop each time the user views a session with a folder (router.ts:183) and each time a process starts (main.ts:155). Cost: tens of sync fs calls per view; grows with skills count. Severity medium-low. Fix: cache by mtime or read lazily; or run when the bundle/CLAUDE.md watch fires.
- I2: `Assessor.folders` Map (assess.ts:205) gains one entry per distinct cwd viewed and never loses one; `broadcastAll()` (assess.ts:403-406) rebuilds and sends one frame per folder to every page on every state change (start, finish, decide, rules change). Unbounded by session folders seen in the daemon's life; O(folders x pages) frames per change. Severity low-medium. Fix: prune folders with no open session; send only the changed folder, or one merged frame.
- I3: `ScriptedSession.landed()` calls `records(fileOf(...))`, reading and JSON-parsing the whole transcript, per queued message, in `interrupt`, `backgroundTasks`, and on each `result` step (scripted-sdk.ts:293, 346, 419-423, 480). O(queued x file size). Dev/test only; fine for fixtures; noted for page-check speed.
- I4: `sessionInfo()` (scripted-sdk.ts:846-861) parses the whole transcript once per `listSessions()` and scans `recs.find(...cwd)` twice; `fixtureSessions()` re-reads directories each call and `out.some()` makes it quadratic in file count. Dev only.
- I5: Creds streaming: every pty chunk calls `screenText(raw)` over up to 64 KB (`raw` capped at 4 x 16 KB, creds.ts:237) and publishes a full frame (up to 16 KB) to every page (creds.ts:238-239). A chatty login (progress bar) gives per-chunk 16 KB frames. Severity low (short-lived, user-driven). Fix: coalesce publishes to one per ~100 ms; the terminal already gets the raw stream (`term?.push`).
- I6: `Mcp.refresh` publishes a full frame each settle step (up to 20 x 0.5 s), per panel, to every page (mcp.ts:244-262). Bounded (10 s). Low.
- I7: Idle probes. `mcpProbe` and `probeMenu` each start a full Claude Code CLI (~250 MB per doc :666, 5.6 s per doc :249) that runs the folder's SessionStart hooks. The MCP probe lives 3 min after the last ask (mcp.ts:21, 226) per panel; one per session panel, so N panels in N folders = N extra CLIs. Memory severity medium when many chats open /mcp. Fix: share one probe per folder, or close at once after the read when the panel has no pending server.
- I8: `SessionProcess` per session holds `sent` (100) and `bangSent` (100) maps, stderr tail (20 lines) and `partial` string: bounded. `partial` has no length cap: a CLI writing a huge stderr line without a newline grows `partial` unbounded until a newline (sdk.ts:261, 399-401). Low; cap it.
- I9: `InputQueue.buf` is unbounded if the CLI stops reading (sdk.ts:160); each push holds the content (image base64 up to ~5 MB each, total cap `MAX_TOTAL_IMAGE_BYTES`). A hung CLI plus a user who keeps sending grows memory. Low; a hung process is ended by the idle end/close.
- I10: `userContent` is O(n^2) in image count (`[...at.values()].includes` per image, sdk.ts:818), n tiny. Negligible.
- I11: `imageError` runs the base64 regex over the full string before comparing size (sdk.ts:788-789): a multi-hundred-MB payload is scanned before rejection; the WebSocket frame limit (server.ts, not audited) bounds it. Check order: size first (`data.length * 3/4`) is cheaper. Low.
- I12: `toCommands`/`aliasesOf` are linear; fine. `readMenu` allocates two promises per call; fine.
- I13: `skyAuthRefreshOf` and `modeSettingsOf` each call `resolveSettings` (file reads of user, project, local, managed settings) with no cache. `modeSettings` is called per session start and per `setModeSettings` refresh (session.ts:1227); `skyAuthRefreshOf` per sign-out expiry. Low frequency. Medium only if called per view; callers not audited. unverified; check: `grep -n "modeSettings" app/backend/src/session.ts`.
- I14: `claudeCodeVersion()` reads and parses SDK package.json on every call (sdk.ts:672-681). Caller `main.ts:167` calls it on each `about()`. Cache once. Low.
- I15: `bundledCli()` calls `createRequire(...).resolve` on every call (sdk.ts:662); called per `cliRunner` run and in main.ts. Low.
- I16: Two copies of the same `readSmall`-style bounded read: assess.ts:67 vs `limit`-style helpers elsewhere; not audited.
- I17: `sdk.ts` is 826 lines mixing seven concerns (process, menu, probes, mcp control, settings readers, writer call, image content). Split by concern for the rearchitecture; the header already lists them.
- I18: `agent-tools.ts` `toolServer` stores each server's defs in a module `WeakMap` only for the scripted SDK (agent-tools.ts:172-178). Test-only code in the production module; could move behind an injectable.
- I19: Three modules now hold the knowledge "the card says X": `agent-tools.ts` words cards, transcript steps and results for both cards.ts and transcript.ts. Good; one owner. No change.
- I20: `Creds` has one global `g` state object but is typed per-sessions; the older per-folder design left `Refresh.root` and `prefill` as mutable fields the frame reads; `frame()` recomputes `this.d.command()` per publish. Fine.

## Performance, memory and repeated work (summary table)
| Where | What | Bound | Severity |
|---|---|---|---|
| assess.ts:226-235, 298-301 | sync file reads + sha + realpaths per page view and per process start | none (per call) | medium-low |
| assess.ts:205, 403-406 | `folders` Map never pruned; frame per folder to every page per change | grows with distinct cwds | low-medium |
| sdk.ts:651-658, mcp.ts:226 | one idle CLI per MCP panel, alive 3 min after last ask | one per panel | medium (memory ~250 MB each) |
| sdk.ts:611-629 | idle CLI per menu probe, 30 s max, runs SessionStart hooks | closed after read | low |
| sdk.ts:399-401 | stderr `partial` has no cap | one line | low |
| sdk.ts:160 | `InputQueue.buf` unbounded when CLI stalls | message count | low |
| sdk.ts:672-681 | package.json read + parse per call | per about() | low |
| sdk.ts:688-727 | `resolveSettings` per call, no cache | per start / expiry | low (callers unverified) |
| creds.ts:234-240 | full 16 KB frame per pty chunk to all pages | run length | low |
| mcp.ts:244-262 | frame per settle step | 20 x 0.5 s | low |
| scripted-sdk.ts:419-423, 846-861 | whole-file parse per queued message / list | fixture sized | dev only |
| sdk.ts:302, 313 | `sent` and `bangSent` capped at 100 | bounded | none |
| sdk.ts:403 | stderr lines capped at 20 | bounded | none |
| mcp.ts:24, 332-333 | CLI output capped at 64 KB (chunk overshoot) | bounded | none |
| creds.ts:237 | `raw` capped at 64 KB | bounded | none |

## "Synopia" mentions (predecessor name, to remove) and proposed names
Identity already exists: `APP.name`/`APP.id`/`APP.env`/`APP.mcpServer` (identity.ts); new name for code comments = "Plumie" (or "the app" in generic comments); for env prefix `PLUMIE_` via `APP.env`; for the in-process server `plumie` via `APP.mcpServer`.

Source and dev files (every mention):
- sdk.ts:2 "option Synopia passes" -> "option the app passes".
- sdk.ts:10 "Synopia's in-process tool server" -> "the app's in-process tool server".
- sdk.ts:32 "that Synopia uses" -> "that the app uses".
- sdk.ts:85 "Synopia's tools for agents" -> "the app's tools for agents".
- sdk.ts:96 "SYNOPIA_SESSION" -> `${APP.env}SESSION` (value from identity; comment should say "the session mark, detached.ts MARK").
- sdk.ts:109 "(Synopia lists no agents)" -> "(the app lists no agents)".
- sdk.ts:190 doc heading "Options Synopia passes" -> new heading in docs/Agent SDK.md ("Options the app passes").
- sdk.ts:198 "so Synopia knows its pid" -> "so the app knows its pid".
- sdk.ts:237 "Synopia starts the CLI" -> doc heading rename, "The app starts the CLI".
- sdk.ts:505 section banner "Synopia's tools for agents" -> "The app's tools for agents".
- sdk.ts:514 heading ref "Synopia's tools for agents" -> doc heading rename.
- sdk.ts:517 "in Synopia's place" -> "in the app's place".
- sdk.ts:536 "a session Synopia drives" -> "a session the app drives".
- agent-tools.ts:1 "Synopia's tools for agents (R3.15...)" -> "The app's tools for agents".
- agent-tools.ts:2 "Every session Synopia runs gets ... named `synopia`" -> "every session the app runs gets ... named after the app (`APP.mcpServer`)".
- agent-tools.ts:4 `mcp__synopia__<name>` -> `mcp__<APP.mcpServer>__<name>`; also the heading ref.
- agent-tools.ts:27 "The session Synopia runs with this id" -> "The session the app runs with this id".
- mcp.ts:1 "a session Synopia runs" -> "a session the app runs".
- creds.ts:6 "Synopia runs it once" -> "the app runs it once".
- scripted-sdk.ts:25 "isn't Synopia's" -> "isn't the app's".
- scripted-sdk.ts:56 "one of Synopia's own tools" -> "one of the app's own tools".
- scripted-sdk.ts:58 heading ref "Synopia's tools for agents" -> doc heading rename.
- scripted-sdk.ts:76 "ago Synopia's last process" -> "ago the app's last process".
- scripted-sdk.ts:254 "Synopia's tools for agents" -> "the app's tools for agents".
- scripted-sdk.ts:536 "A tool call of Synopia's own" -> "A tool call of the app's own".
- assess.ts: none. (Uses `APP.name`/`APP.id`.) The 'synopia' literal appears only in tests.
- Runtime strings: none hard-coded in these source files; all use `APP.name`. Default is `DEFAULT_APP = 'Synopia'` in identity.ts:22 (outside this aspect): changing the default to Plumie changes every user-facing string and the stored decision choice (A8).

Test files (line numbers):
- agent-tools.test.ts: 1, 30 (temp dir prefix `synopia-tools-`), 71, 75, 76, 77 (server key `synopia`), 131, 146 ("isn't one Synopia runs"), 214 ("Synopia has no open chat"), 223 ("closed in Synopia"). Proposed: use `APP.name`/`APP.mcpServer` in assertions, "the app" in titles, `plumie-tools-` prefix.
- assess.test.ts: 92 (`<synopia>` tag), 181 ("Synopia couldn't read that choice"), 193 (`decide(key, 'synopia')`), 226 (`'synopia'` choice in normalize input). Use `APP.id`/`APP.name`.
- creds.test.ts: 135, 159, 183 (temp prefixes `synopia-creds-`, `synopia-pty-`) -> `plumie-*`.
- mcp.test.ts: 24 (server named `synopia`), 58, 103 -> `APP.mcpServer`.
- scripted-sdk.test.ts: 31 (temp prefix), 59, 89 (message text "Synopia's own processes"), 263 (title), 301-302 (`mcp__synopia__start_session`), 340, 356 (temp prefixes). Use `fullName('start_session')` from agent-tools.ts.
- sdk.test.ts: 101 ("docs/Agent SDK.md, "Synopia starts the CLI""): heading ref follows doc rename.
- fake-query.ts: none.
- Fixture names with `synopia` in the repo path (e.g. `/tmp/synopia-*` in doc) are scratch names, not code.

Docs/Agent SDK.md: 68 lines mention Synopia (3, 7, 16, 18, 21, 23, 35, 37, 39, 43, 66, 75, 84, 94, 106, 145, 152, 161, 162, 178, 179, 186, 262, 306, 319, 365, 370, 390, 395, 397, 401, 403, 405, 413, 418, 422, 429, 435, 443, 447, 449, 451, 454, 460, 466, 471, 484, 485, 488, 515, 516, 540, 553, 561, 589, 592, 598, 609, 613, 617, 630, 634, 643, 647, 655, 659, 662, 683). Proposed: "the app" in prose, `APP.name` where the text is about the identity, `/tmp/plumie-*` for scratch paths, headings "Options the app passes", "The app starts the CLI", "The app's tools for agents", `<plumie>` tag in the assessment section (line 540), `PLUMIE_SESSION` (line 16). Lines 18 and 145 already mix both names ("Plumie decision 54", "Synopia unset"): the doc is half-migrated.

## Model names
- N1: sdk.ts and others use aliases only (`'sonnet'` assess.ts:12, 347; `'haiku'`, `'opus'` in tests). No full model ids in these files (grep: none). Whether the repo rules forbid aliases is unverified; check: AGENTS.md has no model rule (read), the global rules were not searched.

## Interfaces
- Exposes (sdk.ts): `realSdk`, types `Sdk`, `QueryFn`, `QueryLike`, `ListFn`, `RenameFn`, `StartOptions`, `Plugin`, `ProcessEvents`, `Returned`, `InterruptResult`, `MenuSource`, `FolderMenu`, `MenuCommand`, `MenuModel`, `McpControl`, `ModeSettings`, `OneShot`, `Image`, `Content`, `ToolDef`, `ToolResult`; classes `SessionProcess`, `InputQueue`; functions `buildOptions`, `cliSpawner`, `cronsOf`, `pluginErrorsOf`, `planApproval`, `toolServer`, `toCommands`, `toModels`, `menuOf`, `aliasesOf`, `readMenu`, `probeMenu`, `mcpProbe`, `mcpControlOf`, `bundledCli`, `claudeCodeVersion`, `skyAuthRefreshOf`, `modeSettingsOf`, `writerOptions`, `oneShot`, `imageError`, `imagesIn`, `userContent`, `userMessage`, `unescapeHtml`; constants `STATE_FLAG`, `STDERR_LINES`, `CANCEL_QUEUED`, `EFFORTS`, `MODES`, `NO_MODE_SETTINGS`, `PROBE_TIMEOUT_MS`, `MAX_IMAGE_BYTES`, `MAX_TOTAL_IMAGE_BYTES`, `IMAGE_TYPES`.
- Exposes (agent-tools.ts): `toolServer(host, caller)`, `defs`, `callServed` (scripted SDK only), `cardOf`, `stepOf`, `sessionOf`, `fullName`, `SERVER`, `startedText`, `startedFrom`, `wokeText`, `firstWords`, `firstLine`, `ID_WAIT_MS`, `Host`, `CardText`, `isOurs` (no caller).
- Exposes (assess.ts): `Assessor` (`start`, `folderStarted`, `viewed`, `decide`, `decidedLines`, `rulesChanged`, `frame`, `settled`, `stop`), `parseReply`, `buildPrompt`, `clashesOf`, `userSource`, `conflictKey`, `SYSTEM_PROMPT`, `HarnessFrame`.
- Exposes (mcp.ts): `Mcp` (`list`, `act`, `cancel`, `forget`, `stop`, `frame`), `cliRunner`, `rowOf`, `kindOf`, `scrub`, `sentence` (also used by creds.ts:30), constants and types.
- Exposes (creds.ts): `Creds` (`signedOut`, `save`, `cancel`, `forget`, `frames`, `stop`), `guessCommand`, `runFolder`, `scriptOf`, `gitTop`, `screenText`, `CredsFrame`.
- Exposes (dev/scripted-sdk.ts): `openScripted`, `Scripted` (`sdk`, `probe`, `end`, `mcpRunner`, `pretendFolder`, `clock`, `attach`, `whenPlayed`, `fileOf`, `append`), `seedState`, `loadScript`, `ScriptClock`, `fixtureSessions`.
- Consumes: `reap.ts` (`Reaper`: own, disown, take, end, continueStopped, track), `detached.ts` (`MARK`), `web/js/protocol.js` (image caps), `identity.ts` (`APP`), `bundle.ts` (`Bundle`, `holdsRules`), `store.ts` (`Store`, `CHOICES`, state `harness`, `settings.assessModel`), `folders.ts` (`isProtected`), `writer.ts` (`limit`, `MAX_TITLE`), `log.ts`, `pty.ts` (`PtyStart`, `PtyRun`, `InputWatch`, `plainText`), `runs.ts` (`cardAt`), `terms.ts` (`Terms`), `status.ts` (`Timer`, scripted only), `cli-terminals.ts` (`Probe`, `EndDeps`, scripted only), node `child_process`, `fs`, `crypto`, `module`, `zod`, the Agent SDK. Callers: session.ts (`SessionProcess`, `MODES`, images), sessions.ts (agent-tools Host), router.ts (mcp target), main.ts (`realSdk`, `mcpProbe`, `skyAuthRefreshOf`, `bundledCli`, `claudeCodeVersion`, `Creds`, `Assessor`), menu.ts, writer.ts (`oneShot`, `writerOptions`), cards.ts and transcript.ts (agent-tools wording).
- Concurrency: single Node main thread. `SessionProcess.read()` is one detached async loop per process; the CLI is a child process in its own process group (`detached:true`). Assessor runs one call at a time through a queue (`running`), abortable. Mcp serializes per server via `busy`, per panel via `seq`. Creds is one global state object, one pty run at a time. Scripted SDK serializes every step across all sessions through `lock` (`atomically`). All timers use `setTimeout` (`unref` on probe idle). No worker threads.

## Open questions for the user
- Q1: Rename target. Replace "Synopia" by "Plumie" in comments and docs of these files, or by neutral "the app" (the backend runs both apps via `--app`)? Recommendation: "the app" in backend code and docs, `APP.*` in strings; "Plumie" only in Plumie-specific decision references.
- Q2: Change `DEFAULT_APP` in identity.ts from `Synopia` to `Plumie`? It changes the stored assessment choice id (`synopia` -> `plumie`) and the in-process server name (`mcp__synopia__*`) for existing state and transcripts. Recommendation: yes, with a one-time migration of `harness.decisions[*].choice` and a transcript reader accepting both server names (`stepOf`/`sessionOf` match on `fullName`).
- Q3: Is `isOurs` kept for an API reason or removed (no caller)? Recommendation: remove.
- Q4: Should the MCP idle probe be shared per folder or closed right after a quiet read (I7)? Recommendation: close after the read when no server is `pending`.
- Q5: Should failed assessments retry on a timer (B10) instead of waiting for the next daemon start? Recommendation: retry once on the next process start of that folder (already `consider(..., false)` skips failed); decide product intent.
- Q6: Are aliases like `'sonnet'`/`'haiku'` allowed by the repo model-name rules (N1)? Recommendation: yes for settings values, since the CLI resolves them.
