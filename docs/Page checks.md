# Page checks

How Plumie's automated checks run, and the browser, test-runner and Node facts they depend on. The automated checks are the contract: no manual checklist exists. Sources: code in `app/check.sh`, `app/web/dev/`, `.github/workflows/check.yml`, and the measurements named below.

## Commands

| Command | Runs |
|---|---|
| `app/check.sh` | the backend's type check (`tsc -p app/backend`, no emit) then its unit tests, `swiftc -typecheck` of the shell, a parse of every page script and the page unit tests (`node --test app/web/test/*.test.js`), and the [merge guard](Merge%20guard.md) on a merge, the four at once; one pass or fail line each |
| `app/check.sh --changed` | the above, then `run.sh changed`: only the page suites the change against `main` can break (below, "The cheap path"); five pass lines. While you work, never the gate |
| `app/check.sh --page` | the above, then `run.sh all` (every suite in `SUITES` in `run.sh`); five pass lines. The gate before a merge. `words` reads the visible text of the main screens and fails on any of the word table's "never shown" words, skipping what Claude or the user wrote (a `.theirs` span, replies, titles, names Claude gave); a new string Plumie shows has to pass it |
| `app/check.sh --times …` | with either: each part's seconds, and each page suite's row with its seconds |
| `app/check.sh --queue` | who holds the machine-wide slot for heavy page runs and who waits, one line each (below, "One heavy run at a time") |
| `app/web/dev/cdp/run.sh <suite>` | one page suite; the list and what each covers is at the top of `run.sh`. `PLUMIE_CDP_STEPS=1` prints each check as it is recorded, with the seconds since the one before: where a slow suite spends its time |
| `app/web/dev/cdp/run.sh [--times] all` | every suite, after the machine-wide slot (below, "One heavy run at a time"), one per idle core at a time (`PLUMIE_CDP_JOBS`), the longest first (`SLOW`); prints the failing suites and their failures, then one result line (`pass: N/N suites, N checks, S s, J at a time, load L`); `--times` prints every suite's row with its seconds. Each suite's full output stays in the folder it prints |
| `app/web/dev/cdp/run.sh [--times] <suite> <suite>…` | those suites, as `all` runs them |
| `app/web/dev/cdp/run.sh [--times] changed [base]` | the suites a change against `base` (default `main`) can break, as `all` runs them |
| `app/web/dev/cdp/run.sh perf` | the performance budgets, opt-in and never in `all` or `--page`: `stream`, `find` and `bigchat` with `PLUMIE_PERF=1`, one at a time, the load first (below, "Performance budgets") |
| `PLUMIE_CDP_THEME=dark app/web/dev/cdp/run.sh <suite>` | the suite with the system appearance dark |
| `app/dev.sh --script` | the backend on the scripted SDK over a copy of the fixture tree below (`--claude-dir <tree>` for another), for looking at the page by hand; prints the URL to open |
| `app/web/dev/compare.sh` | screenshots of `prototype/app.html` and the port side by side in `/tmp/plumie-compare/shots/` |

- Each `run.sh` run starts its own headless browser (a temp `--user-data-dir`, `--remote-debugging-port=0`, the port read from `DevToolsActivePort`) and its own backend (`--port 0`, the port read from the ready line) on a fresh state folder. A `trap` stops both on exit, Ctrl-C and a timeout too, and only its own: its pids, then anything still naming its `--state-dir` or `--user-data-dir`. So two runs, other agents' runs and an open app never share anything, and no `main.ts` outlives its run.

### The cheap path: `--changed`

`run.sh changed [base]` (`changedSuites`) reads the files changed against the merge base with `base`: committed, staged, unstaged and new. It maps them simply and on the safe side:

| Changed | Suites |
|---|---|
| a suite's own file (`app/web/dev/cdp/<suite>.mjs`) | that suite |
| the page's CSS, fonts, images and icons | `STYLE` in `run.sh`: the suites that read colours, sizes, positions or the visible text, and `dark` |
| a page module (`app/web/js/`), `index.html`, `vendor/`, the harness (`cdp.mjs`, `helpers.mjs`, `run.sh`, `chrome.sh`, `backend.sh`), the backend's code, dev scripts or fixtures | every suite |
| `app/harness/` | `harness` and `menu` |
| docs, notes, prototypes, the Swift shell, unit tests and goldens | none: `check.sh`'s fast parts run those |

A suite that starts asserting a colour or a layout goes into `STYLE`. A page module maps to every suite because each suite loads the whole page. `--page` stays the one gate before a merge.

### Many at a time

`run.sh all` runs one suite per idle core at once. Each run has its own Chrome (its own profile, a debugging port Chrome picks), its own backend (port 0), its own state folder and its own temp files, so runs share nothing: within one `run.sh all`, two at once in other worktrees, or with the app open. What can still meet, and how each is kept apart:
- Processes found by a session's mark: `detached`'s jobs carry `PLUMIE_SESSION=<its session id>`, and a backend shows, and the check's teardown kills, every process with a mark of its own sessions. The session's id is made from the run's state folder, so two `detached` runs at once never see or kill each other's jobs.
- Fixed folders under `/tmp` that the made-up sessions' records name (`/tmp/plumie-<suite>`): every run writes the same files there, and the backend only reads them. A check writes a file of its own (a shot, an output) into its state folder, never a fixed folder, and copies shots for people into `$PLUMIE_SHOTS` only when it is set (`helpers.mjs` `keepShot`). `PLUMIE_SHOTS` is the one name for that folder. A suite whose commands write into the session's folder gives it a folder of its own run: `bang`'s `!` commands run in `<state>/plumie-bang`, beside the run's claude folder, where `bang.mjs make` writes `wait-enter.mjs` (Plumie never rebuilds a project folder's name from the cwd, so the fixture's project folder keeps its fixed name).
- `sandboxes.mjs` makes every `/tmp/…` folder a record names as `cwd`, at any depth of the record, in the main conversations and the subagents' files; it parses each line as JSON and skips anything in `projects/` that is not a folder.
- A check that counts the frames the page sent counts those of its own chat and kind (`spySent`, then a filter on `sid`), never a running total across the suite: an earlier send of another case must not read as a failure.
- A suite never reads one of Plumie's own source files as a fixture: a rename or rewrite would break it. `preview` and `restore` preview an invented file, `app/backend/test/fixtures/preview/src/seed-swap.ts` (its line count, matches and patch are what the checks read; `tsc` type-checks it with the tests).
- A suite that restarts the backend on its state folder (`restore`, `titles`) waits for the old one's exit (`helpers.mjs` `exited`, 15 s) and fails if it still runs, so two backends never share a state folder.
- The longest suites start first (`SLOW` in `run.sh`), so none of them starts last and runs alone at the end.

A check that fails with the load is a wall-clock assertion or a race to remove (below, "No wall-clock assertions in `--page`"), not a reason for fewer at a time. `tween` and `motion` sample animation frames, so they are steadier with one browser running; they pass under `all` too.

### One heavy run at a time

