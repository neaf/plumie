# Audit: backend-processes

Paths are under /Users/twerbicki/dev/plumie. Line numbers are per file. Test suites not run (per brief).

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/backend/src/bang.ts | 261 | yes |
| app/backend/src/cli-terminals.ts | 414 | yes |
| app/backend/src/detached.ts | 339 | yes |
| app/backend/src/leftovers.ts | 124 | yes |
| app/backend/src/orphans.ts | 49 | yes |
| app/backend/src/pty.ts | 229 | yes |
| app/backend/src/reap.ts | 165 | yes |
| app/backend/src/resources.ts | 255 | yes |
| app/backend/src/runs.ts | 15 | yes |
| app/backend/src/terms.ts | 152 | yes |
| app/backend/test/bang.test.ts | 648 | yes |
| app/backend/test/cli-terminals.test.ts | 377 | yes |
| app/backend/test/detached.test.ts | 349 | yes |
| app/backend/test/end/leaks.test.ts | 44 | yes |
| app/backend/test/leftovers.test.ts | 70 | yes |
| app/backend/test/reap.test.ts | 265 | yes |
| app/backend/test/resources.test.ts | 239 | yes |
| app/backend/test/support/procs.ts | 55 | yes |
| docs/Claude Code terminals.md | 142 | yes |

Total 4192 lines.

## Functional behavior
- F1: `!` command runs as `$SHELL -c <cmd>` (login false) in the session folder, in one pty, TERM=xterm-256color, PAGER/GIT_PAGER=cat, stderr on its own pipe. Evidence: bang.ts:78-83, pty.ts:64-66. Status: active.
- F2: Output as plain text, out+err capped at 30,000 code points; cut flag; raw stream goes to the page terminal, stderr in red. Evidence: bang.ts:26,136-155, pty.ts:147. Status: active.
- F3: Stop ends the whole tree: SIGCONT to stopped, SIGTERM leaves first, SIGKILL after 3 s to same-start survivors. Evidence: bang.ts:105-109, pty.ts:89-94, reap.ts:125-147. Status: active.
- F4: Ctrl-C typed in the terminal with exit 130 reads as "stopped by you". Evidence: bang.ts:168, terms.ts:85. Status: active.
- F5: A run waits for input when the last line on the last-written stream is prompt-shaped and quiet 1 s; quiet 10 s is a hint only. Never makes the session need you. Evidence: pty.ts:162-228, bang.ts:90-95. Status: active.
- F6: Panel card shows 3 s after start, or at once on waiting; none for a run that ended sooner. Evidence: runs.ts:9-14. Status: active.
- F7: A command the user typed into gets one note line for Claude, no turn. Evidence: bang.ts:203-212, 168-169. Status: active.
- F8: Send to background is a state change only (`bg` timestamp). Evidence: bang.ts:113-118. Status: active.
- F9: CLI record format: bash-input/stdout/stderr write and parse (splitBash, parseBashOutput, typed). Evidence: bang.ts:182-261. Status: active.
- F10: Reads `~/.claude/sessions/<pid>.json` (only `^\d+\.json$`, never `.key`): terminal holders, `free`, `recheck`, `confirm`, `nameOf`. Scan every 2 s plus fs.watch. Evidence: cli-terminals.ts:23,72-78,226-263,308-316. Status: active.
- F11: A pid file counts when pid alive, procStart equal (UTC), kind interactive, entrypoint cli, not spare, not a descendant of the daemon (8 parents). Evidence: cli-terminals.ts:250-252,281-300. Status: active.
- F12: Take-over: SIGTERM, SIGINT after 5 s, give up at 10 s, never SIGKILL; note written to the CLI's tty after exit; wait for transcript stable 500 ms (cap 5 s). Evidence: cli-terminals.ts:374-402,405-414. Status: active.
- F13: Detached runs: marked processes (MARK from identity) found by ps, tied to one Bash call by lineage then start window; shown only 30 s after the call ended; per-call id `detached:<tool use id>`; 10 ended kept per session. Evidence: detached.ts:149-228. Status: active.
- F14: Detached run view: read-only terminal fed by tail of top member's stdout file every 1 s (64 KB start, 1 MB per look). Evidence: detached.ts:230-266. Status: active.
- F15: Detached stop: SIGTERM to members and descendants (last scan), SIGKILL after 3 s to same-start survivors. Evidence: detached.ts:283-314. Status: active.
- F16: Scan pace 3 s for 60 s after a Bash call, else 15 s. Evidence: detached.ts:43-45,117-136. Status: active.
- F17: Subagent leftovers: when a subagent is "waiting" with tasks, one `ps` per 15 s; tasks matched to processes in the session tree by flattened command and start (10 s slack); none match = ended; fallback quiet 30 min. Evidence: leftovers.ts:28-123. Status: active.
- F18: At start, end orphaned bundled CLIs (ppid 1, mark of an open session of this state folder) and their trees. Evidence: orphans.ts:28-48, main.ts:260. Status: active.
- F19: Reaper: take tree by parent pid, end leaves first, owned roots for crash exit (`endAllSync`), `settled` before exit. Evidence: reap.ts:56-152. Status: active.
- F20: Resources: per-session memory (footprint, 15 s), tree walk 5 s, pressure (kernel or sessions > 50% RAM), `forced`, `taskpolicy -b/-B` per pid for sessions not in view, hot + not front also backgrounds the viewed one. Evidence: resources.ts:27-29,164-255. Status: active.
- F21: Terms: raw stream per run, last 512 KB, 16 ms tick, keys and size to pty, 20 ended kept. Evidence: terms.ts:9-12,39-49,146-151. Status: active.
- F22: Test leak guard: ledger + SYNOPIA_TEST_RUN tag, fails on processes the suite left. Evidence: test/end/leaks.test.ts, test/support/procs.ts. Status: active.

