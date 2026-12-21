# Audit: backend-transcripts

Commit 753aadc, branch rearch/2026-12-21. Read-only audit. Nothing was run; every "verified" below is from reading code. Items marked `unverified` name the check that settles them.

## Coverage

Abbreviations in the table: `fx` = `app/backend/test/fixtures`, `p` = `projects/-tmp-<fixture|ext|states>`, `sub` = `subagents`. All 79 rows of the inventory with aspect `backend-transcripts` are listed. Line counts equal the inventory's and the last line numbers seen while reading.

| File | Lines | Read fully |
|---|---|---|
| app/backend/src/claude-jsonl.ts | 489 | yes |
| app/backend/src/file-refs.ts | 96 | yes |
| app/backend/src/find.ts | 82 | yes |
| app/backend/src/made-files.ts | 88 | yes |
| app/backend/src/tail.ts | 355 | yes |
| app/backend/src/task-output.ts | 125 | yes |
| app/backend/src/thumbs.ts | 69 | yes |
| app/backend/src/transcript.ts | 1734 | yes |
| app/backend/src/transcripts.ts | 551 | yes |
| app/backend/test/claude-jsonl.test.ts | 278 | yes |
| app/backend/test/file-refs.test.ts | 74 | yes |
| app/backend/test/find.test.ts | 103 | yes |
| app/backend/test/images.test.ts | 187 | yes |
| app/backend/test/made-files.test.ts | 67 | yes |
| app/backend/test/tail.test.ts | 250 | yes |
| app/backend/test/task-output.test.ts | 75 | yes |
| app/backend/test/thumbs.test.ts | 69 | yes |
| app/backend/test/titles.test.ts | 115 | yes |
| app/backend/test/transcript.test.ts | 1439 | yes |
| app/backend/test/transcripts.test.ts | 181 | yes |
| docs/Claude Code transcripts.md | 447 | yes |
| fx/claude-ext/p/e1e1e1e1-0000-4000-8000-00000000000a.jsonl | 7 | yes |
| fx/claude-ext/p/e2e2e2e2-0000-4000-8000-00000000000b.jsonl | 5 | yes |
| fx/claude-ext/p/e3e3e3e3-0000-4000-8000-00000000000e.jsonl | 2 | yes |
| fx/claude-ext/sdk-script.json | 7 | yes |
| fx/claude-rail/p/66666666-0000-4000-8000-000000000006.jsonl | 9 | yes |
| fx/claude-rail/p/66666666-0000-4000-8000-000000000006/sub/agent-bbbb0001.jsonl | 13 | yes |
| fx/claude-rail/p/66666666-0000-4000-8000-000000000006/sub/agent-bbbb0001.meta.json | 6 | yes |
| fx/claude-rail/p/66666666-0000-4000-8000-000000000006/sub/agent-bbbb0002.jsonl | 4 | yes |
| fx/claude-rail/p/66666666-0000-4000-8000-000000000006/sub/agent-bbbb0002.meta.json | 7 | yes |
| fx/claude-rail/sdk-script.json | 9 | yes |
| fx/claude-resume/p/88888888-0000-4000-8000-000000000008.jsonl | 17 | yes |
| fx/claude-resume/p/88888888-0000-4000-8000-000000000008/sub/agent-rrrr0001.jsonl | 8 | yes |
| fx/claude-resume/p/88888888-0000-4000-8000-000000000008/sub/agent-rrrr0001.meta.json | 8 | yes |
| fx/claude-resume/p/88888888-0000-4000-8000-000000000008/sub/agent-rrrr0002.jsonl | 5 | yes |
| fx/claude-resume/p/88888888-0000-4000-8000-000000000008/sub/agent-rrrr0002.meta.json | 8 | yes |
| fx/claude-states/p/a1a1a1a1-0000-4000-8000-00000000000a.jsonl | 5 | yes |
| fx/claude-states/p/a8a8a8a8-0000-4000-8000-000000000008.jsonl | 7 | yes |
| fx/claude-states/p/b2b2b2b2-0000-4000-8000-00000000000b.jsonl | 5 | yes |
| fx/claude-states/p/c3c3c3c3-0000-4000-8000-00000000000c.jsonl | 5 | yes |
| fx/claude-states/p/d4d4d4d4-0000-4000-8000-00000000000d.jsonl | 5 | yes |
| fx/claude-states/p/e5e5e5e5-0000-4000-8000-00000000000e.jsonl | 5 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f.jsonl | 10 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0001.jsonl | 2 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0001.meta.json | 8 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0002.jsonl | 6 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0002.meta.json | 6 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0003.jsonl | 2 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0003.meta.json | 8 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0004.jsonl | 2 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0004.meta.json | 7 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0005.jsonl | 2 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0006.jsonl | 2 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0006.meta.json | 6 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0007.jsonl | 2 | yes |
| fx/claude-states/p/f6f6f6f6-0000-4000-8000-00000000000f/sub/agent-aaaa0007.meta.json | 6 | yes |
| fx/claude-states/p/f7f7f7f7-0000-4000-8000-000000000007.jsonl | 12 | yes |
| fx/claude-states/p/f7f7f7f7-0000-4000-8000-000000000007/sub/agent-f7a10001.jsonl | 2 | yes |
| fx/claude-states/p/f7f7f7f7-0000-4000-8000-000000000007/sub/agent-f7a10001.meta.json | 6 | yes |
| fx/claude-states/sdk-script.json | 29 | yes |
| fx/claude-states/sessions/7106.json | 1 | yes |
| fx/claude-states/sessions/7107.json | 1 | yes |
| fx/claude/p/11111111-0000-4000-8000-000000000001.jsonl | 37 | yes |
| fx/claude/p/22222222-0000-4000-8000-000000000002.jsonl | 5 | yes |
| fx/claude/p/33333333-0000-4000-8000-000000000003.jsonl | 8 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004.jsonl | 10 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0001.jsonl | 2 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0001.meta.json | 8 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0002.jsonl | 2 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0002.meta.json | 6 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0003.jsonl | 6 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0003.meta.json | 8 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0004.jsonl | 2 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0004.meta.json | 7 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0005.jsonl | 2 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0006.jsonl | 2 | yes |
| fx/claude/p/44444444-0000-4000-8000-000000000004/sub/agent-aaaa0006.meta.json | 6 | yes |
| fx/claude/p/55555555-0000-4000-8000-000000000005.jsonl | 9 | yes |
| fx/claude/sdk-script.json | 70 | yes |

Total: 79 files, 7,331 lines (matches the inventory total). Not assigned and not read in full: `status.ts`, `publisher.ts`, `session.ts`, `bang.ts`, `agent-tools.ts`, `identity.ts` (only grepped for call sites and the identity rule).

## Functional behavior

