# Merge guard

`app/web/dev/merge-guard.mjs` fails in two cases:

- A merge loses a line that one side added and neither side removed. A hand-resolved conflict can take one side's version of a hunk and drop the other side's new lines; the merge commit then looks fine and the change is gone.
- A plain commit (one parent) takes back most of what one of the 10 commits before it did. A stale working copy committed over newer files does this with no merge involved.

Its test is `app/web/test/merge-guard.test.js`: throwaway repositories with a hand-resolved merge that drops a line, and a plain commit that puts back the file its parent changed.

## What counts as lost

For a merge M with parents P1 and P2 and their merge base B, per file that either side changed (`git diff --no-renames --name-only B P1`, and the same for P2):

1. Each file's lines are counted as a multiset: a line with content, trailing whitespace cut. Blank lines don't count.
2. For each line L that side S added (`count(S, L) > count(B, L)`), the count a clean three-way merge gives is `count(B, L)` plus both sides' changes to it. Changes in the same direction are one change made twice (a cherry-pick, both sides merging one branch), so the larger counts; changes in opposite directions add up.
3. L is lost by the number M is short of that count, at most the number S added.

A shortfall is not reported when:

| Case | Why it is not a loss | How the guard tells |
|---|---|---|
| The merge edited the line | A conflict resolved by hand often keeps a line with a number or a word changed (a renumbered decision) | A line M has that neither parent has looks like L: 60% or more of it is the same start and end, or the same words. Each such line excuses one lost line, best pairs first |
| Both sides changed the same base line | The conflict is one hunk both sides rewrote; the merge keeps either version | L looks like (as above) a base line the other side removed or changed |
| The other side deleted the file | A modify/delete conflict resolved as a delete | B has the file, the other side doesn't, and M doesn't rename it |
| The merge's message names the path | A merge that drops lines on purpose says so | A `Merge-guard-drops: <path>` line in the message; a path ending in `/` covers a folder |

Better than the message line: drop lines in a commit of their own after the merge. The guard then sees the merge keep them.

A renamed file is read at its new path in M (`git diff --find-renames --name-status B M`). A binary file, a submodule and an octopus merge (more than two parents) are not checked.

Each lost line is reported as `path:line  text  (added in <commit> <subject>)`: the line number is its first place in S's file, and the commit is `git blame --porcelain -L <n>,<n> S -- <path>`.

The guard counts lines, not places. A line moved to another file by the merge, or a line whose content also stands elsewhere in the file, can hide a loss or show one. Source: the algorithm in `lostLines`; "History check" below.

## What counts as taken back

For a plain commit C, the guard reads the patches of C and of the 10 commits before it along first parents (`git log --first-parent -n 11 -p -U0 --no-renames C`). Merges among the 10 count toward the 10 but are not compared; the merge check covers them. Per commit and per file, lines are counted as above, net of the whole commit: a line removed from one file and added to another is moved, not removed.

C takes back commit A, one of the 10, when all three hold:

| Test | Bound | Why |
|---|---|---|
| Lines C removes from a file that A added to it | at least 10 | A small fix-up of the commit before is normal work |
| The same, as a share of all lines A added | at least half | A follow-up that rewrites part of A is normal work |
| Lines C adds to a file that A removed from it, as a share of all lines A removed | at least half, when A removed any | Putting the old lines back is what a stale copy does; a rewrite writes new lines instead |

A commit that takes A back on purpose names A in its message: git revert's `This reverts commit <hash>.` line, or a `Drops: <hash>` line (7 to 40 hex characters, a prefix of A's hash). The guard then passes it and says so.

The report names A and its subject, the counts (`removes 71 of the 73 lines it added, puts back 12 of the 12 it removed`), and each line as `path:line  text`, the line number its first place in C's parent. The bounds are `WINDOW`, `MIN_LINES` and `SHARE` in `takenBack` (`app/web/dev/merge-guard.mjs`).

## History check

Main's history at a2487e6, 2026-12-21: 433 plain commits, 129 merges.

