# macOS

Facts about macOS itself that Plumie's backend, shell and tools depend on. AppKit and WKWebView are in [WKWebView and AppKit](WKWebView%20and%20AppKit.md); `ps` start strings for the daemon are in [Daemon files](Daemon%20files.md#quirk-process-start-strings). Sources: code, tests, man pages and scripted checks on macOS 26 (shapes only).

## PATH for apps and daemons

### Quirk: Finder-launched apps lack the shell's PATH

- Symptom: the app can't find `node` (asdf); a daemon started from the Dock can't find `gh`, `brew` or asdf shims.
- Cause: GUI launches get launchd's short PATH, not the login shell's.
- Workaround, shell: `app/build.sh` bakes the absolute node path into the bundle's `config.json`. Rebuild after a Node upgrade. Code: `build.sh` (`node=`, `config.json`); `Backend.swift` `BackendConfig`.
- Workaround, daemon: at start (not under `--sdk-script`, not in a successor) `login-env.ts` runs `$SHELL -l -i -c 'printf <marker>\0; /usr/bin/env -0'` with a 5 s limit (process group killed on timeout) and merges an allow-list into `process.env`: `PATH`, `MANPATH`, `ASDF_DIR`, `ASDF_DATA_DIR`, `HOMEBREW_PREFIX`, `HOMEBREW_CELLAR`, `HOMEBREW_REPOSITORY`, `LANG`, `LC_*`, `SSH_AUTH_SOCK`, `GOPATH`, `JAVA_HOME`, `PYENV_ROOT`, `NVM_DIR`. Login PATH first, then current folders it lacks. When the shell fails: `/opt/homebrew/bin`, `/usr/local/bin`, the asdf shims and node's own folder are prepended. It sets `PLUMIE_LOGIN_ENV=1` (the identity's `loginEnvFlag`, [Daemon files](Daemon%20files.md#the-apps-identity)) so a successor doesn't ask again. Logged as `env.login how=login|fallback vars=N`, never values. Code: `login-env.ts`; `main.ts` (the `loadLoginEnv` call). Source: a daemon started with `env -i` and launchd's PATH captured it in about 0.2 s.

### Quirk: login shell noise

- Symptom: the first variables parsed are garbage.
- Cause: an interactive login shell (`-l -i`) can print anything before the command runs (motd, prompts, rc output).
- Workaround: print a marker plus NUL first and parse `env -0` output only after it.
- Code: `login-env.ts` `MARK`, `parseEnv0`. Test: `login-env.test.ts`.

## Signals and spawned processes

### Quirk: ignored signals pass through `posix_spawn`

- Symptom: the daemon the shell starts never ends on SIGTERM.
- Cause: the app ignores SIGTERM (`signal(SIGTERM, SIG_IGN)`, it quits through a dispatch source instead), and a signal set to ignored stays ignored in a spawned child.
- Workaround: the shell spawns the daemon with `POSIX_SPAWN_SETSIGDEF` over every signal but SIGKILL and SIGSTOP, and `POSIX_SPAWN_SETSIGMASK` with an empty mask ([Daemon files](Daemon%20files.md#starting-the-daemon-from-the-shell)).
- Code: `AppDelegate.swift` (the SIGTERM source); `Backend.swift` `spawnDaemon`. Source: `man posix_spawnattr_setsigdefault`, `man sigaction` ("ignored signals remain ignored" across exec).

### Quirk: a stopped process with a handler ignores SIGTERM

- Symptom: a process paused with SIGSTOP (or Ctrl-Z) survives a stop.
- Cause: `ps` shows it as `T`. SIGTERM to a stopped process whose SIGTERM action is the default ends it at once. A process that handles SIGTERM (a `process.on('SIGTERM')` handler, a shell's `trap`; Claude Code has one) stays stopped with the signal pending, and its handler runs only once it gets SIGCONT.
- Workaround: every end of a process tree sends SIGCONT to each stopped member before SIGTERM ("Process trees").
- Code: `reap.ts`. Test: `reap.test.ts` "macOS: ps shows a stopped process as T; SIGTERM ends it at once without a handler, and only once continued with one".

## `ps`

Every `ps` call for one process is `/bin/ps -o <field>= -p <pid>` with env `LC_ALL=C TZ=UTC`, run async with a 2 s timeout ("Child commands"), so it never blocks the event loop. The listings of all the user's processes are under "The process table" and "Processes by an environment variable". Code: `macos.ts` `ps`. Test: `macos.test.ts`.

| Outcome | `ps` does | `macos.ts` gives |
|---|---|---|
| the process exists | exit 0, the field on stdout | the text, trimmed |
| no such process | exit 1, nothing on stdout | `''` (`parentOf`: 0) |
| timeout, spawn error, any other exit | killed, or no output | `null`: unknown, ask again later |

- `ps -o tty=` gives `ttysNNN`, `??` when the process has no terminal. Code: `macos.ts` `ttyOf`; `cli-terminals.ts` `ttyDevice`. Test: `cli-terminals.test.ts` "takeoverNote and ttyDevice".
- Liveness is `kill(pid, 0)`: alive when it succeeds or fails with `EPERM` (another user's process). Code: `macos.ts` `alive`.
- A child spawned `detached` leads its own process group; `signalGroup` signals the whole group (`kill(-pid)`), so grandchildren end too. Code: `macos.ts` `signalGroup`; user `login-env.ts`. A child that leads a session or group of its own escapes it, so the trees Plumie owns end by a walk instead ("Process trees").

### Quirk: `lstart` depends on locale and zone

- Symptom: two readings of one process's start differ, or a reused pid passes for the old process.
- Cause: `ps -o lstart=` prints in the locale and time zone of its environment, pads a single-digit day with a space (`Wed Nov  4 …`), and has whole seconds only.
- Workaround: run it with `LC_ALL=C TZ=UTC`. `procStart` keeps the text as printed; `sameStart` compares two with runs of spaces squashed. A match against a time window (a Bash call's start) allows a second's slack either side. See [Daemon files](Daemon%20files.md#quirk-process-start-strings).
- Code: `macos.ts` `procStart`, `sameStart`; `detached.ts` `windowCall`. Test: `macos.test.ts` "a single-digit day padded".

## Process trees

`reap.ts` ends every tree Plumie starts: a session's Claude Code with everything under it, and the command of a `!` run. It reads the process table ("The process table" below). Code: `reap.ts`, `macos.ts` `procTable`, `parseTable`. Test: `reap.test.ts`.

| Call | Prints |
|---|---|
| `ps -x -U <uid> -o pid=,ppid=,stat=,lstart=` (env `LC_ALL=C TZ=UTC`, 2 s timeout) | the crash exit's blocking listing (`procRowsSync`, `parseRows`): per process of this user, pid, parent pid, state, start, then trailing spaces. About 340 lines, well under 0.1 s |

- The state's first letter: `T` stopped (SIGSTOP, Ctrl-Z, SIGTTIN), `Z` a zombie (ended, not yet waited for: counts as gone). An `s` after it marks a session leader.
- The tree is walked by parent pid, never by process group: the CLI starts each Bash tool command as a session leader with its own group ([Claude Code terminals](Claude%20Code%20terminals.md#process-groups-of-a-sessions-process)), and a `nohup … &` job stays in its tool call's group, so a group signal would miss the first and hit the second.
- The tree is taken while its root lives. Once a parent ends, macOS gives its children launchd (pid 1) as parent ("A detached job's parent" below), and they can no longer be told from a detached job; taken before, they are still known by pid and start.
- A listing that fails when the tree is taken (a `ps` past its 2 s timeout on a busy machine) is asked again, three listings at most, 100 ms apart: with no tree a stop signals nothing and the command runs on. Test: `reap.test.ts` "a listing that fails is asked again".
- Before any signal the listing is read again, and only members with the same pid and start are signalled: a pid that ended meanwhile may belong to another process.
- Order: SIGCONT to every member in state `T` ("Quirk: a stopped process with a handler ignores SIGTERM"), then SIGTERM deepest first (a test runner's workers before the runner, the runner before its shell, the root last), so no parent sees a child die and starts another. Every 100 ms `kill(pid, 0)` asks each member that is left, and every second the table is read again: a zombie still answers signal 0, and a pid may be another process by then. After 3 s SIGKILL goes to each member still there with its start, and to what it started since.
- The tree is built in one pass over the listing (a children index per parent), so launchd's thousands of children cost no more than one walk.
- The daemon waits for every end in flight before it exits (`Reaper.settled`, at most the 3 s grace and a listing). The crash exit can't wait: one blocking listing (`procRowsSync`), then SIGCONT and SIGTERM to each tree it owns (`endAllSync`); what is left the next backend ends at its start (`orphans.ts`).
- A previous backend's Claude Code, found at start: a process of this user whose parent is launchd, whose command is the bundled CLI, and whose environment carries the session mark (`PLUMIE_SESSION`, the identity's `mark`) with a session of this state folder's open list (`procsWithEnv`, "Processes by an environment variable"). A live backend's Claude Code is that backend's child, never launchd's. Logged as `orphans.ended cli=N n=N continued=N killed=N`. Code: `orphans.ts`. Test: `reap.test.ts` "orphans: …".
- Exempt: a detached job (`detached.ts`) left the tree before it was taken (its Bash call's shell ended, launchd adopted it), so it is never in one.
- Known gap: when a session's Claude Code ends by itself without Plumie asking (a crash of the CLI), its tree wasn't taken; a tool call's shell it leaves running is adopted by launchd and shows as a detached run in the session's panel, where x, x stops it: the call has no result, so it counts as over at the process's end (`Transcript.bashCalls`) and shows 30 s later.
- `resources.ts` reads the same table every 5 s for each session's memory and priority (below): one tree reader.

## The process table

One listing of all the user's processes serves every reader. Code: `macos.ts` `ProcTable`, `procTable`, `parseTable`. Test: `macos.test.ts` "process table: …".

| Call | Prints |
|---|---|
| `ps -wwx -U <uid> -o pid=,ppid=,pgid=,stat=,lstart=,command=` (env `LC_ALL=C TZ=UTC`, 2 s timeout, 64 MB cap) | per process of this user: pid, parent pid, process group, state (`Ss`, `S+`, `R`, `T`, `Z`…), start (`Mon Nov 30 13:36:21 2026`, a single-digit day padded, whole seconds), its arguments (none for a zombie) |

- `procTable.snapshot(maxAgeMs)` gives a listing started at most `maxAgeMs` ago, still running or done; only when there is none does it run `ps`. A failed listing is not kept.
- The ages: a resources walk takes 2.5 s, a leftovers check 5 s, a detached scan a listing started no earlier than its environment listing, a tree's end 0 (a fresh one) and 100 ms while it polls. Readers on one tick share one `ps`.
- A listing cut at the cap, timed out or with any exit but 0 is a failure (`null`): a partial listing would miss processes.
- `-ww`: no width limit. `-x`: processes with no terminal too. `-U`: the real user id, so only this user's processes. A byte `ps` can't print shows as `\` and three octal digits (vis(3); a newline in `sh -c` arguments is `\012`); `unvis` turns it back.

## Child commands

Every child command the backend runs goes through `child.ts` `runChild`, so none waits for ever, except these: the Claude Code CLI (the SDK's spawn), a `!` run's pty and its `stty` (`pty.ts`, a resize, with no timeout), the successor daemon at a handover (`daemon.ts`, detached with an IPC channel), the login shell (`login-env.ts`, its process group killed at its 5 s timeout), `open` (`open.ts`, `execFile` with a 10 s timeout) and the process listing at a crash exit (`macos.ts`, synchronous). Code: `child.ts`. Test: `child.test.ts`.

- A spawn that fails (a missing file) resolves with the error: Node emits `error` without `close` then.
- Past its timeout, or when its abort signal fires (a Cancel), the child gets SIGTERM, then SIGKILL after a grace (1 s by default); a child that ignores SIGTERM still ends.
- A child that exited while a process it started still holds its stdout resolves a grace after its exit: Node's `close` waits for every holder of the pipe.
- Each stream keeps at most its cap (64 MB by default), checked per chunk; a cut sets `cut`.
- `macos.ts` runs `ps`, `lsof`, `footprint`, `taskpolicy` and `sw_vers` through it; `mcp.ts` `claude mcp login|logout` (under `script` for a sign-in), `preview.ts` the highlighter's child (node on `highlight-child.ts`), `thumbs.ts` `sips`. Each settles on a missing binary: `mcp.test.ts` ("the CLI runner settles …"), `child.test.ts`; a failed highlighter leaves plain text (`preview.test.ts`, "a long text is highlighted in the child …").

## Memory of a process

`resources.ts` sums each session's memory from its tree. Source: `man footprint`, and scripted checks on processes the check started (`sleep`, a `node` holding a 40 MB buffer). Code: `macos.ts` `footprints`, `parseFootprint`. Test: `resources.test.ts` "footprint JSON …", "footprint on processes this test started …".

- The number is the physical footprint: what macOS counts against the machine, the dirty memory of the process including what is compressed or swapped (`man footprint`, "Dirty", "(Swapped)"). Activity Monitor's Memory column shows it. RSS (`ps -o rss`) leaves out compressed and swapped pages: a language server showed 1 MB of RSS and 1996 MB of footprint, most of it compressed or in swap. So RSS is never used.
- Call: `/usr/bin/footprint -j <file> -f bytes --pid <pid> [--pid <pid> …]`, one call for every pid, about 0.05 s for three processes and 0.2 s for twelve. `top -l 1 -stats pid,mem` gives the same number for every process but costs 0.5 s, mostly system CPU: too heavy every 15 s.
- JSON shape: `{unit: "byte", "bytes per unit": 1, processes: [{name, pid, footprint, categories, auxiliary: {phys_footprint, phys_footprint_peak}, …}], errors, warnings, summary, "total footprint", …}`; `footprint` in units of `bytes per unit` (1 with `-f bytes`).
- Memory shared between processes counts once per process here, so a session's sum overstates a little.

### Quirk: `footprint` writes JSON only to a file

- Symptom: `footprint -j /dev/stdout` fails: "Unable to open JSON writer: Permission denied", exit 73.
- Cause: `-j <file>` cannot write to stdout; the text it prints on stdout is for people.
- Workaround: the file is `<state>/footprint.json`, overwritten each time, and stdout isn't read.
- Code: `macos.ts` `footprints`.

### Quirk: `footprint -p` matches names

- Symptom: `footprint -p 1` reports every process with a 1 in its name.
- Cause: `-p` takes a number that names no live pid as a partial process name.
- Workaround: `--pid`, never `-p`. With `--pid`, a pid that is gone or not this user's prints "Unable to analyze process with pid N" on stderr and is left out; the others are reported, exit 0. With none found it exits 66 and writes no file, which reads as no reading.
- Code: `macos.ts` `footprints`.

## Background priority

`resources.ts` runs the processes of sessions not in view at background priority. Source: `man taskpolicy`, `man setpriority`, scripted checks on `sh` and `sleep` processes the check started. Code: `macos.ts` `setBackground`. Test: `resources.test.ts` "taskpolicy -b/-B on processes this test started …".

- `/usr/sbin/taskpolicy -b -p <pid>` puts a running process in the background state (`setpriority(2)` with `PRIO_DARWIN_BG`: lowest CPU priority, throttled disk I/O, throttled network on sockets opened afterwards); `-B -p <pid>` takes it out. Both exit 0, again too; a gone pid exits 70 ("setpriority(): No such process"), one not ours exits 70 ("Operation not permitted"). Seen in `ps -o pri=`: 31 drops to 4 and comes back.
- Ruled out: `renice`/`nice` (only the super-user may raise a priority back), `setpriority(PRIO_DARWIN_PROCESS, 0, PRIO_DARWIN_BG)` (the caller only), `taskpolicy -c <clamp> <program>` (fixed for the life of the process), `taskpolicy -m` (what happens at the limit isn't documented).
- It frees no memory.

### Quirk: the background state is per pid and inherited

- Symptom: a session's child keeps the priority its parent had when it forked, whatever the parent's is now.
- Cause: the call changes that process only; its children keep their state. A child forked after its parent went to the background inherits it, and `-B` on the parent leaves such a child in the background.
- Workaround: each walk sets every process of a tree that is new or in the wrong state, and skips one that is new since the last walk under a parent set to the same state before it.
- Code: `resources.ts` (the priority walk), `macos.ts` `setBackground`. Test: `resources.test.ts`.

### Quirk: a background runner starts its children in the background

- Symptom: a check run from a session not in view runs its child processes at background priority.
- Cause: a process in the background may take its own child out with `-B -p` (exit 0, 4 back to 31). Not when the runner was started by `taskpolicy -b <program>`: `-B -p` on its child exits 0 and leaves it at 4. (`taskpolicy -B <program>` doesn't exist: `-B` needs `-p`.)
- Workaround: the check that measures priority starts its child with `-B` first, and skips when that leaves it at 4.
- Code: `resources.test.ts`. Source: one scripted check on `sh` and `sleep`.

## What the shell reports

The backend can't read the kernel's memory-pressure events or the thermal state itself; the shell reads both and sends them with each badge poll, every 2 s (`GET /api/badge?token=…&pressure=…&thermal=…&front=…`). Code: `HostState.swift`, `Backend.swift` `poll`, `resources.ts` `hostOf`. Test: `resources.test.ts` "hostOf …".

- `thermal`: `ProcessInfo.processInfo.thermalState` (Foundation docs): `nominal`, `fair`, `serious`, `critical`.
- `front`: `NSApp.isActive`.
- A backend run in a browser (`dev.sh`) has no shell: normal, nominal, front.

### Quirk: the memory-pressure source has no current level

- Symptom: right after launch the pressure reads normal although the Mac is short of memory; the kernel's level can also lag: it read normal with 5.6 GB of 7 GB swap in use.
- Cause: `DispatchSource.makeMemoryPressureSource(eventMask: [.normal, .warning, .critical])` (Apple Dispatch docs) calls only on each change of the kernel's level; there is no reading of the current one.
- Workaround: the shell starts at `normal`, and `resources.ts` also counts the sessions' own share of the Mac's memory as pressure. The undocumented `kern.memorystatus_vm_pressure_level` sysctl isn't used.
- Code: `HostState.swift`; `resources.ts` `hostOf`, `forced`.

## Processes by an environment variable

`detached.ts` finds the jobs a session left running by the mark `PLUMIE_SESSION=<session id>` in their environment (the identity's `mark`); `orphans.ts` uses the same listing once at start. Every listing runs async with env `LC_ALL=C TZ=UTC`, a 2 s timeout and a 64 MB output cap. Code: `macos.ts` `ProcTable.withEnv`, `procsWithEnv`, `stdoutOf`. Test: `detached.test.ts`. Source: one scripted check (`nohup` jobs started with the variable set, then the commands below).

| Call | Prints |
|---|---|
| `ps -wwxE -U <uid> -o pid=,command=` | per process: the pid, a space, its arguments joined by spaces, then its environment as `NAME=value` words. About 0.5 MB for 300 processes, 0.25 s |
| the process table ("The process table") | per process: pid, parent pid, process group, state, start, its arguments alone; a listing started no earlier than the first |
| `lsof -p <pid> -a -d 1 -Ftn` | field lines `p<pid>`, `f1`, `t<type>`, `n<name>`; exit 1 with nothing when there is no such process |

- `withEnv` takes the environment as what follows the arguments of the table's row in the first listing, so a variable named in the arguments (`env NAME=… cmd`) doesn't count. A process in only one listing has no environment.
- The environment is the one at the process's exec, not what it set later.
- When `ps -E` shows no environment at all (a sandboxed shell, a change of `ps`), no process carries a mark: no detached runs are found, and nothing else in Plumie depends on it.
- How the test suites keep their own processes free of a session's mark is in [Page checks](Page%20checks.md#tests-never-carry-a-sessions-mark).

### Quirk: a shell's environment is hidden

- Symptom: a `nohup sh -c '…' &` job never shows the mark, though its children do.
- Cause: `ps -E` prints no environment for `/bin/sh`, `bash`, `zsh` and `dash` processes, even of the same user; `sleep` and `node` under them show theirs. Inside the Bash tool's sandbox `ps -E` shows no environment for any process.
- Workaround: `detached.ts` climbs from each marked process to the job's top through marked processes and ones with no environment shown, stopping at launchd's child; through this daemon, or a process that shows an environment without the mark (the app, a terminal), it is no job. A job ends when its pid's start is gone, not when its marked children are, so a shell loop between two commands keeps running. A job that runs only shell builtins, with no marked process in it, isn't found.
- Code: `detached.ts` `rootOf`. Test: `detached.test.ts` "only top-level detached jobs".

### lsof types for descriptor 1

| `t` | `n` | `stdoutOf` gives |
|---|---|---|
| `REG` | the file's real path (`/private/tmp/…`) | `file` with the path |
| `CHR` | `/dev/null` | `null` |
| `CHR` | `/dev/ttys004` | `tty` |
| `PIPE` (or `FIFO`) | `->0x…` | `pipe` |
| anything else (`unix`, …) | | `other` |
| no `f1` line | | `none` |

### A detached job's parent

A job started with `&` from a Bash call has the call's shell as parent while the call runs; when the shell exits, macOS gives it launchd (pid 1) as parent. Claude Code's own process is the daemon's child, and its tool calls' shells, background shells and monitors are the CLI's. Source: a scripted check (`sh -c` with `nohup … &`, parent read with `ps -o ppid=`).

Its process group stays the shell's: the CLI starts each Bash call's shell as the leader of a group of its own ([Claude Code terminals](Claude%20Code%20terminals.md#process-groups-of-a-sessions-process)), a non-interactive shell has no job control, so `&` jobs and double forks (`( cmd & )`) stay in that group, and after the shell exits they keep its pid as their pgid with no leader. Only a process that calls `setsid` (`setsid`, a browser a driver starts detached) leaves it. Source: a scripted check: `/bin/zsh -c 'nohup sleep 3 >/dev/null 2>&1 & ( /bin/sleep 3 & ); echo $$'` spawned as its own group leader from node; 300 ms after the shell exited both sleeps read ppid 1 and pgid the shell's pid (`ps -x -o pid=,ppid=,pgid=,comm=`). A pgid isn't given to a new process while its group has members (POSIX), so a group's leader in a listing is the shell that started it.

`detached.ts` uses this as the Bash call's shell lineage: a top whose group leader still runs under the daemon is inside a running call, tops of one group are one call's, and the leader's start seen while it ran dates the call. A `setsid` top has only its own start; `ps` gives whole seconds, so it is matched to a call's window with a second's slack either side. Code: `detached.ts` `scanOnce`, `windowCall`. Test: `detached.test.ts` "one run per Bash call", "nothing under a Bash call that still runs", `windowCall`.

## A pseudo-terminal: `script(1)`

Plumie gets a pty from macOS's `/usr/bin/script` instead of a native module. How `pty.ts` and `mcp.ts` use it is in [Claude Code terminals](Claude%20Code%20terminals.md#a-command-in-a-pseudo-terminal). Source: `man script`, live run MC-2, a scripted batch under `pty.ts` `shellPty`.

### Quirk: `script` can't read a socket

- Symptom: `script` exits 1 at once with `script: tcgetattr/ioctl: Operation not supported on socket`.
- Cause: a Node child's stdin pipe is a socket, and `script` needs a stdin it can `tcgetattr`.
- Workaround: `mcp.ts` gives `script` stdin `/dev/null`. `pty.ts` puts a real pipe between Node and `script`: `cat` copies Node's pipe into it, and `tcgetattr` there fails with ENOTTY, which `script` allows.
- Code: `pty.ts` (the launcher line), `mcp.ts` `cliRunner`.

### Quirk: `script` writes `^D` when its stdin ends

- Symptom: the output of a command under `script` with stdin `/dev/null` starts with a stray `^D` and two backspaces: `script -q /dev/null /bin/echo hi < /dev/null` prints `^D\b\bhi\r\n` (one scripted check, macOS 26.6).
- Cause: at the end of its stdin, `script` writes Ctrl-D to the pty, which echoes it as a typed one (below).
- Workaround: the error sentence of a sign-in drops `^D` with its two backspaces, as `pty.ts` does; a literal `^D` in what the CLI says stays. A waiting CLI ignores it. `pty.ts` never gets it: Node ends `cat`'s input only after `script` wrote `end N`, so `script`'s stdin is still open while it runs (one scripted batch under `shellPty`, macOS 26.6: `echo hi` gives `hi\r\n` and nothing more).
- Code: `mcp.ts` `sentence`. Test: `mcp.test.ts` ("one sentence from what the CLI said").

### Quirk: the echo of a typed Ctrl-D

- Symptom: a Ctrl-D typed into a command under the pty (`cat` reading) puts `^D` and two backspaces in its output: `ab\r\nab\r\n^D\b\bdone\r\n` (one scripted batch under `shellPty`, macOS 26.6).
- Cause: the pty's line discipline echoes control characters as `^X` (echoctl) and backs over the two characters.
- Workaround: `pty.ts` `PlainText` drops `^D` with its two backspaces from the plain text; a literal `^D` with no backspaces after it ("Press ^D to exit") stays. The terminal on the page draws the echo as a terminal does.
- Code: `pty.ts` `PlainText`. Test: `bang.test.ts` ("plainText").

### Quirk: the pty's child dies with `script`

- Symptom: a command under `script` ends when `script` is signalled.
- Cause: the pty hangs up when `script` exits, which ends its child. SIGTERM to `script` ended `claude mcp login` within a second.
- Workaround: none needed: a stop signals `script` or the tree under it. `script` exits with the child's code (`man script`).
- Code: `mcp.ts` `cliRunner`; `pty.ts`.

## Privacy folders

### Quirk: reading a protected folder asks the user

- Symptom: a macOS privacy prompt ("Plumie would like to access files in your Documents folder") appears with no action of the user's.
- Cause: macOS asks before an app first reads Desktop, Documents, Downloads, Pictures, Music, Movies, iCloud Drive and other folders under `~/Library`, and removable volumes; a `stat` of a path inside counts.
- Workaround: Plumie never scans the home folder. A path inside one of `PROTECTED_HOME` (`Desktop`, `Documents`, `Downloads`, `Pictures`, `Music`, `Movies`, `Library`) or `PROTECTED_ROOTS` (`/Volumes`) is not looked at unless the user chose it, or the chat's own folder is in it already. The folder picker's choice is the user's intent ([WKWebView and AppKit](WKWebView%20and%20AppKit.md#the-folder-picker)). A path named in a reply that is a link into such a folder is read as a link (`lstat`, `readlink`) and its target never stat'ed; an image is served only when its real path is outside such a folder too. A link in a folder above the named file is followed by the `stat` (whether that alone raises the prompt is `unverified`, as below).
- Code: `folders.ts` `PROTECTED_HOME`, `PROTECTED_ROOTS`, `isProtected`; `file-refs.ts` `resolve`, `linksInto`, `image`; `made-files.ts`; `assess.ts`. Test: `file-refs.test.ts` "a link to a protected folder …". Source: Apple's privacy settings (Files and Folders); which reads raise the prompt is `unverified` beyond `stat` and read: check with a fresh app's first `stat` of `~/Documents/x`.

## Real paths

- Symptom: a folder under `/tmp` shows as `/private/tmp/…`; a home folder reached through a link shows its target.
- Cause: on macOS `/tmp` is a link to `/private/tmp`, and the CLI and `listSessions()` give real paths.
- Workaround: `paths.ts` maps the real path of `/tmp` back to `/tmp` and the real path of home back to home, then home to `~`. Inside a text it maps only where a path starts (the start, or after a space, quote, bracket or shell operator), so `https://host/Users/x` and `/mnt/private/tmp` stay. Other links (a project folder reached through a symlink) show their real path. The rules and their patterns are made once per home; a real path that can't be read for any reason but a missing path (a folder not readable yet) is not kept, so the next call asks again.
- Code: `paths.ts` `rules`, `displayPath`, `displayIn`. Test: `paths.test.ts`.

## fs.watch merges and drops events

- Symptom: an appended line or a new subagent file is missed.
- Cause: on macOS `fs.watch` (FSEvents) can merge or drop events, and it arms asynchronously, so a change right after `watch()` can be lost.
- Workaround: every watcher has a poll beside it (tailer, subagent watcher, pid-file scan every 2 s).
- Code: `tail.ts` (the watcher and its poll); `cli-terminals.ts` `watchDir`, `POLL_MS`. Test: `tail.test.ts`.

## Opening files: `/usr/bin/open`

- Files and URLs open through `execFile('/usr/bin/open', …)`, never a shell. Paths must be absolute and exist; URLs must be http or https.
- An allow-list of extensions (`OPEN_EXT`: documents, media, source code), on a regular file without an execute bit, checked by its own name and its real path's, opens with the default app. Everything else, folders and bundles too, is revealed with `open -R`.
- Why an allow-list: `.py` opens in the Python Launcher, which runs it; `.fileloc`, `.jar`, `.webloc`, `.mobileconfig` and `.prefPane` can run or install something. Shell and AppleScript files and names without an extension are left out too.
- A chat's folder (the request's `folder`) opens in Finder, unless it is a bundle: `open <dir>` on a bundle runs or installs it (an `.app` launches). A bundle is a folder whose extension is a bundle kind (`BUNDLE_EXT`: `.app`, `.bundle`, `.framework`, `.prefPane`, `.pkg` and kin), by its own name or its real path's, or one that holds `Contents/Info.plist`; it is revealed with `open -R`. A dated chat folder ("2026-12-03 14.05") has the extension `.05` to `path.extname`, so an "any extension" rule would be wrong. Which extensions Launch Services treats as packages is set by the installed apps, so the list is a floor (`unverified` for kinds a third-party app registers).
- "Show in Finder" is `open -R <path>` for any file, the request's `reveal`. The office and image kinds Claude makes for people who aren't developers (`.docx`, `.xlsx`, `.pptx`, `.pages`, `.numbers`, `.key`, `.rtf`, `.heic` and their kin, no macro-enabled ones) open with their app.
- Code: `open.ts` `OPEN_EXT`, `BUNDLE_EXT`. Test: `open.test.ts`.

## Scaling images: `/usr/bin/sips`

- The log's thumbnails: `sips -s format <png|jpeg> --resampleHeight 240 <in> --out <out>`, both files in a temp folder of its own, 10 s at most, through `execFile`. The flags are the man page's. The width follows the height, the shape kept (400 x 600 gives 160 x 240).
- Code: `thumbs.ts` `sipsShrink`. Test: `thumbs.test.ts` (the last test runs the real sips).

### Quirk: sips goes by the bytes

- Symptom: a thumbnail comes out in another format than the source's name says.
- Cause: sips reads by the bytes, not the name: a PNG named `in.jpg` scales, and `-s format jpeg` writes a JPEG. WebP comes out a PNG. A file it can't read exits nonzero.
- Workaround: the output's type is the one asked for, not the input's name; a file sips refuses goes as it is; a GIF is never given to it (it may move).
- Code: `thumbs.ts` `sipsShrink`. Test: `thumbs.test.ts`. Source: `man sips`.

## File modes

- Symptom: a file written with `mode: 0o600` is readable by others.
- Cause: `writeFileSync`'s `mode` is masked by the umask, and applies only when the file is created.
- Workaround: every file that must be 0600 gets an explicit `chmodSync` after the write. See [Daemon files](Daemon%20files.md#state-folder).
- Code: `daemon-files.ts` `writeDaemonInfo`, `store.ts` `write`, `log.ts` `openLog` (backend.log 0600, its folder 0700).

## File locks

- `open(2)` on macOS takes `O_EXLOCK` (an exclusive `flock` taken atomically with the open) and `O_NONBLOCK` (fail with `EAGAIN` instead of waiting while another open file holds it). The lock belongs to the open file description and goes when the last descriptor closes, so a process that ends, by SIGKILL too, holds nothing. Source: `man 2 open`, `man 2 flock`.
- Two opens in one process conflict too: the lock is per open, not per process.
- Linux has no `O_EXLOCK`, so the tests that take the lock run on macOS only ([Page checks](Page%20checks.md#in-ci)).

### Quirk: Node has no `O_EXLOCK`

- Symptom: `fs.constants.O_EXLOCK` is undefined.
- Cause: Node's `fs.constants` lists `O_NONBLOCK` (4) but not `O_EXLOCK`.
- Workaround: Node passes a numeric flags value to `open(2)` as given (Node docs, File system flags), so `O_EXLOCK` is the header value `0x20` (`<sys/fcntl.h>`). Checked once: eight processes opening one file at the same moment, one got it, seven `EAGAIN`; it was free again after the holder's SIGKILL.
- Code: `daemon-files.ts` `acquireLock`, `O_EXLOCK`. Test: `daemon-files.test.ts`.

## Platform floor

`Info.plist` sets `LSMinimumSystemVersion` 26. The real minimum macOS is `unverified`; see [WKWebView and AppKit](WKWebView%20and%20AppKit.md#webkit-features-used). Node 22.13+ (`--experimental-strip-types`, no build step) and Swift from the command line tools. A locally built app carries only the linker's ad-hoc signature: `build.sh` has no codesign step.
