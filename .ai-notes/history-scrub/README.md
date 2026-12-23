# History scrub, and the checks the rearchitecture left for the author

Goal: no commit of github.com/neaf/plumie holds day-job data (requirement FR-TOOL-12, author decision 2026-12-21). It was the rearchitecture's last step (its Phase 27), split out here when `.ai-notes/rearch/` was deleted on 2026-12-22.

## State (start here)

2026-12-23: the author force-pushed main (dd01dd96); GitHub holds only HEAD and main. CI fixes pushed on top (49d0e935, 734d2c79): linux job green on 734d2c79 (run 51298392327); the macOS job was cancelled twice because no hosted macOS runner took it ("not acquired by Runner of type hosted", capacity), so its first real run is still to come. Local repo: only `main`, one worktree.

2026-12-23 (author): no paid GitHub minutes: the macOS CI job is removed (e0ff4e59); the macOS-only parts run only in the Mac's `app/check.sh`. CI on e0ff4e59 green (run 51390114683: linux, merge-guard). `/tmp/plumie-scrub/` deleted.

- Author: run `git reflog expire --expire=now --all && git gc --prune=now` (a hook blocks it from agent sessions); later delete `~/dev/plumie-backup-2026-12-22/`, the only copy of the old history.

Decisions (author, 2026-12-22):
- Scrub with filter-repo, keep the history (not a squash); unsigned rewritten commits are fine.
- End with only a clean `main`, locally and on GitHub: no other branch, no tag. Accept the risk of GitHub's cached old objects (no purge request).
- Remove the 67 extra worktrees (none had uncommitted work, checked 2026-12-22) and the other local branches.
- Also scrub three uncertain items in history: a session title and a policy file name in the old prototype page, and the cloud provider's name and model ids. Main's last scrub commit ("Docs and code: the cloud provider's model ids main's code needs") restores main's exact tree, which needs the provider name.

Verified by the orchestrator 2026-12-22:
- Backup of all 147 refs before the rewrite, in `~/dev/plumie-backup-2026-12-22/` (a bundle and a mirror clone). It is the only place the old history and the old hashes live.
- The old history had 471 lines matching the list's literals; the rewritten history has 0 in every commit but main's last scrub commit (2 lines: the provider name, on purpose).
- Main's tree is byte-identical to the tree before the rewrite. Every commit has one email address, the private one (122 commits had the employer's domain).
- GitHub had only `main` before the push: no tags, no pull refs, no open pull requests.

## Where the facts are

The rearchitecture's notes are deleted from the tree; read them at commit d2bf7cfc (`git show d2bf7cfc:<path>`):

- The scrub plan: `.ai-notes/rearch/phases.md`, section "Phase 27: History scrub".
- The kinds of day-job strings: `.ai-notes/rearch/audit/web-look.md` B6 and Q3, `audit/docs-requirements.md` S10 and Q3, `audit/daemon-and-shell.md` D17, `audit/design-history-2.md` L3.
- Everything a phase could not verify: `.ai-notes/rearch/deviations.md`, the "Not verified" list of each phase.

## Facts

- The replace list (58 lines, literals and regexes) and the mailmap are at `/tmp/plumie-scrub/`, outside the repo. Never commit them or paste their strings into notes; the temp folder may be cleared.
- Commit signing: `user.signingkey` names the private key file `~/.ssh/id_rsa`, so `ssh-keygen` asks for its passphrase in a shell without a terminal. The same key is in the ssh agent: `git -c user.signingkey=$HOME/.ssh/id_rsa.pub commit …` signs through the agent (verified 2026-12-22, 4ff73b18).

## For the author, in the built app (not verified by checks)

- The backend log stays at `~/Library/Logs/Plumie/backend.log`.
- Hover, focus and the running marks' motion in WKWebView; idle CPU; the page while the window is hidden.
- The Dock badge while a menu is open; Stop All Work during a daemon start waits up to 20 s, then asks.
- The GitHub Dark colours in the file preview.

## Lessons

- The built app runs the backend from the working tree (`build/Plumie.app/Contents/Resources/config.json`). When the tree's backend drops an option the old shell passes (Phase 8 dropped `--app`), the installed app cannot start its backend: rebuild with `app/build.sh` and relaunch (2026-12-22).
- A hook blocks `git push --force` from agent sessions, subagents included: the author runs force pushes.

## Sessions

[sessions.md](sessions.md)
