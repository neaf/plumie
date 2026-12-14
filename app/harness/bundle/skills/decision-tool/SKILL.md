---
name: decision-tool
description: Turns the product or behaviour decisions a discovery, exploration or attack plan leaves to a human into a small offline HTML decision tool, instead of a long text worksheet. Each tool is designed for its own set of decisions with the frontend-design skill (graphic design, typography, page layout, typesetting), so the author gets the message at first glance and answers as smoothly as possible; there is no fixed template. Every decision shows its facts, the options with their consequences, a suggestion that is never a decision, a note and a way to defer. Evidence and screenshots come from real data. Answers persist in the browser and export to Markdown that folds back into the source notes. Use when a human must make several product or behaviour decisions, for example one per call site, page or flow. One or two questions stay in text; a UI choice with drawn options goes to storyboard.
---

# Decision tool

A decision tool is one folder the author opens with a double-click. It holds the decisions a discovery left open, each with the facts behind it, so the author decides in one sitting. The author's answers come back as text. The tool only records; it never decides.

The skill maintains two documents, each in the format the global rule gives its reader: the tool, which the author reads and answers, so it is a self-contained HTML page (here a small offline app), and the exported answers, which agents fold back into the source notes, so they are markdown.

`storyboard` draws the states of one UI behaviour so the author can compare options. This skill covers decisions over a list of items (call sites, pages, flows, config entries) and questions that apply to many of them. For a UI behaviour question that needs drawings, use [storyboard](../storyboard/SKILL.md) and do not build a decision tool for it.

## When

Use it when a human must make several product or behaviour decisions: roughly four or more, or one decision that repeats over many items. Plain text stays right for one or two questions. Skip it for a settled spec, a conventional default, or a UI choice with drawings (`storyboard`).

## Inputs

Each input has a default. Ask for a missing one, one question at a time.

1. **Source notes:** the worksheet, discovery notes or attack plan section the decisions come from. Default: the open questions and decision sections found in the notes folder of the work.
2. **Decision set:** the decisions and how they relate: which are asked once and cover many items, which belong to one item, which are trivial enough to confirm together. Default: derived from the source, confirmed in one line.
3. **Evidence:** the counts, examples and query results behind each decision, each with its source and date. Default: none; a decision with no evidence says so.
4. **Screens:** the screens that show the decisions, at most five. Default: none.
5. **Tool folder:** next to the notes it reviews, for example `.ai-notes/<area>/<topic>-review/`, or where the project keeps such files. Default: that.

## Process

1. **Frame.** Count the decisions and find their shape: how they depend on each other, which repeat over items, which are trivial. Settle what the sources already settle, and write the list into the brief.
2. **Decide the screens early.** Keep the screens that show a decision. Look for the project's own screenshot or capture tool (its `AGENTS.md`, `README`, scripts). Try one screen first, with one attempt and one retry. If it works, the Builder captures the rest the same way. If it fails, the Builder leaves that screen out and records the reason; the tool still works without it. Never let a screen block the tool. Without a capture tool, skip the screens and say so in the tool.
3. **Delegate the build.** Start the Builder (Spawns below) in the background, following the delegation rule in the global instructions. Its description begins `For review: `, and its whole prompt is the brief in `references/brief.md`, filled in. The Builder designs the tool for this set of decisions, writes the script that turns the sources into the tool's data, and captures the screens.
4. **Verify** the result before handing it over, with the checks in "Verification" below.
5. **Hand over and stop.** Say what the tool is, where it lives, how to open it (`open <tool folder>/index.html`) and what to look at first. Wait for the author's review. Build nothing on the answers yet.
6. **Fold the answers back** when the author exports, as in "Folding the answers back".

## Design

There is no template. Each tool is designed case by case with the `frontend-design` skill: graphic design, typography, page layout and typesetting chosen for this set of decisions, so the author gets the message at first glance and answers as smoothly as possible. Six decisions over one flow, forty call sites that mostly follow two shared questions, and a timeline of incidents each call for a different page. Let the decisions choose the form, then check it against [writing-craft](../writing-craft/SKILL.md) section 2.

Whatever the form, the tool reaches these goals:

- **The message first.** The author sees at once how many decisions there are, what they cover and where to start. Detail (evidence rows, code, long context) opens only when needed.
- **Each decision answerable on the spot.** Its plain context, the options with the consequence beside each, the evidence that bears on it, a note, and a way to defer it. Defer is always there, so no option reads "Other" or "Later".
- **Asked once where it is one question.** A question that covers many items is answered once. Each item it covers takes that answer as a default, shown as not confirmed, and the author can override it item by item.
- **Few steps to answer.** Choosing, moving to the next open decision and seeing what is left take as few steps as the content allows, with keys where they help.
- **Answers kept.** Saved in the browser on every change, with a visible sign that they are saved. They survive a reload and a rebuild of the data: they are keyed by stable decision ids, and an answer to a decision the data no longer has is kept and shown, not dropped.
- **Answers back as text.** Export gives Markdown in source order: each decision's id, its status (open, deferred, default not confirmed, decided), the choice, the note, and the shared answer it follows. A machine-readable block at its end lets the tool read the file back in.

