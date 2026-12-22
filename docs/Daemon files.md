# Daemon files

The files the Node daemon and the Swift shell share, and the rules each side follows. The state folder is `~/Library/Application Support/Plumie` (`--state-dir`, which the shell passes when `PLUMIE_STATE_DIR` is set). Each file has one reader per side: `daemon-files.ts` in Node, `DaemonFiles.swift` in the shell. The lifecycle that uses them is `daemon.ts`. Sources: code, `daemon-files.test.ts`, `daemon.test.ts`, `handover.test.ts`, `shell-contract.test.ts`.

## State folder

- Mode 0700, set with `mkdirSync` and then `chmodSync`: `daemon.json` holds the token. Code: `main.ts` (`chmodSync(stateDir, 0o700)`); `Backend.swift` `spawnDaemon`.
- Every file that must be 0600 gets an explicit `chmodSync` after its write, as `writeFileSync`'s `mode` is masked by the umask ([macOS](macOS.md#file-modes)). Code: `daemon-files.ts` `writeDaemonInfo`, `store.ts` `write`.

| File | Writer | Reader | Holds |
|---|---|---|---|
| `daemon.json` | daemon | shell, daemon | where the running daemon listens; `handover` while it hands over |
| `backend.lock` | daemon | daemon | the flock that makes one daemon per folder; the owner's pid as text |
| `daemon.log`, `daemon.log.1` | daemon stdout and stderr (opened by the shell or the old daemon) | shell | errors, crash traces and stop lines, for people and the error view |
| `backend.log` | daemon (any state folder but the app's own; for that one `~/Library/Logs/Plumie/backend.log`) | people | the event log, no secrets |
| `state.json` | daemon | daemon | open sessions, layout, UI state |
| `menu-cache.json` | daemon | daemon | each folder's commands and models |
| `footprint.json` | `footprint` | daemon | the last memory reading ([macOS](macOS.md#quirk-footprint-writes-json-only-to-a-file)) |
| `drafts/<sid>/` | daemon | daemon | pasted images of a message box draft |
| `writer/`, `assess/` | the writer's and the assessment's queries | none | their private cwd ([Agent SDK](Agent%20SDK.md#the-writers-isolated-call)) |
| `pick-folder` | a check, or you under `dev.sh` | daemon | the folder the picker's fallback answers ([WKWebView and AppKit](WKWebView%20and%20AppKit.md#the-folder-picker)) |

## daemon.json

`{pid, procStart, port, token, version, code, v, handover?}`, one line, mode 0600.

| Field | Type | Check |
|---|---|---|
| `pid` | integer > 0 | process alive (`kill(pid, 0)`, EPERM counts alive) |
| `procStart` | string | equals `ps -o lstart=` now, in `LC_ALL=C TZ=UTC` |
| `port` | integer 1-65535 | |
| `token` | 64 hex digits | `GET /api/ping?token=` answers 200 with the same `pid` (shell) |
| `version` | string | `package.json` version |
| `code` | string | first 16 hex digits of the code hash (Node side only) |
| `v` | integer | the protocol version, `app/web/js/protocol.js` `VERSION` (Node side only; also in `/api/ping`) |
| `handover` | `{reason, successor}`, optional | present only in the file of a daemon that handed over: `reason` is `update` or `restart`, `successor` the new daemon's pid |

- Written to `daemon.json.<pid>.tmp` (0600) and renamed into place once the server listens, so a reader never sees half of it.
- At start, with the lock held, a file left there is stale and removed, unless its `handover.successor` is this daemon: the shell reads that file until this daemon writes its own.
- At a stop or a crash the daemon removes the file, only while it still names its pid. At a handover it rewrites it with `handover` instead and leaves it.
- A missing or malformed file means no daemon. A file whose pid is gone means: a handover when it has `handover`, else a stale file.
- The shell decodes `pid`, `procStart`, `port`, `token`, `version` and `handover`; it ignores the rest.
- Code: `daemon-files.ts` `parseDaemonInfo`, `writeDaemonInfo`, `removeDaemonInfo`, `clearStaleDaemonInfo`, `markHandover`, `isLive` (async); `DaemonFiles.swift` `info`, `handedOver`; `Backend.swift` `probe`. Test: `daemon-files.test.ts`, `shell-contract.test.ts`, `app/shell/test/DaemonFilesTest.swift` (the goldens in `app/shell/test/golden`).

### Quirk: process start strings

- Symptom: a reused pid passes for the daemon, or a live daemon reads stale.
- Cause: `ps -o lstart=` output depends on locale and zone, and pads a single-digit day with spaces (`Nov  4`) ([macOS](macOS.md#quirk-lstart-depends-on-locale-and-zone)).
- Workaround: both sides run `/bin/ps -o lstart= -p <pid>` with env `LC_ALL=C TZ=UTC` and compare strings. Format: `^\w{3} \w{3} +\d+ \d\d:\d\d:\d\d \d{4}$`.
- Code: `macos.ts` `procStart` (as printed, not squashed), `daemon-files.ts` `ownStart` (asks up to three times; `''` when `ps` never answers, and the app then reads the file as stale), `Backend.swift` `procStart`. Test: `daemon-files.test.ts` "a stale daemon.json is not live", `macos.test.ts`.

## Lock

- The daemon opens `backend.lock` (0600, created if missing) with an exclusive, non-blocking flock (`O_EXLOCK | O_NONBLOCK`, see [macOS](macOS.md#file-locks)) and keeps the descriptor open for its life. A second opener gets `EAGAIN`: the folder is held.
- The kernel drops the flock when the process ends, however it ends (SIGKILL too). A dead daemon leaves no lock to take over, so two starters at the same moment can't both win.
- The owner writes its pid into the file, for the refusal message only; a release empties it. A crash leaves its pid there, which means nothing: the flock decides.
- The file is never removed. A removed lock file would let a second starter create and lock a new file while the first still holds the old one.
- Code: `daemon-files.ts` `acquireLock`, `lockOwner`. Test: `daemon-files.test.ts` (eight starters racing for a crashed daemon's lock, SIGKILL).

## Exit codes

| Code | Meaning | Shell reaction |
|---|---|---|
| 0 | a stop: "Stop All Work", SIGTERM, SIGINT, the idle exit, or a handover | a handover: waits for the successor; else starts one on the next need |
| 1 | an uncaught error: state.json written first, daemon.json removed, the trace on stderr | restarts it once; a second loss within 60 s shows the error view |
| 2 | bad arguments (an unknown flag or a missing value, a bad `--port`, `--badge`, `--after` or test-only duration, `--sdk-script` without `--claude-dir`; the removed `--app`, `--fake` and `--dry-open` too) | error view with daemon.log's last line |
| 3 | another daemon holds the lock; daemon.json left alone | waits for the other daemon's daemon.json |
| 4 | cannot listen on 127.0.0.1 | error view |

Code: `daemon-files.ts` `EXIT`; `daemon.ts` `startDaemon` (3, 1), `cannotListen` (4); `main.ts` (2). Test: `daemon-files.test.ts` "a second backend…", `daemon.test.ts` "an uncaught error…".

### Quirk: `waitpid` gives a raw status

- Symptom: the shell never sees exit 3.
- Cause: the status from `waitpid` is the raw wait status, the exit code shifted left 8 bits.
- Workaround: compare with `3 << 8`.
- Code: `Backend.swift` `findOrStart`.

## Starting the daemon from the shell

- `posix_spawn` of the baked-in node path (`config.json` in the app bundle, written by `app/build.sh`, [macOS](macOS.md#quirk-finder-launched-apps-lack-the-shells-path)) with `--disable-warning=ExperimentalWarning --experimental-strip-types <backend>/src/main.ts`, plus `--badge needs`, always `--state-dir` (the app's own folder, or `PLUMIE_STATE_DIR`; below), and `--claude-dir <dir> --sdk-script <dir>/sdk-script.json` or `--exit-idle-ms` from `PLUMIE_SDK_SCRIPT`, `PLUMIE_EXIT_IDLE_MS`.
- stdin `/dev/null`; stdout `daemon.log` opened `O_WRONLY | O_CREAT | O_APPEND` 0600; stderr dup'd to stdout.
- Flags `POSIX_SPAWN_SETSID` (its own session, so the app's end never reaches it), `POSIX_SPAWN_CLOEXEC_DEFAULT` (none of the app's descriptors), `POSIX_SPAWN_SETSIGDEF` with every signal but SIGKILL and SIGSTOP, and `POSIX_SPAWN_SETSIGMASK` with an empty mask. The app ignores SIGTERM, and ignored signals are inherited, so SETSIGDEF is required for the daemon to honour SIGTERM ([macOS](macOS.md#quirk-ignored-signals-pass-through-posix_spawn)).
- While the app runs it reaps the child on a thread, so a zombie never passes for alive. Alive is `kill(pid, 0)` plus a `ps` start-time compare, for a child and for a daemon from a handover alike.
- The shell waits up to 20 s for a live daemon.json; a child that exits other than 3 ends the wait 1 s later. The child's exit status is kept only for that wait (`Backend.swift` `Child`), nothing per spawn after it.
- A daemon.json whose process runs with the recorded `procStart` but whose ping gets no answer within 2 s is a slow daemon, not a missing one: the shell keeps asking for up to 20 s and starts none (a second daemon would only exit 3). Still silent after that, the error view says it runs but doesn't answer.
- All HTTP from the shell is async with a timeout (2 s for ping, badge and quit-check, 3 s for stop and restart); one badge poll at a time. A badge poll with no answer from a process that still has the recorded `procStart` is a slow daemon; one whose pid is gone or has another start time is a lost one.
- Code: `Backend.swift` `spawnDaemon`, `findOrStart`, `probe`, `poll`, `running`; `AppDelegate.swift`.

### A test app on its own state

The app on a separate state folder with the scripted SDK over a copy of the fixtures, writing a PNG of the web view 1.5 s after the first load (page content only, so no Screen Recording permission). A test passes variables to an app only through `open --env NAME=value <app>`; page checks never launch the app ([Page checks](Page%20checks.md#focus-rule-chrome-headless-shell-only)).

```sh
cp -R app/backend/test/fixtures/claude /tmp/claude
open --env PLUMIE_STATE_DIR=/tmp/s --env PLUMIE_SNAPSHOT=/tmp/s.png --env PLUMIE_SDK_SCRIPT=/tmp/claude build/Plumie.app
pkill -TERM -x Plumie            # quits the app only; stop the daemon with kill -TERM <pid in /tmp/s/daemon.json>
```

`--env PLUMIE_EXIT_IDLE_MS=3000` shortens the daemon's idle exit (30 min with no page and nothing running). Run `build/Plumie.app/Contents/MacOS/Plumie` directly to see the shell's `Plumie shell: …` lines on stderr; `PLUMIE_DEBUG_DRAG=1` adds the drag strip's frame on every layout.

### The app's identity

Every name the backend gives itself is a constant in `identity.ts` (`APP`), its one owner; no flag changes them, and the backend's own tests run under them. The shell owns the state folder's name and always passes `--state-dir`; the backend's default is the same folder, for a start without the flag.

| Name | Value |
|---|---|
| state folder (the shell's, and the backend's default) | `~/Library/Application Support/Plumie` |
| event log for that folder (any other folder keeps `backend.log` inside it) | `~/Library/Logs/Plumie/backend.log` |
| session mark in each session process's env (`detached.ts`) | `PLUMIE_SESSION` |
| login environment flag, login shell begin marker (`login-env.ts`) | `PLUMIE_LOGIN_ENV`, `__PLUMIE_ENV_BEGIN__` |
| in-process MCP server (`agent-tools.ts`) | `plumie` (`mcp__plumie__start_session`) |
| temp-file prefix (`thumbs.ts`) | `plumie-` |
| the rules card's tag and its choice for the app's own rule (`assess.ts`, `store.ts`) | `<plumie>`, `plumie` |
| the app in user-facing sentences and in stderr lines | `Plumie` |
| a new chat's permission mode where its folder allows it | `auto` |

Not part of it: the predecessor's names that transcripts and state.json still hold (`<synopia-moved`, `mcp__synopia__*`, the choice `synopia`), read as Plumie's ([Claude Code transcripts](Claude%20Code%20transcripts.md#quirk-transcripts-hold-the-predecessors-names)), and the test and dev tooling's names ([Page checks](Page%20checks.md#tests-never-carry-a-sessions-mark)). The predecessor's session mark, `SYNOPIA_SESSION`, is not read: a process that carries only it is not a session's.

Code: `identity.ts` `APP`; `main.ts` (the log file); `Backend.swift` `spawnDaemon`. Test: `identity.test.ts`.

## Stop All Work and Restart Backend Now

- Both ask `GET /api/quit-check` first. Its `summary` is the confirm's sentence after the question (`Stop all work?`, `Restart the backend?`), empty when nothing runs; `counts` counts the work per kind, and `background` lists it, one `{sid, kind}` each. The backend names the kinds (`session-state.ts` `quitSummary`); the shell shows `summary` as it is.
- `background` stays a list because shells built before `summary` decode `{running: [String], background: [{kind}]}` and, when that fails, stop without asking. Such a shell can still be open when its daemon updates itself to this code.
- An empty `summary` acts at once. A check with no answer, or a reply without `summary` (an older daemon), asks with "Plumie could not tell what is running." One check or sheet at a time.
- Stop: `POST /api/stop`, then the shell waits 15 s for the pid to go, checking each second that the pid still has the recorded `procStart`. Only the same process gets SIGTERM, then 3 s more; a reused pid counts as gone. A stopping daemon ignores a second SIGTERM, so its own watchdog ends the stop after 10 s (Lifecycle), inside the shell's 15 s.
- Pressed while the shell is still finding or starting a daemon, either menu item first waits for that to end (at most its 20 s), then asks and acts on the daemon it found or started; one that never came means nothing to ask or stop.
- Code: `AppDelegate.swift` `confirmIfRunning`; `Backend.swift` `settled`, `stopDaemon`, `waitGone`, `same`; `session-state.ts` `quitSummary`. Test: `status.test.ts` "quitSummary…", `shell-contract.test.ts`, `DaemonFilesTest.swift`.

## daemon.log

- The shell (or the old daemon, for a successor) opens it for append and hands it over as stdout and stderr, so the daemon can't rename it. Rotation is copytruncate at 5 MB (`daemon.log.1`), checked at ready and with each idle-exit check; every writer has `O_APPEND`, so truncation is safe. Code: `daemon-files.ts` `rotateLog`.
- The shell reads only its last 4 KB and takes the last non-empty line as the reason for an error view. After a failed start it reads only what was written past the log's size before the spawn, so a daemon that exits before it writes a line shows the generic reason, not an earlier run's last line. Code: `DaemonFiles.swift` `lastLogLine`, `logSize`.
- At every stop the daemon writes `<ISO time> Plumie backend: stop (<reason>)` to stderr, and at a crash `<ISO time> Plumie backend: <uncaughtException|unhandledRejection>: <stack>` (the app's name from `identity.ts`). These lines are for people: no reader acts on their text, except an old shell's handover check (below). Code: `daemon.ts` `stop`, `crash`.

## Lifecycle

| State | Entered | What runs |
|---|---|---|
| starting | `startDaemon`: the code hash read (under the app with the page files it serves), a handover's old pid gone, the lock taken, a stale daemon.json removed, the exit and crash handlers set | the modules are wired, the server starts |
| ready | `ready`: daemon.json written | the idle exit (30 min, checked each minute) and one reading every 10 s: the update check (with a busy check each second) and the bundle (`bundle.ts` `BundleWatch`, given as `Parts.read`); under `--no-parent` only the bundle's reading |
| stopping | `stop(reason)` | the shutdown order below, then exit 0 |

Shutdown order: the router refuses frames and acks running actions `{ok: false}` "Plumie is restarting…" (`router.ts` `STOPPING`); then the pages get no more frames (a card cleared on the way out would flash away before "Reconnecting…"); daemon.json is removed, or marked with `handover`; every module stops (sessions end their processes; at a handover state.json's `wake` first lists the peer chats whose process ran, for the successor to start again with no message, [Agent SDK](Agent%20SDK.md#reachable-by-other-sessions)); state.json is written; each page's socket closes; the lock is released; exit 0.

A watchdog bounds the stop at 10 s (`STOP_WATCHDOG_MS`), under the shell's 15 s before its SIGTERM. When it fires it logs `backend.stopTimeout waiting=<processes|close>`; still waiting on the processes (a listing that hangs), it signals every owned tree as a crash does and writes state.json; then it releases the lock and exits 0. Each page's socket closes within about a second anyway (`server.ts` `close`: a close frame, then a cut-off after 1 s on a timer that keeps Node up), so a page that never answers does not reach the watchdog.

An uncaught exception or unhandled rejection writes state.json synchronously, removes daemon.json (unless it is a handover's) and exits 1.

Code: `daemon.ts` `startDaemon`; `main.ts` (the module list for `Parts`). Test: `daemon.test.ts` "a stopping daemon sends the pages nothing…", "an uncaught error…", "a stop ends within the watchdog…"; `k-checks.test.ts` K5.

## Handover

An update (the checkout's code hash changed, read twice the same, nothing running; the hash covers `app/backend/src/**/*.ts`, `package-lock.json` and the page files: `app/web/**` but `dev/`, `test/` and dot files, `protocol.js` among them, which the backend imports too; the walk lists one folder at a time and never enters the folders it leaves out) or "Restart Backend Now…" (`POST /api/restart`) replaces the daemon without the shell starting one.

| Step | Old daemon | New daemon | Shell |
|---|---|---|---|
| 1 | spawns node with its own `execArgv` and `argv` plus `--after <pid>`, detached, stdout and stderr on daemon.log, an `ipc` slot | | |
| 2 | | loads every module, sends `{t: 'loaded'}` over IPC, disconnects | |
| 3 | no `loaded` within 20 s, or an exit: kills it, stays, toasts "The new backend didn't start…" (`handover.failed reason=… cause=…`: `exit:<code>`, `signal:<name>`, `silent`, `message`, or the error code of a spawn or of opening daemon.log, whose descriptor is closed either way); an update hash that failed is not tried again | | |
| 4 | work started meanwhile (update only): aborts the successor (`handover.deferred`) and tries again after the next code reading, once nothing runs | | |
| 5 | rewrites its daemon.json with `handover: {reason, successor}`, stops (state.json written), exits 0, leaving the file | waits (at most 20 s) for the old pid to go, then takes the lock, keeps the marked daemon.json, and writes its own once it listens | the badge poll sees the daemon gone; daemon.json has `handover` (or already names the successor), so it waits up to 20 s for a live daemon.json and reloads the page from it, not counting a crash |

- The successor inherits the merged login environment (the identity's `loginEnvFlag`, `PLUMIE_LOGIN_ENV=1`) and does not ask the login shell again.
- An action sent while the old daemon stops is acked `{ok: false}`; the page keeps it and says so.
- A successor that loads but fails later is a lost daemon: the shell starts one after its 20 s wait.
- Under the app the daemon serves the page files it read at start with its code hash, so a reload while an old daemon waits for its work to end gets the old page, not a newer one it can't talk to; a page edit alone is an update. Under `--no-parent` (as `app/dev.sh` starts it) it reads `app/web` (with `dev/`) on each request, so page edits show on reload; it has no update check, so a backend change needs a restart of `dev.sh`. Code: `daemon.ts` `CodeHasher.snapshot`, `server.ts` `page`. Test: `daemon.test.ts` "under the app a daemon serves the page it started with…". A page whose protocol version differs from its daemon's (`hello.v`, or no `v` at all) shows "Updating…" in place of "Reconnecting…", retries with the reconnect backoff, and reloads once a daemon of its own version answers; a newer daemon reloads it at once, once per version. The version is checked before the schema, which may differ too. Code: `connection.js` `receive`, `otherVersion`. Test: `app/web/test/connection.test.js`.
- The 10 s reading and the 20 s wait have test-only flags, `--update-read-ms` and `--successor-ms`; a successor inherits them.
- Code: `daemon.ts` `successorArgs`, `startSuccessor`, `awaitHandover`, `UpdateCheck.defer`, `startDaemon` (`handOver`, `stop`); `daemon-files.ts` `markHandover`, `clearStaleDaemonInfo`; `DaemonFiles.swift` `handedOver`; `Backend.swift` `lost`. Test: `handover.test.ts` (a new daemon that exits, one that stays silent, the deferred update), `daemon.test.ts` and `shell-contract.test.ts` (a restart's `handover`).

### The one refused handover after the rename

A daemon of the code before the rename (git tag `rearch-base-2026-12-21` and older) was started with `--app Plumie`; the oldest (tag `rearch-base`) took `--fake` and `--dry-open` too. Its update to this code fails, once:

- It starts the new `main.ts` with its own command line plus `--after <pid>`. The new daemon's flag parse refuses `--app` (and `--fake`, `--dry-open`) as unknown and exits 2, with its `Plumie backend: Unknown option '--app'…` line on daemon.log.
- The old daemon logs `handover.failed` in backend.log, toasts "The new backend didn't start, so this one goes on. See daemon.log.", and goes on with the old code (see Handover). It tries again only after the next change to its code, with the same result.
- A rebuilt shell adopts the old daemon while its daemon.json is live: `v` and `code` are optional there, and the page it serves is the old one.
- Recovery, by hand: rebuild the app, choose "Stop All Work…", and open the app again. The shell starts a fresh daemon with its own flags; the open chats, layout, reviewed marks and models come back from state.json.
- Code: `main.ts` `OPTIONS` (no `app`, `fake`, `dry-open`); `daemon.ts` `handOver`. Test: `app/backend/test/upgrade.sh [<ref>]` (opt-in, about 30 s, not in `check.sh`): a daemon of that ref on a temp state folder, started with `--app Plumie`, its checkout replaced by this tree's code; the successor refused and named in daemon.log, the old daemon still serving, then a stop and a fresh start that keeps state.json.

## Connection checks

| Check | Failure |
|---|---|
| upgrade path `/ws`, exact `Host`, exact `Origin` | HTTP 403, no upgrade (an upgrade with no Origin too) |
| first frame `{t: 'auth', token}` within the auth timeout | close 4001 `auth` |
| a frame over `MAX_PAYLOAD` (32 MB), before auth too | close 1009 |
| HTTP: `Host` exact; `/api/*` needs `?token=` | 403 |

A send with 20 MB of pasted images is about 27 MB of base64, under `MAX_PAYLOAD`; an oversize frame closes the socket with no ack. Back-pressure is `ws.bufferedAmount`: a page that doesn't read is dropped and reconnects, and its `hello` has everything. Code: `server.ts` `startServer` (`serve` for HTTP, the `upgrade` and `connection` handlers for the socket), `MAX_PAYLOAD`. Test: `server.test.ts`.