Tailing and files
- F1: Find a session's file as the first `projects/*/<sid>.jsonl` in name order, sync at open/rekey, async each second until a new session's file appears. Evidence: transcripts.ts:482-514, 396-405. Status: active.
- F2: Read a JSONL file by byte offset: keep the partial last line, skip bad JSON and non-object lines (count them), reset on shrink, inode change, or in-place rewrite (first/last 4 KB signature), ignore a bare touch. Evidence: tail.ts:103-189, 192-233. Status: active.
- F3: Read a large backlog in 4 MiB slices per event-loop turn so sockets are not blocked. Evidence: tail.ts:26, 83-94. Status: active.
- F4: Remember each record's byte span so a tool's full result and an image can be re-read later. Evidence: tail.ts:11, 220-233; transcripts.ts:300-315, 518-542. Status: active.
- F5: Watch `<session>/subagents/`, report each `agent-<id>.jsonl` once and each `.meta.json` when ino/size/mtime change; folder may appear later. Evidence: tail.ts:262-355. Status: active.
- F6: One timer reads everything each second; running subagents each scan, finished quiet ones every 10th scan after 3 calm scans. Evidence: transcripts.ts:56-58, 83-88, 158-168, 454-459. Status: active.
- F7: Rekey a session on a new id (system/init, /clear), optionally carrying finished "For review:" subagents and their conversations. Evidence: transcripts.ts:132-153; transcript.ts:1685-1692. Status: active.
- F8: A tailer reset rebuilds the reducer from a fresh `ReadState` while keeping subagent links, process end and SDK-told facts. Evidence: transcript.ts:319-321, 500-503; transcripts.ts:419-423. Status: active.

Records to items (claude-jsonl.ts classifies, transcript.ts reduces)
- F9: Classify raw records into typed kinds: ai-title, custom-title, pr-link, permission-mode, turn-end, api-error, queued (attachment), user, assistant, other. Evidence: claude-jsonl.ts:390-435. Status: active.
- F10: Classify a user record body: results, bash-input/output, meta, notification, report, peer, command, system, interrupt, moved, resumed, scheduled, prompt. Evidence: claude-jsonl.ts:337-364. Status: active.
- F11: Items for you, claude, tool, report, peer, ask, title, bang, moved, resumed, aside, sched, waitnote with stable ids and a changed-id set. Evidence: transcript.ts:29-62, 1202-1216, 513-538. Status: active.
- F12: Tool step line (verb, object), input text and 20-line/4 KB result preview; full result re-read on demand. Evidence: transcript.ts:134-164, 204-239; transcripts.ts:300-304. Status: active.
- F13: Diffs: Edit/Write patches from `structuredPatch`, `create` content as one hunk, shell edits from `bashEditDiff` (diffed and bare files), unnumbered diff from tool input when the result has none; 400-line cap. Evidence: claude-jsonl.ts:49-100; transcript.ts:166-202, 717-725, 747-750. Status: active.
- F14: Tool states running/done/failed/stopped/denied with rules for interrupts, denials (auto/you), ended process, passed message, over subagent. Evidence: transcript.ts:1220-1250. Status: active.
- F15: AskUserQuestion items (pending/answered) and ExitPlanMode shown as Claude's reply; stored card answers and plan text override the file. Evidence: transcript.ts:1015-1031, 1225-1232, 1270-1275. Status: active.
- F16: Turn lifecycle: opened by a prompt/command/queued/peer/sched/resumed/bang, closed by turn_duration, stop_hook_summary, interrupt marker, unanswered permission request or the SDK `result`; "Worked for" time on the latest prompt. Evidence: transcript.ts:632-684, 693-905. Status: active.
- F17: Interrupt markers: stop vs turned-down tool; the error results just before read as stopped. Evidence: claude-jsonl.ts:137-139, 361-362; transcript.ts:881-897. Status: active.
- F18: Bash mode (`!`) records: split several commands and output into bang items, context vs turn-starting. Evidence: claude-jsonl.ts:339-345; transcript.ts:784-808. Status: active.
- F19: Setting commands (`/model`, `/rename`, ...) show as a command line, not a prompt band; shared with the outbox. Evidence: transcript.ts:107-108. Status: active.
- F20: Title items by time among records: custom-title held until the next record shows whether `/rename` caused it; writer history placed by time; header title = custom else ai. Evidence: transcript.ts:403-406, 1163-1200, 574-578. Status: active.
- F21: Permission mode and last non-plan mode from `permission-mode` records and prompts' `permissionMode` (main thread only). Evidence: transcript.ts:632-640; claude-jsonl.ts:386. Status: active.
- F22: Retried request (`api_error`) shown until the next user/assistant/turn-end/queued record. Evidence: claude-jsonl.ts:400-405; transcript.ts:581, 624-626. Status: active.
- F23: Messages from other Claude sessions as `peer` items; reply steps name the peer. Evidence: claude-jsonl.ts:306-316; transcript.ts:835-844, 1025. Status: active.
- F24: Scheduled-task fired prompt as `sched` item that opens a turn. Evidence: claude-jsonl.ts:346; transcript.ts:825-832. Status: active.
- F25: Images: refs (`<record id>:<path>`), sizes from PNG/GIF/WebP/JPEG headers (declared type first, then others), re-read and decode by span; served types PNG/JPEG/GIF/WebP only. Evidence: transcript.ts:241-309; transcripts.ts:306-315; claude-jsonl.ts:20-34, 462-474. Status: active.

Background work and subagents
- F26: Background shells/monitors from `run_in_background`, Monitor, foreground Bash moved to background; start taken from the result; ended by notification (JSONL, SDK), by leaving the SDK live set, or by process end. Evidence: transcript.ts:993-1014, 702-710, 740-744, 1038-1161. Status: active.
- F27: Monitor events (last 20,000 per task) and shell output file names; merged across main and subagent files. Evidence: transcript.ts:914-920, 1394-1408. Status: active.
- F28: Subagent registry from `.meta.json` plus own transcript: running rule (notification, waiting, resumed by SendMessage, finished meta with no note, leftover, process ended), parent subagent, review flag, noReport. Evidence: transcript.ts:1504-1510, 1565-1584, 1694-1729. Status: active.
- F29: Subagent shells/monitors tagged with agent id; status derived from notifications in either file or from the subagent's end ("Ended with its subagent"). Evidence: transcript.ts:1425-1448. Status: active.
- F30: Waiting-notification repeats collapse into one `waitnote` line per subagent; text-only replies to a repeat fold. Evidence: transcript.ts:846-850, 935-938, 980-991. Status: active.
- F31: Recover a report from a subagent's own SubagentHandback when the process ended before the report turn; list recovered reports for the next message. Evidence: transcript.ts:1602-1628. Status: active.
- F32: Leftover subagent work (report handed back, "waiting", shells without process): `leftovers()`, `setLeftover`, tasks read `ended`. Evidence: transcript.ts:1633-1667. Status: active.
- F33: Bash calls (last 200 per file) with start/end for detached-process matching. Evidence: transcript.ts:314-316, 997-1000, 1372-1387. Status: active.
- F34: SDK-event input: processEnded, taskEnded, taskStarted, backgroundTasks, sdkResult, setAside, foreground. Evidence: transcripts.ts:321-362; transcript.ts:1038-1146. Status: active.