The tool holds no project fact outside its data, makes no network request and needs no build step or framework. It works in the system's light and dark appearance.

## Verification

Before the hand-over, run these checks once on the built tool, with `chrome-headless-shell` only (topic doc [Chrome headless shell](../harness-common/topics/Chrome headless shell.md); never a browser app, never a window):

1. Load `index.html` from a `file://` address. Expect no console error and no failed request.
2. Choose one option on a decision, write a note on another, reload. Expect both still there and the saved sign to have shown.
3. Export. Expect the Markdown to hold the choice under its decision id, the note, and the machine-readable block.
4. Screenshot the first view and one decision at 1280 px wide. Expect no horizontal scroll and every image either shown or marked "Screenshot not available" beside its caption.

Run the checks through the tool's own controls with the Playwright library (`playwright-core` installed in a temporary folder, with `executablePath` set to the headless shell found as the topic doc describes). When the library is not available, run only check 1 with `--dump-dom`, and say in the reply that checks 2 to 4 did not run. Keep the test scripts out of the tool folder.

## Folding the answers back

The export is the author's record of the choices. The source notes stay the record of the decisions.

1. Read each decision's status, choice and note. Write each chosen option into the source notes where that decision belongs (for `attack-plan-create`: the section the question is in, reopened through its loop if it was approved), as a dated decision: the option chosen, each losing option with one line on why it lost, and the author's note.
2. A decision that is open, or a default not confirmed, stays open in the source. Do not write it as decided.
3. A deferred decision stays open in the source, with the owner its note names.
4. A suggestion is never a decision. Record one only when the author chose it.
5. An item that followed a shared answer is decided by that answer, unless its own option is set. Record the shared decision once, and name the items it covers.
6. The machine-readable block is for reading the file back into the tool. Do not copy it into the notes.
7. When the source changes later, run the data script again. Answers survive by id; a decision that disappears stays visible as an orphan answer, not lost.

## Rules

- **One folder, offline.** Everything the tool needs sits in the tool folder: its page files, the generated data, the script that generates it, and `screenshots/`. It opens by `file://`.
- **Real data is fine,** because the tool stays in the private notes folder. Do not commit it, and do not publish it, unless the user asks.
- **Suggestions are not decisions.** At most one option per decision is suggested, and the page says it is only a suggestion. Nothing on the page calls anything decided until the author chose it. Never write "decided" for a default.
- **No filler options.** Each option is a real alternative from the sources, with its consequence. Trivial items are confirmed together, not padded with generic choices.
- **Numbers come from the source, not from the page.** Every number on screen is produced by the data script from the sources, with its date and source in the caption. Never type a figure into the page by hand. Running the script again gives the same output and keeps the answers.
- **Plain words.** Context, option text and consequences follow [writing-craft](../writing-craft/SKILL.md): the reader is the author, who may be new to the code.
- **Standalone questions.** Each decision and option is read on its own: it names its subject in plain words, never "the flag" or "the switch" that only earlier text defines, and a "the" that opens it is checked against a reader who lands there first (writing-craft, "Every block a reader may land on stands on its own").
- **Screens never block.** A screen that fails is recorded with its reason in the tool folder; its decision shows the caption and "Screenshot not available".
- **Stable ids.** A shared question and an item keep their ids from the source. The browser storage key changes only when the stored answers are migrated.

## Spawns

| Spawn | Tier | Used for |
|---|---|---|
| `general` | `strong` | the decision-tool Builder |

- Models: run the tier gate in [model-tiers.md](../harness-common/references/model-tiers.md) before the spawn. On opencode, `apply-tiers` takes `--general strong`.
- The brief follows [subagents.md](../harness-common/references/subagents.md) and is in [references/brief.md](references/brief.md). Never give the Builder the conversation or your preferred answers: it derives the content from the sources.

## State

The skill keeps no resume file, the same as [storyboard](../storyboard/SKILL.md) (FR-SB-16). When the work has an ai-notes area, the `Models for this run` table and the `Next:` line go in its "State (start here)". Otherwise the gate runs in the session, and the hand-over ends with a fenced resume prompt:

```
Use the decision-tool skill. Fold the answers from <tool folder>/export.md back into the source notes.
```
