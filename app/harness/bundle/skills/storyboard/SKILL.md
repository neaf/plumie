---
name: storyboard
description: Defines a user experience before it is built, as one self-contained HTML storyboard per experience question, designed case by case with the frontend-design skill for its purpose and content; there is no fixed template. It shows the scenarios as states, two or three options side by side where the choice is real, one recommended with a one-line why, the requirement changes it implies and the open questions for the author, and draws the product in the project's own look. The author decides; the decisions and why each option lost go into the requirements doc, and the storyboard stays as design history. Use before building a UI behaviour with real choices (status marks, icons, a flow such as choosing a folder), or when the author asks for a storyboard, mock-ups or options to compare.
---

# Storyboard

A storyboard answers one experience question before any code: what the user sees, state by state, and which of the real alternatives to build. The author reads it, so by the global rule it is one HTML page, opened with a double-click. The author decides from it; the requirements doc, which agents build from and which stays markdown, records the decision; then the feature is built.

[writing-craft](../writing-craft/SKILL.md) is mandatory before writing the page's text and before reviewing it. For the visual work, load the `frontend-design` skill when it is available: it designs the page for this question ("Design" below), while the frames that show the product keep the project's own look. Without it, design the page for the same goals by hand.

`<skill>` below is the folder holding this file. Run scripts with `/usr/bin/python3 -I`.

## When

Use it when:

- A UI behaviour has a real choice: two or more designs a reasonable person could pick, with different costs. Status marks, an icon, a picker, a flow such as starting a session in a folder.
- One behaviour has many states (empty, running, failed, huge, data gone) and nobody has drawn them yet.
- The author asks for a storyboard, mock-ups or options to compare.

Skip it for a bug fix, a change the spec already settles, or a choice with a conventional default (Cmd+Q quits, Esc closes a dialog). Build those directly.

## Inputs

Each input is needed. Ask for a missing one, one question at a time, with its default.

