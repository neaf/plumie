# Plumie

A macOS app for Claude Code chats. One window shows every chat, tells you which one needs you, and lets you talk to Claude in any of them. Plumie uses your Claude Code login and settings, so a chat costs what it costs in the terminal.

## You need

- macOS 26 or later.
- The Xcode command line tools: `xcode-select --install`.
- Node 22.13 or later on your PATH. Check with `node --version`.
- [Claude Code](https://docs.claude.com/en/docs/claude-code), installed and logged in. Check with `claude --version`, then run `claude` once and log in if it asks.
- Access to the private repo `neaf/plumie` on GitHub, through an SSH key or the [GitHub CLI](https://cli.github.com) (`gh auth login`).

## Install

```sh
git clone git@github.com:neaf/plumie.git ~/dev/plumie
cd ~/dev/plumie
(cd app/backend && npm ci)
app/build.sh
open build/Plumie.app
```

`app/build.sh` prints `build: pass` and the app's path when it succeeds. To keep Plumie in the Dock, right-click its icon while it runs and choose Options, then Keep in Dock.

The first window asks you to pick a folder. Your chat works in that folder.

## Update

```sh
cd ~/dev/plumie
git pull
(cd app/backend && npm ci)
app/build.sh
```

Quit Plumie with ⌘Q, then open `build/Plumie.app` again. Chats keep running while the app is closed. The background service that runs the chats restarts itself with the new code when no chat is busy. To restart it at once, choose **Restart Backend Now…** in the app's menu.

## Use

- **New chat** (⌘N) asks for a folder first. After you pick one, the chat stays in the sidebar.
- **Open chat** finds an earlier chat by its title, its folder or its Claude Code session id.
- Type `/` first in the message box for the list of actions and skills. Type `!` first to run a shell command in the chat's folder.
- The arrow next to **Close chat** opens the chat's menu: Find (⌘F), Rename, Move to group, Change model, Change mode and Connections.
- ⌘+ and ⌘− zoom, and ⌘0 goes back to actual size.
- ⌘Q quits the app. Your chats keep running.

The sidebar shows what each chat does: Working, Needs you (Claude asks a question or a permission), Waiting for Claude (a helper or a command still runs), Stopped or Failed. A chat with nothing to show has a still grey square.

## The bundled skills

Every chat gets a set of skills and working rules from [agent-harness](https://github.com/neaf/agent-harness), pinned in `app/harness/`. Type `/harness:` in the box to list them.

You can also use the same skills in Claude Code outside Plumie. To do that on a new machine:

```sh
git clone git@github.com:neaf/agent-harness.git ~/dev/agent-harness
/usr/bin/python3 -I ~/dev/agent-harness/install.py
```

## Where Plumie keeps its files

- The app's own state is in `~/Library/Application Support/Plumie/`.
- The chats are Claude Code's own sessions, in `~/.claude/projects/`.
- A chat with a new folder works in `~/Plumie/`.

## Work on Plumie

Plumie is a Swift shell (`app/shell/`) that shows a web page (`app/web/`) in a WKWebView, and a Node backend (`app/backend/`) that runs the chats through the Claude Agent SDK and keeps running when the app quits. The page also runs in a browser.

### Run without the app

```sh
app/dev.sh            # real chats, state in app/.dev-state/; prints the URL to open
app/dev.sh --script   # the scripted SDK over a copy of the test fixtures, no model calls
```

`app/dev.sh` doesn't pick up backend changes: restart it after one. Page changes show on reload. In the app, a backend or page change takes effect once nothing runs, or at once with **Restart Backend Now…** ([Daemon files](docs/Daemon%20files.md#handover)).

### Test

```sh
app/check.sh                  # backend type check and tests, shell, page unit tests, merge guard: one line each
app/check.sh --page           # the same, then every page check: five pass lines
app/check.sh --changed        # the fast parts, then only the page checks your change can break
app/web/dev/cdp/run.sh keys   # one page check (the list is at the top of run.sh)
```

Page checks run on Playwright's chrome-headless-shell only, so no window takes focus ([Page checks](docs/Page%20checks.md)). CI runs the full set on every push to `main` and every pull request.

### The bundled harness

`app/harness/bundle/` is a pinned copy of agent-harness, loaded as the plugin `harness` by every chat. `app/harness/pin.sh <checkout>` pins a newer one; `app/.harness-live` builds against a live checkout ([Agent SDK](docs/Agent%20SDK.md)).

### Docs

- [docs/requirements.md](docs/requirements.md): what Plumie does, with every decision and what is not planned. It wins over everything else.
- [docs/architecture.md](docs/architecture.md): modules, data flow, protocol, files and who owns each piece of state.
- One doc per outside system: [Claude Code transcripts](docs/Claude%20Code%20transcripts.md), [Claude Code terminals](docs/Claude%20Code%20terminals.md), [Agent SDK](docs/Agent%20SDK.md), [Daemon files](docs/Daemon%20files.md), [macOS](docs/macOS.md), [WKWebView and AppKit](docs/WKWebView%20and%20AppKit.md), [highlight.js](docs/highlight.js.md), [Page checks](docs/Page%20checks.md), [Merge guard](docs/Merge%20guard.md).
- `prototype/`: design storyboards, kept as history.
- [AGENTS.md](AGENTS.md): rules for changing the code.

[MIT](LICENSE). The bundled fonts in `app/web/fonts/` keep their own SIL Open Font License files.
