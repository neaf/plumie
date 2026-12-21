# Audit: backend-session

Commit 753aadc, branch rearch/2026-12-21. Read-only audit. Nothing was run.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/backend/src/session.ts | 1738 | yes |
| app/backend/src/sessions.ts | 600 | yes |
| app/backend/src/writer.ts | 312 | yes |
| app/backend/src/cards.ts | 314 | yes |
| app/backend/test/cards.test.ts | 217 | yes |
| app/backend/test/chats.test.ts | 166 | yes |
| app/backend/test/send-now.test.ts | 182 | yes |
| app/backend/test/session.test.ts | 493 | yes |
| app/backend/test/sessions.test.ts | 1549 | yes |
| app/backend/test/writer.test.ts | 457 | yes |

Total 6028 lines. Cross-checked outside the assigned files (grep only, to settle claims): bang.ts, cli-terminals.ts, store.ts, sdk.ts.

## Functional behavior
- F1: One `Session` is a state machine over at most one SDK process. Phases: idle, starting, running, ending, yielded, takingOver. Evidence: session.ts:1-10, 96, 201-273. Status: active.
- F2: Every message to the process goes through `input()`. While starting or ending, messages queue for the next process. Evidence: session.ts:427-451. Status: active.
- F3: Messages sent while a permission/question/plan card waits are held. They go when the last card is answered, or return to the page's box on interrupt or process end. Evidence: session.ts:409-424, 469-494; cards.ts:168. Status: active.
- F4: A message sent during a turn shows as a queued band (outbox) until its prompt lands in the transcript. Match by uuid or by text with 2 s clock slack. Unlanded entries drop 5 s after the turn stops. Evidence: session.ts:1535-1586, 1673-1680. Status: active.
- F5: Pasted images are validated (`imageError`), travel with the prompt, and are served for queued messages as `queued:<id>:<n>`. Evidence: session.ts:395-399, 1546-1550. Status: active.
- F6: Bash mode (`!cmd`). One foreground run per chat, any number sent to the background. Output streams to the page. At the end the command and output go to Claude as a turn. A run you typed into goes as one line of no-turn context. Last 10 runs kept for the panel. Evidence: session.ts:542-661, 1588-1611. Status: active.
- F7: Send-to-background of a running `!` run. Evidence: session.ts:591-601. Status: active.
- F8: Folder handling. A placeholder chat has no folder, an existing folder, or a "new folder inside X" made at first message. A missing folder shows a gone line and refuses sends. Evidence: session.ts:667-688, 784-803; sessions.ts:258-309. Status: active.
- F9: A gone folder continues as a fork in another folder. A live folder changes through `/cd` (end the idle process, then fork). Evidence: session.ts:724-770; sessions.ts:360-373. Status: active.
- F10: Rename. A placeholder keeps the title for its first process. Otherwise `sdk.rename` appends a custom-title. Refused while a terminal holds the chat. Evidence: session.ts:697-717. Status: active.
- F11: Process start. Terminal check (recheck, then async `confirm`), harness plugin and append per start, model and mode resolution, session rules as allowedTools, fresh id for new chats and forks. Evidence: session.ts:784-894. Status: active.
- F12: Process exit. Failure toast with the stderr tail. Stored end time so background work reads as stopped. Queued messages start the next process. Pending move or wake runs. Evidence: session.ts:896-937, 1008-1021. Status: active.
- F13: Idle end. 30 min in view, 10 min away, 2 min under pressure. Peer chats only end under forced pressure. Scheduled tasks, working, waiting and settling hold the process. Evidence: session.ts:39-51, 1059-1094. Status: active.
- F14: Peer chats (cross-session messaging). A peer chat is kept in state.json `peers`. Wake starts a process with no message. A handover restarts the peer chats one at a time, 5 s apart. Evidence: session.ts:52-58, 321-356; sessions.ts:84-86, 125-157, 436-442. Status: active.
- F15: Terminal take-over. A terminal's Claude Code makes the chat read-only (yielded). A message waits in the box and takes it back once the terminal is idle, by ending the CLI. Evidence: session.ts:1329-1471. Status: active.
- F16: Controls. Interrupt (with restore of cancelled queued messages), `setModel` with effort, `setMode` with the plan "mode before", background (b,b), stopTask, send-now (f,f). Evidence: session.ts:1113-1319. Status: active.
- F17: Send-now route table (send, now, background, wait, interrupt, none). Never `now` while anything is queued. Waits up to 8 s for a step's task_started. Evidence: session.ts:99-124, 1280-1319. Status: active.
- F18: Message dispatch from the SDK stream. init (rekey, mode), session_state_changed, status, task_notification, task_started, background_tasks_changed, tool_progress, commands_changed, conversation_reset, stream_event, result. Evidence: session.ts:953-1006. Status: active.
- F19: Stream preview of text deltas, throttled to one push per 50 ms, cleared when the JSONL record lands or at result. Evidence: session.ts:1513-1529, 1684-1738. Status: active.
- F20: Credential refresh resumes the last failed turn once with a fixed text. Never twice in a row. Not when anything is queued. Evidence: session.ts:383-390. Status: active.
- F21: Cards. canUseTool is parked per request in arrival order. The answer becomes a PermissionResult. "Always allow" and "this session" rules are stored per session in state.json `rules`, passed back as allowedTools, and dropped at close. Answer labels and plans are capped. Evidence: cards.ts:60-170, 252-292. Status: active.
- F22: Own tools (Plumie MCP tools) always ask. Their "Always allow" is a session rule on the tool name. Evidence: cards.ts:76-82. Status: active.
- F23: `Sessions` owns the open list, placeholders, aliases (old id to current id), drafts (placeholders with a folder), rekey of the whole record on init, reset or fork, close, and stop with handover. Evidence: sessions.ts:92-594. Status: active.
- F24: Open-list search over all past sessions: matcher ranking, id-prefix search (8+ chars), top 50, totals. Evidence: sessions.ts:325-349. Status: active.
- F25: Tool host for agents (caller, new session, wake, place under, started, idOf, tilde). Evidence: sessions.ts:467-504. Status: active.
- F26: Writer. After a turn, background work end or card change (debounce 20 s), and once at open with no stored text, a one-shot `query()` writes title, Now line and `waiting`. One call at a time. Per-session spacing 2 min. Paused under forced memory pressure. Evidence: writer.ts:144-312. Status: active.
- F27: Writer reply parsing and limits (title 60, now 90, history 50). Prompt quoting with tag neutralising. 12k character cap. Evidence: writer.ts:67-142. Status: active.
- F28: `startIdle` for the scripted SDK (tests/dev). Evidence: session.ts:777-780. Status: experimental (dev/test only; called from app/backend/dev/scripted-sdk.ts:787).

