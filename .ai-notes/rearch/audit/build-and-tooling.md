# Audit: build-and-tooling

Commit 753aadc, branch rearch/2026-12-21. Nothing was run (read-only). Note: the inventory header says 44 rows for this aspect; its footer says 43 files, 3319 lines. All 43 file rows were read.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| .github/workflows/check.yml | 128 | yes |
| .gitignore | 25 | yes |
| app/backend/package.json | 18 | yes |
| app/backend/perf/bang-turn.mjs | 86 | yes |
| app/backend/perf/crons.mjs | 96 | yes |
| app/backend/perf/fork-cwd.mjs | 67 | yes |
| app/backend/perf/helper-gap.mjs | 100 | yes |
| app/backend/perf/peer-wake.mjs | 116 | yes |
| app/backend/perf/permission-mode.mjs | 104 | yes |
| app/backend/perf/processes.mjs | 93 | yes |
| app/backend/perf/recovered-report.mjs | 54 | yes |
| app/backend/perf/transcripts.mjs | 159 | yes |
| app/backend/test/fixtures/harness/.claude-plugin/plugin.json | 7 | yes |
| app/backend/test/fixtures/harness/build/agents/helper.md | 7 | yes |
| app/backend/test/fixtures/harness/instructions/global.md | 4 | yes |
| app/backend/test/fixtures/harness/skills/greet/SKILL.md | 6 | yes |
| app/backend/test/fixtures/harness/skills/kit-common/SKILL.md | 7 | yes |
| app/build.sh | 86 | yes |
| app/check.sh | 150 | yes |
| app/dev.sh | 45 | yes |
| app/harness/PIN | 2 | yes |
| app/harness/pin.sh | 51 | yes |
| app/shell/test/DaemonFilesTest.swift | 86 | yes |
| app/shell/test/golden/{badge,daemon-handover,daemon,ping,quit-check}.json | 5 x 1 | yes |
| app/web/dev/build-proto-fixture.ts | 79 | yes |
| app/web/dev/cdp/backend.sh | 19 | yes |
| app/web/dev/cdp/cdp.mjs | 148 | yes |
| app/web/dev/cdp/chrome.sh | 25 | yes |
| app/web/dev/cdp/harness.mjs | 221 | yes (long lines cut at 170-200 cols in the view) |
| app/web/dev/cdp/helpers.mjs | 225 | yes (same) |
| app/web/dev/cdp/run.sh | 298 | yes (header list and long lines cut at 220-260 cols) |
| app/web/dev/check-queue.pl | 129 | yes |
| app/web/dev/check-queue.sh | 24 | yes |
| app/web/dev/check-web.mjs | 82 | yes |
| app/web/dev/chrome-bin.sh | 14 | yes |
| app/web/dev/compare.sh | 48 | yes |
| app/web/dev/icon.mjs | 62 | yes |
| app/web/test/check-queue.test.js | 139 | yes |
| docs/Page checks.md | 304 | yes (long table rows cut at 330-400 cols) |

