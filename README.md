# Plumie

A macOS app for Claude Code chats. One window shows every chat, tells you which one needs you, and lets you talk to Claude in any of them. Plumie uses your Claude Code login and settings, so a chat costs what it costs in the terminal.

## You need

- macOS 26 or later.
- The Xcode command line tools: `xcode-select --install`.
- Node 22.13 or later on your PATH. Check with `node --version`.
- [Claude Code](https://docs.claude.com/en/docs/claude-code), installed and logged in. Check with `claude --version`, then run `claude` once and log in if it asks.
- Access to the private repo `neaf/plumie` on GitHub, through an SSH key or the [GitHub CLI](https://cli.github.com) (`gh auth login`).
- Optional: [bat](https://github.com/sharkdp/bat) (`brew install bat`), for highlighted file previews.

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

## More

To work on Plumie itself (checks, the page checks' browser, the CI), see [DEVELOPMENT.md](DEVELOPMENT.md).

[MIT](LICENSE). The bundled fonts in `app/web/fonts/` keep their own SIL Open Font License files.