## External facts and quirks
- X1: The SDK-driven CLI writes no turn end to the transcript without a Stop hook, so "Worked for" comes from the `result` message. Source: code, session.ts:994-996 (docs/Claude Code transcripts.md#turn-ends). Code location: `transcripts.sdkResult`.
- X2: A subagent's shell/monitor file has no task id under the SDK, so `task_started` supplies it. Source: code, session.ts:974-976.
- X3: The CLI writes a task notification to the JSONL only when a turn runs, so between turns the SDK `task_notification` is the only end signal. Source: code, session.ts:969-973.
- X4: A message sent during a turn lands as a `queued_command` record with its own uuid. The transcript cuts a long one and appends `\n\n[cut: message continues]`. Source: code, session.ts:1558-1561, 1678.
- X5: `renameSession` appends the custom-title. A running process keeps its old name in memory and never writes it back. `claude --resume` and `listSessions` read the file. Source: code, session.ts:690-696.
- X6: Send-now (Ctrl+Enter) needs three routes. `priority:'now'` is only safe with nothing queued. `backgroundTasks(id)` moves steps. A plain interrupt keeps the queue. A just-started step registers its task 2 to 5 s late. Source: code, session.ts:99-124; live runs PR-1, PR-2 per comment; `unverified` here.
- X7: Interrupt cancels queued messages only with capability `interrupt_cancel_queued_v1`. Without it queued messages still run and a toast says so. Source: code, session.ts:1133-1136; send-now.test.ts; sessions.test.ts:634-663.
- X8: The SDK has no `/cd`. A folder change is a fork (resume + forkSession in the new folder). The fork's system/init brings the new id. Source: code, session.ts:746-748, 724-744.
- X9: A subagent's `senderTaskId` is set only on its in-process messages. A peer message has `origin.kind==='peer'` with none. Source: code, session.ts:52-58 (sdk.d.ts SDKMessageOrigin per comment).
- X10: ListAgents lists a session by the pid file `name`, written by the CLI after start. Source: code, session.ts:157-158; sessions.ts:168-181.
- X11: The CLI suggests a path and its `/private` realpath as two addRules entries. Source: code, cards.ts:205-206.
- X12: Own MCP tools always ask and the CLI suggests no rule for them. Source: code, cards.ts:76-77.
- X13: A subagent stop or tool cancel aborts the canUseTool signal without an answer. Held messages must still go. Source: code, cards.ts:52-53; sessions.test.ts:1129-1155.
- X14: A writer call starts a whole CLI process (about 300 MB plus SessionStart hooks). `disableAllHooks` still lets managed hooks run. Source: code, writer.ts:18-20, 284; sessions.ts:84-85.
- X15: Kernel memory "warning" lasted 2 to 6 hours a day, so only the "forced" level pauses the writer. Source: code, writer.ts:203-204.
- X16: A background subagent's end owes a turn for its report. Exiting before it runs loses the report ("settling"). Source: code, sessions.ts:223-226; sessions.test.ts:765-809 (live run HG-1 per comment).
- X17: The Stop hook gives `session_crons`. Scheduled tasks fire only while a process runs, so the idle end waits. Source: code, session.ts:1042-1057; session.test.ts:151-181.
- X18: `conversation_reset` and a fork's init change the session id. Source: code, session.ts:959, 987-989.
- X19: The env flag `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS` (STATE_FLAG) is set on every process. Source: test, sessions.test.ts:74; sdk.ts:62.
- X20: Persisted names that carry the old product name and live outside this repo's code: env `SYNOPIA_SESSION` (sdk.ts:96, tests sessions.test.ts:201, 221), context tag `<synopia-moved ...>` (sessions.test.ts:1510, 1547), MCP tool name prefix `mcp__synopia__` (sessions.test.ts:1316). Source: test and code. Old transcripts and state.json `rules` already hold them. See Synopia names below.

## Doc and code inconsistencies
- D1: sessions.ts:333 cites "section 10's order" and session.ts:1 cites `FR-SES-09..14`, `FR-BOX-03`, `FR-KEY-04/05`. I did not open the docs to check them. Status: unverified. Check: grep these ids in docs/functional-requirements.md.
- D2: session.ts:755 (`moveRefusal`) says it refuses "while Claude or your `!` command works". The code tests `this.bang?.running`, but `Bang` has no `running` member (`run.running` does, bang.ts:63-64, 77). The foreground `!` check never fires. Code side changes (use `this.bang?.run.running`).
- D3: session.ts:79-80 says an unlanded queued message drops "this long after the turn stopped running". Code uses `Date.now() - this.status.at` (session.ts:1581). `status.at` is on the injected clock. Mixed clocks. Code side changes (use `d.now()`).
- D4: session.ts:240 says `bangs` keeps "the last BANGS_KEPT". Code (session.ts:570-571) also keeps every running one, as its own comment at 569 says. The field comment is incomplete. Doc side.
- D6: cards.ts:5-6 and sessions.ts:411-419 agree that rules go at close. `Sessions.stop` keeps them on purpose. Header does not say so. Doc side, low.

## Assumptions to revalidate
- A1: `terminals.confirm` never rejects (cli-terminals.ts:140-160 says so). `start()` uses `void confirm.then(...)` with no catch (session.ts:814). A rejecting fake or a new source leaves the chat stuck in `starting` plus an unhandled rejection.
- A2: Session ids from `init` that differ from the current id always mean a fork or a new chat (session.ts:959). `conversation_reset` has no `!== this.id` guard (session.ts:987).
- A3: The idle timer's `unref` and the 50 ms stream timer run on the one Node event loop. All state mutation is single-threaded. Nothing guards re-entrancy between `await`s (`interrupt`, `setModel`, `sendNow`, `runTakeover`).
- A4: `Bang.onDone` fires once and only after kill. After `stop()` it still reaches `shareBang` (see B2).
- A5: `Date.now` and `d.now` are the same clock (outbox, session.ts:1538, 1581). False under the scripted SDK.
- A6: `listSessions()` is cheap enough to call on each search keystroke (sessions.ts:326, 314, 380). It reads every session file's head.
- A7: One writer CLI call takes about 300 MB and runs alone. Peak memory is one call at a time. Spacing is per session only (writer.ts:21).
- A8: 50 ms stream throttle is fast enough for the page and cheap enough for the socket (session.ts:63). Each push resends the whole preview text.
- A9: The page `uuid` is unique. `send` dedups the outbox by it (session.ts:1536).
- A10: state.json can hold one `written` entry per session ever opened. No pruning for closed chats (writer.ts:26 caps only per-entry history).

## Bugs
- B1 [medium]: A killed `!` run starts a new process after `stop()`. `Session.stop()` (session.ts:1642-1656) sets `closed` but keeps `this.bang` and `bgBangs`. A run's `onDone` (session.ts:556-565) then calls `shareBang`/`noteBang`. `start()` (session.ts:784-816) has no `closed` check. Scenario: Stop All Work (backend stays up) while `!sleep 100` runs -> the kill ends the run -> `shareBang` finds state `idle` -> `launch()` spawns a new CLI, or the chat sits in `starting` when a terminal source exists. `close()` is safe: it nulls `this.bang` and clears `bgBangs`. Fix side: `start()` refuses when `closed`, and `stop()` clears the bang fields. Unverified: whether the backend exits right after `Sessions.stop` in a quit (main.ts not in scope). Check: main.ts caller of `sessions.stop`.
- B2 [medium]: `moveRefusal` (session.ts:755) never sees a running foreground `!` run (see D2). Scenario: `!sleep 60` in a chat with no process, then Change folder -> `continueIn` forks into the new folder while the run goes on in the old one. Its end then shares output to the fork (`shareBang`, session.ts:622-633). Also a type error that `node` type-stripping hides. Unverified: whether `tsc` runs in `app/check.sh`. Check: run `app/check.sh` typecheck step.
- B3 [medium]: Stale `moveNext` and `wakeNext` after a yield. `moveTo` sets `moveNext` and `state='ending'` (session.ts:763-766). If a terminal appears before the exit, `yieldTo` sets `proc=null` (session.ts:1448). `onExit` is then ignored (`this.proc !== proc`, session.ts:897) and `moveNext` stays. The next process of that chat that exits runs `continueIn(move)` (session.ts:924-928) into the old target. Same for `wakeNext` (session.ts:348, 921). Fix: clear both in `yieldTo`.
- B4 [low]: `conversation_reset` to the chat's own id (or any id already open) raises the "another open session" toast and logs `swapRefused` (sessions.ts:547-551), because `live.has(newId)` is true for itself. `init` guards this (session.ts:959); `reset` does not (session.ts:987-989).
- B5 [low]: A placeholder that becomes a peer chat keeps `peer=true` in memory only. `notePeer` skips storing for placeholders (session.ts:335) and `rekey` moves `peers` only in the non-placeholder branch (sessions.ts:558-572). After init and a restart, it is no longer a peer chat unless another peer message comes. Scenario: new chat calls ListAgents in its first turn, restart -> no wake, no peer hold.
- B6 [low]: Mixed clocks in the outbox (D3). With an injected `now` (scripted SDK, tests with a fake clock) `Date.now() - status.at` is huge or negative. The grace branch fires at once, or never.
- B7 [low]: `Sessions.toolHost.idOf` timeouts leave their `finish` closure in `idWaits` (sessions.ts:494-501). A sid that never rekeys keeps its array for the daemon's life.
- B8 [low]: `seedTitle` on a placeholder (sessions.ts:249) writes `written['new-…']`. On restart only drafts are rebuilt (sessions.ts:132-136), so the seeded entry stays in state.json forever. Only close and rekey delete it (sessions.ts:417, 564).
- B9 [low]: `writer.quote()` neutralises only exact `<tag>` forms (writer.ts:94-96). `</transcript >` or a tag with attributes passes through. The writer has no tools, so impact is limited to a wrong title.
- B10 [low]: `giveBack`/`restore` match an outbox entry by text only (session.ts:513). Two identical queued texts remove the first unlanded one, not the right one.
- B11 [low]: `Session.stop()` does not call `cards.close()` and does not null `held`, `queue`. Harmless at quit. Wrong if `stop()` is used for Stop All Work and the chat stays open: held messages and card state survive a dead process until the next exit path. Unverified: caller list. Check: grep `sessions.stop(` in app/backend/src.

## Dead code, leftovers, stale comments
- L1: writer.ts:205, `setPressure(p: {pressed, forced})` reads only `forced`. `pressed` is unused. Keep or drop the field in the caller.
- L2: session.ts:777-780 `startIdle`, test/dev only (scripted-sdk.ts:787). Not dead, but production code for a dev tool.
- L3: session.ts:240, comment on `bangs` is incomplete (D4).
- L4: cards.ts:5-7, 150 and 176 (test): "Q6", "(M1)", "(L1)", "(L4)", "(L8)" in tests and comments cite decision and finding ids with no pointer. Test names: session.test.ts:365, sessions.test.ts:1129, 1144, 1157, 1178, 1201, 1230, writer.test.ts:374.
- L5: session.ts:215-219, 232-233, 242 ten-plus private fields declared in one block. Several (`resumed`, `ownEnd`, `askId`, `wakeNext`, `moveNext`, `forkNext`) are one-bit flags that outlive the state they belong to (see B3).
- L6: Test helpers repeat: `tick`, `setup()`, the `mkdtemp` of a scratch root, `Client` fakes. Same shape in session.test.ts:20-57, sessions.test.ts:22-50, send-now.test.ts:19-58, chats.test.ts:20-38. A shared fixture exists only for `fake-query`.
- L7: writer.test.ts:18 and many tests use real timers with `wait(40)`. Flake risk on a loaded machine. The fake clock helper exists and is used in three writer tests.
- L8: Exports with no consumer in src/*.ts other than session.ts (grep): `IDLE_AWAY_MS`, `TERMINAL_HOLDS`, `NOW_WAIT_MS`, `OUTBOX_GRACE_MS`. Tests use some. Make them module-private or keep for tests.
- L9: Missing tests found while reading: stop() with a running `!` command (B1), `moveRefusal` with a foreground `!` (B2), a yield during `ending` with `moveNext` set (B3), reset to own id (B4). `Cards` has no test for `own` tools or for a signal already aborted at park (cards.ts:106).

## Synopia names
Product name in the repo is `APP.name` (identity.ts). Each hit below needs a new wording. "App" is the generic word for comments.

| file:line | Text | Proposed |
|---|---|---|
| session.ts:151 | "no Claude Code outside Synopia has it open" | "outside this app" |
| session.ts:187 | "Synopia's tools for agents" | "The app's tools for agents" (Plumie's, if the tool server is renamed) |
| session.ts:235 | "Synopia's resume after a credential refresh" | "the app's resume" |
| session.ts:269 | "Synopia's own tools word their card" | "The app's own tools" |
| session.ts:380 | "with Synopia's fixed message" | "the app's fixed message" |
| session.ts:1102 | "The Claude Code ... Synopia's, else the terminal's" | "the app's own" |
| session.ts:1413 | "(Synopia's again, quietly)" | "(the app's again, quietly)" |
| sessions.ts:311 | "known session ran in, Synopia's and listSessions()'s" | "the app's and listSessions()'s" |
| sessions.ts:333 | "A session Synopia closed keeps the title..." | "A session the app closed" |
| sessions.ts:463 | "Synopia's tools for agents" section header | "The app's tools for agents" |
| cards.ts:56 | "one of Synopia's own tools" | "the app's own tools" |
| cards.ts:76-77 | "Synopia's own tools ... docs ... \"Synopia's tools for agents\"" | "The app's own tools"; the doc heading in docs/Agent SDK.md changes with it |
| cards.ts:239 | "Synopia stores them" | "The app stores them" |
| test/cards.test.ts:151 | tmp prefix `synopia-cards-` | `plumie-cards-` |
| test/chats.test.ts:1 | "Synopia's chats use them" | "the app's chats" |
| test/chats.test.ts:21 | `synopia-newfolder-` | `plumie-newfolder-` |
| test/send-now.test.ts:28 | `synopia-sendnow-` | `plumie-sendnow-` |
| test/session.test.ts:29 | `synopia-session-` | `plumie-session-` |
| test/session.test.ts:415 | "with Synopia's fixed text" | "the app's fixed text" |
| test/sessions.test.ts:30, 585, 679, 746, 812, 836, 942, 1112, 1158, 1256, 1301, 1377, 1399, 1488, 1529 | tmp prefix `synopia-sessions-` | `plumie-sessions-` |
| test/sessions.test.ts:201, 221 | `SYNOPIA_SESSION` (env mark, sdk.ts:96 MARK) | `PLUMIE_SESSION`, but see note below |
| test/sessions.test.ts:481 | `/tmp/synopia-no-such-folder-` | `/tmp/plumie-no-such-folder-` |
| test/sessions.test.ts:577 | "a session Synopia closed" | "the app closed" |
| test/sessions.test.ts:1058 | "Plumie's identity starts ... Synopia's leaves it to your settings" | Needs a decision: the second identity stays only while the shared backend with the other repo stays. See Q1 |
| test/sessions.test.ts:1299 | "A past session Synopia drove" | "the app drove" |
| test/sessions.test.ts:1316 | `mcp__synopia__start_session` | `mcp__plumie__start_session` |
| test/sessions.test.ts:1510, 1547 | `<synopia-moved to=...>` | `<plumie-moved ...>` (claude-jsonl.ts movedContext) |
| test/writer.test.ts:109, 136, 153, 180, 204, 220, 237, 256, 279, 299, 325, 350, 375, 394, 399, 435, 437, 440 | tmp prefixes `synopia-writer-*` | `plumie-writer-*` |

Notes that change the wording work:
- Prose and tmp names are safe renames.
- Three names are data written outside the repo's code and need a compat reader for the old name: the env mark `SYNOPIA_SESSION` (leftover detached processes started by the old build carry it; detached.ts MARK), the `<synopia-moved>` tag (stored in every transcript that moved), and the `mcp__synopia__*` tool names (also stored as permission rules in state.json `rules`, and in transcripts). Sessions already holding them still need to read right.
- session.ts imports `APP` (identity.ts:12) and builds messages from `APP.name` already (session.ts:114, 707, 709, 714, 753, 1125, 1160, 1172, 1266, 1270, 1334, 1389). So user-visible strings are already correct. Only comments, tests and the three data names remain.

## Split map for session.ts
Line ranges are in the current file (1738 lines). The `Session` class (session.ts:201-1657) holds about 55 private fields. The hub is `input()` (session.ts:427) plus the `state`/`proc` pair, which every part reads.

| Range | Responsibility | Proposed module | Seam |
|---|---|---|---|
| 1-38, 148-199 | header, deps types | `session-types.ts` | pure types |
| 39-51, 1059-1094 (+ 224-226, 1090-1094) | idle policy and idle timer (`idleTime`, `armIdle`, `idleChanged`, `clearIdle`) | `idle.ts` (class `IdleTimer`) | in: `proc alive`, `working`, `crons`, `peer`, `idleClass`, `now`; out: `onEnd()` callback |
| 52-62, 321-356, 328-338 | peer chat, Reach, wake | `peer.ts` | needs `state`, `store.peers`, `start()`; out: `changed()` |
| 63, 1513-1529, 1684-1738 | stream preview and its 50 ms throttle | `stream-preview.ts` (class and a `StreamPusher`) | pure class plus `publisher.setStream` |
| 70-81, 1531-1586, 1673-1680 | outbox (queued band), queued image, landed matching | `outbox.ts` | in: `publisher.changed`, `status.at`, `queuesBehind`; pure `landsAs` is already free-standing |
| 82-93, 537-661, 1588-1611 | bash mode: run, background, share/note, list, settle | `bash-mode.ts` | out: `input()`, `start()`, `terminalHolds`, `cards.size`; in: `Bang`; `BangMeta` moves here |
| 96-146 | Phase, SendResult, Input types, NowRoute, `resolveModel` | `session-types.ts` and `now-route.ts` | `nowRoute` is pure and already tested alone |
| 275-374, 1473-1511 | open, getters, running feed (`feedRunning`, `unheld`, `runningChanged`) | stays in `session.ts` (core) | status and transcripts feed |
| 376-535 | sending core: `send`, `deliver`, `input`, held, giveBack, restore, recoveredNotes | `session.ts` core (the hub) | keeps `state`, `proc`, `queue`, `held` |
| 663-770 | folder: check, choose, continueIn, moveTo | `session-folder.ts` | needs `start()`, `cwd`, `forkNext`, `moveNext`, `input()`; stale-flag bug B3 lives here |
| 772-937 | process lifecycle: `start`, `confirmed`, `launch`, `startOptions`, `onExit` | `process-lifecycle.ts` | owns `proc`/`state` transitions; the rest ask it through `start()` and `onExit` hooks |
| 939-1006 | SDK message dispatch: `noteBash`, `onMessage` | `message-router.ts` | pure by event type; calls out to status, transcripts, publisher, `rekey`, modes |
| 1008-1040 | `ended`, `statusChanged` | `session.ts` core | writes state.json status and ends |
| 1042-1057 | scheduled tasks (`setCrons`) | `idle.ts` (it only gates the idle end) | feeds `IdleTimer` |
| 1139-1241 | model and mode state, `readModeSettings`, `startMode`, `noteMode` | `model-mode.ts` | state fields `modeNow/Next/beforePlan/modeSettings/choice`; out: `publisher.setMode`, `proc.setModel` |
| 1108-1137, 1243-1327 | controls: interrupt, background, stopTask, sendNow, route, answer | `controls.ts` | needs `proc`, `status`, `cards`, `restore` |
| 1329-1471 | terminal yield and take-over | `takeover.ts` | needs `state`, `terminal`, `takeover`, `proc` teardown; shares `yieldTo` with `start()` |
| 1613-1656 | close, stop | core | one `dispose(mode)` would stop the `close`/`stop` drift in B1, B11 |

Seams in order of ease: (1) `StreamPreview`, `landsAs`, `nowRoute`, `resolveModel`, `idleTime`, `peerOrigin`, `toolNames`, `sentImages` are already pure or free-standing. (2) `outbox` and `bash-mode` have narrow ins and outs. (3) `idle`, `model-mode` and `takeover` read `state`/`proc`. (4) `launch`/`onExit`/`yieldTo`/`close`/`stop` each tear down the same list of fields by hand (`clearIdle`, `clearStream`, `endCards`, `ended`, `setCrons([])`, modes); one shared `teardownProcess()` removes the drift behind B3 and B11. Coupling to remove first: `Session` is passed to `rekey`, `onSignedOut` (SessionDeps, session.ts:184-186) so `sessions.ts` can mutate `id` and `placeholder` from outside (sessions.ts:556-559).

## Performance, memory and repeated work
- P1 [medium] Stream preview resends the whole text. `pushStream` (session.ts:1513-1525) sends `stream.text()`, the full joined text, at most every 50 ms. A 20 kB reply over 60 s costs about 20 frames/s times the growing length: O(n^2) bytes to each viewing page. `text()` (session.ts:1734) also re-filters and joins every block each time. Unverified: whether `publisher.setStream` sends a delta. Check: publisher.ts `setStream`.
- P2 [medium] `searchRecent` (sessions.ts:325-349) calls `listSessions()` over every past session, copies and sorts all of them, and ranks all of them on each call, for each filter keystroke. `listFolders` (sessions.ts:313) and `openSession` (sessions.ts:380) call it again. No cache, no debounce here. Unverified: whether the page debounces. Check: app/web/js/past-chats.js.
- P3 [low] `Sessions.recent` (sessions.ts:102, 347) grows by up to 50 rows on every search and is never pruned. `aliases` (sessions.ts:101, 554) gains one entry per new chat and per reset for the daemon's life. `idWaits` (B7).
- P4 [medium] Memory per chat held by `Session`: the `outbox` keeps each queued message's pasted images as base64 strings in `pics` (session.ts:78, 1538) until it lands. Prompt content, `held`, `takeover` and `queue` keep the same strings (shared by reference, not copied). Up to 20 MB of images per message. `queuedImage` decodes with `Buffer.from(base64)` on every GET (session.ts:1549). Cap exists for images (`imageError`), no cap on the number of queued messages.
- P5 [low] `bangs` keeps the last 10 runs plus every running one, each with `out`+`err` up to 30,000 characters (`BANG_CAP`, bang.ts:26). Up to about 600 kB per chat, plus raw buffers up to 8 times the cap while a run lives (bang.ts:144). `shownBang = {...run}` copies the object per update but shares the strings (session.ts:1590). `heldBangs` and `notes` hold full output with no count cap while a card waits.
- P6 [low] `setBang` per `Bang` update (throttled by `BANG_TICK_MS`, bang.ts:154): copy, `transcripts.get().items.slice(-8)`, `settleBang`, `publisher.changed` (session.ts:1589-1593). Fine at the throttle.
- P7 [low] `setCrons` compares by `JSON.stringify` per item on each Stop (session.ts:1046). Cheap, rare.
- P8 [low] `readModeSettings` reads the folder's settings through the SDK at open and at every start (session.ts:295, 861). `JSON.stringify` compare of results (session.ts:1229).
- P9 [low] `Sessions.terminalsChanged` loops every open chat on each scan change and calls `terminalChanged`. The no-change branch calls `feedRunning` (session.ts:1428), which reads `transcripts.running` and `facts` for each chat. O(open chats) per scan. Unverified: scan frequency. Check: cli-terminals.ts poll interval.
- P10 [low] `feedRunning` calls `transcripts.facts(id)` up to 3 times per run (session.ts:1490); `running()`/`settling()`/`quitCheck()`/`pids()` build arrays over all live sessions per call (sessions.ts:204-239). Frequency set by callers (main.ts, resources.ts), not read.
- P11 [medium] Writer cost. Each call starts a whole CLI process (about 300 MB, hooks run, writer.ts:18-20; sessions.ts:84-85). `opened()` (writer.ts:187) queues one call per open chat with no stored text at start-up; the queue drains one at a time but nothing caps the total, and spacing is per session (writer.ts:21), not global. Also `last` map and `timers` map are never pruned for closed sessions (writer.ts:150, 156); the `last` entry stays after the chat closes.
- P12 [low] `state.json` `written` grows with every chat ever opened. Each entry holds up to 50 history titles (writer.ts:26). No pruning (A10).
- P13 [low] `writer.next()` recomputes `wait` for every queued sid and builds `Math.min(...)` per call (writer.ts:236-242). Queue is short.
- P14 [low] Idle timers: one `setTimeout` per live process, re-created on every non-working status change (`armIdle`, session.ts:1062-1082), each asking `idleClass`. Fine.
- P15 [low] Open chats are never evicted from `live`. Each keeps its `Session`, `SessionStatus`, `Cards`, and the transcript object (transcripts.ts, other aspect).

## Interfaces
- Exposes (session.ts): class `Session` (send, wake, runBang, stopBang, backgroundBang, rename, chooseFolder, continueIn, moveTo, moveRefusal, interrupt, setModel, setMode, background, stopTask, sendNow, answer, cancelTakeover, terminalChanged, runningChanged, landed, idleChanged, queuedImage, menuSource, mcpControl, checkFolder, credentialsRefreshed, close, stop, startIdle; getters phase, working, settling, hasProcess, reach, isPeer, terminalHolds, scheduled, pid, workRoot); `resolveModel`, `idleTime`, `peerOrigin`, `nowRoute`, `StreamPreview`, `UUID`, `IDLE_*`, types `SessionDeps`, `TerminalSource`, `Harness`, `QueuedMessage`, `BangMeta`, `ShownBang`, `ModelChoice`, `Phase`, `Reach`, `SendResult`, `By`.
- Exposes (sessions.ts): class `Sessions` (start, stop, get, resolve, newSession, newSessionIn, chooseFolder, rename, continueSession, openSession, close, searchRecent, listRecent, listFolders, wake, pids, workRoot, idleChanged, running, settling, quitCheck, refreshing, refreshed, runningChanged, landed, layout, folders, toolHost), `titleOf`, `RECENT`, `WAKE_GAP_MS`, `NAME_WAIT_MS`.
- Exposes (writer.ts): `Writer` (turnEnded, workEnded, waitingChanged, opened, setPressure, stop), `buildPrompt`, `parseReply`, `withTitle`, `seedTitle`, `limit`, constants, `WriterSource`.
- Exposes (cards.ts): `Cards`, `settle`, `alwaysText`, `sessionRules`, `forSession`, `kindOf`, `ruleText`, `DENIED`, `CardAnswer`, `PendingRequest`.
- Shared state written: store.state `open`, `drafts`, `status`, `ended`, `endedFailed`, `peers`, `wake`, `models`, `rules`, `answers`, `plans`, `written`, `layout`, `ui` (via sessions.ts and cards.ts). One owner per piece is mostly kept, but `written` has three writers (writer.ts write, `seedTitle` from sessions.ts and session.ts, sessions.ts delete/move) and `peers` two (session.ts notePeer, sessions.ts rekey/close).
- Consumes: `sdk.ts` (SessionProcess, MODES, imageError, userContent, writerOptions, oneShot, realSdk, planApproval), `status.ts` (SessionStatus, queuesBehind, restored), `transcripts.ts` (facts, running, recovered, foreground, taskStarted/Ended, backgroundTasks, setAside, sdkResult, processEnded, moveCwd, rekey, lastAt, get, open, close), `publisher.ts` (attach, setStatus, setPending/clearPending, setHeld, setStream, setMode, setChoice, setGone, toolProgress, restore, toast, changed, meta, started, layout), `store.ts`, `cli-terminals.ts` (Terminal, takeoverNote; via `TerminalSource`), `bang.ts`, `terms.ts`, `agent-tools.ts` (cardOf, toolServer), `claude-jsonl.ts` (agentDoneNote, movedContext, RESUME_TEXT), `folders.ts`, `layout.ts`, `ui-state.ts`, `paths.ts`, `identity.ts`, `bundle.ts` (Append), `../../web/js/fuzzy.js` (rank; the backend imports page code).
- Concurrency: everything runs on the one Node event loop. Timers: idle (per session), stream (50 ms), outbox, wake gap, writer debounce and spacing. Async entry points that interleave with events: `interrupt`, `setModel`, `setMode`, `sendNow` (polls every 100 ms up to 8 s), `runTakeover`, `rename`, `stopTask`, `Sessions.wake` tool (waits up to 20 s for the pid-file name), `confirm`. The writer's one-shot `query()` runs a separate CLI child, aborted at stop. No threads, no workers.

## Open questions for the user
- Q1: The backend is shared with the other repo (AGENTS.md `same-backend.sh`). Do tests and the `identityOf('Synopia')` branch (sessions.test.ts:1058-1076) stay, or does the rename drop the old identity? Recommendation: keep one identity path (`defaultMode` option) and drop the named one once the sync check is retired.
- Q2: Rename the three persisted names (`SYNOPIA_SESSION`, `<synopia-moved>`, `mcp__synopia__*`) with a read-both period, or keep them as protocol names? Recommendation: write the new names, read both for one release, migrate `rules` entries in state.json at load.
- Q3: After `Sessions.stop` for "Stop All Work", does the backend stay up? Settles B1 and B11. Recommendation: make `start()` refuse when `closed`, regardless.
- Q4: Should closed chats' `written` entries and the writer `last` map be pruned (age or count)? Recommendation: cap `written` at the newest N closed chats, N around 500.
