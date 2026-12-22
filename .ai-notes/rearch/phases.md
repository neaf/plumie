# Phases

Plumie, 2026-12-21. Built from `architecture.md` and `requirements.md`. 27 phases; the plan ends with the last code phase (26) and the history scrub (27), an orchestrator step. Stage 6 (cleanup, the requirements fold of FR-DOC-01, the traceability audit) is not a phase here.

## Rules for every phase

- Precondition for Phase 2 onward: main is green (`app/check.sh --page` and CI), the red-main fix (branch fix/red-main, a2487e6) is merged and the base re-taken (FR-TOOL-09). Before each phase, the orchestrator says how far main has moved.
- Each phase leaves `app/check.sh --page` green (four pass lines until Phase 2, five after) and every kept requirement working. A phase that changes the wire bumps `VERSION` and updates the goldens in the same commit.
- Old code goes in the phase that replaces it. Synopia words in every file a phase touches go in that phase (FR-REN-09), except the read-both names of FR-REN-03 to FR-REN-06. "Words only" lists files touched only for such renames (temp prefixes, test titles, comments); they are cheap and do not count toward the 15-file budget.
- Comments follow docs-style: why, with a link to the topic doc section; no decision or finding ids, no dated history (docs-plan.md "Code comments").
- While working: `app/check.sh --changed`; once before the merge: `app/check.sh --page`. Heavy runs queue machine-wide.
- "Hot" names files that feature work on main touched most since 2026-12-07 (git log): app.css 27 commits, transcript.js 15, composer.js 15, run.sh 11, chats.mjs 10, chat-head.js 9, session.ts 8, protocol.js, marks.js, main.js 6, sessions.ts 6, router.ts 5, rail.js 5, test-api.js 5. A phase with hot files merges main first and keeps its change to them small.
- Manual checks: none (baseline.md). What automated checks cannot cover goes to deviations.md "Not verified".
- A phase that lists a budget runs `PLUMIE_BUDGETS=1 app/check.sh` (Phase 3: the budgets run alone after the fast parts, about 10 s); the names are those in `app/backend/test/budgets.test.ts` `BOUNDS`. A phase that touches transcript.ts, transcript.js or their parts keeps the items and log goldens unchanged, or updates them with `PLUMIE_GOLDEN=update` and says why.
- A K check from requirements.md that reproduces is committed in Phase 2 as a `todo` test naming its phase; that phase turns it into a plain test.

## Phase 1: Topic docs from audit facts
Goal: every external fact the code depends on is in its topic doc, in the docs-style quirk form, before any code moves.
Covers: CON-SDK-01..13, CON-CC-01..08, CON-MAC-01..06, CON-WK-01, CON-BAT-01, CON-CHROME-01, CON-NODE-01, FR-DOC-02 (topic docs), FR-TOOL-12 (the item in docs/macOS.md)
Touches: docs/Agent SDK.md, docs/Claude Code transcripts.md, docs/Claude Code terminals.md, docs/Daemon files.md, docs/macOS.md, docs/WKWebView and AppKit.md, docs/Page checks.md, docs/bat.md (new), docs/architecture.md (its adapter facts replaced by links), DEVELOPMENT.md (facts replaced by links), prototype/shell-inventory.md
Deletes: prototype/shell-inventory.md
Sources: the "External facts and quirks" section of every audit, requirements.md "Constraints from external systems", facts held in code comments (copied, code untouched), DEVELOPMENT.md, docs/architecture.md, shell-inventory.md.
Hot: none.
Verify: `app/check.sh` (docs only: four pass lines); `grep -ril synopia docs/*.md` lists only the requirement docs, architecture.md and the read-both names.
Manual checks: none.
Exit: each CON-* item has a section with symptom, cause, workaround, code location by symbol and a source or `unverified`; no history wording; the item of audit/daemon-and-shell.md D17 is gone from docs/macOS.md; shell-inventory.md deleted.

## Phase 2: Type check, merge guard, K checks
Goal: the test harness catches type errors and lost merge lines, and the ten unverified findings are settled.
Covers: FR-TOOL-01, FR-TOOL-03, FR-TOOL-04, FR-TOOL-05, FR-TOOL-06, FR-SES-09 (the `bang.running` fix), NFR-19, K1..K10
Touches: app/backend/package.json (typescript dev dependency, `npm test` unsets `PLUMIE_SESSION`), app/backend/package-lock.json, app/backend/tsconfig.json (new), app/check.sh (tsc before the backend tests; part `merge`), .github/workflows/check.yml (job `merge-guard` before `linux`, `fetch-depth: 0`; the macos filter of build-and-tooling B9), app/web/dev/merge-guard.mjs (new), app/web/test/merge-guard.test.js (new: throwaway repo, hand-resolved merge that drops a line), docs/Merge guard.md (new), AGENTS.md (five pass lines, merge guard command), app/backend/src/session.ts (line 755 reads the run's `running`), app/backend/test/k-checks.test.ts (new: K1, K2, K3, K4, K5, K9, K10), app/web/dev/cdp/keys.mjs (K6: Esc with the chat menu open during a turn), app/web/dev/cdp/preview.mjs (K8: the path's text order in `.pv-path`)
Deletes: none
Hot: session.ts (one line), AGENTS.md.
Verify: `npx --prefix app/backend tsc -p app/backend` exits 0; `node --test app/web/test/merge-guard.test.js`; `app/web/dev/cdp/run.sh keys preview`; `app/check.sh --page` (five pass lines); a CI run on the phase's pull request shows `merge-guard` passing.
Manual checks: none.
Exit: tsc runs in check.sh and CI and passes (the number of type errors today is `unverified`; settle by running tsc first; if more than about 20 outside session.ts:755, start with the narrowest flags that pass and list each relaxed flag in deviations.md); the merge guard fails its synthetic bad merge and passes on main's last 50 merges; each K check is a passing test or a `todo` naming its phase (K1, K2 and K9: 20; K3: 12; K4: 17; K5: 21; K6 and K8: 25; K10: 13); K7 goes to deviations.md "Not verified" (needs WKWebView).

## Phase 2b: The merge guard also checks plain commits (orchestrator amendment, 2026-12-21)
Goal: the guard catches the 2026-12-11 incident: 5191a05 is a plain commit (one parent) that removed 70 lines its parent 2b75b76 had just added (verified by the orchestrator: the intersection of 2b75b76's added lines and 5191a05's removed lines). A guard on merges only misses it.
Covers: FR-TOOL-03 (extended to non-merge commits)
Touches: app/web/dev/merge-guard.mjs, app/web/test/merge-guard.test.js, docs/Merge guard.md, app/check.sh and .github/workflows/check.yml only if the commit range they pass changes
Method: first measure on main's history (all non-merge commits): for each commit, the lines it removes that one of the N commits before it added (N in 1..10), with how many such commits a rule would flag. Choose N and a threshold (and an opt-out the commit message can carry, such as a `Drops: <hash>` trailer) so that 5191a05 fails and the false-positive rate on main's history is low; record the numbers and the chosen rule in docs/Merge guard.md and deviations.md.
Verify: `node --test app/web/test/merge-guard.test.js` with a new case built from a plain commit that drops its parent's lines; the guard run over main's history flags 5191a05; `app/check.sh` (fast parts).
Exit: the guard fails on 5191a05 and on the synthetic case; the false-positive list on main is in deviations.md.

