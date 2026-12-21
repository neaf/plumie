# Merge guard

`app/web/dev/merge-guard.mjs` fails when a merge loses a line that one side added and neither side removed. A hand-resolved conflict can take one side's version of a hunk and drop the other side's new lines; the merge commit then looks fine and the change is gone. Its test is `app/web/test/merge-guard.test.js` (a throwaway repository with a hand-resolved merge that drops a line).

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

The guard counts lines, not places. A line moved to another file by the merge, or a line whose content also stands elsewhere in the file, can hide a loss or show one. Source: the algorithm in `lostLines`; history check below.

## Where it runs

| Where | What it checks | Command |
|---|---|---|
| `app/check.sh`, part `merge` | HEAD when it is a merge; the merge in progress (`MERGE_HEAD`) from the index, or the working tree for a path git hasn't resolved yet; else `merge: pass (not a merge)` | `node app/web/dev/merge-guard.mjs` |
| CI job `merge-guard` (`.github/workflows/check.yml`), before `linux` | A pull request: every merge in `origin/<base>..HEAD`, the merge GitHub makes of it (`refs/pull/<n>/merge`) included. A push to main: every merge in `<before>..HEAD` | `node app/web/dev/merge-guard.mjs --range <a>..<b>` |
| By hand | A merge commit; the newest n merges of a branch | `merge-guard.mjs <rev>`, `merge-guard.mjs --last <n> [<ref>]` |

The pull request range matters: a bad merge of main into a feature branch makes the branch's side "remove" the line, so GitHub's merge of that branch looks clean. Checking each merge in the range finds it.

The job checks out with `fetch-depth: 0`: both sides of each merge and their base must be in the clone. In a shallow clone `git merge-base` finds none and the guard reports `no common base` and passes. That GitHub's pull request checkout with `fetch-depth: 0` has `origin/<base>` is `unverified`; the job's first run on a pull request settles it.

Output: one line `merge: pass (...)` or `merge: fail (...)`, the lost lines under it, the first 20 (`--all` for every one). Exit 0 pass, 1 fail, 2 usage or not a repository. Only read-only git commands run: `rev-list`, `rev-parse`, `merge-base`, `diff`, `cat-file --batch`, `blame`, `log`.

## Git facts it relies on

- `git cat-file --batch` answers `<spec> missing` for a path a revision lacks, and `<sha> <type> <size>` then the content for one it has; `:<path>` is the index's stage 0, which a path still in conflict lacks. Source: `git help cat-file`, `git help revisions`.
- `git rev-list --parents -n 1 <rev>` lists the commit then its parents. Source: `git help rev-list`.
- `git diff --cached <rev>` compares the index with a revision. Source: `git help diff`.

## Limits

The guard checks merges only. A plain commit that copies older files over newer ones (a stale working copy committed) reverts lines with no merge involved; the guard does not see it.
