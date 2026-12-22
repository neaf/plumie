# History scrub, and the checks the rearchitecture left for the author

Goal: no commit in any ref of github.com/neaf/plumie holds day-job data (requirement FR-TOOL-12, author decision 2026-12-21). It is the rearchitecture's last step (its Phase 27), split out here when `.ai-notes/rearch/` was deleted on 2026-12-22.

## State (start here)

2026-12-22: not started. Waits for the author's go. The rearch branch `rearch/2026-12-21` was fast-forwarded into local main (e0fa0ad, author's OK 2026-12-22); origin/main is still 753aadc. Main must not be pushed until the scrub is done.

- Author: say go, and choose how to treat GitHub's cached old objects (ask GitHub support to purge them, or accept the risk).
- Agent: on go, build the replace list, freeze main, rewrite, verify, push with the author's OK. The repo has 67 extra worktrees under `.claude/worktrees/` and 141 local branches: list them and settle with the author which survive the rewrite (most are finished subagent branches).

Decisions (author, 2026-12-22):
- Scrub with filter-repo, keep the history (not a squash); unsigned rewritten commits are fine.
- Force-push main and the tags; delete every other GitHub branch. Accept the risk of GitHub's cached old objects (no purge request).
- Locally keep main only: remove the 67 extra worktrees (none had uncommitted work, checked 2026-12-22) and the other branches.
- Also scrub three uncertain items in history: a session title and a policy file name in the old prototype page, and the cloud provider's name and model ids; main's last commit restores main's exact tree, which needs the provider name.

Done 2026-12-22: backup of all 147 refs in `~/dev/plumie-backup-2026-12-22/` (bundle and mirror clone). First pass verified by the orchestrator: 471 matching lines in the old history, 0 after; main's tree unchanged; one email address. The pass also mapped 122 commits' employer-domain emails to the private address.

Done 2026-12-22: second pass verified by the orchestrator (0 listed strings in every commit but main's last, which restores main's tree; tree identical). Local repo switched: 67 worktrees and 140 branches removed, the `synopia` remote removed, main and both tags on the rewritten history. GitHub had only `main` (no tags, no open pull requests).

Next: force-push main and the two tags, watch CI, then expire the reflog and `git gc --prune=now` locally.

## Where the facts are

The run's notes are deleted from the tree; read them at commit b9075c0 (`git show b9075c0:<path>`):

- The plan: `.ai-notes/rearch/phases.md`, section "Phase 27: History scrub". It lists the freeze, `git filter-repo --replace-text` on a fresh mirror clone over all refs, re-signing, the force push, and the verify steps.
- The kinds of strings to replace: `.ai-notes/rearch/audit/web-look.md` B6 and Q3, `audit/docs-requirements.md` S10 and Q3, `audit/daemon-and-shell.md` D17, `audit/design-history-2.md` L3.
- Everything a phase could not verify: `.ai-notes/rearch/deviations.md`, the "Not verified" list of each phase.

## Facts

- The replace list from 2026-12-22 (`/tmp/plumie-scrub/replace.txt`, 50 lines) is gone: the temp folder was cleared. Rebuild it outside the repo; never commit it or paste its strings into notes.
- Three commit messages also hold day-job strings, so the rewrite needs `--replace-message` too.
- Strings that only older commits hold are not in any list yet: grep `git log --all -p` for the audits' kinds of strings before the rewrite.
- Refs to rewrite include the tags `rearch-base` and `rearch-base-2026-12-21`: they hold the old files.
- Commit signing: `user.signingkey` names the private key file `~/.ssh/id_rsa`, so `ssh-keygen` asks for its passphrase in a shell without a terminal. The same key is in the ssh agent: `git -c user.signingkey=$HOME/.ssh/id_rsa.pub commit …` signs through the agent (verified 2026-12-22, f0fdeb1).

## For the author, in the built app (not verified by checks)

- The backend log stays at `~/Library/Logs/Plumie/backend.log`.
- Hover, focus and the running marks' motion in WKWebView; idle CPU; the page while the window is hidden.
- The Dock badge while a menu is open; Stop All Work during a daemon start waits up to 20 s, then asks.
- The GitHub Dark colours in the file preview.

## Lessons

- The built app runs the backend from the working tree (`build/Plumie.app/Contents/Resources/config.json`). When the tree's backend drops an option the old shell passes (Phase 8 dropped `--app`), the installed app cannot start its backend: rebuild with `app/build.sh` and relaunch (2026-12-22).

## Sessions

[sessions.md](sessions.md)