Derived facts and helpers
- F35: Derived status inputs: `turnRunning`, `pendingAsk` (question/plan, stale after ASK_STALE_MS), `facts`, `running`, `lastAt`, `turns` and `work` for the writer. Evidence: transcript.ts:1521-1550; transcripts.ts:209-286. Status: active.
- F36: File path resolution for inline code paths (`~`, relative, absolute), protected-folder guard, file/folder kind, 200 paths per request. Evidence: file-refs.ts:28-68. Status: active.
- F37: Serve a resolved image file for `file:<abs>` refs: only a file the session resolved, image extension on name and real path, at most 20 MB, sniffed type. Evidence: file-refs.ts:80-95. Status: active.
- F38: Files Claude made: ready (created, unread), gone (stat), re-checked on view; protected folders are never stat'ed unless the chat works there. Evidence: made-files.ts:26-87. Status: active.
- F39: Find (Cmd-F): item search text per kind, case-insensitive offsets, 10,000-match cap, shell output last 4 MB. Evidence: find.ts:26-82. Status: active.
- F40: Thumbnails: images taller than 240 px scaled with macOS `sips` one at a time, kept by hash up to 16 MB; GIF and unscalable images unchanged. Evidence: thumbs.ts:17-68. Status: active.
- F41: Task output windows: 64 KB byte windows in whole lines and whole UTF-8 characters, 500-event windows, lookup of a running foreground shell's file by task id under `/tmp/claude-<uid>`. Evidence: task-output.ts:11-125. Status: active.
- F42: Write and read back the app's own context lines: `<synopia-moved ...>` (continue in another folder), `RESUME_TEXT`, `agentDoneNote`. Evidence: claude-jsonl.ts:205-208, 322-335, 358-359. Status: active.

Unused or test-only
- F43: `Transcripts.pathOf`, `Tailer.catchingUp`, `Tailer.skipped`, `Transcript.view`'s `total` are used only by tests or one caller (see L section). Status: experimental/test-only.

## External facts and quirks

- X1: Session files live at `~/.claude/projects/<folder>/<sid>.jsonl`, subagents at `<sid>/subagents/agent-<aid>.jsonl` plus `.meta.json`; `<folder>` is never rebuilt, the code globs. Code: transcripts.ts:482-495; tail.ts:309-318. Source: code, doc.
- X2: The JSONL appears about 1 s after `system/init`; poll looks again each second. Code: transcripts.ts:396-405. Source: doc (live run S1-6), unverified here.
- X3: Subagent meta can lag, be half written, or lack `finished`. Workaround: report each jsonl once, re-read meta on stamp change, skip unparsable meta. Code: tail.ts:323-340. Source: doc, test (transcript.test.ts:343-364).
- X4: Plan approval rewrites the session file (shrink, new inode, or same inode rewritten, even grown). Workaround: signature of first and last 4 KB. A rewrite changing only the middle is missed. Code: tail.ts:103-126, 174-189. Source: doc, test (tail.test.ts:214-250).
- X5: One assistant record holds one content block; records of one response share `message.id`. Code: transcript.ts:950-960. Source: doc, test.
- X6: `isMeta` user records are skipped except a subagent report, scheduled prompt (`turnOrigin: 'scheduled'`) and peer message. Code: claude-jsonl.ts:346-351. Source: doc.
- X7: Interrupt markers `[Request interrupted by user]` (stop) and `... for tool use]` (turned down); cut-short tool results start `[Request interrupted by user` or `[Tool call interrupted`. Code: claude-jsonl.ts:137-139. Source: doc.
- X8: Denials: `toolDenialKind` `automode-blocked` and `user-rejected`; auto-mode block also by text prefix `Permission for this action was denied by the Claude Code auto mode classifier`; unanswered permission by `toolDenialUnanswered` or text prefix `Tool permission request failed:`. Code: claude-jsonl.ts:142-157. Source: doc. Wording is a CLI constant that can change silently.
- X9: Error results can be wrapped in `<tool_use_error>...</tool_use_error>`. Code: claude-jsonl.ts:172, 176. Source: doc.
- X10: `toolUseResult` describes the first `tool_result` of the record only; an SDK-driven CLI writes none in a subagent's records. Workaround: edit from tool input, task id from result text. Code: claude-jsonl.ts:369-380, 62-86, 168. Source: doc, test.
- X11: Background shell/monitor output file named in result text `Output is being written to: <abs>.output`; task id from fixed phrases (`Command running in background with ID: `, `Command was manually backgrounded by user with ID: `, `Command was moved to the background (ID: `, `Monitor started (task `). Code: claude-jsonl.ts:167-168. Source: doc, test.
- X12: A foreground Bash's output file is `/tmp/claude-<uid>/<slug>/<sid>/tasks/<task>.output`, only while it runs, and `/tmp` not `os.tmpdir()`. Code: task-output.ts:69-84. Source: doc (scripted check 2026-12-08).
- X13: A background shell's `tool_use` is written before its permission check; it starts at the result. Code: transcript.ts:740-744. Source: doc (scan of 178 calls).
- X14: A subagent "waiting" notification is status `completed` with summary ending `is waiting on its own background work`. Code: claude-jsonl.ts:200. Source: doc.
- X15: Task notification forms: `<task-notification>` with `task-id`, `tool-use-id`, `status`, `summary`, `result`, `event`, `output-file`; monitor events have no tool-use id; a resumed subagent notifies by task id or with the SendMessage's tool-use id. Code: claude-jsonl.ts:210-218; transcript.ts:909-939. Source: doc.
- X16: SendMessage result `toolUseResult.resumedAgentId` marks a resume; the meta keeps `finished: true` through it; a run's last record comes 4-30 ms before its end note (WOKE_MS = 2000). Code: transcript.ts:113-115, 713-716, 1338-1346. Source: doc.
- X17: SDK-driven CLI writes no turn end unless a Stop hook ran; interactive CLI writes `stop_hook_summary` then `turn_duration`. Code: transcript.ts:643-684. Source: doc (live run TE-1).
- X18: A `/rename` writes custom-title, agent-name, then queue-operation x2, caveat, command; held for 3 bookkeeping records. Code: transcript.ts:116-118, 574-578. Source: doc, test.
- X19: Queued messages arrive as `attachment` `queued_command` with `commandMode`; bash mode and notifications use the same record. Code: claude-jsonl.ts:406-419. Source: doc.
- X20: `bashEditDiff` appears only with `bashEditDiffEnabled` in a git repo; relative paths resolve against the record's `cwd`. Code: claude-jsonl.ts:90-100. Source: doc.
- X21: `<synopia-moved ...>` is written into the CLI's transcript by this app and read back by both apps; kept on purpose. Code: claude-jsonl.ts:318-329, 358; identity.ts:11-13. Source: code.
- X22: macOS `sips` at `/usr/bin/sips` scales PNG/JPEG/WebP (WebP out as PNG); a PNG labelled JPEG is read by bytes. Code: thumbs.ts:24-41. Source: code, test (thumbs.test.ts:60-69), vendor man page cited in comment.
- X23: macOS asks for permission when stat'ing protected folders; code avoids that. Code: file-refs.ts:58; made-files.ts:75-80. Source: code (folders.ts isProtected, not read).
- X24: `fs.watch` on macOS arms asynchronously; the poll covers the gap. Code: tail.ts:235-249. Source: test comment tail.test.ts:110-112.
- X25: Requested model/effort fields on assistant records: `requestedModel`, `effort` (string or `{level}`). Code: claude-jsonl.ts:432; transcripts.ts:68-69. Source: code.