## Functional behavior
- F1: `app/check.sh` runs three parts at once (backend, shell, web), prints one pass/fail line each, exits nonzero on any failure. Evidence: check.sh:372-380. Status: active.
- F2: backend part: `node --test` on every `app/backend/test/*.test.ts` (TAP), then the leak guard `test/end/*.test.ts` (no process a test started is alive). Niced (+10) while a heavy page run holds the queue slot. Evidence: check.sh:306-325. Status: active.
- F3: shell part: `swiftc -typecheck` of `app/shell/*.swift`, then builds `DaemonFiles.swift` + `DaemonFilesTest.swift` into a binary and runs it on `shell/test/golden`. Skipped off macOS. Evidence: check.sh:328-351, DaemonFilesTest.swift:1-86. Status: active.
- F4: web part: `check-web.mjs` (each page script parses as index.html loads it; imports resolve; no import cycle; no `window`/`globalThis` write outside test-api.js; no orphan file in app/web/js), then `node --test app/web/test/*.test.js`. Evidence: check.sh:356-369, check-web.mjs:1-82. Status: active.
- F5: `--page` runs `run.sh all` (48 suites), `--changed` runs `run.sh changed` (suites a diff against `main` can break), `--times` adds seconds, `--queue` prints the queue, `--shell` runs only F3. Evidence: check.sh:271-277, 384-405. Status: active.
- F6: exit 75 (not a failure) when a newer run of the same branch cancels a heavy run. Evidence: check.sh:391-394, run.sh:150-151, check-queue.pl:82-98. Status: active.
- F7: `run.sh` runs one suite in its own headless Chrome (own profile, port 0) and its own backend (port 0, fresh state folder, scripted SDK over a copy of a fixture tree), tears both down on exit, Ctrl-C, timeout. Evidence: run.sh:180-240, chrome.sh, backend.sh. Status: active.
- F8: pool size: `all`/`changed` run one suite per idle core (top's second sample, min 2; `PLUMIE_CDP_JOBS` overrides); the SLOW list starts first. Evidence: run.sh:143-156, 173-178. Status: active.
- F9: per-suite time limit 180 s; detached, memory 600 s; bigchat, creds, find, harness, mcp, schedule, resources, bang, rail 360 s. A watchdog TERMs, a second one SIGKILLs 60 s later and sweeps processes naming the run's folders. Evidence: run.sh:128-134, 144-152, 226-232. Status: active.
- F10: `changedSuites` maps a diff to suites: suite file -> that suite; cdp helpers/scripts, page JS, backend code -> all; CSS/fonts/img/icon -> STYLE list (36 names) ; `app/harness/*` -> harness+menu; docs, shell, unit tests, backend tests -> none. Evidence: run.sh:78-108. Status: active.
- F11: Linux (CI) drops MACOS_ONLY suites `bang`, `detached` from `all`/`changed`, and backend tests `bang creds daemon-files daemon reap resources`. Evidence: run.sh:116-123, check.sh:298-312. Status: active.
- F12: machine-wide queue for heavy runs (6 or more suites): flock on `<tmp>/plumie-check-queue/lock`, arrival-ordered ticket files, one holder, a newer commit of the same branch cancels the holder (merge-base --is-ancestor) or replaces the waiting run. Pinned by `check-queue.test.js` (3 cases). Evidence: check-queue.pl, check-queue.sh, check-queue.test.js. Status: active.
- F13: `run.sh perf`: `stream`, `find`, `bigchat` with `PLUMIE_PERF=1`, one at a time, after a load line; budgets via a Chrome trace (`c.trace()`: main-thread RunTask sum and longest). Opt-in, never in `all`. Evidence: run.sh:211-222, cdp.mjs:113-146. Status: active.
- F14: `app/build.sh` builds `build/Plumie.app` with `swiftc -O`, lints Info.plist, makes the .icns from `app/web/icon`, writes `config.json` (node, backend, harness paths), checks it, then swaps the bundle. Harness: `app/.harness-live` checkout, else the pinned `app/harness/bundle`. Evidence: build.sh:14-86. Status: active.
- F15: `app/harness/pin.sh <agent-harness checkout> [commit]` exports a commit, runs `install.py --claude 0 --opencode 0`, copies plugin/skills/agents/global.md into `app/harness/bundle`, writes `PIN` (commit 98ba2d3, 2026-12-16). Evidence: pin.sh:1-51, PIN:1-2. Status: active.
- F16: `app/dev.sh [--script]` runs the backend on port 4727 (or `PLUMIE_DEV_PORT`), state `app/.dev-state`, `--app Plumie --no-parent`, prints the "Open in Chrome" URL. Evidence: dev.sh:1-45. Status: active.
- F17: `compare.sh` screenshots `prototype/app.html` and the port in 6 states. Evidence: compare.sh:1-48. Status: active; tied to the prototype (`prototype/app.html`, AGENTS.md "source of truth for the look"). `build-proto-fixture.ts` feeds it.
- F18: `icon.mjs` renders `icon.svg` to 7 icon PNGs and 2 favicons via chrome-headless-shell. Evidence: icon.mjs:1-62. Status: active, manual.
- F19: `perf/*.mjs` are SDK probes against the real Agent SDK (real haiku calls) that back facts in docs/Agent SDK.md; opt-in, outside check.sh. Two (`processes.mjs`, `transcripts.mjs`) measure RAM and timing against a real backend. Evidence: file headers. Status: experimental.
- F20: fixtures `app/backend/test/fixtures/harness/` are an invented plugin (2 skills, 1 agent, short rules) for `bundle.test.ts` and the `menu` suite (run.sh:213 passes it as `--harness`). Status: active.
- F21: `shell/test/golden/*.json` pin daemon.json, handover daemon.json, ping, badge, quit-check shapes; `shell-contract.test.ts` (backend) must agree (DaemonFilesTest.swift:3). Status: active.
- F22: harness.mjs is the suite `harness` (rules line and card, FR-HAR-05..07): 8 phases, a scripted assessment reply, no model call. helpers.mjs holds shared builders (key table, clickOn with retry, fake clock CLOCK, PNG maker, transcript record builders, `terminal`/`elsewhere` pid files). Status: active.

## External facts and quirks
- X1: Headless Chrome drops the first key after a load. Workaround: no-op Shift until a capture-phase keydown fires (up to 20). cdp.mjs:73-93. Source: code, docs/Page checks.md:159-164.
- X2: A page that reports hidden or unfocused gets no frames; each CDP mouse event waits ~5 s. Workaround: `Emulation.setFocusEmulationEnabled`, `Page.bringToFront`, ready needs visible + hasFocus, Chrome flags `--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding`. cdp.mjs:42-45, chrome.sh:32-35. Source: code.
- X3: Linux headless Chrome has no pointer (`hover: none`); `--blink-settings=primaryHoverType=2,...` fixes it. CDP `setEmulatedMedia` cannot set hover/pointer. chrome.sh:19-26. Source: code, doc.
- X4: Linux rounds glyph advances to whole pixels (332 vs 330.83 px); `--disable-font-subpixel-positioning` off macOS. chrome.sh:27-31. Source: code.
- X5: Ubuntu 24.04 AppArmor blocks unprivileged user namespaces; Chrome dies with "Trace/breakpoint trap". CI lifts it with `sysctl kernel.apparmor_restrict_unprivileged_userns=0`. check.yml:84-86. Source: code comment.
- X6: Ubuntu names `bat` as `batcat`; the file preview looks for `bat`. check.yml:87-91. Source: code.
- X7: `node --test test/` fails on a directory in Node 22.13; pass a glob. package.json:8, check.sh:314. Source: doc:286.
- X8: `getconf DARWIN_USER_TEMP_DIR` gives the queue folder, not `$TMPDIR` (a sandbox can redirect it). check-queue.pl:21-25. Source: code.
- X9: flock is freed by the kernel when the take process dies, so a dead holder never blocks. check-queue.pl:12-13, test case 2. Source: code, test.
- X10: macOS `top -l 2 -s 1` second sample reads idle cores; the load average still counts a run that ended. run.sh:166-170. Source: code. Linux has no `top -l`: every core.
- X11: Chrome headless-shell binary path: `<playwright cache>/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell`; macOS cache `~/Library/Caches/ms-playwright`, Linux `~/.cache/ms-playwright`. chrome-bin.sh:8-12. Source: code. Risk: Playwright layout rename breaks it (A3).
- X12: Google Chrome.app with `--headless` still registers as an app and takes focus; only chrome-headless-shell is allowed. chrome-bin.sh:1-6, doc:149-155. Source: code.
- X13: `crc32` from `node:zlib` needs Node 22.2+. helpers.mjs:4. Source: doc:225.
- X14: `vm.SourceTextModule` needs `--experimental-vm-modules`; without it check-web.mjs spawns `node --check` per file (8 s). check-web.mjs:168-181. Source: code.
- X15: BSD `script(1)` pty (bang, creds), `O_EXLOCK` for backend.lock (daemon, daemon-files), `ps` stopped state and launchd (reap), `footprint(1)`/`taskpolicy(8)` (resources), `ps -E` and lsof (detached) are macOS only. check.sh:298-305, run.sh:112-114. Source: code.
- X16: macOS minutes count 10x on GitHub Actions; the macos job is gated by paths-filter and `timeout-minutes: 15`. check.yml:3-5, doc:97. Source: code, doc. Runner `macos-26` for the macOS 26 SDK; `unverified` whether the label exists for the plan: check a run in the Actions tab.
- X17: A scripted background `nohup` loop of `sleep 1` was missed at load > 100; awk loop is used instead. doc:137. Source: doc (suite file not in my scope).
- X18: Agent SDK facts the perf probes pin (permission mode switching, peer wake, cron Stop hook `session_crons`, `shouldQuery:false`, `client_composed`, fork in another cwd). Source: perf/*.mjs headers; the findings live in docs/Agent SDK.md (not read here).

## Doc and code inconsistencies
- D1: docs/Page checks.md:19 says `SYNOPIA_CDP_THEME=dark`; cdp.mjs:50-52 and run.sh:63 read `PLUMIE_CDP_THEME`.
- D2: doc:202, 216 say `SYNOPIA_CHROME_PORT` and `SYNOPIA_MEMORY_DUMP`; cdp.mjs:17 and run.sh:229-230 use `PLUMIE_CHROME_PORT`. `PLUMIE_MEMORY_DUMP` in memory.mjs unverified (not my file; grep to settle).
- D3: doc:175 says the harness counts frames in `__synSeen`; code does (cdp.mjs:9). Matches, but doc:192, 228-230, 217 call the test API `__synopia`; cdp.mjs:14 and helpers.mjs:58-62 use `__plumie`. AGENTS.md also says `window.__synopia`. Stale doc.
- D4: doc:11 says `run.sh all` is 47 suites; SUITES (run.sh:70) has 48 and 48 `.mjs` suite files exist. Doc:15 example says "45/45".
- D5: doc:286 says "Code: `check.sh` 16-17, `backend/package.json` 8"; the lines are now check.sh:314-317 and package.json:8. Doc:164, 171, 182 also cite cdp.mjs 67-87, 42-45, earlier.mjs 57-59 by line; cdp.mjs moved (raw/prime/key at 75-93). Line references rot.
- D6: doc:3 "How Synopia's automated checks run"; doc:21 `/tmp/synopia-compare/shots/`; compare.sh:4 defaults to `/tmp/plumie-compare`. Doc:154 names `build/Synopia.app`; build.sh builds `build/Plumie.app`.
- D7: doc:125-126 lists the `mcp` row of the script table twice (duplicate).
- D8: doc:142 says compare.sh starts `dev.sh --script`; true. Doc:144-147 "Expected differences" cite Synopia's prototype ("no Tab clause"): unverified against current page; run `compare.sh` to settle.
- D9: doc:9 says check.sh runs "the three at once"; true (check.sh:372-374). Doc:10 "four pass lines": backend, shell, web, page; true.
- D10: AGENTS.md lists `same-backend.sh <synopia repo>` and `<plumie repo>` (two lines, one a copy of the other); same-backend.sh:2 says "this repo and another (Synopia and Plumie)". check.sh:28 says the tests are "Synopia's own code".
- D11: check.sh header (check.sh:1-3) says "check of the page scripts (classic and modules)"; true.
- D12: perf/ scripts are named "perf" but 7 of 9 are SDK behaviour probes; the doc's "Performance budgets" section (doc:76-93) concerns `run.sh perf`, not `app/backend/perf/`. Only `processes.mjs` and `transcripts.mjs` measure RAM and time.
- D13: peer-wake.mjs and permission-mode.mjs use `/tmp/plumie-*` and say `-private-tmp-plumie-*`; the other 6 use `/tmp/synopia-*` (see Synopia list). Half-renamed.
- D14: check-queue.sh:1-2 says "bash 3.2"; `$BASH_SOURCE` and `local` are fine in 3.2. No conflict.
- D15: harness.mjs:2 "R3.17, R5.17, FR-HAR-05 to -07" and `prototype/storyboards/conflict-card-storyboard.html` (unverified: file exists? check with `ls prototype/storyboards`).

## Assumptions to revalidate
- A1: Perl at `/usr/bin/perl` with Fcntl, Time::HiRes, POSIX, File::Path (check-queue.pl:15-19). Breaks the queue if absent; present on macOS and ubuntu.
- A2: Machine is a Mac with `sysctl`, `top -l`, `getconf DARWIN_USER_TEMP_DIR`, `sips`, `iconutil`, `plutil`, `swiftc`, `asdf` or `node` on PATH (build.sh:22, 56-60, 75-77). No Linux build path; `build.sh` is macOS only.
- A3: Playwright cache layout `chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell` (chrome-bin.sh:11). CI installs `playwright@1.65.2` pinned (check.yml:23), local installs use `npx playwright install` unpinned: a version split.
- A4: `/usr/bin/python3` with `install.py` of agent-harness (pin.sh:31). Apple's system Python is missing without Xcode CLT.
- A5: CI repo is private with 2,000 free minutes (doc:97). If the repo goes public (AGENTS.md says "The repo is public (github.com/neaf/synopia)"; doc says private), the premise changes. AGENTS.md and doc:97 disagree: check which is true.
- A6: Fixed ports and folders: `dev.sh` port 4727, `compare.sh` 4728; made-up sessions use fixed `/tmp/plumie-<suite>` folders (doc:43) and `/tmp/plumie-harness-check` (harness.mjs:22). Two clones running the same suite collide (doc says handled for most).
- A7: `app/.harness-live` first line holds a path or `~` (build.sh:34-37). Not checked at runtime beyond directory existence.
- A8: Suite count in CI Linux job is measured on a runner of unknown core count; timeout-minutes 40 for the page run (check.yml:64). `unverified`: run time on ubuntu-latest; read a recent Actions run.
- A9: `DaemonFilesTest.swift` expects daemon.json fields `pid, port, procStart, token(64), version "0.1.0"`; the goldens are frozen at `version 0.1.0`, `v 1`. Breaks silently if the backend version bumps and the test reads it (it asserts `0.1.0`, DaemonFilesTest.swift:42): a backend version bump needs the golden change.
- A10: `worktrees` : check-queue treats the repo by `rev-parse --show-toplevel` and branch by `symbolic-ref`; a detached HEAD never supersedes (check-queue.pl:82).

## Bugs
- B1 [medium]: `app/backend/package.json:8` `npm test` runs `env -u SYNOPIA_SESSION`, but check.sh:30 also unsets `PLUMIE_SESSION`. Running `npm test` inside a Plumie session leaves `PLUMIE_SESSION` set, so tests' processes carry the session's mark and show as its detached runs (docs/macOS.md "Processes by an environment variable"; check.sh:25-27 explains). Scenario: `cd app/backend && npm test` in a Plumie chat -> mark inherited. Also `npm test` runs no `test/end/*` leak guard and sets no `SYNOPIA_TEST_RUN`/`LEDGER`.
- B2 [low]: check.sh:392 reports "page: cancelled..." and sets `failed=75` only if `failed` was 0, but the loop `exit $failed`; if fast parts failed, exit is 1 and the cancel is hidden. Acceptable, not a defect; noted.
- B3 [low]: `run.sh:72` `name="${1:-}"` after `--times` shift; `run.sh` with no argument prints the usage via the case at line 223 but `pool` logic runs first with `$name` empty: harmless.
- B4 [medium]: helpers.mjs:74-80 and cdp.mjs:83-84 use page globals `window.__synClicked`, `__synClickL`, `__synKeys`, `__synSeen` while AGENTS.md says "no `window` writes outside `test-api.js`" for the page; these are injected by the check, not the page, so not a violation. But doc:272 says "No suite reads a page global" while cdp.mjs:14 reads `__synSeen` and `__plumie` in expressions. Low-risk wording issue.
- B5 [low]: run.sh:213 `[ "$name" = menu ] && dry=(...)` and similar `&&` lines (run.sh:215-216) return nonzero for other names, harmless without `set -e`. `set -uo pipefail` has no `-e`: a failing `node make` is guarded with `|| exit 1`, ok.
- B6 [low]: `build.sh:76` `[ -e "$bundle" ] && mv "$bundle" "$old"` is the last of two commands under `set -e`; if `$bundle` is absent the `&&` list returns 1 but `set -e` ignores failures in `&&` lists except the last command; the next line `mv "$new" "$bundle"` runs. Fine on first build. Not a bug.
- B7 [medium]: processes.mjs:20-21 starts the backend with no `--app Plumie`, so it runs as Synopia (identity.ts:31 default) and `docs`/`state.json` `version: 1` is written by hand (processes.mjs:13, transcripts.mjs:28). If the state version moved, the probe silently starts on migrated state. `unverified`: check `app/backend/src/store.ts` version constant.
- B8 [low]: perf/transcripts.mjs:15 `sdk.listSessions()` reads the user's real `~/.claude/projects` (largest N transcripts) and prints sizes: conflicts with AGENTS.md privacy ("Never commit ... real work transcripts"; it prints numbers only, so no leak) but it is not safe on a machine with no sessions (`top[r - 1]` undefined with PERF_ONLY). Low.
- B9 [medium]: CI `macos` job (check.yml:106-128): when `shell` changed AND `macos` filter true, it runs only `app/check.sh` (full fast part, includes shell part), fine. When only `check.yml` changes the macos filter fires (line 60) but a `linux` job still runs. Fine. But `app/web/dev/**`, `app/web/test/**`, `app/harness/**` changes never trigger macos; the `web` part runs in linux job via check.sh --page. OK.
- B10 [medium]: Merge guard absent (the author's 2026-12-11 incident). No hook, no CI job. See "Merge guard".

## Dead code, leftovers, stale comments
- L1: package.json:2 `"name": "synopia-backend"`.
- L2: check.sh:28-31 comment and env names (see Synopia list).
- L3: perf/*.mjs paths `/tmp/synopia-*` (6 files) and comment "Perf batch for Synopia risks 1 and 2" (transcripts.mjs:1), "Risk 1" (processes.mjs:1).
- L4: helpers.mjs `__synClicked`, `__synClickL`, `__synKeys`; cdp.mjs `__synSeen` (internal harness globals, Synopia-prefixed).
- L5: doc Page checks.md duplicated `mcp` row (126). Doc:164, 171, 182, 286 line-number cites are stale.
- L6: perf/ folder name vs content (D12); `crons.mjs`, `helper-gap.mjs` etc. have no entry point from any script (`grep -rn "perf/" app/check.sh app/web/dev` finds none). They are documented by name in docs/Agent SDK.md (unverified: grep that doc).
- L7: harness.mjs:62 `new URL('../../../backend/test/fixtures/harness', import.meta.url)`: relies on location; fine. DaemonFilesTest.swift:5 comment gives a `/tmp/t` usage separate from check.sh:341-346; fine.
- L8: `app/web/dev/compare.sh` and `build-proto-fixture.ts` serve the prototype comparison; useful only while `prototype/app.html` is the look's source (AGENTS.md). Candidate to retire once Plumie's storyboards are the source; `prototype/app.html` is Synopia's.
- L9: check-queue.sh:1-2 comment OK. `app/check.sh:2` header says "backend unit tests, a type check of the shell and its DaemonFilesTest, and a check of the page scripts": missing `--queue/--shell` mention in the first line only; fine.
- L10: .gitignore:6-7 `spike/logs/` (an old checkout may hold it), `prototype/transcripts.js(.tmp)`: Synopia-era; keep for privacy.

## Improvement areas
- I1: Merge guard (below).
- I2: `--changed` and CI disagree: local `--changed` skips suites; CI always runs `--page` (full). On a docs-only PR CI still runs ~45 suites. Use paths-filter on the linux job, or run `run.sh changed origin/main` on PRs and the full gate on push to main; saves CI minutes. Mechanism: `changedSuites` already exists (run.sh:78).
- I3: Suite list lives in 4 places: `SUITES` (run.sh:70), the header comment (run.sh:3-62), `SLOW` (run.sh:140), `limitOf` (run.sh:131-135), `STYLE` (run.sh:77), `MACOS_ONLY` (run.sh:118), plus the `case $name` shot echo (run.sh:239-243) and doc:15. A rename needs 6 edits. A per-suite header in each `.mjs` (limit, os, style flag) read by run.sh would cut this.
- I4: `run.sh` is 298 lines of bash, with 3 modes in one file (`all`, `perf`, one-suite). Splitting the one-suite runner from the pool and queue logic helps testing; only the queue is unit-tested (check-queue.test.js).
- I5: `perf` runs only 3 of 48 suites with budgets; `resources` and `memory` run in `--page` and assert JS heap, nodes, listeners, idle main-thread work (see Performance and memory below). No budget on backend RSS in `--page`; `processes.mjs` and `transcripts.mjs` are manual and need a real `~/.claude`.
- I6: The perf probes duplicate `queue()` (async iterable) in 8 files, copy-paste (bang-turn.mjs:21, crons.mjs:109, fork-cwd.mjs:202, helper-gap.mjs:270, peer-wake.mjs:23, permission-mode.mjs:138, recovered-report.mjs:332). One shared module under perf/ would do. Also each takes `<repo>` and builds `createRequire(wt/app/backend/package.json)`; a relative import would do.
- I7: Playwright version pinned in CI only (check.yml:23); pin locally via a file read by both (A3).
- I8: CI `npx -y playwright@... install --with-deps` runs every time (apt installs of libs); the cache saves only the download (check.yml:79-86). Caching apt libs or a container image would shorten the job; `unverified` how long the step takes: read an Actions run.
- I9: check.sh:313 `perl check-queue.pl busy` runs for every backend part even on CI where no queue exists: trivial.
- I10: Goldens have a frozen `version "0.1.0"`; add the backend's version source to the golden comparison or drop the version assertion (A9).
- I11: `build.sh` has no `--check` dry mode and no CI step: a break in `app/build.sh` (swiftc -O of all shell files, icon, config) is found only by hand. The macos job could run `app/build.sh` in a temp root when `app/shell/**` changes (macOS minutes cost 10x; unverified time).
- I12: `.gitignore:8,9` `*.app/` and `build/` then un-ignore `app/harness/bundle/build/` and fixtures; fine.

## Synopia mentions and dependencies in my files (and what each becomes)
| Where | What | Becomes |
|---|---|---|
| app/check.sh:28-29 | comment "tests are Synopia's own code (the same backend, same-backend.sh): they run as Synopia" | after the backend is Plumie-only: the backend defaults to Plumie names; drop the comment |
| app/check.sh:30 | `unset PLUMIE_SESSION SYNOPIA_SESSION` | `unset PLUMIE_SESSION` once identity.ts has one env prefix (identity.ts:9 `env` prefix is `SYNOPIA_` by default; `--app Plumie` makes it `PLUMIE_`) |
| app/check.sh:31 | `export SYNOPIA_TEST_RUN=$$ SYNOPIA_TEST_LEDGER="$ledger"` | `PLUMIE_TEST_RUN`, `PLUMIE_TEST_LEDGER`; readers: app/backend/test/end/leaks.test.ts, app/backend/test/support/procs.ts, identity.ts:12 comment (9 hits in 4 files under app); must change in one commit with check.sh |
| app/backend/package.json:2 | name `synopia-backend` | `plumie-backend` (check `package-lock.json` name: not in my files; unverified) |
| app/backend/package.json:8 | `env -u SYNOPIA_SESSION` in `test` | `env -u PLUMIE_SESSION` (and see B1) |
| app/backend/perf/*.mjs | `/tmp/synopia-bangcheck`, `-croncheck`, `-cwdcheck-a/-b`, `-helpergap`, `-recovered`, `-scratch/perf`; header paths `-private-tmp-synopia-*` | `/tmp/plumie-*` (peer-wake and permission-mode already are) |
| app/backend/perf/transcripts.mjs:1 | "Perf batch for Synopia risks 1 and 2" | reword |
| app/web/dev/cdp/{cdp,helpers}.mjs | `__synSeen`, `__synKeys`, `__synClicked`, `__synClickL` | `__plumieSeen` etc., or one `__check` object; cdp.mjs and helpers.mjs only (internal) |
| app/web/dev/cdp/{words,queued,schedule,made,rail,chats,states}.mjs comments | "Synopia's words / still mark" (suite files, other aspect) | reword as Plumie decisions: they describe differences from Synopia that disappear |
| docs/Page checks.md | 18 hits: title line 3, `SYNOPIA_CDP_THEME` (19), `/tmp/synopia-compare` (21), "Synopia's own tools" (128), `isn't Synopia's` (132), `build/Synopia.app` (154), `SYNOPIA_CHROME_PORT` (202, 216), `__synopia` (192, 228-230, 217), `SYNOPIA_GOLDEN=update` (292), `SYNOPIA_MEMORY_DUMP` (202) | rewrite to Plumie names; D1-D3 are errors today |
| AGENTS.md "same backend" rule and `app/backend/dev/same-backend.sh` | script compares app/backend and app/web/js/protocol.js with the Synopia repo (same-backend.sh:1-5, 12) | delete the script and both AGENTS.md lines when Synopia is deprecated; no CI step calls it (grep: only AGENTS.md, docs/Daemon files.md, check.sh comment) |
| app/backend/src/identity.ts:3, 9-13, 31 (other aspect) | `DEFAULT_APP = 'Synopia'`, env prefix `SYNOPIA_`, test names `SYNOPIA_TEST_RUN`, `SYNOPIA_GOLDEN`, `SYNOPIA_PERF` | default to Plumie; SYNOPIA_GOLDEN (doc:292) and SYNOPIA_PERF (unverified: grep) rename with the harness |
| app/web/dev/compare.sh, build-proto-fixture.ts | compare the port with `prototype/app.html` (Synopia's look) | retire, or point at Plumie's storyboards (`prototype/plumie/*-storyboard.html`) |
| .github/workflows/check.yml | none by name | none |
| app/build.sh, dev.sh, backend.sh, chrome.sh, pin.sh | Plumie names already | none |
| app/web/dev/cdp/backend.sh, dev.sh | pass `--app Plumie` explicitly (backend.sh:8, dev.sh:41) | when Plumie is the default, drop the flag |
| app/check.sh backend tests | run with no `--app`: as Synopia | tests that assert Synopia names must be changed with identity default |

## What each gate runs, and where
- Local `app/check.sh` (no flag): backend tests (51 test files in `app/backend/test/*.test.ts`? unverified count; `ls` shows `end/` has 1: leaks.test.ts) + leak guard; shell typecheck + DaemonFilesTest; page-script parse + `app/web/test/*.test.js`. Runs on the author's Mac, about 45 s backend (1.3 cores, doc:49), nothing queued.
- `--changed`: the above, then `run.sh changed main`: suites chosen by `changedSuites`; queued only if 6 or more selected.
- `--page`: the above, then 48 suites, queued machine-wide, pool = idle cores. Author's Mac: 95 s for 42 suites at load 12 (2026-12-04, doc:188); 20 min or more at load 30 (doc:60). No newer number.
- CI (`.github/workflows/check.yml`): trigger push to `main` and every pull request; one run per branch (concurrency cancel). Jobs:
  - `changes` (ubuntu-latest, 5 min): paths-filter output `shell` (`app/shell/**`) and `macos` (backend macOS modules, their tests, `app/backend/test/support/**`, `app/check.sh`, the workflow file).
  - `linux` (ubuntu-latest, 40 min, every run): Node 22.x, `npm ci` in app/backend, Playwright 1.65.2 chrome-headless-shell (cached), sysctl lift, `bat`, then `app/check.sh --page` with `TMPDIR=$RUNNER_TEMP/check`. On failure uploads `plumie-cdp-all.*` logs for 7 days. On Linux it skips backend tests bang, creds, daemon-files, daemon, reap, resources; shell part; suites bang, detached.
  - `macos` (macos-26, 15 min, only if shell or macOS-module files changed): `app/check.sh --shell` when only the shell changed, else `app/check.sh` (all fast parts including macOS-only backend tests, no page suites).
  - Not in CI: `app/build.sh`, `pin.sh`, `icon.mjs`, `compare.sh`, `run.sh perf`, `perf/*.mjs`, `same-backend.sh`. No merge guard. No lint.
  - Gaps: the macos job never runs the page suites `bang` and `detached`, the macOS-only page suites, so they run only on the author's Mac (`--page`). A change to `run.sh`'s MACOS_ONLY list's suites is not caught by CI. The `macos` filter omits `app/web/dev/cdp/{bang,detached}.mjs` and the page JS they test; no CI path runs those two suites at all. Fix: add a macOS page job running `run.sh bang detached` when their files or the page change (cost 10x minutes; `unverified` the run time).

## Merge guard: where it would fit
Goal: fail when a merge silently reverts lines a recent commit added. Git data available (all local, no network): `git log --merges --first-parent`, `git diff <merge>^1 <merge>` (what the merge changed against the branch merged into), `git diff <merge>^2 <merge>` (against the side merged in), `git diff-tree --cc` / `git show -m --first-parent <merge>` (combined diff), `git log -m -p`, `git range-diff`, `git merge-base`, `git log -S<line>`/`-G`. A silent revert shows as lines present in `^1` or `^2` (added by a commit in `merge-base..^1` or `merge-base..^2`) and absent from the merge result, where the merge diff against that parent shows them removed and no commit on that side removed them.
Algorithm sketch (read-only): for merge M with parents P1, P2 and base B: for each side S in {P1, P2}: lines added by commits in `B..S` (`git diff B S`, added lines `+`); minus lines removed by the other side's commits; those that are absent from `M:file` are "lost". Report file:line of each. Cheaper variant: `git diff P1 M` must not contain removed lines that `B..P1` added unless `B..P2` removed or changed them (use `git blame --reverse` or `git log -L`). Evidence the author's incident is in history: `git log --merges --since=2026-12-01` shows 48 merges in 206 commits (every merge is a candidate); the 2026-12-10/12-14 merges (`57d6100`, `4f9eac8`) are the ones next to the 12-11 incident (no merge dated 12-11 in `git log --merges`; the date may be author or committer time, or a rebase/`origin/main` merge: unverified, run `git log --merges --since=2026-12-10 --until=2026-12-13 --format='%h %ad %cd'`).
Existing tooling to build on: `app/web/dev/check-queue.pl` already calls `git merge-base --is-ancestor` and reads repo/branch/sha; `run.sh changedSuites` already calls `git diff --name-only $(git merge-base HEAD main)`; `check-queue.test.js` has a throwaway-repo fixture (`git init`, worktrees, signing off via `GIT_CONFIG_GLOBAL=/dev/null`) that a guard test can reuse to build a synthetic bad merge. No git hook exists (`.git/hooks` has samples only, `core.hooksPath` unset, no husky); hooks are not versioned unless `core.hooksPath` points into the repo.
Where it fits:
1. CI job `merge-guard` in check.yml (best): runs on `pull_request` and on `push` to main, `actions/checkout` with `fetch-depth: 0`; on a PR GitHub makes a synthetic merge commit (`refs/pull/N/merge`) with parents base and head, so the guard runs on exactly the merge that will land, and on push it checks `HEAD` if it is a merge. A light ubuntu job (seconds, no Chrome); put it before `linux` so it fails fast.
2. `app/check.sh` part `merge` (guard run locally before a merge): `check.sh` already runs parts as parallel functions with one pass/fail line each (check.sh:372-380); a fourth part `merge: pass (HEAD is not a merge)` costs well under a second. It only fires after `git merge` (HEAD is the merge). Local `git merge --no-commit` leaves no merge commit: guard must run `git diff --cached` vs `MERGE_HEAD`.
3. A git `post-merge` or `pre-merge-commit` hook (versioned under `app/hooks/` with `core.hooksPath`) catches it at the author's keyboard, before the push; AGENTS.md sets "rebase/merge" practice; the hook is skipped by agents that use `--no-verify`, so CI (1) is the one that cannot be bypassed.
Cost: none of the three touches the machine-wide queue (it is light, like the backend part).
Test: the check needs its own test, as the queue has: build a repo in a temp dir, commit a line on a branch, merge with a hand-resolved conflict that drops it, assert the guard fails with the file and line.

## Performance, RAM and UI drawing: what the tooling measures today
- `run.sh perf` (opt-in; stream, find, bigchat with `PLUMIE_PERF=1`): Chrome trace, main-thread `RunTask` total and longest in ms, per-kind sums (FunctionCall, Layout, Paint, GC...). Budgets: no task over 200 ms; stream 16 s while streaming, 1.5 s at reload; find 8 s (doc:79-83). bigchat: a key and a wheel step on a 2,600-item chat, in the doc's table (doc:85-91). Run alone on a quiet machine; prints `load` first. Cost: three suites one after another, no other work; no number for total time (unverified; run it).
- `memory` suite (in `--page`, 600 s limit): 6 sessions of 1,200 items, 10 cycles; JS heap after three GCs under 16 MB, cycle 10 within 10 % of cycle 2, DOM nodes within 5 %, listeners not more, Past drawing 50 of 61 lines. Renderer RSS is read with `ps -o rss` but not asserted (blink_gc varies by 100 MB, doc:203). Suite file is outside this aspect (memory.mjs).
- `resources` suite (in `--page`, 360 s): idle work, every running mark animated as a box (no `<svg>` shape), ticker touches only changed text, idle main-thread work bounded, a session's memory in its header (run.sh header line).
- UI drawing suites in `--page`: `flicker` (stream frame replaces only the streaming block), `motion` and `tween` (animation frame counts, a slowed timeline via `Animation.setPlaybackRate`), `scroll`, `earlier`, `bigchat` (window of items). No wall-clock assertions in `--page` (doc:66-74); frames by count and fake clock `CLOCK` (helpers.mjs:10-15).
- Backend: `perf/transcripts.mjs` (rank real transcripts by size, open each, time first items and settle, RSS and heap per session via SIGUSR2 memory log line, idle 60 s CPU %) and `perf/processes.mjs` (5 real sessions on haiku, per-claude-process RSS tree over time, `session.idleEnd` lines). Both need a real `~/.claude` and real model calls (processes.mjs) and are manual. Not run in any gate.
- `--times` (check.sh, run.sh): each part's and each suite's seconds, `PLUMIE_CDP_STEPS=1`: seconds between checks inside a suite.
- Cost of the checks: backend part ~45 s and 1.3 cores (58 s CPU, measured 2026-12-08, doc:49). `--page`: 95 s for 42 suites at load 12 (2026-12-04); 20 min or more at load 30; before the queue (2026-12-08) 42 browsers per agent drove the load to 20 to 80 on 8 cores. Queue: one heavy run at a time machine-wide, arrival order, newer commit of same branch supersedes; a waiting run prints who it waits for; `app/check.sh --queue` shows holder and waiters. Each suite: its own Chrome and backend (about 500 MB renderer RSS in the memory suite, doc:210, plus the backend). CI: `--page` on every push and PR on a shared runner with timeout 40 min; time and core count `unverified` (read an Actions run).

## Interfaces
- Exposes: `app/check.sh [--page|--changed|--queue|--shell] [--times]` (exit 0, 1, 2 usage, 75 cancelled); `run.sh <suite…|all|changed [base]|perf>`; env `PLUMIE_CDP_THEME`, `PLUMIE_CDP_JOBS`, `PLUMIE_CDP_LIMIT`, `PLUMIE_CDP_STEPS`, `PLUMIE_CDP_DIRS`, `PLUMIE_CDP_CHECK_S`, `PLUMIE_CHROME_PORT`, `PLUMIE_CHATS_DIR`, `PLUMIE_PERF`, `PLUMIE_SHOTS`, `PLUMIE_CHECK_QUEUE`, `PLUMIE_CHECK_WHAT`, `PLUMIE_DEV_PORT`, `PLUMIE_DEV_STATE`, `PLUMIE_COMPARE_PORT`, `CHROME`, `PLAYWRIGHT_BROWSERS_PATH`; helpers `connect()` (cdp.mjs) returning `{cdp, ev, until, check, key, load, mouse, print, trace, onEvent, close}`; helpers.mjs exports (`keyTable`, `clickOn`, `spySent`, `inject`, `serverSend`, `shot`, `records`, `writeScript`, `running`, `elsewhere`, `terminal`, `png`, `CLOCK`, `bandShape`...) used by every suite; golden JSONs consumed by `shell-contract.test.ts`; `app/build.sh` output `build/Plumie.app` and its `Resources/config.json {node, backend, harness}` consumed by the Swift shell; `app/harness/bundle` plus `PIN`.
- Consumes: backend `src/main.ts` flags `--app Plumie --no-parent --port --state-dir --claude-dir --sdk-script --no-open --harness --idle-ms`; `app/backend/dev/scripted-sdk.ts`; `app/backend/test/fixtures/claude*` trees; page `window.__plumie` test API (`js/test-api.js`), `js/protocol.js`, `app/web/js/*.js`, `index.html`; `app/shell/*.swift` (`DaemonFiles.swift`); `app/web/icon`; `ws` from `app/backend/node_modules` (cdp.mjs:3, helpers.mjs:104); SDK `@anthropic-ai/claude-agent-sdk` 0.3.330 pinned in package.json:15; agent-harness repo (pin.sh, build.sh).
- Concurrency: check.sh runs backend, shell, web as three background jobs, then the page run as a background child; run.sh `all` runs N suite subshells (`one &`), each with its own watchdog subshell, Chrome and backend; check-queue take helper is a detached Perl process holding the flock until its owner exits; CI jobs `changes` -> `macos` (needs), `linux` independent.

## Open questions for the user
- Q1: Is the repo public or private? AGENTS.md says public (github.com/neaf/synopia); doc:97 says private with 2,000 free minutes. It sets the CI cost model and the macOS minutes decision.
- Q2: Do you want `perf/` renamed (it holds SDK probes, not performance runs) and the probes kept, or retired after the facts are in docs/Agent SDK.md? Recommend: move probes to `app/backend/probes/`, keep `processes.mjs` and `transcripts.mjs` as the real perf scripts.
- Q3: Merge guard placement: recommend the CI job (cannot be bypassed) plus a `check.sh` part (fast local feedback). A hook only if you accept bypass by `--no-verify`.
- Q4: Should CI run `bang` and `detached` on a macOS runner (10x minutes) or stay Mac-only?
- Q5: Should `compare.sh` and `build-proto-fixture.ts` go with Synopia's `prototype/app.html`, or move to Plumie's storyboards?
