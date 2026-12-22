# Final audit: backend Claude Code transcripts adapter

Branch rearch/2026-12-21. Read-only audit. Deviations read first (phases 10, 11, 12 explain the splits, the back-off values, `afterBacklog`, and the removal of `pathOf`, `catchingUp`, `skipped`, `mtimeOf`).

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/backend/src/claude-jsonl.ts | 611 | yes |
| app/backend/src/transcript-types.ts | 95 | yes |
| app/backend/src/step-display.ts | 150 | yes |
| app/backend/src/image-header.ts | 75 | yes |
| app/backend/src/transcript.ts | 773 | yes |
| app/backend/src/transcript-tools.ts | 162 | yes |
| app/backend/src/transcript-titles.ts | 97 | yes |
| app/backend/src/task-ledger.ts | 131 | yes |
| app/backend/src/transcript-background.ts | 286 | yes |
| app/backend/src/transcript-agents.ts | 542 | yes |
| app/backend/src/transcripts.ts | 526 | yes |
| app/backend/src/transcript-files.ts | 88 | yes |
| app/backend/src/tail.ts | 433 | yes |
| app/backend/src/file-refs.ts | 127 | yes |
| app/backend/src/made-files.ts | 120 | yes |
| app/backend/src/find.ts | 82 | yes |
| app/backend/src/thumbs.ts | 114 | yes |
| app/backend/src/task-output.ts | 125 | yes |

Total 4,597 lines. Also read: the topic doc's headings and the sections the code cites, the traceability rows, "Audit bugs" row for backend-transcripts, deviations phases 10-12.

## Requirements
Rows are the FR/NFR ids that the traceability table maps to these files, plus the backend-transcripts bug rows (B1-B14, last table).

| ID | Code location | Status |
|---|---|---|
| FR-READ-01 | transcript-files.ts:14-30, 49-52 (find, back-off); transcripts.ts:96-100, 205-230, 405-425 (open, rekey, poll, find); tail.ts:41-200 (offset, partial line, bad lines, shrink, inode, 4 KB signature, touch, slices, spans, exact-EOF record) | implemented |
| FR-READ-02 | tail.ts SubagentWatcher (onAgent once, meta by stamp, `SLOW_META_SCANS`, folder racy check); transcripts.ts:`CALM_SCANS`/`SLOW_SCANS`, `onScan` | implemented |
| FR-READ-03 | claude-jsonl.ts (classify, bodyOf, tool uses/results, diffs, bash records); transcript.ts + tools/titles/background/agents/ledger; step-display.ts; image-header.ts | partial: see B2 (three raw text cuts left), B6 (MultiEdit has no step line or input diff; unverified) |
| FR-READ-04 | claude-jsonl.ts:`userOf` (notes only for body notification/system), `noteBodies`, `taskNotes` | implemented |
| FR-READ-05 | claude-jsonl.ts:`movedContext`, `MOVED`, `RESUME_TEXT`, `agentDoneNote` | implemented |
| FR-READ-06 | file-refs.ts (`resolve`, `linksInto`, `image`, `sniffImage`, caps 200 / 20 MB); made-files.ts; main.ts:293-294 forget and rekey | implemented |
| FR-READ-07 | task-output.ts (64 KB windows, 500 events, whole lines and characters, `findTaskFile`, `tasksRoot`) | implemented |
| FR-READ-08 | find.ts | implemented (see B4 for FR-LOG-09) |
| FR-READ-09 | transcripts.ts:`guarded`, `find` try/catch, `sdkResult` + tail.ts `afterBacklog`; step-display.ts `cutAt` | partial: three text cuts still split a surrogate pair (B2) |
| FR-LOG-02, 13, 14, 15 (reducer side) | transcript.ts (turns, `workedMs`, report/peer/sched/waitnote items, `folded`); transcript-titles.ts | implemented (the "On the report from" rule lives in the page: not checked here) |
| FR-LOG-04 (backend) | made-files.ts (`madeOf`, `files`, `recheck`, protected-folder skip, per-chat state, forget/rekey) | implemented |
| FR-LOG-06 (backend) | file-refs.ts | implemented |
| FR-LOG-08 (backend) | thumbs.ts (240 px, 16 MB, `running` map: one sips per image, `keptAt`, `forget`) | implemented (see B3) |
| FR-LOG-09 (backend) | find.ts | partial: B4 (waitnote, resumed, aside lines and the "Continued in" words are not in `itemText`) |
| FR-BG-07 (reducer side) | transcript-agents.ts (`agentRunning`, `resumedAt`, `recover`, `leftoverOf`, `idleWaiting`), transcript.ts `note` (waitnote fold) | implemented (`ps` check and the 30 s settling live in leftovers.ts and session.ts, not read here) |
| FR-REN-04 | claude-jsonl.ts:340-352 writes `plumie-moved`, reads both | implemented |
| FR-REN-05 | step-display.ts:`toolLine` via `stepOf` (own-tools.ts) | implemented (own-tools.ts not read) |
| FR-REN-06 | store.ts, not in these files | n/a here |
| FR-PROC-06 | thumbs.ts:`sipsShrink` through `runChild` | implemented |
| NFR-01 | tail.ts:`catchUp`/`SLICE_BYTES` at start; transcript-files.ts async look; file-refs and task-output async | partial: B1 (`check()` has no slice bound) |
| NFR-02, NFR-03 | tail.ts, transcript.ts | implemented by design; measurements are in deviations (phase 11/12), not re-run: `unverified`, check `perf/transcripts.mjs` |
| NFR-04 | transcript-background.ts `EventRing` (20,000 events, 4 MiB), `BASH_KEPT`; step-display.ts diff caps; per-chat forget in file-refs/made-files/thumbs | implemented |
| NFR-07 | transcript-agents.ts `agents()` and `background()` cached per revision; transcripts.ts `takeChanges` | implemented |
| NFR-09 | tail.ts one stat per check; SubagentWatcher stamp rule; transcript-files.ts `nextLookAt` | implemented |

