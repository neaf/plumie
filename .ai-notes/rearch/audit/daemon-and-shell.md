# Audit: daemon-and-shell

Commit 753aadc, branch rearch/2026-12-21. No tests or checks were run. Line numbers are per file.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/backend/dev/same-backend.sh | 21 | yes |
| app/backend/src/bundle.ts | 226 | yes |
| app/backend/src/daemon-files.ts | 189 | yes |
| app/backend/src/daemon.ts | 422 | yes |
| app/backend/src/folders.ts | 166 | yes |
| app/backend/src/identity.ts | 69 | yes |
| app/backend/src/log.ts | 31 | yes |
| app/backend/src/login-env.ts | 104 | yes |
| app/backend/src/macos.ts | 305 | yes |
| app/backend/src/open.ts | 89 | yes |
| app/backend/src/paths.ts | 65 | yes |
| app/backend/test/bundle.test.ts | 183 | yes |
| app/backend/test/daemon-files.test.ts | 200 | yes |
| app/backend/test/daemon-harness.ts | 165 | yes |
| app/backend/test/daemon.test.ts | 362 | yes |
| app/backend/test/folders.test.ts | 107 | yes |
| app/backend/test/handover.test.ts | 148 | yes |
| app/backend/test/identity.test.ts | 38 | yes |
| app/backend/test/login-env.test.ts | 75 | yes |
| app/backend/test/macos.test.ts | 60 | yes |
| app/backend/test/open.test.ts | 96 | yes |
| app/backend/test/paths.test.ts | 45 | yes |
| app/backend/test/shell-contract.test.ts | 139 | yes |
| app/backend/test/support/lock-taker.ts | 17 | yes |
| app/backend/test/takeover.test.ts | 259 | yes |
| app/backend/test/upgrade.sh | 5 | yes |
| app/backend/test/upgrade.ts | 120 | yes |
| app/shell/AppDelegate.swift | 191 | yes |
| app/shell/Backend.swift | 380 | yes |
| app/shell/DaemonFiles.swift | 56 | yes |
| app/shell/HostState.swift | 38 | yes |
| app/shell/Info.plist | 17 | yes |
| app/shell/Menus.swift | 58 | yes |
| app/shell/TitleBar.swift | 99 | yes |
| app/shell/WebView.swift | 173 | yes |
| app/shell/main.swift | 11 | yes |
| docs/Daemon files.md | 173 | yes |
| docs/WKWebView and AppKit.md | 142 | yes |
| docs/macOS.md | 193 | yes |

39 files, 5237 lines.