## External facts and quirks
- X1: `script(1)` cannot take Node's pipe (socket) as stdin: "tcgetattr/ioctl: Operation not supported on socket". Workaround: `cat` into sh pipe. Code pty.ts:49-61. Source: code, doc terminals.md:124 (live run MC-2).
- X2: Inside the pty a small sh is session leader; Ctrl-C needs the command in the foreground (a `&` child ignores SIGINT). INT/TERM trapped so the sh writes `exit N`. pty.ts:58-59. Source: doc :125-126 (live run 2026-11-27).
- X3: CLI pid file `procStart` is UTC; compare with `LC_ALL=C TZ=UTC ps -o lstart=`, spaces squashed. cli-terminals.ts:281-300, key() 267. Source: doc :34-39 (live).
- X4: SDK children write pid files (`entrypoint: sdk-ts`); only `cli` counts as terminal but others still hold a session. cli-terminals.ts:253. Source: doc :41-46.
- X5: A CLI started with inherited CLAUDE_CODE_* variables writes no pid file; no workaround. Source: doc :48-53 (live).
- X6: Pid file's `name` appears 8-20 s after SDK child starts. cli-terminals.ts:97-107. Source: doc :32 (live run PW-1).
- X7: ps shows stopped as `T`; SIGTERM kills a stopped process with no handler at once, with a handler only after SIGCONT. reap.ts:236 comment; reap.test.ts "macOS: ps shows a stopped process". Source: test.
- X8: Each Claude Code Bash tool command runs under a shell that leads its own session and group, so no process-group signal; walk by ppid. reap.ts:1-20, doc :113-119. Source: capture (PG-1).
- X9: ps shows no environment for shells (`ps -E`); `procsWithEnv` runs two ps and joins. detached.ts:8-12, detached.test.ts:408-435. Source: test, docs/macOS.md.
- X10: `lstart` has whole seconds, so windows get 1 s slack. detached.ts:51,321. Source: code.
- X11: A pid never named by a PTY line reaches `pid` only after the command starts; a stop asked earlier waits (`wanted`). pty.ts:70,92,121. Source: code, test.
- X12: Prompt detection by shape, not by ps state or silence (IN-1). pty.ts:152-172, doc :134-142. Source: capture.
- X13: `fs.watch` merges/drops events, so the 2 s poll runs beside it. cli-terminals.ts:310. Source: docs/macOS.md.
- X14: taskpolicy -b/-B is per pid; a child forked later inherits the parent's state. resources.ts:195-196, resources.test.ts:58-94. Source: test.
- X15: `footprint` exit 66 when no pid found; JSON `bytes per unit`. resources.test.ts:27-56. Source: test.
- X16: Status value `shell` for `!` commands is from CLI binary strings. doc :29. Source: unverified (check: run a `!` in a CLI under a pty and read its pid file).
- X17: Whether the CLI deletes its pid file on exit. doc :31. Source: unverified (check: start and quit a CLI, list the folder).

