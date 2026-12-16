---
name: qa-session
description: Builds, reworks and checks the QA session page for a feature milestone: the script a team walks through live on a deployed test environment with seeded users and data, one person driving and the others watching. People read the page, so by the global rule it is a self-contained HTML page designed for that milestone with the frontend-design skill. Use when preparing, reworking, verifying or editing during a live session a QA script, walk-through or test-session page, or when a feature milestone needs a QA session before it merges.
---

# QA session

Before a milestone merges, the team walks through it together on a test environment (review app or staging) with seeded users and data. One person drives; the others watch. The page is the script: the setup for the lead developer, the scenarios with their expected results, and a place for what the team finds. The driver reads it with the app open, so every step must work without help.

The skill maintains two kinds of documents, each in the format the global rule gives its reader:

- **For people:** the page, read by the driver and the team. It is one self-contained HTML page designed for that milestone with the `frontend-design` skill. There is no template: "Page" below holds the goals every page meets.
- **For agents:** the session folder ("Session folder" below), in markdown, and the briefs.

[writing-craft](../writing-craft/SKILL.md) is mandatory before drafting and before any review of the page. This skill adds what is specific to QA pages and the process around them. It does not repeat the craft rules.

`<skill>` below is the folder holding this file. Run scripts with `/usr/bin/python3 -I`.

## Inputs

The page is derived from sources, never from the conversation. Each input is needed unless marked optional. Ask for a missing one, one question at a time, with its default.

1. **Spec or plan** of the milestone: what changes, for whom, what stays the same. Required.
2. **Code under test:** the branch or pull request, read at a recorded commit, with the permission and display code the checks depend on. Required.
3. **Seed:** the script or task that creates users, roles and data, and its printed output. Required: without it no check can be verified.
4. **Environment:** URL, deployed build, feature switch (its UI label and how to set it), how each seeded user signs in. Required.
5. **Personas and order.** Default: the feature switch off and the roles that must see no change first, so a late session skips neither; then the most powerful persona, the new role and its edge cases.
6. **Open product decisions.** Each scenario whose result depends on one says so in its Context line. Default: none.
7. **Where the page goes** (optional): a folder, by default `docs/qa/<slug>/` in the feature's repository. The format follows the global rule. See "Publishing" below.

## Sizing

One page covers one release unit, the work that ships as one release ([Release units](../attack-plan-create/references/executable-plan.md) in attack-plan-create). The session lasts about one hour: one feature area, 3 to 5 personas, 8 or 9 scenarios, 30 to 40 checks. The setup is done before the hour. When the spec needs more, tell the user and propose to split the unit; do not cut the safety scenarios (the switch off, the roles that must see no change) to make it fit.

## Modes

Load the `ai-notes` skill: this run's notes live in `.ai-notes/<area>/`, and this session logs itself there.

Pick the mode from the state, then say which one runs in one line. In every mode, load the `ai-notes` skill and add this session's line to the session folder's `sessions.md` ("Session log"). Create the file if it's missing.

- **Create:** no page yet. Full derivation, verification, publish.
- **Rework:** the page exists and no session is running. The whole script is re-derived in fresh subagents that never see the previous page. Then the carry-over and a change report.
- **Live edit:** a session is running and the driver is on the page. Small targeted edits only, state preserved. No rebuild.

Never rebuild a page that has ticks or findings without asking the user first.

## Session folder

`.ai-notes/qa-<slug>/`, following the ai-notes skill (its README, its writing rules, one fact in one place) and, when you create `.ai-notes/`, [state.md](../harness-common/references/state.md) "Private state":

- `README.md`: goal, links (test environment, feature, publishing target), files, to-do, open questions, lessons.
- `sources.md`: each source with its path, the code's commit, the seed command, the environment build, the publishing target and its page location, and "Tool notes".
- `decisions.md`: each decision the user made about the page, with the date and their reason. The rework reads it first; a decision in it survives every rework unless the user changes it.
- `rework-log.md`: one dated section per rework: what changed, and the source or decision behind each change.
- `derivation.md`: the Builder's source for each check. The Verifier never reads it.
- `sessions.md`: the session log (ai-notes "Session log").

The page never holds this history. The README's "State (start here)" section holds the `Models for this run` table and the `Next:` line ([state.md](../harness-common/references/state.md)).

## Create