## Functional behavior
- F1: One daemon per state folder, enforced by an exclusive non-blocking flock on `backend.lock` (O_EXLOCK 0x20). The lock goes with the process, however it ends. The file is never removed. Evidence: daemon-files.ts:100-131 (acquireLock). Status: active.
- F2: `daemon.json` `{pid, procStart, port, token, version, code, v, handover?}` is written atomically (tmp + rename, 0600, explicit chmod), validated strictly on read, and removed only by its own pid. Evidence: daemon-files.ts:29-57, 27-44. Status: active.
- F3: Exit codes 0 ok, 1 crash, 2 bad args, 3 locked, 4 cannot listen. The shell reacts to 3 (waits for the other daemon's file). Evidence: daemon-files.ts:15; Backend.swift:180-183. Status: active.
- F4: `daemon.log` copytruncate rotation at 5 MB, checked at ready and on every idle tick (60 s). Evidence: daemon-files.ts:156-166; daemon.ts:378,384. Status: active.
- F5: Idle exit after 30 min with no page connected and nothing running. Not under `--no-parent`. Evidence: daemon.ts:24-46, 380-386. Status: active.
- F6: Code hash (SHA-256 over `src/**/*.ts`, `package-lock.json` and the page files, first 16 hex). Read every 10 s, with a per-file (size, mtime, ctime, ino) cache. An update is pending when a new hash reads the same twice. Evidence: daemon.ts:72-123, 125-163, 387-404. Status: active.
- F7: Under the app, the daemon snapshots the page files' bytes at start and serves them with the hash. Under `--no-parent` it reads from disk. Evidence: daemon.ts:88-92, 261. Status: active.
- F8: Handover to a successor. The old daemon spawns a detached successor with `--after <pid>` and an IPC slot. It waits up to 20 s for `loaded`. On failure it stays and toasts. If work started meanwhile (update only) it aborts and defers to the next reading. On success it marks `daemon.json` with `handover`, stops and exits 0. Evidence: daemon.ts:165-210, 340-370. Status: active.
- F9: Stop order: refuse frames, mark or remove `daemon.json`, stop modules, wait for the reaper (3 s grace), flush `state.json`, close server, release lock, exit 0. Evidence: daemon.ts:320-338. Status: active.
- F10: A crash writes the trace to stderr, ends every owned process tree synchronously, flushes state and exits 1. Evidence: daemon.ts:296-306. Status: active.
- F11: SIGUSR2 logs a memory figure (rss, heap, external, arrayBuffers). Evidence: daemon.ts:311-316. Status: active (perf tooling).
- F12: Identity from `--app <Name>` (`/^[A-Z][A-Za-z0-9]{0,31}$/`). It gives name, id, state dir, log file, env prefix, session mark, login flag, begin marker, MCP server name, temp prefix, and `defaultMode` ('auto' only for Plumie). Default app is Synopia. Evidence: identity.ts:31-69. Status: active.
- F13: Login-env capture: `$SHELL -l -i -c 'printf <marker>\0; /usr/bin/env -0'`, 5 s limit, process group killed on timeout. It merges an allow-list into process.env (PATH is login-first). Fallback prepends Homebrew, asdf shims and node's folder. It sets `<ENV>LOGIN_ENV=1` so a successor skips it. Evidence: login-env.ts:1-104. Status: active.
- F14: Bundle reader for the harness plugin: name, skills, agents, rules, rules hash. A missing bundle is null plus one `harness.missing` line. `BundleWatch` stats the files every 10 s and reloads after two equal readings. `appendFor` builds the system-prompt append (name line, rules unless the user's CLAUDE.md holds them whole, decided lines). Evidence: bundle.ts:1-226. Status: active.
- F15: `/usr/bin/open` through execFile only. Absolute existing paths. http/https URLs only. An extension allow-list opens documents. Everything else, folders and bundles included, is revealed with `-R`. Evidence: open.ts:12-89. Status: active.
- F16: Folder helpers: known folders (no disk read), one-readdir completion (max 500), one-stat checks (max 200 paths, protected folders only when chosen), mkdir -p, dated sub-folders ("YYYY-MM-DD HH.MM", up to 99). Evidence: folders.ts. Status: active.
- F17: Display paths: real /tmp back to /tmp, real home back to home, then `~`. In texts only where a path starts. Evidence: paths.ts. Status: active.
- F18: macOS probes, all async with timeouts: `ps` fields, process listings with env, process rows, `lsof` stdout, `footprint`, `taskpolicy`, `sw_vers`. Evidence: macos.ts. Status: active.
- F19: Backend log: one line per event, values sanitised, never throws. Evidence: log.ts. Status: active.
- F20: Shell finds a live daemon (pid runs, `ps` start equals procStart, ping pid equals daemon.json pid) or spawns one detached (setsid, CLOEXEC_DEFAULT, signals reset, stdout and stderr to daemon.log 0600). Waits up to 20 s. Evidence: Backend.swift:79-95,145-187,239-304. Status: active.
- F21: Shell polls `/api/badge` every 2 s, carrying memory pressure, thermal state and front-app. Notices a lost daemon. A handover waits 20 s for the successor. A second loss within 60 s shows the error view. Evidence: Backend.swift:308-356; HostState.swift. Status: active.
- F22: Stop All Work (⌥⌘Q) and Restart Backend Now: a quit-check first, an NSAlert if work runs, then POST /api/stop (SIGTERM after 15 s to the same process only) or /api/restart. Evidence: AppDelegate.swift:62-105; Backend.swift:99-123. Status: active.
- F23: ⌘Q, a crash or SIGTERM of the app ends only the app. The daemon goes on. Evidence: AppDelegate.swift:11-19,58-60. Status: active.
- F24: One WKWebView on the daemon's origin. Navigation off-origin is cancelled and http(s) goes to the browser. New windows are refused. A `pickFolder` message handler shows an NSOpenPanel sheet, backend-origin frames only. Evidence: WebView.swift. Status: active.
- F25: Page chrome injected at document start and live: `html.in-app`, `html.fullscreen`, `--titlebar`, `window.PLUMIE_CLOCK24`, optional `window.PLUMIE_CHATS_DIR`. Evidence: WebView.swift:81-91. Status: active.
- F26: Safari-style page zoom (12 steps, saved in UserDefaults `pageZoom`). The drag strip widens by the zoom. Evidence: WebView.swift:34-70; TitleBar.swift; AppDelegate.swift:75-98. Status: active.
- F27: Integrated title bar: native drag strip over the sidebar, double-click follows the system setting. Evidence: TitleBar.swift. Status: active.
- F28: Backend-down view with the last daemon.log line and a restart button. Evidence: AppDelegate.swift:156-196. Status: active.
- F29: Debug hooks: `PLUMIE_SNAPSHOT`, `PLUMIE_DEBUG_DRAG`, `PLUMIE_STATE_DIR`, `PLUMIE_SDK_SCRIPT`, `PLUMIE_EXIT_IDLE_MS`, `PLUMIE_CHATS_DIR`. Evidence: WebView.swift, TitleBar.swift, Backend.swift:66-72,250-258. Status: active (test and dev only).
- F30: `same-backend.sh <other repo>` compares `app/backend` and `app/web/js/protocol.js` byte for byte between two repos. Evidence: same-backend.sh. Status: active, but it exists only for Synopia.
- F31: Opt-in upgrade test from the `rearch-base` daemon to this tree (`test/upgrade.sh`). Evidence: upgrade.ts. Status: experimental/opt-in.

## External facts and quirks
- X1: macOS `open(2)` takes O_EXLOCK (0x20), which Node's `fs.constants` lacks. Cause: Node does not list it. Workaround: the numeric value. Code: daemon-files.ts:75. Source: vendor doc (`man 2 open`) and an author check.
- X2: `ps -o lstart=` depends on locale and zone and pads a one-digit day. Workaround: `LC_ALL=C TZ=UTC`, compare as printed. Both sides must match. Code: macos.ts:14-31; Backend.swift:220-236. Source: test.
- X3: `waitpid` returns the raw status (exit code << 8). Code: Backend.swift:182. Source: code.
- X4: The app ignores SIGTERM, and ignored signals are inherited across posix_spawn. Workaround: POSIX_SPAWN_SETSIGDEF over all signals except KILL and STOP. Code: Backend.swift:285-297. Source: code and doc.
- X5: `ps -E` shows no environment for sh, bash, zsh or dash. Inside the Bash tool's sandbox it shows none for any process. Code: macos.ts:102-128. Source: doc.
- X6: `footprint -j` cannot write to stdout (exit 73). It exits 66 when no pid is found. `-p` matches partial names, so `--pid` is used. Code: macos.ts:233-250. Source: doc and an author check.
- X7: A login shell started with `-l -i` may print anything before the command, so a marker plus NUL precedes `env -0`. Code: login-env.ts. Source: test.
- X8: `fs.writeFileSync` mode is masked by the umask, so an explicit chmod follows. Code: daemon-files.ts:41-42. Source: code.
- X9: WKWebView has no `window.webkit` in Chrome. The `pickFolder` fallback is a backend file `<state>/pick-folder`. Source: doc (backend side is outside this aspect).
- X10: The kernel memory-pressure dispatch source has no "current level" read, so it starts at "normal". Code: HostState.swift. Source: doc.
- X11: `lsof` and `ps` exit 1 with empty stdout for "no such process or no match". macos.ts treats that as `''`/null and not as a failure. Source: code.
- X12: `ps -x -o lstart` is whole seconds, so matching to a Bash call needs a 1 s slack (detached.ts, other aspect). Source: doc.
- X13: Several facts in docs are `unverified` in the app's WKWebView: marks as boxes, memory after `keepOnly`, minimum macOS for subgrid, Custom Highlight API and `CSSAnimation.startTime`, and that the picker needs no extra privacy prompt in ~/Documents. Check: run the app and measure `footprint <WebContent pid>`, or one scripted WKWebView probe.

## Doc and code inconsistencies
- D1: Daemon files.md:3 says the shell passes `SYNOPIA_STATE_DIR`. Code (Backend.swift:68,251) reads `PLUMIE_STATE_DIR`. Docs change.
- D2: Daemon files.md:79 names `SYNOPIA_STATE_DIR`, `SYNOPIA_SDK_SCRIPT`, `SYNOPIA_EXIT_IDLE_MS`. Code reads `PLUMIE_*` (Backend.swift:251-258). Docs change.
- D3: Daemon files.md:15 says `backend.log` is `~/Library/Logs/Synopia/backend.log` when no `--state-dir`. Under the Plumie shell `--app Plumie` makes it `~/Library/Logs/Plumie/backend.log` (identity.ts:39). The table is right only for the default identity. Docs change.
- D4: Daemon files.md:3 and :95-102 give Synopia's names as the first-class example. Plumie is the only shipping app. Docs change.
- D5: Daemon files.md:110 says the shell asks with "Synopia could not tell what is running." The code says "Plumie could not tell…" (AppDelegate.swift:176). Docs change.
- D6: Daemon files.md:118 says the stop line reads `Synopia backend: stop (…)`. It reads `<APP.name> backend:` (daemon.ts:325), so "Plumie" under the app. Tests assert "Synopia" because tests run with the default identity (daemon.test.ts:312; shell-contract.test.ts:134; daemon-files.test.ts:358). Docs and tests change together with the default.
- D7: Daemon files.md:128 says "Synopia is restarting…". The router text is outside this aspect (`unverified`). Check: grep router.ts.
- D8: Daemon files.md:146 says the successor inherits `SYNOPIA_LOGIN_ENV=1`. The name is `<ENV>LOGIN_ENV` (identity.ts:41), `PLUMIE_LOGIN_ENV` under the app. Docs change.
- D9: macOS.md:185 names `SYNOPIA_LOGIN_ENV`. Same as D8.
- D10: macOS.md:229 and :266 name `SYNOPIA_SESSION` as the mark. Under the app it is `PLUMIE_SESSION` (identity.ts:40). Docs change.
- D11: macOS.md:197 names `SYNOPIA_STATE_DIR` and `SYNOPIA_SNAPSHOT`. Code uses `PLUMIE_STATE_DIR` and `PLUMIE_SNAPSHOT` (WebView.swift:121). Docs change.
- D12: WKWebView and AppKit.md:43 says the shell injects `window.SYNOPIA_CLOCK24`. Code injects `window.PLUMIE_CLOCK24` (WebView.swift:83); format.js:53 reads `PLUMIE_CLOCK24`. Docs change.
- D13: WKWebView and AppKit.md:73 names `SYNOPIA_SNAPSHOT`. Code uses `PLUMIE_SNAPSHOT`. Docs change.
- D14: WKWebView and AppKit.md:138 says Develop → Synopia. The app is Plumie. Docs change.
- D15: macOS.md:176 and WKWebView and AppKit.md:3 say the live-run notes are "at tag `rearch-base`". A newer tag `rearch-base-2026-12-21` exists. `rearch-base` still exists (commit 0dc67a3). Not wrong, but the tag now means the earlier base. `unverified` whether the notes were moved.
- D16: macOS.md and WKWebView and AppKit.md cite line ranges that no longer match. Examples: macOS.md:193 "login-env.ts parseEnv0 (23-38)" (actual 29-40); macOS.md:329 "open.ts 1-20, open.test.ts 42-62"; WKWebView and AppKit.md:12 "TitleBar.swift WindowFrame (11-20)" and :30 "doubleClick (81-93)". Replace with symbol names; Docs change.
- D17: macOS.md:362 describes DeviceGuard and one author run. DeviceGuard is a management tool, which may come from the day job (AGENTS.md privacy rule). Needs the author's decision (Q3).
- D18: AGENTS.md says Plumie runs Synopia's backend "as it is", and lists `same-backend.sh <synopia repo>` and `<plumie repo>` twice. The two bullets contradict each other. The shell comment (Backend.swift:244) and identity.ts:2 repeat the "same code" claim. Docs change when Synopia goes.
- D19: daemon-files.ts:1 calls the file contract "Synopia's own". Comment change.
- D20: bundle.ts:194 (comment) says "which a Synopia session hides (sdk.ts)". Comment change.

## Assumptions to revalidate
- A1: The shell's default state folder (`~/Library/Application Support/Plumie`, Backend.swift:72) and the backend's (`identity.ts:38` with `--app Plumie`) are two copies of one fact. If one changes, the shell reads a daemon.json the daemon never wrote and spawns a second daemon on every launch (exit 3 is the only guard). The same holds for `--state-dir`, which the shell passes only when `PLUMIE_STATE_DIR` is set.
- A2: Every `main.ts` default and every test assume `--app` absent means Synopia (identity.ts:31,62). If Synopia is removed and the default becomes Plumie, backend tests that call the daemon with no `--app` would use `~/Library/Application Support/Plumie` unless they pass `--state-dir` (they do: daemon-harness.ts:66) and `~/Library/Logs/...` for the log. Any test that omits `--state-dir` and `--no-parent` would touch the real folder. Check: grep for spawns of main.ts without `--state-dir`.
- A3: Stored data keyed on the name. A rename of `plumie` to anything else changes: `mcp__plumie__<tool>` names in saved transcripts (identity.ts:43), the rules card's choice value (store.ts CHOICES `'synopia'`, identity.test.ts:487) kept in state.json, the session mark `PLUMIE_SESSION` that `orphans.ts` uses to find a previous backend's CLI processes (a rename would orphan running ones), and `DECIDED_HEADING` text in the model's prompt (bundle.ts:215). Do not rename Plumie's ids. Remove only the Synopia default.
- A4: `localStorage` and `sessionStorage` are per origin, and the origin includes the daemon's port, which `main.ts` picks per start. After a handover or restart the page's `plumie.theme` copy (theme.js:6) and connection.js `sessionStorage` reload marker are gone. The backend copy covers theme. Revalidate that no other page state relies on localStorage.
- A5: The shell trusts `GET /api/ping` pid equals daemon.json pid and the `ps` start to identify a daemon (Backend.swift:137-143). If `ps` is slow (2 s timeout, loaded machine), `same()` returns false and the shell takes a live daemon for gone (Backend.swift:324 `lost`) and can start a second one; the lock then exits it with code 3.
- A6: `BundleWatch` stamps `skills` and `build/agents` as directories. An in-place edit of an agent file does not change its parent's mtime. It is detected only if install.py replaces files. `unverified`; check: edit `build/agents/x.md` in place and watch for `harness.reloaded`.
- A7: Page files for the code hash are everything under `app/web` except `dev`, `test` and dot files (daemon.ts:67). A large file added there (images, fonts) is read and hashed on every start, and kept in RAM (Bug/perf I2).
- A8: `login-env.ts` runs the user's interactive shell. A `.zshrc` that waits for input or takes over 5 s makes daemon start 5 s late (killed after). `main.ts` runs it before everything else.
- A9: macOS 26 minimum (Info.plist LSMinimumSystemVersion 26.0) while docs say the real minimum is `unverified` (macOS.md:366).

## Bugs
- B1 [medium]: The stop path has no watchdog. `stop()` awaits `reaper.settled()` and `parts.close()` with no timeout (daemon.ts:333-335). A second SIGTERM returns at once (daemon.ts:321). Scenario: a socket that never closes or a listing that hangs -> "Stop All Work": the shell sends SIGTERM after 15 s, waits 3 s, then quits the app (Backend.swift:106-110) and leaves the daemon alive and its sessions running, though the user asked to stop all work.
- B2 [low]: `startSuccessor` opens the log fd, and `spawn` can throw synchronously (bad execPath, EAGAIN). `closeSync(fd)` is then never reached (daemon.ts:184-188). Scenario: repeated failed restarts leak one fd each.
- B3 [low]: `open.ts` `folder: true` with a directory opens it with `open <dir>` (open.ts:58). If the session folder is a `.app` bundle (a cwd named `Thing.app`), macOS launches the app. The module's own policy (header, open.test.ts:316-331) says bundles are revealed. Scenario: `openFolder` on a session whose cwd ends in `.app`.
- B4 [low]: `AppDelegate.confirmIfRunning` with `backend.ready == nil` acts at once (AppDelegate.swift:68). While the shell is in `connect()` (a daemon is being started), "Stop All Work" runs `stopAndQuit` with no daemon to stop, the app quits, and the daemon that was being spawned stays up.
- B5 [low]: `Backend.childExits` never drops entries (Backend.swift:63,269), and `running(pid)` returns false for a pid that exited as our child even if the pid is later reused. Small, but each daemon the app starts adds one entry for the app's life.
- B6 [low]: `paths.ts` `realOf` caches `realpathSync` results for the process's life, including failures (paths.ts:7-14). If home or `/tmp` is not readable at the first call, the fallback `p` is cached forever.
- B7 [low]: `folders.ts` `makeDated` gives up after 99 collisions with a generic "couldn't make a new folder" (folders.ts:77-85). It also uses sync fs calls on the event loop. Scenario: 99 chats in one minute is not realistic. Listed for completeness.
- B8 [low]: The badge timer is scheduled on the default run-loop mode (Backend.swift:310), so it pauses while a menu is tracked or a window is resized. Badge and lost-daemon detection stop for that time. Low impact.
- B9 [low]: `login-env.ts` `captureShell` passes `process.env` (including secrets) to the user's login shell. That is expected, but the code comment says "only these names are read", which is about reading, not the child's environment. No defect; noted.
- B10 [low]: `startSuccessor` failure branch (`catch {}` in handOver, daemon.ts:348-350) logs nothing about the cause, so `handover.failed` carries no reason. Diagnosis needs daemon.log.
- B11 [low]: `login-env.test.ts` contains an unrelated test for `preview.ts` `batEnv` (login-env.test.ts:49-52 in file). It belongs in `preview.test.ts`. No behaviour defect.

## Dead code, leftovers, stale comments
- L1: daemon-files.ts:1 "Synopia's own on-disk daemon contract". Comment.
- L2: daemon.ts:332 "every process tree Synopia started" (a comment). Rename when the app name goes.
- L3: macos.ts:222 "a tool whose output Synopia doesn't read". Comment.
- L4: folders.ts:3, 59-60 "Synopia's open list". Comments.
- L5: bundle.ts:194 comment "a Synopia session hides (sdk.ts)".
- L6: identity.ts:1-13 whole header explains two apps. Rewrite after Synopia goes.
- L7: identity.ts:31 `DEFAULT_APP = 'Synopia'` and `NAME` regex with the "(a name like Synopia)" error text (identity.ts:63). `name === 'Plumie' ? 'auto' : null` (identity.ts:45) hard-codes an app name inside a generic function.
- L8: Backend.swift:244-245 comment "The backend is Synopia's, the same code".
- L9: Test names and temp prefixes `synopia-*`: daemon-harness.ts:20, daemon-files.test.ts:16, daemon.test.ts:16, folders.test.ts, macos.test.ts, open.test.ts, paths.test.ts, takeover.test.ts, upgrade.ts. Only cosmetic. (Count: 33 lines of Synopia, SYNOPIA or synopia text in the 14 test files I grepped.)
- L10: The `--fake` and `--dry-open` flags in main.ts exist only so an old `rearch-base` daemon's update succeeds (main.ts:69-72). `upgrade.ts` is the only test and is opt-in. Leftover once the upgrade path is dropped.
- L11: daemon.test.ts:101-122 tests "dev/ under app/dev.sh only" via 404 vs 200 on `/dev/cdp/run.sh`. Fine, but ties to `app/web/dev` layout.
- L12: `DaemonFiles.swift` decodes `handover` and `Info` but does not read `code` or `v`; Daemon files.md:40 says so. OK. `HostState.query` always sends `front` etc. OK. No dead code found in the shell.
- L13: `upgrade.sh` points to `rearch-base`; `rearch-base-2026-12-21` now also exists. The default ref may be old (D15).
- L14: `daemon-harness.ts:11-17` imports are used. No unused exports were found, but `macos.ts` `unvis`, `startMs` and `LSOF` are used by detached.ts only (other aspect). `unverified`.

## Improvement areas
- I1 [medium, perf]: `CodeHasher` does a recursive `readdir` of `app/backend/src` and all of `app/web` (154 files, 3.7 MB incl. `dev/` 1.2 MB and `test/`) every 10 s, then filters (daemon.ts:55-56, 98). It walks `dev/`, `test/` and dot folders only to drop them, then stats about 80 files. Cost: about 230 stats and two directory walks every 10 s for the daemon's life, on every daemon, even though a shipped app's checkout rarely changes. Mechanism: filter during the walk (readdir per folder, skip WEB_SKIP at the top), or watch with fs.watch plus the poll. Evidence: daemon.ts:55-59, 93-121, 391-401.
- I2 [low, RAM]: The page snapshot (`PageFiles`, all non-dev/test page files, about 2.4 MB incl. 512 KB fonts) is held in memory for the daemon's life (daemon.ts:70, 409). Acceptable. It grows with whatever lands in `app/web`. Bounded by the checkout, not by use.
- I3 [low, perf]: `snapshot()` reads and hashes every page file (no cache; daemon.ts:108-111), once at start. Fine. The following 10 s readings use the cache but still `stat` every file.
- I4 [medium, perf]: `displayIn` builds a new `RegExp` per rule per call and `rules()` re-sorts per call (paths.ts:22-30, 51). It runs for every tool line object and command shown in transcripts (callers outside this aspect: transcript.ts `toolLine`). One transcript with thousands of tool lines compiles thousands of regexes. Mechanism: cache the compiled regexes per `home`.
- I5 [low, perf]: `procsWithEnv` runs two `ps` listings of every user process, including a 0.5 MB environment dump, every 3 s while Bash calls run and every 15 s otherwise (detached.ts SCAN_MS/SLOW_SCAN_MS), plus `procRows` every 5 s from resources.ts. All three parse the same process table. One shared listing per tick would cut the spawns (macos.ts:107-128, 169-172; macOS.md:232 says "one tree reader" but the detached scan is a second reader). Cost: a `ps -E` spawn is about 0.25 s.
- I6 [low, reliability]: The login-env capture spawns an interactive shell with `process.env` and waits up to 5 s before `main.ts` goes on (login-env.ts:61-73). Run it in parallel with the rest of start-up, or cache the allow-listed values in the state folder for the next daemon.
- I7 [low, reliability]: The shell keeps two sources for the state folder (A1). One of them, `daemon.json`'s own `stateDir`-free design, is fine. Pass `--state-dir` always, from the shell, so only Swift names the folder.
- I8 [low, simplification]: `identity.ts` derives 9 fields from a name for two apps. With one app it reduces to constants (`name`, `id`, `env`). The `--app` flag, `appFlag`, `identityFrom`, `APP_ERROR` and the `NAME` regex can be removed, keeping `APP` as constants. See the Synopia section.
- I9 [low, reliability]: `BundleWatch` and `UpdateCheck` poll every 10 s each. Two timers, two directory scans (`stampOf` stats 4 paths; hasher about 230). They could share one tick.
- I10 [low, simplification]: `daemon.ts` is 422 lines mixing the code hasher (72-123), the update rule (125-163), the successor handshake (165-210) and the lifecycle (212-422). Seams: `code-hash.ts` (CodeHasher, WEB_DIR), `update-check.ts` (UpdateCheck, IdleExit), `successor.ts` (successorArgs, startSuccessor, awaitHandover), `daemon.ts` (startDaemon). Each already has its own tests.
- I11 [low, UI]: The shell's `WKWebView.isInspectable = true` is on in every build (WebView.swift:16). Fine for the author's measuring; consider a debug-only flag. Not a perf item.

## Interfaces
- Exposes (backend side):
  - `identity.ts`: `APP`, `APP_ERROR`, `identityOf`, `identityFrom` (read at import time from `process.argv`; used by detached.ts, login-env.ts, agent-tools.ts, store.ts, assess.ts, thumbs.ts, bundle.ts, daemon.ts, daemon-files.ts, folders.ts, open.ts, main.ts).
  - `daemon-files.ts`: `DAEMON_FILE`, `LOCK_FILE`, `EXIT`, `DaemonInfo`, `parseDaemonInfo`, `readDaemonInfo`, `writeDaemonInfo`, `acquireLock`, `isLive`, `ownStart`, `rotateLog`.
  - `daemon.ts`: `startDaemon` returning `Daemon` (`ready(parts, listen)`, `stop`, `handOver`, `cannotListen`, `code`, `page`, `updatePending`), `Parts`, `CodeHasher`, `UpdateCheck`, `IdleExit`, `WEB_DIR`.
  - `bundle.ts`: `load`, `BundleWatch`, `appendFor`, `nameLine`, `holdsRules`, `DECIDED_HEADING`.
  - `macos.ts`: `ps`, `procStart`, `sameStart`, `ttyOf`, `parentOf`, `alive`, `signal`, `signalGroup`, `procsWithEnv`, `procCommands`, `procRows`, `procRowsSync`, `startMs`, `unvis`, `stdoutOf`, `footprints`, `setBackground`, `descendsFrom`, `osVersion`.
  - `open.ts`: `planOpen`, `openTarget`. `folders.ts`: `Folders`, `knownFolders`, `expand`, `isProtected`, `datedName`. `paths.ts`: `displayPath`, `displayIn`, `isDir`. `login-env.ts`: `loadLoginEnv`, `LOGIN_ENV_FLAG`. `log.ts`: `openLog`, `Log`, `nullLog`.
  - HTTP the shell reads (served by server.ts, other aspect): `GET /api/ping`, `/api/badge?pressure&thermal&front`, `/api/quit-check`, `POST /api/stop`, `/api/restart`. Page at `/?token=`.
  - Files: `daemon.json`, `backend.lock`, `daemon.log`, `daemon.log.1`, `backend.log`, `footprint.json` (macos.ts), and the goldens in `app/shell/test/golden`.
- Exposes (shell side): process `Plumie.app` with `config.json` in its bundle (`node`, `backend`, `harness`); a `pickFolder` script message handler; page globals `PLUMIE_CLOCK24`, `PLUMIE_CHATS_DIR`, `html.in-app`, `html.fullscreen`, `--titlebar`; UserDefaults `pageZoom`; window frame autosave "Plumie main window".
- Consumes: `reap.ts` `reaper` (daemon.ts:17,302,333); `protocol.js` VERSION (via listen `v`); `server.ts` (page files, `/api/*`); `main.ts` (module wiring, flags `--app --badge --harness --state-dir --claude-dir --sdk-script --exit-idle-ms --no-parent --after --update-read-ms --successor-ms --port`); `store.ts` (state.json, flushed through `Parts.flush`); `transcript.ts`, `claude-jsonl.ts` (paths tests); `preview.ts` (login-env test); `sessions.ts`, `publisher.ts`, `transcripts.ts`, `cli-terminals.ts` (takeover test); `app/build.sh` (writes `config.json`).
- Concurrency:
  - Backend: one Node event loop. `ps`, `lsof`, `footprint`, `taskpolicy`, `open` and `sw_vers` run as async child processes. Sync calls: lock, `daemon.json` writes, `makeDated`, `planOpen` stats, log appends, `procRowsSync` at crash only. Timers: idle and rotate (60 s), update and busy (1 s tick), bundle (10 s), SIGUSR2 handler. The successor is a separate detached process with an IPC slot, disconnected after `loaded`.
  - Shell: everything on the main actor. `ps` and posix_spawn on the serial queue "Plumie.backend". One thread per spawned daemon for `waitpid`. HTTP via `URLSession.shared` async with timeouts. The memory-pressure source is on the main queue. The SIGTERM source is on the main queue.

## Synopia mentions and dependencies
| file:line | What | Becomes |
|---|---|---|
| identity.ts:1-13 | header describes two apps, `SYNOPIA_` env prefix, `<synopia-moved` tag, `SYNOPIA_TEST_RUN`, `SYNOPIA_GOLDEN`, `SYNOPIA_PERF` | rewrite for one app. The test tooling names (`SYNOPIA_TEST_RUN`, `SYNOPIA_TEST_LEDGER`, check.sh:29-31) become `PLUMIE_TEST_*`. Move together. |
| identity.ts:31 | `DEFAULT_APP = 'Synopia'` | `'Plumie'`, or constants with the `--app` switch removed |
| identity.ts:34-47 | derived names (name, id, env, stateDir, logFile, mark, loginEnvFlag, envBegin, mcpServer, tempPrefix) | fixed constants for Plumie; `defaultMode: 'auto'` unconditional (identity.ts:45 hard-codes `name === 'Plumie'`) |
| identity.ts:49-69, main.ts:67,85 | `--app` flag, `appFlag`, `identityFrom`, `APP_ERROR`, bad-flag exit 2 | delete. Keep accepting `--app Plumie` in `main.ts` for one release if a running old shell's successor still passes it (a successor inherits the old daemon's command line: Daemon files.md:104; `parseArgs` with strict flags would exit 2 and the old daemon would stay). See Q1. |
| Backend.swift:244-246 | comment and `args += ["--app", "Plumie"]` | remove with the flag, after the Q1 window |
| daemon-files.ts:1, daemon.ts:332, macos.ts:222, folders.ts:3,59-60, bundle.ts:194 | comments saying Synopia | Plumie, or drop |
| daemon.ts:277,299,325,418; daemon-files.ts:290; folders.ts:149,161; open.ts:314 | user-facing and stderr text built from `APP.name` | keep reading `APP.name` or inline "Plumie". No data depends on it, except tests that assert the text (D6). |
| bundle.ts:215 | `DECIDED_HEADING` uses `APP.name` in the model's prompt | keep "Plumie" text exactly; changing it changes assess behaviour (A3) |
| same-backend.sh | the whole script, and the "same backend" rule in AGENTS.md (two contradictory bullets, D18), docs/Daemon files.md:104, identity.ts, Backend.swift:244 | delete script and rule. The CI step that calls it, if any, goes too (`unverified`; check `.github/workflows/check.yml`). |
| Daemon files.md:3,15,79,91-104,110,118,146,155-162 | Synopia names, `SYNOPIA_*` env | rewrite to Plumie (D1-D8). The "one update from rearch-base" section stays while that upgrade is supported. |
| macOS.md:176,185,197,229,266,288 | `SYNOPIA_*` env, "Synopia owns" prose | Plumie; the test tooling vars follow `identity.ts` row |
| WKWebView and AppKit.md:43,73,138 | `SYNOPIA_CLOCK24`, `SYNOPIA_SNAPSHOT`, Develop → Synopia | `PLUMIE_*` and Plumie (D12-D14) |
| test files, 14 of them: temp prefixes `synopia-*`; asserts `Another Synopia backend`, `Synopia backend: …`, `Synopia took over` (takeover.test.ts:83); identity.test.ts:1-24 | tests run with the default identity | Plumie. If the default flips, change all asserts in one commit. identity.test.ts shrinks (no default-vs-flag cases). |
| login-env.test.ts:4 | `__SYNOPIA_ENV_BEGIN__` | `__PLUMIE_ENV_BEGIN__` (or `APP.envBegin`) |
| upgrade.ts:15,22 | `synopia-upgrade-` prefix | Plumie |

What a running user's data depends on, so a rename must not change it:
- State folder `~/Library/Application Support/Plumie` (Backend.swift:72, identity.ts:38): already Plumie's, separate from `~/Library/Application Support/Synopia`. Both exist on the author's machine. Removing Synopia code does not touch Plumie's folder. Do not rename.
- Log `~/Library/Logs/Plumie/backend.log` (identity.ts:39): same.
- Session mark `PLUMIE_SESSION` (identity.ts:40): set in every session process's env. `orphans.ts` finds a previous backend's CLIs by it at start, and `detached.ts` finds jobs by it. Keep.
- MCP server name `plumie` (`mcp__plumie__*`): in saved transcripts and permission rules. Keep.
- Rules card choice `synopia` in `state.json` (store.ts CHOICES, identity.test.ts:487): the stored value for "use the app's own rule" is the literal `synopia` (not named in this aspect's files). If the value is renamed, existing `state.json` decisions need a migration. Check store.ts.
- UserDefaults key `pageZoom` and window frame name "Plumie main window", bundle id `local.plumie`: Plumie's already. Keep.
- `~/Library/Application Support/Synopia`, `~/Library/Logs/Synopia`: Synopia's leftovers. Plumie code never reads them. Whether to delete them is the user's call (Q2).

## Big modules in this aspect
None of the three big modules (transcript.js, session.ts, transcript.ts) is here. `daemon.ts` (422) is the largest; seams in I10.

## Performance, RAM and UI drawing summary
- Hot path: the 10 s code reading (I1, medium), `displayIn` regex rebuilds (I4, medium), three process-table readers (I5, low), the login shell at start (I6, low).
- Memory: the page snapshot in RAM (I2, low), `CodeHasher.seen` map (about 230 entries, low), `Backend.childExits` (B5, low), `realOf` map (2 entries). No unbounded buffer found in these files. `listing()` caps stdout at 64 MB (macos.ts:76), which is large but only for a process table of about 0.5 MB.
- Leaks: B2 (fd on spawn failure), B5. No timer leak: every interval is cleared in `stop` or unref'd.
- UI drawing (shell): the badge poll runs every 2 s and allocates a Task and a URLRequest; negligible. The shell sets no layers and animates nothing. `WebView.syncChrome` calls `removeAllUserScripts`, adds a script and evaluates JS on every zoom or fullscreen change; rare. The WKWebView page cost is in page code (other aspects).

## Open questions for the user
- Q1: Keep `--app` accepted (ignored) for one release? A running old Plumie daemon's successor inherits `--app Plumie` in its argv (daemon.ts:167-175). Today's new code must parse that flag or the successor exits 2 and the old daemon stays. Recommendation: keep the flag parsed and ignored for one release, then remove.
- Q2: Delete `~/Library/Application Support/Synopia` and `~/Library/Logs/Synopia`? Plumie never reads them. Recommendation: leave them and say nothing; the app must not delete user folders.
- Q3: Drop the DeviceGuard section of macOS.md (362)? It may come from the day job (AGENTS.md privacy rule). Recommendation: drop it.
- Q4: Keep `upgrade.sh` and the `--fake`, `--dry-open` flags? They exist only for the old `rearch-base` daemon's one-time update. Recommendation: keep until the author's own daemon has upgraded once, then delete with the Daemon files.md section.
- Q5: Should the shell pass `--state-dir` always (I7)? It makes the shell the one owner of the folder name. Recommendation: yes.
