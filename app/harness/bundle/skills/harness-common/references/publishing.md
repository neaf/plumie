# Publishing

How a harness skill puts a document where its readers are. The calling skill names the documents it keeps, who reads each (agents or a person), the default place and the source of truth. The mechanics below are the same for every skill.

## Format

The format follows the global rule for documents (`instructions/global.md`), never the skill:

- A document for agents (requirements, architecture, notes, briefs, run state, the drafts and plans agents build from) is markdown, kept where the skill keeps it. It is not published.
- A document a person reads or reviews is a designed, self-contained HTML page ("HTML page" below).
- Another format or a document tool only when the user asks for one for that document ("Document tool" below). Never by default.

## Source of truth

The calling skill says which copy wins:

| Skill | Source of truth | Published copy |
|---|---|---|
| attack-plan-create | the markdown drafts in `.attack-plan/<slug>/draft/`, which agents build from | pages for the reviewers. Reviewer edits flow back into the drafts. |
| qa-session | the published page | the page itself, read by the team. The notes keep decisions and sources, never a second copy. |

## Choose the place

Ask once at intake where the documents for people go, and record the answer in the resume file: a folder (the calling skill's default, or one the user names), or a document tool when the user asks for one. The format is not asked: it follows "Format".

## HTML page

- Design each page for its content with the `frontend-design` skill and write it with [writing-craft](../../writing-craft/SKILL.md). Without `frontend-design`, design for the same goals by hand.
- One file per page: inline CSS and JS, images as `data:` URLs, no network request, opens by double-click. Links between the pages of a set are relative; links outside are absolute.
- Write to the calling skill's default folder, or the one the user named.
- Commit or open a pull request only when the user asks, or when the team commits docs of this kind. Otherwise the file stays uncommitted; to keep it out of `git status`, use `.git/info/exclude` ([state.md](state.md) "Private state").
- Reviewers comment in a pull request, in the file, or to the agent. Read those comments before the next rework.

## Document tool

Only when the user asked for it for this document. Find its tools with the session's tool search, by the tool's name or "create page". Never guess tool names. With no such tool, tell the user and publish the HTML page.

1. Create the pages from the markdown source: the drafts, or the content file the skill's Builder wrote. Map the parts:
   - the first heading becomes the title;
   - blockquotes become the tool's callout block, keeping the bold labels;
   - checkboxes become the tool's to-do blocks;
   - tables become the tool's tables, with the same columns;
   - Mermaid blocks become code blocks in Mermaid.
2. Record each page's URL, and its id when the tool needs one, in the resume file.
3. Read back each page after each write. Compare with the source: headings and their numbering, checkbox count, table columns, the links between pages, and no tag showing as text. Report each difference in one line.
4. Before every update, fetch the page again.
5. Prefer small anchored edits over replacing the page. Never duplicate a page as a backup.

## Reviewer edits

- A reviewer's edit on the published page is kept. Never restore a block they removed, and keep their wording.
- Before the next rework, compare the published page with the local copy and report each reviewer edit as a change, never overwrite it silently.

## Tool quirks

A tool quirk found during a run goes into the resume file under "Tool notes", one line each. A quirk of a tool with a topic doc goes into that doc, with symptom, cause, workaround and the step it changes.

## Every target

No tracking data, no secrets, and no personal details beyond the test data the page needs.