## Doc and code inconsistencies

- D1: docs/Claude Code transcripts.md:16 says `findTranscript` is in `transcript.ts`; code has it in transcripts.ts:482 (callers: cli-terminals.ts:213, transcripts.ts:106, 150). Doc changes.
- D2: Doc:59 table says `pr-link` is "Read by Synopia: no"; code reads it (claude-jsonl.ts:395; transcript.ts:595-600; test claude-jsonl.test.ts:207; `prs` getter transcript.ts:481). Doc changes.
- D3: Doc table at 47-62 has no row for `system` `api_error`, which is read (claude-jsonl.ts:400-405); it is described only at doc:232. Doc changes.
- D4: Doc:13 lists meta fields `agentType, isFork, description, toolUseId, spawnDepth, finished`; code also reads `model` and `stoppedByUser` (claude-jsonl.ts:443-448) and never reads `requestShape`, which doc:325 names. Doc changes.
- D5: Doc:144, 146, 158 cite `images.test.ts` 112-114, 34-56, 122-137; the tests are now at 114-141, 36-58, 116-141 (images.test.ts). Doc:18 cites `tail.test.ts` 139-170; the test is 139-177 and measures CPU time, not wall time. Doc changes (cite test names, not lines).
- D6: claude-jsonl.ts:3 says transcript.ts "never" reads a raw field; transcript.ts reads raw tool input in `toolLine` (138-157), `inputOf` (227-238) and `str(b.input.message)` (1002). claude-jsonl.ts:104-105 admits `input` is kept for display. Header comment changes, or move display formatting into a module that is allowed raw input.
- D7: Doc mixes the names: "Synopia" in most places, "Plumie" at 130-131, 303, 415-419. AGENTS.md says Plumie's docs win; code identity says both apps run this backend (identity.ts:1-4). Doc changes with the rename (see the Synopia list).
- D8: Doc:192 and tests use scratch paths named `synopia-...` (`/tmp/synopia-turnend/`, doc:192; temp prefixes in tests). Historical record vs rename: decide with the rename.
- D9: Doc:112-114 says the title waits "up to three bookkeeping records (`HOLD_TITLE_FOR`...)"; code matches (transcript.ts:118, 574-578). No inconsistency; listed as checked true.
- D10: Doc claims checked true: file layout (1), file rewrite handling (32), tool_result image/ref shapes (143-146), WAITING summary (325, claude-jsonl.ts:200), WOKE_MS 2 s (394, transcript.ts:115), QUIET 30 min (206, status.ts not read: unverified), CLI versions (3: unverifiable here), "55 MB, 4,200 lines" (18: unverifiable, private data). Doc:3 `.ai-notes/app/README.md at tag rearch-base`: unverified (check `git show rearch-base:.ai-notes/app/README.md`).
- D11: tail.ts header (3-5) and doc:32 agree with code (tail.ts:112-121). True.
- D12: transcripts.ts:1 "(FR-VIEW-18)" and :497 "(NFR-06)": ids not checked against docs/functional-requirements.md (unverified).

## Assumptions to revalidate

- A1: Session ids are unique across `projects/*/`; the first folder in name order wins (transcripts.ts:486-492). A same id in two folders reads the wrong one.
- A2: Subagent file names match `agent-(.+)\.jsonl` and `.meta.json` pairs by id (tail.ts:309-314). A CLI rename breaks subagent discovery silently.
- A3: Records are single lines ending in `\n`; a final line without newline is never read (tail.ts:209-215). A writer that omits the last newline loses the last record until one arrives.
- A4: CLI wording constants: `AUTO_MODE_BLOCKED`, `UNANSWERED_TEXT`, `OUTPUT_FILE`, `TASK_ID`, `WAITING`, `FOR_CLAUDE`, `REPORT_PREFIX`, `CUT_SHORT` (claude-jsonl.ts:137-168, 200, 275-279). A wording change degrades states quietly (no error). Covered by claude-jsonl.test.ts only with invented text.
- A5: `toolUseResult` is about the first tool_result (claude-jsonl.ts:375). A record with parallel results and per-result data would be misattributed.
- A6: Timestamps are ISO strings that `Date.parse` reads; `msOf` returns null otherwise and many rules fall back to "before" (transcript.ts:417-420, 1149-1153).
- A7: A subagent file is written by one process; "calm after 3 scans" implies finished (transcripts.ts:454-459). A woken finished subagent can lag up to 10 s.
- A8: `/tmp/claude-<uid>` root and `process.getuid()` (task-output.ts:69). A CLI change to `os.tmpdir()` or another layout loses foreground output.
- A9: `/usr/bin/sips` exists (thumbs.ts:26); otherwise thumbnails fall back to full images (null from shrink). The 1.1 GB web-view claim (thumbs.ts:5) is unverified (check: measure web view memory with and without `thumb=1`).
- A10: One Node thread owns all reads; `Transcript` is synchronous and not re-entrant. A listener that calls back into `Transcripts.edit` during `emit` would re-enter `takeChanges` (publisher.ts:613 not read).
- A11: Tests run with the default identity (`Synopia`, identity.ts:34-35); `mcp__synopia__start_session` in transcript.test.ts:673 and the `stepOf` match depend on that. After a default change the test breaks (unverified: read agent-tools.ts:202).
- A12: The CLI names `agent`/`Task` tools `Agent` and `Task` interchangeably (transcript.ts:145, 930, 1142). A third name is not handled.
- A13: Fixture content is invented; model ids `claude-sonnet-4-5`, `claude-opus-4-1` in fixtures and `haiku` in meta fixtures are CLI-written values, not choices (see Q4).

