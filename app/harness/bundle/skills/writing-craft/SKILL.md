---
name: writing-craft
description: Craft rules for text a human will read and act on: pages, QA scripts, runbooks, plans, PR descriptions, ticket text, longer replies. Use before drafting such text, and when a reader says it is unclear, late or hard to follow. Not for agent-to-agent text such as subagent briefs, audit reports and run state files. Covers the audience, purpose and message, the form that mirrors the reader's task, the exact word, the layout, the cut list for decision pages, and how to revise.
---

# Writing craft

Clarity is choice and placement: the right form, the right order, the right word at the right moment. It is not volume. Adding information is the cheap move and usually the wrong one. Every word, step and line is a decision, so make each one on purpose.

The default output of a writer, human or model, is the average: the popular frame, three bullets, a bold summary, a "comprehensive" paragraph. Average text is sloppy text. Before drafting, name the frame you would reach for by default, and replace it with the one this reader needs.

The working methods come from traditions where words and layout were engineered for a reader under real conditions. Maintenance manuals: one action per step, the expected result beside the action, the warning before the step it guards, because the reader's hands are busy. Poster and slogan design: one idea, the strongest concrete word, nothing that dilutes it. Swiss-style typography: hierarchy and position carry meaning, and whitespace groups better than labels. Task-oriented technical documentation: the reader's path, not the system's structure.

## Scope

These rules cover text a human reads and acts on. Agent-to-agent text is exempt: subagent briefs, a subagent's report to its orchestrator, audit reports, and run state files (the files under `.ai-notes/` that agents resume from, such as an area's state section or a skill's `STATE.md`). That text follows the brief's own rules and the style line in [preamble.md](../harness-common/references/preamble.md), and may use ids such as F1 or D1. When an agent writes text a human will read, such as a page, a PR description or ticket text, these rules apply to that text, whoever drafts it.

## 1. Before writing

For a document (a page, report, assessment, plan or summary), settle three things before drafting:

- Audience: who reads it, and at what moment? Mid-deploy, mid-incident, between two meetings, on a phone? What do they already call things? Use their words, not the names in your code or spec.
- Purpose: what should they do after reading? "Approve or reject the change" is a purpose. "Be informed" is not.
- Message: the one sentence they leave with. It becomes the first line of the page. Anything that does not support it is cut or folded into an appendix.

If the request already gives all three, repeat them back in one line and go on. Otherwise ask the author for all three in one message, each with a suggested answer they can accept or change. If you cannot settle them, the text is not ready. Shorter text (a reply, a PR description) needs the same answers, which you settle yourself without asking.

Write what the reader needs to hear, not what you did. Each sentence answers "what does this change for them?" Work done, steps taken, how a number was counted and pending process stay out unless they change the reader's decision. "I updated the section and moved the caveats" becomes "The page is ready. The verdict is X; check Y." A stand-up update is "the export ships Monday if you approve the scope", not "I fixed the export; the PR waits for review". This holds for status updates, PR descriptions and the end of a task too.

## 2. Structure: mirror the reader's task

Pick the form from the task the reader performs.

- Sequence (they do things in order): numbered steps, one action each, never labelled bullets per item (Who / Open / Expected / Why). Add checkboxes when progress matters, because a tick records that they moved through one thing.
- Decision (they choose): state the choice, then what each option does. Put the consequence beside its option, not in a paragraph below. Say what the reader sees, why it matters, the alternative, and what you need from them, in their words.
- Reference (they look things up): a table or labelled list they can scan. Never make them read it in order.
- Explanation (they must understand before acting): one idea, the case, the consequence. Short enough to hold in mind while acting.
- Assessment (they approve or reject): the verdict in one line first, then why, with the numbers the verdict rests on, then the caveats that could change it, then the plan. Caveats sit above the plan, so the reader meets the limits before the commitments. The plan is a vertical list of imperative actions, one per line ("Remove the export job and its table").

