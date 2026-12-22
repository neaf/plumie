# Final audit: Swift shell and tooling

Branch rearch/2026-12-21, read only. Deviations file read first (Phases 2, 2b, 5, 6, 21 touch these files).

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/shell/main.swift | 11 | yes |
| app/shell/AppDelegate.swift | 197 | yes |
| app/shell/Backend.swift | 399 | yes |
| app/shell/DaemonFiles.swift | 56 | yes |
| app/shell/HostState.swift | 38 | yes |
| app/shell/Menus.swift | 58 | yes |
| app/shell/TitleBar.swift | 99 | yes |
| app/shell/WebView.swift | 173 | yes |
| app/shell/Info.plist | 17 | yes |
| app/shell/test/DaemonFilesTest.swift | 86 | yes |
| app/shell/test/golden/{badge,daemon-handover,daemon,ping,quit-check}.json | 5 x 1 | yes |
| app/check.sh | 182 | yes |
| app/build.sh | 86 | yes |
| app/dev.sh | 45 | yes |
| app/backend/tsconfig.json | 16 | yes |
| app/backend/package.json | 25 | yes |
| app/web/dev/merge-guard.mjs | 310 | yes |
| app/web/dev/check-web.mjs | 82 | yes |
| app/web/dev/check-queue.pl | 129 | yes |
| app/web/dev/check-queue.sh | 24 | yes |
| app/web/dev/chrome-bin.sh | 14 | yes |
| app/web/dev/icon.mjs | 62 | yes |
| app/web/dev/cdp/run.sh | 298 | yes |
| app/web/dev/cdp/cdp.mjs | 148 | yes |
| app/web/dev/cdp/helpers.mjs | 243 | yes |
| app/web/dev/cdp/backend.sh | 19 | yes |
| app/web/dev/cdp/chrome.sh | 25 | yes |
| app/web/dev/cdp/sandboxes.mjs | 36 | yes |
| .github/workflows/check.yml | 154 | yes |

Total 3,001 lines (shell 1,139 with goldens; tooling 1,862).

Skipped: the 48 suites in app/web/dev/cdp, which are exactly the names in run.sh `SUITES` (checked: every name has a `.mjs` and a header line in run.sh; the three non-suite files are cdp, helpers, sandboxes, all read): agenttools asks background bang bigchat chats close copy csp dark detached dnd earlier extcard files find flicker gap grouporder harness images keys made mcp memory menu modes motion peers preview queued rail replies resources restore schedule scroll sendnow states steps stream tables titles trouble tween viewswitch wake words. `harness.mjs` is the `harness` suite (the rules card), not the harness plumbing.

## Requirements
Rows are FR-PLAT (shell side) and FR-TOOL in requirements.md, plus architecture.md "Tooling", "Merge guard" and the "Shell" paragraph.