## Bugs

- B1 [medium]: Task notifications are parsed from any user text, including a prompt you typed or pasted. claude-jsonl.ts:385 builds `notes` for every body kind except results/bash/meta, and transcript.ts:846-850 applies them before it returns for notification/system. Scenario: a prompt (or a command argument, or a peer message) that quotes a `<task-notification>...<tool-use-id>X...<status>killed...` block (for example pasted from a log or this doc) ends task X and may create a report. Only `!` commands are guarded (claude-jsonl.test.ts:129). Fix idea: parse notes only for body kinds `notification`, `system` and queued notification records.
- B2 [medium]: Concurrent thumbnail requests for the same image run `sips` twice. thumbs.ts:59-64: the second job's `kept.get(key)` check runs before the first request's continuation sets `kept` (microtask order: the queue promise settles before the `await` continuation). Scenario: a page that shows two items with the same image asks for both at once. unverified: call `Promise.all([t.of(a), t.of(a)])` with a counting shrink; the existing test (thumbs.test.ts:33-39) awaits sequentially.
- B3 [medium]: Patch diff lines are capped by count (400) but not by size. transcript.ts:195-199 `h.lines.slice(0, budget)`. Scenario: a Write of a minified bundle is one line of several MB; the item keeps it for the file's life (and `inputEdits`, transcript.ts:1001, keeps full old/new strings until a result). Memory per open log grows by the largest lines.
- B4 [low]: Slice cuts can split a UTF-16 surrogate pair and leave a lone surrogate: `clip` (transcript.ts:124), `.slice(0, 120)` (138, 157), `.slice(0, 300)` (235, 998, 1006, 1012), `obj.slice(0, 200)` (1023), `.slice(0, 80)` (840, 1025), prompt first line 200 (1713). Scenario: an emoji at the cut shows as a replacement character in the page.
- B5 [low]: Tailer sets its size/mtime/signature only when a read loop reaches EOF. If a slice budget lands exactly on EOF (file size an exact multiple of 4 MiB), the next step returns at tail.ts:128 without recording them. Scenario: until the next append, a same-size or grown in-place rewrite goes undetected (the checks at tail.ts:113 and 117 need `this.size`/`this.sig`). Rare.
- B6 [low]: `poll()` returns a promise that `setInterval` drops (transcripts.ts:85). If `attach` or the listener throws inside `find` (transcripts.ts:396-405), it is an unhandled rejection, and daemon.ts:307 crashes on `unhandledRejection` (unverified: read `crash`). Fix: catch and log in `find`.
- B7 [low]: `sdkResult` calls `tailer.check()` first (transcripts.ts:328), but `check()` returns without reading while the backlog is sliced (tail.ts:99). Scenario: opening a session over 4 MiB while its turn ends: the turn closes before the turn's own records are in. Startup only.
- B8 [low]: `FileRefs.forget` is never called (no caller in src/), so `known` keeps up to 2,000 paths per session id for the process's life (file-refs.ts:45, 77). `MadeFiles.there` (made-files.ts:38) is never pruned either.
- B9 [low]: `imageIn` accepts any record whose id contains `@` when the line has no `uuid` (claude-jsonl.ts:464), so a rewritten file can serve a different uuid-less record's image under a stale `user@N` ref until the reducer resets. Window is small.
- B10 [low]: `taskNotes` reads each tag with `[^<]+` and bodies with a lazy `[\s\S]*?` (claude-jsonl.ts:213-215). A summary that contains `<`, or a result that quotes `</result>` or `</task-notification>`, is cut short.
- B11 [low]: `FileRefs.image` checks the path's resolved extension (file-refs.ts:84-87) but not whether `real` is in a protected folder; a symlink inside a project to a protected folder reads it and may raise the macOS privacy prompt (resolve guards `abs` only, file-refs.ts:58).
- B12 [low]: `MadeFiles.look` rejects if a custom `exists` throws (made-files.ts:77-86): `void Promise.all(...)` has no catch (default `exists` cannot throw).
- B13 [low]: `sizeAs` does not check the WebP VP8 start code or VP8L signature (transcript.ts:272-273), so a damaged file can return a made-up size; doc:146 describes both checks as the layout.
- B14 [low]: `previewOf` strips a real trailing U+FFFD at the cut (transcript.ts:219). Harmless.

## Dead code, leftovers, stale comments

- L1: transcripts.ts:183-185 `Transcripts.pathOf`: no caller in src/, used by transcripts.test.ts:46 only.
- L2: tail.ts:78-80 `catchingUp` and tail.ts:40 `skipped`: read only by tests (tail.test.ts:53, 189-201).
- L3: file-refs.ts:77 `FileRefs.forget`: no caller (see B8).
- L4: transcript.ts exports used only inside it or by tests: `patchOf` (167), `bashPatchesOf` (174), `inputOf` (227), `previewOf` (207, test only), `PREVIEW_LINES` (204), `PREVIEW_BYTES` (205), `parseRef` (306; test only), `sessionDirOf` (1732; transcripts.ts and tests). `toolLine` is used by status.ts:453, 539; `isSettingCommand` by session.ts; `imageSize` by session.ts and thumbs.ts; `SERVED_IMAGE_TYPES` by file-refs.ts and transcripts.ts.
- L5: transcripts.ts:544 `mtimeOf` exported, used only in the file.
- L6: transcript.ts:1731 `sessionDirOf` is a path helper placed after the class with no blank line before the comment.
- L7: transcript.ts:293-294 double blank line; transcript.ts:123-125 vs 117-118 constants spread over the file (MAX_*, WOKE_MS, HOLD_TITLE_FOR, BASH_KEPT at 316).
- L8: transcript.ts:127-130 `tilde` is a one-line wrapper of `displayIn`.
- L9: transcript.ts:1209-1215 leftover-looking comment "Order-independent: records can come in any order" at 1219 is true but `put()` replaces an item wholesale (1206-1209), which re-runs `refreshTool` only through callers.
- L10: Test-only labels in names: "(L6)", "(L7)" (transcripts.test.ts:100, tail.test.ts:179, 204) refer to an old list not in the repo (unverified: grep `.ai-notes`).
- L11: Duplicate fixtures: `claude/p/44444444...` and its subagents vs `claude-states/p/f6f6f6f6...` carry the same story (same sizes for most files; aaaa0002 and aaaa0003 differ). Two copies drift.
- L12: `png()` helper duplicated: images.test.ts:20-32 (exported from a test file) and thumbs.test.ts:12-23 (comment at 11 admits it).
- L13: Temp dirs never removed: images.test.ts:85, 144; transcripts.test.ts:22, 41; titles.test.ts:63, 90, 110; task-output.test.ts:11 (leaks under `os.tmpdir()`).
- L14: titles.test.ts:80-115 tests `Writer`, `withTitle`, `openStore` (writer/store aspect), not transcripts.
- L15: transcripts.test.ts:103-109 reaches private fields through `as unknown as Inner` (coupled to layout).
- L16: claude-jsonl.ts:203 comment "Synopia doesn't know them" about `<output-file>`, `<note>`, `<usage>` is stale in spirit: `output-file` is read (claude-jsonl.ts:215).
- L17: Fixture `fx/claude-rail/...` uses a `@TASKS@` placeholder replaced only by the page check `app/web/dev/cdp/rail.mjs`; transcript.test.ts:718-733 reads it raw (works, the path is ignored). Undocumented in the doc's "Fixture rules" (doc:443-447).
- L18: Fixture `fx/claude-states/sessions/7106.json`, `7107.json` are pid files (docs/Claude Code terminals.md topic), not transcripts; they sit under the transcript fixtures.

