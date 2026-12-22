# Claude Code transcripts

How Claude Code writes a session to disk, as Plumie reads it. The format is undocumented. Facts hold for CLI 2.1.325 to 2.1.330 (the pinned SDK 0.3.330 bundles 2.1.330; the terminal and shell-edit runs used an installed 2.1.325). Sources: code, tests, and shape-only scans of local transcripts (record kinds, field names, value types and counts, no values), each named with its date below.

Pid files under `~/.claude/sessions/` are in [Claude Code terminals](Claude%20Code%20terminals.md). What the SDK stream says live is in [Agent SDK](Agent%20SDK.md).

## Files

| Path | Holds |
|---|---|
| `~/.claude/projects/<folder>/<sid>.jsonl` | the main conversation, one JSON record per line |
| `~/.claude/projects/<folder>/<sid>/subagents/agent-<aid>.jsonl` | one subagent's conversation |
| `~/.claude/projects/<folder>/<sid>/subagents/agent-<aid>.meta.json` | the subagent's facts: `agentType`, `isFork`, `description`, `toolUseId`, `spawnDepth`, `requestShape`, `finished` |
| `~/.claude/plans/<slug>.md` | the plan text the CLI writes before ExitPlanMode asks |

- `CLAUDE_CONFIG_DIR` moves the whole tree; the backend's `--claude-dir` follows it.
- Records are single lines, usually under 60 KB; one record can be many MB (images, long tool results). The largest session seen is 96.9 MB. Test: `tail.test.ts` parses 50 MB within its CPU budget.
- Code: `transcripts.ts`, `transcript-files.ts`, `tail.ts`.

### How the files are read

