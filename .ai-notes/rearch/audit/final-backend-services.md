# Final audit: backend chat services and the Agent SDK adapter

Branch rearch/2026-12-21. Read-only audit. Line numbers are the file's own.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/backend/src/status.ts | 504 | yes |
| app/backend/src/cards.ts | 323 | yes |
| app/backend/src/writer.ts | 367 | yes |
| app/backend/src/assess.ts | 474 | yes |
| app/backend/src/bundle.ts | 224 | yes |
| app/backend/src/agent-tools.ts | 143 | yes |
| app/backend/src/own-tools.ts | 107 | yes |
| app/backend/src/sdk.ts | 776 | yes |
| app/backend/src/prompt-content.ts | 73 | yes |
| app/backend/src/mcp.ts | 358 | yes |
| app/backend/dev/scripted-sdk.ts | 899 | yes |
| Total | 4248 | |

Also read: architecture.md (traceability, audit-bug section), requirements.md (the FR rows below), deviations.md (grepped for these files), audit/backend-sdk.md and audit/backend-status.md bug lists.

## Requirements
Rows are the traceability rows that name these files. "Page side" means the part outside these files, not audited here.

| ID | Code location | Status |
|---|---|---|
| FR-STORE-04, 05 (writer part) | writer.ts:132-183 `WrittenText` (seed, answer, dropWaiting, move, drop); `closed`/`rekeyed` 236-251 | implemented. The 500-chat bound is store.ts/sessions.ts. |
| FR-SES-03, 04 (sdk part) | sdk.ts:207-243 `buildOptions` (mode, effort, model), 460-477 setModel/setPermissionMode/setEffort, 710-731 `MODES`, `modeSettingsOf` | implemented |
| FR-SES-06 | writer.ts:18-26, 53-128, 185-367; sdk.ts:736-776 `writerOptions`, `oneShot` | implemented (20 s debounce, 2 min spacing, one at a time, forced-pressure pause, 60/90, 50 titles, 12,000 cap, tags neutralised, no tools/MCP/hooks/persistence) |
| FR-BOX-01, 02, 03, 10 (sdk part) | sdk.ts:483-486 `backgroundTasks(toolUseId)` for Send to background | implemented (rest is page) |
| FR-BOX-04 | prompt-content.ts:19-73 | implemented (5 MB, PNG/JPEG, tag order, duplicate tag refused) |
| FR-BOX-09 | sdk.ts:341-347 `interrupt`, 65 `CANCEL_QUEUED` | implemented |
| FR-NEED-07 | cards.ts:60-179 | implemented (FIFO, rules per chat, close vs quit, caps via `capRecord`, abort releases held via `drained`) |
| FR-NEED-08 | agent-tools.ts:59-107; own-tools.ts WORDS | implemented backend side. Card sentence is built by the page (web/js/card.js:51), see I3. |
| FR-BG-05 (sdk part) | sdk.ts:119-132 `cronsOf`, 219-225 Stop hook (helpers excluded by `agent_id`) | implemented |
| FR-STAT-01 | status.ts:149-461 | implemented |
| FR-PROC-06 (mcp part) | mcp.ts:349-358 `cliRunnerWith` over `runChild` | implemented |
| FR-SDK-01 | sdk.ts:36-59 | implemented |
| FR-SDK-02 | sdk.ts:207-243, 161-192 | implemented |
| FR-SDK-03 | sdk.ts:253-265, 291-336 | implemented (spawn `error` listener present at 256) |
| FR-SDK-04 | sdk.ts:341-393, 460-493 | implemented |
| FR-SDK-05 (sdk part) | sdk.ts:543-646 | implemented (menu.ts is the rest) |
| FR-SDK-06 | sdk.ts:533-539; agent-tools.ts:113-119; sdk.ts:501-512 | implemented |
| FR-SDK-07 | dev/scripted-sdk.ts | implemented. Code has more step kinds than the FR lists, see D2. |
| FR-CONN-01 | mcp.ts:122-341 | partial: backend strings still say "MCP" and "server", see B2 |
| FR-HAR-01 | bundle.ts | implemented (10 s tick is `Parts.read`, main.ts:367) |
| FR-HAR-02 | assess.ts | implemented (12/12/5 caps, verbatim quotes, `firstObject`, retry at start) |
| FR-ERR-01, 02, 03 (status part) | status.ts:11-23, 247-256, 103-119 | implemented |
| FR-REN-05 | own-tools.ts:6-13, 164-168 `currentRule`; store.ts:238 rewrites rules at load | implemented |
| FR-REN-06, 07 | bundle.ts:212 `DECIDED_HEADING` (same text as the base tag); store.ts:188 | implemented |
| NFR-01 | assess.ts `SmallFiles` async; bundle.ts:216 sync read | partial: see B3 |
| NFR-04 | writer.ts `closed`; assess.ts `MAX_FOLDERS`; mcp.ts `forget` | implemented |
| NFR-10 | mcp.ts:22, 217-236 one probe per folder; writer one at a time | partial, as deviations.md records (probe closes after 3 min, not right after the read) |