Order is narrative. Each part sets up the next. If case 3 only makes sense after case 2, number them and say what changed since the previous one. Do not present items in parallel when the reader will go through them one after another: one list of parallel cases, each for a different user, becomes one progression where each step says what changed.

Put a condition before its action: "If the test fails, run X", not "Run X if the test fails". Put the precondition and the warning before the step they apply to, and the expected result beside it. Never in a closing section the reader reaches after the damage.

## 3. Words

- Find the word where the reader could misread, and replace it with the exact one. "Today" and "current" are the usual traps: "the current version" can mean production or the build under test. "The version deployed to staging" is one phrase and settles it. One precise word beats three clarifying sentences.
- No numbered ids in text a human reads: no "Q10", "P7", "R4", "D1", "decision 26", "case 3 of the worksheet", in replies, pages, PR descriptions or any of the forms above. People don't follow them; they are the author's index, not the reader's. Name the thing in a few words instead ("the current-firm question", "the rule that every query starts from the firm"). Ids stay in AI-facing docs only: requirements and architecture docs, notes, briefs and run state, where agents look them up. A sequence the reader walks through may still be numbered steps.
- Use the reader's vocabulary. For an engineering reader that is the real model, table and method name ("the `order_line` table"), not a plain paraphrase ("the order items list"). For a business reader it is the product name, the screen label or the role's own term. Never internal ids or template labels.
- Plan items and task names are imperative verbs: "Remove the export job and its table", not "The export job and its table go". A state sentence does not tell the reader what to do.
- A lookup order is a sentence: "It matches `source_id` first, then `name`, then `id`." An arrow chain leaves out the condition.
- One term per concept, held constant from first use to last: the project's own term, as the code has it. Use no synonyms. A synonym for variety reads as a second concept.
- Concrete nouns and verbs. "The Reports tab lists 3 clients" beats "the view reflects the assignment". Cut "should", "may", "simply", "robust", "seamlessly", "ensure", "leverage" unless they carry a real meaning.
- Hedge only with the specific unknown. "Not yet checked in production" is a fact. "Might possibly" is noise. Mark what is verified and what is assumed.
- Resolve values before the reader needs them. A placeholder such as `<client id>` in a step the reader performs live forces them off the page. Put the value in, or the one lookup they need, in an earlier step.

### Plain English (STE)

2026-12-10, on trial. These rules come from ASD-STE100 Simplified Technical English. They apply to the prose of every text a person reads: replies, pages, reports, storyboards, decision tools, QA pages, PR descriptions, tickets, commit messages, and notes and plans for people. They do not apply to code, commands, identifiers, paths or quoted output. Condition before action and numbered steps are in section 2; one term per concept is above.

- Keep a sentence to 20 words or fewer in an instruction, and to 25 in a description. Put one idea in each sentence.
- Use the active voice and the present tense. Write instructions in the imperative: "Run the checks", not "The checks should be run".
- Use no idioms, metaphors or phrasal verbs: "learn", not "find out"; "configure", not "set up". Technical terms are fine.
- Write full sentences. Do not drop articles or verbs to save words. A fixed format that a skill sets, such as a one-line verdict or a checklist, overrides this rule.
- Do not stack more than three nouns in a row. "The export job retry limit" becomes "the retry limit of the export job".

### No shorthand references

Write for the real audience, who know the project's general context: its main terms, flags and main services. Do not explain those. But shorthand only the writer knows (a thing named for the first time, a term coined during the work) leaves the reader to guess: name it plainly by what it does, unless the same paragraph just introduced it. In text people read, never use code names (classes, methods, jobs, files, flag identifiers, table names): use the words the team uses. A brief for a subagent that writes such text gives these names, so the subagent can follow the rule.