- One timer each second: per open chat one stat of its main file, one stat of its `subagents/` folder, and the folder listed only when its stamp (inode, mtime) changed, or when the last listing came within 50 ms of that mtime (a folder's mtime can be a few ms coarse on Linux, so a file added right after a listing may leave the stamp as it was). Each known meta is stat'ed at every tick until it says `finished`, then every 10th tick. A running subagent's file is stat'ed at every tick, a finished quiet one every 10th.
- fs.watch on the main file, its project folder, the session folder and `subagents/` wakes a read sooner. A burst of events (each write fires on the file and its folder) is one read, 20 ms after the first event.
- Every read goes in 4 MiB slices, one per event-loop turn: the backlog at the start, and a later read of more (a rewrite read again from 0, a large record) as well (`tail.ts` `check`). The SDK's `result` that arrives while slices remain ends the turn after the last slice.
- A failure while reading (a reducer throw on a record, a failed look for a file) is logged once and never thrown out of a timer; the next tick tries again.
- Code: `transcripts.ts` `poll`, `guarded`, `sdkResult`; `tail.ts` `Tailer`, `SubagentWatcher`. Test: `tail.test.ts` "the subagent watcher lists its folder only when …", "a burst of watch events is one read"; `transcripts.test.ts` "sdkResult while the backlog is read in slices …"; `k-checks.test.ts` K3.

### Quirk: the project folder's name is the CLI's

- Symptom: a path built from a session's cwd misses its transcript.
- Cause: `<folder>` is the realpath of the session's cwd with every non-alphanumeric character replaced by `-` (`/tmp/x` gives `-private-tmp-x`), a rule the CLI doesn't document and can change.
- Workaround: Plumie never builds it: it globs `projects/*/<sid>.jsonl` and takes the first match in name order, and maps sessions to folders by `listSessions().cwd` ([Agent SDK](Agent%20SDK.md#sessions-list-resume-fork)).
- Code: `transcript-files.ts` `findTranscript` (also used by `cli-terminals.ts` `end`). Source: the SDK spike (not in the repo).

### Quirk: a new session's file comes late

- Symptom: a new session has no transcript right after the SDK's `system/init`.
- Cause: the JSONL appears about 1 s after `system/init` for a new session.
- Workaround: `transcripts.ts` `poll` looks again for a file that doesn't exist yet: each second for its first 10 s, then every 2 s, after a minute every 5 s. Any SDK event of the chat's process (its result, a task's start or end) starts the count again, so a chat that sends after a long wait finds its file within a second.
- Code: `transcripts.ts` `poll`, `find`, `edit`; `transcript-files.ts` `nextLookAt`. Test: `transcripts.test.ts` "a missing file is looked for …". Source: live run S1-6.

### Quirk: subagent meta lags or is half-written

- Symptom: `agent-<aid>.jsonl` exists with no `.meta.json`, or the meta fails to parse, or it lacks `finished` (5 of 162 seen).
- Cause: the CLI writes the two files separately and rewrites the meta in place.
- Workaround: the subagent watcher reports each `agent-<id>.jsonl` once and each meta whenever its size and mtime change; a meta that fails to parse is skipped and read again at the next scan. A missing `finished` is not an end. An in-place rewrite leaves the folder's mtime as it was, so the metas are stat'ed on their own, not only when the folder changed: a meta without `finished` at every scan, a finished one every 10th scan (a later change to it shows within about 10 s).
- Code: `tail.ts` `SubagentWatcher`. Test: `transcript-agents.test.ts` "a subagent file seen before its meta"; `tail.test.ts` "the subagent watcher lists its folder only when …".

### Quirk: plan approval rewrites the file

- Symptom: after an ExitPlanMode approval the JSONL shrinks or changes inode; offsets past the old end read garbage.
- Cause: the CLI rewrites the session file on plan approval: it shrinks, gets a new inode, or is rewritten in place under the same inode, even grown.
- Workaround: the tailer resets (reads from 0, rebuilds state) on a shrink, an inode change or a rewrite in place. A same-size file with a new mtime whose first and last 4 KB are unchanged is a bare touch: nothing is read again. A file that grew is an append while the first 4 KB and the 4 KB before the old end are unchanged, else a rewrite. A rewrite in place that changes only the middle is missed. The size, mtime and the two 4 KB are taken at every read that reaches the end, a read slice that ends exactly there included.
- Code: `tail.ts` `step`, `sigOf`, `resetState`; `transcript.ts` `reset` (a new `ReadState`, and a new file state in each part). Test: `tail.test.ts` "a bare touch …", "a rewrite in place that grows resets …", "a slice that ends exactly at the end of the file …". Source: live run S3.

### Clear

`/clear` makes a new session id; it doesn't keep the old one.
- The SDK says so: `conversation_reset {new_conversation_id, trigger: 'clear'}`, "Emitted by /clear, plan-mode exit, fresh-session, and onboarding flows. The surface should mount a fresh transcript under new_conversation_id" (`sdk.d.ts` `SDKConversationResetMessage`). `session.ts` rekeys the session on it (`sessions.ts` `rekey`, why `reset`).
- The files (shape scan, 2026-12-03, 8 files): the new id gets its own `<new id>.jsonl`, with one `sessionId` throughout. Its first records are `mode`, `file-history-snapshot` or `attachment` lines, then the `/clear` command's user records (`<command-name>/clear</command-name>`, about record 4 to 8). The old `<old id>.jsonl` and its `<old id>/subagents/` folder stay as they were, and no record of the new file links to them reliably. So the new file has none of the old subagents.
- Workaround: on a reset `Transcripts.rekey` carries the old reading's finished "For review: …" subagents, with their own conversations, into the new reading (`Transcript.carry`), so they stay in To review and can be marked until the session closes. A daemon restart reads the new id's file alone, so they are gone then.
- Code: `transcripts.ts` `rekey`, `transcript-agents.ts` `carry`. Test: `publisher.test.ts` "review: after a /clear …"; page check `rail`.

## Record types

Every record has `type`. Most carry the common fields `parentUuid`, `isSidechain`, `userType`, `entrypoint` (`cli` for a terminal, `sdk-ts` for an SDK-driven CLI, `sdk-cli` in older files), `cwd`, `sessionId`, `version`, `gitBranch`, `uuid`, `timestamp`. Assistant records also carry `requestedModel` and `effort` (a string, or `{level}`).

| `type` (subtype) | Meaning | Read by Plumie |
|---|---|---|
| `user` | your prompt, a slash command, tool results, meta notes | yes |
| `assistant` | one content block of Claude's response | yes |
| `attachment` with `attachment.type: queued_command` | a message or notification that arrived during a turn | yes |
| `system` `turn_duration` | turn end: `durationMs`, `messageCount`, `pendingBackgroundAgentCount`, `isMeta` | yes |
| `system` `stop_hook_summary` | turn end: `hookCount`, `hookInfos[{command, durationMs}]`, `hookErrors`, `preventedContinuation`, `stopReason`, `toolUseID` | yes |
| `system` `api_error` | a request the CLI retries ("Retried requests") | yes |
| `permission-mode` | `{permissionMode, sessionId}` | yes |
| `custom-title` | `{customTitle, sessionId}`, your rename (no `uuid`, no `timestamp`); an empty one removes it | yes |
| `agent-name` | `{agentName, sessionId}`, right after a `custom-title` | no |
| `system` `local_command` | a local command's output: `content` (`<local-command-stdout>…`), `commandRun`, `level`, `isMeta` | no |
| `ai-title` | `aiTitle`, Claude's title | yes |
| `pr-link` | `prNumber` | no |
| `mode` | `{mode, sessionId}`, beside each `permission-mode` | no |
| `queue-operation` | `{operation, content, commandUuid, deliveryId, reason}` | no |
| `last-prompt`, `atis-latch`, `file-history-snapshot`, `api-request*`, `tools-used`, `cost-state`, `system` `away_summary` | bookkeeping | no, skipped silently |

Code: `claude-jsonl.ts` `classify`. Source: shape scan 2026-11-24.

## Assistant records: one block per record

- Each assistant record holds exactly one content block (841 of 841 in one session, 5,803 of 5,803 in its 94 subagents), with `apiBlockIndex`.
- The records of one response share `message.id` (1 to 9 records per id). Two records of one id with the same block type are common (two `tool_use`).
- A thinking block arrives as its own record before the text of the same id.
- Live, every `stream_event` `message_start` id equals the assistant records' `message.id` (7 of 7), so the stream preview is keyed by message id and block and cleared when a record of that id and block type lands. Code: `session.ts` `StreamPreview`.
- An API-error turn writes an assistant record with `isApiErrorMessage`, `error` (string), `failedResponseHadNoToolCall`, `streamCutCause`, `truncatedAfterOutput` and a text block.

### Quirk: one response spans several records

- Symptom: a question followed by another tool use of the same response read as answered; a running Bash followed by a text block read as done.
- Cause: a response's blocks are separate records, so the last record alone is not the response.
- Workaround: Plumie keys the latest response by `message.id` (by the record when it has none) and gathers its tool uses over all its records: a question in one record followed by another tool use in the next still waits, and a running Bash followed by a text block still runs.
- Code: `transcript.ts` `assistant`, `waiting`. Test: `transcript.test.ts` "a pending ask followed by a later block of its message still waits".

## User records and text prefixes

| Text starts with | Meaning |
|---|---|
| `<command-name>` then `<command-args>` | a slash command you typed |
| `<command-message>` then `<command-name>` and `<command-args>` | a skill's slash command (shape scan, 2026-12-14, an SDK-driven chat opened with one); read as the command, else the chat has no first prompt and no title. Code: `claude-jsonl.ts` `bodyOf`. Test: `transcripts.test.ts` "a chat opened with a skill command" |
| `<task-notification>` | a background task or subagent ended (see Background work) |
| `Another Claude session sent a message` (an `isMeta` record holding `<agent-message from="<aid>">`, report after `The report follows:`) | a subagent's report |
| `Another Claude session sent a message:` with `<cross-session-message from="uds:…" from-name="…">` (`turnOrigin: 'peer'`) | a message from another Claude session (see Messages between sessions) |
| `[Request interrupted by user]` | you stopped the turn |
| `[Request interrupted by user for tool use]` | you turned a tool down; Claude carries on |
| `[Tool call interrupted` | a tool result the CLI writes on resume for a question a quit left open |
| `[Image: source: <tmp path>]` (isMeta) | the CLI's own note after a pasted image; skipped |
| `<bash-input>`, `<bash-stdout>`, `<bash-stderr>` | a `!` command and its output; one record can hold several, and text after them (see Bash mode records) |
| any other `<` | system reminders, local command output, hooks; skipped unless it holds an image |

- `isMeta` records are skipped except a subagent's report, a scheduled task's prompt ("A scheduled task's turn") and a message from another session.
- A user record whose content is only `tool_result` blocks is not a prompt.
- An AskUserQuestion result reads `The user answered: "<question>"="<pick>" notes: <note>. …`, ending "Read the answers carefully"; multi-select picks join with `, `. A question turned down reads "doesn't want to proceed". Code: page `md.js` `parseAnswers`, `parseNotes`; `card.js` `splitAnswer`.
- Tool results: Edit and Write carry `toolUseResult.structuredPatch` (hunks with `oldStart`, `oldLines`, `newStart`, `newLines`, `lines`); a Write that creates a file has `type: "create"` and `content` instead.

Code: `claude-jsonl.ts` `bodyOf`, `userOf`. Test: `claude-jsonl.test.ts`. Source: live runs S3 and M1-final.

### Quirk: `toolUseResult` describes one result only

- Symptom: a record with several `tool_result` blocks gives each the first one's patch or task id.
- Cause: `toolUseResult` sits on the record, not on a block, and describes its first `tool_result` only.
- Workaround: `toolUseResult` is read for the record's first result; later results take their facts from their own text (a task id from its sentence, "Background output") or their `tool_use` input.
- Code: `claude-jsonl.ts` `userOf`, `toolResultOf`. Test: `claude-jsonl.test.ts` "toolUseResult …".

### Quirk: the reader depends on the CLI's wording

- Symptom: after a CLI update, a stop reads as a reply, an auto-mode block as a failure, a background shell has no id, or a subagent that waits reads as finished, with no error anywhere.
- Cause: these facts reach the transcript only as fixed CLI text, which can change in any release without notice.
- Workaround: each sentence or prefix is one constant in one module, and a test with an invented record pins each. A change shows as a failing fixture first, never as a crash: an unknown text reads as plain text.

| Text | What it tells | Constant |
|---|---|---|
| `[Request interrupted by user`, `… for tool use`, `[Tool call interrupted` | a stop, a turned-down tool, a cut-short result | `claude-jsonl.ts` `STOP_MARKER`, `TURNED_DOWN_MARKER`, `CUT_SHORT` |
| `Permission for this action was denied by the Claude Code auto mode classifier` | an auto-mode block | `claude-jsonl.ts` `AUTO_MODE_BLOCKED` |
| `Tool permission request failed:` | a permission request nobody answered | `claude-jsonl.ts` `UNANSWERED_TEXT` |
| `<tool_use_error>…</tool_use_error>` | the CLI's wrapper of an error result | `claude-jsonl.ts` `ERROR_TAG` |
| `Command running in background with ID: `, `Command was manually backgrounded by user with ID: `, `Command was moved to the background (ID: `, `Monitor started (task ` | a background task's id | `claude-jsonl.ts` `TASK_ID` |
| `Output is being written to: <path>.output` | a shell's output file | `claude-jsonl.ts` `OUTPUT_FILE` |
| `is waiting on its own background work` | a subagent that is not over | `claude-jsonl.ts` `WAITING` |
| `Another Claude session sent a message`, `This came from another Claude session`, `That "other Claude session" is`, `[SYSTEM NOTIFICATION`, `[Subagent hand-back]`, `The report follows:` | a report's or peer message's wrapper | `claude-jsonl.ts` `FOR_CLAUDE`, `reportText`, `peerOf` |
| `The user answered: "…"="…"`, `notes:` | AskUserQuestion's answers | page `md.js` `parseAnswers` |

Test: `claude-jsonl.test.ts`, `app/web/test/md.test.js`.

### A /rename's records

A typed `/rename <title>` (sent idle through the SDK; `rename` is in `system/init` `slash_commands` and in `supportedCommands()`) runs locally, with no model call, and the CLI writes, in this order and in three writes:

1. `custom-title` `{type, customTitle, sessionId}`, no `uuid`, no `timestamp`.
2. `agent-name` `{type, agentName, sessionId}`.
3. Together: `queue-operation` enqueue (`content` the typed text) and dequeue; a `user` record with `isMeta: true` and `<local-command-caveat>…`; the command's `user` record, `<command-name>/rename</command-name>`, `<command-message>rename</command-message>`, `<command-args><title></command-args>`, its `parentUuid` the caveat's; a `system` `local_command` record, `parentUuid` the command's. The command's `timestamp` is a few ms earlier than the caveat's.

The SDK gives a `result` `success` for it. A second `/rename` later in the session writes the same sequence again. Source: one scripted check, 2026-11-30 (SDK 0.3.330, a throwaway `CLAUDE_CONFIG_DIR`, two `/rename` in a row, the file polled every ms; shapes only).

#### Quirk: the Retitled line above its /rename

- Symptom: after `/rename`, the "Retitled “…” by you" line would sit above the `/rename` band that caused it.
- Cause: the title record comes before the command's records.
- Workaround: `transcript-titles.ts` holds the title item of a `custom-title` until a later record decides: the `/rename` command's record puts it right after the command; any other prompt, reply or turn end puts it before itself; it waits through the CLI's meta and system user records and up to three bookkeeping records (`HOLD_TITLE_FOR`: the `agent-name` and two `queue-operation`), across reads, since the three writes can land in separate reads. The header takes the new title at once. A `custom-title` that is the file's last meaningful record gets its line with the next record.
- Code: `transcript-titles.ts` `retitle`, `release`, `record`; `transcript.ts` `user`. Test: `transcript.test.ts` "a /rename's Retitled line comes after the command", "a rename with no /rename after it"; page check `titles`.

### A session's name

The CLI keeps a session's name in two places: the file (the last `custom-title`, which `listSessions()` gives as `customTitle` and a resumed process starts with) and the live process's memory (what its hooks get as `session_title`, and what a terminal shows). They agree only when the process itself renames:

| Way | File | A live process's name |
|---|---|---|
| `/rename <title>` sent into the process | `custom-title` and `agent-name`, then the command's records ("A /rename's records") | the new one |
| SDK `renameSession` while a process holds the session | one `custom-title`, no `agent-name` | still the old one, until a new process resumes it |
| SDK `renameSession` with no process | one `custom-title` | a later resume starts with the new one |

A `/rename` sent while a turn runs is queued (`queue-operation` enqueue at once) and runs right after the turn's `result`, as a turn of its own with no model call. The process wrote no stale title back: after a `renameSession`, two more turns and the process's end added no `custom-title` or `agent-name`. The SDK has a `rename_session` control request in its typings, but `Query` has no method for it.

- Only the live process's hooks read its name in memory (`session_title`). `claude --resume`'s picker and `listSessions()` (`customTitle` and `summary`) show the file's last `custom-title`. An SDK process has no screen of its own, and Plumie reads no `session_title`. So a stale name in memory shows nowhere a person looks.
- Plumie's Rename: `renameSession` at once, its own process running or not, mid-turn too; nothing goes into the process, nothing queues, no turn starts. A typed `/rename <title>` in the box is the same action (the page sends `rename`, `composer.js`); a bare `/rename` still goes to the CLI. A session another Claude Code holds (a terminal) is refused with a pointer to its `/rename`, so nothing writes under that process. A `/rename` typed in the terminal comes back through the `custom-title` record. Code: `session.ts` `rename`. Test: `takeover.test.ts` "rename: …"; page check `titles`.
- Source: scripted checks on 2026-12-08 and 2026-12-09 (SDK 0.3.330, CLI 2.1.330; haiku; scratch folders with a throwaway `CLAUDE_CONFIG_DIR`, scripts outside the repo; invented titles, shapes only): a `/rename`, a `renameSession` with the process live, turns with `UserPromptSubmit` hooks logging `session_title` (the old name), a second `/rename`, a `/rename` sent while a turn streamed, the process's end and a resume, `listSessions`, and `claude --resume` opened in a pty (the new name).

### Quirk: a subagent's edits have no structuredPatch

- Symptom: in a subagent's transcript, Edit and Write steps had no `+N −M` and no Files changed block, though the files changed.
- Cause: in an SDK-driven session (`entrypoint: "sdk-ts"`), a subagent's successful Edit or Write result record has no `toolUseResult` at all; it carries `permissionDecision` and `serverClassifierContext` instead. Only an error result has one, a string. The main conversation's records of the same session have the full `{filePath, oldString, newString, originalFile, structuredPatch, userModified, replaceAll, contentNotInModelContext?}` (Edit) and `{type, filePath, content, structuredPatch, originalFile, userModified}` (Write). Same cause as the subagent shells' missing task id below. Seen in two subagents of one live session (2026-11-25, 20 Edits and 2 Writes, keys only).
- Workaround: a result with no patch takes the change from its `tool_use` input. An Edit is `old_string` against `new_string`, their common first and last lines as context, with no line numbers, because the place in the file isn't in the record. `replace_all` shows the one replacement. A Write is its `content` as added lines from line 1, never marked new, because whether it made or replaced the file isn't recorded. An error result gets no patch.
- Code: `claude-jsonl.ts` `inputEditOf`, `transcript-tools.ts` `inputEdits`; the page leaves the number column empty for an `unnumbered` patch (`transcript.js` `diffHTML`). Test: `claude-jsonl.test.ts` "inputEditOf", `transcript-tools.test.ts` "a subagent's edit with no toolUseResult", page check `files`.

### Images and image tags

- Image blocks in tool results are `{type: 'image', source: {type: 'base64', media_type, data}}`. All 725 seen came from Read; no MCP image result appears in any transcript seen, and the code reads one like a Read image.
- A Read of an image repeats the bytes in `toolUseResult.file` `{base64, type, originalSize, dimensions}` (614 of 614). Plumie reads only the block. Test: `images.test.ts`.
- A pasted image: one text block holding `[Image #N]` tags, then the image blocks in tag order, never interleaved. The counter spans the session (#3, #4, then #5 in the next prompt). Records carry `imagePasteIds`. A message Plumie sends gets the same shape and the CLI adds `imagePasteIds` with its own counter. Whether the CLI renumbers after a removal is `unverified`.
- Image size comes from the header bytes: PNG IHDR; GIF `GIF89a` width and height little-endian at 6-9; WebP VP8 start code `9d 01 2a`, VP8L signature `0x2f` with 14-bit width-1 and height-1, VP8X 24-bit width-1 and height-1; JPEG SOF gives height before width, APP segments are skipped (scan the first 64 KB). A WebP whose VP8 start code or VP8L signature doesn't match gives no size. Test: `images.test.ts`. Code: `image-header.ts` `imageSize`.

#### Quirk: mislabelled image type

- Symptom: a thumbnail has no size or the wrong shape.
- Cause: a record can label JPEG bytes `image/png`; browsers go by the bytes.
- Workaround: `imageSize` tries the declared type first, then the other served types.
- Code: `image-header.ts` `imageSize`.

## Messages sent during a turn

- A message sent while a turn runs lands as an `attachment` record, `attachment.type: queued_command`, text in `attachment.prompt`, `commandMode: 'prompt'`, with its own uuid. There is no user record for it.
- `prompt` is a string, or an array of text and image blocks (a message with a pasted image). Test: `images.test.ts`.
- Task notifications and subagent hand-backs queued during a turn use the same record with another `commandMode` (`task-notification`).
- Other fields seen: `delivery_id`, `humanTurn`, `imagePasteIds`, `isMeta`, `origin`, `runId`, `source_uuid`, `usage`, `toolsUsedDelta`.
- A `shouldQuery: false` message (bash mode) is written as a `queue-operation` record, then a plain `user` record with string content and `queueTranscriptOnly`, `promptId`, `promptSource`, `turnAttributionKey`, `permissionMode`; the ones held together go in one record (see Bash mode records).
- The reader cuts any prompt text past `MAX_TEXT` (6,000 characters) and ends it with `\n\n[cut: message continues]`; the outbox match takes that marker off before it compares a landed prompt with the message sent. The marker is Plumie's, not the CLI's.

Code: `claude-jsonl.ts` `classify` (attachment); `step-display.ts` `clip`, `MAX_TEXT`; `session.ts` `settleOutbox`, `landsAs`. Source: live runs S3 and `bang`.

### Text cuts

The reader cuts record text it keeps: prompts and replies at 6,000 characters, a step's object at 200, a command at 300, a name at 80, a preview at 20 lines and 4,096 bytes, a diff at 400 lines.

- A cut counted in UTF-16 units (`cutAt`, `clip`) stops one unit early when it would split a surrogate pair, so an emoji at the cut goes whole or not at all.
- A cut counted in bytes (`cutBytes`: previews, diff lines) backs off to the start of the UTF-8 character it would split. A U+FFFD the text itself holds stays.
- A diff line is kept to 2,048 bytes and then ends in `…`: a Write of a minified bundle is one line of megabytes, and the item keeps its patch while the log is open. The patch's counts and its `cut` (400 lines) still describe the whole diff.
- Code: `step-display.ts` `cutAt`, `cutBytes`, `clip`, `previewOf`, `patchOf`, `MAX_DIFF_LINE_BYTES`. Test: `step-display.test.ts`, `transcript-tools.test.ts` "a step whose command has an emoji at the 300th unit".

### Quirk: a message sent during a turn has no prompt record

- Symptom: a message you sent mid-turn would stay in the outbox for ever, or never show in the log.
- Cause: the CLI writes it only as a `queued_command` attachment, when the turn takes it in, with the attachment's own uuid; no `user` record holds it, and the SDK names its uuid only in `user_message_uuids` of the next `system/status` and the `result`.
- Workaround: `classify` turns a `queued_command` attachment into a prompt item marked `queued`; the outbox matches a landed item to a sent message by its id, else by its text (`landsAs`, with 2 s of clock slack); `status.ts` counts what the turn took in from `user_message_uuids`.
- Code: `claude-jsonl.ts` `classify`; `session.ts` `settleOutbox`, `landsAs`; `status.ts` `uuidsOf`. Test: `sessions.test.ts`, `images.test.ts`.

## Bash mode records

Plumie shares a `!` command as one message that starts a turn, `<bash-input>CMD</bash-input>\n<bash-stdout>OUT</bash-stdout><bash-stderr>ERR</bash-stderr>` with `client_composed: true` ([Agent SDK](Agent%20SDK.md#a--commands-end-as-a-turn)). Idle, the CLI writes it as a plain prompt `user` record, the content as sent, the message's uuid as the record's, no `queueTranscriptOnly`. During a turn it is one `queued_command` attachment whose `prompt` is the whole text, with `source_uuid` the message's uuid. `claude-jsonl.ts` `bodyOf` tells the two idle kinds apart by `queueTranscriptOnly` (`context`).

A command you typed into, and a command's context an interrupt cancelled, go as `shouldQuery: false` context ([Agent SDK](Agent%20SDK.md#a--command-you-typed-into)); a typed-into one has one line for its output, `<bash-stdout>The user ran \`CMD\` interactively for 4h 0m; it has ended.</bash-stdout><bash-stderr></bash-stderr>`, which `claude-jsonl.ts` `parseBashOutput` reads back as `typed`, and its row shows no output. Context sent as two `shouldQuery: false` messages, `<bash-input>CMD</bash-input>`, then `<bash-stdout>OUT</bash-stdout><bash-stderr>ERR</bash-stderr>`, is not written as two records:

- Idle: one `user` record with string content, the two texts joined with one `\n`: `<bash-input>CMD</bash-input>\n<bash-stdout>…</bash-stdout><bash-stderr>…</bash-stderr>`. Fields: `queueTranscriptOnly: true`, `mergedSendUuids` (one uuid for the two sends; not the record's own), `promptSource: 'sdk'`, `promptId`, `permissionMode`, `turnAttributionKey`. Before it: `queue-operation` enqueue, then one dequeue per send. It is written when the command is shared, at its own time, not with the next prompt (2 of 2, a live SDK-driven session, 2026-11-25).
- During a turn: two `attachment` records, `attachment.type: queued_command`, `commandMode: 'prompt'`, string `prompt` (the input, then the output), with `source_uuid`, `delivery_id`, `timestamp` (the enqueue time), and `rendered`, `renderedRole` on the record. They are written when the turn takes them in, after the tool result that was running; `queue-operation` `remove` records (`commandUuid`, `deliveryId`, `reason`) sit between them (2 of 2, same session).
- Whether the record's `uuid` is the first send's uuid is `unverified`; Plumie also matches by command and time. Whether the CLI ever joins held context into the next prompt's record is `unverified` (not seen); Plumie reads that shape too.

### Quirk: a `!` record holds more than one command

- Symptom: a `!` row would stay below later messages, just above the live line, as the run was never matched to a record.
- Cause: the CLI joins a command and its output, several commands in a row, and text after them, into one `user` record; during a turn the two `queued_command` records start with `<`, as system text does.
- Workaround: `claude-jsonl.ts` `splitBash` reads every leading command with its output and keeps the text after them. `transcript.ts` makes one bang item per command, in place: the record's uuid goes to its only command, or to the prompt after them (the commands get `<uuid>:bang<n>`), and that prompt keeps only its own text. `claude-jsonl.ts` `classify` keeps `queued_command` records whose prompt starts with `<bash-input>` or `<bash-stdout>`; they make one bang item and no queued prompt. The scripted SDK writes both shapes.
- Code: `claude-jsonl.ts` `splitBash`, `claude-jsonl.ts` `bodyOf` and `classify`, `transcript.ts` `user`, `bash-mode.ts` `settle`, `dev/scripted-sdk.ts` `flushHeld`. Test: `bang.test.ts` "splitBash", "in one record", "two commands in a row", "two queued_command attachments", "the one record the CLI joins it into"; `scripted-sdk.test.ts`; page check `bang`.

## Plumie's own context lines

Plumie writes a few messages of its own into a session, which then live in its transcript. Each wording is one constant, read back by the same module.

| Line | When | Constant |
|---|---|---|
| `<plumie-moved to="…">This session continues in <folder>. …</plumie-moved>` | a chat goes on in another folder, as a fork ([Agent SDK](Agent%20SDK.md#resume-and-fork-in-another-folder)) | `claude-jsonl.ts` `movedContext` |
| `Continue: the model's credentials were refreshed.` | an older version's resume of a turn that failed on the credentials, after its sign-in refresh; Plumie reads it, never sends it | `claude-jsonl.ts` `RESUME_TEXT` |
| `The user ran \`CMD\` interactively for …; it has ended.` | a `!` command you typed into ("Bash mode records") | `claude-jsonl.ts` `typedLine`, `parseBashOutput` |
| a recovered report as the CLI's `<task-notification>` | a report whose turn the process didn't live to run ("A subagent its process ended before its report turn") | `claude-jsonl.ts` `agentDoneNote` |

Code: `claude-jsonl.ts` `bodyOf` (the `moved` and `resumed` kinds). Test: `claude-jsonl.test.ts`, `sessions.test.ts`.

### Quirk: transcripts hold the predecessor's names

- Symptom: a transcript written before the rename shows its moved line as a system line, and a step of Plumie's own tools as a connection named "synopia" with no session link.
- Cause: transcripts are the CLI's files and are never rewritten. Before the rename the app wrote the moved line as `<synopia-moved to="…">…</synopia-moved>`, and its tools ran on the MCP server `synopia`, so their steps are `mcp__synopia__start_session` and `mcp__synopia__wake_session`.
- Workaround: both names are read for ever. `claude-jsonl.ts` reads `<plumie-moved` and `<synopia-moved` as the moved line. `own-tools.ts` (`OWN_SERVERS`) takes `mcp__plumie__*` and `mcp__synopia__*` as Plumie's own tools: their step words, card words and the session a start_session step started. The page's `connOf` (`transcript.js`) counts neither server as a connection. `store.ts` loads a state.json rule `mcp__synopia__<tool>` as `mcp__plumie__<tool>`, and a rules decision with choice `synopia` as `plumie` ([Daemon files](Daemon%20files.md#the-apps-identity)).
- Code: `claude-jsonl.ts` `bodyOf`, `own-tools.ts`, `store.ts` `normalize`, `transcript.js` `connOf`. Test: `claude-jsonl.test.ts` "the moved line under the predecessor's name", `agent-tools.test.ts` "under either server name", `store.test.ts` "written under the predecessor's name", `sessions.test.ts` "a transcript written under the predecessor's name", web `transcript.test.js` "Plumie's own tools".

## Turn ends

A turn opens with a prompt you typed (user record, slash command or `queued_command`) and closes with `turn_duration`, `stop_hook_summary`, an interrupt marker or the result of a permission request nobody answered (below). For a session Plumie's own process drives, the SDK's `result` closes it too.

| Writer | Writes at a normal turn end |
|---|---|
| interactive CLI (`entrypoint: cli`) | `stop_hook_summary`, then `turn_duration` (1,464 of 1,466) |
| SDK-driven CLI (`entrypoint: sdk-ts`; `sdk-cli` in older files) | nothing, unless a Stop hook ran: then `stop_hook_summary` with `hookCount` 1 or more, before the SDK's `result`. `turn_duration` hardly ever (2 of 19 in older files, 0 in run TE-1) |
| either, interrupted or `error_max_turns` | neither |
| interactive CLI, API-error turn | `turn_duration` only (5 of 5) |

- An interrupt marker is followed by neither record in 28 of 32 cases; the marker itself closes the turn.
- Live run TE-1, 2026-11-27 (SDK 0.3.330, CLI 2.1.330; haiku; a scratch folder with a throwaway `CLAUDE_CONFIG_DIR`, script outside the repo; shapes only). With no Stop hook, a text-only turn, a turn with a foreground Bash, a turn that started a background shell, the turn of that shell's notification and a turn that took in a queued message each wrote, after the prompt, only attachments, the `assistant` records, a `tool_result` and the untimed `last-prompt`, `cost-state` and `ai-title` records: no `system` record at all. With `settings: {hooks: {Stop: [...]}}` (one command hook), each turn wrote one main-thread `stop_hook_summary` (`hookCount: 1`, `hookInfos`, `hookErrors`, `failedHookErrorIndexes`, `hookAdditionalContext`, `preventedContinuation`, `stopReason`, `hasOutput`, `level`, `toolUseID`) after the reply and before `result`. A background task's notification runs as a turn of its own: `queue-operation` enqueue and dequeue, then a `user` record. The SDK's order for every turn: `session_state_changed: running`, `system/init`, `system/status`, the replies, `result`, `session_state_changed: idle`, also with the background shell still running.

### Quirk: SDK-driven turns have no turn end

- Symptom: "Worked for" missing on sessions Plumie drives, or shown only once your next prompt lands, above it; the transcript's turn stays open, so with no process of Plumie's the session reads Thinking for up to `QUIET_MS`.
- Cause: the SDK-driven CLI writes no turn-end record unless a Stop hook ran (run TE-1). Plumie's own processes have a Stop hook ([Agent SDK](Agent%20SDK.md#scheduled-tasks)), so their normal turn ends write a `stop_hook_summary` (run CR-1); interrupted turns and other apps' SDK sessions still write none.
- Workaround: for Plumie's own process the SDK's `result` is the turn's end: `session.ts` passes it to `Transcripts.sdkResult` (the file read first), and `Transcript.sdkResult` closes the turn and gives your latest prompt of the turn its time, from the turn's start to the result, when Claude wrote in it. A main-thread `stop_hook_summary` does the same from its own time; a later `turn_duration` wins. A message the turn took in carries the whole turn's time; one taken in after the end begins the next turn. A reset or a restart rebuilds the transcript from the file without the results; the page then counts from your prompt to the turn's last item. The scripted SDK writes no turn-end record, so the page checks see the turn end that comes from `result` alone.
- Code: `transcript.ts` `turnEnd`, `sdkResult`, `closeTurn`; `transcripts.ts` `sdkResult`; `session.ts` `onMessage`. Test: `transcript.test.ts` "turn end: an SDK-driven turn writes none …", "turn end: a message the turn took in …", "turn end: with a Stop hook …", "worked for: an SDK-driven turn ends with stop_hook_summary only …"; `scripted-sdk.test.ts` "a turn a `!` command woke writes no turn end …"; page check `bang` "the turn ends with "Worked for" after Claude's reply".

### Quirk: a failed turn read from the file alone looks running

- Symptom: a session another process drives through the SDK reads working after its turn failed or was interrupted.
- Cause: such turns write no turn-end record.
- Workaround: a turn running by the transcript alone ends after `QUIET_MS` (30 min) without a change; the publisher flushes every session each 60 s to notice. Once the pid files show no process has the session open (none of Plumie's, no live pid file of any kind, see [Claude Code terminals](Claude%20Code%20terminals.md#pid-files)), the transcript's process counts as ended as of its last record, at once: a tool with no result, the open turn and its subagents read ended.
- Code: `status.ts` `QUIET_MS`, `publisher.ts` `RECHECK_MS`; `session.ts` `feedRunning`, `unheld`; `cli-terminals.ts` `free`. Test: `sessions.test.ts` "no process holds it: …", "a terminal that holds the session mid-turn …".

### Quirk: a permission request nobody answered

- Symptom: after Plumie restarts, a session it drove reads working, for 30 min or for ever.
- Cause: when the process that answers permission requests goes away mid-request (Plumie quit while a card waited), the CLI writes an error `tool_result` for the tool and then nothing: no turn end, no interrupt marker. The user record carries, beside the usual fields, `toolDenialUnanswered` (a string, `stream-closed` seen), `toolDenialKind` (`permission-rule` seen), `permissionDecision` (`{decision: 'reject', source, reasonType, ruleSource, reasonCode}`) and a string `toolUseResult`; the result's text starts with `Tool permission request failed: AbortError`. Other denials have `toolDenialKind` (`user-rejected`, `automode-blocked`, `cancelled`, `permission-rule`) without `toolDenialUnanswered`. Shape-only scan 2026-11-27: 1 such record among the denials.
- Workaround: an error result with a non-empty `toolDenialUnanswered`, or whose text starts with `Tool permission request failed:`, closes the turn like an interrupt marker; an assistant record after it opens it again.
- Code: `claude-jsonl.ts` `unansweredOf` (`UserRecord.unanswered`); `transcript.ts` `user`. Test: `claude-jsonl.test.ts` "a permission request nobody answered …", `transcript.test.ts` "turn: a permission request nobody answered …".

## A scheduled task's turn

When a scheduled task fires (CronCreate, ScheduleWakeup, `/loop`; [Agent SDK](Agent%20SDK.md#scheduled-tasks)), its prompt starts a turn that nobody typed. Live run CR-1 (2026-11-30, SDK 0.3.330, CLI 2.1.330, `app/backend/perf/crons.mjs`, shapes only), 3 of 3 fires:

- A `queue-operation` enqueue whose `content` is the prompt, then one `user` record: string content, the task's prompt as scheduled; `isMeta: true`, `promptSource: 'system'`, `turnOrigin: 'scheduled'`, `wakeupSource`, `queueSkipAttachments`, `queueSkipSlashCommands`, `promptId`, `permissionMode`, `turnPosition`. Your own prompts in the same session had `promptSource: 'sdk'`, `turnOrigin: 'sdk'` and no `isMeta`.
- The CronCreate `tool_result` record's `toolUseResult` has `durable, humanSchedule, id, maxAgeMs, nextFireAt, recurring`. Plumie doesn't read it: the Stop hook's list is the source.

### Quirk: the fired prompt is an isMeta record

- Symptom: a fired task's turn would show Claude's reply with no prompt above it, as if Claude spoke unasked.
- Cause: the CLI writes the fired prompt as an `isMeta` user record, and Plumie skips `isMeta` records but a few.
- Workaround: `turnOrigin: 'scheduled'` with a text comes first: its own body (`scheduled`) and its own item (`k: 'sched'`), which opens the turn as your prompt does (its "Worked for" counts from it) and shows as the task's line, not your band. Any other `isMeta` record is still skipped.
- Code: `claude-jsonl.ts` `bodyOf`; `transcript.ts` `user`; the page's `transcript.js` `itemsHTML`. Test: `transcript.test.ts` "turn: a scheduled task's fired prompt is its own item …"; page check `schedule`.

## Retried requests

When the CLI retries a request it writes a `system` record with `subtype: 'api_error'` (`level: 'error'`, `source: 'request_retry'`), one per attempt, just before the SDK's `system/api_retry` message. Shape, seen in local transcripts (`entrypoint` `sdk-ts` and `sdk-cli`) and in live run AR-1 ([Agent SDK](Agent%20SDK.md#live-run-ar-1)): `retryAttempt`, `maxRetries`, `retryInMs`, and `error` with `message` and `formatted` (two different strings), `status` (absent without an HTTP response), `connection`, `isNetworkDown`, `rateLimits`, `noResponse`, and `isCloudCredentialError` for a credential error. `formatted`, else `message`, is the sentence the CLI shows ("The security token included in the request is expired"). A later user, assistant, turn-end or queued record in the main thread means the retry is over.

Code: `claude-jsonl.ts` `classify` (`api-error`), `transcript.ts` `apiError`, `transcripts.ts` `running`. Test: `claude-jsonl.test.ts`, `scripted-sdk.test.ts`.

## Interrupts

- An Esc interrupt during tools writes an error `tool_result` for each cut-short tool, then the user record `[Request interrupted by user` (or `… for tool use]`).
- `[Request interrupted by user for tool use]` means a tool was turned down; Claude carries on after it.
- Plumie reads the first marker as a stop (item `interrupted`) and the second as a turned-down tool (item `turnedDown`). Either closes the turn until Claude writes again; the error results just before the marker read as stopped. A turned-down marker isn't a prompt: the turn's time still counts from yours.
- Code: `claude-jsonl.ts` `CUT_SHORT`, `bodyOf`; `transcript.ts` `user`. Test: `transcript.test.ts` "a turned-down tool is not a stop …", `transcripts.test.ts` "turns".

## Error results

Some error results come wrapped in a tag: `is_error: true` and the whole `content` is `<tool_use_error>…</tool_use_error>` (a failed Edit's "File has not been read yet. Read it first before writing to it.", a hook or rule block below). The tag is the CLI's, not Claude's text, so a step shows only the sentence inside. A result with text around the tag, or a result that isn't an error, is shown as written.

- Code: `claude-jsonl.ts` `ERROR_TAG`, `toolResultOf`. Test: `claude-jsonl.test.ts` "an error result wrapped in <tool_use_error> …".

## Denied tool calls

A tool call a permission check said no to never runs. The CLI writes its `tool_result` with `is_error: true` and a string `content`, in a `user` record that also carries `toolDenialKind` and, for most, `permissionDecision`. `toolUseResult` is the string `"Error: "` plus the content.

| `toolDenialKind` | Who said no | `content` starts with |
|---|---|---|
| `automode-blocked` | auto mode's classifier; `permissionDecision` is `{decision: "reject", source: "config", reasonType: "classifier", reasonCode: "classifier:auto-mode", classifierCategory}` | `Permission for this action was denied by the Claude Code auto mode classifier` |
| `user-rejected` | you, at the terminal's permission prompt; a `[Request interrupted by user for tool use]` record follows | `The user doesn't want to proceed with this tool use` |
| `permission-rule` | a PreToolUse hook or a rule | `<tool_use_error>PreToolUse` |

- Allowed calls carry `permissionDecision` with `decision: "accept"` and no `toolDenialKind`.
- Plumie reads `automode-blocked` (or the content prefix alone) and `user-rejected` as the tool state `denied`, with `denied: "auto"` or `"you"`. The row reads "Blocked by auto mode" or "Denied", not "Failed". A hook or rule block stays failed: Claude reads its reason and carries on.
- A denied step only reads "Blocked by auto mode" or "Denied" on its line; it doesn't make the session need you: needs you comes only from the SDK's own signal. The auto-mode text is the same in a subagent's file, with `toolDenialKind: automode-blocked`.
- Code: `claude-jsonl.ts` `Denial`, `toolResultOf`; `transcript-tools.ts` `refresh`. Test: `claude-jsonl.test.ts` "a call auto mode blocked …", `transcript-tools.test.ts` "a step auto mode blocked …", `subagent-status.test.ts` "a subagent ended after a step auto mode blocked …", page check `states`. Source: shape scan of local transcripts 2026-11-25 (13 auto-mode blocks, 10 terminal denials, 52 hook or rule blocks).

## Background work

| Kind | Where its task id comes from |
|---|---|
| Bash with `run_in_background` | `toolUseResult.backgroundTaskId` |
| foreground Bash moved to background (Ctrl+B, a timeout, a message during it) | `toolUseResult.backgroundTaskId` too (17 seen), some with `backgroundedByUser` or `backgroundedToDeliverMessage` |
| Monitor | `toolUseResult.taskId` |
| Agent launched async | `toolUseResult.status: 'async_launched'` and `agentId`; the launch result is not the end |
| TaskStop | `{task_id, task_type, command, message}` |

- Explore agents launch async even without `run_in_background`.
- A task ends with a `<task-notification>` holding `<task-id>`, `<tool-use-id>`, `<status>` (`completed`, `failed`, `killed` for a stopped shell, `stopped` for a subagent a resumed process found unfinished, see "A subagent its process ended before its report turn") and `<summary>`; also `<result>`, `<event>`, `<output-file>`, `<note>` and `<usage>` where they apply.
- A subagent woken again after its first end notifies with `<task-id>` only, or with the tool use id of what woke it; the code maps the agent id back to its own Agent tool use. See "A subagent waiting on its own background work".
- A monitor's event notification has no `<tool-use-id>` and does not end the monitor.
- A foreground subagent's shells are stopped by the CLI when that subagent ends.
- The CLI writes a stop notification to the JSONL only when a turn runs; see [Agent SDK](Agent%20SDK.md#task-notifications).
- Where a notification counts: only in its own record, a `user` record whose text starts with `<task-notification>` (or another tagged system text), or a `queued_command` attachment that holds one. The same tags in a prompt you typed or pasted, in a slash command's arguments or in a message from another session are text: they end nothing.
- `<summary>` and `<result>` can hold `<` (a command, a quoted tag). Each is read to its own closing tag, a `<result>` to its last `</result>`. A notification ends at a `</task-notification>` that ends the text or comes right before the next notification, else at its first one, so a result that quotes either closing tag is read whole.

Code: `claude-jsonl.ts` `userOf` (`toolUseResult`, which records give `notes`), `taskNotes`, `noteBodies`; `transcript.ts` `note`. Test: `claude-jsonl.test.ts` "task notifications come only from a notification's own record …", "a task notification's summary with `<` …"; `transcript-background.test.ts` "a task notification you pasted into a prompt does not end the task". Source: live run S4, shape scan 2026-11-24.

### Tool limits

The CLI's documented limits that decide where a command's output and end show up. Source: the Claude Code docs (`interactive-mode`, `tools-reference`, `sub-agents`, `hooks` under `https://code.claude.com/docs/en/`), read 2026-11-26; each is `unverified` for later CLI versions: check the same pages.

| Limit | Value |
|---|---|
| a Bash result kept inline | about 30,000 characters on success, 10,000 on failure; more goes to a saved file with a 2,000-character preview |
| a foreground Bash's timeout | 2 min by default, at most `BASH_MAX_TIMEOUT_MS` (10 min); at its timeout the command moves to the background ("Command did not complete within its …s timeout and was moved to the background"), except a command starting with `sleep`, which is killed |
| a background subagent's foreground command | moves to the background by itself after 3 min ("… after running for 180s") |
| a background shell in an SDK-driven session | 30 min, or Claude's `timeout` up to 2 h, from its start or move |
| a Monitor's deadline | 5 min by default, 30 min at most |
| reading a background shell's output | Claude uses `Read` on its output file (`TaskOutput` was removed in CLI 2.1.277; `BashOutput` no longer exists) |
| the CLI's task list | `/tasks` (alias `/bashes`); x stops a row |
| hook commands | 10 to 600 s timeouts; stdout reaches Claude only on `UserPromptSubmit`, `UserPromptExpansion`, `SessionStart` and `PostModelSwitch`; exit 2's stderr becomes the block reason |

Plumie reads none of these values: it reads what the transcript records about each case.

### Background output

A shell's or monitor's view shows what it printed. Where that is:

| Kind | Source | Shape |
|---|---|---|
| shell (any of the three Bash kinds above) | its output file, named in its `tool_result` text: `… Output is being written to: <path> …` (the sentence before it differs: "Command running in background with ID: …", "Command was moved to the background (ID: …) …", "Command was manually backgrounded by user …", "Command did not complete within its 600s timeout …") and again as `<output-file>` in its end notification | `<tmpdir>/claude-<uid>/<project slug>/<session id>/tasks/<task id>.output`, plain bytes the command wrote, escape sequences included. A named path always wins; Plumie looks one up by its task id only when nothing names it (see "Quirk: a foreground Bash's output is named nowhere"). |
| monitor | its event notifications: `<task-notification>` with `<task-id>`, `<summary>Monitor event: "<description>"</summary>` and `<event>` (one or more output lines), no `<tool-use-id>`; the end notification can carry a last `<event>` | a user record whose content is that text; a subagent's monitor can be notified in its own file or the main one |

- The files sit in the system's temporary folder, which macOS clears: in a shape scan (2026-11-25) 52 of 79 named shell files were gone. A gone file reads "Its output file is gone".
- A monitor's `Monitor started (task …)` result names no file.
- A monitor's events stay in memory only: Plumie keeps the newest per task, at most 20,000 and 4 MiB of text (UTF-8; each event cut at 4,000 characters), so a chatty monitor over 30 minutes stays bounded. Older ones are gone from its view; the numbers go on (`n`).
- The SDK typings also declare a `get_task_output` control request (the last 8 KiB only), but `Query` has no method for it, so Plumie doesn't use it; `task_notification.output_file` was empty for a shell in live runs.

Code: `claude-jsonl.ts` `OUTPUT_FILE`, `taskNotes` (`event`, `outputFile`); `transcript-background.ts` `event` (the ring), `transcript-agents.ts` `outputOf`; `task-output.ts` (the byte windows). Test: `claude-jsonl.test.ts` "background output", `task-output.test.ts`, `publisher.test.ts` "a shell's and a monitor's view". Source: shape scan 2026-11-25 (key and tag names only).

### Quirk: a foreground Bash's output is named nowhere

- Symptom: the shell view of Claude's running foreground Bash would show only the command and "Running 24s".
- Cause: while a foreground Bash runs, its `tool_use` record has no result, so no record names a file, and the SDK gives no output: `tool_progress` has only the elapsed time, and none came at all for a 5 s and a 10 s command. `get_task_output` (sdk.d.ts `SDKControlGetTaskOutputRequest`, the last 8 KiB of "a shell or Monitor task of this session", by the id from `task_started`) has no `Query` method.
- Fact (scripted check 2026-12-08, CLI 2.1.330, SDK 0.3.330, an invented throwaway session in a scratch folder running `for i in 1 2 3 4 5; do echo line $i; sleep 1; done` in the foreground, shape only): the CLI writes a running foreground Bash's output to `/tmp/claude-<uid>/<project slug>/<session id>/tasks/<task id>.output` (`/tmp`, not `os.tmpdir()`), the task id being `task_started`'s (`local_bash`, `is_backgrounded: false`). The file was there 1 s after `task_started`, grew by one line a second, and was gone at the `tool_result`; `task_notification` (`completed`) had an empty `output_file`.
- Workaround: a shell with no named file (a running foreground Bash of the main conversation with a task id, or a background shell before its result names its file) is looked up by its task id in `<root>/*/<session id>/tasks/<task id>.output`, every project folder under the root, so the slug isn't rebuilt. The view streams it as a background shell's; once the step ends the result shows. A session Plumie doesn't drive has no task id, so its foreground Bash shows its output when it finishes.
- Code: `task-output.ts` `tasksRoot`, `findTaskFile` (the one place the path is built); `transcript-agents.ts` `outputOf` (`task`, `step`); `output-views.ts` `reset`, `more`. Test: `task-output.test.ts` "a running shell's output file …", `publisher.test.ts` "a running foreground Bash's view …", page check `background` (its shell view streams).

### Quirk: a background shell starts at its result

- Symptom: a background shell's or monitor's time is longer than it ran: a 30 s loop read "Finished, 1m".
- Cause: the `tool_use` record is written when Claude calls the tool, before a permission card or check lets it run. The `tool_result` ("Command running in background with ID: …", "Monitor started (task …)") comes when it starts. In a scan of 178 `run_in_background` Bash calls (2026-11-26, times only), the result came a median 1.2 s after the call, 4.9 s at the 90th percentile, and up to 47 s (7 over 10 s). Its end notification's time matched the output file's last write (100 of 100 taken in by a running turn, 34 of 34 between turns, within 6 s).
- Workaround: a shell or monitor started in the background takes its start from its result record's time when that is later. A foreground Bash moved to the background keeps its call's time: it ran from there. A session another process drives has no `task_started`, so its foreground Bash's time counts from the `tool_use`, the wait for Allow included.
- Code: `transcript-background.ts` `result`. Test: `transcript-background.test.ts` "a shell or monitor started in the background runs from its result".

### Quirk: subagent shells have no task id in SDK sessions

- Symptom: a subagent's shell in a session Plumie drives has no id to stop it by.
- Cause: an SDK-driven CLI writes no `toolUseResult` in a subagent's records (scratch runs 1 to 3). A terminal session's subagents have none either (shape scan 2026-11-26).
- Workaround: the id comes from the SDK's `system/task_started` (`task_id`, `tool_use_id`, `task_type: local_bash`, `owned_by_subagent`, `is_backgrounded`), kept over a rewrite, else from the result text ("A subagent waiting on its own background work"). A foreground Bash gets `task_started` about 2 s after it starts; a foreground Agent at once.
- Code: `session.ts` `onMessage` (`task_started`), `transcript-background.ts` `taskStarted`, `transcript-tools.ts` `refresh` (`fg`).

### A subagent waiting on its own background work

Seen in a live terminal session (CLI 2.1.33x; shape scan of keys, tags and the CLI's fixed sentences, no content, 2026-11-26), and in two older sessions of the same folder.

- A background subagent (`requestShape: 'background'` in its meta) that ends its turn while shells or monitors it started still run is not over. Its meta gets `finished: true` anyway, and the main file gets a `<task-notification>` with `<status>completed</status>` and `<summary>Agent "<description>" is waiting on its own background work</summary>`, plus `<task-id>` (the agent id), `<output-file>`, `<note>` (a fixed sentence: it may wake on its own and notify again under the same task id), `<result>` (its last message, not its report) and `<usage>`. A real end has the summary `Agent "<description>" finished` (or `was stopped by Claude`, status `killed`); every agent notification carries `<note>`, so only the summary tells them apart.
- Each later turn of it notifies again. The `<tool-use-id>` is then the tool use that woke it (a SendMessage to it), or missing; the task id is the agent id. Seen: 3 waiting notifications in a row while its shell ran for over an hour, and 6 in another session.
- Its shells and monitors: a Bash `run_in_background` and a Monitor `tool_use` in its file, whose result has no `toolUseResult` (in a terminal session too, not only SDK ones). The task id is in the result text: `Command running in background with ID: <id>. Output is being written to: <path>`, `Monitor started (task <id>, …`. Each ends with a `<task-notification>` (`<task-id>`, `<tool-use-id>`, `<status>`, `<summary>`) in a `queued_command` attachment in the subagent's own file (5 of 5 ended shells seen), which wakes it. A monitor's events can land in either file.
- The output file says nothing about the end: a command that redirects its output leaves it at 0 bytes for its whole run.

Rules Plumie uses:

- A subagent whose latest notification says "waiting" runs (`waiting: true` while it is idle). A finished meta with no notification at all is over (see "A subagent that ended without a word"), and a "waiting" notification that follows within moments makes it run again. Woken (records in its file after that notification) it runs as usual. It is over at a later notification that isn't "waiting", or when the process ends (then stopped). The "waiting" `<result>` is not its report.
- A subagent's shell or monitor has ended when a notification with its tool use id lands in either file, or the SDK's `task_notification` says so; its task id comes from its result text. With none, it runs while its subagent runs. When the subagent is over: stopped ("Ended with its subagent") after a foreground subagent, a stopped or failed one, or the process's end; after a background subagent's "finished" it had ended ("Ended before its subagent finished", status `completed`), because the CLI says "waiting" while any of its own work runs.

Code: `claude-jsonl.ts` `taskNotes` (`waiting`), `toolResultOf` (`taskId`); `transcript.ts` `note`; `transcript-agents.ts` `agentRunning`, `idleWaiting`, `ownRunning`, `subBackground`. Test: `claude-jsonl.test.ts` "a subagent waiting on its own background work", `transcript-agents.test.ts` "a subagent waiting on its own background work …" (three), page check `rail` (the waiting part).

### A subagent left with work the CLI still lists

Seen 2026-12-01 in a live session (described here in invented terms): a background subagent sent its report through SubagentHandback, which succeeded. It had started four background shells and two monitors about 25 minutes before. After that every turn of it ended "is waiting on its own background work": the main file got 63 such notifications over many hours, each one waking the subagent to say it had nothing left to do. The session's process tree held no process for any of those tasks, but the CLI's task bookkeeping still listed them as unfinished, so it kept waking.

- The handback in the subagent's file: an assistant `tool_use` named `SubagentHandback` (`input.message`, its report), then its `tool_result`; an error result (`is_error: true`) means it didn't go. The report also lands in the main file as a user record `Another Claude session sent a message.` with `<agent-message from="<agent id>">` (Plumie's report item).
- The repeats carry the agent id as `<task-id>` and no `<tool-use-id>`; each is a notification-only user record between turns, followed by Claude's short text reply in the main thread and a turn end.
- A background shell or monitor runs as a child of the session's Claude Code: `/bin/zsh -c source <snapshot> … && eval '<command>' < /dev/null && pwd -P >| <tmp>/claude-<hex>-cwd`, the command's own `'` written as `'"'"'`; `ps -ww` shows a tab or newline in it as `\011`, `\012`. It starts at the tool's result, within a second (scripted check 2026-12-01, keys and the CLI's fixed text only). A WebSocket monitor (`Monitor` with `ws`) has no command and no process of its own.

#### Quirk: a background task's process is known only by its command line

- Symptom: a left-over task that still runs would read ended, or one that ended would read running.
- Cause: nothing in the transcript or the SDK says whether a task's process lives; only `ps` shows it, by the shape of the CLI's command line above, which the CLI can change.
- Workaround: the matching below, with a doubt keeping a task running; a change of the shape finds no match, so leftover tasks then read ended. `leftovers.test.ts` pins the shape.
- Code: `macos.ts` `procTable`; `leftovers.ts` `flat`, `runs`, `processOf`. Test: `leftovers.test.ts`.

Rules Plumie uses:

- Left over: a background subagent that handed its report back (a SubagentHandback result that isn't an error, else its report message in the main file), that has called no tool and wasn't resumed since, whose latest notification says "waiting", and that has shells or monitors of its own with no end.
- `leftovers.ts` looks every 15 s while one exists: the process table (one `ps -wwx` listing at most 5 s old, shared with the other readers, [macOS](macOS.md#the-process-table)), the session's Claude Code's tree (`reap.ts` `treeOf`). A task's process is a member that runs the task's whole command, compared with quotes, backslashes and runs of white space taken out and `\ooo` read as the byte: its arguments are the command, or hold `eval <command>` with the command ending at a space or at their end (so `sleep 5` is not a live `sleep 50`). The one started within 10 s of the task's start first; a command match at another time counts too, so a doubt keeps it running.
- A task that can't be matched (no command; no process known for the session; `ps` failed) ends only when the report went back 30 minutes ago and nothing happened since (no tool call, no monitor event in either file). 30 minutes is the Monitor tool's longest deadline ("Tool limits"): no monitor still runs on its own deadline then.
- With none of its tasks running it is done (not stopped), and its tasks read `ended` with `leftover: true`, their end the report's time (their own end is unknown). `stopTask` still takes them: the stop is what closes the CLI's bookkeeping. A found process, a tool call, a resume or a real end notification undoes it.
- Its repeated "waiting" notifications are one quiet item per subagent (`waitnote:<agent id>`, at the first, with `n` and the latest time `last`). A text-only reply in a turn that a repeat opened between turns is `folded` into it; a tool use in that turn unfolds the turn's text.

Code: `transcript-agents.ts` `handedBack`, `leftoverOf`, `leftovers`, `setLeftover`, `subBackground`; `transcript.ts` `note` (the `waitnote` item), `unfold`; `leftovers.ts`; `macos.ts` `procTable`. Test: `transcript-agents.test.ts` "a subagent left with work the CLI still lists …" (two), `leftovers.test.ts`, page check `rail`.

### A subagent that ended without a word

Seen 2026-12-01 in a live session (invented terms here): a background subagent's own file ends on a user `tool_result`, then a `hook_cancelled` attachment and a `total_tokens_reminder` attachment, and no assistant record after them. Its meta has `finished: true`. The main file has no notification for it at all, and the session's process is alive.

- Rule: a subagent whose meta says `finished: true` and that has no notification of any kind (not even "waiting") is over, whatever its last record, its process alive or not. A resume and a "waiting" wait both follow a notification, so neither is lost. With no report it has `noReport: true`: "ended without a report" on its panel card and Past line, the still mark of an ended subagent. Its Agent step in the main transcript reads done.

Code: `transcript-agents.ts` `agentRunning`, `agentOf` (`noReport`); `transcript-tools.ts` `refresh` (the Agent step). Test: `transcript-agents.test.ts` "a subagent whose meta says finished with no notification …", page check `rail`.

### A subagent its process ended before its report turn

Seen 2026-12-04 in a live SDK-driven session (described here in invented terms), and reproduced in live run HG-1 ([Agent SDK](Agent%20SDK.md#a-background-helpers-end-and-the-turn-it-owes)).

- A normal end, in the main file: `queue-operation` enqueue (the report), `queue-operation` enqueue whose `content` is the `<task-notification>` (`<task-id>`, `<tool-use-id>`, `<output-file>`, `<status>completed</status>`, `<summary>`, `<note>`, `<result>`, `<usage>`), a dequeue, then the report as a `user` record (`isMeta`, `promptSource: 'system'`, `turnOrigin: 'peer'`, `origin.kind: 'peer'`, `Another Claude session sent a message …`), which opens a turn. The notification follows as a `queued_command` attachment (`commandMode: 'task-notification'`) taken into that turn, or as its own `user` record and turn (`origin.kind: 'task-notification'`).
- The process ended in between (2 s after the subagent's last record): the main file kept the two enqueues and the dequeue and nothing more, no report record and no notification record. The subagent's own file ends on its `SubagentHandback` result, and its meta says `finished: true`. Read then, it is over with no report (see "A subagent that ended without a word").
- The next process on resume writes a `queue-operation` enqueue and dequeue and a `user` record (`promptSource: 'system'`, `origin.kind: 'task-notification'`, `queueTranscriptOnly`) whose `<task-notification>` has `<task-id>` (the agent id), `<status>stopped</status>`, `<summary>Background agent "<description>" didn't finish before the previous session ended</summary>`, `<output-file>`, `<note>`, and no `<tool-use-id>` or `<result>`; your prompt's record follows it in the same turn. Plumie reads it as the subagent's stopped end (the agent id maps it to its Agent step). The report it handed back is not in the main file.
- Plumie keeps its own process through that turn (`status.ts` `settling`). When the process ended there all the same (a quit, a crash, a kill), the report is recovered: a background subagent of this conversation whose own file has a `SubagentHandback` result that isn't an error (no tool call or resume after it), and whose report reached the main file neither as its message nor as a notification's `<result>`, gets its handback's `message` as its report item (`report:<agent id>`, the same "Report from a helper" line), once its process is gone: the process's end after the handback, or a `stopped` notification after it. The page shows no mark for it: the report line has no place that says where a report came from. Claude gets it with your next message ([Agent SDK](Agent%20SDK.md#a-recovered-report)); its record then is the report's, in place of the recovered one.
- Code: `transcript-agents.ts` `recover`, `recovered`; `transcript.ts` `note`; `claude-jsonl.ts` `agentDoneNote`. Test: `transcript-agents.test.ts` "a report recovered from the subagent's own handback …".

### A step with no result

Seen 2026-12-01 in the same session (invented terms here): a subagent's Bash `tool_use` (a test run, during a memory crisis in which other runs were killed) never got a `tool_result`; the next record is an assistant text 40 minutes later, then nothing. Its meta says finished; no process for the command exists.

- Rule: a tool use with no result reads `stopped` once a later assistant message of the same thread follows it (parallel tool uses share one message id, one block per record), or once its subagent is over by the main conversation's rule (`setOver`). A result that comes after all wins.

Code: `transcript.ts` `assistant` (`passed`), `setOver`; `transcript-tools.ts` `refresh`; `transcript-agents.ts` `takeChanges` (syncs each subagent). Test: `transcript-agents.test.ts` "a subagent whose meta says finished with no notification …".

### A subagent resumed by SendMessage

Seen 2026-11-26 in a live terminal session (shape scan of keys, record types and order, no content): the main agent sent SendMessage to two background subagents that had ended, one stopped and one finished, three times in all.

- The SendMessage's `tool_result` record has `toolUseResult: {success: true, message: "Resuming agent …", resumedAgentId, revivedAgentId, pin: {id, name, ref}}`; both ids are the agent id. Its content is one text block. It lands when the subagent starts its new run, which can be a minute or more after the `tool_use`.
- The message reaches the subagent's own file as a user record with string content, `isMeta: true` and `origin: {kind: "coordinator"}`, a few ms before that result. Plumie skips it like any meta record, so a subagent's view has no "you" item where a run starts.
- The meta keeps `finished: true` through the resume and the new run (one meta had no `finished` at all). The flag can't tell a resumed subagent from an ended one.
- The new run ends with a `<task-notification>` as the first did: `<task-id>` the agent id, `<tool-use-id>` the SendMessage's, status `completed` with `Agent "<description>" finished`, or `killed` when it is stopped.
- A run's last record in the subagent's file comes 4 to 30 ms before its end notification in the main file (7 ends seen).
- A stopped subagent's step that was in flight gets an error result with `toolDenialKind: user-rejected`.

Rules Plumie uses:

- A subagent runs again when a SendMessage result names it (`resumedAgentId`) after its latest end, or when its file has records more than 2 s (`WOKE_MS`) after that end. It is counted in "N running in the background" and in the sidebar. It ends at its next notification (the JSONL's, or the SDK's `task_notification` matched by its `task_id`) or at the process's end (stopped). The end before says nothing about the new run.
- A shell or monitor of its own with no notification, started in a run before the resume, stays ended with that run.
- A subagent's own subagent: its meta's `toolUseId` names an Agent step in the parent subagent's file, not the main one; `transcript-agents.ts` `parentOf` sets the `parent` of its `agents` entry, and the sidebar and the panel nest it under that subagent.

Code: `claude-jsonl.ts` `ToolUseResult.resumedAgentId`; `transcript-agents.ts` `resumedAt`, `agentRunning`, `endedRunOf`, `parentOf`, `WOKE_MS`; `transcript.ts` `taskEnded`. Test: `claude-jsonl.test.ts` "toolUseResult …", `scripted-sdk.test.ts` "the states fixture …" (f6f6's nested subagent), `subagent-status.test.ts` (fixture `claude-resume`, invented data).

## Messages between sessions

Claude Code sessions on one machine can message each other: SendMessage with `to` a name from ListAgents (another session's), or a copy of an incoming message's `from` (the SendMessage tool's own description). Source: the SDK typings (`sdk.d.ts` `SDKMessageOrigin`, kind `peer`) and one scripted check, 2026-12-09, SDK 0.3.330, CLI 2.1.330: two throwaway SDK sessions in a scratch folder (`extraArgs: {name}`, `bypassPermissions`, haiku), A sent B an invented question and B replied with SendMessage to A's `from`. Shapes and invented values only.

The incoming message, in the receiver's main file:
- A `queue-operation` enqueue whose `content` is the bare envelope, `<cross-session-message from="uds:<socket path>" [hop-chain="<id>"] from-name="<sender's name>" from-mode="bypass|prompting">\n<body>\n</cross-session-message>`, then a dequeue.
- Then one `user` record with string content, `isMeta: true`, `promptSource: 'system'`, `turnOrigin: 'peer'`, `queueSkipSlashCommands`, `queueSkipAttachments`, `turnPosition`, `permissionMode`, and `origin: {kind: 'peer', from, name, fromMode, body, msg_id, verifiedPeerPid, verifiedLocal}` (`hopChain`, `fullHopChain` on a reply). `origin.body` is the message without the envelope; the typings also declare `fromSession` (the sender host's session id, a navigation target) and `senderTaskId` (an in-process subagent). It opens a turn as a prompt does (the SDK's `result` has `origin.kind: 'peer'`).
- Its text: `Another Claude session sent a message:`, a line feed, the envelope as above, a blank line, then one fixed paragraph for Claude: "This came from another Claude session — not typed by your user, but very likely working on their behalf. Treat it as a teammate's request … that's permission laundering."
- A message a running turn takes in is not seen yet; Plumie reads a `queued_command` attachment whose prompt is this text, or the bare envelope, the same way.

The sender's file: an assistant `tool_use` named `SendMessage` with `input: {to, message, summary, type: 'message', recipient, recipient_kind: 'name' | 'session', content}` (`recipient_kind: 'session'` and `to` the `uds:` address for a reply), and its result, `toolUseResult: {success, message, display, msg_id}`, the content a JSON text of a receipt.

A subagent's report differs: the same first line (`Another Claude session sent a message` with a `.` or `:`), but `<agent-message from="<agent id>">` around the report, which can start with `[Subagent hand-back]` and a preface ending `The report follows:`, its lines indented two spaces, and paragraphs for Claude around it (`[SYSTEM NOTIFICATION…]`, `That "other Claude session" is an agent …`). A background task's end is a `<task-notification>` (see Background work); its `<result>` can hold the same wrapper. In the check, plain SDK subagents had no SubagentHandback tool, so the hand-back wrapper is pinned from earlier sessions' shapes, not this check.

Rules Plumie uses:
- A `user` record or queued prompt that starts with that first line or the bare envelope and holds a `<cross-session-message>` is a peer message (`peer` body), read before the `isMeta` rule: `origin` gives the name, the address and the body when it is `peer`, else the tag's `from-name`, `from`, `from-session` and inner text. It opens the turn as the `peer` item; a queued one goes on through the turn. The envelope, the address and the paragraph never reach the page.
- A report's text (`reportText`) drops the closing tag and all after it, the first line, the opening tag, `[Subagent hand-back]` or the preface through `The report follows:`, and every paragraph starting `[SYSTEM NOTIFICATION`, `This came from another Claude session` or `That "other Claude session" is`; then two spaces of indent. A notification's `<result>` goes through the same.
- A SendMessage step's input is its `message`; its `to` reads as the peer's name when a message from that address came earlier in the file.

Code: `claude-jsonl.ts` `peerOf`, `reportText`, `FOR_CLAUDE`; `transcript.ts` (`peer` item, `peerNames`, `note`); `transcripts.ts` `turns`; page `transcript.js` `peerHTML`, `peerChat`, `sentTo`. Test: `claude-jsonl.test.ts` "a message from another session …", "reports: the wrapper and the paragraphs for Claude are left out"; `transcript.test.ts` "a message from another session opens the turn …"; `transcript-agents.test.ts` "a notification result with the hand-back wrapper …"; page check `peers`.

## Shell edits (`bashEditDiff`)

- A Bash result's `toolUseResult` is `{stdout, stderr, interrupted, isImage, noOutputExpected, staleReadFileStateHint?, bashEditDiff?}`.
- `bashEditDiff` is `{files: [{filePath, hunks, created}], moreFiles, changedFiles}`, or `{files: [], moreFiles, unavailable: true}` when the CLI can't diff (a folder made a git repo after the process started). Hunk lines start with `+`, `-` or a space. A relative `filePath` resolves against the record's `cwd`.
- `staleReadFileStateHint` (string) flags a command that changed a file Claude had Read; only `sed -i` was recognised.
- A command that undoes an earlier one records the reverse diff (seen 2026-11-27: a `git merge`, then `git merge --abort`): the same files, `+` and `-` swapped, and the same files in `changedFiles` with no diff. Added up per turn they read `+16 −16`, or no counts for the ones with no diff. Plumie leaves files with no net change out of Files changed (`transcript.js` `netPatches`, test `app/web/test/transcript.test.js`, page check `files`).
- Outside a git repo Plumie shows no shell-edit rows.

### Quirk: shell edits need a flag and a git repo

- Symptom: a `sed -i` or a script that writes files shows no change in the transcript.
- Cause: the CLI writes `bashEditDiff` only with both the flag setting `bashEditDiffEnabled: true` and a folder in a git repo. Without the setting nothing comes, in a git repo too. With both, `sed -i`, a `python3` write and an `echo >>` were each recorded.
- Workaround: `buildOptions` passes `settings: {bashEditDiffEnabled: true}` on every session's process.
- Code: `sdk.ts` `buildOptions`, `claude-jsonl.ts` `bashEditOf`, `step-display.ts` `bashPatchesOf`. Source: a scripted check (CLI 2.1.330), shapes only.

## Plans

- ExitPlanMode's `tool_use` input in the JSONL can hold an older plan revision than `canUseTool`'s `input.plan`: the CLI reads the plan file when it asks, and a revision changed it. The page shows the request's plan while pending. Code: `transcript.ts` `toolUse` (`planOf`).
- The mode before plan mode falls back to `auto` when the transcript has no non-plan mode (a `permission-mode` record or a prompt's `permissionMode`), even in a folder whose settings say `default`. A switch into plan mode made in Plumie remembers the mode before it itself (`session.ts` `beforePlan`).

## Permission mode

- An SDK-driven CLI writes no `permission-mode` record, not at its start nor after `setPermissionMode` ([Agent SDK](Agent%20SDK.md#changing-the-permission-mode), live run PM-1). Each prompt's `user` record carries `permissionMode`, the mode it was sent in (a `queued_command` attachment's record is read the same way, if it has one).
- The session's mode is the last of either: a `permission-mode` record or a main-thread prompt's `permissionMode`. A subagent's records (`isSidechain`) don't count. Code: `claude-jsonl.ts` `UserRecord.mode`, `transcript.ts` `noteMode`. Test: `transcript.test.ts` ("the permission mode from the prompts' records").
- During plan mode the transcript's `requestedModel` can differ from the session's model.

## Fixture rules

- Fixtures under `app/backend/test/fixtures/` are invented, never copied from `~/.claude/projects`.
- Assistant records in fixtures hold one content block each, as the CLI writes them; the records of one response share `message.id`, and block 2 onward of a response has the uuid `<uuid>-b<n>`. `claude-ext/e1e1…` holds a pending AskUserQuestion followed by a later block of the same response.
- A fixture's background shell names its output file under `@TASKS@/<task id>.output`; the suite that copies the tree replaces `@TASKS@` with a folder of its own run ([Page checks](Page%20checks.md#the-scripted-sdk)).
- Records whose status depends on age are dated at test time; see [Page checks](Page%20checks.md#date-relative-fixtures).