## Phase 3: Characterization tests and budgets
Goal: goldens that the three splits must keep byte for byte, and one budgets file that measures the performance and memory NFRs.
Covers: NFR-01, NFR-02, NFR-03, NFR-04, NFR-05, NFR-06, NFR-07, NFR-09, NFR-16 (measured), FR-SIDE-06
Touches: app/backend/test/items-golden.test.ts (new: every fixture tree's items, agents and background through `Transcript`, as JSON), app/backend/test/golden/items/ (new data), app/backend/test/support/big-transcript.ts (new: a generated 55 MB transcript and a 140-helper session), app/backend/test/budgets.test.ts (new), app/web/test/log-golden.test.js (new: the log's `[key, html]` blocks for fixture items), app/web/test/golden/log/ (new data), app/web/test/no-scrollbar.test.js (new: no scrollbar rule on the sidebar's selectors), app/web/test/stub-dom.js (only if the log golden needs more stubs), docs/Page checks.md ("Budgets")
Deletes: none
Budgets, one line each `budget <name>: <value> (bound <b>)`: 50 MB parse time; heap per open 55 MB session; ack gap while that file opens with a result arriving; map sizes after 200 chats opened and closed; state.json write time with 500 chats and 10 drafts; stream bytes for a 20 kB reply; flush time on the 140-helper session; file-system calls per second with 20 open chats (a wrapped `fs`); daemon start to ready. Bounds start at the NFR's number or twice today's value; the phase that fixes one tightens it.
Hot: none.
Verify: `app/check.sh` (budgets inside the backend part if under 10 s in total, else opt-in by one env switch and run by every phase that lists a budget); `app/check.sh --page`.
Manual checks: none.
Exit: goldens pass on today's code; every budget prints its value; the values are recorded in deviations.md as the baseline.

## Phase 4: Page checks, part 1: shared helpers and fixed folders
Goal: page checks report missed clicks and failures, share no folder between parallel runs and read no source file as a fixture.
Covers: FR-TOOL-02, FR-TOOL-07, FR-TOOL-08, FR-REN-08 (check globals)
Touches: app/web/dev/cdp/helpers.mjs (`clickOn` reports a miss; `__syn*` globals renamed), app/web/dev/cdp/cdp.mjs (globals), words.mjs (exit code), chats.mjs, agenttools.mjs, find.mjs (screenshots under the state folder or `PLUMIE_SHOTS`), preview.mjs and restore.mjs (an invented fixture file instead of `open.ts`; preview's send count), titles.mjs and restore.mjs (wait for the old backend's exit or fail), asks.mjs (badge waits), close.mjs (fake clock), rail.mjs (header menu with Change folder… and Change mode…, unless fix/red-main did it; distinct check names), states.mjs (minutes from the script's clock), app/backend/test/fixtures/ (one invented preview file), docs/Page checks.md (the rules)
Deletes: none
Hot: chats.mjs, asks.mjs, helpers.mjs, rail.mjs.
Verify: `app/web/dev/cdp/run.sh helpers words chats agenttools find preview restore titles asks close rail states` (the suites named), then `app/check.sh --page`.
Manual checks: none.
Exit: audit items page-suites-1 B1-B4, page-suites-2a B1, B3, B8, page-suites-2b B1, B6, B9 fixed; `grep -rn "__syn" app/web` empty; `grep -rn "open.ts" app/web/dev/cdp` empty.

## Phase 5: Page checks, part 2: counts, clocks and missing checks
Goal: checks that count sends tolerate unrelated frames, and the checks that were computed but never asserted assert.
Covers: FR-TOOL-07, NFR-11 (renderer RSS printed per cycle)
Touches: app/web/dev/cdp/sendnow.mjs, wake.mjs, bang.mjs (the no-scroll check on a waiting run), bigchat.mjs (typed text reached the box), memory.mjs (ps and lsof errors reported; renderer RSS printed per cycle), made.mjs, mcp.mjs, motion.mjs, queued.mjs, scroll.mjs (drop the shell-view branch), sandboxes.mjs, schedule.mjs, replies.mjs
Deletes: the shell-view branch of scroll.mjs (DROP-10)
Hot: sendnow.mjs, queued.mjs, motion.mjs.
Verify: `app/web/dev/cdp/run.sh sendnow wake bang bigchat memory made mcp motion queued scroll sandboxes schedule replies` (bang on the Mac), then `app/check.sh --page`.
Manual checks: none.
Exit: page-suites-1 B5, B6, page-suites-2 memory rss, page-suites-2a B2, B4-B7, page-suites-2b B2-B5, B7, B8 fixed.

## Phase 6: Plumie names in tooling
Goal: the test and tool env names are `PLUMIE_*` in one change with check.sh.
Covers: FR-REN-08, FR-PROC-07, FR-TOOL-06
Touches: app/check.sh (`PLUMIE_TEST_RUN`, `PLUMIE_TEST_LEDGER`; unsets `PLUMIE_SESSION` only), app/backend/package.json (`plumie-backend`), app/backend/package-lock.json, app/backend/test/support/procs.ts, app/backend/test/end/leaks.test.ts, app/backend/test/bang.test.ts (`PLUMIE_BANG_T`), app/backend/test/protocol-golden.test.ts (`PLUMIE_GOLDEN`), app/backend/test/scripted-sdk.test.ts, app/backend/test/login-env.test.ts, docs/Page checks.md (names: "Backend tests" and "Tests never carry a session's mark" name `SYNOPIA_GOLDEN`, `SYNOPIA_TEST_RUN`, `SYNOPIA_TEST_LEDGER`, `SYNOPIA_SESSION`; after this phase `grep -i synopia "docs/Page checks.md"` is empty)
Deletes: none
Hot: none.
Verify: `app/check.sh` (the leak guard passes), `grep -rn "SYNOPIA_" app --exclude-dir=node_modules` lists only identity.ts, sdk.ts and agent-tools.ts (Phase 8 removes them).
Manual checks: none.
Exit: backend-processes B11 fixed; no `SYNOPIA_*` tooling name remains.

## Phase 7: Read the old names
Goal: names that live in transcripts and state.json read right under both names before the identity changes.
Covers: FR-REN-04, FR-REN-05, FR-REN-06
Touches: app/backend/src/claude-jsonl.ts (writes `<plumie-moved`, reads both), app/backend/test/claude-jsonl.test.ts, app/backend/src/own-tools.ts (new: `fullName`, `stepOf`, `sessionOf`, `cardOf` from agent-tools.ts, matching both server ids), app/backend/src/agent-tools.ts, app/backend/test/agent-tools.test.ts, app/backend/src/transcript.ts (imports from own-tools.ts), app/backend/src/store.ts (`mcp__synopia__*` rules and choice `synopia` rewritten at load), app/backend/test/store.test.ts, app/web/js/transcript.js (`connOf` treats both ids as Plumie's own), app/web/test/transcript.test.js, app/backend/test/sessions.test.ts (an old transcript with `mcp__synopia__start_session`), app/backend/test/scripted-sdk.test.ts (imports `fullName` from agent-tools.ts since Phase 6: words only, the import follows `fullName`), docs/Claude Code transcripts.md ("Plumie's own context lines")
Deletes: `isOurs` (agent-tools.ts)
Hot: transcript.js (one function), sessions.test.ts.
Verify: `app/check.sh --changed`, then `app/check.sh --page`.
Manual checks: none.
Exit: a fixture written under the old names shows own-tool steps, the moved line and rules as Plumie's; the type cycle through agent-tools.ts is gone (`tsc` passes; the import scan finds no cycle).

## Phase 8: One identity: Plumie
Goal: Plumie's identity is constants; the second identity, its switch and the two-repo rule go.
Covers: FR-REN-01, FR-REN-02, FR-REN-03, FR-REN-07, FR-REN-09 (AGENTS.md, same-backend.sh), FR-REN-10, FR-PLAT-06, FR-PLAT-14, DROP-01
Touches: app/backend/src/identity.ts, app/backend/test/identity.test.ts, app/backend/src/main.ts (flags `--app`, `--fake`, `--dry-open` removed), app/shell/Backend.swift (no `--app`, always `--state-dir`), app/dev.sh, app/web/dev/cdp/backend.sh, app/backend/test/daemon-harness.ts, app/backend/test/upgrade.ts (from a pre-rename base: the successor is refused, the old daemon stays and logs the cause, a fresh start then works and keeps state.json), app/backend/test/assess.test.ts, app/backend/test/sessions.test.ts (the named-identity case goes), app/backend/test/transcript.test.ts, app/backend/test/agent-tools.test.ts, app/backend/test/login-env.test.ts (reads `APP.envBegin` since Phase 6: keep it pointing at the identity's begin marker), AGENTS.md ("Working on Synopia" title and the same-backend lines), app/backend/dev/same-backend.sh, docs/Daemon files.md (the one-time recovery)
Deletes: app/backend/dev/same-backend.sh; `DEFAULT_APP`, `identityFrom`, `APP_ERROR`, the `SYNOPIA_SESSION` mark
Hot: main.ts, sessions.test.ts.
Verify: `app/check.sh --page`; `app/check.sh --shell` on the Mac; `app/backend/test/upgrade.sh rearch-base-2026-12-21` prints its pass line for the refused-then-fresh path; `grep -rn "synopia\|Synopia" app/backend/src/identity.ts app/backend/src/main.ts app/shell` empty.
Manual checks: none (the author's one-time "Stop All Work…" and relaunch after rebuilding is recorded in deviations.md; open question 1).
Exit: backend tests run as Plumie with no switch; `--app` is an unknown flag (exit 2); same-backend.sh and its AGENTS.md lines are gone.

## Phase 9: Drop the typed sign-in refresh
Goal: the Synopia-only refresh path and its frames leave the backend.
Covers: DROP-02, FR-STAT-01 (without `refreshing`), FR-ERR-02
Touches: app/backend/src/creds.ts, app/backend/test/creds.test.ts, app/web/dev/cdp/creds.mjs, app/web/dev/cdp/run.sh (suite list), app/backend/src/main.ts, app/backend/src/sessions.ts (`refreshing`, `refreshed`), app/backend/src/session.ts (`credentialsRefreshed`, the resume after a refresh), app/backend/src/status.ts (`refreshing`), app/backend/test/status.test.ts, app/backend/src/sdk.ts (refresh readers), app/web/js/protocol.js (`creds`, `credsSave`, `credsCancel` out of the schema), app/web/js/main.js (the `creds` comment), docs/Agent SDK.md (refresh facts marked as not used)
Deletes: app/backend/src/creds.ts, app/backend/test/creds.test.ts, app/web/dev/cdp/creds.mjs
Hot: session.ts, sessions.ts, main.ts, main.js, protocol.js, run.sh.
Verify: `app/check.sh --page` (the suite count drops by one); hello golden unchanged.
Manual checks: none.
Exit: `grep -rn "creds\|Creds" app/backend/src app/web/js` empty except unrelated words; backend-sdk B2, B3, B13 gone with the code.

## Phase 10: Pure transcript helpers out of transcript.ts
Goal: types, step display and image headers become pure modules; the reducer keeps only reducing.
Covers: FR-READ-03 (display parts), FR-READ-09 (cuts), FR-LOG-03 (step lines), NFR-04 (diff bytes)
Touches: app/backend/src/transcript.ts, app/backend/src/transcript-types.ts (new), app/backend/src/step-display.ts (new: `toolLine`, previews, diffs capped by lines and bytes per line, `clip` on code points), app/backend/src/image-header.ts (new: WebP start code and VP8L signature checked), app/backend/src/claude-jsonl.ts (gains the `!` record format from bang.ts), app/backend/src/bang.ts, app/backend/src/task-output.ts, app/backend/src/file-refs.ts, app/backend/src/thumbs.ts, app/backend/src/session.ts and status.ts (imports only), app/backend/test/step-display.test.ts (new), app/backend/test/transcript.test.ts
Words only: app/backend/test/images.test.ts (also the shared `png()` helper)
Deletes: the moved code in transcript.ts and bang.ts
Hot: session.ts (imports).
Verify: items golden and log golden unchanged; `app/check.sh --page`.
Manual checks: none.
Exit: backend-transcripts B3, B4, B13, B14 fixed; no module imports image or display helpers from transcript.ts; the `task-output.ts` type import from transcript.ts goes through transcript-types.ts.

## Phase 11: Transcript reducer split
Goal: transcript.ts becomes a facade over tool, ledger, background and helper parts with explicit links and a change notifier.
Covers: FR-READ-03, FR-READ-04, FR-READ-05, FR-BG-07 (helper liveness), FR-LOG-13, NFR-02, NFR-04 (monitor events), NFR-07 (agents cached)
Touches: app/backend/src/transcript.ts, app/backend/src/transcript-tools.ts (new), app/backend/src/task-ledger.ts (new), app/backend/src/transcript-background.ts (new: monitor events in a ring with a byte budget), app/backend/src/transcript-agents.ts (new: `agents()` cached per revision), app/backend/src/claude-jsonl.ts (task notes from notification and system bodies and queued notification records only; summaries with `<` read whole), app/backend/test/transcript.test.ts, app/backend/test/transcript-tools.test.ts (new), app/backend/test/transcript-agents.test.ts (new), app/backend/test/transcript-background.test.ts (new), app/backend/test/subagent-status.test.ts, app/backend/test/claude-jsonl.test.ts
Deletes: `ReadState`'s 90-field bag (split by owner), `refreshTool`'s loop over all helpers
Hot: none.
Verify: items golden unchanged; budgets "50 MB parse" and "flush time" no worse; `app/check.sh --page`.
Manual checks: none.
Exit: backend-transcripts B1, B10 fixed; transcript.ts under about 700 lines; each part has its own test file; monitor events bounded in bytes.

## Phase 12: Transcript reading
Goal: reading files costs bounded file-system work, never throws out of a timer, and forgets closed chats.
Covers: FR-READ-01, FR-READ-02, FR-READ-06, FR-READ-07, FR-READ-08, FR-READ-09, FR-LOG-04 (made-file checks), FR-LOG-06 (backend side), FR-LOG-08, NFR-01, NFR-04, NFR-09
Touches: app/backend/src/transcripts.ts, app/backend/src/transcript-files.ts (new: find with back-off, re-reads by span, mtime, session folder), app/backend/src/tail.ts (slice ending at EOF records size and signature; newline search in the read part only; helper metas stat'ed only when the folder's stamp changes; watch events debounced), app/backend/src/file-refs.ts (forget on close; protected-folder guard on the real path), app/backend/src/made-files.ts (forget on close; incremental list; a throwing check settles), app/backend/src/thumbs.ts (one `sips` per image for concurrent requests; cache keyed by ref first), app/backend/src/find.ts, app/backend/test/transcripts.test.ts, app/backend/test/tail.test.ts, app/backend/test/file-refs.test.ts, app/backend/test/made-files.test.ts, app/backend/test/thumbs.test.ts
Words only: app/backend/test/find.test.ts, app/backend/test/task-output.test.ts, app/backend/test/images.test.ts
Deletes: `Transcripts.pathOf`, `Tailer.catchingUp` and `skipped` outside tests, `mtimeOf` export (DROP-10)
Hot: none.
Verify: K3 test plain (no longer `todo`); budgets "fs calls per second", "map sizes after 200 chats", "ack gap during a 55 MB open" within their bounds; `app/check.sh --page`.
Manual checks: none.
Exit: backend-transcripts B2, B5-B9, B11, B12 fixed; a closed chat leaves no entry in file-refs, made-files or thumbs maps.

## Phase 13: Status and fan-out
Goal: status derivation and output views leave their hosts; a flush costs what changed and one failure blocks nothing.
Covers: FR-WIRE-04, FR-WIRE-12, FR-WIRE-13, FR-WIRE-14, FR-WIRE-15, FR-WIRE-16, FR-STAT-01, FR-STAT-02, FR-STAT-04, FR-PLAT-04, NFR-07, NFR-15, NFR-21
Touches: app/backend/src/status.ts, app/backend/src/session-state.ts (new: `sessionState`, `commandOf`, `backgroundOf`, badge, quit summary; no timer armed by a read), app/backend/src/publisher.ts (per-session `try` with re-queue; meta built only for changed sessions; 60 s recheck only for running or transcript-only states; `since` and `working` pruned on reset and close), app/backend/src/output-views.ts (new: appends coalesced per tick within a byte budget; `!` run frames as appends), app/backend/src/server.ts (serialise once; `sendStream`), app/backend/src/main.ts (wiring), app/backend/test/status.test.ts, app/backend/test/session-state.test.ts (new), app/backend/test/publisher.test.ts (fake clock), app/backend/test/output-views.test.ts (new), app/backend/test/server.test.ts
Words only: app/backend/test/subagent-status.test.ts
Deletes: the moved code in status.ts and publisher.ts
Hot: publisher.ts, main.ts.
Verify: K10 test stays passing (did not reproduce: plain since Phase 2); budget "flush time on the 140-helper session" tightened to its new value; protocol goldens unchanged; `app/check.sh --page`.
Manual checks: none.
Exit: backend-status B1-B5, B8 fixed; seams B4 (backend side) fixed; publisher.ts under about 650 lines.

## Phase 14: Wire 11: acks with results, dead frames gone
Goal: an action's ack carries its result, every request gets a reply, dead protocol paths go, and no page action waits for ever.
Covers: FR-WIRE-05, FR-WIRE-07, FR-WIRE-08, FR-WIRE-09, FR-WIRE-11, FR-WIRE-17, DROP-03, NFR-21
Touches: app/web/js/protocol.js (`VERSION` 11; field parsers; frames removed), app/backend/src/router.ts, app/backend/src/folders.ts (`complete` path), app/backend/src/made-files.ts (`ready`), app/backend/src/ui-state.ts (`mode`, `openBg`, `diffs`), app/web/js/connection.js (15 s ack timeout; `done(result)`), app/web/js/main.js (selects by the ack's sid; `want.new`, `want.open` go), app/web/js/past-chats.js, app/web/js/new-chat.js, app/web/js/mcp-panel.js (shows a failed reply), app/web/js/test-api.js, app/backend/test/router.test.ts (real router options), app/backend/test/ui-state.test.ts, app/backend/test/protocol-golden.test.ts and test/golden/*.json, app/web/test/connection.test.js
Words only: app/web/js/made-files.js (comment)
Deletes: page frames `listFolders`, `completeFolder`, `fileRead`; server frames `folders`, `completion`; `files.ready`; UI-state fields `mode`, `openBg`, `diffs`
Hot: protocol.js, router.ts, main.js, test-api.js.
Verify: `app/check.sh --page`; a page with a stale version reloads once (connection.test).
Manual checks: none.
Exit: seams B1, B2, B5, web-app B2, backend-server-tests B1, B2 fixed; `grep -rn "want\.\(new\|open\)" app/web/js` empty.

## Phase 15: Session split, part 1: types, stream, outbox, idle, settings
Goal: the free-standing parts of session.ts leave it; the stream preview sends appends.
Covers: FR-LOG-11, FR-BOX-07, FR-BOX-08, FR-SES-03, FR-SES-04 (backend), FR-SES-13, FR-BG-05, FR-WIRE-05 (VERSION 12), NFR-06
Touches: app/backend/src/session.ts, app/backend/src/session-types.ts (new; `resolveModel`), app/backend/src/stream-preview.ts (new: `stream {sid, text, from}` every 50 ms at most), app/backend/src/outbox.ts (new: one clock; give-back by uuid), app/backend/src/idle.ts (new), app/backend/src/chat-settings.ts (new), app/backend/src/publisher.ts (imports from session-types.ts; `SessionMeta`, `Shown`, `ModeView` move there too; stream via `sendStream`), app/backend/src/server.ts (`sendStream(sid, full, from)`, moved here from Phase 13: its append form needs `stream.from`), app/web/js/protocol.js (`VERSION` 12, `stream.from`), app/web/js/state.js (stream append), app/backend/dev/scripted-sdk.ts (`startIdle` moves here), app/backend/test/session.test.ts, app/backend/test/send-now.test.ts, app/backend/test/stream-preview.test.ts (new), app/backend/test/protocol-golden.test.ts and goldens
Words only: app/backend/test/fixtures/claude-ext/sdk-script.json (`about` text)
Deletes: the moved code in session.ts; `startIdle` in session.ts
Hot: session.ts, protocol.js.
Verify: budget "stream bytes for a 20 kB reply" grows linearly (bound set from it); flicker and stream suites (`app/web/dev/cdp/run.sh flicker stream`); `app/check.sh --page`.
Manual checks: none.
Exit: backend-session B6, B10 fixed; the type cycle publisher.ts to session.ts gone; a dropped stream frame is followed by a full one (server test).

## Phase 16: Session split, part 2: bash mode, take-over, one teardown
Goal: session.ts keeps the state machine and the input hub; every end of a process runs one teardown.
Covers: FR-SES-01, FR-SES-05, FR-SES-09, FR-SES-11, FR-SES-12, FR-BOX-05, FR-NEED-07
Touches: app/backend/src/session.ts (`teardown(kind)`; `next` start intent; `start()` refuses a closed chat; `rekeyTo`), app/backend/src/bash-mode.ts (new), app/backend/src/takeover.ts (new), app/backend/src/cards.ts (close on stop), app/backend/src/sessions.ts (`rekeyTo` instead of field writes), app/backend/test/session.test.ts, app/backend/test/takeover.test.ts, app/backend/test/cards.test.ts, app/backend/test/bash-mode.test.ts (new: stop with a running `!`, folder move with a foreground `!`), app/backend/test/sessions.test.ts
Deletes: `moveNext`, `wakeNext`, `forkNext`; the hand-written teardown lists in `onExit`, `yieldTo`, `close`, `stop`
Hot: session.ts, sessions.ts.
Verify: `app/web/dev/cdp/run.sh bang queued sendnow wake peers` (bang on the Mac), then `app/check.sh --page`.
Manual checks: none.
Exit: backend-session B1, B3, B11 fixed; session.ts under about 850 lines; no field outside session.ts writes `Session.id` or `placeholder`.

## Phase 17: Sessions, writer and state ownership
Goal: each state.json field has one writer, closed chats keep bounded data, and per-id maps are pruned.
Covers: FR-STORE-01..05, FR-SES-06, FR-SES-10, FR-SES-14, FR-SES-17, NFR-04, NFR-05
Touches: app/backend/src/store.ts (bound of 500 closed chats over every per-session field; compact JSON; reviewed marks and capped records without whole copies), app/backend/src/sessions.ts (reset to its own id raises nothing; placeholder peers kept; id waits, recent rows and aliases pruned), app/backend/src/writer.ts (owns `written` incl. seeding; every tag form neutralised; `last` and timers pruned on close), app/backend/src/layout.ts (words), app/backend/src/session.ts (peer report as a callback), app/backend/test/store.test.ts, app/backend/test/sessions.test.ts, app/backend/test/writer.test.ts, app/backend/test/titles.test.ts, app/backend/test/chats.test.ts, app/backend/test/layout.test.ts
Deletes: `seedTitle` writes outside writer.ts
Hot: sessions.ts, session.ts.
Verify: K4 test plain (fixed here if it reproduced); budgets "state.json write" and "map entries after 200 chats" within bounds (the latter is 200 today, all `Sessions.recent`: once recent rows are pruned, lower its bound in `BOUNDS`); `app/check.sh --page`.
Manual checks: none.
Exit: backend-session B4, B5, B7, B8, B9, backend-server B1-B3 fixed; the ownership table of architecture.md holds (one writer per field, checked by a grep in the test).
Note (Phase 16, deviations.md): session.ts is 1119 lines, not under 850. `id` and `placeholder` change only through `Session.rekeyTo`, which also hands back a new chat's model choice (no `Session.choice` any more). The peer part (`notePeer`, `peerOrigin`, the peer marking in `wake`) can leave session.ts with the callback here, if that is the cleaner cut.

## Phase 18: Processes and the process table
Goal: one process listing per tick serves every reader, trees build in linear time, and every child command settles.
Covers: FR-PROC-01, FR-PROC-02, FR-PROC-03, FR-PROC-04, FR-PROC-06, FR-BG-06, FR-BG-07 (leftovers), NFR-08
Touches: app/backend/src/macos.ts (process table, shared listing), app/backend/src/child.ts (new), app/backend/src/reap.ts (linear `treeOf`; `kill -0` polling), app/backend/src/resources.ts (`taskpolicy` in small parallel batches), app/backend/src/detached.ts (fresh members at stop; SIGKILL awaited; closed chats pruned; a Bash event during a scan gets a fresh look), app/backend/src/leftovers.ts (whole command and start), app/backend/src/cli-terminals.ts (minimum scan interval; changed files read only; dead pids evicted), app/backend/src/orphans.ts, app/backend/test/macos.test.ts, app/backend/test/child.test.ts (new), app/backend/test/reap.test.ts, app/backend/test/detached.test.ts, app/backend/test/leftovers.test.ts, app/backend/test/cli-terminals.test.ts
Words only: app/backend/test/resources.test.ts
Deletes: the separate `ps` calls of resources, detached and leftovers
Hot: none.
Verify: `app/check.sh` on the Mac (macOS-only tests); `app/web/dev/cdp/run.sh detached resources` on the Mac; `perf/processes.mjs` is manual: its idle CPU goes to deviations.md "Not verified" unless the author runs it.
Manual checks: none.
Exit: backend-processes B5, B7, B9, B10 fixed; a unit test counts one listing per tick for three readers.

## Phase 19: `!` output and terminals
Goal: a `!` run's output costs work in proportion to each chunk, and terminal frames and cuts are bounded and clean.
Covers: FR-BOX-06, FR-PROC-05, FR-LOG-18, NFR-15
Touches: app/backend/src/bang.ts (plain text kept incrementally with a carry for an open escape; cut by plain size; raw dropped after the cut), app/backend/src/pty.ts (literal `^D` kept), app/backend/src/terms.ts (frames bounded per tick; cuts on a character and escape boundary; resize of a read-only view does not set the next run's size), app/backend/src/runs.ts (words), app/backend/src/output-views.ts (terminal byte budget), app/web/js/term.js (cut on a boundary; `blurTerm`, `sendKeys` go), app/web/js/bg-view.js (line ends kept incrementally), app/backend/test/bang.test.ts, app/backend/test/terms.test.ts (new), app/web/test/term-cut.test.js (new)
Deletes: `blurTerm`, `sendKeys` (term.js), `termOn` import (bg-view.js)
Hot: none.
Verify: `app/web/dev/cdp/run.sh bang detached` on the Mac; `app/check.sh --page`; a backend test runs `yes` for 2 s against a paused page and asserts the frame bytes per tick.
Manual checks: none.
Exit: backend-processes B1-B4, B6, B8, web-app B6, seams B4 (terminal side) fixed.

## Phase 20: SDK adapter and child commands
Goal: the SDK adapter never throws outside a start, every child it runs settles, and file reads leave the event loop.
Covers: FR-SDK-03, FR-SDK-05, FR-BOX-04, FR-PROC-06, FR-CONN-01, FR-HAR-02, FR-LOG-05 (backend), NFR-01, NFR-10
Touches: app/backend/src/sdk.ts (spawn error is a failed start; push after end refused and not counted; stderr partial capped; menu read cancellable; version and CLI path cached), app/backend/src/prompt-content.ts (new: duplicate tag numbers reported; identical images counted by tag; size checked first), app/backend/src/mcp.ts (`cliRunner` through child.ts), app/backend/src/assess.ts (prose after JSON parses; reads cached by mtime; folders bounded; queue replacement runs next), app/backend/src/menu.ts (async, debounced atomic write), app/backend/src/preview.ts (async read; partial bat output kept when usable; bat through child.ts), app/backend/src/thumbs.ts (`sips` through child.ts; added by Phase 18), app/backend/src/bundle.ts (in-place edits seen, if K9 reproduced), app/backend/dev/scripted-sdk.ts (records cached per file), app/backend/test/sdk.test.ts, app/backend/test/prompt-content.test.ts (new), app/backend/test/mcp.test.ts, app/backend/test/assess.test.ts, app/backend/test/menu.test.ts, app/backend/test/preview.test.ts (takes the `batEnv` test from login-env.test.ts)
Words only: app/backend/test/login-env.test.ts
Deletes: the moved code in sdk.ts
Hot: none.
Verify: K9 test plain (K1 and K2 did not reproduce: plain since Phase 2); budget "ack gap during a 55 MB open" unchanged or better; `app/web/dev/cdp/run.sh mcp menu harness preview`; `app/check.sh --page`.
Manual checks: none.
Exit: backend-sdk B1, B4-B12, B15, backend-server B4, B5, B10, daemon-and-shell B11 fixed; no synchronous read of a user file on the loop in preview.ts, menu.ts, assess.ts.

## Phase 21: Daemon and shell
Goal: stop always finishes, handovers leak nothing and say why they failed, and the shell keeps no leftovers.
Covers: FR-PLAT-05, FR-PLAT-11, FR-PLAT-12, FR-PLAT-13, FR-PLAT-20, FR-SES-02 (folders async), NFR-09 (hash walk), NFR-16, NFR-21
Touches: app/backend/src/daemon.ts (stop watchdog; successor fd closed on a throw; `handover.failed` cause; code hash skips dev, test and dot folders while walking; one 10 s tick with the bundle watch), app/backend/src/server.ts (close finishes when no client closes), app/backend/src/daemon-files.ts (words), app/backend/src/open.ts (a bundle folder is revealed), app/backend/src/paths.ts (rules compiled once; failures not cached), app/backend/src/folders.ts (async), app/shell/Backend.swift (badge timer in the common mode; no `childExits` leftovers), app/shell/AppDelegate.swift (Stop All Work while starting stops that daemon), app/backend/test/daemon.test.ts, app/backend/test/handover.test.ts, app/backend/test/open.test.ts, app/backend/test/paths.test.ts, app/backend/test/folders.test.ts, app/backend/test/server.test.ts
Words only: app/backend/test/daemon-files.test.ts, app/backend/test/shell-contract.test.ts
Deletes: none
Hot: none.
Verify: K5 test stays passing (did not reproduce: plain since Phase 2); budget "daemon start to ready" within bound; `app/check.sh --shell` and `app/check.sh` on the Mac; `app/check.sh --page`.
Manual checks: none.
Exit: daemon-and-shell B1-B8, B10, backend-server B8 fixed; a test stops a daemon with a socket that never closes within the watchdog time; a log test shows no URL or token in any line (backend-server B6).

## Phase 22: Page: render scheduling and redraw guards
Goal: the page renders at most once per animation frame and the sidebar and panel touch only rows that changed.
Covers: NFR-12, FR-SIDE-03, FR-SIDE-07, FR-BG-01..04, FR-BG-08, FR-LOG-06 (page side), FR-LOG-08 (page side), FR-STAT-03
Touches: app/web/js/main.js (render scheduler; a timeout while hidden; ticker over an index of live nodes), app/web/js/sidebar.js (row patch by HTML; delegated listeners), app/web/js/rail.js (same-HTML guard; one item scan per frame), app/web/js/marks.js (one phase sync per frame), app/web/js/images.js (no per-frame query while a thumb hangs; observer on `#log`), app/web/js/path-links.js (observer on `#log`; no map for a chat left), app/web/js/tween.js (reads before writes; grace set pruned), app/web/js/dnd.js (ghost by transform; drop classes cleared once), app/web/js/composer.js (box height without a forced layout per key: `field-sizing: content` if the scripted check passes in WKWebView, else a mirror element), app/web/js/row-state.js (words), app/web/js/test-api.js (a settled-render promise), app/web/dev/cdp/resources.mjs (renders per frame asserted), app/web/test/row-state.test.js, docs/WKWebView and AppKit.md (the `field-sizing` result)
Deletes: whole-innerHTML rebuilds in sidebar.js and rail.js
Hot: main.js, composer.js, rail.js, marks.js, test-api.js.
Verify: `app/web/dev/cdp/run.sh resources motion tween memory flicker dnd`; `app/check.sh --page`; `app/web/dev/cdp/run.sh perf` on a quiet machine (NFR-13), else "Not verified" in deviations.md.
Manual checks: none.
Exit: web-app B1, B11, web-log B2, B4, B6, B7 fixed; the resources suite shows idle main-thread work under 50 ms a second and at most one render per frame.

## Phase 23: Page: log builders out of transcript.js
Goal: block keys, items, steps and diffs become their own modules; transcript.js keeps mounting and rendering.
Covers: FR-LOG-01, FR-LOG-02, FR-LOG-03, FR-LOG-04, FR-LOG-09, FR-LOG-13, FR-LOG-14, FR-LOG-15
Touches: app/web/js/transcript.js, app/web/js/log-keys.js (new), app/web/js/log-items.js (new: no module state), app/web/js/log-steps.js (new; `connOf` and `folderName` shared with card.js), app/web/js/diff.js (new: one "Show all" owner, bounded), app/web/js/made-files.js (uses diff.js), app/web/js/card.js (imports `connOf`, `folderName`), app/web/js/find.js (keys through log-keys.js: finds messages from other chats), app/web/js/ui-state.js (anchor and seen-line key parsing through log-keys.js), app/web/js/format.js (`ago` goes), app/web/test/transcript.test.js, app/web/test/log-keys.test.js (new), app/web/dev/cdp/find.mjs (a hit on a message from another chat)
Words only: app/web/js/made-files.js
Deletes: the moved code in transcript.js; `format.js ago`; the duplicate imports of transcript.js
Hot: transcript.js, ui-state.js.
Verify: log golden unchanged; `app/web/dev/cdp/run.sh find flicker files made steps peers replies`; `app/check.sh --page`.
Manual checks: none.
Exit: web-log B1, B5 fixed; plumie-storyboards B3 comment gone; no import cycle (the web part's module check); transcript.js under about 450 lines.

## Phase 24: Page: log render, scroll and caches
Goal: the end-of-log choreography and the live line leave transcript.js; caches are bounded in bytes.
Covers: FR-LOG-07, FR-LOG-10, FR-LOG-11, FR-LOG-12, FR-BOX-07 (page), FR-BOX-08 (page), FR-UI-02, NFR-11, NFR-13
Touches: app/web/js/transcript.js (signatures as short hashes; `logBuilds` kept), app/web/js/log-live.js (made in Phase 23: the live line and its words are there already; this phase adds the live updates it owns, if any), app/web/js/log-scroll.js (new), app/web/js/md.js (cache bounded in bytes; list items not cached apart), app/web/js/state.js (if the stream append needs it), app/web/test/md.test.js, app/web/test/transcript.test.js, app/web/dev/cdp/memory.mjs (markdown cache bytes and hit rate printed on the 2,600-item chat)
Deletes: the moved code in transcript.js
Hot: transcript.js.
Verify: log golden unchanged; `app/web/dev/cdp/run.sh scroll earlier queued sendnow stream bigchat memory restore`; `app/check.sh --page`; `app/web/dev/cdp/run.sh perf` on a quiet machine, else "Not verified".
Manual checks: none.
Exit: web-log I1-I4 measured in deviations.md; the memory suite's heap and DOM bounds hold; transcript.js under about 350 lines (439 after Phase 23; the scroll choreography, about 100 lines, is what is left to move).

## Phase 25: Page: per-chat state, cards and look fixes
Goal: per-chat page state follows id changes and closes, builders have no side effects, and the answered card has no hover.
Covers: FR-UI-06, FR-UI-07, FR-SES-04 (page), FR-SES-15, FR-NEED-01..06, FR-CONN-02, FR-LOG-05 (page), FR-STAT-05, FR-REN-07 (page strings)
Touches: app/web/js/ui-state.js (open steps and cards of a closed chat dropped), app/web/js/main.js (rekey of per-chat state), app/web/js/mcp-panel.js, app/web/js/trouble.js (no state written while building HTML), app/web/js/model-list.js (keys move through drawn rows), app/web/js/chat-head.js (no DOM writes in `actsHTML`), app/web/js/composer.js (a failed image read can be sent or removed; no `data:` URL revoked; its comment on the backend's blocks names `prompt-content.ts userContent`, not `sdk.ts`, since Phase 20), app/web/js/card.js (no state change in `heldOf`; `fit()` only for cards that changed), app/web/js/past-chats.js, app/web/js/connection.js ("Updating…" reset), app/web/js/bg-view.js (`outFrom` goes), app/web/css/app.css (answered-card hover, `.ol-keys` kept for the preview, grain pixelated on `.claude-missing`), app/web/css/dark.css (hover step visible), app/web/css/preview.css (path order with a leading slash), app/web/dev/cdp/asks.mjs (no hover on an answered card)
Deletes: `outFrom` (bg-view.js)
Hot: app.css, composer.js, chat-head.js, main.js.
Verify: K6 and K8 checks stay passing (neither reproduced: plain since Phase 2); `app/web/dev/cdp/run.sh asks dark preview menu mcp close chats`; `app/check.sh --page`.
Manual checks: none.
Exit: web-app B3-B5, B7-B10, B12, B13, web-log B3, B9, web-look B1-B5 fixed; FR-NEED-05 pinned by asks.mjs; the dark suite passes.

## Phase 25b: Highlight files in the backend with highlight.js (author amendment, 2026-12-21)
Goal: the file preview highlights code on every machine with nothing to install: the backend highlights with the `highlight.js` npm package instead of running bat, with GitHub and GitHub Dark colours.
Covers: FR-LOG-05 (as amended), FR-LOG-05a (new), CON-BAT-01 (retired)
Touches: app/backend/package.json and package-lock.json (`highlight.js` dependency), app/backend/src/preview.ts (highlight in-process; drop `findBat`, `loadBat`, `parseLanguages`, `batArgs`, `runBat`, `batEnv`, `ansiToHtml` where only bat used them; language from the file name and extension via highlight.js's own registry; same 5000-line / 2 MB limits; plain escaped text for a language it doesn't know), app/web/css/preview.css (the `.hljs-*` token colours for light and dark, taken from highlight.js's GitHub and GitHub Dark themes, written as CSS variables so dark.css can override), app/web/css/dark.css, app/backend/test/preview.test.ts, app/web/dev/cdp/preview.mjs (expected token colours from the new themes; the bat-specific check replaced by one that checks at least three token colours per theme), .github/workflows/check.yml (the bat install step goes), docs/bat.md (delete; its still-true facts, if any, move to docs/Page checks.md), docs/architecture.md (preview row), AGENTS.md if it names bat
Deletes: docs/bat.md, the bat code paths in preview.ts, the CI bat step
Hot: preview.ts, app.css or preview.css.
Verify: `app/check.sh` (fast parts); `app/web/dev/cdp/run.sh preview dark`. The preview check that failed on this Mac (broken Homebrew bat) passes.
Manual checks: none.
Exit: no code runs bat; `git grep -n "\bbat\b" app` finds nothing but unrelated words; a preview of a .ts, .py, .swift, .md and .json file shows highlighted tokens in both themes; files over the limits still show plain text.

## Phase 26: Day-job data and the last Synopia words
Goal: no file holds day-job data and no file names Synopia except the read-both names; the tree is ready for the scrub.
Covers: FR-TOOL-12, FR-REN-09, FR-TOOL-10 (perf probes named for Plumie)
Touches: prototype/app.html, prototype/menu.js, app/web/dev/compare.sh, app/web/dev/build-proto-fixture.ts, prototype/storyboards/icon-storyboard.html and prototype/storyboards/icon/, docs/requirements.md and docs/functional-requirements.md (the items of audit/docs-requirements.md S10 and Q3 replaced with neutral words), app/web/icon/icon.svg (comment), .ai-notes/rearch/audit/docs-requirements.md, .ai-notes/rearch/audit/web-look.md, .ai-notes/rearch/audit/daemon-and-shell.md, .ai-notes/rearch/audit/design-history-2.md (quoted strings replaced with neutral words), app/backend/perf/processes.mjs and transcripts.mjs (state version from the store; numbers only, documented), the other files `grep -ril synopia` still lists (expected: app/backend/perf/*.mjs; if more than 15 files remain, the phase splits in two and deviations.md says so)
Words only: app/backend/perf/bang-turn.mjs, crons.mjs, fork-cwd.mjs, helper-gap.mjs, peer-wake.mjs, permission-mode.mjs, recovered-report.mjs
Deletes: prototype/app.html, prototype/menu.js, app/web/dev/compare.sh, app/web/dev/build-proto-fixture.ts, prototype/storyboards/icon-storyboard.html and icon/ (open question 4, default A)
Hot: none.
Verify: `app/check.sh --page`; `git grep -i synopia` lists only the read-both names (FR-REN-03 to FR-REN-06) and the requirement docs' history wording that Stage 6 folds; a grep for each string named in audit/web-look.md B6, audit/docs-requirements.md S10 and Q3, audit/daemon-and-shell.md D17 and audit/design-history-2.md L3, run by the orchestrator from those audit items (the strings are not copied into any plan file), finds nothing in the tree.
Manual checks: none.
Exit: the tree is clean of day-job data; the list of strings for Phase 27 exists only in the orchestrator's private scratch file outside the repo.

## Phase 26b: Final-audit fixes, backend (Stage 6, 2026-12-22)
Goal: every code-change finding of the backend final audits fixed, with a test where the finding is a bug.
Covers: the bugs, dead code and stale comments in audit/final-backend-session.md, final-backend-services.md, final-backend-transcripts.md, final-backend-processes.md, final-backend-wire-state.md (their "needs a code change" items). Known by the orchestrator, checked in code: sessions.ts:187 calls `terminals.nameOf` unbound (always null; bind it or call it as a method, test it); store.ts:287-296 sets a readable-but-erroring state.json aside on any error but ENOENT (set aside only on a JSON parse error; other read errors fail the start with a clear log line, tested).
Also: the comment at claude-jsonl.ts:552-553 quotes the author about a "staging console" and a "QA session": replace the quote with a neutral description of the behaviour, and the same quote in any doc that repeats it (`git grep -n "staging console"`).
Out of scope: docs/requirements and architecture text (Stage 6 folds them); findings the audits mark "doc side" only; FR-BOX-04 image drop (never built, recorded as a gap).
Touches: app/backend/src and app/backend/test only, plus the docs holding the quote. If more than 20 files, finish the bugs first and list the rest in deviations.md.
Verify: `app/check.sh --changed` (backend part with tsc, and the page suites it selects). Do not run `--page`: the orchestrator runs it after Phase 26c.
Exit: each finding fixed or listed in deviations.md with the reason; uncommitted.

## Phase 26c: Final-audit fixes, page and tooling (Stage 6, 2026-12-22)
Goal: every code-change finding of audit/final-page-app.md, final-page-log.md (if it exists) and final-shell-tooling.md fixed.
Covers: the dead "seen in run output" path (ui-state.js, bg-view.js `outEnds`/`lineAt`), unused exports and re-exports, stale comments, `run.sh` load fallback on Linux, `npm test` clearing `PLUMIE_BUDGETS`, Backend.swift showing a previous run's daemon.log line on a failed start (fix only if the code shows it), docs/Page checks.md's test-api member list.
Out of scope: FR-BOX-04 image drop, FR-UI-04 guard (record in deviations.md as gaps); requirements and architecture docs.
Verify: `app/check.sh --changed`; `app/check.sh --shell` if Swift changed.
Exit: each finding fixed or listed in deviations.md with the reason; uncommitted.

## Phase 26d: Stage 6 docs cleanup (2026-12-22)
Goal: every doc and comment points at the folded docs; the exploratory files docs-plan.md marks for deletion are gone; README.md and AGENTS.md describe Plumie as built.
Covers: docs-plan.md "Fate of every current doc" rows marked Stage 6; FR-DOC-*.
Touches: README.md, AGENTS.md (under 60 lines), DEVELOPMENT.md (folded, deleted), prototype/ (deletions and banners), .ai-notes/README.md, .ai-notes/app/ and .ai-notes/plumie/ (deleted), app/web/js/protocol.js (comment history trimmed: it is in docs/architecture.md "Protocol"), and every file whose comment cites an id that now means something else or links a deleted doc.
Verify: `app/check.sh` (fast parts); `git grep -n "functional-requirements\|plumie-requirements\|DEVELOPMENT.md"` finds nothing outside .ai-notes/rearch.
Exit: uncommitted.

## Phase 27: History scrub (orchestrator step, needs the author's go)
Goal: no commit in main's history holds day-job data (FR-TOOL-12, author decision 2026-12-21).
Covers: FR-TOOL-12
Who: the orchestrator, not a phase agent. It rewrites main's history, so it runs only after the author says go.
Needs:
- The author's go, given after Phase 26 merged and CI is green.
- The replace list: built by the orchestrator from audit/web-look.md B6 and Q3, audit/docs-requirements.md S10 and Q3, audit/daemon-and-shell.md D17 and audit/design-history-2.md L3, plus any match the Phase 26 grep found in older commits; kept in a file outside the repo (never committed, never pasted into notes).
- A freeze: no merges to main from the moment the scrub starts until it is pushed; every other branch and worktree is listed first (`git branch -a`, `git worktree list`) with its owner.
- Tools: `git filter-repo --replace-text <file>` on a fresh mirror clone, over all refs (branches and tags, including `rearch-base` and `rearch-base-2026-12-21`, which hold the old files).
- Signatures: the rewrite drops commit signatures; re-sign per open question 2 (default: re-sign the rewritten history with the author's key, committer dates kept).
- Push: a force push of every rewritten ref to the private GitHub repo; GitHub keeps old objects reachable through pull-request refs and caches, so the author asks GitHub support to purge them, or accepts that risk (`unverified`: GitHub's current retention of unreferenced objects; settle by reading GitHub's "Removing sensitive data from a repository" page).
- After: every other branch is rebased onto the new main or recreated from it (old hashes are gone); worktrees re-cloned; CI rerun on the new main; the base tags re-pointed and STATE.md updated with the new hashes.
Verify: on a fresh clone, `git log --all -p | grep` for each string of the replace list finds nothing; `app/check.sh --page` green on the new main; CI green.
Manual checks: none (the author's go is a gate, not a check).
Exit: the replace list matches nothing in any ref; the author confirms the force push and the GitHub purge decision; STATE.md records the new base hash.