Audit bugs, "backend-transcripts" row:

| Bug | Fix site | Status |
|---|---|---|
| B1 notes only from notification/system bodies | claude-jsonl.ts:`userOf` notes line | fixed |
| B2 one sips per image | thumbs.ts `running` map | fixed |
| B3 diff line bytes | step-display.ts `lineOf`, `MAX_DIFF_LINE_BYTES` | fixed (full strings still held in `inputEdits` and `handbackDrafts` until a result, per deviations phase 10) |
| B4 surrogate cuts | step-display.ts `cutAt`; used in transcript.ts | fixed for the listed sites; three others left (B2 below) |
| B5 exact-EOF slice | tail.ts:`step` (records size/sig at end) | fixed |
| B6 unhandled rejection in find | transcripts.ts:`find` try/catch | fixed |
| B7 sdkResult with backlog | tail.ts `afterBacklog`, transcripts.ts `sdkResult` | fixed |
| B8 forget never called | main.ts:293-294 | fixed |
| B9 `imageIn` uuid-less | claude-jsonl.ts:`imageIn` | fixed |
| B10 `<` in summary/result | claude-jsonl.ts:`noteBodies`, `taskNotes` | fixed |
| B11 symlink into protected folder | file-refs.ts:`linksInto`, `image` real-path guard | fixed |
| B12 throwing `exists` | made-files.ts:`look` try/catch | fixed |
| B13 WebP start code | image-header.ts:`sizeAs` | fixed |
| B14 U+FFFD strip | step-display.ts:`previewOf` with `cutBytes` | fixed |

Missing requirement IDs: none. Partial: FR-READ-03, FR-READ-09, FR-LOG-09, NFR-01.