## Improvement areas

- I1: Split transcript.ts (1,734 lines, one class of ~1,300 lines with a 90-field `ReadState`). See the split map below.
- I2: Split transcripts.ts (551 lines) in three: the reading registry, the files module (findTranscript, readLine, readImage, mtimeOf), and a facts module (`facts`, `running`, `lastAt`, `turns`, `work`).
- I3: `Item` (transcript.ts:29-62) is one record type for 13 kinds with ~35 optional fields. A discriminated union by `k` makes the page contract checkable and lets `find.ts`, `made-files.ts`, `transcripts.turns` narrow instead of testing fields.
- I4: Derived state is recomputed on every call. `agents()` (1726-1729) runs `getAgent` per subagent; each runs `agentRunning`, `resumedAt`, `endedAgent`, `parentOf` (O(A)), and `ownRunning` builds every subagent shell list (1476-1479). Publisher calls `agents()` at least 6 times per frame (publisher.ts:547, 742, 748, 782, 843, 868) and transcripts.ts:214, 234, 281 add more. Cache per reducer revision (a counter bumped by `reduce`, `setAgent`, `processEnded`, SDK events) or recompute only changed agents.
- I5: `refreshTool` (1220-1303) is the hub called from ~20 sites and ends with a loop over all subagents (1299-1302). Replace with explicit dependency sets (tool id -> agent/background) updated at link time.
- I6: Parse each timestamp once: `msOf` (417) is called on the same strings many times (1149, 1340-1345, 1381, 1438-1445, 1590-1592, ...). Store `ms` beside `ts` in the typed record.
- I7: Move image-header sniffing (transcript.ts:241-309) to its own module; file-refs.ts, thumbs.ts and session.ts import it from the reducer today, a dependency in the wrong direction.
- I8: `Tailer` per file polls `statSync` each second through `Transcripts.poll`, plus a folder `readdirSync` and a `statSync` per meta file per session per second (tail.ts:297-321, transcripts.ts:158-168), plus `fs.watch` events that call `scan()` again for every write in the folder (tail.ts:345). Debounce the watch and stat metas only when the folder's mtime changes.
- I9: Per-session look for a not-yet-existing file reads `projects/` and probes each folder each second for as long as it is missing (transcripts.ts:496-514). Back off (1 s, 2 s, 5 s) and stop after a bound, or watch `projects/` once for all pending sessions.
- I10: `Tailer.feed` searches the shared 4 MiB buffer past `n` for a newline (tail.ts:200, 210). Search `chunk.subarray(0, n)`. After a large read the stale tail may hold no newline, so each small append scans 4 MiB.
- I11: Re-read image path: each `/api/image` call re-reads and JSON-parses the whole record line, then base64-decodes (transcripts.ts:306-315, 518-542); thumbnail hits still hash the full body (thumbs.ts:56). Cache by `(ref, mtime, span)` or key the thumbnail cache by ref first.
- I12: Monitor event memory: up to 20,000 events x 4,000 chars per task (transcript.ts:112, 916), and `list.splice(0, k)` at cap copies the array on every event (917). Use a ring buffer and a byte budget.
- I13: `turns()`, `work()` and `setAside()` copy or scan all items per call (transcripts.ts:250, 273; transcript.ts:1084). Keep indexes (last you, last tool) updated in `put`.
- I14: `placeWritten` filters and sorts the whole writer history on every record (transcript.ts:1167). Keep an index into the sorted history.
- I15: `MadeFiles.files` and `madeOf` walk all items on every frame (made-files.ts:26-35, 49). Maintain the made list incrementally from the changed ids.
- I16: Tests: split transcript.test.ts (1,439 lines) by the new modules; replace line-number citations in the doc with test names; dedupe `png()` and the 44444444/f6f6f6f6 fixtures; clean temp dirs with `t.after`.
- I17: Replace the `any raw field` boundary leak (D6): either give `ToolUse` the display fields it needs (`line`, `inputText`) in claude-jsonl.ts or move `toolLine`/`inputOf` next to the classifier.

### Synopia mentions (to rename)

Rule used for the proposals: comments and user-facing text say "Plumie" or "the app"; names the app builds at run time come from `APP` (identity.ts); persisted formats (the `<synopia-moved` tag) need a compatibility decision (Q1).

Source, claude-jsonl.ts:
- 2, 203, 227, 389: comment "Synopia" -> "Plumie".
- 238, 239, 318, 331: comment "Synopia continued / resumed / own context line / message" -> "Plumie" (or "the app").
- 321: comment explains why the tag keeps Synopia's name -> rewrite with the decision in Q1.
- 322 `MOVED_TAG = '<synopia-moved'`, 328 closing `</synopia-moved>`, 358 regex `/^<synopia-moved to=.../`: persisted format. Proposed: write `<plumie-moved`, read both `<synopia-moved` and `<plumie-moved` (decision Q1).

Source, transcript.ts: 44, 91, 136, 334, 336, 433, 449, 660, 782, 809, 814: comments "Synopia" -> "Plumie"; 136 "Synopia's own tools" -> "the app's own tools (APP.mcpServer)"; 336 "no Synopia process drives" -> "no Plumie process drives".