| ID | Code location | Status |
|---|---|---|
| FR-PLAT-01, 02 (shell side) | DaemonFiles.swift:8-56, test/DaemonFilesTest.swift, goldens | implemented (daemon side is another module) |
| FR-PLAT-03 | Backend.swift:150-200 (probe: pid runs, `ps lstart` equal, ping pid equal), 252-318 (posix_spawn SETSID, SIGDEF, log 0600, exit 3 wait at :195, 20 s) | implemented |
| FR-PLAT-04 | Backend.swift:322-375 (2 s poll, host query, handover wait 20 s, second loss within 60 s -> error view at :369), AppDelegate.swift:56-59, BackendDownView :158-197, HostState.swift | implemented. `--badge needs` at Backend.swift:263 |
| FR-PLAT-05 | Backend.swift:327-330 (timer in `.common`) | implemented |
| FR-PLAT-12 | Menus.swift:109-113, AppDelegate.swift:104-152 (quit-check, alert, `/api/stop`, `/api/restart`), Backend.swift:106-130 (SIGTERM after 15 s, only same process), `settled()` :134 for "still starting"; ⌘Q plain terminate | implemented |
| FR-PLAT-13 (shell side) | Backend.swift:64-70 `Child` held only while waiting; `POSIX_SPAWN_CLOEXEC_DEFAULT` :301 | implemented |
| FR-PLAT-14 | Backend.swift:260 always `--state-dir`; :73-80 `PLUMIE_STATE_DIR` | implemented |
| FR-PLAT-15 (shell side) | WebView.swift:111-173 (origin check, http(s) out, new windows refused, `pickFolder` for backend frames only) | implemented |
| FR-PLAT-16 | WebView.swift:73-92, TitleBar.swift:163-251 | implemented |
| FR-PLAT-17 | WebView.swift:43-71 (12 steps 0.5 to 3, `pageZoom`), AppDelegate.swift:80-98, TitleBar.swift:173 | implemented |
| FR-PLAT-18 (shell side) | `PLUMIE_SNAPSHOT` WebView.swift:129, `PLUMIE_DEBUG_DRAG` TitleBar.swift:179, `PLUMIE_STATE_DIR`, `PLUMIE_SDK_SCRIPT` :267, `PLUMIE_EXIT_IDLE_MS` :271, `PLUMIE_CHATS_DIR` WebView.swift:80 | implemented |
| FR-PLAT-19 (shell side) | Backend.swift:272-274 (daemon.log 0600, append) | implemented |
| FR-REN-08, 09 (tooling) | check.sh, package.json (`plumie-backend`, `PLUMIE_TEST_*`), cdp.mjs (`__plumieSeen`, `__plumieKeys`, `__plumieClicked`) | implemented. same-backend.sh gone (no hit in repo) |
| FR-TOOL-01 | check.sh:14-21, 144-182 (four parts at once, `--page`, `--changed`, `--times`, `--queue`, `--shell`, exit 0/1/2/75), run.sh:176-184, check-queue.pl/.sh | implemented |
| FR-TOOL-02 | run.sh:227-298 (own Chrome, backend, state per suite; fixture copy :270), chrome.sh, chrome-bin.sh (no fallback to an app), limitOf 180/360/600 :130-136, cleanup :241-253 | implemented |
| FR-TOOL-03 | check.yml (changes, merge-guard, linux, macos; artifact 7 days :130) | implemented |
| FR-TOOL-04 | merge-guard.mjs (merge :99-167, plain commit :173-242, `Merge-guard-drops:` :88-95, `This reverts commit`/`Drops:` :227), check.sh:121-126, check.yml:72-90, test web/test/merge-guard.test.js | implemented |
| FR-TOOL-05 | tsconfig.json (noEmit, src/dev/test), check.sh:55-60, package.json `typecheck`/`test` | implemented |
| FR-TOOL-06 | package.json:11 `env -u PLUMIE_SESSION`, leak guard `test/end` | implemented (`SYNOPIA_SESSION` part void by deviations Phase 6) |
| FR-TOOL-07 | helpers.mjs:72-85 `clickOn` retries 3 times and returns false; :175-180 `keepShot` only under `PLUMIE_SHOTS`; run.sh:233 `PLUMIE_CHATS_DIR` in the state folder; cdp.mjs `print` sets exit code 1 | partial: suites still name fixed `/tmp/plumie-*` cwds (see L9). Left on purpose (deviations.md:136). Suite-side items (no backend source as fixture, fake-clock timers) are in skipped files: `unverified`, check: `grep -c "backend/src" app/web/dev/cdp/{preview,restore}.mjs` |
| FR-TOOL-08 | in skipped suites (rail, asks) | unverified (not read) |
| FR-TOOL-09 | process rule, no code | not checkable here |
| FR-TOOL-10 | run.sh:213-224 `perf`, budgets part check.sh:128-142 | implemented. Probes are in app/backend/perf (other module) |
| FR-TOOL-11 | build.sh (swiftc -O :233, plutil lint :232, icns :236-242, config.json :251-260, swap :263-266), dev.sh (port 4727 :277) | implemented |
| FR-TOOL-12 | grep of every assigned file for the employer-side data classes: none found | implemented for these files |
| NFR-19 (shell part) | Info.plist:263 `LSMinimumSystemVersion 26.0`, check.yml:136 | implemented; floor `unverified` (as the requirement says) |
| Architecture "Shell" | `--state-dir` always, no `--app`, no per-spawn leftovers, timer in common mode, Stop All Work during start (Backend.swift:134, AppDelegate.swift:120-124) | implemented |

