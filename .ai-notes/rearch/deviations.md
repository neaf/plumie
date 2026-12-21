# Deviations

## Phase 1: Topic docs from audit facts (2026-12-21, base b741f56)

Plan problems and what changed:
- CON-CC-07's "a long queued message cut with `[cut: message continues]`" is not a CLI fact: the marker is Plumie's own (`transcript.ts` `clip`, `MAX_TEXT` 6,000), stripped again by `session.ts` `landsAs`. Documented as Plumie's in docs/Claude Code transcripts.md "Messages sent during a turn"; the CLI fact kept is the `queued_command` record with its own uuid.
- Verify grep `grep -ril synopia docs/*.md` also lists docs/Page checks.md: it names the backend test tooling as the code has it today (`SYNOPIA_GOLDEN`, `SYNOPIA_TEST_RUN`, `SYNOPIA_TEST_LEDGER`, `SYNOPIA_SESSION` of the backend tests' fallback identity), per FR-DOC-02. Phase 6 renames them and already touches docs/Page checks.md; Phase 8 drops the `SYNOPIA_SESSION` line with the fallback identity. Phase 6's Touches entry for docs/Page checks.md now names them. The other topic docs hold only read-both names (`<synopia-moved`, `mcp__synopia__*`).
- docs/Daemon files.md "The app's identity" now describes Plumie's names and says only that the backend has a fallback identity (`DEFAULT_APP`); Phase 8 deletes the section's switch with the flag.
- Headings renamed to Plumie names break six code pointers until those files are touched: `agent-tools.ts:4`, `dev/scripted-sdk.ts:58`, `sdk.ts:190`, `:237`, `:514` (Agent SDK.md "Synopia's tools for agents", "Options Synopia passes", "Synopia starts the CLI"), `test/sdk.test.ts:101`. Each comment holds the word Synopia, so FR-REN-09 sweeps it in the phase that touches the file (Phase 7 agent-tools.ts, Phase 20 sdk.ts and scripted-sdk.ts, Phase 26 for any left). New names: "Plumie's tools for agents", "Options Plumie passes", "Plumie starts the CLI". `sdk.ts:474` points at "stopTask", a heading that never existed: the fact is in "Task notifications".
- The test-app recipe and the harness pin moved from DEVELOPMENT.md to docs/Daemon files.md "A test app on its own state" and docs/Agent SDK.md "The bundle's format"; "Tests never carry a session's mark" moved from docs/macOS.md to docs/Page checks.md (test tooling). bat facts moved from docs/macOS.md to the new docs/bat.md.
- Touched beyond the list, for dangling references to the deleted inventory: docs/functional-requirements.md (one line), prototype/shell-storyboard.html (its footer). docs/architecture.md also lost a day-job quote in the `creds.ts` row.
- Day-job wording left out of every touched doc: the device-management tool section (audit daemon-and-shell D17, FR-TOOL-12), the user's refresh-command quote, "work machine". Skyhost stays, named as a provider Claude Code supports, because model ids, `cloud_credential_error` and `skyAuthRefresh` depend on it.

Findings while verifying (no code changed):
- Known local failure, cause found: preview "highlighted with several bat theme colours" fails on this Mac because Homebrew's `bat` doesn't start (`bat --version`: `dyld: Library not loaded: …/libllhttp…`), so every preview is plain text (colours `[]`). Not a code fault; recorded in docs/bat.md "Quirk: a bat that fails looks like no bat". Fix: reinstall or upgrade bat (the author's machine).
- `app/check.sh` backend part fails "taskpolicy -b/-B on processes this test started … a child forked later inherits it" (4 !== 31) when run from this agent, and passes alone sometimes. This agent's shell runs inside a Plumie chat's CLI at priority 4 (`ps -o pri=`: the CLI 4, its node backend 31): Plumie's own priority walk (every 5 s) demotes the test's new processes. Environment, not this change; matches docs/macOS.md "Quirk: a background runner starts its children in the background". A check run from a chat in view, or from a terminal, avoids it. Candidate K check for Phase 2: the test could skip when its own process is at background priority.
- `handover` "restart: a new daemon silent past the wait…" failed once at load 11 to 18 with another run going, passed alone and on the rerun.

Not verified:
- Every fact marked `unverified` in the topic docs stays so; no live external service was called. The new ones: Coldark-Dark's 4.3:1 contrast figure (docs/bat.md), whether bat writes HTML entities (docs/bat.md), which file reads raise the macOS privacy prompt beyond `stat` and read (docs/macOS.md), the `macos-26` runner label on the plan (docs/Page checks.md), the Tool limits values for CLI versions after 2.1.330 (docs/Claude Code transcripts.md).
- Code locations are checked by symbol (a script found every cited symbol in `app/`), not by reading each use.

## Phase 2: Type check, merge guard, K checks (2026-12-21, base 3f75ca0)

Plan problems and what changed:
- Type errors today (settles the plan's `unverified`): 114 under `strict` (106 without it; `strict` off does not help), 17 in src, 16 in dev/scripted-sdk.ts, the rest in tests (56 in sessions.test.ts). No flag relaxed: every error fixed in types only, `strict: true`. TypeScript 7.1.2 (the native compiler; its per-platform binaries are in the lock), `@types/node` 22.20.8, `@types/ws` 8.18.2, pinned exact as the other dependencies. The page modules the backend imports (protocol.js, fuzzy.js) are typed by `allowJs` (no `checkJs`); fuzzy.js `rank` got a JSDoc type, its only change.
- Files touched beyond the list, for type fixes (types only, no behaviour change): src/bang.ts (`env` typed `ProcessEnv`), src/macos.ts (the error cast: `code` a number or string), dev/scripted-sdk.ts (a step's message typed as a record), web/js/fuzzy.js (JSDoc), tests agent-tools, bang, chats, menu, preview, publisher, scripted-sdk, send-now, sessions, takeover, writer (`buffered` on the fake clients, casts through `unknown`, sessions.test.ts's `Msg` fields typed `any`). session.ts beyond line 755: `peerOrigin`'s parameter takes the message type, one cast through `unknown`. Plus docs/Page checks.md (the check table: five pass lines; "In CI": the `merge-guard` job; the `npm test` line) and DEVELOPMENT.md (five pass lines), which name the parts.
- `Client.buffered` (server.ts) is never called anywhere: the fakes now carry it. Candidate for removal in Phase 17 or 21 (wire and server owners).
- FR-SES-09 fix: `moveRefusal` reads `this.bang?.run.running`; new test in session.test.ts ("a move to another folder is refused while your ! command runs"). Before, a `!` command never blocked a folder move.
- `npm test` (FR-TOOL-06): runs tsc, unsets `PLUMIE_SESSION` and `SYNOPIA_SESSION`, sets `SYNOPIA_TEST_RUN`/`SYNOPIA_TEST_LEDGER` (a temp file) and runs the leak guard. The package name `synopia-backend` and the `SYNOPIA_TEST_*` names stay for Phase 6, which lists them. Synopia words in check.sh, session.ts and the touched tests stay for Phases 6, 8 and 26: this phase's edits there are type-only or one line.
- Merge guard design beyond architecture.md: content-based line counts per file (a three-way count, same-direction changes counted once); not reported: a line the merge edited (60% alike), a base line both sides changed, a file the other side deleted, a path named in a `Merge-guard-drops: <path>` message line. CI checks every merge in the change (`--range origin/<base>..HEAD` on a pull request, `<before>..HEAD` on a push), not only GitHub's merge commit: a bad merge of main into the branch makes GitHub's own merge look clean.
- Exit "passes on main's last 50 merges" is not met as written: 46 of 50 pass; the 4 flagged ones (all before the guard existed) dropped lines on purpose inside the merge: `ef0c26b` (the shared-backend port took Synopia's names back over Plumie's, 277 lines), `ec6d1d7` (the sweep removed the open-diffs state; `noteDiff` dropped), `826e292` (a card.js comment line rewritten), `eac661c` (the Connections import moved with the header to chat-head.js). Run: `node app/web/dev/merge-guard.mjs --last 50 main` (about 1 s per merge). The earlier versions' false positives (renumbered decisions, both-sides conflicts, a file one side deleted) are gone.
- The 2026-12-11 incident was no merge: commit 5191a05 (one parent, 2b75b76) put back older copies of the tidying-up mark's files, as 8636b50's message says. The merge guard as specified cannot see that; docs/Merge guard.md "Limits" says so. Question for the author below.
- macos filter (build-and-tooling B9): added the tests of the listed macOS modules that were missing (detached, macos, thumbs) and package.json, package-lock.json, tsconfig.json.
- K results (k-checks.test.ts unless named): K1 no (the SDK listens for the child's `error`; probe through the SDK's `spawnClaudeCodeProcess` with a missing command); K2 no (Node 22 emits `close` after a spawn `error`, so cliRunner settles; pinned as a Node fact); K3 yes, todo Phase 12 (`poll` rejects when `attach` throws; the interval drops it); K4 yes on the backend side, todo Phase 17 (after the rekey the viewer's items frame has `agent: null` while the helper was carried); K5 no (close() returns after about 1 s and the never-answering socket is cut); K6 no (keys.mjs: Esc with the chat menu open during a turn closes the menu, no interrupt, still busy); K8 no (preview.mjs: `.pv-path` letters keep their order for `open.ts`, `.env.local`, `/tmp/x/file.ts`, `(draft) notes.md`; the page shows only the name now); K9 yes, todo Phase 20 (an in-place edit of `build/agents/helper.md` changes no stamp, and the bundle keeps paths only, so nothing reloads; assess.ts reads the file fresh, so nothing stale today); K10 no (send on a closing or closed socket returns). Plan said K6 and K8 to Phase 25: they are plain passing checks now, so Phase 25 has nothing to turn. phases.md Verify lines of Phases 13 (K10), 20 (K1, K2), 21 (K5) and 25 (K6, K8) now say these stay passing.
- check.sh prints failing backend tests without the `# TODO` ones.

Verification:
- `npx --prefix app/backend tsc -p app/backend`: exit 0.
- `node --test app/web/test/merge-guard.test.js`: 7 pass.
- `app/check.sh --times`: backend pass (types, 722 tests, none left running), shell pass, web pass (80 tests), merge pass (not a merge). Load about 20.
- `PLUMIE_SESSION=fake-mark npm test` in app/backend: 722 pass, 3 todo, leak guard pass.
- `app/web/dev/cdp/run.sh keys preview`: keys 62/62; preview 49/50, the one failure the known bat check.
- `node app/web/dev/merge-guard.mjs --range main..HEAD`: pass (1 merge). A throwaway clone that merged this branch into main, then the CI step's command: pass (2 merges).
- Workflow YAML parses (Ruby YAML): jobs changes, merge-guard, linux (needs merge-guard), macos.

Not verified:
- The `merge-guard` job on GitHub: that the pull request checkout with `fetch-depth: 0` has `origin/<base>`, and the push range from `github.event.before` (docs/Merge guard.md marks it `unverified`). Settled by the first pull request and push after the scrub.
- K7 (the mark's time tip hides when the pointer leaves the window in WKWebView): needs WKWebView; headless Chrome cannot say.
- tsc and the K checks on the Linux CI runner (the native TypeScript binary for linux-x64 comes from the lock; K1 runs the SDK there).
- `app/check.sh --page` (the orchestrator's milestone run).

Questions for the author:
- The incident that motivated the merge guard was a plain commit, not a merge. Keep the guard to merges (recommended: yes, for this run), or add a second check that flags a commit removing lines a recent commit added (noisy: every deliberate removal would need a note)?

## Phase 2b: The merge guard also checks plain commits (2026-12-21, base 591b139)

Measurement (main a2487e6: 433 plain commits, 129 merges; window N counts first-parent commits, merges counted but not compared; lines net of the whole commit, per file). Commits flagged:

| Rule | N=1 | N=2 | N=3 | N=5 | N=10 | 5191a05 |
|---|---:|---:|---:|---:|---:|---|
| removes >= 20 of A's added lines | 12 | 17 | 22 | 28 | 34 | flagged |
| removes >= 10 and >= half of A's added | 4 | 4 | 4 | 5 | 5 | flagged |
| the same, and puts back >= half of what A removed (chosen) | 2 | 2 | 2 | 2 | 2 | flagged |

(Cumulative over the window, removed lines alone: N=1 33 commits at >= 10, N=10 128: too noisy.)

Rule chosen: N = 10, MIN_LINES = 10, SHARE = 0.5, all three tests. Opt-out: git revert's `This reverts commit <hash>` line or a `Drops: <hash>` line. 5191a05 fails (removes 71 of 2b75b76's 73 added lines, puts back 12 of 12). False positives on main: none. f0fc60a (a `git revert` of 9e2402f, named in its message) passes as excused. The three the looser rule adds (17cd3ae, 894a733, 10f21a5: follow-ups that rewrote their parent's new lines) put back nothing.

Changes beyond the plan's list:
- `--range` and `--last` now check every commit, not only merges; the default (no argument) checks HEAD whether merge or plain. Output: `merge: pass (<sha>: not a merge, takes back no recent commit)`; range `merge: pass (N commits, M merges, no line lost)`. check.sh and check.yml commands unchanged; their comments updated. AGENTS.md (the merge guard line) and docs/Page checks.md ("In CI", the merge-guard job) say commits instead of merges.
- Requirement text FR-TOOL-04 in requirements.md still says merges only; not edited here (orchestrator's file). It should add: a plain commit that takes back most of one of the 10 commits before it fails unless its message names that commit.
- Merges flagged over all of main: 14 of 129 (Phase 2 reported 4 of the newest 50; the other 10 are older). This phase's question for the author ("keep the guard to merges?") is answered by the plan amendment.

Verification:
- `node --test app/web/test/merge-guard.test.js`: 10 pass (3 new: a plain commit that puts back its parent's file fails naming the commit and lines; `This reverts commit` and `Drops:` pass; a rewrite without the old lines passes).
- `node app/web/dev/merge-guard.mjs 5191a05`: fail, takes back 2b75b76. `--range <root>..main`: fail, 15 of 562 commits (5191a05 plus the 14 old merges), about 2.5 min at load 12.
- `node app/web/dev/merge-guard.mjs --range main..HEAD`: pass (6 commits, 1 merge).
- `app/check.sh --times`: backend pass (types, 722 tests), shell pass, web pass (83 tests), merge pass (591b139: not a merge). Load about 12.

Not verified:
- The CI job on GitHub with plain commits in the range (the first pull request or push after the scrub settles it; same open point as Phase 2).
- The 10 older flagged merges dropped lines on purpose: `unverified` (docs/Merge guard.md says so).
- `app/check.sh --page`: not run (author's rule for this run).