Plain commits: how many commits a bound flags, by the window N (one commit flagged once however many of the N it takes back). The incident row is 5191a05, which removed 71 of the 73 lines its parent 2b75b76 added and put back all 12 lines 2b75b76 removed.

| Rule | N=1 | N=2 | N=3 | N=5 | N=10 | 5191a05 |
|---|---:|---:|---:|---:|---:|---|
| removes at least 20 of A's lines | 12 | 17 | 22 | 28 | 34 | flagged |
| removes at least 10, and half of A's lines | 4 | 4 | 4 | 5 | 5 | flagged |
| the same, and puts back half of what A removed (the rule) | 2 | 2 | 2 | 2 | 2 | flagged |

The rule's two commits: 5191a05, and f0fc60a, a `git revert` of 9e2402f whose message names it, so it passes. False positives on main: none. The three the second row adds (follow-ups that rewrote their parent's new lines) put back none of the old lines.

Merges: `--range` over all of main flags 14 of the 129, all from before the guard existed. The four among the newest 50 (ef0c26b, ec6d1d7, 826e292, eac661c) dropped lines on purpose inside the merge; that the ten older ones did too is `unverified` (settled by reading each one's report with `merge-guard.mjs <rev>`). A full-history run takes about 2.5 minutes; a pull request's range takes seconds. Measured with the guard itself (`takenBack` over `git rev-list --no-merges main`; `--range <first>..main`).

## Where it runs

| Where | What it checks | Command |
|---|---|---|
| `app/check.sh`, part `merge` | The merge in progress (`MERGE_HEAD`) from the index, or the working tree for a path git hasn't resolved yet; else HEAD, a merge or a plain commit | `node app/web/dev/merge-guard.mjs` |
| CI job `merge-guard` (`.github/workflows/check.yml`), before `linux` | A pull request: every commit in `origin/<base>..HEAD`, the merge GitHub makes of it (`refs/pull/<n>/merge`) included. A push to main: every commit in `<before>..HEAD` | `node app/web/dev/merge-guard.mjs --range <a>..<b>` |
| By hand | One commit; the newest n commits of a branch | `merge-guard.mjs <rev>`, `merge-guard.mjs --last <n> [<ref>]` |

The pull request range matters: a bad merge of main into a feature branch makes the branch's side "remove" the line, so GitHub's merge of that branch looks clean. Checking each merge in the range finds it. A plain commit's 10 commits before it may lie outside the range; the full clone has them.

The job checks out with `fetch-depth: 0`: both sides of each merge and their base must be in the clone. In a shallow clone `git merge-base` finds none and the guard reports `no common base` and passes. That GitHub's pull request checkout with `fetch-depth: 0` has `origin/<base>` is `unverified`; the job's first run on a pull request settles it.

Output: one line `merge: pass (...)` or `merge: fail (...)`, the lost lines under it, the first 20 (`--all` for every one). Exit 0 pass, 1 fail, 2 usage or not a repository. Only read-only git commands run: `rev-list`, `rev-parse`, `merge-base`, `diff`, `cat-file --batch`, `blame`, `log`.

## Git facts it relies on

- `git cat-file --batch` answers `<spec> missing` for a path a revision lacks, and `<sha> <type> <size>` then the content for one it has; `:<path>` is the index's stage 0, which a path still in conflict lacks. Source: `git help cat-file`, `git help revisions`.
- `git rev-list --parents -n 1 <rev>` lists the commit then its parents. Source: `git help rev-list`.
- `git diff --cached <rev>` compares the index with a revision. Source: `git help diff`.
- `git log --first-parent -p` prints each commit's patch; with `-U0` a hunk holds only its `+` and `-` lines, a binary file only a `Binary files … differ` line. The guard reads no merge's patch. Source: `git help log`, `git help diff`; the test's repositories.

## Limits

- A plain commit that takes back less than half of a commit, or fewer than 10 lines, or that writes new lines in place of the old ones, passes.
- A stale copy over a commit more than 10 commits back, or over a commit on a merged branch's side (not on the first-parent line), passes.
- A commit that takes back a commit made only of additions needs only the first two tests (nothing to put back).
- The working tree's uncommitted changes are not checked; the commit is, once made.
