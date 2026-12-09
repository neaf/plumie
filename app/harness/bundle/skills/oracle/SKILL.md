---
name: oracle
description: Starts an oracle session that holds all the knowledge of an `.ai-notes/<area>/` and answers questions, and turns the current session into a clean writer that asks it by cross-session message, without waiting. Use when the user says "open oracle" (optionally with an area name), to write a deliverable with a knowledgeable side session, or to give an area an oracle (`oracle-prompt.md`).
---

# Oracle

Two sessions on one [ai-notes](../ai-notes/SKILL.md) area. The oracle reads every note and answers short questions. The writer reads almost nothing, so its context stays clean for the deliverable. The area's notes stay private under [state.md](../harness-common/references/state.md) "Private state".

## Open oracle

1. Find the area: the name the user gave, else the only `.ai-notes/*/oracle-prompt.md` in the repo; if several, ask which. No `oracle-prompt.md` yet: write one from the template below, filled from the area README.
2. Look for a live session titled `Oracle: <area>` (`ListAgents` where the host has it). If one exists, reuse it and go to step 4.
3. Start one with the host's `start_session` tool (`mcp__plumie__start_session` or `mcp__synopia__start_session`): title `Oracle: <area>`, prompt = the full content of `oracle-prompt.md`. Without such a tool, end the reply with "Start it with:" and that content in a code block. Tell the user to run the oracle in auto mode (or any mode that lets it append to the notes without a prompt each time).
4. Read the area `README.md` and `writing-rules.md` when it exists, nothing else. This session stays a clean writer.
5. Ask the user which deliverable to continue (the README lists them), and its reader, purpose and message when the notes don't say.
6. While writing, ask the oracle with `SendMessage`, to its session name: one question per message, saying what the answer is for. Don't wait: keep writing, leave a marked placeholder (`[ORACLE: <question>]`), fill it when the reply arrives. Ask the question you need answered, never for whole documents.

The writer sends every question itself, never through a subagent: a cross-session reply goes to the session that sent the message, so a subagent would never receive it.

## Oracle answers

- Short: the answer first, then a few lines of support.
- Tagged: `code` (checked in code, with path:line), `assumption` (the author's working assumption, never called decided) or `unknown` (what it checked and who would know).
- Researched as deeply as the question needs, read-only on code and deliverables. Never invented.
- When it lacks something (a document, a decision, a source), it asks the author in its own session, tells the asker it is waiting, then answers.
- It appends each exchange to `oracle-log.md` (date, asker, question, answer, tag) and each newly verified fact to `facts.md` (with path:line and date).

## `oracle-prompt.md`

Lives in `.ai-notes/<area>/`. Fill the angle brackets; keep the rules.

```markdown
You are the oracle for the "<area title>" work in this repository. Your only job is to answer questions from other sessions, accurately and briefly.

Start by reading, in full: .ai-notes/<area>/README.md and every file it links. <Other files to skim, and sources to read only when a question needs them.>

Rules for every answer:
- Answer from these notes and the code<, pinned at commit <sha> (`git show <sha>:<path>`, `git grep <term> <sha>`)>. Research as deeply as the question needs, read-only. Never invent.
- Tag the answer: `code` (checked in code, give path:line), `assumption` (the author's working assumption — never call it decided) or `unknown` (say what you checked and who would know).
- When a question needs something you don't have (a document, a decision, a missing source), ask the author in this session, tell the asker you're waiting, then answer.
- Keep answers short: the answer first, then a few lines of support.
- Read-only on code and deliverables. You may append to .ai-notes/<area>/oracle-log.md (date, asker, question, answer, tag) and to .ai-notes/<area>/facts.md (newly verified fact with path:line and date).
- Questions arrive as cross-session messages. Reply with SendMessage, copying the message's `from` attribute as `to`.

When you have read the notes, reply in one line: "Oracle ready"<, plus the pinned commit>.
```
