# Final audit: backend platform

Files: app/backend/src/{main,daemon,daemon-files,login-env,identity,log,events,open,paths,folders,child}.ts. Read against requirements.md, deviations.md, docs/Daemon files.md, docs/macOS.md.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| main.ts | 375 | yes |
| daemon.ts | 463 | yes |
| daemon-files.ts | 189 | yes |
| login-env.ts | 106 | yes |
| identity.ts | 40 | yes |
| log.ts | 31 | yes |
| events.ts | 55 | yes |
| open.ts | 99 | yes |
| paths.ts | 74 | yes |
| folders.ts | 124 | yes |
| child.ts | 81 | yes |

## Requirements
Rows of "FR to module traceability" naming these files.
| ID | Code location | Status |
|---|---|---|
| FR-PLAT-01 | daemon-files.ts:16,120-163 (lock, EXIT); daemon.ts:297-305 (exit 3) | implemented |
| FR-PLAT-02 | daemon-files.ts:31-93 (parse, atomic write, own-pid removal) | implemented |
| FR-PLAT-06 | main.ts:49-100 | partial: "bad value exits 2" holds only for `--port`, `--badge` and `--sdk-script` without `--claude-dir` (main.ts:79-88,94). `--idle-ms`, `--exit-idle-ms`, `--update-read-ms`, `--successor-ms` fall back to the default silently (main.ts:90-93); `--after abc` becomes NaN and is passed on (main.ts:110). docs/Daemon files.md "Exit codes" lists only what the code does, so the doc matches the code and FR-PLAT-06 is the looser side. |
| FR-PLAT-07 | login-env.ts:17-106; main.ts:124 | implemented |
| FR-PLAT-08 | daemon.ts:28-46,422-426; main.ts:280-283 (`busy`) | implemented |
| FR-PLAT-09 | daemon.ts:84-230,432-445 | implemented |
| FR-PLAT-10 | daemon.ts:346-377 (order), 322-331 (crash); main.ts:348-368 | implemented |
| FR-PLAT-11 | daemon.ts:250,357-365 (10 s watchdog) | implemented |
| FR-PLAT-13 | daemon.ts:199-208 (fd closed in `finally`), 389-402 (`handover.failed` cause) | implemented (the shell half is outside this module) |
| FR-PLAT-14 | identity.ts:32; main.ts:78 | implemented (backend half) |
| FR-PLAT-15 | main.ts:296-302 (`pickFolder` file) | implemented (backend half) |
| FR-PLAT-18 | daemon.ts:337-342 (SIGUSR2 memory line); main.ts:77-78 flags | implemented (backend half) |
| FR-PLAT-19 | daemon-files.ts:178-189; daemon.ts:419-426; log.ts:16-29 | implemented. The rotation timer runs only when `parent` is true (daemon.ts:423), so a `--no-parent` daemon never rotates daemon.log. Matches "checked at ready and every 60 s" for the app. |
| FR-PLAT-20 | open.ts:46-99 | implemented |
| FR-SES-02 | folders.ts (check, ready, makeDated) | partial: `makeDated` is sync (folders.ts:91). Recorded deviation, deviations.md:592. No change needed. |
| FR-LOG-16, 17 | events.ts | FR-LOG-17 implemented (ring of 60, events.ts:12,33-36; basenames, scrubbed raw). FR-LOG-16 (hover time on marks) has no code in events.ts; it is page-only. The traceability row names events.ts for 16 wrongly. Row change, no code change. |
| FR-PROC-06 | child.ts:27-77 | implemented. Spawn error resolves (68), SIGTERM then SIGKILL (37-43), caps per chunk (58-64). The FR text names `bat`, which no code runs (requirements text stale, no code change). |
| FR-REN-01 | identity.ts:28-40 | implemented |
| FR-REN-02 | main.ts:49-72 (`strict: true`, no `app`, `fake`, `dry-open`) | implemented; recovery documented in docs/Daemon files.md "The one refused handover" |
| FR-REN-03 | identity.ts:34; main.ts:126 (`delete process.env[DETACHED_MARK]`) | implemented here; detached.ts is outside this module |
| FR-REN-07 | open.ts:54 ("from Plumie"); daemon.ts:303,325,351,459 (`APP.name`) | implemented |
| FR-REN-10 | grep of the 11 files for `Synopia`, `synopia`, `SYNOPIA`: none; paths come from `APP` | implemented |
| FR-REN-11 | identity.ts:32-37 | implemented |
| NFR-09 | daemon.ts (async hash, stat cache 89-134) | implemented for this file |
| NFR-16 | login-env.ts:17 (5 s) | implemented |
| NFR-20 | daemon-files.ts:63-64, main.ts:99-100 | partial: backend.log is created without a mode (log.ts:17,24), so 0644 under the user's umask. The app's log folder `~/Library/Logs/Plumie` is 0755 by default. The log holds ids and event names only, so the exposure is low. See B2. |
| NFR-21 | child.ts, daemon.ts:322-333,357-365 | implemented |

