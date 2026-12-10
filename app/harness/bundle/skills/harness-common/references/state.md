# Run state

What every long-running harness skill keeps so a new session can resume. The files stay per skill. This is the minimum each one holds.

## Where run state lives

All run state lives under one root, `.ai-notes/`, one area per line of work (the user, 2026-12-10: "I think the attack plan should be in ai-notes… no need for two root folders."). A skill's work folder is an area like any other, so the session log, the handoff, the oracle and the private-state rule below work on it unchanged.

| Skill | Area | Resume file |
|---|---|---|
| rearchitect | `.ai-notes/rearch/` | `STATE.md` (models table in `baseline.md`) |
| attack-plan-create | `.ai-notes/<slug>/` | `STATE.md` |
| attack-plan-milestone-execute, qa-session, any ai-notes area | `.ai-notes/<area>/` | `README.md`, section "State (start here)" |
| storyboard | none | none (below) |

- An attack plan is its own area, with its files at the area's top (`STATE.md`, `gates.json`, `ledger.md`, `sources/`, `draft/`, `audit/`) beside the area's `sessions.md`. Its slug names the project, and the notes of building it go in separate areas (`.ai-notes/<project>-<milestone>/`), so the plan never shares a folder with other notes and needs no subfolder. Its names do not collide with the area files of the ai-notes skill.
- A rearchitecture is the area `rearch`: one run per repository at a time, so the skills and the resume prompt find it without a project name.
- In an area that is a skill's work folder, `STATE.md` is the entry point the ai-notes skill otherwise gives `README.md`; the area has no `README.md` of its own.

## Moving old run state

Runs started before 2026-12-10 sit in `.attack-plan/<slug>/` or `.rearch/`. At its start, a skill that keeps run state runs, from the repo root:

```sh
/usr/bin/python3 -I <harness-common>/scripts/run_state.py attack-plan <slug>    # or: run_state.py rearch
```

`<harness-common>` is this library's folder, `../harness-common` from a skill's folder. It prints one line, and its second word is the folder to use: `use` (the run is at the new place), `new` (no run yet: create it there), `moved` (it moved the old folder), or `kept` (it did not; the folder named is the old one). Say a `moved` or `kept` line to the user as it is, in one line.

- It moves the old folder only when no run is at the new place, with `git mv` when git tracks the folder (the rewrites staged with it) and a plain move when it does not. It rewrites the paths inside the moved files that point at the old place, absolute or relative, and updates `.git/info/exclude`: a folder that was private gets the line `.ai-notes/<area>/` unless `.ai-notes/` is already ignored, and an old line goes once nothing is left under it.
- It never moves a folder another live session uses: a running Claude Code process (`~/.claude/sessions/<pid>.json`, [Claude Code.md](../topics/Claude%20Code.md) "Transcripts and session ids") other than this one, listed in the run's `sessions.md`, or working in this repo with the old folder named in its transcript. Then it prints `kept`, and the skill reads and writes the old folder for this session; the next start tries again.
- A name in both places also keeps the old folder; tell the user which files clash.
- The scripts that take a run folder (`gate.py`, `check_draft.py`, `share.py`) take either place, so a kept run works as before.

## Minimum

1. A `Next:` line, or a fenced `Next prompt` block, that a new session can act on alone.
2. A `Models for this run` table when the skill spawns subagents.
3. Facts and decisions the next session needs, each written once.

## Models for this run

A heading named `Models for this run`, one line with the tool and the date the user confirmed it, then the table:

```markdown
## Models for this run

Confirmed by the user on <date> in <tool>.

| Tier | Model |
|---|---|
| fast | `<value>` |
| default | `<value>` |
| strong | `<value>` |
```

- `<value>` is what the tool takes: on Claude Code an alias from the Agent tool's `model` parameter, on opencode a `provider/model` id from `opencode.py models`. A label may stand outside the backticks.
- More columns, such as the agents per tier, are allowed. `opencode.py apply-tiers` reads the Tier and Model columns.
- A resume in another tool runs the gate again ([model-tiers.md](model-tiers.md)).

## Private state

State is private by default: it stays out of the repository unless the project says to commit it (the user, 2026-12-03: "yes, private by default"). The skills write state in one folder, `.ai-notes/`, and in its areas, `.ai-notes/<area>/`.

1. **The first write.** When a skill first creates an area in a repo, and neither 2 nor 3 applies, it runs `git check-ignore -q .ai-notes/<area>/` from the repo root. Exit 1 means nothing ignores it yet (`.gitignore`, `.git/info/exclude`, the global gitignore): add the line `.ai-notes/` to the file that `git rev-parse --git-path info/exclude` names. Never edit `.gitignore` or the global gitignore. The exclude file covers every worktree of the repo and is never shared (`../topics/git.md` "`.git/info/exclude` and worktrees").
2. **Opting in.** A project commits its notes when its `AGENTS.md` or `CLAUDE.md` at the repo root holds the phrase ``Commit `.ai-notes/` ``. Then the skill adds no exclude line and commits each area with the work it records, a skill's work folder included.
3. **Already committed.** When `git ls-files .ai-notes/` lists files, git tracks the notes: leave them as they are, add no exclude line and untrack nothing. Say so once in the reply, for example "`.ai-notes/` is committed in this repo, so the notes go into git."
4. **One area kept out.** In a repo that commits its notes, an area stays private with its own line `.ai-notes/<area>/` in the exclude file: when the project's rules or the user say so (an area from the author's day job in a public repo), and when a private run moves in ("Moving old run state"). Check with `git check-ignore -q .ai-notes/<area>/` before writing, and commit nothing from an ignored area.

Private state reaches a colleague on another machine through `/handoff --share` (the handoff skill), never through git.

## Single-spawn skills

A skill with one spawn per use and no resume file of its own (storyboard):

- When the work has an ai-notes area, the `Models for this run` table and the `Next:` line go in its "State (start here)" section.
- Otherwise the tier gate runs in the session, and the hand-over ends with a fenced resume prompt that names the output path.

## Stopping

Stop near 70% of the context window, and whenever the user asks. Write the resume file first, then print the `Next prompt`.