Audit-bug rows for these files (architecture.md "Audit bugs: where each is fixed"):

| ID | Code location | Status |
|---|---|---|
| backend-sdk B1 | sdk.ts:256 `p.on('error')` | implemented |
| backend-sdk B4, B5, B6 | mcp.ts:354 `runChild` (SIGTERM then SIGKILL in child.ts:41) | implemented |
| backend-sdk B7, B8 | prompt-content.ts:29-33, 56-61 | implemented |
| backend-sdk B9 | sdk.ts:167, 310-336 push returns false after end | implemented |
| backend-sdk B10, B11 | assess.ts:191-201 `firstObject`; 376-385 `consider` calls `next` | implemented |
| backend-sdk B12 | sdk.ts:599-601 comment; menu.ts:83 keeps one read in flight | implemented |
| backend-sdk B2, B3, B13 | creds.ts is gone (no file) | implemented |
| backend-sdk B14 | tests | not checked (test files out of scope) |
| backend-sdk B15 | scripted-sdk.ts:136-165 `records` cache | implemented |
| backend-session B8 | writer.ts:132 `WrittenText` | implemented |

Missing FRs: none.

## Leftovers
Each needs a code change (comment or tiny edit) unless it says otherwise.

Ids, dates and old R-numbers in comments (deviations.md says touched lines lost them; these were not touched). The old FR-HAR-03 to -08, FR-SES-20 and R-numbers have no row in the new requirements, so they will dangle after the Stage 6 fold.
- L1: writer.ts:19, 265-266 (dates, "resource plan, option A", "Plumie decision 54").
- L2: agent-tools.ts:1 (`R3.15, FR-SES-20`), 26 (`R3.3`).
- L3: bundle.ts:1 (`R3.17, FR-HAR-01 to -04`), 107 (`FR-HAR-08`), 110 (date), 183 (`FR-HAR-04`), 210 (date).
- L4: assess.ts:1 (`R3.17, FR-HAR-05 to -07`), 5, 7, 22 (dates), 67 (`FR-HAR-06`), 113 (`5.4`), 319 (`FR-HAR-08`).
- L5: mcp.ts:1 (`R5.15`), 6 (`NFR-10`), 10, 35, 48, 75, 347 (live-run ids `MC-1`, `MC-2`).
- L6: sdk.ts:12, 94, 245 (dates); 52 (`P2.5`); 106, 108, 203, 532 (`PL-2`, `SO-1`, `TL-1`); 307, 349, 479-480 (`R9.8`, `R9`); 320 (`R5.13`, date); 488 (`R9.4`, date); 546 (`FR-HAR-03`).
- L7: dev/scripted-sdk.ts:1 (`Q5`), 318, 324, 356, 555, 687 (live-run ids), 528 (`PG-1`), 779 (`MC-2`), 801 (`R3.11`).
- L8: prompt-content.ts:1 (`FR-BOX-04`) and mcp.ts:6 (`NFR-10`) cite valid new ids. Keep or drop by the rule on ids in code comments. Your call.

Stale or wrong pointers:
- L9: dev/scripted-sdk.ts:350 says "docs/Agent SDK.md, CON-SDK-12". Agent SDK.md has no such id. Point it at "Quirk: `task_started` comes late, and only to its own process" or drop it.
- L10: writer.ts:8 says "status.ts reads it" (`waiting`). Readers are publisher.ts:696 and session-state.ts:79.
- L11: own-tools.ts:47 says a title is "cut as a written title is (writer.ts)". The cut lives in text-limit.ts.

Dead or duplicate data:
- L12: cards.ts:102 sends `own: {header, wants, text, once}` and own-tools.ts WORDS builds `header`, `wants`, `once`. The page reads only `r.own` as a flag and `r.own.text` (web/js/card.js:51, 81, 99). The page words the sentence itself from a `__start_session$` regex. `header`, `wants`, `once` are dead on the wire. Needs a decision (I3).
- L13: writer.ts:267 `setPressure(p)` takes `{pressed, forced}`. `pressed` is never read. Needs a code change (type only).
- L14: assess.ts multi-source remains: `Kind = 'user'` (49), `Named`, `sources()` (440), `USER` scope, `scope` on decisions. Only one file is compared since 2026-12-01. The `harness` frame wire shape depends on `files`/`kind`, so no change without a page change. Info only.
- L15: Exports used only inside their own file (no other src, test or page use): `failureSentence`, `QuestionAnswer`, `forSession` (cards), `DEBOUNCE_MS`, `DecideResult`, `Findings`, `MAX_OVERLAPS`, `Parsed` (assess), `ID_WAIT_MS`, `defs` (agent-tools), `InputQueue`, `aliasesOf` (sdk), `CLI_TIMEOUT_MS`, `MCP_ACTIONS`, `ProbeFn` (mcp), `SessionScript`, `loadScript` (scripted-sdk). Harmless. Drop `export` if you want a tight surface.
- L16: test-only API kept on purpose: `Assessor.settled` (assess.ts:341, comment says tests), `Scripted.whenPlayed` (scripted-sdk.ts:823), `callServed` (agent-tools.ts:124). Not leftovers.
- L17: status.ts:139 `refreshing` maps to signed out. Kept on purpose per deviations.md. Not a leftover.

