# Final audit: backend processes and macOS adapter

Base: branch rearch/2026-12-21 at 5289c3c. Read-only. All paths under /Users/twerbicki/dev/plumie/app/backend/src.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| macos.ts | 316 | yes |
| cli-terminals.ts | 450 | yes |
| reap.ts | 185 | yes |
| orphans.ts | 49 | yes |
| detached.ts | 362 | yes |
| leftovers.ts | 141 | yes |
| resources.ts | 266 | yes |
| bang.ts | 191 | yes |
| pty.ts | 352 | yes |
| terms.ts | 164 | yes |
| runs.ts | 14 | yes |
| preview.ts | 157 | yes |
| highlight.ts | 57 | yes |
| highlight-child.ts | 11 | yes |
| Total | 2715 | |

Also read: deviations.md (grep for these modules, Phases 18, 19, 20, 25b), the old audit backend-processes.md (Bugs, Dead code, Improvements), and the matching sections of docs/macOS.md, docs/Claude Code terminals.md, docs/highlight.js.md.

## Requirements
Rows are the architecture.md traceability rows that name these files. No FR is missing.

| ID | Code location | Status |
|---|---|---|
| FR-BOX-05 | bang.ts:64-191 (`$SHELL -c`, TERM, PAGER and GIT_PAGER at :80, stderr apart :85, card via runs.ts `cardAt`, Stop `kill` :108, `toBackground` :116, typed run :181-182); pty.ts `shellPty` :64. The band, run row, mark colour, "last 10 runs" and queueing are page, bash-mode.ts and session.ts. | implemented (this module's part) |
| FR-BOX-06 | bang.ts:141-159 (incremental `PlainText`, cap by code point, `cut`); pty.ts:193-274 (`PlainText`, literal `^D` kept, `clean` :189); terms.ts:47-58 (`TERM_FRAME_MAX` frames, `gap`) | implemented |
| FR-LOG-05 / 05a | preview.ts:1-157 (2 MB, 5000 lines, plain fallback, `opened` reply); highlight.ts (highlight.js, `byLine`); highlight-child.ts (>128 K chars, 5 s). Gutter marks, first change, Details, find and Open in app are page code (preview.js). | implemented (this module's part) |
| FR-LOG-18 | terms.ts:24-164 (raw stream, snapshot, `from`/`to`, gap); detached.ts:25, 251-265 (read-only Term with the file tail). The xterm view is page code (term.js, bg-view.js). | implemented (this module's part) |
| FR-BG-01, 02, 04, 08 | runs.ts:9-14 `cardAt` (3 s card, or at once when waiting); bang.ts:79, 96, 188. Counts, tree, Past and reports are rail.js/state.js. | implemented (this module's part) |
| FR-BG-06 | detached.ts: MARK :40, 3 s/15 s/60 s :43-45, lineage :196-200, window :348-357 (1 s slack), 30 s :50, 64 KB/1 MB :55-56, same id :208, 10 kept :54/295, stop+SIGKILL after 3 s :305-336 with `track`, prune of closed chats :239-246 | implemented |
| FR-BG-07 | leftovers.ts:22-141 (whole command compare `runs` :53, 10 s slack :30, 15 s :28, 30 min :31, one table). The registry and settling are transcript-agents.ts. | implemented (this module's part) |
| FR-PROC-01 | reap.ts:69-168 (take, SIGCONT, SIGTERM leaves first, 3 s, SIGKILL with same start, `endAllSync` :129, `settled` :118) | implemented |
| FR-PROC-02 | orphans.ts:28-49 (ppid 1, bundled CLI, mark value, `ours`) | implemented |
| FR-PROC-03 | cli-terminals.ts: `NAME` :21, 2 s :15, `fs.watch` :344-354, verify :318-337 (UTC start, ancestry 8 :22), `kind`/`entrypoint` :289, spare :287, `nameOf` :107 | implemented; `nameOf` is broken at its call site, see B1 |
| FR-PROC-04 | resources.ts: 5 s :26, 15 s :29, SHARE :30, `pressed`/`forced` :138-145 and :250-265, `taskpolicy` batches :205-214, hot and not front :159-163, `frame()` :153; macos.ts `footprints` :248, `setBackground` :286. The shell's report is `hostOf` :38. The warning line text and header memory are page code. | implemented (this module's part) |
| FR-PROC-05 | pty.ts:44-142 (`script`, `cat`, traps, `exit`, `end`); pty.ts:285-352 `InputWatch` (1 s prompt, 10 s hint); terms.ts:11-17 (512 KB, 16 ms, 20 ended); terms.ts:140-146 (resize of a read-only view never sets the size) | implemented |
| FR-PROC-06 | macos.ts uses `runChild` for ps, lsof, footprint, taskpolicy, sw_vers (:74, :240, :313); preview.ts:99 for the highlight child. mcp.ts, thumbs.ts: not mine. Requirement text still lists "bat". | implemented (this module's part); requirement text stale |
| FR-REN-01, 03 | detached.ts:40 `MARK = APP.mark`; no `SYNOPIA_SESSION` anywhere in these files | implemented |
| FR-REN-02 | not in these files (main.ts, Backend.swift) | n/a here |
| FR-REN-07 | cli-terminals.ts:396-399 `takeoverNote` uses `APP.name`; detached.ts:311 error uses `APP.name` | implemented |
| FR-REN-10 | grep for Synopia in the 14 files: no hit; no Synopia folder is read or written | implemented |
| NFR-08 | macos.ts:125-154 `ProcTable.snapshot` (one listing, shared by flight/age); reap.ts:40-67 linear `kidsOf`/`treeOf`; resources.ts:205 batches of 8. The idle CPU measure (perf/processes.mjs, baseline 0.7%) stays open per the requirement. | implemented; measure open |
| NFR-09 | cli-terminals.ts:252-300 (read only when the stamp changed), :172-189 (one scan at a time), :195-202 (`MIN_SCAN_MS` hold) | implemented |
| NFR-15 | terms.ts:15-16, 47-58, 102-108 (bounded frames, coalesced per tick) | implemented |
| NFR-01 (preview part) | preview.ts:36-43 async head read, :90 async read, 128 K inline or child | implemented |

Audit bugs, from "Audit bugs: where each is fixed" (backend-processes: B1-B3, B4, B6, B8 Phase 19; B5, B7, B9, B10 Phase 18; B11 Phase 6). All 11 are fixed in code:
- B1 bang.ts:141-159 incremental `PlainText`. B2 bang.ts:149 cut only by plain size. B3 pty.ts:189 only `^D` + two backspaces removed.
- B4 terms.ts:53, 107 `keepLast`, `gap`. B5 detached.ts:324 kill timer not unref'd, `track` at :332. B6 terms.ts:141-146 size set only after `t.resize` is true.
- B7 leftovers.ts:53-61 whole command, space or end. B8 terms.ts:51-53 `keepLast` cuts on a character and escape boundary. B9 detached.ts:148-152 `scan(fresh)` runs once more.
- B10 detached.ts:239-246 runs of a closed chat go at the next scan. B11 test/support/procs.ts:15 deletes `PLUMIE_SESSION`.

## Leftovers
- L1: detached.ts:359-362, `descendants` is exported but only test/detached.test.ts:284 calls it. `familyOf` (:340) replaced it. Needs a code change (delete it and its test, or keep as a test helper in the test file).
- L2: bang.ts:124-127, `Bang.pid` getter has no caller in src/ or test/ (grep `\.pid` on a Bang value: none; `pty.group()` is only reached through it). Needs a code change (delete), or confirm a page-check use.
- L3: pty.ts:21 and :85, `PtyEnd.killed` is set but nothing reads it (bang.ts:99-103 uses `error` and `code` only). Low; remove the field or leave it as API.
- L4: Exports used only inside their own file, no other src or test reference: macos.ts `PS_TIMEOUT_MS` :10, `LSOF` :68, `FOOTPRINT` :234, `TASKPOLICY` :235, `SW_VERS` :308; cli-terminals.ts `MIN_SCAN_MS` :16, `STABLE_MS` :19; detached.ts `WINDOW_SLACK_MS` :51, `FILE_MS` :52, `STOP_KILL_MS` :53, `ENDED_KEPT` :54, `TAIL_BYTES` :55; leftovers.ts `EVERY_MS` :28; resources.ts `TREE_MS` :26, `BATCH` :28, `MEM_MS` :29; bang.ts `KILL_AFTER_MS` :28, `BANG_TICK_MS` :29; terms.ts `KEPT_ENDED` :12, `TERM_TICK_MS` :13; preview.ts `SNIFF_BYTES` :20, `HIGHLIGHT_TIMEOUT_MS` :21, `escapeHtml` :88. Harmless. `export` can go. No change required.
- L5: Exports used only by tests (kept for tests, fine): macos `tableArgs`, `parseTable`, `parseRows`, `parseStdout`, `parseFootprint`; cli-terminals `ttyDevice`, `endTerminal`, `waitStable`, `EXIT_MS`, `SIGINT_MS`; orphans `orphansIn`; detached `windowCall` and the scan constants; leftovers `processOf`, `allEnded`; pty `looksLikePrompt`; preview `planPreview`, `capText`, `looksText`; highlight `byLine`.
- L6: terms.ts:1-2 and main.ts:183 say terminals are "of the runs Plumie holds a pseudo-terminal for: your `!` commands". detached.ts:258 also opens a Term, with no pty (read-only view of a detached run's file). Stale comment. Comment change only.
- L7: detached.ts:302 comment starts "x, x in its view:" (garbled; it means Stop). Comment change only.
- L8: resources.ts:127 comment "a change of pressure is weighed now, of heat or front app at the next walk now" (garbled; the code calls `walk()` at once). Comment change only.
- L9: preview.ts:1 "requirements R5.9" and "today's `open`" at :5, :66, :69, :146 (old-design wording; "today's" has no date anchor). Comment change only.
- L10: Same-named `FRESH_MS` in resources.ts:27 (2500) and leftovers.ts:29 (5000): not a defect, two different ages. No change.

Stale-word grep over the 14 files for `synopia`, `bat`, `--app`, `--fake`, `dry-open`, `dual`, `creds`, `open.ts`: no hit. highlight.ts:1 matches `bat` only inside "FR-LOG-05a" text search noise (no hit on the word).

## Doc and code mismatches
- D1: architecture.md "preview.ts (adapter: bat)" (lines 26, 117, 221) and "docs/bat.md (new)" say bat; code uses highlight.js (preview.ts:1-8, highlight.ts). Doc side changes. docs/bat.md does not exist; docs/highlight.js.md does. Already known to the caller.
- D2: requirements.md FR-PROC-06 lists "bat" among child commands; the code runs `process.execPath` highlight-child (preview.ts:98-100) and `sw_vers` (macos.ts:313), not bat. Doc side changes (requirements text: "highlight child, ps, footprint, taskpolicy, lsof, sw_vers, sips").
- D3: requirements.md FR-LOG-05 still says "by bat until Phase 25b"; FR-LOG-05a already overrides it. Doc side (drop the bat clause) once the run is closed.
- D4: terms.ts:1-2 comment vs detached.ts:258 use of `Terms.open(id, null)` (see L6). Code is right; the comment changes.
- D5: docs/Claude Code terminals.md "Take-over" table row 79 says SIGINT after 5 s, give up at 10 s, never SIGKILL: matches cli-terminals.ts:17-18, 408-438. No mismatch.
- D6: docs/macOS.md "The process table" and "Processes by an environment variable": match macos.ts:96-97, 122-179. No mismatch.

## Workarounds with their fact in the topic docs
All present: ps locale/zone (macOS.md `ps`, quirk lstart), `\ooo` unvis (macOS.md:89), footprint file-only and `--pid`/exit 66 (:110-121), taskpolicy exit 70 and inheritance (:128-139), pressure from the shell (:148-154), env hidden for shells (:176), lsof types (:183-190), detached job's parent (:194), script on a socket, `^D`, the Ctrl-D echo (:206-226), fs.watch merge/drop (:250), pid-file quirks, tty names with O_NOCTTY|O_NONBLOCK (terminals.md:83-87), highlight synchronous, span across lines, mac extensions (highlight.js.md). Two have no fact line I could find:
- F1: macos.ts:41-43 `alive` treats EPERM as alive. No line in macOS.md or terminals.md says why (standard `kill(2)` semantics). Low; add one line.
- F2: leftovers.ts:46-47 ties to `zsh -c '… eval '<cmd>' …'` quoting: documented in "Claude Code transcripts.md" (named in the header), not rechecked here. unverified; check: grep "eval" in docs/Claude Code transcripts.md.

## Model names
- N1: none. grep for model names and ids in the 14 files finds none.

## Day-job and personal data
None. Grep for the author's name, `neaf`, `/Users/`, email domains in the 14 files: no hit. Comments carry made-up examples only (`ttys004`, `Oracle: demo notes` is in a test, not here).

## Bugs
- B1 [medium]: `nameOf` is taken off its object and called alone, so `this` is undefined. sessions.ts:187 `const read = this.opts.terminals?.nameOf;` then :191 `read(s.id, pid)`. cli-terminals.ts:109 reads `this.dir` inside the `try`, the TypeError is caught, and it returns null. Scenario: wake_session or ListAgents asks a peer chat's name -> the loop waits the full `ms` for a name that cannot arrive, then falls back to the title. Checked with a scripted call: `t.nameOf('S', 7001)` gives `N`, the extracted function gives `null`. Fix: sessions.ts:187 `const t = this.opts.terminals; ... t.nameOf(...)`, or make `nameOf` an arrow property. Tests miss it because they call `reg.nameOf` bound (cli-terminals.test.ts:177) or pass a fake. Needs a code change.
- B2 [low]: leftovers.ts:137 `key.split(' ')` loses the agent id if it holds a space. Agent ids are not shown to hold one. unverified; check: grep the id format in transcript-agents.ts. No change unless an id can have a space.
- B3 [low]: pty.ts:121 `reap.own(v)` runs only once the `pid` line arrives. A daemon crash before it leaves the pty's `script` and `cat` unsignalled. The window is milliseconds. No change needed; note for the record.

## Count summary
Requirements: 0 missing, 0 partial (rows marked "this module's part" have the rest in page or session files). Leftovers 10 (2 need a code change: L1, L2). Doc mismatches 6 (D1-D3 doc side; D4 comment). Bugs 3 (B1 needs a fix). Model names 0. Personal data 0.
