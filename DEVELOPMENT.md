# Developing Plumie

For working on the code. To install and use the app, see [README.md](README.md). Rules for agents and people changing the code are in [AGENTS.md](AGENTS.md).

Plumie is a thin Swift shell (`app/shell/`) hosting a web page (`app/web/`) in a WKWebView, and a Node daemon (`app/backend/`) that runs the sessions through the Claude Agent SDK and outlives the app. The page also runs in a browser.

## Run without the app

```sh
app/dev.sh                        # real sessions, state in app/.dev-state; prints the URL to open
app/dev.sh --script               # the scripted SDK over a copy of the fixture tree, no model calls
```

The daemon is found through `<state-dir>/daemon.json`, or started detached, with its output in `<state-dir>/daemon.log` ([Daemon files](docs/Daemon%20files.md)). `app/dev.sh` doesn't update itself: restart it after a change.

In the app, backend changes take effect without a relaunch: the daemon hands over to a new one once nothing runs ([Daemon files](docs/Daemon%20files.md#handover)); "Restart Backend Now…" in the App menu does it at once. Page changes show after "Restart Backend Now…" or a relaunch.

## A test app on its own state

The recipe, its environment variables and the shell's debug output are in [Daemon files](docs/Daemon%20files.md#a-test-app-on-its-own-state).

## Check

```sh
app/check.sh                      # backend type check and tests, shell typecheck and DaemonFilesTest, page scripts and unit tests, merge guard: one line each
app/check.sh --page               # the same, then every page check; must print five pass lines
app/web/dev/cdp/run.sh keys       # one page check over chrome-headless-shell (the list is at the top of run.sh)
app/web/dev/compare.sh            # screenshots of the page next to the prototype
app/backend/test/upgrade.sh       # opt-in: a daemon from tag rearch-base hands over to this tree
```

Page checks run on Playwright's chrome-headless-shell only, so no window takes focus ([Page checks](docs/Page%20checks.md)).

## The bundled harness

`app/harness/bundle/` is a pinned copy of agent-harness, loaded by every session Plumie runs as the plugin `harness`. How to pin a newer one, or build against a live checkout, is in [Agent SDK](docs/Agent%20SDK.md#the-bundles-format).

## The prototype

`prototype/app.html` is the UI reference. It reads `transcripts.js` and `menu.js` beside it; `app/web/dev/compare.sh` builds both from the invented test fixtures into a copy of the page:

```sh
app/web/dev/compare.sh
open /tmp/plumie-compare/proto/prototype/app.html
```

Test states for the "needs you" card: add `?demo=ask`, `ask6`, `multi`, `permission` or `plan` before the `#<session-id>`, for example `app.html?demo=ask6#22222222`.

## Docs

| Path | What it is |
|---|---|
| [docs/plumie-requirements.md](docs/plumie-requirements.md) | Plumie's behaviour and its dated decisions |
| [docs/requirements.md](docs/requirements.md) | The behaviour spec (R-numbers), with the choices that were rejected and why |
| [docs/functional-requirements.md](docs/functional-requirements.md) | The same behaviour as FR ids, the decisions, and the known gaps |
| [docs/architecture.md](docs/architecture.md) | Modules, data flow, threading, protocol, files, state.json, ownership, FR-to-module map |
| [docs/Claude Code transcripts.md](docs/Claude%20Code%20transcripts.md) | The JSONL transcript format as Plumie reads it |
| [docs/Claude Code terminals.md](docs/Claude%20Code%20terminals.md) | Pid files, terminal-held sessions, the take-over, ptys |
| [docs/Agent SDK.md](docs/Agent%20SDK.md) | How Plumie drives the SDK, its quirks, the scripted SDK, live runs |
| [docs/Daemon files.md](docs/Daemon%20files.md) | daemon.json, lock, exit codes, log, lifecycle, handover |
| [docs/macOS.md](docs/macOS.md) | PATH, login shell, signals, `ps`, `footprint`, `taskpolicy`, `script`, privacy folders, `fs.watch`, `open`, `sips`, file locks |
| [docs/highlight.js.md](docs/highlight.js.md) | The file preview's highlighter: languages, line splitting, colours, time bound |
| [docs/WKWebView and AppKit.md](docs/WKWebView%20and%20AppKit.md) | Title bar, keys, links, CSP and WebKit features |
| [docs/Page checks.md](docs/Page%20checks.md) | The headless page checks, the `__plumie` test API, fixtures, CI |
| `prototype/app.html` | The UI reference |
| `prototype/*-storyboard.html`, `prototype/storyboards/` | Design storyboards (design history; the requirement docs win) |
| `app/web/icon/` | App icon and favicon, rendered from `icon.svg` by `node app/web/dev/icon.mjs`; the build and the prototype read it |
| [AGENTS.md](AGENTS.md) | Rules for working on the code |
| `.ai-notes/` | Handover notes between sessions |

## Privacy

Fixtures, storyboards and prototype data are invented. Never commit `prototype/transcripts.js` or anything from `~/.claude/` (see [AGENTS.md](AGENTS.md)).
