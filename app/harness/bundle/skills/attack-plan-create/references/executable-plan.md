# An executable plan

The plan is executable when an AI, given one task and the pinned code, opens a pull request that a reviewer accepts without the author explaining anything. Each gap below caused rework or a human intervention on an earlier project.

## Milestones

- M1 onward are the delivery slices the author approved in the product solution: same order, same content. Changing them reopens the `delivery` section.
- A foundation milestone (M0) holds the shared plumbing two or more slices need: the flag, shared helpers, the guard that keeps every later endpoint closed by default. It ships nothing users see.
- When the slice order is still open with product, recommend the most complex slice first, so its unknowns show early.
- A milestone holds one or more release units. Each unit ends with its QA session on a review app (named personas, the checks they run) and its release step.

## Release units

The QA session sizes the release, not the task. A release unit is the work one QA session covers and one release ships. Pull requests are released by unit, never one by one.

- **One QA session of about one hour.** One feature area, 3 to 5 personas, 8 or 9 scenarios, 30 to 40 checks. Setup (deploy, seed, sign-in checks) is done before the hour, not in it. Work that needs more becomes two units.
- **Plan the safety scenarios first.** The feature switch off and the roles that must see no change come first in the session, so a session that runs late skips none of them.
- **Stacks serve onboarding and review, not the release.** While building, the pull requests and their stacks onboard the owning squads step by step and let them review the idea and its execution. Each stack reads as the introduction, then the development, of one idea, with pull requests as granular as needed and no more, each safe alone. The agent validates each one alone, and review-bot feedback is handled on each one. That structure is not the release plan: release units and QA sessions are decided later, and stacks may be merged into one integration branch and re-approved for an easier release, which ships after its QA session.
- **One idea per stack.** A stack is one idea a reviewer can name: a helper and its usages, or the N occurrences of one pattern. Never group different ideas because they touch the same page. One QA session can cover a few stacks when each one is coherent.
- **Fold mechanical work.** Removals, renames and the same switch repeated across files are one task and one pull request, not one per small change. The task says so, so the reviewer can skim the repeats.

## Split for review in isolation

Each pull request must be reviewable by someone who never read the plan: a reviewer from the team that owns the code it touches. Split the work so that:

- **One owner per pull request.** Cut along code ownership (`CODEOWNERS`, or the teams Stage 1 found for each path). A change to shared code (permissions, the data model, a shared component, configuration) goes in its own small pull request, so its owners review only that.
- **One concern per pull request.** It does one thing a reviewer can name in a sentence. No drive-by refactor, rename or formatting: those go in a separate pull request, or nowhere.
- **Safe alone.** Merged alone, it changes nothing for anyone outside the flag, and closes by default what it opens. A reviewer judges it without knowing the later pull requests.
- **Small enough to read in one sitting.** When a task touches many files for one mechanical change, say so, so the reviewer can skim the repeats.
- **Readable in order.** Stacked pull requests read bottom-up, each one building on what the one below states.

A pull request is safe alone so that a reviewer can judge it alone. It still ships with its release unit, after the unit's QA session.

## Tasks

One task is one pull request, inside one stack of one release unit. Mechanical work is folded into one task ("Release units"). Its block in the technical solution, under the milestone's task-detail heading, holds these parts:

- **Title** with the milestone prefix in planned merge order: `[<project code> M<n>-<k>] <what it does>`, a short project code used on every pull request. The pull requests are opened in that order, so the host's list, newest first, shows each milestone as one unbroken sequence.
- **Base:** the default branch, or the task it is stacked on. Stacks stay short, and an unstacked task is preferred when it can merge alone.
- **Files:** the paths to create and the paths to change, at the pinned SHA. For a lower task in a stack, the files it must not touch.
- **Rule applied everywhere:** when a rule spans several places ("every endpoint that loads the record checks the new scope"), list each place by name. A rule stated once and applied in part shipped a leak.
- **Invariants and tests:** each invariant (`never`, `always`, `keep`) names the test file and the case that proves it, such as a matrix row per role: own data, in scope, out of scope, other tenant.
- **Edge cases:** per endpoint or component, the nil and empty cases (no parent record, empty list against nil, missing configuration), the confidential or hidden variant, an out-of-scope record (404 or 403, and why), error ordering.
- **Ordering:** for guard-sensitive changes inside the milestone, what makes CI stay green after each merge (for example, a feature that starts with no actions, each endpoint task adding its own).
- **Reviewers:** the owners of the touched paths, and what each must check ("the permission matrix rows", "the query plan on large accounts").
- **Context for an outside reviewer:** two or three sentences on why this change exists and what stays unchanged, written for someone who has not read the plan. It becomes the opening of the pull request description.
- **Reviewer-facing rationale:** every decision a reviewer or a review bot will challenge ("no plan entry", "no new permission action"), with the one-line reason and the source. Without it, the review thread waits for the author.
- **QA:** one to three steps a reviewer follows on a review app.
- **Depends on:** the tasks that merge first. They become the `blocked-by` relations of the tracker tickets.
- **Tracker ticket:** one per task, its description holding this block, so an agent can start from the ticket alone. Added once the tickets exist.

## Task block schema

`check_draft.py --tasks <file> [--milestone N]` checks every task block in a file. The execute skill runs the same check on a milestone before it builds.

- The task heading is the title, `[<code> M<n>-<k>] <what it does>`, at any level. One project code per file. Inside each milestone, `k` runs 1, 2, 3 in file order.
- One level below it, these headings, in this order: Base, Files, Rule applied everywhere, Invariants and tests, Edge cases, Ordering, Reviewers, Context for an outside reviewer, Reviewer-facing rationale, QA, Depends on, Tracker ticket.
- Each heading but Tracker ticket is required and has text under it. When a part does not apply, write "None" and why.
- Another heading at that level is a `WARN`. A missing or empty part, or the order broken, is a `FAIL`.

## Task block example

```markdown
### [WK M1-1] Add the week widget behind its flag

#### Base
The default branch.

#### Files
- Create `app/widgets/week_widget.rb` and `spec/widgets/week_widget_spec.rb`.
- Change `config/flags.yml`.

#### Rule applied everywhere
None: the widget reads one list, through the existing tasks scope.

#### Invariants and tests
- Never shows a task of another client: `spec/widgets/week_widget_spec.rb`, "other client" row.

#### Edge cases
- No task this week: the empty state, never an error.

#### Ordering
None: the flag is off until M1-3 merges.

#### Reviewers
- Homepage team: the empty state and the flag check.

#### Context for an outside reviewer
The homepage gets a widget with the tasks due this week. This pull request adds it behind a flag that is off for everyone, so nothing changes for users yet.

#### Reviewer-facing rationale
- No new permission action: the widget reuses the tasks scope (`app/models/task.rb:42`).

#### QA
1. Turn the flag on for the test account and open the homepage: the widget lists 3 tasks.

#### Depends on
None.
```

## Project-wide sections

Write these once, in the technical solution:

- **Colliding work:** the open pull requests of others that touch the same files, and the decision on merge order or coordination.
- **Environment:** the commands an implementer runs after switching branches (code generation, test database migrations), the lint and type-check commands, and fixed-date rules for tests (no current date near a year boundary, no random flags).
- **Seeds and QA data:** how a review app gets the personas and the data each QA check needs, idempotent on a second run.
- **Merge policy:** bottom-up for stacks, and one release per unit: the unit's stacks merge into its integration branch, which ships after the QA session. Branches follow the default branch by merging it into the bottom of each stack, then up; never rebase or force-push.
- **Human-only gates:** the steps an agent stops at and hands to a person: re-running CI, replying to or resolving review threads a person started, triaging security alerts, merging, enabling the flag for real customers. Threads a review bot started are the agent's: it fixes or replies, then resolves them.