No FR is missing from the shell or tooling files. Swift behavior is checked by reading and typecheck only: `unverified` at run time (deviations.md:209: no test covers Backend.swift; launching the app is barred).

## Leftovers
- L1: app/shell/AppDelegate.swift:65, comment says the Dock badge is "sessions that need you plus deliverables to review (R2.6)". Code passes `--badge needs` (Backend.swift:263) and the requirement list (C26) says the code wins. Needs a comment change.
- L2: app/check.sh:34, "The three parts run at once" above four parts (backend, shell, web, merge). The comment lines 34-39 also sit between the parts header and `MACOS_ONLY`/backend, so they describe the backend part and the macOS list under a wrong heading. Needs a comment change.
- L3: app/web/dev/cdp/sandboxes.mjs:2, comment says a missing folder reads "Folder gone". The page says "Folder moved or deleted" (app/web/js/past-chats.js:149; run.sh:275 uses the right words). Needs a comment change.
- L4: app/web/dev/cdp/run.sh:124-127, the comment "Each run's time limit ..." sits above `load1()`, and `load1`'s own comment sits above that comment's function; `limitOf` follows. Order of comments is swapped. Cosmetic.
- L5: app/check.sh:11 and run.sh:3-57 name R-numbers and "Plumie P3" style ids (R4.5, P3.14). They point at docs/requirements.md and docs/plumie-requirements.md, which still exist. Not stale; no change.
- L6: app/shell/Backend.swift:1 "(requirements R2.8)" and Backend.swift:204-207 comment on the reaping thread; both still true. No change.
- L7: package.json:11 `npm test` does not unset `PLUMIE_BUDGETS` as check.sh:62 does (`env -u PLUMIE_BUDGETS`). With the variable exported, `npm test` runs the 9 timing budgets beside the other tests. Needs a code change (add `-u PLUMIE_BUDGETS`). Low.
- L8: .github/workflows/check.yml: the `linux` job runs `app/check.sh --page`, whose `merge` part runs on a depth-1 checkout. There it passes with "no common base" or "takes back no recent commit", so it repeats nothing. The real check is the `merge-guard` job. No change needed; noted because the part's pass line there proves nothing.
- L9: app/web/dev/cdp suites (skipped, seen by grep): fixed `/tmp/plumie-*` cwds in about 20 suites, plus `/tmp/fixture`, `/tmp/states`, `/tmp/o`, `/tmp/made-up` in fixtures; sandboxes.mjs creates them with `mkdir -p`. Two parallel runs share these empty folders. FR-TOOL-07 says no fixed folder shared; the deviations file keeps them as read-only cwds, except harness.mjs:22 `/tmp/plumie-harness-check` and trouble.mjs/mcp.mjs `/tmp/plumie-*-check` (written by those suites? `unverified`; check: grep writeFile in those three). Suite code, not these files.
- No dead scripts: check-queue.sh (run.sh:165), check-queue.pl (check.sh:19,54), chrome-bin.sh (chrome.sh:30, icon.mjs:277), icon.mjs (docs/requirements.md:481, docs/Page checks.md:107), backend.sh, chrome.sh, sandboxes.mjs (run.sh:276-277) all have a caller or doc.
- No unused Swift symbol found: every type in app/shell is used (`HostState` Backend.swift:61, `WindowFrame`/`DragStrip` AppDelegate/TitleBar, `BackendDownView` AppDelegate.swift:158).

