# Audit: backend-status

Scope: status derivation (status.ts), frame publishing (publisher.ts), diagnostics events (events.ts), and their tests. Branch rearch/2026-12-21, commit 753aadc. Nothing was run.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/backend/src/status.ts | 793 | yes |
| app/backend/src/publisher.ts | 903 | yes |
| app/backend/src/events.ts | 55 | yes |
| app/backend/test/status.test.ts | 737 | yes |
| app/backend/test/publisher.test.ts | 968 | yes |
| app/backend/test/subagent-status.test.ts | 101 | yes |
| app/backend/test/events.test.ts | 39 | yes |

## Functional behavior
- F1: One status per session from SDK messages: busy, idle, waiting, stopped, failed, signedout, refreshing, stale, retrying, compacting. Evidence: status.ts:91, 467-496. Status: active.
- F2: A pending card or a transcript-held ask wins over everything; signed out wins next; only SDK signals make "needs you" (no transcript-based blocked rule). Evidence: status.ts:6-13, 471-474. Status: active.
- F3: A main turn runs from send/system/init to `result`. A `running` or `requires_action` state event after the result opens no turn. A result with `queued_turn_count` > 0 keeps the turn open. Evidence: status.ts:301-346. Status: active.
- F4: Stale: a turn runs, no card waits, and no message came for STALE_MS (15 min) plus any announced retry delay. One timer per session. Evidence: status.ts:113, 469-470, 500-512. Status: active.
- F5: Sign-in expired detection from assistant `error`, `api_retry` fields, the transcript sentence (regex fallback), and `auth_status`. Clears on a main-thread reply, a new turn, an auth_status without error, or a credential refresh. Evidence: status.ts:137-142, 274-291, 379-385. Status: active.
- F6: Retrying carries attempt, max, due time and sentence (CLI sentence from the transcript, else a worded one from `error` and `error_status`). Evidence: status.ts:145-153, 419-423, 481. Status: active.
- F7: Model phase (model, thinking, reply, step) from stream events, main thread only. For a streaming tool_use it reads the first complete string field of the partial input (scan cap 4000 chars) to name the target. Evidence: status.ts:438-463, 527-541. Status: active.
- F8: Queued messages list uuids pushed during a turn, trimmed by reply `user_message_uuid(s)` and by `queued_turn_count`. Evidence: status.ts:261-265, 270-272, 293-294. Status: active.
- F9: `settling`: the CLI run is not idle, no main turn runs, and the last message was under 30 s ago. Holds the update restart and idle exit back. Evidence: status.ts:124, 235-237. Status: active.
- F10: A turn or ask in another process comes from the transcript (`setRunning` with `external`). Evidence: status.ts:350-362. Status: active.
- F11: `sessionState` maps status + facts to light, tone, word, mark, command, background, resting, stopped, needsYou, review, ready, driven. The page renders it and decides nothing. Evidence: status.ts:623-645. Status: active.
- F12: `commandOf` finds the Bash step the main turn waits on (own, or a foreground subagent's, depth < 8) once it has run 3 s, and returns the due time for a flush. Evidence: status.ts:649-683, publisher.ts:839-862. Status: active.
- F13: `backgroundOf` counts top-level running agents and shells, and flags an unread report (ended, not stopped, after Claude's last words, under 60 s). Evidence: status.ts:692-701. Status: active.
- F14: Dock badge: BadgeCounter keeps a per-session share. `--badge` chooses needs/review/ready. Evidence: status.ts:721-763, publisher.ts:628. Status: active.
- F15: `quitSummary` builds the "N sessions are working and ... will stop." sentence. It keeps the older `background` list shape for old shells. Evidence: status.ts:771-793. Status: active.
- F16: Publisher sends `session`, `agents`, `background`, `pending`, `removed` to every page. It sends `items` and `stream` only to pages viewing that conversation, and `restore`/`toast` to the page that acted. Evidence: publisher.ts:1-9, 175-218. Status: active.
- F17: One guarded flush per change batch. Frame order is session, agents, background, items. A change made during a flush re-queues the session. Evidence: publisher.ts:584-597, 627-640. Status: active.
- F18: `session` is sent only when the JSON of its meta differs from the last one sent (`p.sent`). Evidence: publisher.ts:629-633. Status: active.
- F19: View reset carries the last WINDOW (160) items, or everything from the page's `from` item. `earlier` pages 160 items before an id. Upserts go only to items at or after `sub.from`. Evidence: publisher.ts:331-357, 814-828. Status: active.
- F20: Shell, monitor, `!` run and terminal output views: reset, then appends from file size or event index. Reads are serialized per page by a promise chain. A 1 s timer runs only while a page shows one. Evidence: publisher.ts:400-533. Status: active.
- F21: `toolProgress` records a running tool's start once and re-sends the item and the state with it. Evidence: publisher.ts:303-313. Status: active.
- F22: Recheck every 60 s flushes every open session so a quiet turn expires. Evidence: publisher.ts:34, 158-162. Status: active.
- F23: `work()` supplies the writer's lines: transcript work, scheduled jobs, detached runs, waiting cards. Evidence: publisher.ts:557-579. Status: active.
- F24: Events ring buffer (60) with folder basename only, scrubbed raw errors, and versions. `claude()` is recorded only on change. Evidence: events.ts:12-55. Status: active.
- F25: `restored()` maps a stored status to the status after a restart: busy and waiting become idle, signedout and stopped/failed/idle are kept, refreshing becomes signedout. Evidence: status.ts:169-175. Status: active.

## External facts and quirks
- X1: The CLI keeps `running` and sends `idle` only after its background tasks end, so the main turn's end is the `result`, not `idle`. Symptom: a status stuck busy after the result. Workaround: `resulted` flag, so a later `running` of the same run opens no turn. Code: status.ts:78-83, 211, 305, 344. Source: code; docs/Agent SDK.md "Session state and background tasks" (unverified here, not opened).
- X2: `keep_alive` is not an SDKMessage, so `query()` never yields it. Stale is therefore "no SDK message of any kind". Code: status.ts:25-28. Source: code comment.
- X3: SDK `tool_progress` carries only elapsed seconds, so a command's start is `now - elapsed`. Code: publisher.ts:298-306. Source: code (sdk.d.ts per comment).
- X4: A `system/api_retry` can carry `error: 'unknown'` with a 403 or no status (Skyhost). The error sentence is then the only fallback. Code: status.ts:136-142; test status.test.ts:198-221 ("live run AR-1"). Source: capture/test.
- X5: A background subagent's end and the report turn come within 1-2 s of each other (live run HG-1). The SETTLE_MS of 30 s is built on this. Code: status.ts:120-124. Source: code comment; unverified, no capture in repo files read.
- X6: The CLI removes a foreground Bash's output file at the end, and the file is found by task id from the SDK's `task_started` (about 2 s in). Code: publisher.ts:393, 476-479; test publisher.test.ts:929-967. Source: test.
- X7: An unanswered permission request closes the turn in the transcript. Code: status.ts:60-61. Source: code comment.

## Doc and code inconsistencies
- D1: docs/functional-requirements.md:146 (FR-STAT-02) says needs you comes from the SDK signal "plus the `!` command waiting for input". status.ts:6-12 says it never does since 2026-12-01 (only the run's row says "waiting for input"). The doc's own parenthesis also says so, so the sentence contradicts itself. The doc changes.
- D2: FR-STAT-02 lists statuses "done, timed out, ready for review". status.ts:91 has no such statuses (`review` and `ready` are counts). The doc changes.
- D3: docs/requirements.md:341 says "No updates for 16 min". status.ts:614 gives the word "No updates" with no time. Whether the page adds the time is unverified. Check: grep the word `No updates` in app/web/js.
- D4: publisher.ts:1-9 header lists the frames of one flush as session, agents, background, items. The flush also calls `onRunning` and `onWorkEnded` and the `outMore` frames (output) at 641. Minor, the comment is incomplete.
- D5: status.ts:94-100 puts the comment for `Takeover` (queued, retry, error) above a type that is not those: the comment "queued: ... retry: ... error: ..." belongs to StatusDetail (line 103). Stale placement.
- D6: status.ts:3 says "busy thinking (2026-11-27, was working)". Fine. The `Running` comment at 125-129 is split from the type by an `ApiError` comment ("apiError: ..."), harmless.

## Assumptions to revalidate
- A1: Clock is `Date.now()` in `commandOf` (publisher.ts:849), `backgroundOf` (867) and `toolProgress`, not injected. If a clock must be faked, these three break. Tests use real waits (publisher.test.ts:667).
- A2: Frame delivery is synchronous and `Client.send` never throws. A throw inside `flush` aborts the dirty loop (publisher.ts:589-593). Unverified: check server.ts Client.send.
- A3: `transcripts.takeChanges` empties the change set at read. A pub that disappears during `onRunning` (publisher.ts:626) loses the batch.
- A4: Auth failure regex AUTH_TEXT (status.ts:136) assumes English CLI sentences about tokens/credentials expired. A reworded CLI message stops the fallback.
- A5: `QUIET_MS`/`ASK_STALE_MS` live in status.ts but are used by transcripts.ts:17. status.ts is both the state machine and the constants home.
- A6: 15 min STALE_MS assumes no foreground tool is quiet longer than the 10 min Bash timeout (status.ts:111-113). MCP tools with longer timeouts read "No updates".
- A7: Every `Client` is a page that wants every session's `session` frame. No per-page filtering of meta, agents, background, pending (publisher.ts:176-178).
- A8: `STRING_FIELD` regex assumes JSON string fields in tool input arrive complete before the target is needed (status.ts:530).
- A9: `Date.parse(a.end)` of agent end is ISO (publisher.ts:748).

## Bugs
- B1 [medium]: One throwing `flush` loses other sessions' pending flushes and its own change set. publisher.ts:589-593, 613. `takeChanges` already emptied the batch, the `finally` resets `flushing`, and the remaining `dirty` ids wait for an unrelated `changed()`. Scenario: `client.send` or `metaOf` (a collaborator callback such as `opts.files`, `opts.written`) throws for session A -> A's items/agents frames for that batch never go; B stays dirty until some later event or the 60 s recheck. Unverified: whether send can throw (server.ts).
- B2 [low]: `armCommand` is a side effect inside `metaOf` (via `commandOf`), publisher.ts:778, 849-851. `hello()` -> `sessions()` and `meta()` arm timers for every session as a side effect of a read. After `stop()` (publisher.ts:170) a later `meta()` re-arms a timer. Timers are `unref`'d, so it costs a wake-up and an extra flush, not a hang.
- B3 [low]: `p.since` entries are dropped only for ids in the batch's `ch.items` or children (publisher.ts:672-683). On a reset batch (`ch.reset`, items may be empty) or a tool that vanishes, the entry stays for the session's life. Bounded by tools run with progress; no cleanup on rekey (publisher.ts:701-723 keeps `p`).
- B4 [low]: `p.working` (publisher.ts:129, 645-651) is added when running and removed only on observed end. An agent that disappears without an end observed (a rewrite) is kept. Reaches `onWorkEnded` never. Bounded by agent count.
- B5 [low]: `closed()` (publisher.ts:687-695) does not call `outTimers()`. The 1 s interval runs until its next tick self-corrects (527). One wasted tick, not a leak.
- B6 [low]: `Events.claude()` (events.ts:47-50) copies and reverses the list to find the last `claude` event, and treats "no earlier event" as found=true. A first `claude(false)` is recorded, a first `claude(true)` is not. Intended (comment says "kept only when it changes"), but the buffer of 60 can drop the last `claude` event, after which a repeat of the same value is recorded again. Cosmetic.
- B7 [low]: `fail: e.kind` (events.ts:39) names the failure kind of an mcp action with the field `kind` of McpEvent, while the Event's own `kind` is 'mcp'. Confusing but test-pinned (events.test.ts:19).
- B8 [low]: Test flake risks. publisher.test.ts:667 waits a real 400 ms for a 3 s command timer (2.8 s elapsed + 50 ms) and asserts times within 150 ms (670). Under a loaded machine (queued page runs) it can fail. status.test.ts:652-684 touches a fixture file's mtime in the repo (`fs.utimesSync` on `claude` fixture, line 656) and relies on a 12 h age. Tests at publisher.test.ts:277-282, 165-191, 481-494, 496-510 never call `transcripts.stop()`/`publisher.stop()`; with `pollMs: 0`, `recheckMs: 0` no timer leaks today, but `setStatus` etc. may arm command timers (unref'd).

## Dead code, leftovers, stale comments
- L1: status.ts:94-100, 125-129: comments displaced from their types (see D5).
- L2: status.ts:130 `AUTH_ERRORS`, 156 `failureSentence`, 150 `retrySentence`, 654 `waitedStep`, 111-124 constants: exported but used only inside status.ts and tests. Not dead; export is test-only for `waitedStep`, `writingObj`, `isAuthFailure`, `outcomeOf`.
- L3: status.ts `STALE_MS` doc text in docs says "15 min"; the Transcript-side rule is `QUIET_MS` 30 min (status.ts:116). Two silent-turn thresholds in two modules (see A5).
- L4: Name collision: status.ts:124 `SETTLE_MS = 30_000` and mcp.ts:22 `SETTLE_MS = 500`, unrelated.
- L5: publisher.ts:33 `export { WINDOW }` re-export plus `import { WINDOW }` at 16. Used by tests (publisher.test.ts:7).
- L6: publisher.ts:111 `Hello.update: boolean` and `menu`, `ui`, `layout` are `unknown` (publisher.ts:41, 111): untyped payloads.
- L7: Comments carry decision dates and user quotes (status.ts:3-83, 541; status.test.ts:541). Heavy history, much of it duplicated in docs/functional-requirements.md FR-STAT-02. status.ts:1-85 is 85 lines of comment before the first import.
- L8: events.ts imports `scrub`, `RAW_CAP` from mcp.ts: a diagnostics buffer depends on the MCP module for its scrubber (layering).
- L9: test/publisher.test.ts:481 has no blank line before the `rekey` test; 765-767 has a double blank. Style only.

## Improvement areas
- I1: Per-change cost of `flush`. Each flush calls `metaOf`, which does the work of `sessions()` for one session (title scan of items, `files()` over `t.items`, `t.agents()` three or four times, `t.background()`, `backgroundOf`, `commandOf`) and then `JSON.stringify(meta)` to compare with `p.sent` (publisher.ts:627-633). `Transcript.agents()` sorts and builds every call (transcript.ts:1726-1729). Mechanism: compute `agents()` once per metaOf and pass it down; compare by a version counter instead of stringifying (or stringify once and reuse for the send).
- I2: The 60 s recheck flushes all open sessions with full `metaOf` and stringify even when nothing is due (publisher.ts:158-162). Only sessions with a running turn or a transcript-only status need it.
- I3: `setStream` re-sends the whole text so far, every STREAM_MS = 50 ms (session.ts:63, 1512-1524), per viewing page. Frame size grows with the reply: a 20 KB reply sends about 400 frames of up to 20 KB. Mechanism: send deltas, or raise the interval as the text grows.
- I4: `ownFrame` (a `!` run) resends the whole stdout and stderr as a reset on every change, polled every 1 s and on each flush (publisher.ts:444-451, 457-459). Output is not capped here, so a chatty run is quadratic. The signature uses `slice(-64)` of both strings each second per viewing page.
- I5: `sendUpserts` does `t.items.slice(sub.from).filter(ids.has)` per flush per viewing page (publisher.ts:823-828). After `view` with `from` or repeated `earlier`, `sub.from` is 0, so each flush scans all items. Mechanism: an id -> index map in Transcript.
- I6: `dress` copies items with `since` per send (publisher.ts:805-812). Small.
- I7: `liveSubs()` copies the subs array and prunes closed pages on every call (publisher.ts:831-835): called two or three times per flush and per `outMore`. Small, but pruning belongs in the client-close event.
- I8: `setPending` broadcasts the whole request (with `input`, which can hold a full Write content or a diff) to every page, and `hello` re-sends all of them (publisher.ts:263-269, 551-553). Size unverified; check card input sizes in cards.ts.
- I9: `commandOf`'s `child` callback runs `t.agents().find(...)` per lookup (publisher.ts:842-847): O(agents log agents) per depth per flush.
- I10: `SessionStatus.update` runs on every SDK message, including every `stream_event` delta (status.ts:268-299). `phaseFrom` runs `writingObj` (regex over the cumulative JSON, up to 4000 chars) on each `input_json_delta` until a target is found (457-462). Bounded by WRITING_SCAN, so low.
- I11: status.ts mixes the state machine, the page derivation (`sessionState`), thresholds, the badge counter and the quit summary in 793 lines. Seams: SessionStatus (process-side), sessionState/commandOf/backgroundOf (derivation), BadgeCounter/quitSummary (shell). The three have different callers (session.ts, publisher.ts, main.ts/server.ts).
- I12: publisher.ts mixes status frames, item windows, output views, terminal passthrough and the writer's `work()` text (903 lines). Output views (400-533) are a self-contained unit with their own timer.

### Performance, memory, repeated work
| # | Severity | Where | What |
|---|---|---|---|
| P1 | medium | publisher.ts:610-633 | Full meta build and JSON.stringify on every change batch, per session; `flush` is called per transcript poll/file change and per `setStatus`, `setMode`, etc. |
| P2 | medium | publisher.ts:282-288; session.ts:63 | Cumulative stream text, 20 frames/s per viewer, size grows with the reply. |
| P3 | medium | publisher.ts:444-459, 523-533 | `!` run output re-sent in full on each change; no cap; 1 s timer. |
| P4 | low-medium | publisher.ts:823-828 | O(items) filter per flush per viewing page. |
| P5 | low | publisher.ts:160, 158 | 60 s all-session recheck flush. |
| P6 | low | publisher.ts:263-269, 187-189 | Whole card input broadcast to every page; hello carries all. |
| P7 | low | transcript.ts:1726; publisher.ts:748, 782, 842 | `agents()` rebuilt and sorted 3-4 times per meta. |
| P8 | low | publisher.ts:129, 130 | `p.since` and `p.working` grow with tools/agents seen; cleared only on end/close. Bounded per session. |
| P9 | low | publisher.ts:515-519, 438-441 | Terminal parts queue a chain link per pty chunk per viewer; no backpressure or coalescing on a slow page. |
| P10 | low | publisher.ts:204, events.ts:35 | `p.sent` holds one meta string per session (files, outbox, crons included); events capped at 60. No unbounded buffer found in events.ts. |

Frame sizes: `session` meta includes `files`, `outbox`, `bangs`, `crons`, `detached`, `prs`, and `state.detail`. A reset `items` frame holds 160 items, or everything from `from` (publisher.ts:818). Item `out` is cut to 20 lines (publisher.test.ts:749); `toolOutput` returns the full result on demand.

## Interfaces
- Exposes (status.ts): `SessionStatus` (turnStarted, pushed, observe, stateChanged, interrupted/interruptFailed/hurried, result, setRunning, setPending, setRefreshing, credentialsRefreshed, setTerminal, setTakeover, processEnded, failed; getters working, settling, queuedCount, externalTurn, signedOutNow), `sessionState`, `transcriptStatus`, `restored`, `outcomeOf`, `queuesBehind`, `commandOf`, `waitedStep`, `backgroundOf`, `lastWordsMs`, `writingObj`, `isAuthFailure`, `retrySentence`, `failureSentence`, `BadgeCounter`, `badgeOf`, `parseBadge`, `BADGE_DEFAULT`, `quitSummary`; constants STALE_MS, QUIET_MS, ASK_STALE_MS, SETTLE_MS, COMMAND_MS, REPORT_MS; types Status, StatusEntry, StatusDetail, Running, SessionState, StateFacts, Command, Thread, QuitCheck, Timer.
- Exposes (publisher.ts): `Publisher` (broadcast, reply, hello, started, layout, toast, restore, attach, setStatus, setGone, setChoice, setMode, setPending, clearPending, setStream, setHeld, toolProgress, reviewed, view, earlier, toolOutput, findSource, viewOutput, earlierOutput, meta, sessions, pending, work, changed, stop), `WINDOW`, `RECHECK_MS`, types SessionMeta, Shown, PublisherOptions, Hello, ModeView. Wire frames: hello, session, agents, background, items, pending, stream, output, term, removed, started, layout, toast, restore, toolOutput.
- Exposes (events.ts): `Events` (mcp, signedOut, claude, frame), `MAX_EVENTS`; wire frame `events`.
- Consumes: transcript.ts (Item, Agent, PendingAsk, Transcript, toolLine); transcripts.ts (Transcripts, WINDOW, effortOf, ReadChanges: items, agents, background, children, reset); session.ts (resolveModel, BangMeta, ModelChoice, QueuedMessage, ShownBang); cards.ts (PendingRequest); sdk.ts (Cron, Returned); server.ts (Client); paths.ts (displayPath); identity.ts (APP); web/js/protocol.js (VERSION); task-output.ts; find.ts; terms.ts; detached.ts; made-files.ts; mcp.ts (scrub, RAW_CAP, McpEvent).
- Concurrency: all in the backend's single Node event loop. `SessionStatus` timers are unref'd setTimeout. `Publisher` runs sync flushes on the loop; `outRun` chains async file reads per page, in order. Re-entry guard `flushing` plus `dirty`. Microtask `queue()` for card-driven flushes (publisher.ts:600-608).

## Open questions for the user
- Q1: "Synopia" removal: the strings below are internal comments and temp-dir prefixes. For `APP.name`-style user text, publisher.ts:364 already uses `APP.name`. Confirm the neutral wording "Plumie" for comments, and whether temp-dir prefixes should be `plumie-` (publisher.test.ts:931 already uses `plumie-tasks-`).
- Q2: Should STALE_MS (15 min) become shorter than the 10 min Bash timeout headroom, or remain? (A6.)
- Q3: Is 20 frames/s of cumulative stream text acceptable, or should the page receive deltas (I3)?

## Predecessor name "Synopia" in these files (proposed new name)
Comments name the app that owns the process; the proposed name is "Plumie" (the product), or "the app" where the sentence is about our own process versus another one.

| file:line | Text | Proposed |
|---|---|---|
| status.ts:56 | "no process of Synopia's" | "no process of this app's" |
| status.ts:63 | "no live Claude Code outside Synopia" | "outside Plumie" |
| status.ts:68 | "no process of Synopia's" | "no process of this app's" |
| status.ts:100 | "not Synopia's own process's" | "not this app's own process's" |
| status.ts:168 | "when Synopia quit" | "when Plumie quit" |
| status.ts:583 | "comes from Synopia's own process" | "this app's own process" |
| publisher.ts:98 | "the runs Synopia holds a pty for" | "Plumie holds a pty for" |
| publisher.ts:298 | "a Synopia-driven session" | "a Plumie-driven session" |
| publisher.ts:398 | "A run Synopia holds a pty for" | "Plumie holds" |
| publisher.ts:765 | "not in a session Synopia runs" | "Plumie runs" |
| publisher.ts:784 | "a status from Synopia's own process" | "Plumie's own process" |
| test/publisher.test.ts:50 | tmp prefix `synopia-publisher-` | `plumie-publisher-` |
| test/publisher.test.ts:505 | message 'no tab: Synopia runs it or nothing does' | "Plumie runs it..." |
| test/publisher.test.ts:513 | tmp prefix `synopia-ext-` | `plumie-ext-` |
| test/publisher.test.ts:816 | tmp prefix `synopia-publisher-` | `plumie-publisher-` |
| test/publisher.test.ts:866 | tmp prefix `synopia-shell-` | `plumie-shell-` |
| test/status.test.ts:698 | tmp prefix `synopia-ext-` | `plumie-ext-` |
| test/subagent-status.test.ts:24 | tmp prefix `synopia-resume-` | `plumie-resume-` |

events.ts and test/events.test.ts: no mention. Related, outside these files: `DEFAULT_APP = 'Synopia'` at identity.ts:31 (the default name that `APP` takes without `--app`), which publisher.ts:364 uses at runtime via `APP.name`. The user-visible toast says "Synopia couldn't read that result again" when the backend runs without `--app Plumie`. AGENTS.md says Plumie runs the same backend with `--app Plumie`, so the rename of the default is a decision for the identity module.