Several page runs at once on one machine (one per worktree, each one suite per core) drive the load to 20 to 80 on 8 cores, and suites fail on timing. So a heavy run takes a slot shared by every worktree and clone on the machine first, and the others wait for it.
- Heavy: `run.sh` with `HEAVY` (6) suites or more through its pool: `all`, so `check.sh --page`; a `changed` that selects 6 or more; 6 or more named. A few named suites never queue, nor do `check.sh`'s fast parts. The backend's tests are light (about 45 s and 1.3 cores at a load average of 20); they run under `nice -n 10` while a heavy run holds the slot (`check-queue.pl busy`).
- The code: `app/web/dev/check-queue.pl` (the queue, Perl as macOS ships it) and `check-queue.sh` (`queueTake`, `queueCancelled`, sourced by `run.sh`); `app/web/test/check-queue.test.js` pins it. The folder: `plumie-check-queue` in the user's temp folder by its fixed name (`getconf DARWIN_USER_TEMP_DIR`, not `$TMPDIR`, which a sandbox can point elsewhere); `PLUMIE_CHECK_QUEUE` sets another (the test).
- The slot is an `flock` on `<folder>/lock`, held by a `take` process started apart from `run.sh` (not its job, so its teardown's `wait` and `pkill -P` never meet it). It ignores INT, TERM and HUP and ends a moment after `run.sh` has exited, teardown done. The kernel frees an `flock` when its process dies however it dies, so a dead holder never blocks the queue; a holder or waiting file whose `take` process is gone is removed by the next reader and never shown.
- Arrival order: one file per waiting run in `<folder>/waiting`, named by its arrival time. Only the first live one tries the lock. A waiting run prints one line when it starts waiting (`waiting for the check run in <worktree>, started 14:02 (pid 123)`, and `, N more ahead`) and one when it gets the slot (`got the check slot after 3 min 5 s`); nothing when the slot is free. `check.sh` shows `run.sh`'s stderr at once for these. The result line adds `, waited N s`.
- Superseding: the slot records each run's repository, branch and commit. A heavy run of the same branch (same repository, not a detached HEAD) at a newer commit (the holder's is an ancestor of it, `git merge-base --is-ancestor`) cancels the holder and takes its place ahead of the queue: it writes the line for it and sends it a TERM; the holder's trap runs every suite's teardown, prints `cancelled: superseded by a run of <branch> at <short sha>` and exits 75 (`QUEUE_CANCELLED`); `check.sh` prints `page: cancelled: …` and exits 75 too (1 if a fast part failed). It also replaces a waiting run of its branch, at any commit, keeping its place: at most one waits per branch. Runs of other branches only wait, in order. Exit 75 means no result, not a failure: the newer run gives it.
- Pool size: once it holds the slot, a heavy run runs as many suites at once as the machine has idle cores in the last second (`top -l 2 -s 1`, its second sample; the load average still counts a run that just ended for a minute), at least 2; `PLUMIE_CDP_JOBS` keeps its own size. The result line's `J at a time` is that size.

### Time limits

- Every suite has a time limit (`limitOf` in `run.sh`): 180 s, or its own for a suite that runs past about 2 minutes on a loaded machine (see `limitOf`). Past it the run prints `FAIL timeout: <suite> ran past N s`, stops its check and runs its teardown. The check's own guard (`connect` in `cdp.mjs`, "FAIL the check timed out") takes the same limit from `run.sh` (`PLUMIE_CDP_CHECK_S`). Under `run.sh all` a run still there 60 s later is SIGKILLed, and so is whatever names its state or profile folder. So one hang fails one suite and never stalls the whole run. `PLUMIE_CDP_LIMIT=<s>` overrides it for one run.
- A suite that grows past about 2 minutes gets its own limit in `limitOf` in the same change. A limit is a guard against a hang, not a wait: never raise one to make a slow check pass; make the check wait on what it needs (`c.until`).
- The machine's load shows in every suite's time: at a load average around 30 `detached` and `memory` take 3 to 10 minutes and the full run 20 minutes or more. Note `sysctl -n vm.loadavg` with a run's result. The load average doesn't tell all: `memory` alone took 59 s and 142 s on one commit at a load average of 4, with another app holding a core; compare a slow suite with an older commit run now before you look for a regression.
- A run prints `N/M pass`, the failures and where its shots are. Its exit code is the result: 0 only when every check passed and at least one ran.
- The backend under the suites runs the real Sessions, status, writer and menu code on the scripted SDK (below), over a copy of `app/backend/test/fixtures/claude/` in the run's state folder with its `sdk-script.json`: a multi-select question (`#22222222`), a permission with an "Always allow" suggestion (`#33333333`), a plan (`#55555555`), a working session with subagents and a stream preview (`#44444444`), an idle session with diffs whose process gives the menu (`#11111111`). `run.sh` passes `--claude-dir <tree> --sdk-script <tree>/sdk-script.json`, `--dry-run` for `preview`, and `--harness app/backend/test/fixtures/harness` for `menu` (the invented plugin: the scripted SDK lists its skill as `harness:greet`, and the check sends a typed `/greet` as it).
- `states` and `rail` use copies of the trees `claude-states` and `claude-rail`; `rail.mjs make` adds its made-up sessions to the copy, and its /clear session to the copy's script. The suites with a `make` branch in `run.sh` write their own tree and script into the run's state folder first (`node <suite>.mjs make …`; `helpers.mjs` `writeScript`, `running`, `terminal`).
- Page hooks: `?agent=<id>` opens a subagent, `&open=1` expands the last diff. `rail.mjs` and `restore.mjs` use them.

### No wall-clock assertions in `--page`

A suite under `run.sh all`, so under `app/check.sh --page`, never asserts how long something took on the machine's clock: several suites run at once beside other builds and checks, and at a load average of 5 to 30 a timer fires late and a task runs long with no bug. Assert what the page decided instead:
- A timer's effect: a fake clock of the page's timers. `helpers.mjs` `CLOCK` (used by `copy`, `bang` and `close`) puts the check's own `setTimeout` and `clearTimeout` on the page (a check's global, removed after), `tick(ms)` runs the callbacks due in order, `restore()` hands the rest back to the real timers: "still at 1.3 s, back at 1.5 s" on the page's 1.5 s timer. A mouse click on real timers also waits out the double-click time, which the fake clock skips.
- An animation: the page's request and the frames by a count. `queued.mjs` `SAMPLE` reads the log's `scrollTo` calls (smooth or not) and each `scrollTop` set while the log was off its end (a jump), through the element's own `scrollTo` and `scrollTop` for the sample, and samples `requestAnimationFrame` until the log kept still for 10 frames (at least 20, at most 600). "Smooth" is a smooth `scrollTo`, no jump, never back, at the end; how many frames Chrome draws on the way is the machine's speed, so it is printed, not asserted.
- A tween's start: read in the task of the change, where the timeline hasn't moved (`tween.mjs` `at0`), not at the first frame, which a loaded machine draws late and already into the tween. An animation's phase: wait until it has a `startTime` (`motion.mjs`), not a guessed sleep. `tween` and `queued` sample frames with the timeline slowed to 0.1 (`Animation.setPlaybackRate`, which slows every animation and `document.timeline.currentTime`), so "over several frames" holds at a few frames a second.
- A run's length: what the page shows for it ("Stopped after 2s", `bang.mjs`), not the check's clock.
- A state that comes and goes (an outbox entry that lands, then leaves, a table drawn between two polls): read from every frame the server sent since `spy()` (`received('session')`), from each sampled frame, or with a `MutationObserver` that keeps the maximum, not at one moment.
- `c.until(expr, ms)` stays: its `ms` is a hang guard, not an assertion.

### Performance budgets: `run.sh perf`