1. **The question,** in one line, in the author's words: "How does New session pick its folder?" Default: derive it from the request and confirm it.
2. **Look reference:** the file that defines the look (a prototype page, the app's CSS and markup) and the project's design rules (`AGENTS.md`, a visual-system section). The frames that show the product draw with these tokens and parts. Default: the app's CSS and markup found in the repository. With no look reference at all, the page's own design draws the frames and the page says so.
3. **Behaviour spec:** the requirements doc sections the question touches, with their ids, and earlier decisions and design notes about it. Default: the requirements doc sections that use the question's terms.
4. **Current code** for what exists today: the screens, keys and data the scenarios start from. Default: the screens you find for the question in the code.
5. **Earlier storyboards** in the project, for the decisions already made and the drawings of the product already in use. They are not a template for this page. Default: `prototype/*-storyboard.html`, or none.

## Process

1. **Frame.** List the scenarios (first use, daily use, at scale, broken data, keyboard path) and, for each, whether its choice is real. Write the list in the brief, not to the author.
2. **Delegate.** Start the Builder ("Spawns" below) in the background, following the delegation rule for deliverables the user reviews in the global instructions (`instructions/global.md` in the harness, installed as `~/.claude/CLAUDE.md` or `~/.config/opencode/AGENTS.md`). Its description begins `For review: ` (for example `For review: folders storyboard`), and its whole prompt is the Builder brief from `references/brief.md`, filled in.
3. **Check** the result when it returns, before showing it:
   - Run `/usr/bin/python3 -I <skill>/scripts/shoot.py <page>` and look at the screenshots, light and dark. Each run writes to its own new temp folder, never into the project, and prints the paths.
   - Read the page cold against "Design" and "Rules" below. Fix what fails, in place.
4. **Hand over and stop.** Tell the author what it is, where it is, how to open it ("double-click `prototype/<topic>-storyboard.html`"), and what to look at first (the recommendation, then the scenario with the hardest choice). Wait for the author's review. Build nothing on it yet.
5. **Record the decisions** when the author answers. In the requirements doc (through [publishing.md](../harness-common/references/publishing.md) when it lives in a document tool):
   - each answer as a dated decision, numbered as the question was asked;
   - each requirement change applied to its section, under the id the summary gave it;
   - a design note per decided question: the chosen option, then each losing option with the one line on why it lost, so it does not come back;
   - one line naming the storyboard as design history, and that the requirements doc wins where they differ.
   Then add one line at the top of the storyboard: "Decided on <date>; the requirements doc wins where they differ." Leave the mock-ups as they were.
6. **Build** from the requirements doc, not from the storyboard.

A later change of mind goes into the requirements doc as a new dated decision that says what it supersedes. The storyboard is not reworked; a new question gets a new storyboard.

## Design

There is no template and no fixed order. Each storyboard is designed case by case with the `frontend-design` skill, for its purpose and content: graphic design, typography, page layout and typesetting chosen so the author sees the answer at first glance and decides with as little reading as possible. One icon at six sizes, a five-step flow with one real fork, and a list that must hold a year of data each call for a different page. Let the question choose the form, then check it against [writing-craft](../writing-craft/SKILL.md) section 2. The same holds for any other visual aid the skill makes, such as an asset's `preview.html`.

Whatever the form, the page reaches these goals:

- **The answer first.** The author sees at once what question the page answers, the recommended design, the requirement changes it implies and the open questions, and can stop there. Each surprise leads into the detail that backs it.
- **Scenarios as states.** Each scenario the framing found (first use, daily use, at scale, broken or missing data, the keyboard path in a key-driven app) is drawn as the states the user goes through: what they do, then what they see. Edge cases are drawn, not described.
- **Real options side by side, where the choice is real.** Two or three, on the same data, size and theme, so only the design differs. Where the choice is not real, only the recommended design is drawn.
- **One recommendation.** Exactly one option is recommended, with a one-line why; each other option has a one-line reason it loses, in terms the author can check on the drawing. Options considered and not drawn get the same one line.
- **Requirement changes named.** Each change the recommendation implies, led by the requirement ids it touches, new ones marked as new, saying what goes as well as what comes.
- **Open questions the author owns.** Product choices, risk and scope only, each with its proposal or the one check that would settle it. Facts the code can settle are settled before the page is shown.
- **The product in its own look.** A frame that shows the product's UI copies the look reference's tokens and parts at the app's real sizes and uses the app's exact labels. A storyboard proposes behaviour, not a new look: only the element under review changes. The page around the frames is designed for the question.
- **Self-contained and offline** ("Rules" below).

Captions name what the user does and sees in the app's words, with one term per concept across the page. Dates are absolute; "today" means the behaviour of the current code, and the page says so.

## Rules

- **One file, offline.** Inline CSS and JS, no network request, opens by double-click from the file system. Fonts are the project's bundled fonts, loaded by a relative path from the storyboard's folder; without bundled fonts, use system fonts. No web fonts from a CDN.
- **Invented data only.** Never real names, people, tickets, pull request numbers, customers, paths from the author's machine or text from real transcripts. Invent concrete, plausible data (`~/dev/demo-app`, "812 past sessions") and say so on the page.
- **Match the look reference exactly** in every frame of the product. Copy its tokens (colours, type, spacing, radii, line widths) and draw its existing parts as they are, at the sizes the app uses, with frames at the app's window size. Every element but the one under review keeps the app's look and placement.
- **One way to do each thing** in the recommendation. Two paths to the same result is a losing option, not a feature.
- **Light and dark** when the product has both. The page follows the system appearance, has one control to switch, and reads `?theme=light` or `?theme=dark` for screenshots. Every frame works in both themes.
- **Height for the screenshots.** After `document.fonts.ready`, the page sets `data-h` on `<html>` to its full height (`scrollHeight`). `shoot.py` reads it; without it the shot uses `--height`.
- **Shape carries meaning.** When marks or icons are part of the choice, add a greyscale row so each is told apart without colour, and a reduced-motion preview when anything moves. The system's reduced-motion setting stops every animation, as the preview does.
- **Headless checks only.** Verify with `shoot.py`: it runs `chrome-headless-shell` only, with its own temporary profile, and writes each run's screenshots to a new folder under the temp folder unless `--out` names one. Never launch a browser app (Google Chrome.app, Chromium.app), not even with `--headless`: on macOS it registers as an app and takes the author's focus. Without the shell, install it with `npx playwright install --only-shell`.
- **The project's own rules come first.** When `AGENTS.md` or the design rules say more (no ALL CAPS, 1px lines, motion rules), the storyboard follows them, in every option, including the losing ones.

## Where the file lives

- `prototype/<topic>-storyboard.html` next to the project's look reference, or the folder where the project keeps its design files. `<topic>` is the author's word for the question, in kebab case: `status`, `needs-you`, `folders`.
- A review of an asset (an icon, a logo) lives beside the asset, as `preview.html` in its folder, so it shows the real exported files.
- Commit it only when the user asks.

## Spawns

| Spawn | Tier | Used for |
|---|---|---|
| `general` | `strong` | the storyboard Builder |

- Models: run the tier gate in [model-tiers.md](../harness-common/references/model-tiers.md) before the spawn. On opencode, `apply-tiers` takes `--general strong`.
- The brief follows [subagents.md](../harness-common/references/subagents.md). Never give the Builder the conversation or your preferred option: it derives the options from the sources.

## State

The skill keeps no resume file ([state.md](../harness-common/references/state.md) "Single-spawn skills"):

- When the work has an ai-notes area, the `Models for this run` table and the `Next:` line go in its "State (start here)" section.
- Otherwise the gate runs in the session, and the hand-over ends with a fenced resume prompt:

```
Use the storyboard skill. Record the decisions for <project>/prototype/<topic>-storyboard.html.
```