Tests:
- claude-jsonl.test.ts:245, 252: titles "Synopia's own" -> "Plumie's own". 247 and 249: regex and `<synopia-other>` follow Q1 (`<plumie-moved`, `<plumie-other>`).
- file-refs.test.ts:12 `synopia-refs-` -> `plumie-refs-`. find.test.ts:86 `synopia-find-` -> `plumie-find-`. tail.test.ts:11 `syn-tail-` -> `plumie-tail-`. titles.test.ts:63, 90, 110 `synopia-titles-` -> `plumie-titles-`. images.test.ts:85, 117 `synopia-images-` -> `plumie-images-`; 144 `synopia-images-web-` -> `plumie-images-web-`. task-output.test.ts:11 `synopia-task-output-` -> `plumie-task-output-` (task-output.test.ts:62 already says `plumie-tasks-`). transcripts.test.ts:22, 41 `synopia-transcripts-` -> `plumie-transcripts-`. transcript.test.ts:344 `syn-sub-` -> `plumie-sub-`.
- transcript.test.ts:618, 1069: test text "Synopia's"/"Synopia finds" -> "Plumie's"/"Plumie finds". 673: `mcp__synopia__start_session` -> follows `APP.mcpServer`; with the default identity it stays `synopia` until `DEFAULT_APP` changes (A11).

Fixture:
- fx/claude-ext/sdk-script.json:2 (the `about` text: "Synopia's own process", "Synopia quit") -> "Plumie's own process", "Plumie quit".