1. Check the required inputs. Stop and ask for any that is missing.
2. Record `sources.md`: commit SHAs, seed command, environment build, feature switch, publishing target.
3. Run the **Builder** brief (`references/briefs.md`) with the sources and `decisions.md`. It writes the page and a derivation file: each check and the source that settles it.
4. Run `/usr/bin/python3 -I <skill>/scripts/check_page.py <page> -v` and fix every FAIL.
5. Run the **Verifier** brief: a fresh reader, given only the page and the sources, checks every fact and does a cold read as the driver. Fix each wrong check. Label each unverifiable check on the page `unverified`, with the check that would settle it.
6. Show the user the shape of the page (scenarios, checks, unverified checks) and the Verifier's counts. Publish after the user's go-ahead ("Publishing" below), then run `check_page.py` once more on the published copy.

The setup comes from `references/setup-checklist.md`. The page's goals and the writing of scenarios and checks come from "Page" below.

## Rework

1. Read `decisions.md`, `sources.md` and the last entry of `rework-log.md`.
2. Copy the current page, read from its publishing target, to `.ai-notes/.qa-previous/<slug>.html`. It sits outside the session folder, so no subagent pointed at the notes reads it. It is kept for steps 5 and 6 only. Never give its path to a subagent.
3. Run the **Builder** brief again with the sources, the decisions and the current version of this skill's references. Its page goes to a new working file, not over the current page.
4. Run `check_page.py` and the **Verifier** brief on the new page, as in Create.
5. Carry over the live state (`references/briefs.md` "Carry-over"). Ticks and findings are matched by scenario title and check text. A tick carries over only when the check still means the same thing; otherwise it is removed and the reply says why. Findings the user asked to keep are copied into the findings place with their original wording, and `check_page.py` then runs with `--live`. Nothing else moves.
6. Compare the new page with the previous copy and write the change report in `rework-log.md`: scenarios added, removed or reordered; checks changed, with old and new wording and the source or decision behind each; ticks removed. Show the user the report in one table.
7. Ask for review. Publish after the go-ahead. Then delete the copy in `.ai-notes/.qa-previous/`: the change report and the published page keep what it held.

## Live edit

- The page is the record of the session. Ticks and findings go into it as the team calls them out: a tick is the expected result's checkbox marked `checked`, and a finding is one new entry in the findings place. A tick the driver makes in a browser lives only in that browser, so the edit to the file is what counts.
- Change only what the team asked for, or a check the session proved wrong. One edit per finding.
- Keep every tick and finding. When a check changes meaning, untick it and say in one line what changed and why.
- Record a decision the user makes in `decisions.md` with the date.
- Run `check_page.py <page> --live` after the edit. No rebuild, no rework until the session is over. If a new fact is needed, verify it in one narrow fact check.

## Page

There is no template. Each page is designed for its milestone with the `frontend-design` skill: graphic design, typography, page layout and typesetting chosen for the people in the room, who follow one driver on a shared screen, and for the driver, who reads it with the app open and busy hands. Three personas over one flow, twelve scenarios across two apps, and a session that is mostly setup each call for a different page. Let the content choose the form, then check it against [writing-craft](../writing-craft/SKILL.md) section 2. Without `frontend-design`, design for the same goals by hand.

Whatever the form, the page reaches these goals:

- **Setup for the lead developer,** kept out of the driver's way (folded, or apart from the scenarios): the environment and its build, the feature switch, the seed command and the values it printed, the seeded users and how they sign in. Built from `references/setup-checklist.md`; each item states the result of a check already run.
- **Scenarios one person drives** while the others watch, one persona at a time. Default order: the feature switch off and the roles that must see no change, then the most powerful persona, the new role and its edge cases. Each scenario carries all the context its driver needs: the persona and the seeded user's email, where to start (a real URL or screen), the context, then one action per step. Each step that shows something has its expected results beside it.
- **Context before the first step:** the data the results depend on, the difference from the previous scenario, and any surprise with its reason (an environment gap, production behaviour kept on purpose, real data next to seeded data). A result that depends on an open product decision says so here: what the environment does now, and that it may change.
- **Expected results the driver can tick.** One fact the driver can see per result, under the step that shows it; two facts become two results. Each is derived from the code and the seed and verified before it is written. An unverified one is labeled `unverified` with the check that would settle it, never written as a plain result.
- **A place for findings,** empty when the page is built: no table, no placeholder text. The team adds one entry per finding during the session.
- **Live edits stay small** ("Live edit" above): the layout lets one result be ticked and one finding be added without touching anything else.
- **One file, offline:** inline CSS and JS, images as `data:` URLs, no network request, opens by double-click. Links go to the test environment by absolute URL, or to a place on the page.