## Leftovers
- L1: claude-jsonl.ts:552-553, a user quote in a comment: "I closed a staging console after we finished our QA session. The output went to the agent ..." (same quote in docs/requirements.md and docs/functional-requirements.md). May come from the day job. Needs the author's decision; if day-job, change the comment (code change, comment only) and the two docs.
- L2: transcript-background.ts:56 `EventRing.byteSize`: no caller in src/, test-only (transcript-background.test.ts). Keep for the test or delete with it. Optional code change.
- L3: tail.ts:64-67 and 319-323: the Tailer's own `setInterval` (default `pollMs` 1000) and the SubagentWatcher's own timer run only in tests; production passes `pollMs: 0` (transcripts.ts:462, 483, 520). Test-only branch. Optional code change.
- L4: tail.ts:218-219 `const buf = chunk; const end = n;` are aliases with no purpose. Optional code change.
- L5: Unneeded `export` (used only inside their own file, no other src or test import): `MAX_DIFF_LINES` (step-display.ts:15), `Moves` (transcript-background.ts:15), `HelperFile` (transcript-agents.ts:20, used by transcripts via structural typing only), `LOOK_FAST_MS`, `LOOK_SLOW_MS` (transcript-files.ts), `WATCH_SETTLE_MS`, `TailOptions`, `SubagentEvents` (tail.ts), `MAX_PATHS`, `MAX_LEN`, `MAX_IMAGE`, `PathState`, `Stat` (file-refs.ts), `READ_PREFIX`, `Exists` (made-files.ts), `Hit`, `MAX_QUERY` (find.ts), `Shrink`, `ImageAt` (thumbs.ts), `TranscriptsOptions`, `TranscriptListener` (transcripts.ts; these two are type names other modules may want). Cosmetic. No code change needed.
- L6: Requirement ids, dates and user quotes still sit in comments of this module, which the phase notes removed only from find, file-refs, thumbs, transcripts: claude-jsonl.ts:340 (R3.11), 523-525 (dates and a quote), 552 (R5.13, quote); transcript-types.ts:16, 32-52 (R5.5, R5.6, R5.13, R3.11, R3.15, R7.2, R9, R9.8, dates); task-output.ts:1, transcript-types.ts:90 (R7.2). The ids are old-doc R-numbers that docs/requirements.md still uses (AGENTS.md lists it), so they are not wrong. Cosmetic.
- L7: find.ts header says "Pure" (line 9) and imports `plainText` from pty.ts, which imports reap.ts and child_process (pty.ts:15-16). find.ts is not pure in the module sense. Comment or move `plainText`; optional code change.
- L8: made-files.ts:102 the local `guarded` is true when the chat is NOT in a protected folder. Correct, but the name reads inverted. Optional rename.
- No Synopia, bat, dual-backend or removed-file names remain in these 18 files. Grep hits: claude-jsonl.ts:343, 346 (`<synopia-moved`, on purpose, FR-REN-04). The comments naming `bang.ts` (claude-jsonl.ts:442, 528, 535) and `bash-mode.ts` (555) point at files that exist.

## Doc and code mismatches
- D1: docs/Claude Code transcripts.md:13 lists the `.meta.json` fields as `agentType`, `isFork`, `description`, `toolUseId`, `spawnDepth`, `requestShape`, `finished`. Code reads `model` and `stoppedByUser` too (claude-jsonl.ts:466-473; `stoppedByUser` drives `stopped`, transcript-agents.ts:426). `stoppedByUser` is in no doc. `requestShape` is read by no code. Doc changes: add the two fields, with where each was seen.
- D2: no topic-doc fact for records with no `uuid` and the id Plumie gives them (`user@<n>`, `assistant@<n>`, `attachment@<n>`, `title@<n>`; transcript.ts:`reduce`, claude-jsonl.ts:`imageIn`). Only `custom-title` having no uuid is there (doc:77, 157). Doc change: one short Quirk.
- D3: docs/Claude Code transcripts.md:23 says "A backlog is read in 4 MiB slices, one per event-loop turn", and docs/architecture.md:149 says "at most one 4 MiB slice per loop turn". True only for the first read in `start()`. A later `check()` reads without a bound (B1). Either code changes (B1) or both sentences say "at start".
- D4: docs/requirements.md FR-LOG-03 (the .ai-notes requirement text) names MultiEdit; backend has no MultiEdit case (B6). Unverified whether the CLI still has MultiEdit.

