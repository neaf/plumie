# Baseline (2026-12-21, commit 753aadc, branch rearch/2026-12-21)

## Build

| Check | Command | Result |
|---|---|---|
| macOS app build | `app/build.sh` | not run (builds the macOS app) |

## Tests

| Check | Command | Result |
|---|---|---|
| backend | `app/check.sh --times` | FAIL (1 failing): sessions: the stream preview builds from deltas and clears when the block lands and on result. 2026-12-21, 753aadc |
| shell | `app/check.sh --times` | pass (typecheck, 20 checks in DaemonFilesTest), 107 s |
| web | `app/check.sh --times` | pass (47 files: 1 classic, 48 modules; 73 tests), 33 s (22 s in page run) |
| page | `app/check.sh --page --times` | FAIL: 41/48 suites, 2040 checks, 1088 s, load 21 (machine was busy, may be flaky). Failing: menu 59/60 (close chat from the list), bigchat 14/17 (find goes to it, card lands on report, page exception timeout), preview 48/49 (bat theme colours), rail 108/109 (header menu), asks 92/93 (nothing moves on Send), bang 115/116 (queued !), find 52/53 (its page and those after it load) |
| full check.sh total | `app/check.sh --times` | exit 1, 167 s |

## Lint

| Check | Command | Result |
|---|---|---|
| none separate | web part's file/syntax check inside `app/check.sh` (web: 47 files) | pass |

## CI (.github/workflows/check.yml)

- changes: ubuntu-latest, detects which paths changed (shell, macos)
- linux: ubuntu-latest, npm ci, then checks (see file lines 62-100)
- macos: macos-26, `app/check.sh --shell` and `app/check.sh`

## Manual checks

none (user, 2026-12-21). Phases verify by `app/check.sh --page` and CI; the rest goes to deviations.md as not verified.

## Models for this run

From ~/.config/agent-harness/models-claude-code.md, confirmed by the user on 2026-12-02 in Claude Code.

| Tier | Agents | Model |
|---|---|---|
| fast | rearch-auditor | `sonnet` |
| default | rearch-phase | `opus` |
| strong | rearch-architect | `opus` |
