---
name: oracle
description: Starts an oracle session that holds all the knowledge of an `.ai-notes/<area>/` and answers questions, and turns the current session into a clean writer that asks it by cross-session message, without waiting. Use when the user says "open oracle" (optionally with an area name), to write a deliverable with a knowledgeable side session, or to give an area an oracle (`oracle-prompt.md`).
---

# Oracle

Two sessions on one [ai-notes](../ai-notes/SKILL.md) area. The oracle reads every note and answers short questions. The writer reads almost nothing, so its context stays clean for the deliverable. The area's notes stay private under [state.md](../harness-common/references/state.md) "Private state".

## The oracle's record

An area has one oracle at a time, and the area's `sessions.md` records it ([ai-notes](../ai-notes/SKILL.md) "Session log"). That line is the only record: no other file repeats the id or the name. Because the record lives in the notes, a new writer session, a new day or a host restart finds the same oracle instead of opening a second one (the user, 2026-12-09).

- The oracle writes its own line when it starts, as every session does, with "what it did" beginning with the marker: `Oracle, reached as "<name>". <what it did>`. `<name>` is the name peers see it by (`Oracle: <area>` when started by this skill). The line already holds the date, the host, the session id (`$CLAUDE_CODE_SESSION_ID`) and the folder.
- The current oracle is the last line whose "what it did" begins with `Oracle,`. A replaced one begins `Oracle (replaced <date> by <new id>),`: the session that starts the replacement rewrites the old line's marker, the one edit it makes to another session's line.
- An oracle that answers but has no line, such as one started before this rule, is asked once by message to add it.

## Open oracle

Load the `ai-notes` skill: this run's notes live in `.ai-notes/<area>/`, and this session logs itself there.

1. Find the area: the name the user gave, else the only `.ai-notes/*/oracle-prompt.md` in the repo; if several, ask which. Load the `ai-notes` skill and add this session's line, the writer's, to the area's `sessions.md` ("Session log"). Create the file if it's missing. No `oracle-prompt.md` yet: write one from the template below, filled from the area README. One written before the record rule lacks its first step: add it from the template.
2. Read the record: the current oracle's line in the area's `sessions.md`. Then, in this order:
   - **Reachable**: `ListAgents` lists its name or session id. Reuse it and go to step 4. Never start a second one.
   - **Not reachable, transcript kept**: `sessions.py <area>` ([ai-notes](../ai-notes/SKILL.md) "Finding and analysing sessions") prints its transcript path. Wake that session instead of starting a new one. First check that no live process holds it: a `~/.claude/sessions/<pid>.json` whose `sessionId` is the oracle's and whose `pid` runs (`kill -0 <pid>`) means it is open but not reachable from here, so tell the user where it runs and stop; never read the `.key` files there. Otherwise use a host tool documented to resume a session by id (a `wake_session` tool, or a `start_session` whose schema takes a session id). Without one, end the reply with the one action: "Resume the oracle with `claude --resume <id>`, run in `<folder>`", or the host's own way to reopen that session. Once it is back, send it one line asking it to confirm it is ready, then go to step 4.
   - **No record, transcript gone, or the user asks for a fresh one**: go to step 3.
3. Start one with the host's `start_session` tool (`mcp__plumie__start_session` or `mcp__synopia__start_session`): title `Oracle: <area>`, prompt = the full content of `oracle-prompt.md`. Without such a tool, end the reply with "Start it with:" and that content in a code block. Tell the user to run the oracle in auto mode (or any mode that lets it append to the notes without a prompt each time). The new oracle writes its record line; when an older oracle was recorded, mark it replaced (above).
4. Read the area `README.md` and `writing-rules.md` when it exists, nothing else. This session stays a clean writer.
5. Ask the user which deliverable to continue (the README lists them), and its reader, purpose and message when the notes don't say.
6. While writing, ask the oracle with `SendMessage`, to its recorded name: one question per message, saying what the answer is for. Don't wait: keep writing, leave a marked placeholder (`[ORACLE: <question>]`), fill it when the reply arrives. Ask the question you need answered, never for whole documents.

The writer sends every question itself, never through a subagent: a cross-session reply goes to the session that sent the message, so a subagent would never receive it.

### When a send fails

Don't retry blindly and don't open a second oracle. Re-read the record (another session may have replaced the oracle) and `ListAgents`, then take step 2's branch for what you find: reuse, wake, or tell the user the one action. A question that could not go out stays in its `[ORACLE: ...]` placeholder, marked `unsent`; once the oracle is back, send every unsent question again, one per message, and keep writing meanwhile.

## Oracle answers

- Short: the answer first, then a few lines of support.
- Tagged: `code` (checked in code, with path:line), `assumption` (the author's working assumption, never called decided) or `unknown` (what it checked and who would know).
- Researched as deeply as the question needs, read-only on code and deliverables. Never invented.
- When it lacks something (a document, a decision, a source), it asks the author in its own session, tells the asker it is waiting, then answers.
- It records itself in the area's `sessions.md` when it starts ("The oracle's record").
- It appends each exchange to `oracle-log.md` (date, asker, question, answer, tag) and each newly verified fact to `facts.md` (with path:line and date).

## `oracle-prompt.md`

Lives in `.ai-notes/<area>/`. Fill the angle brackets; keep the rules.

```markdown
You are the oracle for the "<area title>" work in this repository. Your only job is to answer questions from other sessions, accurately and briefly.

First, add your line to .ai-notes/<area>/sessions.md as the ai-notes skill's "Session log" says, with your session id (`echo "$CLAUDE_CODE_SESSION_ID"`), and begin its last field with `Oracle, reached as "<your name as peers see it>".` That line is how writers in later sessions find you again.

Then read, in full: .ai-notes/<area>/README.md and every file it links. <Other files to skim, and sources to read only when a question needs them.>

Rules for every answer:
- Answer from these notes and the code<, pinned at commit <sha> (`git show <sha>:<path>`, `git grep <term> <sha>`)>. Research as deeply as the question needs, read-only. Never invent.
- Tag the answer: `code` (checked in code, give path:line), `assumption` (the author's working assumption — never call it decided) or `unknown` (say what you checked and who would know).
- When a question needs something you don't have (a document, a decision, a missing source), ask the author in this session, tell the asker you're waiting, then answer.
- Keep answers short: the answer first, then a few lines of support.
- Read-only on code and deliverables. You may append to .ai-notes/<area>/oracle-log.md (date, asker, question, answer, tag) and to .ai-notes/<area>/facts.md (newly verified fact with path:line and date).
- Questions arrive as cross-session messages. Reply with SendMessage, copying the message's `from` attribute as `to`.

When you have read the notes, reply in one line: "Oracle ready"<, plus the pinned commit>.
```
