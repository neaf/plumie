# Working on Plumie

Read first:
- `docs/requirements.md`: the one source of truth for behaviour. It wins over the storyboards in `prototype/` (design history) and over every other doc. The look's source of truth is `app/web/css` and the running app: match it, don't redesign it.
- `docs/architecture.md`: modules, data flow, protocol, state ownership. Keep one owner per piece of state.
- The topic doc of the external system you touch: `docs/Claude Code transcripts.md`, `docs/Claude Code terminals.md`, `docs/Agent SDK.md`, `docs/Daemon files.md`, `docs/macOS.md`, `docs/WKWebView and AppKit.md`, `docs/highlight.js.md`.
- `docs/Page checks.md` before you write or change a page check; `docs/Merge guard.md` before you change the guard.

Commands (Node 22.13+ on PATH; `(cd app/backend && npm ci)` once):
- `app/check.sh --page`: must print five pass lines before any change is done (backend with its type check, shell, web, merge, page). `app/check.sh` alone skips the page checks.
- While you work: `app/check.sh --changed`, the fast parts, then only the page suites your change against `main` can break (CSS: the suites that read colours or layout, and `dark`; a suite's own file: that suite; a page module or the backend: every suite). Run the full `--page` once, before the merge; after a rebase, again only when the incoming commits touch your files.
- Merge guard: the `merge` line checks the merge in progress, or HEAD (a merge that lost lines one side added; a plain commit that takes back most of one of the 10 commits before it). Run it after resolving conflicts, before you commit the merge; `node app/web/dev/merge-guard.mjs --range main..HEAD` checks a branch. Drop lines on purpose in a commit of their own, not in the merge; a commit that undoes another names it (`git revert`'s line, or `Drops: <hash>`).
- Heavy page runs (`--page`, a `--changed` or `run.sh` of 6 suites or more) queue machine-wide, one at a time across worktrees; a newer commit of the same branch cancels the older run, which exits 75 (not a failure). `app/check.sh --queue` shows the queue.
- CI (`.github/workflows/check.yml`) runs the Linux gate on every push to `main` and every pull request; the macOS-only parts run only locally, with `app/check.sh`. Locally, use `--changed` or named suites.
- `app/web/dev/cdp/run.sh <suite> [<suite>…]`: one or more page checks. `--times` (on `check.sh` or `run.sh`) shows each part's seconds. `app/build.sh`: the app. `app/dev.sh [--script]`: the backend for a browser.

Rules for every change:
- Page checks run on chrome-headless-shell only. Never launch Google Chrome.app, Chrome for Testing or `build/Plumie.app` from a check, and use no macOS permissions (osascript, UI scripting, screencapture). Kill any browser you start.
- Each undocumented format or flag (transcript JSONL, pid files, the state-events flag, `daemon.json`) lives in one module, with its quirks in that module's topic doc and a test that pins it. Delete a workaround only after its fact is in the topic doc.
- Use the Agent SDK and the Claude Code CLI through their documented surface only (docs, typings, `--help`). Don't read minified or binary internals; settle what the docs leave open with one scripted check and record the shape, never values.
- The page stays plain ES modules: no build step, no import cycles, no `window` writes outside `test-api.js`. Page checks act through `window.__plumie` and the DOM.
- Visual rules that are easy to break:
  - Running things always move: linear, infinite, no pulse or fade on a running mark (other motion, such as layout tweens, is fine).
  - One way to do each thing.
  - A plum frame with grain, content on light cards by default, and a dark mode (`css/dark.css`) where the frame, with the sidebar on it, stays the darkest surface. Status colours keep their contrast on the frame.
  - Depth kept sharp: a blurred shadow only where the two main panels lie on the frame (the conversation card above the sidebar, its shadow across the open tab); every inner element raised by hard edges only (its 1px border, `--raise`, the `--hi` top and `--lo` bottom lines, `--bevel`); no thick or coloured left edge on any card.
  - 1px lines; no ALL CAPS; shape carries meaning, not only colour.

Notes: commit `.ai-notes/`; handover notes between sessions live there. An area that holds anything from the author's day job is kept out with `.git/info/exclude` instead.

Privacy:
- Never commit a transcript export, `spike/logs/` or anything from `~/.claude/sessions/` or `~/.claude/projects/`: they are real work transcripts. Fixtures and examples hold invented data only. Never read `~/.claude/sessions/*.key`.
- Don't resume, fork or message a session that a live Claude Code process has open (check `~/.claude/sessions/<pid>.json`).
- Keep the repo (github.com/neaf/plumie, private) as if public, building on any machine: no hard-coded folders, no scans of the home folder, and nothing from the author's day job in code, fixtures, docs or notes (employer, repos, colleagues, tickets, PR numbers, endpoints, session titles).