The words:

- Every value the driver needs is resolved on the page before the session: real URLs, real ids, real emails.
- Every on-screen word is the exact label that scenario's persona sees, in their UI language, traced to the code that renders it. No paraphrase. Mark an exact label as code (`<code>`) when it looks like an id or a date word (`Q4 Budget`, `Today`). Prose is US English.
- No internal reference ids (spec rules, decision or question ids): name the case. Scenario numbers are allowed. No bare "today" or "now": say "on production" or "in this test environment". No history from earlier sessions.
- The seed makes every scenario possible. A seed gap is fixed in the seed, with a test.

### What the checker reads

`check_page.py` reads the page's parts, never its layout. The page marks them with `data-qa` attributes, on any element the design uses:

| Part | Mark |
|---|---|
| The setup | `data-qa="setup"` |
| A scenario | `data-qa="scenario"`, holding one `data-qa="persona"` (with the seeded email) and its `data-qa="expected"` results |
| A ticked result | a checked checkbox inside its `data-qa="expected"` element, or on it |
| The findings place | `data-qa="findings"`, each entry `data-qa="finding"` |

It fails a scenario without an expected result or a persona email, an empty expected result, a missing setup or findings place, a finding at build time (without `--live`), a placeholder left (`<…>`, `[…]`, `{{…}}`, lorem ipsum, also in links), an unfinished marker (TODO, TBD, FIXME, XXX), emoji, an internal id, and a link that breaks once the page is shared (no target on the page, a relative path, `file:`). It also fails anything that loads a file (a script, stylesheet, image or font by `src`, `href`, `@import` or `url()`), so the page stays one file. It warns on bare "today" and "now" and on "(cont.)". Code (`<code>`, `<kbd>`, `<samp>`) is spared the id and date-word checks; `<pre>`, scripts and styles are not prose. A file that is not HTML is a FAIL. It decides nothing about facts.

## Publishing

Follow [publishing.md](../harness-common/references/publishing.md). What is specific to this skill:

- Source of truth: the published page. `sources.md` records the target, the page URL and its id, and "Tool notes" for tool quirks.
- The page is for people, so it is an HTML page, never a markdown file. `check_page.py` fails a page that is not HTML.
- One file, `session.html` in the target folder, links absolute to the test environment or to a place on the page. Ticks and findings are written into the same file during the session. Commit it as `publishing.md` says for a repository file.
- A published page with ticks or findings is never overwritten from a fresh build: the Rework carry-over decides what moves.
- No personal details on the page beyond the seeded emails.

## Spawns

| Spawn | Tier | Used for |
|---|---|---|
| `general` | `strong` | the page Builder |
| `general` | `strong` | the page Verifier |

- Models: before the first spawn of a run, run the tier gate in [model-tiers.md](../harness-common/references/model-tiers.md) and write the table into the session README's "State (start here)". On opencode, `apply-tiers` takes `--general strong`.
- Each prompt is the filled brief from `references/briefs.md`, and nothing else: never the conversation, a previous page, or the orchestrator's conclusions. Briefs follow [subagents.md](../harness-common/references/subagents.md).
- Without subagents, run each brief yourself, say so in `README.md`, and keep the two passes separate: derive the page first, then check it as if you had not written it.

## Stopping and resuming

Stop when the user asks, when a required input is missing, or when a tool keeps failing. Write the state in the session README's "State (start here)" section, then print:

```
Use the qa-session skill. Continue from .ai-notes/qa-<slug>/README.md.
Next: <mode, step>.
```

## Rules

- **Sources decide, the user decides.** Facts come from code, seed and environment. Choices come from the user and are recorded in `decisions.md`.
- **Fresh eyes are the point.** A rework starts from the sources, not from the previous page.
- **Test environments only.** Writes go to the test environment. Shared or production data is read-only, and read only when the user allows it.
- **Nothing is removed silently.** Old pages and notes are kept and marked as superseded. The one file deleted is the Rework's copy of the previous page, after its change report is written.
- **A failed tool call is retried or reported,** never replaced by a guess.