## Doc and code inconsistencies
- D1: doc :130 says the output goes "16 KB at most" and the command "runs as `zsh -lc`". Code: the page terminal keeps 512 KB (terms.ts:9), bang runs `-c` (bang.ts:83 `login: false`); 16 KB and `-lc` are creds.ts (OUT_CAP creds.ts:35). Doc changes: split into bang and creds rows.
- D2: doc :125 says the refresh gets "a SIGTERM to the group, with no SIGKILL". Code: every stop goes through `reap.endTree` with SIGKILL after grace (pty.ts:93). Doc changes. (creds' grace not checked: unverified; check creds.ts stop call.)
- D3: doc :136 and :141 describe IN-1 runs with TERM=dumb; code sets xterm-256color (bang.ts:78). Historical; mark as such.
- D4: doc :1,:63 etc. name the app "Synopia" (24 lines); the code names via `APP.name` (cli-terminals.ts:361). Doc changes.
- D5: bang.ts:12 comment says Ctrl-C reaches "the pty's SIGINT to its group" fine; bang.ts:8 says plain text "capped at 30,000"; code also cuts at 8x raw (bang.ts:144), undocumented. See B2.
- D6: reap.ts:1 comment "FR-PRC-01..03" and orphans.ts:1 "FR-PRC-04": ids exist in functional-requirements.md (not checked: unverified; check grep FR-PRC).

## Assumptions to revalidate
- A1: Child forked after `taskpolicy -b` inherits it, so new children of a same-state parent are skipped. resources.ts:193-196. If false, new processes run at wrong priority until parent changes state.
- A2: The page sends only user keys to `terms.input`; any data (e.g. an xterm reply sequence) sets `typedInto` and makes the run "yours" (terms.ts:62-67, bang.ts:169). Unverified; check app/web terminal input path for focus or query replies.
- A3: `/usr/bin/script`, `/bin/stty`, `cat`, `/bin/sh` behave as macOS 26. pty.ts:44-61. Breaks on other OS.
- A4: CLI pid file field names and `kind`/`entrypoint` values (CLI 2.1.325-2.1.330). cli-terminals.ts:243-253. Fails safe: no terminal seen.
- A5: A marked process's top is the child of pid 1; macOS launchd adoption. detached.ts:163,187; under a sandbox or another init this finds nothing.
- A6: `ps` shows the env var only after the arguments and not for shells. detached.ts:8-12.
- A7: Bash call's shell leads its own pgid (PG-1). detached.ts:187.
- A8: `ps -o lstart` seconds are whole and stable per process. reap.ts:385-391, detached.ts:219.
- A9: Subagent task command appears in `zsh -c … eval '<cmd>'` with quotes escaped. leftovers.ts:5-9.
- A10: MARK has no collision with other apps; uses APP.mark. detached.ts:40.

## Bugs
- B1 [medium]: bang `take` re-runs `plainText` and spreads two code-point arrays over the whole raw buffer on every chunk: O(n^2) up to 240K chars (8 x cap) per run. bang.ts:143-153. Scenario: `yes | head -c 200000` or a build printing fast: each chunk costs ~O(buffer), main thread blocked, page ticks late. Stops after `full`.
- B2 [low]: "cut" is also triggered by raw size > 8 x cap even when the plain text is short. bang.ts:144-149. Scenario: a progress bar rewriting with `\r` / escapes emits 300 KB raw, 2 KB plain: run is cut at 240K raw, the record says "[Output cut at 30,000 characters]" and later output is lost to Claude.
- B3 [low]: `plainText` deletes every literal `^D`. pty.ts:149. Scenario: output "Press ^D to exit" reaches Claude as "Press  to exit".
- B4 [medium]: unthrottled byte volume to pages: `Term.pending` grows for 16 ms with no byte cap and goes out as one frame per tick. terms.ts:39-49,98-106. Scenario: `yes` in a `!` run emits MBs per second as WebSocket frames; `kept` is bounded but the frames are not. Also the process is not stopped after `full` (bang.ts:141).
- B5 [low]: SIGKILL timer in `stopRun` and `look` timer are `unref`'d. detached.ts:309-312. Scenario: user stops a run whose process ignores TERM and quits the app within 3 s: no SIGKILL. (pty.ts path is awaited by `reaper.settled`, detached path is not.)
- B6 [low]: `Terms.resize` stores `this.size` before checking the term has a pty. terms.ts:129-134. Scenario: a page viewing a detached (read-only) run's terminal resizes: the next `!` command starts at that size, not the last interactive one.
- B7 [low]: `processOf` matches by substring. leftovers.ts:49-55. Scenario: task command `sleep 5` matches a live `sleep 50` in the tree: task counted as running, subagent never done until the 30 min fallback is moot (a match keeps it running).
- B8 [low]: Term `kept.slice(-RAW_KEEP)` can start inside an escape sequence or surrogate pair. terms.ts:41. Scenario: page opens a view of a long run: first line garbled.
- B9 [low]: detached `scan()` joins an in-flight scan, so a `bash()` event during a scan gets no fresh look. detached.ts:117-121,144-147. Scenario: Bash call ends mid-scan: next look is at the 3 s timer; `MIN_LIFE_MS` hides it anyway. Effect small.
- B10 [low]: runs of a closed session are never pruned (`prune` only for touched sids) and their ended Terms stay up to 20. detached.ts:54,226,274-279. Scenario: sessions opened and closed over a long daemon life keep up to 10 ended runs each.
- B11 [low]: test helper `delete process.env.SYNOPIA_SESSION` only; under Plumie the session env is PLUMIE_SESSION. test/support/procs.ts:15. Scenario: tests run inside a Plumie session: backend under test uses `APP.mark` default (SYNOPIA_), so no clash today; breaks if tests start passing `--app Plumie`.

## Dead code, leftovers, stale comments
- L1: bang.ts `Bang.pid` getter (121-123): no user found by grep in src (session.ts:1098 is another `pid`). unclear; check before removal.
- L2: `PtyEnd.killed` set (pty.ts:85) but bang.ts ignores it. Minor.
- L3: bang.ts:12-14, pty.ts:2, doc: comment ids "R5.13", "IN-1", "FR-*" fine, but dated narration ("2026-12-01, the user: ...") in detached.ts:3-5, leftovers.ts:1-3, bang.ts:203-205 are history, not behaviour. Move to notes.
- L4: doc :132 "mcp.ts could use it": speculation.
- L5: doc :136-139 IN-1 historical (TERM=dumb) kept as evidence; keep but label.
- L6: `OrphansEnded.cli` etc fine; no dead exports found beyond L1. Tests import `reaper` global in bang.test.ts:11 (shared state across tests: `reaper.settled()`), acceptable.
- L7: cli-terminals.ts:21 `ANCESTRY` comment "Synopia's own pid".

## Synopia mentions and dependencies (what each becomes)
Code comments naming the app (become "the app" or "Plumie"; no behaviour):
- cli-terminals.ts:21,37,61,97,114,279 (comments/type doc: "Synopia's own pid/process").
- detached.ts:3,6,26; leftovers.ts:1,8; reap.ts:1; resources.ts:1,2,3,16,34,157; runs.ts:1; terms.ts:1.
Behaviour-bearing, via identity.ts (the `--app` switch, `APP`):
- cli-terminals.ts:2 `import { APP } from './identity.ts'`; takeoverNote uses `APP.name` (361). Becomes constant "Plumie" once identity switch is removed.
- detached.ts:32,40 `MARK = APP.mark` (= `SYNOPIA_SESSION` by default, `PLUMIE_SESSION` with `--app Plumie`); detached.ts:289 `APP.name` in a user error string; orphans.ts imports MARK. Becomes a single `PLUMIE_SESSION` constant. Note: processes started by a Synopia build keep the old mark; orphans from before the switch are not found (one-time).
- Env var names in tests: test/bang.test.ts:36 SYNOPIA_BANG_T (invented, rename); test/end/leaks.test.ts:2,3,13,40 and test/support/procs.ts:5,7,15,18 SYNOPIA_TEST_RUN, SYNOPIA_TEST_LEDGER, SYNOPIA_SESSION (also in app/check.sh:29-31, identity.ts:11-13: rename together to PLUMIE_TEST_*; procs.ts:15 must delete the real session var).
- Temp dir prefixes `synopia-*` in tests: bang.test.ts:25, cli-terminals.test.ts:15,242, detached.test.ts:18, reap.test.ts:157 (via grep line 157 `synopia-reap-`), resources.test.ts:16. Rename to `plumie-*`.
- Test expectations of the string "Synopia took over this session": cli-terminals.test.ts:362 (default APP); becomes "Plumie took over" when the default changes. detached.test.ts:102 fake path `/Applications/Synopia.app/...`.
- Test comments: bang.test.ts:417, cli-terminals.test.ts:52,76,83,87,220,222, resources.test.ts:66,147.
- docs/Claude Code terminals.md: 24 lines with "Synopia" (:3,22,25,26,30,32,43,45,46,50,63,67,69,70,71,74,101,107,109,113,117,119,136,141); the note text at :74 must read "Plumie took over ...". Rename in one pass.
- No same-backend.sh, no `--app` literal and no dual-backend rule in these files. They depend on the dual-backend rule only via identity.ts (not in my files).

## Improvement areas
- I1 [medium, CPU]: Several separate process listings run on timers: Resources `procRows` every 5 s (resources.ts:95) plus a walk inside every 15 s sample (214-215), Detached two `ps` (env and plain) every 3-15 s (detached.ts:150), Leftovers `procCommands` every 15 s when needed, CliTerminals `ps` per unverified pid. One shared snapshot (rows with command/pgid/start) refreshed on one timer would serve all four. Mechanism: each `ps -wwxE` of all the user's processes costs tens of ms; run concurrently they stack.
- I2 [medium, CPU]: `treeOf` builds `kids` with `kids.set(ppid, [...old, r])` (reap.ts:43): O(n^2) for a parent with many children (launchd). Resources calls it once per pid per session per walk (resources.ts:175), so the map is rebuilt for every root pid every 5 s. Build once per listing; push into arrays.
- I3 [medium, main-thread IO]: CliTerminals scan reads and parses every `<pid>.json` with sync `readFileSync` (cli-terminals.ts:239) every 2 s and on every fs.watch event; CLIs update their file on each status change, so busy machines scan back to back (the `again` flag at :170-178 allows continuous re-scans). Add a minimum interval between scans; cache by mtime.
- I4 [medium]: Resources.prioritise awaits one `taskpolicy` spawn per pid in sequence (resources.ts:197); a view switch on a 100-process tree is 100 spawns, and the walk lock (164-167) blocks the next walks. Run in small parallel batches.
- I5 [low]: `Detached.descendants` uses `todo.shift()` and `out.some` per child: O(n^2) (detached.ts:331-338). Use a children map (as treeOf) and a Set.
- I6 [low]: Detached scan `[...this.runs.values()].find(...)` per top (detached.ts:191) and `of(sid)` filter over all runs per call (140). Index by sid.
- I7 [low]: `Bang.take` and `InputWatch.take` re-arm two timers per chunk (pty.ts:199,211-226) and `looksLikePrompt` runs plainText on the 2 KB tail; fine, but `plainText` on the full raw is the real cost (B1). Process incrementally: keep a carry for an unfinished escape, append plain text, count code points once.
- I8 [low, memory]: per run: raw out/err up to 240K chars (bang.ts:71,144) + run.out/err 30K + term kept up to 640K chars (terms.ts:9,41). Per live or ended term about 0.6 MB; 20 ended + live + detached runs: roughly 15 MB worst case. Bounded. The raw copy in Bang can be dropped once `full` (set to ''), and Term `kept` could be capped at 256 KB for ended runs.
- I9 [low]: `CliTerminals.verified` cleared whole at 500 (cli-terminals.ts:303) rather than evicted; entries for dead pids removed only when seen (`known`/`verify`). Bounded, fine; evict dead pids per scan instead of clear-all.
- I10 [low]: `Reaper.ending` polls full `ps` every 100 ms for up to 3 s per end (reap.ts:136-141). Many sessions closing at once (idle ends under pressure) multiply that; poll with `kill -0` per member and list once at the end.
- I11: Reliability: `Detached.stopRun` kills only processes in the last scan's list (up to 15 s old, detached.ts:292); children spawned since are missed. Take a fresh `procsWithEnv` or `Reaper.take` per member before signalling.
- I12 (split seams, largest of my files; none is one of the three named modules):
  - bang.ts 261 lines: runner (21-178: Bang class, options, cap/tick) vs the CLI record format (180-261: bashInput, bashOutput, took, bashNote, splitBash, parse*). The format half is a pure module also used by transcript code; move to `bang-format.ts`.
  - detached.ts 339 lines: attribution scan (149-228 + windowCall 319-328) vs run view/file reading (230-272) vs stop (281-314) vs `descendants`. Seams: `detached-scan.ts` (pure function: procs + calls -> runs), `detached-view.ts` (file tail to Term), stop.
  - cli-terminals.ts 414 lines: registry (CliTerminals 65-325) vs take-over mechanics (EndDeps, endTerminal, waitStable, takeoverNote, ttyDevice 329-414).
  - reap.ts, orphans.ts, runs.ts, terms.ts, leftovers.ts, resources.ts are single-purpose; resources.ts mixes host report parsing (hostOf 37-44), memory, pressure and priority: could split `priority` from `memory`.

## Interfaces
- Exposes:
  - bang.ts: `Bang` (run, kill, toBackground, pid, cap), `BangRun`, BANG_CAP, `bashInput/bashOutput/bashNote/typedLine/took/splitBash/parseBashInput/parseBashOutput` (used by session.ts and transcript code).
  - pty.ts: `shellPty`, `PtyStart/PtyRun`, `plainText`, `InputWatch`, `looksLikePrompt` (creds.ts, bang.ts).
  - terms.ts: `Terms` (open, get, input, resize, onPart, size) and `Term`; publisher.ts, router.ts, session(s).ts, creds.ts, detached.ts use it. Frame `TermPart`.
  - runs.ts: `cardAt`, CARD_AFTER_MS (bang.ts, creds.ts).
  - reap.ts: `reaper` singleton, `Reaper`, `treeOf`, `Member` (sdk.ts, pty.ts, orphans.ts, resources.ts, leftovers.ts, session.ts GRACE_MS, main.ts).
  - cli-terminals.ts: `CliTerminals` (start, stop, onChange, nameOf, holder, free, recheck, confirm, scan, end), `takeoverNote`, `realEnd` (session.ts, sessions.ts, main.ts).
  - detached.ts: `Detached` (start, stop, bash, of, scan, stopRun, readFiles), MARK, `DetachedMeta` (publisher meta).
  - leftovers.ts: `Leftovers` (start, stop, check). orphans.ts: `endOrphans`, `orphansIn`.
  - resources.ts: `Resources` (start, stop, viewed, setHost, inView, pressed, forced, memOf, frame, walk, sample), `hostOf`, `shown`, `MemoryFrame`.
- Consumes: macos.ts (`procRows`, `procRowsSync`, `procsWithEnv`, `procCommands`, `procStart`, `startMs`, `unvis`, `sameStart`, `signal`, `alive`, `stdoutOf`, `ttyOf`, `parentOf`, `descendsFrom`, `footprints`, `setBackground`); identity.ts `APP`; transcripts.ts `findTranscript`; task-output.ts `outputSize/readOutput`; transcript.ts types `BashCall`, `Background`; log.ts.
- Concurrency: all in the daemon's single Node event loop. Child processes: `/bin/sh` + cat + script per pty (own process group, `detached: true`); `ps`, `lsof`, `footprint`, `taskpolicy`, `stty` via execFile. Timers (all unref'd): CliTerminals 2 s + fs.watch; Detached 3/15 s scan + 1 s file read; Leftovers 15 s; Resources 5 s walk + 15 s sample; Term 16 ms tick; Bang 100 ms tick; InputWatch 1 s/10 s timers. One in-flight guard each (`scanning`, `checking`, `walking`, `sampling`). Sync IO on the loop: pid-file reads (cli-terminals.ts:239), `stat` in waitStable, `procRowsSync` in the crash exit.

## Open questions for the user
- Q1: After the Synopia name goes away, should the process mark change to `PLUMIE_SESSION` only? Recommendation: yes; accept that orphans from a last Synopia run are not found once.
- Q2: When a `!` run exceeds the cap, should it keep running and stream to the page (today) or be stopped? Recommendation: keep, but cap bytes per frame (B4).
- Q3: Should the "cut at 8x raw" rule (B2) count plain text only? Recommendation: yes, with incremental plain-text processing (I7).