The budgets live in an opt-in mode outside `--page`: `run.sh perf` runs `stream`, `find` and `bigchat` with `PLUMIE_PERF=1`, one after the other and never beside another suite, after a line with the load. Without `PLUMIE_PERF` the three suites check only behaviour. Run it on a quiet machine, and read its result with the load it prints.
- The measure: `c.trace()` (`cdp.mjs`) sets `Emulation.setCPUThrottlingRate {rate: 1}`, records a Chrome trace (`devtools.timeline`) until its `stop()`, and sums the renderer main thread's outermost `RunTask` events (a task run inside another counts once): `{total, longest, tasks, span, inLongest, kinds}` in ms, `inLongest` the three longest events inside the longest task, `kinds` the summed time of script, style, layout, paint and GC events over the whole trace (where the time went; nested events count in each kind). A task's duration includes the time its thread waited for a core, so it grows with the load.
- The budgets: no main-thread task over 200 ms (a hang you feel), and the summed work with margin over what it measured: `stream` 16 s while it streams and 1.5 s at the reload, `find` 8 s. Measured each suite alone at a load average of 16: `stream` 11.4 s of work in a 13 s trace, its longest task 195 ms; the reload 0.46 s, 117 ms; `find` 3.6 s in 5.2 s, its longest task 439 ms (`FunctionCall 436, Layout 204`: loading its earlier pages), so `find` failed its 200 ms there. Lower the budgets after a run on a quiet machine.
- While it streams the page's main thread is busy most of the trace: the first thing to look at if `stream` fails on a quiet machine.
- A failure names the longest task's parts (`inLongest`), as above.
- `bigchat`: a chat of a real 51 MB transcript's shape (about 2,600 items, 140 helpers) and a short one beside it. Its budgets are the main thread's work a key and a wheel step on the window (the last 160 items) and back at the end, with the short chat's readings printed beside them. Key-to-frame and frame times are printed only: headless Chrome paces frames unevenly, and the short chat of 700 nodes reads a p90 of about 100 ms. Measured alone at a load average of 16 to 19 (ms of main-thread work):

| | key | wheel step | redraw |
|---|---:|---:|---:|
| short chat | 4 to 17 | 3 to 10 | 12 to 23 |
| long chat as opened (160 items) | 20 to 46 | 12 to 17 | 67 to 234 |
| every page loaded (82,000 nodes) | 48 to 65 | 52 to 246 | 951 to 2,128 |
| back at the end | 10 to 12 | 12 to 18 | 79 to 80 |
| typing while Claude streams | 29 to 75 | | |

  Typing costs nothing in the chat because the message box's resize lays out neither the log nor the background panel (`contain: strict` on the panel: 7.8 ms a key without it, 1.2 with it), and the box's row rewrites no unchanged button, which would restyle the panel through its `:has()` rules.

### In CI