Doc docs/Claude Code transcripts.md (Synopia -> Plumie everywhere except as noted): lines 3, 16, 47 (column header "Read by Synopia" -> "Read by Plumie"), 73, 144, 145, 167, 171, 176, 182, 192, 196, 198, 199, 206, 211, 212, 221, 226, 240, 260, 294, 315, 317, 330, 341, 345, 357, 369, 370, 375, 386, 392, 426, 428. Line 192 also holds the scratch path `/tmp/synopia-turnend/` (a past run's location): keep as written with "(then named Synopia)" or write `/tmp/<app>-turnend/`. Lines 130-133, 303, 415-419 already say Plumie; after the pass the doc should use one name.

## Interfaces

- Exposes (to other backend aspects):
  - `Transcripts` (transcripts.ts:71): `open/close/rekey/moveCwd/poll/stop/ids/has/get/pathOf/cwdOf`, `takeChanges`, `facts`, `running`, `lastAt`, `turns`, `work`, `recovered`, `outputOf`, `resultText`, `image`; SDK-event inputs `processEnded`, `sdkResult`, `taskEnded`, `taskStarted`, `foreground`, `setAside`, `backgroundTasks`, `setLeftover`; listener `{changed, closed, rekeyed}`; constants `WINDOW`; helpers `findTranscript` (cli-terminals.ts), `findTranscriptLater`, `readLine`, `readImage`, `mtimeOf`, `effortOf`.
  - `Transcript` (transcript.ts:422): `push/pushAll/reset/takeChanges/items/get/view/total`, titles/modes/effort/model getters, `agents/getAgent/agentRunning`, `background/getBackground/outputOf/bashCalls`, `turnRunning/pendingAsk`, `leftovers/setLeftover`, `recovered`, `carry`, `setAgent`, `imageAt/resultSpan`; exported helpers `toolLine`, `imageSize`, `imageRefs`, `parseRef`, `previewOf`, `clip`, `isSettingCommand`, `SERVED_IMAGE_TYPES`, `sessionDirOf`; types `Item, Patch, Agent, Background, PendingAsk, BgOutput, OutEvent, WrittenTitle, Question`.
  - claude-jsonl.ts: `classify`, `agentMetaOf`, `taskNotes`, `reportText`, `agentDoneNote`, `movedContext`, `MOVED_TAG`, `RESUME_TEXT`, `landedBlocks`, `cwdOfRecords`, `resultTextIn`, `imageIn`, `fileEditOf`, `inputEditOf`, `bashEditOf`, `imageBlocks`.
  - tail.ts: `Tailer`, `SubagentWatcher`, `JsonRecord`, `Span`, `SLICE_BYTES`.
  - file-refs.ts `FileRefs`, `absOf`, `sniffImage`; made-files.ts `MadeFiles`, `madeOf`, `READ_PREFIX`; find.ts `find`, `itemText`, `matchesIn`, `FIND_READ`; thumbs.ts `Thumbs`, `sipsShrink`; task-output.ts byte and event windows, `findTaskFile`, `tasksRoot`.
  - Shared state: the `state.json` `written[sid].history` titles are read through the `written` callback (transcripts.ts:386); the `<synopia-moved` tag and `RESUME_TEXT` are a persisted format shared with the CLI's file.
- Consumes: `paths.ts` `displayIn`; `bang.ts` `BANG_CAP`, `parseBashOutput`, `splitBash`, `BashOutput`, `BashRun`; `agent-tools.ts` `stepOf`, `sessionOf`; `status.ts` `QUIET_MS`, `ASK_STALE_MS`, `Running`; `log.ts` `Log`, `nullLog`; `folders.ts` `isProtected`; `pty.ts` `plainText`; `identity.ts` `APP.tempPrefix` (thumbs.ts only); callers' callbacks `answerOf`, `planOf`, `written`, `onAssistant`; macOS `/usr/bin/sips`.
- Concurrency: one Node main thread. Reads are synchronous (`Tailer.step` uses `statSync`/`openSync`/`readSync`, 4 MiB per slice); rereads (`readLine`, `readOutput`, `findTranscriptLater`, `FileRefs.image`, `MadeFiles.look`) are async fs; `sips` runs as a child process, one at a time. Timers: `Transcripts` 1 s poll (transcripts.ts:85), publisher 60 s recheck (publisher.ts:160), optional per-tailer and watcher timers (pollMs 0 in production). `fs.watch` events call `Tailer.check` and `SubagentWatcher.scan` directly. The shared read buffer assumes `onRecords` finishes before the next read (tail.ts:28-35).

### transcript.ts responsibility map and proposed seams

| Range | Responsibility | Proposed module |
|---|---|---|
| 1-14, 15-100 | public item/patch/agent/background types | `transcript-types.ts` (types only) |
| 102-125 | `SETTING_COMMAND`, constants, `clip`, `str`, `titleKey` | `commands.ts` for the command rule; constants stay with their users |
| 127-239 | display formatting: `tilde`, `toolLine`, `patchOf`/`bashPatchesOf`/`patchFrom`, `previewOf`, `inputOf` | `step-display.ts` (pure) |
| 241-309 | image sniffing, `imageRefs`, `parseRef` | `image-header.ts` (pure; used by file-refs, thumbs, session) |
| 311-415 | `ReadState` (90 fields in one bag) | split by owner: turn, titles, tools, background, agents; one `ReadState` object that composes them |
| 417-461 | `Transcript` fields/ctor, injected callbacks | `transcript.ts` facade |
| 463-538 | getters, `reset`, `setOver`, `takeChanges` | facade |
| 541-630 | `push`/`reduce` record dispatch | `reduce.ts` (dispatch only) |
| 632-684, 1517-1526 | permission mode, turn open/close, `turnRunning` | `turns.ts` |
| 693-905 | `user()`: tool results, bash mode, moved/resumed/scheduled/peer, notes, report, command, prompt, interrupt | `reduce-user.ts` (split tool-result handling `tool-results.ts` from prompt kinds) |
| 907-939 | `note()` task notifications and events | `background.ts` (notifications) |
| 941-1032 | `assistant()`, `unfold`, `toolUse` | `reduce-assistant.ts`, `tools.ts` |
| 1034-1161 | process end, SDK task/live-set events, `foreground`, `setAside`, `toBackground`, `stopIfEnded` | `sdk-events.ts` over `background.ts`/`tools.ts` |
| 1163-1200 | title items | `titles.ts` |
| 1202-1303 | `put`, `refreshTool` (tool state machine) | `tools.ts` |
| 1305-1357, 1466-1473 | task/agent lookups, notes ledger (`noteOf`, `lastEnd`, `addEnd`, `setTask`) | `task-ledger.ts` (shared by background and agents) |
| 1359-1448 | background registry, `outputOf`, `bashCalls`, `subBackground` | `background.ts` |
| 1475-1510, 1559-1730 | subagent link, running rule, resumedAt, handback/recover, leftovers, `getAgent`, `agents`, `parentOf`, `carry` | `agents.ts` (liveness) and `leftovers-state.ts` |
| 1528-1557 | `pendingAsk`, `lastActivity` | `pending.ts` |
| 1731-1734 | `sessionDirOf` | `transcript-files.ts` |

Coupling that limits the cut: `refreshTool` touches tool state, patches, backgrounds and subagents (1220-1303); `agentRunning` needs notes, resume, process end and leftover state; `subBackground` needs `agentRunning`, `leftoverOf` and `endedRunOf`. A clean split needs the shared `task-ledger` (notes, ends, gone, live, ended, resumes) and a change-notifier that tools/background/agents call, instead of `refreshTool` pulling from all three.

transcripts.ts responsibility map: 20-69 types; 71-175 registry and lifecycle (open/close/rekey/poll/stop); 177-205 accessors and `takeChanges`; 207-286 derived facts for other modules (`facts`, `running`, `lastAt`, `turns`, `work`); 288-315 rereads; 317-362 SDK event pass-through; 364-461 queue/find/attach wiring; 463-476 stop; 478-551 file helpers. Seams: `transcript-files.ts` (478-551 plus `sessionDirOf`), `session-facts.ts` (207-286), `reading-set.ts` (the rest).

### Performance, memory and repeated work

| # | Severity | Where | What |
|---|---|---|---|
| P1 | medium | transcript.ts:346-398, 463-492 | Every item of every open file (main and each subagent, plus carried ones) stays in memory for the file's life; no eviction though pages ask for the last 160 (`WINDOW`). A 55 MB, 4,200-record session (doc:18) holds all items, previews (4 KB), patches (400 lines) and ~20 side maps. |
| P2 | medium | transcript.ts:195-199, 1001, 1002 | Patch lines uncapped by size (B3); `inputEdits` and `handbackDrafts` hold full strings until a result arrives, forever if none does. |
| P3 | medium | transcript.ts:112, 916-918 | Monitor events: 20,000 x 4,000 chars = up to ~80 MB per task, and `splice(0, k)` at the cap is O(n) per event. |
| P4 | medium | transcript.ts:1726-1729, 1565-1584, 1476-1479, 1720-1724; publisher.ts:547, 742, 748, 782, 843, 868 | `agents()`/`background()` recomputed from scratch several times per frame, O(A^2) plus all subagent shell lists per call (I4). |
| P5 | medium | transcripts.ts:158-168; tail.ts:297-321, 345 | Each second per session: stat of the main file, `readdir` of the subagent folder, a `stat` per meta file, stat per running subagent file; each write in the folder also fires a `scan()`. N sessions x M subagents syscalls per second. |
| P6 | low-medium | transcripts.ts:396-405, 496-514 | A session with no file yet reads `projects/` and probes every project folder each second, indefinitely. |
| P7 | low | tail.ts:200, 210 | `indexOf` over the whole 4 MiB shared buffer, not `[0, n)`. |
| P8 | low-medium | transcripts.ts:306-315, 518-542; thumbs.ts:54-56 | Each image request re-reads and parses the full record line (can be MBs), decodes base64, hashes the full body (sha1) even on a thumbnail hit. |
| P9 | low | transcript.ts:1167 | Writer history filtered and sorted for every record read. |
| P10 | low | made-files.ts:26-35, 38; file-refs.ts:45, 77 | `madeOf` per frame O(items); `there` and `known` are never pruned (B8). |
| P11 | low | transcripts.ts:250, 273; transcript.ts:1084 | O(items) scans or array copies per `turns()`, `work()`, `setAside()` call. |
| P12 | low | find.ts:49-67, 79 | Each query lowercases and scans all items' text; fine at 160-item pages, O(total) for the whole conversation. No cache between keystrokes. |
| P13 | info | tail.ts:28-35, 46 | Read buffer is 4 MiB per distinct chunk size, shared across all tailers (good); 8 KB signature per tailer. `partial` of a huge line is re-concatenated per chunk (O(n^2/chunk)). |
| P14 | info | claude-jsonl.ts:176, 385 | `text.trim()` copies for each error result (CUT_SHORT test); `taskNotes` regex runs over every non-result user text; both linear. |

## Open questions for the user

- Q1: The `<synopia-moved` tag is written into the CLI's own transcript and read by both apps (identity.ts:11-13). Rename it? Recommendation: write `<plumie-moved`, keep reading `<synopia-moved` forever, and drop the "both apps read each other's" sentence only if Synopia is retired.
- Q2: Rename the tests' temp prefixes and test titles now (cheap, safe), and leave the doc's dated live-run paths (`/tmp/synopia-turnend/`) as history? Recommendation: yes to both.
- Q3: Should `DEFAULT_APP` in identity.ts stay `Synopia` while the code is renamed? It decides `mcp__synopia__` in transcript.test.ts:673 and every `APP.*` default in tests. Recommendation: make Plumie the default in the rearchitected code.
- Q4: Fixtures hold CLI model ids (`claude-sonnet-4-5`, `claude-opus-4-1`: fx/claude/p/11111111...:4-7, 26-27; transcript.test.ts:147) and `haiku` (meta fixtures; transcript.test.ts:254). Does a repo rule forbid model names there? (AGENTS.md has none; the rule text outside it is unverified.) Recommendation: replace with neutral invented ids (`model-a`, `model-b`).
- Q5: Is eviction of old items acceptable (page only needs the last 160 plus ids it was sent)? It would cap memory per file but needs re-read by span for `earlier` pages. Recommendation: yes, after the split, as a separate step.
- Q6: Should typed prompts ever carry task notifications (B1)? Recommendation: no; parse notes only for notification bodies.
- Q7: Is `FileRefs.forget` meant to be called on session close (B8)? Recommendation: yes, from the session-closed listener.