## Doc and code mismatches
- D1: docs/requirements.md:26-28 (R2.6) says the badge counts needs-you chats plus deliverables to review; code and docs/Daemon files.md:81 use `--badge needs` (needs only). Names which side changes: the doc side (R2.6), plus the comment L1. Requirements C26 already says the code wins.
- D2: docs/functional-requirements.md:29 lists "FR-PLAT-18" as the Eye icon, while the run's requirements.md uses FR-PLAT-18 for dev hooks. Old numbering in an old doc; the doc side changes or the old file is retired. Outside these files.
- D3: docs/plumie-requirements.md:192 (P9.1) says Plumie "runs next to Synopia and shares nothing with it". FR-REN-09 removes the two-repo story. Doc side changes. Outside these files; noticed, not audited.
- D4: .ai-notes/rearch/architecture.md:221 and :412 list `docs/bat.md (new)` as an adapter doc; docs/ has no bat.md and no assigned file names bat. deviations.md:162 says preview moved off bat (highlight.js, docs/highlight.js.md exists). Architecture side changes. Outside these files.
- No other claim in docs/Daemon files.md "The shell" (:81-87, :163) or docs/Page checks.md "In CI" differs from the code read (timeouts 2 s and 3 s, `--badge needs`, `--state-dir`, MACOS_ONLY lists, artifact 7 days, `macos-26`).

## Model names
- N1: none. grep for model names and ids (claude-, opus, sonnet, haiku) in the assigned files finds nothing; `docs`-style model ids appear only in suites I skipped.

## Bugs
- B1 [low]: app/web/dev/cdp/run.sh:128, `load1() { sysctl -n vm.loadavg 2>/dev/null | cut -d' ' -f2 || cut ... /proc/loadavg; }`. The `||` tests the exit status of `cut`, which is 0 on empty input. On Linux (CI) the fallback never runs, so the result line (run.sh:209) prints `load ` with no number. Verified with `false | cut ... || echo FALLBACK` (prints nothing). Fix: test `sysctl` first. Needs a code change.
- B2 [low]: app/backend/package.json:11, see L7: `npm test` with `PLUMIE_BUDGETS=1` exported runs the budget tests in the shared run and may fail on timing. Needs a code change.
- B3 [low]: app/shell/Backend.swift:151-155 and :195: when a daemon exits with code 3 the loop `continue`s until the 20 s deadline, but when it exits with any other status within the first second the shell waits 1 s after `exitedAt` and then reports `lastLogLine()`. If daemon.log already holds an old last line (appended, never truncated at launch), a start that fails before logging shows the previous run's last line. Scenario: stale "stopped" line from an earlier run, new daemon exits 4 with no output -> error view shows the old line. `unverified` at run time (no app launch allowed); check: start the daemon with a taken port and read the error view. Possible code change: record the log size before spawn and read only past it.
- No further defects found in merge-guard.mjs (checked the three-way count, rename read, plain-commit window, usage and exit codes against docs/Merge guard.md and the 10 tests' described cases), check-queue.pl, or check.yml.

## Hard-coded folders and personal or day-job data
- Hard-coded home folders: none. Home comes from `$HOME`, `homeDirectoryForCurrentUser` or `$TMPDIR` (Backend.swift:78, build.sh:215, chrome-bin.sh:6-7). Fixed user-independent paths: `/bin/ps`, `/usr/bin` tools, `/dev/null`, `/tmp` fixture cwds (L9), and the comment path `~/Plumie` (WebView.swift:78, cdp.mjs:48, run.sh:232) which is Plumie's own chats folder, not a person's.
- Names or words: grep for Synopia, same-backend, dual backend, `SYN_`, `__syn`, `--app`, `--fake`, `--dry-open`, the author's name and mail, `/Users/<name>`: no hit in the assigned files. The only `/Users/` is the invented `/Users/fixture` (sandboxes.mjs:3).
- Day-job data: none found in the assigned files. Golden tokens, pids and dates (daemon.json goldens, `Tue Nov 24 09:00:00 2026`, ids `22222222-...`) are invented. `asdf which node` (build.sh:195) names a version manager the author uses, not an employer item; it falls back to `command -v node`.
- Privacy rule check: no transcript, no `~/.claude/sessions` read in any assigned script; `elsewhere()` and `terminal()` in helpers.mjs write invented pid files into a copy of the fixture tree.

## Needs a code change (summary)
1. run.sh:128 `load1` fallback (B1).
2. package.json:11 add `-u PLUMIE_BUDGETS` (B2/L7).
3. Comment-only: AppDelegate.swift:65 (L1), check.sh:34 (L2), sandboxes.mjs:2 (L3), run.sh:124-127 (L4).
4. Optional: Backend.swift error line after a failed start (B3).
Doc changes, not code: D1 to D4.