## Model names
- N1: none. Grep for opus, sonnet, haiku, claude-opus, claude-sonnet, claude-haiku, gpt- in the 18 files finds no hit.

## Day-job and personal data
- One candidate: L1 (staging console, QA session). No names, emails, home paths, tickets, repos or PR numbers in the 18 files (grep for the author's name, `/Users/`, e-mail shapes, jira ids, github.com: no hit).

## Bugs
- B1 [medium]: `Tailer.check()` reads with `step(Infinity)` (tail.ts:116-118, loop at 163). Only `start()` is cut into 4 MiB slices. Scenario: a plan approval rewrites a 55 MB file in place (doc "Quirk: plan approval rewrites the file") -> reset -> the whole file is re-read and parsed in one event-loop turn (`onReset` then `step` from 0), or a 10 MB image record appended between two ticks: the loop is blocked for the whole read, against NFR-01 ("never blocked longer than one 4 MiB slice"). Fix: after a reset or when more than one slice is new, hand the rest to `catchUp`, and make `afterBacklog` cover it. Needs a code change.
- B2 [low]: three text cuts still split a surrogate pair, against FR-READ-09: claude-jsonl.ts:430 (`api-error` text `.slice(0, 300)`), transcripts.ts:283 and :287 (`.slice(0, 80)` in `work()`, text for the title writer). Scenario: an emoji at the cut -> a lone surrogate in the page text or in the writer prompt. Fix: `cutAt` (step-display.ts:23). claude-jsonl.ts cannot import step-display.ts without a cycle (type imports only today): move `cutAt` or cut in the reducer. Needs a code change.
- B3 [low]: a failed shrink is never cached. thumbs.ts:75-84: when sips fails or times out, `small` is null, nothing is kept, and the next request for the same image runs sips again, one at a time on the shared queue (up to 10 s each, `SIPS_MS`). Scenario: a page with 20 images sips can't read -> every render asks again and each attempt blocks the queue for the other thumbnails. Fix: remember the hash as "unreadable" in a small bounded set. Needs a code change.
- B4 [low]: backend find misses lines the page draws from no item text: `waitnote` ("<name> is waiting on its own background work"), `resumed` ("Resumed after the credential refresh"), `aside` ("set aside for your messages"), and the words around a `moved` cwd (find.ts:25-40 has no case for them; page: log-items.js:114, 146, 189). Scenario: ⌘F "waiting on its own" -> 0 matches although the line is shown (FR-LOG-09 "every block kind is findable"). Unverified whether the page also searches DOM text: check by a find suite on a waitnote fixture. Needs a code change in find.ts if FR-LOG-09 stands.
- B5 [low]: a prompt you type that starts with `<` (a pasted tag, "<div> is broken") is read as `system` and not shown (claude-jsonl.ts:385; queued form at 441). Documented (doc:117), but the consequence is not: the doc says only "system reminders ...". Not fixable without a CLI marker; add the consequence to the doc.
- B6 [low]: unverified. `MultiEdit` has no case in `toolLine` (step-display.ts:57-60) or `inputEditOf` (claude-jsonl.ts:68). A MultiEdit step reads "MultiEdit" with no object, and a subagent's MultiEdit has no diff. The page treats it as a file step (log-steps.js:51, 207, 209). Not new: the old transcript.ts had the same gap. Check: does the current CLI still write MultiEdit.

## Improvement notes (no code change required)
- I1: thumbs.ts `Thumbs.queue` is one chain for all chats; one slow sips delays every chat's thumbnails. Fine at today's volume.
- I2: tail.ts `feed()` joins a long partial line with `Buffer.concat` once per chunk (quadratic in chunk count for a 50 MB record: about 12 copies of up to 48 MB). Rare; measured parse budgets pass per deviations.
- I3: transcript.ts holds `inputEdits` and `handbackDrafts` as full strings until a result (deviations phase 10, kept on purpose).