- Not "Add the shared due-date helper" (coined shorthand) and not "Add `DueDates::ForAccount` replacing `Supplier#parent_due_date`" (code names), but "Add one method that finds a customer's closing date through PCFs".
- Use the name the team uses, not a paraphrase: "FCCs" and "PCFs", not "the old link table" and "the new link table".
- Every block a reader may jump to on its own (a question, an option, a milestone, a risk, a table row, a heading) names what it is about in a few plain words. Never "the flag", "the switch" or "the service" that only earlier text defines. Not "Does the read flag stay on internal and demo firms?" but "Does the switch that makes a firm's screens read PCFs stay on internal and demo firms only?". This holds for decision tools and question lists too.
- "The" opening a document, a section, a heading, a question or any block that stands on its own is a red flag. Check each one: would a person who lands there from a link know which thing "the" points to? If not, name the thing and say what it is. Not "Stock counts arrive by a push" and "Is the push of the stock counts…?", but "The warehouse service will send its stock counts to the orders page itself, instead of the orders page computing them. Do users see a change?".

## 4. Facts

- Verify every statement about the product, code or data before writing it, controls, paths and labels included. A wrong instruction costs more than a missing one: a check for a button that does not exist wastes a session and erodes trust in the rest.
- If you cannot verify a point, label it as an assumption and name the check that settles it. Never write it as a step.
- A sentence that says how code behaves (which row is picked, when a record is deleted, what a job does) is checked against the code line it describes before it goes on the page. "Whichever row the database returns first" is a guess about the database. Read the `order` clause or the line that picks the row, and write what it does: "the lowest id".
- State each fact once, in the place it applies, also across pages. Two checks that differ by one fact become one sentence carrying both: "The export holds 120 orders. The table shows 120; the total line counts 118, because it skips refunded orders."

## 5. Layout

- Decide what the eye meets first: the title, then the one instruction or decision. Everything else is subordinate in position and size.
- Group by meaning. Space and nesting show what belongs together. Identical bullets flatten a sequence into a pile of concepts.
- Emphasis (bold, callouts, icons, colour) is rare, so it means something. When everything is bold, nothing is.
- Asides leave the main path: a short appendix, or a "why" block the reader opens if needed. The main path must be correct without them.
- A template is not a structure. Fixed labels (Context, Question, Options, Recommendation) get filled whether or not the content fits. Let the content choose the form, then check it against section 2.
- Labels serve the reader. A patched label such as "Caveat (cont.)" is left over from editing, not from writing. Rewrite the block as if it were new.

## 6. Revision

When a reader says "unclear" or "be more descriptive", do not add first: a glossary box or a longer note leaves the failure in place. Find the specific failure:

- Order: a step uses something introduced later.
- Word: one term means two things, or it is an internal name.
- Missing fact at the moment of need: the reader must leave the page or guess.
- Layout: the instruction sits under its explanation, or the expected result is far from the action.

Fix that place. Then cut. A good revision usually removes as much as it adds.

When the author rewords a line, check the new line for a real inaccuracy and flag it once, in one sentence with the fix. Then keep the author's wording. Clarity of the message wins over precision; do not argue the point again.

Reread cold, as the reader at that moment, with only this page open and their hands busy. For each step, ask what they do next and what they should see. If the page does not give the answer, the page is missing something.

After any structural edit, recheck numbering, sequence and every remaining reference.

## 7. Cut list for a page read at a decision meeting

Cut these from a page the reader uses to approve or reject. If a reader needs one, fold it into an appendix they do not have to open.

- How the numbers were counted: the query, the sample, the filter. Keep the number and its source; move the method out.
- Process status: "proposal for the task force to confirm", "ongoing", "waiting for review". The reader decides the proposal. The status belongs in the meeting, not the page.
- "Everything else keeps its current behavior" or any line saying nothing else changes. Say what changes; the rest is implied.
- Counts that lead to no action. If nobody will act on "412 rows", leave them out.
- Statements that need missing context. "The data guard is dropped, not ported" means nothing without what the guard protected and what replaces it. Write the context or cut the line.

## 8. Final cold read

Before a document page is handed over, a fresh subagent reads it cold, with only the page, its message from section 1 and the cut list in section 7. It returns the sentences it would cut and why, and every block whose opening "the" it can't resolve from that block alone. Apply the cuts that hold. Do not give it your draft notes or your reasons, or it defends the draft instead of reading it.