The full gate runs on GitHub Actions (`.github/workflows/check.yml`) on every push to `main` and every pull request. Locally, use `--changed` or named suites. The repository is private, with 2,000 free minutes a month and macOS minutes counted 10 times, so macOS runs stay small (`timeout-minutes: 15`).
- `merge-guard` (`ubuntu-latest`, every run, first): the [merge guard](Merge%20guard.md#where-it-runs) on the change's commits, merges and plain ones, from a full clone (`fetch-depth: 0`). `linux` waits for it.
- `linux` (`ubuntu-latest`, every run, after `merge-guard`): `npm ci` in `app/backend` (npm's cache), chrome-headless-shell from Playwright (`npx playwright@<PLAYWRIGHT_VERSION> install --with-deps --only-shell chromium`, the download cached in `~/.cache/ms-playwright`), then `app/check.sh --page`. It prints the same pass and fail lines as on the Mac. When it fails, the failing suites' logs (`plumie-cdp-all.*` under `$RUNNER_TEMP/check`) are kept as the `page-logs` artifact for 7 days.
- `macos` (`macos-26`: the shell targets macOS 26, so it needs that SDK; whether the plan offers the label is `unverified`, check a run in the Actions tab), only when `changes` (`dorny/paths-filter`) sees `app/shell/**` or a backend file behind the macOS-only tests change: `app/check.sh --shell` (the Swift typecheck and DaemonFilesTest) for a shell change, the whole fast part (`app/check.sh`) for the others.
- One run per branch: a newer push cancels the run still going (`concurrency`, `cancel-in-progress`), as the local queue does.
- Off macOS the scripts switch where macOS is assumed: `chrome-bin.sh` (and `icon.mjs` through it) finds the shell in `~/.cache/ms-playwright` (`chrome-headless-shell-linux64`) or `$PLAYWRIGHT_BROWSERS_PATH`; `run.sh` counts cores with `nproc`, reads the load from `/proc/loadavg` and, with no `top -l`, runs one suite per core; the queue's folder falls back to `$TMPDIR` (no `DARWIN_USER_TEMP_DIR`).
- The parts that drive macOS itself are left out on Linux, each named in the result line with `macOS only, skipped: …`, and run on the Mac's fast parts and in the `macos` job. Backend tests (`MACOS_ONLY` in `app/check.sh`): `bang` (BSD `script(1)` for the pty), `daemon-files` and `daemon` (the lock is `open(2)`'s `O_EXLOCK`; without it a second daemon never stops and the file hangs), `reap` (`ps`'s stopped state, launchd as the orphans' parent), `resources` (`footprint`, `taskpolicy`). The shell part prints `shell: skip`. Page suites (`MACOS_ONLY` in `run.sh`, for `all` and `changed`; named alone a suite still runs): `bang` (`script(1)`) and `detached` (`ps -E`, lsof). A suite or test that starts using a macOS tool goes on its list in the same change.
- `bat`: the workflow installs Ubuntu's `bat` for the preview's highlighting ([bat](bat.md#quirk-ubuntu-names-it-batcat)).
- Where headless Chrome on Linux differs from the app's WKWebView, the check's browser is made to match it (`chrome.sh`), so the assertions stay the same on both systems (quirks below). Scroll bars need nothing: headless draws classic 15 px bars on both systems (a Mac's own setting doesn't reach it).

### Quirk: Ubuntu's AppArmor stops Chrome

- Symptom: on `ubuntu-latest` chrome-headless-shell dies at start with "Trace/breakpoint trap".
- Cause: Ubuntu 24.04's AppArmor blocks the unprivileged user namespaces Chrome's sandbox needs.
- Workaround: the workflow lifts it with `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0` before the checks.
- Code: `.github/workflows/check.yml` (the step before the checks). Source: the workflow's comment; Ubuntu 24.04 release notes on unprivileged user namespaces.

### Quirk: Linux headless has no pointer

- Symptom: on Linux the hover-only controls (a group's Edit, a pasted image's ✕) show at rest, and checks of them fail.
- Cause: Linux headless Chrome has no pointer and matches `(hover: none)` and `(pointer: none)`. `Emulation.setEmulatedMedia` accepts `hover` and `pointer` features but they change nothing, so no check can emulate `(hover: none)` either.
- Workaround: `chrome.sh` passes `--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4`, a hover-capable fine pointer as a Mac's mouse or trackpad. Suites that check a `(hover: none)` rule read the stylesheet rule instead.
- Code: `chrome.sh`; `grouporder.mjs`, `images.mjs` (the stylesheet reads).

### Quirk: Linux rounds glyph advances

- Symptom: on Linux tables widen past their measure and link text moves; a 13px Atkinson line is 332 px against 330.83 on a Mac.
- Cause: Linux rounds each glyph's advance to whole pixels. Vertical ink boxes stay rounded too: `CanvasRenderingContext2D.measureText` gives ●'s ascent at 12px as 9 (8.04 on a Mac).
- Workaround: off macOS `chrome.sh` adds `--disable-font-subpixel-positioning`, after which the advances keep their fractions as on the Mac. A check that needs a glyph's ink measures it at 100 times the size and scales it (`motion`). Box comparisons allow 0.25 px (a 0.09 px difference straddled a half-pixel on Linux, `asks`).
- Code: `chrome.sh`; `motion.mjs`; `asks.mjs`.

## The scripted SDK

`app/backend/dev/scripted-sdk.ts`, loaded by `main.ts` only with `--sdk-script <file>` (which needs `--claude-dir`). The SDK facts it reproduces are in [Agent SDK](Agent%20SDK.md#the-scripted-sdk). The script is `<tree>/sdk-script.json`; a missing file is an empty script.

| Field | Meaning |
|---|---|
| `home` | `~` in paths shown (the fixtures use `/Users/fixture`) |
| `menu` | `{commands, models}` in the SDK's `SlashCommand` and `ModelInfo` shapes: what a process and the menu probe answer (a query's `plugins` add their skills' rows, and its `skillOverrides` drop the rows turned `off`) |
| `writer` | `{title?, now, waiting?}`: the writer's reply, one for every session; without `title` each call keeps the session's current one. Without it every writer call fails and nothing is written |
| `assess` | `{reply, ms}`: the rules assessment's reply (`assess.ts`, told apart from the writer by its system prompt) after `ms`; the same reply for every file, so a finding whose quotes aren't in the file compared is dropped as a real one would be. Without it every assessment fails. Only with `--harness` (the `harness` check writes its bundle beside the tree) |
| `onSend` | steps for a message that starts a turn, in sessions with no `onSend` of their own |
| `sessions.<id>.state` | seeded into a fresh state folder: `status` and `ago` (ms), `cwd` (the open entry's folder, else the records'), `endedAgo` (Plumie's last process for it ended then: a tool or ask it left reads as stopped) |
| `sessions.<id>.start` | its process starts at load, with no message (`startIdle` in `dev/scripted-sdk.ts`, no folder check), as a resumed session waiting for input |
| `sessions.<id>.steps` | played once, when its first process starts in this daemon |
| `sessions.<id>.onSend` | played on each message that starts a turn; not on a `/rename <title>` sent between turns, which the scripted CLI runs itself, as the CLI does: its records ([Claude Code transcripts](Claude%20Code%20transcripts.md#a-renames-records)) and a turn that ends at once |
| `mcp` | `{servers: [{name, status, kind, scope}], loginMs, pendingMs, failLogin}`: the MCP servers every query reports, and the pretend `claude mcp login` ([Agent SDK](Agent%20SDK.md#mcp-servers-status-sign-in)) |

A step has one or more of: `call` (a call of one of Plumie's own tools, `{tool, input, toolUseId}`: the records the CLI writes, `canUseTool`, then the tool itself; the next step waits for it), `message` (an SDK message the query yields; `session_id` and `uuid` filled in), `ask` (a `canUseTool` call: `tool`, `input`, `id` the request id, `toolUseId`, `suggestions`, `agentId`; the next step waits for its answer), `append` (records written to the transcript), `send` (a message you send, through `Sessions.send`), `retry` (a request the CLI retries, `{attempt, max, delayMs, status, error, text, credential?}`: the `system/api_error` record, then the `api_retry` message), `crons` (the scheduled tasks `[{id, schedule, recurring, prompt}]` the query's Stop hooks get as `session_crons`, as at a main turn's end), `bash` (a real `/bin/sh -c <text>` in the query's cwd with the query's `env`, the session's mark included, waited for as Claude's Bash call is, with the SDK's `tool_use` before it and `tool_result` after it as the CLI yields them, so the detached scan looks at once; what it leaves running with `nohup … &` is a detached process; it also writes their transcript records, with the step's `description` in the input, and the shell leads its own process group as the CLI's does, so a leftover is tied to its call), plus `after` (ms after the step before) and `ago` (ms: the step plays in the past).
- The clock: while a step with `ago` plays, Sessions' clock reads that much earlier, so a status, a card's `since` or a stale timer starts in the past. Steps play one at a time across sessions, each handled before the clock moves back.
- A check that injects a `session` frame to change a status sends the whole `state` the backend would (`background.mjs`, `tween.mjs`): the page derives nothing from `status`.
- Seeding: a state folder whose `state.json` has no `open` list gets every `projects/*/<id>.jsonl` of the tree in id order, each with the script's status, else "your turn" since its last record. Fields already there stay (titles.mjs writes `written` first). A restart on the same folder seeds nothing and plays the steps again.
- Terminals: every `<tree>/sessions/<pid>.json` is a live Claude Code that isn't Plumie's, in a terminal (`entrypoint: cli`, `helpers.mjs` `terminal`) or another app's SDK child (`entrypoint: sdk-ts`, `helpers.mjs` `elsewhere`); its process is never asked. A fixture session whose transcript runs in another process needs such a file: with none, the session is free and what its transcript runs reads ended (`claude-states/sessions/`, and the `make` steps of `background`, `extcard`, `rail`, `steps`). A take-over's signal is logged as `scripted.kill` and the pretend CLI exits. Nothing real is signalled and no login shell runs.
- What reads as whose: a session with its own process is `driven` (`state.driven`); one a terminal holds, or whose turn or question the transcript alone shows (no process of Plumie's), is not (`status.ts` `detail.external`). A transcript turn left open with recent records reads as another process's: a "driven, idle" session of a check has `start: true`.
- Folders: a session whose folder is missing reads "Folder moved or deleted" on its row and has no message field. Folders under the script's `home` count as there without a stat (`Scripted.pretendFolder`, through `Sessions` `pretendFolder`), and `run.sh` makes the `/tmp/…` folders the tree's records name (`sandboxes.mjs`) for every suite but `chats`, which keeps its moved folder (`<state>/fx/Book club`) missing. `chats.mjs make` writes the run's folders under `<state>/fx/` and its `state.json`: three open chats and one closed, a past chat. The backend refuses a send to a folder that is gone, so `images.mjs` points its session's cwd at the claude dir.
- New chats: `run.sh` sets `PLUMIE_CHATS_DIR=<state>/Plumie` and `cdp.mjs` hands it to the page before each load, as the shell does, so a check's new chats make their dated folders there, never in `~/Plumie`. "Add a folder…" in a check: write the folder to `<state>/pick-folder` (the backend's dev fallback, [WKWebView and AppKit](WKWebView%20and%20AppKit.md#the-folder-picker)) before pressing it.
- Forks: a query with `resume` and `forkSession` gets a new id and a copy of the old transcript under the new cwd's project folder; a process that took only `shouldQuery: false` context still sends `system/init`.
- Background shells: `@TASKS@` in a fixture's records (an output file's folder) is replaced with the run's own tasks folder when the suite copies the tree (`rail.mjs`), so each run reads its own output files.
- Real processes: `detached`'s `bash` steps leave two `nohup` jobs running (`sleep 600`, and a shell over an awk loop writing a line a second to the run's state folder, at most 10 min), each from its own Bash call, 3 s apart (a start window is whole seconds). A shell loop of `sleep 1`s is missed at a load average over 100: the backend finds a job from a marked process seen in both of its `ps` listings, and no 1 s `sleep` lives across both. A third call is a test run whose double-forked `/bin/sleep 6` and `sh -c 'sleep 8'` re-parent to launchd while it runs and exit within the 30 s minimum life: the check watches every run the page shows, four times a second, and fails if one of them ever does. The jobs show only 30 s after their calls, so the first phase takes about 45 s. `run.sh` always runs its second phase after a backend restart, which stops one with x, x and SIGKILLs every process with the check's made-up session's mark and every pid it saw. It needs `ps -E` to show environments, which a sandboxed shell (the Bash tool's) doesn't ([macOS](macOS.md#quirk-a-shells-environment-is-hidden)); there it fails "the two `nohup` jobs reach the page". Each job's step writes its pid to `<state>/jobs.pids`, and `run.sh`'s teardown SIGKILLs those and their children, so a failed or cut-short run leaves no job behind.
- The script writes to the tree's transcripts as a CLI would, so `run.sh`, `dev.sh --script` and the backend tests run on a copy.

## Comparing with the prototype

`compare.sh` starts `dev.sh --script` on a temp state folder, builds `transcripts.js` and `menu.js` for a temp copy of `prototype/app.html` from the same fixtures (`build-proto-fixture.ts`: the backend's Transcripts, Publisher and Sessions on the scripted SDK in one process, one page viewing each conversation, and the page's `card.js`), and screenshots both at 1280 by 820 with reduced motion. States: waiting (question card), permission, plan, busy (subagent wave), diff, agent (subagent view). It never touches `prototype/transcripts.js`.

Expected differences, all deliberate:
- no "N open sessions" footer;
- no "Tab “…”" clause in the header (Plumie knows no terminal tabs);
- "… N earlier items not shown" and "diff cut at 400 lines" without "in this prototype", so a cut diff is a little narrower.

## Focus rule: chrome-headless-shell only

- Symptom: a check run activates a browser, shows it in the Dock and takes keyboard focus from the desktop.
- Cause: Google Chrome.app run with `--headless` still registers as a macOS app.
- Workaround: `chrome-bin.sh` picks `$CHROME`, else the newest Playwright `chrome-headless-shell` under the Playwright cache (`~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell` on macOS), a plain binary with no app bundle. Install it with `npx playwright install chromium-headless-shell`. With neither, `chrome-bin.sh` exits 1 with that hint and `chrome.sh` and `compare.sh` stop; there is no fallback to a browser app. `chrome.sh` passes no `--headless` flag: the shell is headless already. A rename of Playwright's cache layout breaks the lookup: it then fails with the hint.
- Never launch Google Chrome.app, Chrome for Testing.app or `build/Plumie.app` from a check, and use no osascript, UI scripting or screencapture.
- Code: `app/web/dev/chrome-bin.sh`, `cdp/chrome.sh`.

## Browser quirks the harness handles

### Quirk: first key after a load is dropped

- Symptom: the first key a check sends after navigation has no effect.
- Cause: headless Chrome can drop the first key event after a load. Cause unknown beyond that.
- Workaround: before the first key on each document, `c.key()` sends no-op Shift keys (up to 20, with `Page.bringToFront`) until a capture-phase `keydown` listener fires (`__plumieKeys`). Checks need no workaround of their own.
- Code: `cdp.mjs` `raw`, `prime` and `key`.

### Quirk: hidden or unfocused pages get no frames

- Symptom: animations and `requestAnimationFrame` stall; each CDP mouse event waits about 5 s.
- Cause: a page that reports hidden or unfocused (display asleep, a settings tab the browser opens itself, a background tab) gets no animation frames.
- Workaround: `Emulation.setFocusEmulationEnabled {enabled: true}` and `Page.bringToFront` at connect, before each load and before sampling frames; the ready signal requires `visibilityState === 'visible'` and `document.hasFocus()`. `chrome.sh` also passes `--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding`.
- Code: `cdp.mjs` `connect` and `load`; `chrome.sh`; `tween.mjs`.

### Quirk: a covered tab stays visible

- Symptom: a check that needs the window hidden (as when the app is behind another) never sees `visibilitychange`.
- Cause: chrome-headless-shell keeps a tab visible under another one in front.
- Workaround: the check overrides `document.visibilityState` and `document.hidden` and dispatches `visibilitychange` itself, as WKWebView does when the window is hidden.
- Code: `scroll.mjs`.

### Quirk: Enter on a focused control needs its text

- Symptom: Enter sent to a focused `<summary>` or `<button>` does nothing.
- Cause: Chrome acts on Enter there only when the key event carries `text: '\r'`; the key table's `enter` sends none.
- Workaround: `helpers.mjs` `enterKey` sends it with the text.
- Code: `helpers.mjs` `enterKey`; `chats.mjs`, `images.mjs`, `made.mjs`, `rail.mjs`.

### Injected scripts are outside the page's CSP

A script added with `Page.addScriptToEvaluateOnNewDocument` is not subject to the page's CSP and runs before the page's own scripts. The harness wraps `WebSocket` there to count socket messages by type (`__plumieSeen`): a listener added in the constructor runs before the `onmessage` the page sets later. `csp.mjs` relies on the same fact to plant a handler and check the page blocks its own inline copy. Code: `cdp.mjs` `SEEN`; `csp.mjs`.

### Web-font swap

- Symptom: a block moves about 52 px between a measurement and a click.
- Cause: a font face loads only when text first needs it, and text set before it arrives rewraps when it does. The bundled faces (`app/web/fonts`, `app.css` `@font-face`, `font-display: block`) are local, so this is rare, but a weight first used by a later render still loads then.
- Workaround: checks that measure position wait for `document.fonts.ready`. `csp.mjs` checks that both families load from the bundle and nothing comes from another host.
- Code: `earlier.mjs` (the `document.fonts.ready` wait).

### Device scale

Suites that read borders run at `deviceScaleFactor: 2`: Chrome snaps a 2.5px border to 2px at 1x, and WebKit at 2x draws 2.5px. Such a check reads the CSS source for the width. A smooth scroll at 2x can rest up to 1 px short of the rounded end, and the dock's height is fractional (111.17 px), so end checks allow 1 px. Code: `queued.mjs`.

### A shell view is a terminal

- A shell view's output is drawn by xterm.js (term.js), not as text in the DOM: read it with `__plumie.term().lines`, not `.bg-run .out`. Its DOM renderer puts each row in a `.xterm-rows` span with its colour as a computed style, which is how `bang` checks the palette.
- A key to the program: focus it with `i` (`term().focused`), then `c.key()` or `Input.insertText`; it goes out as `termInput`, which `spy()`/`sent('termInput')` show. Ctrl-C is `c.key('c', { code: 'KeyC', vk: 67, ctrl: true })`. Enter goes as `"\r"`.
- A resize: `Emulation.setDeviceMetricsOverride` shrinks the page; the terminal refits and the pty gets SIGWINCH (`bang` reads `stty size` from a WINCH trap). Clear the override after.
- Each wheel event scrolls the terminal about a line, and ten dispatched at once take about one frame's ack each, so a check scrolls with few, larger steps (`rail.mjs`).
- `bang` covers the terminal: a `read` prompt gets typed keys and Backspace, Esc in the focused terminal reaches the program as ESC (a raw one-byte read; there are no keyboard modes), Ctrl-C interrupts, resizing changes `stty size`, red drawn in the light and dark palettes (the theme switch). `rail` reads Claude's shells and monitors there, the wheel and "Show earlier output" on its scrollback.
- macOS `od` pads its columns with spaces and GNU `od` doesn't, so `bang` matches both.

### Memory over a long run

The `memory` suite drives a day in about a minute: 6 sessions of 1,200 items (Bash results, tables, code, a 2560 x 1640 screenshot every 40 items, 60 background shells of 1,500 output lines each, a 300-item subagent), 10 cycles over all 6. A visit opens the session from the sidebar (two earlier pages the first time), its subagent and back, another shell's terminal from Past each cycle and back, a 4,000-line "Show all" result (injected `toolOutput`), ⌘F, and leaves it mid-way; the next visit must land on the same block within 1 px with one range ever shown.

- Measure after a forced GC: `HeapProfiler.collectGarbage` three times, then `Runtime.getHeapUsage` `usedSize` and `Memory.getDOMCounters`. `performance.memory` is coarse (bucketed) and includes garbage.
- The JS heap is not the process. The renderer's resident memory is read with `ps -o rss` of the browser's `--type=renderer` children (the browser is the one listening on `PLUMIE_CHROME_PORT`, found with `lsof -ti tcp:<port>`), looked up again at each cycle since a navigation can start a new renderer. The suite prints the renderer RSS of every cycle on one line, or "not read" with the first `lsof` or `ps` error; it does not assert it. `PLUMIE_MEMORY_DUMP=1` prints Chrome's memory-infra dump by allocator (`Tracing.requestMemoryDump` with `disabled-by-default-memory-infra`), which is what shows decoded images: `cc/image_memory`. `PLUMIE_MEMORY_LOG=1` prints each cycle.
- `blink_gc` keeps the pages its sweeps freed (its `allocated_objects` was 24 MB of 170 MB), so the renderer's RSS wanders by 100 MB between cycles with the DOM the same size: the check bounds the JS heap, the nodes and the listeners, not RSS.

Measured in chrome-headless-shell on a Mac, JS heap after GC, cycle 2 then cycle 10, and the renderer's RSS at cycle 10:

| | heap, cycle 2 | heap, cycle 10 | renderer RSS, cycle 10 | listeners |
|---|---|---|---|---|
| every session's items, each shell's output and stream, whole results kept; the last terminal left mounted; full-size thumbnails | 20.0 MB | 63.8 MB (+5.5 MB a cycle) | 683 MB, 322 MB of it decoded images | 117 |
| the view on screen only, scaled thumbnails ([WKWebView and AppKit](WKWebView%20and%20AppKit.md#quirk-the-web-views-memory-grows-with-what-it-has-shown)) | 8.2 MB | 8.5 MB | 508 MB, no decoded image over 2 MB | 82 |

The check: under 16 MB at every cycle, cycle 10 within 10 % of cycle 2, nodes within 5 %, listeners not more, Past drawing 50 of 61 lines, and no session but the one in view holding items.

## Writing a check

- `connect()` from `cdp.mjs` needs `PLUMIE_CHROME_PORT`, which `run.sh` sets. Each check times out at its suite's limit (`PLUMIE_CDP_CHECK_S`).
- `await c.load(url, extra)` navigates and waits for ready: the first `hello`, the sidebar rendered, the message box, the current view's first `items`, no UI restore in flight, the window visible and focused, plus `extra`. The page's half is `__plumie.ready()`; on a timeout the failure prints `__plumie.readiness()`. Do not navigate and sleep.
- A check reads the page through the test API below and the DOM only, never through page globals.
- `c.ev(expr)` returns the expression's value and throws on a page exception (a `PageError` naming the expression). A throw anywhere ends the check with `FAIL the check threw: …` after the checks counted so far, and exit 1.
- `c.check(name, ok)` passes only when `ok === true`. A truthy string, number or object fails, with what it got. Compare explicitly or use `!!`.
- `c.print()` prints `N/M pass` and the failures and sets exit code 1 on a failure. A check that recorded nothing prints `FAIL no checks ran`. Never `process.exit(0)` after it: a suite that must exit at once (handles left open) ends with `process.exit()`, which keeps that code, so a suite run alone (`node <suite>.mjs <url> …`) exits non-zero on a failure as under `run.sh`.
- A count of sent frames is taken from just before the action it checks (`sent(...).length` before and after), not from an earlier `spy()`: another frame of the same type sent in between would change it.
- Wait with `c.until(expr, ms)` (default 5000; `until` in `helpers.mjs`), never a fixed sleep, and never assert a duration (above, "No wall-clock assertions in `--page`"). It polls until the value is `=== true`; a throw counts as not yet, and a throw on the last try is rethrown. A suite has no `until` of its own.
- `helpers.mjs` holds the shared pieces: `until`, `sleep`, `PageError`, `keyTable(c.key)` (letters, Shift letters, `esc`, `enter`, `tab`, `space`, `backspace`, `slash`, arrows, `next`/`prev` for Cmd-Shift-]/[, `cmdF`), `enterKey`, `shot(c, file, clip)`, `clickOn(c, sel)` (a real press and release that lands: when a redraw between the measure, the press and the release sent the click elsewhere, it is sent again, at most 3 times; false when no element matches or all 3 missed, so a check that tests it fails at the click), `keepShot(file)`, `exited(pid)`, `CLOCK` (above), the test API wrappers `page(c)`, `spySent(c)` and `inject(c, msg)`, `serverSend(url, ...msgs)` (frames to the backend from a socket of its own, for state the page must find at load, such as a group made with `newGroup` and `moveSession`), and the record builders `line`, `fresh` and `records(cwd, ts)` with `rec`, `you`, `said` and `tool`. It imports nothing from `cdp.mjs`, so `make` modes use it without a browser.
- A socket of the check's own (`serverSend`, `scroll.mjs`) imports `ws` from `app/backend/node_modules/ws/wrapper.mjs`, sends an `Origin` header equal to the page's origin and a first `auth` frame with the URL's token ([Daemon files](Daemon%20files.md#connection-checks)).
- When two page actions must both happen before a server reply, do them in one `ev`.
- A large stdin pipe to a child `node` can read `EAGAIN` while the child is still loading `sdk.ts`, so a suite hands a big message to a child through a temp file (`images.mjs`).
- Times on the page follow the locale and the clock setting ("2:14 PM" or "14:14"), so checks match both (`(?: [AP]M)?`).
- A new suite goes in `SUITES` and the header list in `run.sh`; a fixture it writes goes through the `make` branch there.

## Test API: `window.__plumie`

`app/web/js/test-api.js` defines it, an ES module that `main.js` installs before it connects. Page modules may change freely behind it. A getter returns a copy (`structuredClone`), so a check cannot change the page through it. Write `__plumie.cur()` inside a page expression; `page(c).cur()` from the suite.

| Member | Returns |
|---|---|
| `ready()` | `true` once the first `hello` is applied, the sidebar has a row, the message box exists, the current view is mounted and no UI restore is in flight |
| `readiness()` | the parts of `ready()`: `{connected, uiLoaded, restoring, rows, box, current, mounted}` |
| `current()` | the shown session's id, or null |
| `view()` | the subagent id shown, null for the main conversation |
| `mode()` | `"normal"` or `"insert"` |
| `mounted()` | `"<sid>\|<agent>"` of the view on screen, or null |
| `restoring()` | `true` while a restored view still waits for its items |
| `cur()` | the shown session: `{id, title, state, items, total, agents, background, outbox, …}`; `state` is the backend's (`session-state.ts` `sessionState`: `status`, `since`, `detail`, `light`, `tone`, `word`, `mark`, `stopped`, `needsYou`, `review`, `driven`) |
| `data()` | every session, in the server's order (only the viewed one holds items) |
| `pending(sid)` | that session's requests (question, permission, plan), oldest first |
| `layout()` | the sidebar's groups as the backend sent them, closed sessions' ids included |
| `acting()` | actions sent and not acked yet; 0 once every intent's result (its `layout` frame comes first) is in |
| `spy()` | starts recording, dropping what an earlier `spy()` recorded |
| `sent(...types)` | frames the page sent since `spy()`, of those types (all with none) |
| `received(...types)` | frames from the server since `spy()`, before the page applied them |
| `inject(msg)` | hands `msg` to the page's message handler, as if the server sent it, past the schema check and the version check of `connection.js`, and draws it before it returns |
| `deliver(msg)` | the same, drawn with the next render pass, as a socket frame is (at most one pass per animation frame, `main.js` `render`) |
| `settled()` | a promise that resolves once no render pass waits to draw |
| `passes()` | how many render passes drew something since the page loaded |
| `anchor()` | the log's scroll anchor: `{id, off}` (an item block's key and the pixels into it); at the end `{bottom: true, id, off}` with the last block on screen; `{bottom: true}` alone with no block |
| `from(sid, agent)` | the oldest item id that view had loaded (sent with `view`), or null |
| `attachments()` | the message box's pasted images: `{id, n, mediaType, url, data}`, `data` null until read |
| `prompt()` | the prompt above the box: `"interrupt"` (Esc), `"background"` (b), `"close"` (x) or null |
| `card(sid)` | the cursor and picks of that session's card (`{qi, oi, picks, own, notes, target, …}`; the shown session without `sid`), or null |
| `cards()` | every card's state, keyed `"<sid>:<request id>"` |
| `preview()` | the file preview: `{shown, path}` |
| `find()` | the transcript's find bar (find.js): `{shown, q, at, total, count, hits, waiting}`, `count` the text it shows ("3 of 12", "No matches") |
| `term()` | a shell view's terminal (term.js): `{id, writable, cols, rows, focused, lines, top, atTop, atEnd}`, `lines` its scrollback and screen as text (wrapped rows joined, trailing spaces and empty lines off), `top` the first line on screen; null with no terminal |
| `pastChats()` | Past chats (past-chats.js): `{shown, filter, totals, rows: [{id, title}]}` |
| `folderList()` | the folder list over the box (folder-list.js): `{shown, sid, mode, error, rows: [{path, name, parent, gone}], added}`, `mode` "choose" or "continue", `added` the stored list |
| `head()` | the header's page state (chat-head.js): `{renaming, groupList}` |
| `row(sid)` | a sidebar row's words in Plumie's terms (sidebar.js `rowState`): `{word, mark, tone}`, or null |
| `mcp()` | the MCP panel: `{shown, sid, servers, error, note, sel, action}` |
| `rules()` | the rules card (`rules.js`): `{open, sid, list, row, key, oi, sel, edit, n, done, sending, frame}`, `frame` the shown session's folder's `harness` frame or null |
| `marks()` | every mark kind in the marks table |
| `mark(kind, size)` | a mark's markup, `size` in px |
| `render(...parts)` | re-renders `"side"`, `"conv"`, `"header"`, `"log"`, `"card"` or `"rail"`, as a server message does |
| `redraw()` | re-renders the transcript with every block replaced |
| `mdCache(reset)` | the markdown cache (`md.js`): entries, bytes held, hits and misses since the last reset; `reset` zeroes the counts. `memory.mjs` and `bigchat.mjs` print it over one render |
| `resetTweens()` | the sidebar forgets its sub-line tweens, so the next render is a fresh one |

- Nothing is recorded until `spy()`; in use the API costs a null check per frame. While spying, `connection.js` hands each frame to `tap.sent` in `send` and to `tap.got` before the schema check, so `received("ack")` holds the acks. An action is recorded with its `id` (`connection.js` `act`); one refused while the socket is down is not sent, so not recorded.
- No suite reads a page global. State goes in by `inject` (a server message) or `serverSend` (stored before a load), actions by the DOM: a click, a key, a `pagehide` event (`ui-state.js` flushes the UI state on it).
- Switch views the way a user does: click `#conv [data-agent="<id>"]` for a subagent, `#conv [data-back]` for the main conversation, a `#groups .row` for a session.
- Open things as a user does: `#past-chats` for Past chats, `#new` for New chat, `#theme` for the theme (Alt-click follows the system), a clicked `a[data-path]` for the file preview and a clicked `.thumb[data-full-src]` for the image viewer. Both are document-level click handlers (`transcript.js`, `images.js`), so a link or thumbnail the check adds works too.
- The protocol has no message that drops a background entry or a subagent. `tween` and `motion` inject a `session` message with the shorter list: `inject` skips the schema check, and `applySession` copies every field it gets (`state.js`).

## Page unit tests

`app/web/test/*.test.js` run the page modules' pure parts in Node: `format.test.js` (escaping, durations, clocks, the model label), `md.test.js` (markdown, answer text), `escape.test.js` (every HTML builder with hostile text), `preview.test.js` (find offsets), `transcript.test.js` (block signatures, how a turn ends), `log-golden.test.js` (the log's blocks for every fixture conversation), `no-scrollbar.test.js` (no style sheet gives the sidebar a scrollbar of its own), `connection.test.js` (a daemon of another protocol version, with stand-ins for the socket and the page globals), `contrast.test.js` (dark mode text keeps 4.5:1). `app/check.sh` runs them in its `web` line.
- `log-golden.test.js` builds `itemsHTML`'s `[key, html]` blocks, idle and with a turn running, from the backend's item goldens (`app/backend/test/golden/items/`), and compares them with `app/web/test/golden/log/`. It builds them in a child Node with `TZ=UTC`, an `en_GB` locale, `PLUMIE_CLOCK24` on and `Date.now` fixed, because the blocks print times through `Intl` and the machine's clock. `PLUMIE_GOLDEN=update` rewrites them; read the diff. A change to what the backend reads changes both goldens.
- `format.js` and `md.js` touch no browser global and import directly. A module that adds listeners or reads `#conv` when it loads needs `import "./stub-dom.js"` first: inert stand-ins of `document`, `window`, `location` (`?token=t`) and the rest. Static imports run in order, so the stub comes before the modules.
- `stub-dom.js` also stands in for `matchMedia` and `localStorage` (`theme-switch.js` reads both on load). `build-proto-fixture.ts` imports `card.js` the same way, with dynamic imports after the backend's modules have loaded, so those see no `window`.
- `dev/check-web.mjs` (the `web` line) also fails on an import cycle between page modules and on a module other than `test-api.js` that writes `window`. A module that would need one the other way gets a hook that `main.js` wires (`ui-state.js` `useLog`, `useBox`, `useCards`; `sidebar.js` `onPick`; `theme-switch.js` `onThemeChange`; `tween.js` `onGraceEnd`).

## Node

### Quirk: `node --test` takes no folder

- Symptom: `node --test test/` fails in Node 22.13.
- Cause: Node 22.13's test runner takes files or globs, not a directory.
- Workaround: pass a glob: `node --experimental-strip-types --disable-warning=ExperimentalWarning --test test/*.test.ts`.
- Code: `app/check.sh` (the backend and web parts), `app/backend/package.json` `test`.

### Quirk: `vm.SourceTextModule` needs a flag

- Symptom: the `web` part takes about 8 s instead of well under one.
- Cause: `vm.SourceTextModule`, which parses a module without running it, exists only with `--experimental-vm-modules`.
- Workaround: `check.sh` runs `check-web.mjs` with the flag; without it the script falls back to `node --check` per file.
- Code: `app/web/dev/check-web.mjs` (the `vm.SourceTextModule` branch); `app/check.sh`.

### Quirk: `crc32` needs Node 22.2

- Symptom: `images.mjs make` fails with `crc32` not a function.
- Cause: `crc32` from `node:zlib` first shipped in Node 22.2.
- Workaround: none needed: the floor is Node 22.13. It builds the PNG fixtures.
- Code: `images.mjs` (its import), `helpers.mjs`.

## Backend tests

- `daemon.test.ts` spawns the real `main.ts` with `--experimental-strip-types`. The restart test leaves a detached successor that the test must kill.
- Every daemon a test starts runs on a state folder passed through `own()` (`daemon-harness.ts`; `startDaemon` does it): when the test file ends, is signalled or exits, whatever still names one is SIGKILLed, so a daemon left by a check that failed before its own stop never keeps `check.sh` waiting.
- No wall-clock assertion here either: on a loaded machine (a load average of 10 to 28) timers fire late with no bug. Code that times itself (an idle end, a debounce, a spacing) runs on a fake clock: `fakeClock(t)` and `advance(t, ms)` in `test/support/fake-query.ts` (node:test's mock timers for `setTimeout` and `Date`, enabled before the code under test is built). A fake process's exit waits on a gate the test opens (`FakeCall.exit`, with `inputClosed` to wait on), not on a delay. A cost is CPU time (`process.cpuUsage`), not elapsed time: the 50 MB first read in `tail.test.ts`.
- A wait on a process start (a daemon's `daemon.json`, a new daemon after a handover) is guarded by `START_MS` (`daemon-harness.ts`, 120 s): a start can pass 20 s at a load average of 28. Tests that hand over pass `--successor-ms` with it, so the old daemon doesn't give up on a slow new one; and they await the new `daemon.json` before the old daemon's exit, which never comes when the handover failed.
- A test waits on what it needs, not a sleep: a file read the code starts and doesn't await, a shell's fork (`resources.test.ts` tells the shell when to fork through its stdin). A probe that answers `null` (`ps` or `taskpolicy` past its 2 s: unknown) is asked again, as the code does on its next walk.
- The contract tests run a real daemon through `test/daemon-harness.ts` (`startDaemon`, `shellDaemon`, `connectPage`, `api`, `fixtureCopy`, `backendCopy`, `watchDaemonJson`): `protocol-golden.test.ts` (the server's frames on the fixture tree against `test/golden/*.json`; `PLUMIE_GOLDEN=update` rewrites them, then read the diff), `router.test.ts` (page frames and what they change), `shell-contract.test.ts` (what `DaemonFiles.swift`, `Backend.swift` and `AppDelegate.swift` decode, a handover's `daemon.json` too) and `handover.test.ts`.
- `handover.test.ts` runs on a copy of `app/backend` (`backendCopy`) whose `main.ts` each case replaces, and takes under 5 s: the test-only flags `--update-read-ms` and `--successor-ms` cut the 10 s code reading and the 20 s successor wait. Its three cases run concurrently.
- The handover test makes work start on cue with `send` frames: it shortens its copy of the script so a message that starts a turn is worked on for 400 ms (`sdk-script.json` `onSend`, 3 s in the fixture).
- `server.test.ts` pauses `ws`'s private `_socket` to stand for a page that doesn't read; a `ws` release that renames the field breaks that test only.
- `items-golden.test.ts` reads every conversation of every fixture tree (`test/fixtures/claude*`) through `Tailer`, `SubagentWatcher` and `Transcript`, as `transcripts.ts` does, and compares its items, helpers and background work with `test/golden/items/<tree>/<session>.json`, byte for byte. `PLUMIE_GOLDEN=update` rewrites them; read the diff.

### Budgets

`test/budgets.test.ts` measures the backend's performance and memory figures, one line each: `budget <name>: <value> <unit> (bound <b> <unit>, load <l>)`. A figure above its bound fails. They are the one place a backend test asserts on time, so they are off by default and run on their own: `PLUMIE_BUDGETS=1 app/check.sh` runs them after the fast parts, alone, and prints a `budgets` line with each budget under it (about 10 s at a load average of 7). Read a figure with the load it prints.

| Budget | What it measures | Bound |
|---|---|---:|
| 50 MB parse | a generated 50 MB transcript through `Tailer` and `Transcript`, the faster of two reads | 2,000 ms |
| heap per 55 MB session | the live heap one 55 MB conversation holds after a read | 60 MB |
| state.json write | the median of 20 writes with 500 chats and 10 drafts (a 0.34 MB file, written compact) | 10 ms |
| map entries after 200 chats | the per-chat maps of `Sessions`, `Transcripts`, `Publisher` and the page's state, after 200 chats opened and closed | 0 |
| flush on 140 helpers | the median flush of a session with 140 helpers when its main file grows by one message | 3 ms |
| fs calls per second, 20 chats | the file-system calls of `Transcripts`' polls with 20 open chats of 2 helpers each, at one poll a second (`fs` wrapped) | 168 |
| daemon start to ready | the scripted daemon on the fixture tree, spawn to `daemon.json`, the faster of two | 20,000 ms |
| ack gap during a 55 MB open | the longest answer to a request sent every 10 ms, and a message's ack in another chat with its reply streaming and its result arriving, while a 55 MB transcript is read | 500 ms |
| stream bytes for a 20 kB reply | the `stream` frames' bytes for a reply of 200 deltas 10 ms apart | 800 kB |

- The generated transcripts are `test/support/big-transcript.ts`: invented, repeatable text in the fixtures' record shapes.
- The bounds and the values measured when each was set are in `BOUNDS` at the top of the test. A change that improves a figure lowers its bound there.
- `map entries after 200 chats` is 0: an Open list row leaves when its chat opens, and the rows kept are at most four lists' worth (`sessions.ts` `RECENT_KEPT`), so the run leaves none.
- `stream bytes` depends on timing: each `stream` frame carries the whole reply so far, so the bytes grow with the number of frames as well as the length.
- What they do not cover: the writer's (its maps are pruned on close: `writer.test.ts` "closed"), the assessor's and the process table's maps and timers; file-system calls outside `Transcripts` (pid files, the code hash); the real Claude Code CLI's `listSessions` (the scripted SDK reads the fixture tree).

### Tests never carry a session's mark

- Symptom: process trees a test started, stopped (state T) and adopted by launchd, showed as detached runs of a real chat, because the test ran inside one of that chat's agents and inherited its session mark.
- Cause: a process started from a session's Claude Code inherits its mark ([macOS](macOS.md#processes-by-an-environment-variable)), and a test's leftovers then belong to that chat.
- Workaround: `app/check.sh`, `cdp/run.sh` and `npm test` in `app/backend` unset `PLUMIE_SESSION`; `npm test`, as `check.sh` does, runs the type check, tags the run and keeps a ledger for the leak guard after the suite, and `test/support/procs.ts` deletes `PLUMIE_SESSION` on import. Every test that starts a process tree owns it there (`own`, by pid and start) and ends it in a `finally` and its file's `after`: SIGCONT, then SIGKILL, to the owned processes and what runs under them. `check.sh` tags the run (`PLUMIE_TEST_RUN=<its pid>`) and lists owned processes in a ledger (`PLUMIE_TEST_LEDGER`); the guard `test/end/leaks.test.ts` runs after the suite, finds any still alive by either, ends them and fails. Inside the Bash tool's sandbox `ps -E` shows no environment, so there only the ledger counts.
- Code: `app/check.sh`; `app/web/dev/cdp/run.sh`; `app/backend/package.json` `test`; `test/support/procs.ts`; `test/end/leaks.test.ts`.

## Date-relative fixtures

Status depends on age: `STALE_MS` 15 min, `QUIET_MS` 30 min, `ASK_STALE_MS` 12 h (`status.ts` constants). A fixture record with a fixed date flips status once it ages past a threshold.
- Date such records at run time, or touch the fixture file's mtime.
- A page check that reads an age ("for 16 min") takes the minutes from the script's clock, not a fixed range: `states` reads the row's own timestamp (`data-age`), checks it against the backend's start (the state folder's `pid` file time) and the step's `ago`, and the words against the time since.
- `status.test.ts` sets a tracked fixture file's mtime to now (`fs.utimesSync` in the "badge: …" case) and dates an appended answer at run time.

## Real data

Fixtures, storyboards and captured menus hold invented data only. Never copy from `~/.claude/projects` or `~/.claude/sessions`, never read `~/.claude/sessions/*.key`, and never commit `prototype/transcripts.js` or `spike/logs/`.