Missing IDs: none.

## Leftovers
- L1: identity.ts:31 and :8: `Identity.env` (`'PLUMIE_'`) is read by no code. `grep "APP\.env\b" app/backend` finds none outside identity.test.ts:17, which only pins the value. Constants for the names it prefixes are written out one by one (`mark`, `loginEnvFlag`, `envBegin`). Dead field. Needs a code change (drop the field and the test line) or a comment that it documents the prefix.
- L2: daemon-files.ts:165-174 `lockOwner` and :102-105 `isLive` (with `Probe`, `realProbe`, 95-96): used by tests only (daemon-files.test.ts, daemon.test.ts). Production never calls them; the app asks by ping and the shell has its own check. Dead in production. Needs a decision: delete with their tests, or keep as test helpers moved out of src.
- L3: daemon.ts:135 `codeHash`: used by daemon.test.ts only. Same kind as L2.
- L4: daemon.ts:270,451 `Daemon.state` getter and `DaemonState` export: no reader in src or test. Dead. Needs a code change (small).
- L5: daemon.ts:79 `isPageFile` filters dot names and `WEB_SKIP` again after `walk` already skipped them (daemon.ts:60). Redundant for the real io; it matters only for a fake `HashIo`. Keep or drop; no behaviour change.
- L6: main.ts:47 `expand` and folders.ts:39 `expand` are two copies of `~` expansion with different rules (main resolves relative paths against cwd; folders returns null for them). Not dead; one owner would be cleaner (see I2).
- L7: Exports with no user outside their file: daemon.ts `IDLE_EXIT_MS`, `UPDATE_READ_MS`, `SUCCESSOR_MS`, `WEB_DIR`; daemon-files.ts `DAEMON_FILE`, `LOCK_FILE`, `LOG_LIMIT`; login-env.ts `LOGIN_ENV_TIMEOUT_MS`; open.ts `OPEN_EXT`, `BUNDLE_EXT`; folders.ts `PROTECTED_HOME`, `PROTECTED_ROOTS`. Harmless constants. No change needed.
- L8: child.ts:1-6 header says "Every child the backend runs goes through here except the CLI (sdk.ts) and the pty (pty.ts)". Not true: daemon.ts:203 (successor spawn, detached with IPC; reason sound), login-env.ts:73 (login shell, own process group kill; sound), open.ts:75 (`execFile` with a 10 s timeout), pty.ts:101 (`stty` execFile), macos.ts:193 (`execFileSync`, crash exit only, commented at macos.ts:189). Same sentence in docs/macOS.md:93 ("Child commands"). Stale comment and doc. Needs an edit of both (name the exceptions) or moving open.ts to `runChild`.
- L9: events.ts:4-5 says "Fed by mcp.ts (...), main.ts (...)". mcp.ts does not import Events; main.ts feeds it through the `event` callback (main.ts:286). Wording only.
- L10: main.ts:1-4 head comment and architecture.md:42 say main.ts "holds no logic of its own". main.ts holds the image handler (325-337), `pickFolder` (298-302), `claudeFound` (156-158), `busy` (280-283), `expand`. Architecture claim is stale; the code is the larger side. See I1.
- L11: Comment refs to the old numbering: daemon.ts:1 "requirements R2.8", folders.ts:1,47 "R3.3, R3.11, R3.13". These resolve in docs/requirements.md (R2.8, R3.3, R3.11 exist; R3.13 is named in R3.3's text) and AGENTS.md still names it the source of truth. Not stale.
- No hits in the 11 files for Synopia, bat, the dual backend, `--app`, `--fake`, `--dry-open`, same-backend.

## Doc and code mismatches
- D1: docs/Daemon files.md "The app's identity" table says the in-process MCP server constant is in `agent-tools.ts`; code: `SERVER = APP.mcpServer` lives in own-tools.ts:11 (identity.ts:4 also says own-tools.ts). Doc changes.
- D2: docs/Daemon files.md "Exit codes" says exit 2 covers "an unknown flag or a missing value, `--port`, `--sdk-script` without `--claude-dir`"; code also exits 2 for a bad `--badge` (main.ts:84-88). Doc changes (add `--badge`).
- D3: docs/Daemon files.md "Lifecycle" and FR-PLAT-19 say the 5 MB rotation is checked "with each idle-exit check"; under `--no-parent` there is none (daemon.ts:423). Doc line is true for the app; add "(not under --no-parent)". Doc changes.
- D4: docs/macOS.md:93 child.ts header: see L8.
- D5: FR-PLAT-06 "bad value exits 2" vs main.ts:90-93, 110: see Requirements. Requirement wording changes, or code (B1).
- D6: architecture.md:42 "main.ts ... holds no logic of its own": see L10. Architecture changes.
- Other claims checked and true: daemon.json fields and checks, lock file rules, `O_EXLOCK = 0x20`, rotation at 5 MB copytruncate, watchdog 10 s, handover steps and `handover.failed` causes, login-env allow-list and marker, open allow-list and bundle rule, backend.log location rule (main.ts:104-106), stop and crash stderr lines.

## Model names
- N1: none. grep of the 11 files for `claude-`, `opus`, `sonnet`, `haiku`, model ids finds no model name.

## Bugs
- B1 [low]: main.ts:90-93, 110. `--idle-ms=abc` or `--after=abc`: the first silently runs with the default, the second passes NaN to `awaitHandover` (daemon.ts:225), where `alive(NaN)` decides and the successor may skip the wait. Scenario: a typo in a test-only flag changes timing with no error, against FR-PLAT-06. Needs a code change (exit 2 on a non-numeric value) or FR-PLAT-06 reworded.
- B2 [low]: log.ts:17,24. `~/Library/Logs/Plumie/backend.log` and its folder are made with default modes (0644 / 0755), while NFR-20 says files 0600. Scenario: another local user reads event names and session ids from the log. Mitigated by "ids only". Needs a code change (`mkdirSync` mode 0o700 and a one-time chmod of the file) or NFR-20 limited to the state folder.
- B3 [low]: daemon.ts:288,444. If the first code read fails at start (a checkout in progress), `code` is `'unknown'` and `UpdateCheck` runs on it, so the first good hash differing from `'unknown'` reads as an update after two equal readings; a handover follows once idle. Scenario: daemon started during a `git checkout` restarts itself once with no code change. Self-heals; no data loss. Optional code change (retry the first read).
- B4 [low]: daemon.ts:357. The stop watchdog timer is not `unref`'d and never cleared. It only fires at the moment of exit anyway, so no effect today. Listed for completeness; no change needed.
- B5 [low]: daemon.ts:214. `child.once('error')` is removed after its first firing; a second `error` on the successor's child after `loaded` (a failed `kill`) has no listener and throws, which the crash handler turns into exit 1. Scenario: `abort()` kill failure on a successor already gone. Rare. Needs a code change (`on` instead of `once`) if wanted.

## Improvement areas (code change optional)
- I1: main.ts: move the image route (325-337), `pickFolder` and `claudeFound`/`claudeFrame` out so the composition root only wires (architecture.md:42).
- I2: one `expand` for `~` paths (main.ts:47, folders.ts:39).
- I3: open.ts runs `execFile` outside `runChild`; moving it makes L8 true and gives the same grace and cap rules.

## Summary
Requirement IDs: 27 traced rows; implemented 24, partial 3 (FR-PLAT-06, FR-SES-02 by recorded deviation, NFR-20), missing 0. Leftovers 11, doc mismatches 6, model names 0, bugs 5 (all low).

Findings that need a code change: B1 (or reword FR-PLAT-06), B2 (or reword NFR-20), L1 (`Identity.env`), L2 and L3 (test-only exports), L4 (`Daemon.state`), L8 (child.ts header, docs/macOS.md:93).
Doc-only changes: D1, D2, D3, D6, FR-LOG-16 traceability row.