No unreachable branch found. Every exported function and class member checked by grep across app/ has a caller or a test.

Synopia, bat, dual backend, removed files: only the read-both names in own-tools.ts:6-13 (FR-REN-05). The words "fake" in sdk.ts:13, 35, 54, 276, 284 and assess.ts:243, writer.ts:47 mean test fakes, not the removed `--fake`. No mention of creds.ts, `seedTitle`, `--app`, same-backend.

## Doc and code mismatches
- D1: docs/architecture.md:339 names `status.ts` as owner of "status, word, light, mark, needs-you, stopped, review count, badge". Those moved to session-state.ts (architecture.md:60 says so; status.ts holds the status only). Doc changes.
- D2: requirements.md FR-SDK-07 lists step kinds "message, append, ask, call, retry, bash, crons, after, ago, writer". Code (scripted-sdk.ts:50-75) also has `send`, `mcp`, `description`, and the script has `assess`, `modes`, `mcp`, `menu`, `home` (76-101). `writer` is a script field, not a step. Requirement text changes.
- D3: docs/architecture.md:66, 71, 83, 84 still carry `Q6`, `R5.15`, `R3.17`, `FR-HAR-0x`, `2026-12-0x` for cards, mcp, bundle, assess. Stage 6 fold removes them. Doc changes.
- D4: docs/Claude Code terminals.md:144 says "bang.ts and creds.ts use it". creds.ts is deleted. Outside these files, noted for the doc pass.
- D5: requirements.md FR-NEED-08 says the card reads "Claude wants to start a new chat to continue this work." That text is in web/js/card.js:51, not in own-tools.ts WORDS (`wants: 'start a new session'`). Code is right for the user; the FR location needs the page file.

## Model names
- N1: none. grep for claude-opus, claude-sonnet, claude-haiku, opus-4, sonnet-4, haiku-4, claude-3 across the eleven files finds nothing. Aliases only: writer.ts:329 `'haiku'`, assess.ts:12 and 414 `'sonnet'` (defaults, also in store.ts:152). No repo rule text on model names was found in AGENTS.md or notes, so `unverified` whether bare aliases are allowed. Check: read the rule the caller means.
- Personal or day-job data: none. grep for home paths, emails, URLs, ticket-like ids, employer words found only invented values (`/Users/fixture`, `*.example.test`).

## Bugs
- B1 [low, unverified]: writer queue entries are not rekeyed. writer.ts:246-251 moves `last` only; `queue` (289) and `again` (288) keep the old id. `write()` (318-321) then reads `title(oldId)`, which is `undefined` after an id swap (main.ts:206 uses `publisher.meta(sid)`, no alias lookup), and returns with no call. Scenario: a chat's id changes while its id waits in the queue (spacing wait up to 2 min, or another call running) -> no title or Now line until the next turn end. Check: a writer test that calls `rekeyed` while the id is queued.
- B2 [low]: backend strings shown to people say "MCP", "server" and "session". mcp.ts:28 `TERMINAL_NOTE`, 29 `NO_CONTROL`, 148 "doesn't know that MCP action". FR-CONN-01 says no "MCP" or "server" words. The panel replaces the two notes with its own text (mcp-panel.js:47-48), but `act()` returns `TERMINAL_NOTE` as the ack error (146) and the page may toast it. Scenario: a stale click on a terminal-held chat -> toast with "MCP servers". Needs a code change (reword, and test/mcp.test.ts:219-221 pins it).
- B3 [low]: unbounded synchronous read on the loop. bundle.ts:216 `readFileSync(CLAUDE.md)` runs at each process start with no size cap. assess.ts caps its read at 64 KB (MAX_FILE). NFR-01 allows sync work on small files only. Scenario: a multi-MB CLAUDE.md -> loop stall at every chat start. Needs a code change (cap, or reuse the assessor's async read).
- No other defect found. Checked and clean: status.ts timers (`armStale` cancels when not watching), cards.ts abort and quit paths, mcp.ts probe ownership, sdk.ts close/end/exit ordering, scripted-sdk clock restore in `atomically`.

## Improvement notes
- I1: assess.ts `parseReply` accepts a topic up to 60 and why up to 160 characters (219-220) while the prompt asks 40 and 120 (148, 151). Harmless slack.
- I2: bundle.ts `appendFor` and assess.ts read the same CLAUDE.md twice at a start (sync and async). One read would remove B3.
- I3: the card words for Plumie's own tools exist twice (own-tools.ts WORDS and card.js). `wake_session` shows on the page as "do a step called “Wake session”", not the backend's "wake a chat". Pick one owner.

## Open questions
- Q1: keep requirement ids in code comments (L8), or strip all (L1 to L7)?
- Q2: B2: reword the backend strings now, or leave them because the page covers the usual path?
