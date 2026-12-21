# Agent SDK

How Plumie drives sessions through `@anthropic-ai/claude-agent-sdk` 0.3.330 (pinned in `app/backend/package.json`; bundled CLI 2.1.330), and what the SDK does beyond its typings. Only the documented surface is used: the typings (`node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`), the docs and live scripted checks. `sdk.ts` is the only module that imports a value from the SDK: session processes, the menu probe, the writer's one-shot call and `listSessions()` all go through it, and it takes `query` and `listSessions` as one injectable pair (tests use `test/support/fake-query.ts`). Auth is whatever the user's Claude Code settings configure. Sources: code, tests, and live runs named below (haiku unless named, scratch folders under `/tmp`, scripts outside the repo unless a path is given, throwaway sessions deleted after; shapes only, never values).

What the CLI writes to disk is in [Claude Code transcripts](Claude%20Code%20transcripts.md).

## Options Plumie passes

| Option | Value | Why |
|---|---|---|
| `prompt` | an `InputQueue` (AsyncIterable) | control calls need streaming input |
| `canUseTool` | the session's handler | questions, permissions, plans |
| `includePartialMessages` | true | the stream preview |
| `perTaskStopAffordance` | true | an interrupt spares background tasks |
| `settings` | `{bashEditDiffEnabled: true}` (and `skillOverrides` with the harness) | shell edits in the transcript ([Claude Code transcripts](Claude%20Code%20transcripts.md#quirk-shell-edits-need-a-flag-and-a-git-repo)) |
| `env` | `{...process.env, CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1', PLUMIE_SESSION: <session id>}` | state events; `env` replaces; the mark: what Claude starts inherits it, so a job it detaches is found again (`detached.ts`, [macOS](macOS.md#processes-by-an-environment-variable)) |
| `sessionId` | a fresh UUID for a new session or a fork, unset on a plain resume | the mark names the id the session will have |
| `permissionMode` | the identity's `defaultMode` for a new session (`auto` where the folder's settings allow it); else the mode chosen with Change mode… while no process ran, else the transcript's last mode (`plan` for a plan session) | a session keeps its mode across processes ("Changing the permission mode") |
| `allowDangerouslySkipPermissions` | true only where the user's settings allow the bypass mode | so the process can be switched into `bypassPermissions` later |
| `resume`, `model`, `effort`, `allowedTools` | per session | |
| `mcpServers` | `{plumie: <a fresh in-process server>}` (the identity's `mcpServer`) | Plumie's tools for agents (below) |
| `hooks` | `{Stop: [one callback]}` on a session's process | the scheduled tasks (below, "Scheduled tasks"); it returns `{}` |
| `spawnClaudeCodeProcess` | `sdk.ts` `cliSpawner` | Plumie knows the CLI's pid, so it ends the CLI's whole tree ("Plumie starts the CLI" below) |
| `title` | unset | the CLI writes it as a `custom-title` record, which Claude's titles never replace; a started session's title is seeded as its written title instead (`writer.ts` `WrittenText.seed`) |

Code: `sdk.ts` `buildOptions`. Test: `sdk.test.ts`.

### Quirk: `options.env` replaces the environment

- Symptom: a session's tools lose PATH and everything else.
- Cause: `env` is the child's whole environment, not an overlay.
- Workaround: always spread `process.env` first.
- Code: `sdk.ts` `buildOptions`. Test: `sdk.test.ts`. Source: typings; the SDK spike.

## Plumie starts the CLI

A session's process is spawned by Plumie through the documented `Options.spawnClaudeCodeProcess`, so the daemon has its pid and owns its tree (`reap.ts`, [macOS](macOS.md#process-trees)). The typings: the function gets `{command, args, cwd, env, signal}` and returns a `SpawnedProcess`, which a Node `ChildProcess` satisfies. The menu and MCP probes, the writer's and the assessment's calls keep the SDK's own spawn (no Bash tool runs in them).

What `cliSpawner` passes: `stdio: ['pipe', 'pipe', 'pipe']`, `detached: true` (the CLI leads its own process group, so a Ctrl-C in dev.sh's terminal reaches the daemon only, which ends each tree in order), and the SDK's `signal`. One scripted check (an idle query and one control call, no model call) showed `command` is the bundled CLI, the path `bundledCli()` resolves, and `args` is not empty. How the CLI places its Bash tool commands (each in its own session and group) is in [Claude Code terminals](Claude%20Code%20terminals.md#process-groups-of-a-sessions-process).

`SessionProcess` ends its tree on each end Plumie asks for: `close()` (close, Stop All, a handover, the backend's SIGTERM, a terminal taking the session) takes the tree, ends it (SIGCONT to the stopped, SIGTERM leaves first, the CLI last) and calls the SDK's `close()`; the idle end (`end()`) takes the tree and continues what is stopped, so the CLI can act on its closed input, and ends what is left once the CLI exits. The scripted and fake queries never call `spawnClaudeCodeProcess`, so they have no tree. Code: `sdk.ts` `cliSpawner`, `SessionProcess.close`, `end`. Test: `reap.test.ts` ("real: …", a pretend CLI started through `spawnClaudeCodeProcess`).

### Quirk: a custom spawn gets no stderr callback

- Symptom: the CLI's stderr is lost once Plumie spawns it.
- Cause: with a custom `spawnClaudeCodeProcess` the SDK never calls `Options.stderr`, as the typings' `SpawnedProcess` implies (it has no stderr).
- Workaround: `cliSpawner` pipes the child's stderr into the same `keepStderr` itself. The tail keeps the last 20 lines, each cut at 2,000 characters, the line still without its newline too, so a CLI that writes on with no newline holds no more.
- Code: `sdk.ts` `cliSpawner`, `SessionProcess` `keepStderr`, `STDERR_LINES`, `STDERR_LINE_CHARS`. Test: `sdk.test.ts` ("each stderr line is cut …"). Source: typings and the scripted check above.

### A CLI that can't start

- Symptom: a bundled CLI that is missing or can't run (ENOENT, EACCES) makes Node's `spawn` emit `error` on the child, with no pid.
- Cause: Node reports an async spawn failure as an `error` event, which throws when nothing listens. The SDK listens itself: the query ends with an error and nothing reaches `uncaughtException` (K1).
- Workaround: none needed for the throw. `cliSpawner` also listens, and puts "Claude Code couldn't start: <reason>" into the stderr tail, so the failed start's toast says why (`session.ts` `onExit`). An `AbortError` (the SDK's signal) adds nothing.
- Code: `sdk.ts` `cliSpawner`. Test: `k-checks.test.ts` K1, `sdk.test.ts` ("a CLI that can't be spawned …").

### A push after the input ended

- Symptom: a message pushed in the moment between the input's end (the idle end, `close()`, or the stream's end) and the process's exit would never reach the CLI.
- Cause: the input queue ends once; the SDK reads nothing after that.
- Workaround: `InputQueue.push` and `SessionProcess.push`, `pushBang`, `pushQuiet` return false then, keep nothing for an interrupt's give-back and don't call `onPush`, so status counts no queued message; `session.ts` `input` keeps the message for the next process, as it does while a process ends.
- Code: `sdk.ts` `InputQueue.push`, `SessionProcess.push`; `session.ts` `input`. Test: `sdk.test.ts` ("a push after the input ended …").

### Quirk: the SDK's signal aborts late

- Symptom: a CLI that ignores its closed input lingers about 2 s after `close()`.
- Cause: the `signal` the SDK hands a custom spawn is aborted only after its stdin-EOF grace of about 2 s.
- Workaround: `cliSpawner` passes that `signal` to `spawn()`, which keeps the SDK's force-kill after the graceful chance; Plumie's own tree end (`reap.ts`) does the rest.
- Code: `sdk.ts` `cliSpawner`. Source: typings.

### Quirk: the SDK hides its package.json

- Symptom: `require('@anthropic-ai/claude-agent-sdk/package.json')` fails, and nothing in the typings names the CLI's path or version.
- Cause: the package's `exports` map doesn't list its `package.json`. The CLI binary is in the SDK's optional platform package, `@anthropic-ai/claude-agent-sdk-<platform>-<arch>`, as `claude`.
- Workaround: `bundledCli()` resolves `@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`; `claudeCodeVersion()` reads the `package.json` next to the SDK's entry file and its published `claudeCodeVersion` field. Both give `null` when the file isn't there. Each is found once per backend: the installed packages don't change under a running backend.
- Code: `sdk.ts` `bundledCli`, `claudeCodeVersion`. Test: `sdk.test.ts`.

## State events need an undocumented flag

- Symptom: no `system/session_state_changed` messages.
- Cause: the CLI emits them only with `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1`. The typings list the message type but not the flag.
- Workaround: `sdk.ts` sets the flag; `status.ts` falls back to send-to-`result` when no state event comes.
- Values: `running`, `requires_action` (waiting on `canUseTool`), `idle`.
- Code: `sdk.ts` `STATE_FLAG`, `buildOptions`; `session.ts` `onMessage`. Test: `sessions.test.ts`. Source: the SDK spike.

## Session state and background tasks

- Symptom: the main turn ended, a background subagent still ran, and the session would show Working instead of Your turn.
- Cause: `session_state_changed` describes the whole CLI run, not the main turn. With a background task running, `idle` doesn't follow the main turn's `result`. The state stays `running`. When the task ends, its `task_notification` starts a new turn with `system/init`, and `idle` comes only after that turn's `result`.
- Order seen (one main turn that starts a background Agent and then replies): `session_state_changed: running`, `system/init`, `assistant` (Agent `tool_use`), `background_tasks_changed` (1), `task_started` (`local_agent`, `is_backgrounded: true`), `user` (`tool_result`), `assistant` (text), `result/success`. Then nothing on the main thread while the subagent runs: its own `assistant`, `user` and `task_progress` messages, but no state event. Then `task_updated`, `task_notification` (`completed`), `background_tasks_changed` (0), `system/init`, `assistant`, `result/success` (`origin.kind: task-notification`), and only then `session_state_changed: idle`.
- Workaround: `status.ts` ends the main turn at its `result`, with or without the flag. A `running` or `requires_action` after the result and before `idle` opens no turn; `system/init` or a send does. A result whose documented `queued_turn_count` is above 0 keeps the turn running, because more of your turns follow.
- `keep_alive` is not an `SDKMessage`, so `query()` never yields it: "stale" means no SDK message of any kind.
- Code: `status.ts` `SessionStatus.result`, `stateChanged`; `session.ts` `onMessage`. Test: `status.test.ts` ("a background task keeps the state running past the result"). Source: one scripted check (SDK 0.3.330, 2026-11-26).

### A background helper's end and the turn it owes

- Symptom: a background subagent handed its report back and ended, and the main conversation never heard of it; on the next message the resumed CLI called the subagent stopped.
- Cause: the SDK delivers a background subagent's end as the CLI does: as turns of the main session, with no message of ours. Between the subagent's `task_notification` and the turn for its report, no main turn runs and no background work is left, but the CLI's run has not said `idle`. A process ended in that gap (an update restart ended one 0.6 s after the notification) loses the turn.
- Workaround: Plumie counts that gap as work: `SessionStatus.settling` is true while state events are on, the last one wasn't `idle`, no main turn runs and the process spoke within `SETTLE_MS` (30 s). `Sessions.settling()` lists such a session, so the update restart and the backend's idle exit wait for it (`main.ts` `busy`), and a session's own idle end arms again. The ⌥⌘Q list leaves it out: the gap lasts about a second, and while background work runs the list names that work. The 30 s bound is for a CLI that keeps saying `running` with nothing to do ([Claude Code transcripts](Claude%20Code%20transcripts.md#a-subagent-left-with-work-the-cli-still-lists)). `session.result` in the backend log gives each result's `subtype`, `queued_turn_count` and `origin.kind`.
- Code: `status.ts` `settling`, `SETTLE_MS`; `session.ts` `settling`, `armIdle`, `onMessage` (`session.result`); `sessions.ts` `settling`; `main.ts` `busy`. Test: `sessions.test.ts` "settling: a process whose background subagent just ended owes the turn for its report …".
- Live run HG-1 (2026-12-04, SDK 0.3.330, CLI 2.1.330; `app/backend/perf/helper-gap.mjs`; shapes and timings only). A main turn launched a background general-purpose subagent that ran `sleep 12` and replied:
  - Left running: `session_state_changed: running`, `system/init`, the Agent `tool_use`, `background_tasks_changed` (1), `task_started` (`local_agent`, `is_backgrounded: true`), the launch `tool_result`, a text, `result` (no `origin`). No `idle`. Then the subagent's own Bash (`task_started`, `local_bash`, `is_backgrounded: false`) and its `task_notification`; 2.2 s later the subagent's `task_notification` (`completed`), `background_tasks_changed` (0) and `system/init` in the same millisecond, the report's turn (`result` `origin.kind: peer`), the notification's own turn (`system/init`, `result` `origin.kind: task-notification`, no assistant message), and only then `idle`. The subagent's `task_notification` also had `handback` and `handback_report`, which the typings don't declare; Plumie doesn't read them.
  - Closed at that `task_notification`: the main file had only the launching turn. Resumed with a prompt: first a `task_notification` with `status: 'stopped'` and no `tool_use_id`, then `running`, `system/init` and a `result` with `origin.kind: task-notification` and no assistant message, then `system/init` and your prompt's turn, `result`, `idle`. The typings' `reason: 'worker_restart'` ("the resumed process found the task orphaned") was absent. The transcript records are in [Claude Code transcripts](Claude%20Code%20transcripts.md#a-subagent-its-process-ended-before-its-report-turn).

#### A recovered report

When the process ended in that gap anyway, the transcript recovers the report from the subagent's own file ([Claude Code transcripts](Claude%20Code%20transcripts.md#a-subagent-its-process-ended-before-its-report-turn)), and Claude gets it the way a late report reaches it: as the CLI's `<task-notification>` for that agent (`<task-id>` the agent id, `<tool-use-id>` its Agent call, `<status>completed</status>`, `<summary>Agent "<description>" finished</summary>`, `<result>` the report; no `<output-file>`, `<note>` or `<usage>`, which Plumie doesn't know).

- It starts no turn of its own. The CLI's own report starts one, but its process is gone and the resumed CLI only says the subagent "didn't finish"; a turn nobody asked for would cost a model call. It goes as a `shouldQuery: false` message right before your next message, between turns only.
- Live run RR-1 (2026-12-04, SDK 0.3.330, CLI 2.1.330; `app/backend/perf/recovered-report.mjs`; shapes only): the context message and then a prompt. The CLI wrote `queue-operation` enqueue and dequeue, then one `user` record with the text as sent, `queueTranscriptOnly`, `promptSource: 'sdk'`, the message's uuid, then your prompt's record. Claude answered the prompt from the report's text. The stream had a `system/init` and a `result` with no assistant message for the context, then the prompt's turn, as for bash mode's notes.
- The record is read as that agent's notification with a `<result>`: the report item stays where it is with the record's text, the agent reads finished (not stopped by the resume's word before it), and the transcript lists it no more, so a restart doesn't send it again. Each `Session` sends one once meanwhile.
- Code: `session.ts` `recoveredNotes`, `input`; `transcripts.ts` `recovered`; `claude-jsonl.ts` `agentDoneNote`; `transcript-agents.ts` `recover`. Test: `transcript-agents.test.ts` "a report recovered from the subagent's own handback …".

## Scheduled tasks

Claude in a session can schedule a prompt (CronCreate, ScheduleWakeup, `/loop`).

### Documented surface

- [Run prompts on a schedule](https://code.claude.com/docs/en/scheduled-tasks): "Tasks only fire while Claude Code is running and idle"; a fire "waits until the current turn ends" when Claude is busy, and there is no catch-up beyond one fire. A one-shot "deletes itself after running". "Recurring tasks automatically expire 30 days after creation. The task fires one final time, then deletes itself" (7 days for tasks made before v2.1.330). A resume "restores tasks scheduled with `CronCreate`", except expired recurring ones, one-shots whose time passed and self-paced `/loop`s. Times are local; the cron field is the standard five. A session holds up to 50. `CLAUDE_CODE_DISABLE_CRON=1` turns the scheduler off.
- Typings: `StopHookInput.session_crons?: SessionCronSummary[]` (also on `SubagentStopHookInput`): "Session-scoped cron tasks (CronCreate, ScheduleWakeup, /loop) that will wake this session later. Empty array when none are scheduled." `SessionCronSummary` is `{id, schedule, recurring, prompt}`: `schedule` a cron expression, `recurring` false for one-shot wakeups whose cron field encodes a single fire time, `prompt` capped at 1000 characters with an in-string "… [+N chars]" marker.
- Typings, not seen on this path: `UserPromptSubmitHookInput.source` names `schedule_wakeup` and `loop_wakeup` ("Payloads may omit it while the field rolls out"); `SDKMessageOrigin` `task-notification` has the subkind `scheduled-trigger`, which a local host declares only for its own scheduled runs (`CLAUDE_CODE_HOST_SCHEDULED_RUN=1`).

### Quirk: a scheduled task needs a live, idle process

- Symptom: a task Claude scheduled never fires.
- Cause: a task fires only while the session's Claude Code process runs and is idle, and Plumie's idle end would stop the process first. Nothing outside the process says a task waits, except the Stop hook's `session_crons`, which also comes for a subagent's stop (`agent_id` set).
- Workaround: `sdk.ts` `buildOptions` passes one Stop callback on a session's process; `cronsOf` reads `session_crons` (an input with `agent_id` is skipped; no field at all, an older CLI, changes nothing) and `SessionProcess` hands the list to `session.ts` `setCrons`, its one owner. While the list isn't empty `armIdle` arms no idle end; once it is empty the idle end applies again. A process that ends clears it. An `init` while the list isn't empty starts a turn even in a process that took only bash mode's context, as a fired task's turn has no message of ours. The writer, the assessment and the probes get no hook.
- The list goes to the page as the session meta's `crons`; the panel and the sidebar draw it (`rail.js`, `format.js` `cronWords`).
- Code: `sdk.ts` `cronsOf`, `buildOptions`; `session.ts` `setCrons`, `armIdle`, `onMessage`; `publisher.ts` `metaOf`. Test: `sdk.test.ts` ("scheduled tasks come from the Stop hook's session_crons …"), `session.test.ts` ("a scheduled task keeps the process past the idle time …"), page check `schedule`.

### Live run CR-1

One scripted check, 2026-11-30 (SDK 0.3.330 with its bundled CLI; `app/backend/perf/crons.mjs`; shapes only). One process with a Stop and a UserPromptSubmit callback hook: Claude made a recurring task (`* * * * *`) and a one-shot two minutes on, both fired, then Claude deleted the recurring one.

| Question | What happened |
|---|---|
| Does the callback Stop hook get `session_crons`? | Yes, at every main turn's end, before `result`. Input keys: `background_tasks, cwd, effort, hook_event_name, last_assistant_message, permission_mode, prompt_id, session_crons, session_id, stop_hook_active, transcript_path`. Each entry exactly `id, prompt, recurring, schedule` (`string, string, boolean, string`). |
| After the CronCreate turn | both tasks, `recurring` true and false |
| A fired task's turn on the stream | `session_state_changed: running`, `system/init`, the `assistant` messages, `result/success` (no `origin`, `queued_turn_count: 0`), `session_state_changed: idle`; no `user` message. Fires were 30 to 60 s apart for `* * * * *` (jitter). |
| The one-shot's own turn | its Stop listed the recurring task alone: the one-shot was gone by the end of the turn it fired |
| After CronDelete | `session_crons: []` |
| UserPromptSubmit `source` | absent, for your prompts and for the fired ones |
| The transcript | see [Claude Code transcripts](Claude%20Code%20transcripts.md#a-scheduled-tasks-turn); with the hook, every turn wrote a `stop_hook_summary` |

## Reachable by other sessions

Two Plumie chats can talk through Claude Code's cross-session messaging (ListAgents, SendMessage). A chat is reachable only while a Claude Code process holds it: when Plumie's idle end ends its process, other sessions' ListAgents no longer lists it and their sends fail.

### Documented surface

- `SDKMessageOrigin` (sdk.d.ts): `{kind: 'peer', from, fromMode?, name?, fromSession?, senderTaskId?, body?, verifiedPeerPid?}`. `senderTaskId` is "Task id of the in-process background subagent that sent this message … Absent for cross-session peers". A background subagent's report also comes as `origin.kind: 'peer'` (above, "A background helper's end and the turn it owes"), so only a missing `senderTaskId` marks a message from another session.
- The SDK documents no way to make a session reachable, nor what ListAgents lists; settled with the check below.

### Live run PW-1

One scripted check, 2026-12-09 (SDK 0.3.330 with its bundled CLI; `app/backend/perf/peer-wake.mjs`; shapes, keys and yes/no only). A throwaway session P had one turn and its process ended; P was then resumed with a prompt iterable that never yields (no message); a second throwaway session W called ListAgents and SendMessage, once while P had had no message, once after P had one turn.

| What | Seen |
|---|---|
| P's process ended | no pid file names P |
| P resumed, no message | a pid file after 8 to 20 s (three runs), with `messagingSocketPath` set, `status` `idle` or absent, `nameSource: derived`; nothing on P's stream (no `system/init`) |
| W's ListAgents then | a text list (7 or 8 lines); P is in it by its pid file's `name`, not by its session id or pid |
| W's SendMessage to that name | `{success, message, msg_id}`; P's stream then runs a turn (`session_state_changed`, `system/init`, assistant, `result`) |
| that turn's `result.origin` | `kind: 'peer'`, no `senderTaskId`; keys `body, from, fromMode, kind, msg_id, name, verifiedLocal, verifiedPeerPid` (`msg_id`, `verifiedLocal` not in the typings) |
| P after one turn | the same `messagingSocketPath`; ListAgents lists it the same way |

So a session is reachable exactly while a Claude Code process holds it, whether or not a message has gone in, from its pid file on (seconds after the start); it is listed by name.

### What Plumie does

- A chat is a peer chat once a cross-session message comes in on its process (a `user` message or `result` whose origin is `peer` without `senderTaskId`), it calls ListAgents, or it is woken (`session.ts` `peerOrigin`, `notePeer`). Kept in state.json `peers` (`sessions.ts`, also for a new chat once it has its id) until the chat closes.
- A peer chat's idle end is held (`armIdle`) unless the idle class is `forced`: the kernel's critical level or the sessions above half the memory (`resources.ts` `forced`); the kernel's warning alone (`pressed`) doesn't end it. The view and away ends don't apply.
- A handover (an update, Restart Backend Now) stores the peer chats whose process runs (state.json `wake`); the next backend starts them again with no message, one every 5 s (`sessions.ts` `start`, `WAKE_GAP_MS`). Other stops store none.
- Wake (the page's `wake` frame; the `wake_session` tool, "Plumie's tools for agents") starts the process with no message (`session.ts` `wake`): the same start as a send, with the folder and terminal checks, and an empty input. `wake_session` answers with the pid file's `name` once the CLI wrote it (`cli-terminals.ts` `nameOf`, at most 20 s), else the chat's title.
- What ends a session's process: close, Stop All Work, a quit or handover, a terminal taking it, a failure, and the idle end (30, 10 or 2 min by view and pressure; a peer chat only under forced pressure; never while a scheduled task waits).
- Code: `session.ts` `peerOrigin`, `notePeer`, `wake`, `armIdle`, `reach`; `sessions.ts` `start`, `wake`, `stop`, `toolHost.wake`; `resources.ts` `forced`; `agent-tools.ts` `wakeSession`. Test: `session.test.ts` ("peer chat: …", "wake: …", "restart: …"), `agent-tools.test.ts` ("wake_session …"), `resources.test.ts` ("forced pressure …"), page check `peers`.

## Streaming input and control calls

- `interrupt`, `supportedCommands`, `supportedModels`, `setModel`, `setPermissionMode`, `backgroundTasks` and `applyFlagSettings` work only when `prompt` is an AsyncIterable. Code: `sdk.ts` `QueryLike`, `InputQueue`.
- `system/init` comes again at the start of every turn, with `session_id`, `capabilities` and the slash commands. Plumie starts a turn in status from it and reads `capabilities`. Code: `session.ts` `onMessage`.
- A message pushed during a running tool is queued, then folded into the same turn. Its uuid appears in `user_message_uuids` on the next `system/status` and on the `result`, not on any `assistant` or `stream_event`.

### Quirk: a `shouldQuery: false` message starts nothing

- Symptom: context sent between turns gets no reply, no turn and no `result`.
- Cause: `shouldQuery: false` user messages join the transcript without a turn and merge into the next user message that queries (sdk.d.ts `SDKUserMessage`). A process started only with such messages emits `system/init` but no turn and no `result`.
- Workaround: Plumie sends context (bash mode's notes, a moved folder, a recovered report) this way on purpose, and doesn't wait for a turn: `session.ts` treats an `init` with no turn as context only.
- Code: `sdk.ts` `SessionProcess.pushQuiet`; `session.ts` `onMessage` (`contextOnly`). Source: typings; live run RR-1.

### A `!` command's end as a turn

When your `!` command ends, its command and output go to Claude as a turn, so Claude reacts without a follow-up of yours.

- Documented surface: `SDKUserMessage.client_composed?: true` (sdk.d.ts): the client composed the turn from content the user did not type; the CLI takes its text as written, with no `@path` expansion and no slash-command dispatch, and skips its turn-start attachment pass. Output a command printed is such content, so Plumie sets it.
- What Plumie sends: one user message, `<bash-input>CMD</bash-input>\n<bash-stdout>OUT</bash-stdout><bash-stderr>ERR</bash-stderr>`, with the run's id as its uuid and `client_composed: true`. During a turn it is pushed like your message and counted as queued (`status.ts` `pushed`), with no outbox band. Behind a waiting card it waits with the held messages. If an interrupt cancels it (`cancelled` lists its uuid) or the turn ends on the card it waited behind, it goes in as `shouldQuery: false` context instead, never back to the message box.
- Settled by one scripted check (`app/backend/perf/bang-turn.mjs`, SDK 0.3.330, 2026-11-27, one fresh session per phase), shapes only:

| Phase | Messages | Transcript records holding it |
|---|---|---|
| Idle, the message alone | one `system/init`, assistant replies, one `result` (`success`, `queued_turn_count: 0`) whose `user_message_uuids` lists the uuid | `queue-operation` enqueue, then one `user` record, string content as sent, `uuid` the message's, `promptSource`, `promptId`, `turnOrigin`, `turnPosition`, `queueSkipAttachments`, `queueSkipSlashCommands`; no `queueTranscriptOnly` |
| Pushed during a running Bash | one `result` for the whole turn (folded in, as any queued message), the uuid in its `user_message_uuids` and on no `system/status` | `queue-operation` enqueue, one `attachment` `queued_command` (`commandMode`, `delivery_id`, `prompt` the whole text as sent, `source_uuid` the message's uuid, `timestamp`), then `queue-operation` remove |

- What reads it: `claude-jsonl.ts` `bodyOf` (`context` is `queueTranscriptOnly`: a `!` record without it started a turn), `transcript.ts` `user` (such a record is the turn's start for its "Worked for"; one taken in from the queue is `queued`), the page's `log-items.js` `itemsHTML` (a queued one is `mid`: no "Worked for" before it).
- Code: `sdk.ts` `SessionProcess.pushBang`, `bash-mode.ts` `share`, `session.ts` `quietBangs`. Test: `bang.test.ts` ("delivery: …"), page check `bang`.

### A `!` command you typed into

A `!` command that any `termInput` reached while it ran is yours, and its end wakes no one. Claude gets one line in place of its command and output, with your next message.

- Documented surface: `shouldQuery: false` messages ("Quirk: a `shouldQuery: false` message starts nothing"). The idle record shape of such a send is pinned ([Claude Code transcripts](Claude%20Code%20transcripts.md#bash-mode-records)).
- What Plumie sends: one `shouldQuery: false` message in the record shape of any `!` command, so its row lands in place: `<bash-input>CMD</bash-input>\n<bash-stdout>The user ran \`CMD\` interactively for 4h 0m; it has ended.</bash-stdout><bash-stderr></bash-stderr>`, or `…; they stopped it.` when it ended on an interrupt; the run's id as its uuid; no `client_composed`. The duration is written as the page's `took` writes it. `claude-jsonl.ts` `parseBashOutput` reads that exact line back as `typed` (and `interrupted`), only with nothing on stderr.
- When: with no turn running and no card waiting, at once (into a process started for it if none runs). During a turn, or behind a card, Plumie keeps it (`notes`) and sends it at the turn's `result`, or right before your next message if that comes first, so it never goes into a running turn as a `queued_command`.
- Code: `claude-jsonl.ts` `bashNote`, `typedLine`, `parseBashOutput`; `terms.ts` `Term.typedInto`; `bash-mode.ts` `note`, `takeNotes`; `session.ts` `flushNotes`, `input`. Test: `bang.test.ts` ("typed into: …", "bang format: the line for a command you typed into …"), page check `bang`.

### Quirk: `interrupt()` takes no argument in the typings

- Symptom: a plain `interrupt()` leaves queued messages; they run after the abort as their own turn (`still_queued: [uuid]`).
- Cause: `Query.interrupt()` is typed without arguments; only the wire field `cancel_queued` shows (sdk.d.ts).
- Workaround: when `system/init` `capabilities` lists `interrupt_cancel_queued_v1`, call `interrupt({cancelQueued: true})` through a cast. The receipt's `cancelled` uuids map to the texts and pasted images Plumie pushed (last 100 kept) and go back to the message box (`restore` with `images`), an image-only message too. Without the capability: the plain call, and a toast when `still_queued` lists Plumie's messages.
- Code: `sdk.ts` `QueryLike`, `realSdk` (the one cast), `CANCEL_QUEUED`, `SessionProcess.interrupt`. Test: `sdk.test.ts`, `send-now.test.ts`. Source: live run S2-2 (CLI 2.1.330).
- An interrupted turn ends `result/error_during_execution` with `terminal_reason` `aborted_streaming` or `aborted_tools`. The subtype is not a reliable "stopped", so `SessionStatus.interrupted()` forces the turn's result to stopped. Code: `session.ts` `interrupt`, `status.ts`.

### `perTaskStopAffordance`

With `perTaskStopAffordance: true` an interrupt stops only the foreground turn; background subagents and shells keep running (a background `sleep 90` survived, live run S2-2). Without it an interrupt kills them. Source: sdk.d.ts. Code: `sdk.ts` `buildOptions`.

## Permissions under `auto`

- With `permissionMode` unset the user's `defaultMode` applies. Code: `sdk.ts` `buildOptions`.
- Under `auto`, `canUseTool` fires only when auto would ask. AskUserQuestion and ExitPlanMode always reach it. Bash (curl, `rm -rf` in /tmp), Edit, Write and Read outside the folder were auto-approved. Read-only Bash and `Agent` never reach it.
- Under `auto`, Bash and Edit reach `canUseTool` only through a `permissions.ask` rule, and then with no `suggestions` (no "Always allow" row).
- With `defaultMode: default` (folder settings or `permissionMode: 'default'`) they ask with suggestions.
- AskUserQuestion is a deferred tool: the model calls `ToolSearch select:AskUserQuestion` first, an extra round trip.

Source: live run S3-1 (CLI 2.1.330). No test pins the `auto` behaviour.

### `canUseTool` shapes

| Tool | `input` |
|---|---|
| AskUserQuestion | `{questions: [{question, header, options: [{label, description}], multiSelect}]}` |
| Bash | `{command, description}` |
| Edit | `{file_path, old_string, new_string, replace_all}` |
| Write | `{file_path, content}` |
| Read | `{file_path, offset, limit}` |
| ExitPlanMode | `{plan, planFilePath}`; the plan text is `input.plan` |

- `options`: `suggestions?`, `blockedPath?`, `decisionReason?`, `decisionReasonType?` (untyped), `serverPolicyAskOnly?` (untyped), `title?`, `displayName`, `description?`, `defaultToNo?`, `suppressAlwaysAllowRule?`, `toolUseID`, `agentID?`, `requestId`, `matchedAskRule?` `{source, toolName}`, `requiresUserInteraction` (untyped; AskUserQuestion and ExitPlanMode), `signal`.
- `suggestions` in default mode: Bash `[{type: 'addRules', rules: [{toolName: 'Bash', ruleContent: <command>}], behavior: 'allow', destination: 'localSettings'}]`; Edit and Write `[{type: 'setMode', mode: 'acceptEdits', destination: 'session'}]`; Read outside the folder `[{type: 'addRules', rules: [{toolName: 'Read', ruleContent: '//<dir>/**'}], behavior: 'allow', destination: 'session'}]`. A path under `/tmp` can come as two `addRules` entries, the path and its `/private` realpath.
- Answer a question with `{behavior: 'allow', updatedInput: {...input, answers: {"<question>": "<label>"}}}`; multi-select picks join with `, `; notes go in `annotations.notes`.
- Deny gives `tool_result is_error=true` with the message and lists the call in `result.permission_denials`.
- A subagent's stop or a tool cancel aborts the `canUseTool` `signal` without an answer; the card goes, and messages held behind it still go.

Code: `cards.ts`. Test: `cards.test.ts` (partly), `sessions.test.ts`. Source: live run S3-1, the SDK spike.

### Quirk: plan approval needs an explicit mode

- Symptom: after an approval the session may land in `default` mode.
- Cause: approving ExitPlanMode does not restore the mode before plan mode.
- Workaround: the allow result carries `updatedPermissions: [{type: 'setMode', mode: <mode before plan, else auto>, destination: 'session'}]`. A `system/status` with that `permissionMode` follows at once, with no `conversation_reset`.
- Code: `sdk.ts` `planApproval`, called by `cards.ts` `settle`. Test: `sdk.test.ts`. Source: typings, live run S3-1.

- A new session started with `permissionMode: 'plan'` reports `permissionMode: 'plan'` in `system/init`. Claude calls `EnterPlanMode` itself when asked (no card under `auto`).
- On resume the CLI answers a question a quit left open with a `[Tool call interrupted: …]` tool result.

### Changing the permission mode

The typed `Query.setPermissionMode(mode: PermissionMode): Promise<void>`, streaming input only. `PermissionMode` in SDK 0.3.330: `default`, `acceptEdits`, `plan`, `auto`, `dontAsk`, `bypassPermissions`. Settled by live run PM-1 where the typings leave it open.

- It resolves at once, also while a tool runs. A `system/status` with `status: null` and the new `permissionMode` follows at once. The running tool is not stopped: a `sleep 5` Bash went on to its normal result. The mode applies from Claude's next step; the next turn's `system/init` reports it.
- Between turns it works the same, several calls in a row each with their own `system/status`, and an idle process (no turn yet, no model call) takes it too.
- A resume with `permissionMode` starts in it (`system/init` says so).
- The CLI writes no `permission-mode` record for any of this: the mode reaches the transcript only on the next prompt's record, as its `permissionMode` field ([Claude Code transcripts](Claude%20Code%20transcripts.md#permission-mode)). So a mode changed and no prompt sent is the backend's to remember: `session.ts` carries the process's last mode to the next start.
- Code: `sdk.ts` `SessionProcess.setPermissionMode`, `MODES`, `modeSettingsOf`; `session.ts` `setMode`, `startMode`. Test: `sessions.test.ts` ("mode: …"), `takeover.test.ts` ("mode: a terminal holds it"), `sdk.test.ts`.

#### Quirk: bypass needs a launch flag

- Symptom: switching a running process to `bypassPermissions` throws.
- Cause: "Cannot set permission mode to bypassPermissions because the session was not launched with --dangerously-skip-permissions" unless the process started with `allowDangerouslySkipPermissions: true`; with it, the switch works.
- Workaround: `buildOptions` passes that option where the user's settings allow the bypass mode (`modeSettingsOf`: `skipDangerousModePermissionPrompt` and no `permissions.disableBypassPermissionsMode`, read with `resolveSettings` and `filterEscalatingDefaultMode`).
- Code: `sdk.ts` `buildOptions`, `modeSettingsOf`. Source: live run PM-1.

#### Live run PM-1

One scripted check, 2026-12-09 (SDK 0.3.330 with its bundled CLI; `app/backend/perf/permission-mode.mjs`; shapes only). Run A: a new session with no `permissionMode` (init: `auto`), `setPermissionMode('acceptEdits')` as soon as a Bash `tool_use` came, then between turns `plan`, `bypassPermissions` (threw, as above) and `default`, and a second prompt (init: `default`). Run B: A's session resumed with `permissionMode: 'acceptEdits'` (init: `acceptEdits`). Run C: an idle process with `allowDangerouslySkipPermissions: true`: `bypassPermissions`, then `auto`, each answered by a `system/status`. A's transcript held `user` records with `permissionMode` `auto`, `default`, `acceptEdits` (B's prompt) and one `mode: normal` record; no `permission-mode` record.

## Menu: commands and models

- `supportedCommands()` and `supportedModels()` need a running `query()`. For a folder with no running process, `sdk.ts` `probeMenu` starts one idle query whose prompt never yields: the process starts, answers the control calls and makes no model call. It took 5.6 s and gave 57 commands and 11 models. It runs SessionStart hooks. Timeout 30 s; closed once read. After a failed probe `menu.ts` waits 1 min before the next, doubled per failure in a row up to 30 min, so views don't re-run the hooks each time. A running process's menu calls time out after 10 s, then the probe or the cache answers. The SDK has no cancel for a control call: one that times out stays pending until the process answers or ends, so `menu.ts` keeps one read of a running process per folder in flight, and a view meanwhile waits for it. Quit aborts the reads waiting. The model lists go to `menu-cache.json` 1 s after the last change, off the event loop (a temp file, then rename), and at once at quit. Code: `sdk.ts` `probeMenu`, `readMenu`, `PROBE_TIMEOUT_MS`; `menu.ts` `RETRY_MS`, `PROCESS_TIMEOUT_MS`. Test: `menu.test.ts`.
- `commands_changed` replaces the commands, not the models. Code: `menu.ts`.

### Quirk: command descriptions come HTML-escaped

- Symptom: descriptions read `&lt;file&gt;`.
- Cause: the SDK returns descriptions and argument hints escaped (`&lt;`, `&amp;`, `&quot;`, `&#39;`).
- Workaround: `unescapeHtml` on descriptions and argument hints.
- Code: `sdk.ts` `unescapeHtml`. Test: `menu.test.ts`. Source: a capture of the live list (a spike script).

### Quirk: the list holds commands a session can't run

- Symptom: the menu would offer rows that do nothing.
- Cause: names starting `__` are internal (`__remote-workflow`); `workflow-launch-exec` appears in the list but runs server-side only, so it does nothing in a session Plumie drives. Whether the live list still carries `workflow-launch-exec` is `unverified` (seen in the capture; check `supportedCommands()` of an idle probe).
- Workaround: `toCommands` drops both, so the page's menu never has them.
- Code: `sdk.ts` `toCommands`. Test: `menu.test.ts`.

### Command and model list shapes

- One name can appear twice; the `builtin` row wins, as `/name` runs that one.
- Description suffixes: skills end with `(user)`, plugin skills start with `(<plugin-name>)`, workflows end with `(dynamic workflow)`, a removed built-in reads `(removed)`.
- Models: effort lists differ per model (one has none, some lack `xhigh`). `default` carries its own description naming the current default. Two models have `(Default)` in the display name. `resolvedModel` lets a transcript's full model id match an alias row.
- Model ids on Skyhost are routing-profile ids: a region prefix (`north.anthropic.`), an optional date and an optional `-v1:0`. `modelLabel` in `format.js` strips them (tested in `app/web/test/format.test.js`).

Source: a capture by a spike script (`prototype/menu.js` keeps its shape with invented user skills), live run S5-3.

## Live messages

| Message | Meaning | Code |
|---|---|---|
| `system/init` | turn start; `session_id`, `capabilities` | `session.ts` `onMessage` |
| `system/session_state_changed` | `running`, `requires_action`, `idle` (flag needed) | `session.ts` `onMessage` |
| `system/status` | `permissionMode` after an approval; `status: 'compacting' \| 'requesting' \| null` | `session.ts` `onMessage`, `status.ts` |
| `system/compact_boundary` | compaction done | `status.ts` |
| `system/api_retry` | a request the CLI retries: `attempt`, `max_retries`, `retry_delay_ms`, `error_status: number \| null`, `error` (`SDKAssistantMessageError`), optional `no_response`; no sentence (see "Retried requests") | `status.ts` |
| `system/task_started` | `task_id`, `tool_use_id`, `task_type` (`local_bash`, `local_agent`), `is_backgrounded`, `parent_task_id`, `owned_by_subagent`, `run_id` | `session.ts` `onMessage` |
| `system/task_updated` | a task's status changed | |
| `system/task_notification` | a task ended: `status`, `tool_use_id`, `summary`, `output_file`, `usage` | `session.ts` `onMessage` |
| `system/background_tasks_changed` | the list of background tasks | `session.ts` `onMessage` |
| `system/conversation_reset` | a new session id (`/clear`, plan exit) | `session.ts` `onMessage` |
| `tool_progress` | `{tool_use_id, tool_name, elapsed_time_seconds}` of a running tool, no output | `publisher.ts` `toolProgress` |
| `stream_event` | partial text; `message_start` id equals the assistant `message.id` | `session.ts` `StreamPreview` |
| `assistant`, `user` | `SDKAssistantMessage` (`message.content` with `tool_use` blocks: `id`, `name`), `SDKUserMessage` (`tool_result` blocks: `tool_use_id`), a subagent's too (`parent_tool_use_id`); read only for a Bash call's start and end, which make the detached scan look at once; the transcript carries the content | `session.ts` `noteBash` |
| `result` | turn end: `subtype`, `terminal_reason`, `permission_denials`, `user_message_uuids`, `queued_turn_count`, `origin` | `status.ts` |

- Subagent messages carry `parent_tool_use_id` and `agent_id`. Subagent text isn't streamed unless `forwardSubagentText` is set.
- A fork's `system/init` and a `conversation_reset` both change the session's id (`sessions.ts` `rekey`).
- A running foreground Bash's output: none in any SDK message. The CLI writes it to a file found by `task_started`'s task id, which Plumie reads ([Claude Code transcripts](Claude%20Code%20transcripts.md#quirk-a-foreground-bashs-output-is-named-nowhere)). The typings' `get_task_output` control request would give its last 8 KiB, but `Query` has no method for it.

### Quirk: `tool_progress` has only the elapsed time

- Symptom: a running step can show how long it has run, but not what it printed.
- Cause: `tool_progress` (sdk.d.ts `SDKToolProgressMessage`) carries elapsed seconds and no output. A 5 s and a 10 s foreground Bash got none at all (2026-12-08, CLI 2.1.330). When the first one comes for a foreground Bash, and whether subagent tools get them, is `unverified` (check: one scripted run with a 30 s Bash in the main thread and in a subagent, recording message types and times).
- Workaround: a tool's start is now minus the elapsed seconds, kept once per tool; the step says "Output shows when it finishes" unless its output file is found.
- Code: `publisher.ts` `toolProgress`; page `log-steps.js` `stepHTML` (the running step's line).

### `backgroundTasks()` and the 2 s gap

Moving a running step to the background depends on two facts of the stream: when its task is known, and what the call answers.

#### Quirk: `task_started` comes late, and only to its own process

- Symptom: "Send to background" can't move a foreground Bash for its first seconds; a session another process drives never gets a task id.
- Cause: a foreground Bash gets `task_started` (`is_backgrounded: false`) about 2 s after it starts (4 to 4.6 s in one run); a foreground Agent at once. `task_started` reaches only the process that runs the task.
- Workaround: "send to background" waits for `task_started` before it calls `backgroundTasks`; a session Plumie doesn't drive shows its foreground Bash's output when it finishes.
- Code: `transcript-tools.ts` `refresh` (`fg`); `controls.ts` `nowRoute`. Test: page check `background`. Source: background live run, live run PR-2 (CLI 2.1.330).

#### Quirk: `backgroundTasks()` with no id says yes to everything

- Symptom: `backgroundTasks()` returns `true` and nothing moves.
- Cause: with no id it "backgrounds all foreground tasks (Ctrl+B semantics)" and returns `true` whether or not anything moved: before `task_started`, and while a permission waits. With a tool use id it returns `false` when it matched nothing.
- Workaround: Plumie calls it with the step's `tool_use` id once its `task_started` came, and reads `false` as nothing moved.
- After a move: `background_tasks_changed` (one entry), `task_updated`, then the tool's result with `backgroundTaskId` and `backgroundedByUser` (Bash) or `agentId, canContinueAgent, isAsync, outputFile, status, …` (Agent). At the end: `task_updated`, `task_notification`, `background_tasks_changed` with no entries.
- Code: `sdk.ts` `SessionProcess.backgroundTasks`; `controls.ts` `nowRoute`. Source: live runs PR-1, PR-2.

### Task notifications

- `stopTask(taskId)` emits `system/task_notification` with `status: 'stopped'` and the task's `tool_use_id` at once, also between turns.
- The JSONL gets its `<status>killed</status>` notification only when a turn runs next. A task ended between turns is kept in memory only; the JSONL's notification or the process-end mark covers a restart.
- A resumed process emits `stopped` notifications for the shells the previous process left behind.
- `stopTask` with a subagent shell's `task_started` id stopped it (2 then 0 processes by `pgrep`). Monitors were not run.
- Plumie calls `stopTask` from Esc, Esc in a background shell's or monitor's shell view, with the task id the transcript or `task_started` gave (`sdk.ts` `SessionProcess.stopTask`, `session.ts` `stopTask`); the `task_notification` that follows ends it.

Code: `session.ts` `onMessage` (`task_notification`). Source: live runs S4 and M1-final.

### Messaging a running subagent

The client has no direct route to a subagent; the main agent's `SendMessage` is the only one that works.

- Documented surface: `SDKUserMessage.parent_tool_use_id` is documented only on output ("non-null when the message was produced inside a subagent"). The `priority` docs cover only when main reads a message. No `Query` method or control request addresses a subagent. The CLI docs say "Claude uses the `SendMessage` tool with the agent's ID or name as the `to` field". Typing into a subagent's transcript is an interactive-terminal feature ("With a fork's or subagent's transcript open, follow-up messages … go to that agent"), with no SDK counterpart.
- `parent_tool_use_id` set to the running Agent call's `tool_use` id, with the default priority, foreground or background: it doesn't work. The message goes to main: it appears in main's JSONL as `queue-operation` plus a `user` record, and main answers it. The subagent's sidechain never holds it, and its report says it heard nothing. There's no error or system message.
- The same with `priority: 'now'` and `origin: {kind: 'human'}`: on a background subagent, the same as above. On a foreground subagent, it stops the subagent (its `task_notification` comes with `status: 'stopped'`), main's turn ends with `result/success` and no reply, all within 0.1 s, in three runs. In the one run that kept reading, the stream ended there too.
- `SendMessage` through main: it works on a running background subagent. The user sends main a message asking it to `SendMessage` with `to` = the subagent's id (`task_started.task_id`). The call returns `{success, message, pin}`, the text arrives in the subagent's sidechain as an `attachment` record mid-run, and the subagent repeats it in its report. It costs one main turn, and main sees the text.

Source: live run SM-1 (2026-11-25; five routes, shapes only; SDK 0.3.330 with its bundled CLI, `claude --version` 2.1.326). No code depends on this.

## Sending queued messages now

f, f sends every queued message at once, like the CLI's Ctrl+Enter. `controls.ts` `nowRoute` picks the route below, `sendNow` runs it.

### Documented surface

- CLI, [When Claude Code sends what you queued](https://code.claude.com/docs/en/interactive-mode#when-claude-code-sends-what-you-queued): "Your queued messages go out right away, with your draft queued behind them if you had typed one." What happens to the turn then depends on what Claude is doing:
  - "Running shell commands, subagents, or other work that can move to the background: that work moves to the background and keeps running, and Claude reads your messages in the same turn"
  - "Only writing a response, or running something that can't move to the background: Claude Code interrupts the turn and sends your messages next."
  - "If you queued a `!` shell command ahead of your messages, the key interrupts the turn."
- SDK, [`SDKUserMessage`](https://code.claude.com/docs/en/agent-sdk/typescript#sdkusermessage), `priority`:
  - "`'next'`, or no `priority` field: Claude reads the message in the same turn, as soon as the tool calls it is running finish. If the turn ends first, the message starts the next turn."
  - "`'later'`: Claude Code holds the message until the turn ends and sends it as a new turn."
  - "`'now'` with `origin: { kind: "human" }`: on Claude Code v2.1.286 or later, work that can continue in the background moves there, and Claude reads the message in the same turn. … When Claude is only writing a response, or the work it is running can't move, Claude Code interrupts the turn instead and Claude reads the message next."
  - "`'now'` without that origin: Claude Code interrupts the turn and Claude reads the message next."
- The docs say nothing about messages already queued when a `'now'` message arrives, and no public `Query` method changes the priority of a pushed message or drops one. `cancel_async_message` exists only as a wire request type in sdk.d.ts.

### Live run PR-1

The main agent ran a foreground `sleep 20` (or wrote a long reply, or ran a foreground subagent that runs `sleep 20`). Pushes came 5 s after the Bash `tool_use`, or 1.5 s after the first text delta. One fresh session per phase.

| Phase | What happened |
|---|---|
| Default priority | Waited for the sleep. The message folded into the same turn at the tool boundary (`attachment` record, `queue-operation:remove`); its uuid is on that turn's `result`. |
| `'next'` | The same as the default. |
| `'later'` | The turn ended with `DONE`, then the message ran as its own turn (`queue-operation:dequeue`, `user` record). |
| `'now'` + human, Bash | Within 0.1 s: `background_tasks_changed` (1 task), then the Bash `tool_result` with `backgroundTaskId` and `backgroundedToDeliverMessage`. Claude read the message in the same turn (`result/success`, `completed`). When the sleep finished, a `task_notification` started a turn (`result.origin.kind` `task-notification`). |
| `'now'` without origin, Bash | No faster than the default: the sleep ran to its end. Then the turn ended (`result/success`, `terminal_reason` `aborted_tools`) and the message ran as a new turn. |
| `'now'` + human, text reply | The reply stopped at once: its partial `assistant` message came, then `result/success` with `aborted_streaming`, then a new turn with the message (`result.origin.kind` `human`). |
| Two at default, then one `'now'` + human | The sleep moved to the background and the turn ended with `aborted_tools`. The `'now'` message ran first as its own turn, then the two earlier messages ran together as the next turn. The order was 3, 1, 2. A later `'now'` overtakes the queue and does not take the earlier messages with it. |
| Two at default, then `interrupt({cancelQueued: true})`, then the two texts again as one `'now'` + human message | The receipt was `{still_queued: [], cancelled: [both uuids]}`. The interrupt killed the foreground sleep (`task_notification` `stopped`, an error `tool_result`, `result/error_during_execution`, `aborted_tools`). The re-pushed message then ran as a new turn with both texts in order. The state was sane, but the running work was lost. |
| Two at default, then `backgroundTasks()` (returned `true`), then a third at default | The Bash `tool_result` came 0.4 s later with `backgroundTaskId` and `backgroundedByUser`. All three folded into the same turn, in order, and the sleep kept running. |
| Long reply, two at default, then a plain `interrupt()`, then a third | The receipt listed both under `still_queued`. The turn ended `result/error_during_execution`, `aborted_streaming`. The two ran next as one turn, in order, then the third as its own turn. |
| Foreground subagent, `'now'` + human (`parent_tool_use_id: null`) | Only the subagent moved to the background (`background_tasks_changed` with 1 task). The Agent `tool_result` came with `isAsync, status, agentId, …`, main read the message in the same turn, and the subagent's own sleep ran on. Its report came later as its own turn (`result.origin.kind` `peer`). |
| Foreground subagent, two at default, then `backgroundTasks()` | The subagent and its own foreground sleep both moved (`background_tasks_changed` with 2 tasks). Both messages folded into main's turn in order. The subagent got its sleep's `tool_result` early and went on to other tool calls, so its work changed course. |

No message was lost and no stream ended, in any phase. The losses were the running sleep after `interrupt({cancelQueued: true})`, and the subagent's sleep that `backgroundTasks()` moved. Source: live run PR-1, 2026-11-25 (eleven phases, shapes and timings only; SDK 0.3.330 with its bundled CLI, `claude --version` 2.1.326).

### Live run PR-2: `backgroundTasks(toolUseId)`, a pending permission, bash mode's context

The same script with five more phases, one fresh session each, the same setup (pushes 5 s after the Bash `tool_use`).

| Phase | What happened |
|---|---|
| Foreground Bash, two at default, `backgroundTasks('toolu_…')` with an id no tool has, then with the Bash's id, then a third at default | The wrong id returned `false` and moved nothing. The Bash's id returned `true`: `background_tasks_changed` (1 task), then the Bash `tool_result` with `backgroundTaskId` and `backgroundedByUser` 0.7 s later. All three messages folded into the same turn, in order (one `status` listing the three uuids, three `queued_command` attachments in order). The sleep ran on; its `task_notification` started a turn later. |
| Foreground subagent running its own foreground sleep, two at default, `backgroundTasks(<Agent tool_use id>)` | `true`; `background_tasks_changed` with 1 task: only the subagent moved. The Agent `tool_result` came at once (`isAsync, status, agentId, …`), both messages folded into main's turn in order, and the subagent's own sleep ran to its end before its next step: unlike `backgroundTasks()` with no id, its work did not change course. |
| Foreground Bash, one at default 0.3 s after the `tool_use`, then `backgroundTasks(id)` before `task_started` and again after it | Before `task_started` (4 to 4.6 s after the `tool_use` in this run): `false`, nothing moved. After it: `true`, and the message folded into the same turn. |
| A Bash waiting on `canUseTool` (`permissionMode: 'default'`, `settingSources: []`, a command that writes), one at default, then `backgroundTasks(id)` and `backgroundTasks()` | With the id: `false`. With none: `true`, but nothing moved. Once allowed, the Bash ran in the foreground to its end, and the message folded in after its `tool_result`. A pending permission blocks the route: nothing can move until it is answered. |
| Foreground Bash, two `shouldQuery: false` context messages (bash mode's), two at default, `backgroundTasks(id)` | `true`; the Bash moved and all four folded into the same turn, in order (the `status` listed the context uuids first). Bash mode's context doesn't change the route. |

No message was lost or reordered, and no stream ended. `sleep` alone didn't reach `canUseTool` even in `default` mode (a read-only command needs no permission), hence the writing command in the permission phase. Source: live run PR-2, 2026-11-25 (SDK 0.3.330 with its bundled CLI; shapes and timings only).

### What f, f does

Leave the queued messages in the CLI's queue and change the turn so the queue drains now. `'now'` is never pushed while anything is queued, because it overtakes the queue; the queue is never cancelled and re-pushed as `'now'`, because the interrupt kills the running tool; and `'now'` with `parent_tool_use_id` is never used, because it stops a foreground subagent.

| Situation | Route |
|---|---|
| A card waits (Plumie holds messages behind it, so the CLI's queue is empty anyway) | Nothing: the card comes first. The page doesn't offer f; the backend refuses with a toast. |
| Nothing queued, a draft | The draft with `priority: 'now'` and `origin: {kind: 'human'}`: the CLI applies its own rule. |
| Messages queued, main-thread foreground Bash or Agent steps with their `task_started` | `backgroundTasks(id)` for each, with the step's `tool_use` id so a foreground subagent's own shells stay where they are, then the draft at the default priority. Everything folds into the same turn in order. |
| The same, but a step's `task_started` hasn't come (the 2 s gap) | Wait for it, up to 8 s, then the above. Still not there: nothing changes, a toast. |
| Messages queued, Claude writing or running a tool that can't move | The plain `interrupt()`, without `cancelQueued`, then the draft at the default priority. The queued messages run next as one turn, in order, and the draft after them. The aborted result is not a Stop (`status.ts` `hurried`), and nothing goes back to the box. |
| A `!` command running | No change: it runs in Plumie, outside the turn; its context goes when it ends, and PR-2 shows that context doesn't change the route. |

Not checked: WebFetch and WebSearch, which `'now'` detaches (`{detachedToolCall: true}`) but `backgroundTasks()` may not move. Plumie doesn't count them as movable, so with a queue they take the interrupt route.

Code: `controls.ts` `nowRoute`, `sendNow`; `sdk.ts` `SessionProcess.push` (`now`), `interruptKeepingQueue`, `backgroundTasks(toolUseId)`; `transcript-background.ts` `foreground`. Test: `send-now.test.ts`.

## Plumie's tools for agents

Plumie gives the sessions it runs its own tools, through one in-process MCP server. `agent-tools.ts` defines and runs them, `own-tools.ts` holds their names and their card and step words; `sdk.ts` `toolServer` builds the server with the SDK's `createSdkMcpServer` and `tool()`, and `buildOptions` passes it as `mcpServers: {plumie: …}` (the identity's `mcpServer`), a fresh one for each process. The writer's call keeps `mcpServers: {}` and `strictMcpConfig`; the menu probe gets none. A tool's full name is `mcp__plumie__<tool>`; transcripts written under the predecessor's name hold `mcp__synopia__<tool>`, read as Plumie's own ([Claude Code transcripts](Claude%20Code%20transcripts.md#quirk-transcripts-hold-the-predecessors-names)).

### Documented surface

- [Give Claude custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools): `tool(name, description, zodShape, handler, {annotations})` in `createSdkMcpServer({name, version, tools})`, passed in `mcpServers`; the handler returns `{content: [{type: 'text', text}], isError?}`. TypeScript schemas are Zod (a peer dependency; `zod` is in `package.json`).
- The name is `mcp__<server key>__<tool>` ([MCP, tool naming](https://code.claude.com/docs/en/agent-sdk/mcp#tool-naming-convention)).
- `permission_policy: 'always_ask'` on the config's `tools` list (SDK 0.3.301+, CLI 2.1.301+) makes each call reach `canUseTool` even where an allow rule or `allowedTools` covers it. In `auto` mode the classifier may still approve a call unless the tool sets `destructiveHint: true`; for `always_ask` calls an unset hint counts as false ([TypeScript reference, permission modes that can approve an always_ask call](https://code.claude.com/docs/en/agent-sdk/typescript#permission-modes-that-can-approve-an-always_ask-call)).
- `alwaysLoad: true` on the server keeps its tools out of tool search, at full schema from the first turn.
- The docs name no streaming-input requirement for in-process servers; Plumie's prompt is an AsyncIterable anyway.
- `Options.title`: "Custom title for a new session"; a resumed session keeps its stored title.

### Quirk: own tools get no "Always allow" from the CLI

- Symptom: a card for one of Plumie's own tools would have no "Always allow" row.
- Cause: with `always_ask`, `canUseTool` gets an empty `suggestions` for the call; and under `auto` the classifier approves a call with no `destructiveHint`, so the card would not come at all.
- Workaround: every tool is `always_ask` with `destructiveHint: true` (`sdk.ts` `toolServer`), so each call reaches the card under `auto` too. Plumie makes the "Always allow" row itself: an `addRules` session suggestion for the tool's name, stored in `state.json` `rules` as a card's rule is, and a later call it covers is allowed without a card (`cards.ts` `park`). The CLI's own copy of the rule changes nothing, as `always_ask` overrides it. It goes when the session closes.
- Code: `sdk.ts` `toolServer`; `cards.ts` `park`. Test: `agent-tools.test.ts`, `cards.test.ts`. Source: live run TL-1.

### Live run TL-1

One scripted check, 2026-11-25 (SDK 0.3.330 with its bundled CLI, `claude --version` 2.1.326; the user's `defaultMode: auto`; shapes only; two throwaway sessions).

| Phase | What happened |
|---|---|
| Server, no policy, `destructiveHint: true`, `alwaysLoad` | `system/init` lists the tool (`mcp__<key>__start_session`) in `tools` and `{name: <key>, status: 'connected'}` in `mcp_servers`. Four calls ran; `canUseTool` was never called: auto mode's classifier approved every one. |
| `always_ask` policy and `destructiveHint: true` | `canUseTool` was called for every call, also after an allow that passed `updatedPermissions`. `toolName` is the full name; `input` `{prompt, title}`; `suggestions` is empty (no "Always allow" from the CLI), `decisionReasonType: 'rule'`, `displayName: 'Start Session'`, no `title` or `description`; option keys `agentID, blockedPath, decisionReason, decisionReasonType, defaultToNo, description, displayName, mcpServer, requestId, serverPolicyAskOnly, suggestions, suppressAlwaysAllowRule, title, toolUseID`. A deny gave an `is_error` result and the call in `result.permission_denials`. |
| Resumed (`resume` of the first session, a new server) | The tool was listed and ran the same. |
| The writer's options, in the same process | `result/success`, no MCP server and no `mcp__` tool in `system/init`, no new project folder. |
| `Options.title` on a new session | The JSONL got one `custom-title` record (`{type, customTitle, sessionId}`) with the title. |

Transcript records:
- `tool_use`: an `assistant` record whose block is `{type: 'tool_use', id, name: 'mcp__<key>__start_session', input: {prompt, title}}`.
- `tool_result` of a call that ran: a `user` record, block `{type: 'tool_result', content: [{type: 'text', text}]}`, `toolUseResult` the same array; record keys besides the usual: `mcpCallNotReadOnly`, `permissionDecision`, `promptId`, `serverClassifierContext` (not always), `sourceToolAssistantUUID`.
- A handler's `isError: true` and a denial: `is_error: true`, `content` and `toolUseResult` a plain string; a denial adds `toolDenialKind` and `holdsPersonsWords`.

### Live run TL-2

One scripted check, 2026-11-27 (SDK 0.3.330 with its bundled CLI; the user's `defaultMode: auto`; `persistSession: false`, so no session was saved; shapes only). A server `probe` with one tool, `always_ask` and `destructiveHint: true`, its input `{op: z.enum(['open', 'update', 'close', 'list']), text?: string, id?: string}`; the main conversation called it, then a general-purpose subagent called it; `canUseTool` answered `{behavior: 'allow', updatedInput: input}` at once.

| Question | What happened |
|---|---|
| Does a subagent's call reach `canUseTool`, and with what? | Both calls reached it, one each. Both `options` have the same keys (`agentID, blockedPath, decisionReason, decisionReasonType, defaultToNo, description, displayName, mcpServer, requestId, serverPolicyAskOnly, signal, suggestions, suppressAlwaysAllowRule, title, toolUseID`); `agentID` is `undefined` for the main conversation's call and a string for the subagent's. The subagent's `tool_use` came in an `assistant` message with a `parent_tool_use_id`. |
| Does an immediate allow run the tool with no further prompt? | Yes: the handler ran once per call, right after the allow; no second `canUseTool` call, `result/success`, no `permission_denials`. |
| Does the enum reach the handler typed? | Yes: `args.op` a string of the enum, the optional fields present only when given (`{op, text}`, then `{op}`). |

So a subagent's call is told by `options.agentID !== undefined`. No tool of Plumie's uses this yet.

### What Plumie does with it

- The transcript names the new session through the result's text (`own-tools.ts` `startedText`, `startedFrom`); a refused call's string content has no id.
- `wake_session`: input `{session_id}`, the full Claude Code session id of a chat open in Plumie. It starts that chat's process with no message ("Reachable by other sessions") and answers `Woke session <id> “<name>”. Other sessions reach it as “<name>” now; no message was sent to it.`, or `Session <id> “<name>” is already running. Other sessions reach it as “<name>”.`; `<name>` is what ListAgents lists it by. Refused (`isError`): not an id, an id no open chat has, a closed chat, a chat a terminal holds, a folder that is gone.
- Code: `agent-tools.ts`, `own-tools.ts`, `sdk.ts` `toolServer`, `buildOptions`; `cards.ts` `park`; `step-display.ts` `toolLine`. Test: `agent-tools.test.ts`, `scripted-sdk.test.ts`.

## MCP servers: status, sign-in

`/mcp` is the CLI's interactive screen; a CLI the SDK drives takes the prompt and answers nothing. Plumie's `/mcp` is a panel instead, over the documented control calls and the CLI's `claude mcp login|logout` ([Claude Code terminals](Claude%20Code%20terminals.md#claude-mcp-login-and-logout)).

### Documented surface

- `Query.mcpServerStatus(): McpServerStatus[]`: `name`, `status` (`connected | failed | needs-auth | pending | disabled`), `serverInfo?`, `error?` (when failed), `config?` (`McpServerStatusConfig`: the process-transport configs with `type` `stdio` (optional) `| sse | http | sdk`, or `{type: 'claudeai-proxy', url, id}`), `scope?` ("project, user, local, claudeai, managed"), `source?` (`sdk | plugin |` a config scope, an open set), `tools?`.
- `reconnectMcpServer(name)` and `toggleMcpServer(name, enabled)`: "Throws on failure".
- Nothing in the typings says whether a server uses OAuth. Plumie offers Sign in for the kinds `claude mcp login` names: `http`, `sse`, `claudeai-proxy`.
- `Options.onElicitation`: a `url` mode request carries `url` and `elicitationId`; without the callback "elicitation requests that aren't handled by hooks will be declined automatically". `system/elicitation_complete` names the server and the id.
- A folder's `.mcp.json` servers load without an approval step in SDK sessions (the docs, read 2026-12-03); Plumie writes no setting for them.

### Live run MC-1

One scripted check, 2026-11-25 (SDK 0.3.330 with its bundled CLI, `claude --version` 2.1.330; one model turn; a throwaway OAuth MCP server on 127.0.0.1 outside the repo; shapes only).

| Phase | What happened |
|---|---|
| The user's own config, read only (an idle query in a scratch folder) | `mcpServerStatus()` gave `[]` at once and 8 s later: that machine had no CLI-configured MCP server (`claude mcp list`: none). |
| `claude mcp add` / `add-json` of a 127.0.0.1 test server (temp `CLAUDE_CONFIG_DIR`) | refused by the machine's managed policy: `Cannot add MCP server "<name>": not allowed by enterprise policy`, exit 1. A project `.mcp.json` with it is not listed (`get`: "No MCP server named"). |
| `Options.mcpServers` with `http`, `sse` and `stdio` servers | under the same policy none is listed by `mcpServerStatus()` and each control call throws `Server not found: <name>`: the policy drops them silently. |
| An in-process server (`createSdkMcpServer`) | entry keys: `name, scope, serverInfo {name, version}, source, status, tools [{name, annotations}], transport` (`transport` is not in the typings); `status: connected, scope: dynamic, source: sdk`, no `config`. `toggleMcpServer(false)` gave `disabled`, `true` `connected` again. Unknown names throw `Server not found: <name>`. |
| An in-process server's tool returns a text with a sign-in URL (one model turn) | the result is a `tool_result` with `content: [{type: 'text', text}]`, `toolUseResult` the same array, in the stream and the JSONL: the URL is plain text. |
| The same server asks a URL-mode elicitation (`server.elicitInput({mode: 'url', …})`), with and without `onElicitation` | `onElicitation` was never called; the server got "Client does not support url elicitation." in both runs. |

Unverified, as nothing could be signed in to in that run (the policy refused every test server):
- whether `mcpServerStatus()` of a CLI-dialed HTTP server reads `needs-auth` before a sign-in, and its `config` and `scope` values;
- whether `reconnectMcpServer(name)` after `claude mcp login <name>` connects the running session with no restart, and whether a running session's status changes after `claude mcp logout` without a reconnect. Plumie reconnects after both;
- whether a CLI-dialed server's URL elicitation reaches `onElicitation`. Plumie passes no `onElicitation`, so such a request is declined; a portal's sign-in link that comes back as a tool's text shows as a link;
- whether `toggleMcpServer` on an idle probe lasts to the session's next process.

Check them on a machine with an OAuth MCP server: sign in, read `mcpServerStatus()` before and after, reconnect, sign out.

### Quirk: the first status after `query()` can be empty

- Symptom: the panel would say there are no servers while they are still connecting.
- Cause: the first `mcpServerStatus()` right after `query()` gave `[]` for an in-process server; the next one, at once, gave the server. A server can also read `pending` for a while.
- Workaround: a fresh source's empty answer and a `pending` server are read again every 0.5 s, 20 times at most.
- Code: `mcp.ts` (the re-read). Test: `mcp.test.ts`. Source: live run MC-1.

### Quirk: some servers can't be reconnected

- Symptom: Reconnect throws.
- Cause: `reconnectMcpServer` on an in-process (`sdk`) server throws "SDK servers should be handled in print.ts"; on a disabled one it throws "… is disabled — enable it (mcp_toggle) before reconnecting".
- Workaround: no Reconnect on an `sdk` server or a disabled one; Enable/Disable on all.
- Code: `mcp.ts`. Test: `mcp.test.ts`, `scripted-sdk.test.ts`. Source: live run MC-1.

### What Plumie does with it

- `mcp.ts` reads the status of the session's process (`SessionProcess.mcpControl`), or of an idle probe in the session's folder while no process runs (`sdk.ts` `mcpProbe`). One probe per folder, shared by the panels of every session there; it closes 3 min after a panel last asked, or when the last panel using it goes (NFR-10).
- Sign in runs `claude mcp login` under a pseudo-terminal ([Claude Code terminals](Claude%20Code%20terminals.md#quirk-claude-mcp-login-needs-a-terminal)). While it waits the row reads "Waiting for the browser…" and has one action, Cancel, which kills the run; a cancelled sign-in shows no error and doesn't reconnect.
- Sign in and Sign out reconnect the server afterwards; a failed reconnect after a sign-in is its own sentence. Error sentences carry no URL.
- `claude mcp login` and `logout` run through `child.ts` ([macOS](macOS.md#child-commands)): a spawn that fails settles with its reason, and Cancel or the timeout send SIGTERM, then SIGKILL.
- Code: `mcp.ts`, `sdk.ts` `mcpControlOf`, `mcpProbe`, `bundledCli`. Test: `mcp.test.ts`, `scripted-sdk.test.ts`.

## Sessions: list, resume, fork

- `listSessions()` gives `sessionId`, `cwd` (the realpath), `summary`, `customTitle`, `firstPrompt`, `gitBranch`, `lastModified`, `fileSize`. It honours `CLAUDE_CONFIG_DIR` (page checks rely on it). It took 87 ms over one machine's sessions. Code: `sdk.ts` `realSdk.listSessions`, `sessions.ts` `listRecent`. Source: live run S2-1.
- Map sessions with `listSessions().cwd`; don't build project paths ([Claude Code transcripts](Claude%20Code%20transcripts.md#quirk-the-project-folders-name-is-the-clis)).
- `options.resume=<id>` appends to the same file with the same id. `forkSession: true` gives a new id in the current cwd's project folder.
- Resume and fork re-send the whole history: one fork of a large session cost $0.25. `unverified` as a general cost model (one spike run).
- A CLI can resume an SDK-made session and the other way round (CLI 2.1.323 read a 2.1.330 transcript).
- `renameSession()` only appends a `custom-title` to the file: a process that holds the session keeps its old name until it is resumed again. Only the process's hooks see the old name (`session_title`); `claude --resume` and `listSessions()` read the file, so Plumie renames with `renameSession` alone, at once. Details and source: [Claude Code transcripts](Claude%20Code%20transcripts.md#a-sessions-name).

### Quirk: `sessionId` can't name a plain resume

- Symptom: a query with both `sessionId` and `resume` fails.
- Cause: the typings: "Use a specific session ID … Cannot be used with `continue` or `resume` unless `forkSession` is also set".
- Workaround: `buildOptions` sets `sessionId` (a fresh UUID) for a new session or a fork only, and leaves it unset on a plain resume. The scripted SDK takes it too.
- Code: `sdk.ts` `buildOptions`. Test: `sessions.test.ts`. Source: typings.

### Resume and fork in another folder

Settled by one scripted check (`app/backend/perf/fork-cwd.mjs`, 2026-11-25, SDK 0.3.330, one model call): a session made in folder A, then A deleted, then two queries with `cwd` B that send only a `shouldQuery: false` message.

| Query | `system/init` | Where the new records go | `listSessions()` |
|---|---|---|---|
| `resume: <id>` | the same id, `cwd` B | appended to the old file in A's project folder | the session under A, `cwd` A |
| `resume: <id>, forkSession: true` | a new id, `cwd` B | a new file in B's project folder, with the whole history | the fork under B, `cwd` B |

- Both work with A gone; neither errors, and neither makes a model call (the turn's `result` is `success` with no assistant message).
- The typings' `forkSession()` function copies a transcript within a project folder (`dir`), so it can't move a session to another folder; Plumie doesn't use it.

#### Quirk: a resume in another folder keeps the old one

- Symptom: a session resumed in a new folder still names the old (or gone) folder in `listSessions()` and its file.
- Cause: `resume` with another `cwd` keeps the session id and appends to the old file; only `resume` plus `forkSession` plus the new `cwd` makes a new id in the new folder.
- Workaround: Plumie continues a gone-folder session as a fork: `sdk.ts` `buildOptions` sets `forkSession` with `resume` and the new `cwd`, and `session.ts` `continueIn` sends the one context line ([Claude Code transcripts](Claude%20Code%20transcripts.md#plumies-own-context-lines)). The fork's `system/init` brings the new id.
- Code: `sdk.ts` `buildOptions`, `session.ts` `continueIn`, `sessions.ts` `continueSession`. Test: `sessions.test.ts` (continue), `scripted-sdk.test.ts` (fork).

### No /cd through the SDK

- Symptom: `/cd <folder>` sent into a session does nothing.
- Cause: the interactive CLI 2.1.345 has a built-in `/cd`, "Move this session to a new working directory", but through the SDK `cd` is in neither `supportedCommands()` (72 rows either way) nor `system/init` `slash_commands`, and a prompt `/cd <folder>` ends at once with no model call: one `assistant` text "/cd isn't available in this environment.", then `result` `success`, `num_turns` 0, cost 0. `system/init` keeps the first `cwd`. Source: one scripted check (2026-12-17; SDK 0.3.330; once with its bundled CLI 2.1.330 and once with `pathToClaudeCodeExecutable` set to an installed CLI 2.1.345; a throwaway folder under `/tmp`, `persistSession: false`; shapes only).
- Workaround: Change folder never sends `/cd` to Claude. A chat with messages goes on in the new folder as a fork, as a chat whose folder is gone does: `session.ts` `moveTo` ends a process idle between turns, and at its exit `continueIn` starts the fork in the new folder with a context line saying the user moved it there. If a later CLI lists `cd` in `supportedCommands()`, check whether it keeps the session id before using it.
- Code: `session.ts` `moveTo`, `moveRefusal`; `sessions.ts` `continueSession`; page `folder-list.js` `changeFolder`. Test: `sessions.test.ts` "a folder that is still there moves"; page checks `chats`, `menu`, `mcp`.

## The writer's isolated call

Titles and the Now line come from a one-turn query that can't act and writes nothing:
`maxTurns: 1`, `tools: []`, `mcpServers: {}`, `strictMcpConfig: true`, `permissionMode: 'dontAsk'`, `settings: {disableAllHooks: true}`, `verbatimPrompts: true`, `persistSession: false`, cwd `<state>/writer`.
- `persistSession: false` and the private cwd keep the call out of `~/.claude/projects`.
- Each call starts a whole CLI process (about 300 MB, and the SessionStart hooks), so the writer runs one call at a time.
- Whether `disableAllHooks` in flag settings is honoured for managed hooks is `unverified`; `includeHookEvents: true` logs any hook that still runs (`writer.done hooks=`).
- A result other than `success`, or a `success` with `is_error`, is a failed call: `writer.failed` logs the subtype and the last `assistant.error`, apart from `writer.done ok:false` (a reply that isn't the JSON asked for).

Code: `sdk.ts` `writerOptions`, `oneShot`; `writer.ts` `write`. Test: `sdk.test.ts`, `writer.test.ts`.

## The assessment's call

The rules assessment is the writer's isolated call with its own system prompt (`assess.ts` `SYSTEM_PROMPT`), model `settings.assessModel` (`sonnet`) and cwd `<state>/assess`: no tools, no plugin, no rules, nothing saved, never on a session's process. The prompt holds the bundled rules in `<plumie>` (the identity's id) and one file in `<theirs file="…">`, both as data. The one file is your `~/.claude/CLAUDE.md`: a project's `CLAUDE.md`, `.claude/CLAUDE.md` and `AGENTS.md` are not sent, as a project's AGENTS.md wins by the bundled rule itself. The reply asked for is one JSON object `{conflicts: [{topic, ours, theirs, why, merged}], overlaps: [{ours, theirs, both}], effects: [string]}`.

### Live run AS-1

One call, 2026-11-27, SDK 0.3.330, `sonnet`, invented rules (four lines) against an invented CLAUDE.md (four lines, two clashing, one overlapping), a scratch script outside the repo. Shape only:

| Question | What happened |
|---|---|
| Result | `success`, no `assistant.error`, no hook ran, about 13 s |
| Reply | the bare JSON object, starting with `{`, no code fence |
| Keys | exactly the ones asked: `conflicts[]` with `topic, ours, theirs, why, merged`; `overlaps[]` with `ours, theirs, both`; `effects[]` strings |
| Quotes | every `ours` and `theirs` a verbatim substring of its file (0 dropped); list marks left out as asked |

What Plumie does: `parseReply` takes the first whole JSON object in the reply all the same (`firstObject`: braces counted outside strings, so prose before or after it, braces and all, is left out), and checks every quote; a quote that fails is dropped and counted (`assess.done dropped=`), a reply whose every quote fails is a failed call (`assess.failed reason=quotes`). The scripted SDK tells the call apart from the writer's by its system prompt and answers with the script's `assess` reply. A scored comparison of `sonnet` and `haiku` on invented pairs has not run.

Code: `assess.ts` `buildPrompt`, `parseReply`, `Assessor.assess`. Test: `assess.test.ts`; page check `harness`.

## Plugins and an appended system prompt

The facts the bundled agent-harness plugin rests on. The plugin format itself is in agent-harness `skills/harness-common/topics/Claude Code.md`, "Plugins".

### What Plumie passes

With `--harness` (`sdk.ts` `pluginOptions`, `buildOptions`, `probeMenu`):
- A session's process, resume and fork included: `plugins: [{type: 'local', path}]`; `settings.skillOverrides` with `off` for each bundled skill, `harness-common` included, beside `bashEditDiffEnabled`; `disallowedTools` with `Agent(<name>)` for each bundled agent; `systemPrompt: {type: 'preset', preset: 'claude_code', append, snapshot: false}`, the append from `bundle.ts` `appendFor`, built at each start: the name line, the rules unless your CLAUDE.md holds them, then the decided conflicts under their heading, with or without the rules.
- The idle menu probe: the plugin and the `skillOverrides`, so its list is a session's; no rules, no deny rules (it calls no model).
- The writer, the MCP probe: none of it.
- Without `--harness` nothing changes: no plugin and no `systemPrompt`, so a session keeps the SDK's minimal prompt.
- `init.plugin_errors`: only entries whose `plugin` starts `harness@` or whose `path` is the bundle's count; their `message` is display text, cleaned of control characters and cut to 200 characters before the toast.

Test: `sdk.test.ts`, `session.test.ts`, `menu.test.ts`; the scripted SDK reproduces a plugin's load (`scripted-sdk.test.ts`); page check `menu`.

### Documented surface

- `Options.plugins: SdkPluginConfig[]`, each `{type: 'local', path, skipMcpDiscovery?}`; a relative path resolves from `cwd`, `~` is not expanded, a missing path is skipped silently. `pluginDelivery: 'argv'` (default, one `--plugin-dir` per plugin) or `'initialize'` ([Plugins in the SDK](https://code.claude.com/docs/en/agent-sdk/plugins); typings).
- `system/init` lists `plugins` (`name`, `path`, `source`), `plugin_errors` only when a plugin or a component failed, and the namespaced `skills`, `slash_commands` and `agents`. `Query.reloadPlugins({addPlugins})` adds plugins to a running process.
- Plugin skills run as `/<plugin>:<skill>`, plugin agents spawn as `<plugin>:<agent>`. A personal skill of the same name loads too, and bare `/<name>` runs it ([Skills](https://code.claude.com/docs/en/skills), "Resolve skills that share a name").
- `Options.skills`: `'all'` or a list of names (`plugin:skill` for plugin skills) that the model may see and the Skill tool may run; omitted leaves the CLI's defaults.
- `Options.systemPrompt: {type: 'preset', preset: 'claude_code', append?, excludeDynamicSections?, snapshot?}` keeps Claude Code's prompt and adds `append` to it.
- An omitted `systemPrompt` is not the preset: the SDK sends "a minimal prompt that covers tool calling but omits the rest of the `claude_code` preset's content", unlike `claude -p` ([Modifying system prompts](https://code.claude.com/docs/en/agent-sdk/modifying-system-prompts), "How system prompts work"). CLAUDE.md loads either way, through `settingSources` (both `user` and `project` by default), as conversation context, not as part of the system prompt.
- `Skill(<name>)` permission rules: exact name; `Skill(<name> *)` a prefix. A deny rule on an unqualified name also blocks the skill under qualified names ("a nested skill listed as `apps/web:deploy`"); `Skill(skill:<name>)` matches every name of the skill ([Skills](https://code.claude.com/docs/en/skills), "Restrict Claude's skill access"). The rules gate the Skill tool only; the lists stay as they are.
- `skillOverrides` setting: per skill name `on`, `name-only`, `user-invocable-only` or `off`; `off` hides the skill from Claude, from the `/` menu and from the SDK's command lists, and a typed `/<name>` gets an error instead. "Plugin skills are not affected by `skillOverrides`" (same page, "Override skill visibility from settings"). It can be passed as flag settings (`Options.settings`).
- `Agent(<name>)` permission rules match a subagent by its `name` field; they go in `permissions.deny` or `disallowedTools` ([Permissions](https://code.claude.com/docs/en/permissions), "Agent (subagents)"; [Subagents](https://code.claude.com/docs/en/sub-agents), "Disable specific subagents"). `init.tools` still names the tool `Task` (CLI 2.1.330); the rules are written `Agent(…)` and the model calls `Agent`.
- `disable-model-invocation: true` in a skill's frontmatter hides it from Claude; `user-invocable: false` hides it from the user only ("Claude still can").

### Quirk: a deny rule can't hide a bare skill

- Symptom: with the harness bundled and also installed, every harness skill shows twice in the menu (`handoff` and `harness:handoff`), and a bare name runs the installed copy, which spawns agents by bare names a plugin-only session doesn't have.
- Cause: a deny rule `Skill(<name>)` blocks the bare skill and the plugin's copy too, and leaves the bare row in every list (PL-2 b). `skillOverrides` turns a bare skill off and leaves plugin skills alone (PL-2 C). Bare agents can only be denied (`Agent(<name>)`), and stay listed in `init.agents` and `supportedAgents()` (PL-2 c).
- Workaround: `settings.skillOverrides` `{<name>: 'off'}` for each bundled skill: the bare copy leaves the model's list, the menu and `supportedCommands()`, the model can't call it, and the plugin's copy is untouched. A typed bare `/<name>` is refused by the CLI, so the composer sends `/harness:<name>` itself. Agents: `disallowedTools: ['Agent(<name>)']`, and any list Plumie shows filters the bare agents out. Flag `skillOverrides` merge with the user's key by key (SO-1), so Plumie's `off` never undoes the user's other overrides.
- Code: `sdk.ts` `pluginOptions`, `toCommands`. Test: `sdk.test.ts`, `menu.test.ts`. Source: live runs PL-1, PL-2, SO-1.

### Quirk: an appended prompt needs `snapshot: false`

- Symptom: rules added to a session first started without them never reach the model.
- Cause: with `snapshot` on (the default), the system prompt is recorded on a session's first request and reused on every later request and resume, so a different `append` on a later launch is ignored until compaction. The typings say it "has no effect" on Skyhost; the docs say that held only before CLI 2.1.268, and PL-2 e confirms the docs on Skyhost with CLI 2.1.330. An omitted `systemPrompt` also drops the `claude_code` preset.
- Workaround: `systemPrompt: {type: 'preset', preset: 'claude_code', append, snapshot: false}`, rendered fresh on every request.
- Code: `sdk.ts` `buildOptions`; `bundle.ts` `appendFor`. Test: `sdk.test.ts`. Source: live run PL-2.

### The bundle's format

What `bundle.ts` reads from the folder `--harness` names (the pinned `app/harness/bundle/` or a live agent-harness checkout), and the quirks of that plugin layout:
- The plugin root holds `.claude-plugin/plugin.json` (`name: "harness"`), `skills/<name>/SKILL.md`, `build/agents/*.md` and `instructions/global.md`. `global.md` is agent-harness's, not a plugin component: the CLI never loads it from a plugin; Plumie appends it itself.
- The agents are not in the default `agents/` folder: `plugin.json` `agents` lists each file by a path relative to the root (`./build/agents/<name>.md`), because agent-harness renders them on every `install.py` run and keeps `build/` out of git. A plain `git archive` of agent-harness therefore has no agents; `app/harness/pin.sh` runs the render inside the export (`install.py --claude 0 --opencode 0`, which installs into no host). A listed file that is missing means the render did not run: `bundle.ts` gives `null` (`harness.missing reason="an agent plugin.json names is missing"`), and `build.sh` fails on a folder without `build/agents/`.
- Skill names are the `skills/*` folders that hold a `SKILL.md`; agent names are the listed files' names without `.md`. In agent-harness both equal the frontmatter `name`. A `user-invocable: false` skill (`harness-common`) counts as a skill: the model may still load it, the menu never lists it.
- The repo's `.gitignore` ignores every `build/` folder, so the bundle's and the test fixture's `build/` are re-included by name.
- The pin: `app/harness/bundle/` is a pinned copy of [agent-harness](https://github.com/neaf/agent-harness), its commit in `app/harness/PIN`. `app/harness/pin.sh <agent-harness checkout>` exports that checkout's HEAD and prints `pin: <sha>, <n> skills, <n> agents`; commit the result. `app/build.sh` copies the bundle into the app, or the checkout named in `app/.harness-live` (one line, ignored by git) instead.

Code: `bundle.ts` `load`; `app/harness/pin.sh`; `app/build.sh`. Test: `bundle.test.ts` on the invented `test/fixtures/harness/`.

### Live run PL-1

One scripted check, 2026-11-26 (SDK 0.3.330 with its bundled CLI 2.1.330; a throwaway `CLAUDE_CONFIG_DIR`; shapes only). An invented plugin `pl1kit` with skill `greet`, a skill with `user-invocable: false` and agent `helper`; a personal skill `greet` in the throwaway config's `skills/`; each skill only replies with its own marker word. The `append` asked for a random code word.

With a throwaway HOME too, the menu calls answered but every model turn failed with `cloud_credential_error` ("Could not load SKY credentials"): the credentials come from the real HOME's settings. The model turns ran with the real HOME and the throwaway `CLAUDE_CONFIG_DIR`. Plugins the machine's managed settings enable loaded in every run, beside the one passed.

| Question | What happened |
|---|---|
| Do the plugin's skill and agent appear? | Yes. `init.plugins` has `{name: 'pl1kit', path, source}`, no `plugin_errors`. `skills` and `slash_commands` hold `greet` and `pl1kit:greet`; `agents` and `supportedAgents()` hold `pl1kit:helper` (`{name, description}`). `supportedCommands()` gives both `greet` rows with no `builtin`: the personal one's description ends `(user)`, the plugin's starts `(pl1kit)`. The `user-invocable: false` skill is in none of these lists. |
| Does `systemPrompt.append` reach the model? | Yes: asked for the code word, the reply was the word the append held. |
| Personal and plugin skill with one name | Both load. `/greet` ran the personal skill, `/pl1kit:greet` the plugin's. Asked to use the Skill tool with `greet`, the model called `Skill({skill: 'greet'})` and got the personal one. So a bundled skill never wins a bare name; it answers to its prefixed name only. |
| The hidden skill typed by the user | `/<name>` and `/pl1kit:<name>` both ended at once with "This skill can only be invoked by Claude, not directly by users. Ask Claude to use the "…" skill for you." (`result/success`, no model call). The model can still load it through the Skill tool (PL-2, a). |
| Spawning the plugin agent | `Agent({subagent_type: 'pl1kit:helper', …})` was accepted and started (in the background). |
| Plumie's command filters (`sdk.ts` `toCommands`) | Keep both `greet` rows and all plugin rows: they drop only `__` names and `workflow-launch-exec`, and dedupe by exact name, so `greet` and `pl1kit:greet` stay two rows. The hidden skill never reaches the filter. |

The agent-harness checkout loaded the same way (after `install.py --plugin`; throwaway HOME, no model call): `init.plugins` row `agent-harness` with `source: 'agent-harness@inline'`, no `plugin_errors`; nine skills `agent-harness:<skill>` in `skills`, `slash_commands` and `supportedCommands()` (descriptions start `(agent-harness)`), all nine kept by `toCommands`; `harness-common` in none of them; six agents `agent-harness:<agent>` in `init.agents` and `supportedAgents()`.

### Live run PL-2

One scripted check, 2026-11-27 (SDK 0.3.330, CLI 2.1.330; a throwaway `CLAUDE_CONFIG_DIR` with the real HOME; `persistSession: false` apart from run E, whose resume needs a transcript and wrote it into the throwaway config only; shapes only). An invented plugin `pl2kit` at a path with a space (`…/Application Support/pl2kit`) with skills `greet` and `hidden` (`user-invocable: false`) and agent `helper`; a personal skill `greet` and a personal agent `helper` in the throwaway config. Each replies only with its own marker word. Each run is one process: A with no rules, B with `disallowedTools: ['Skill(greet)', 'Agent(helper)']`, C with `settings: {skillOverrides: {greet: 'off'}}`, E three launches of one session.

| Question | What happened |
|---|---|
| a. Skill tool with `pl2kit:hidden` (A) | Loads. `tool_use` `Skill({skill: 'pl2kit:hidden'})`, `tool_result` not `is_error`, text "Launching skill: pl2kit:hidden", then the skill's marker. |
| A, bare names | `Skill({skill: 'greet'})` ran the personal skill; `Agent({subagent_type: 'helper', …})` the personal agent (as PL-1). `init.tools` holds `Task` and `Skill`, no `Agent`. |
| b. `Skill(greet)` denied (B) | Bare `greet` fails: `tool_result is_error`, "Skill execution blocked by permission rules", one `permission_denials` entry. `pl2kit:greet` fails the same way: the bare rule blocks the plugin skill too. Bare `greet` stays in `init.skills`, `slash_commands` and `supportedCommands()`. |
| c. `Agent(helper)` denied (B) | Bare `helper` fails: `tool_result is_error`, "Agent type 'helper' has been denied by permission rule 'Agent(helper)' from cliArg.", no `permission_denials` entry. `pl2kit:helper` spawns and answers. Bare `helper` stays in `init.agents` and `supportedAgents()`. |
| d. Typed `/greet` under B | Runs the personal skill; `/pl2kit:greet` runs the plugin's. The deny rule gates only the model's Skill calls. |
| C. `skillOverrides: {greet: 'off'}` | Bare `greet` leaves `init.skills`, `slash_commands` and `supportedCommands()`; `pl2kit:greet` stays. `Skill({skill: 'greet'})` gives `tool_result is_error` "Skill greet is disabled for model invocation in skillOverrides settings"; `pl2kit:greet` runs. Typed `/greet` ends at once with "Skill "greet" is disabled via skillOverrides. Remove the override from your settings to run it." (`result/success`, no model call); `/pl2kit:greet` runs. |
| e. Append on resume | Launch 1: the preset with no append. Launch 2, resumed with an append and `snapshot` omitted: the model answered "none", so the append did not reach it. Launch 3, resumed with another append and `snapshot: false`: the reply was that append's code word. So recording is in effect on Skyhost with CLI 2.1.330, despite the typings, and `snapshot: false` is needed. |
| f. Plugin path with a space | `init.plugins` lists `{name: 'pl2kit', source: 'pl2kit@inline', path}` with the space intact; no `plugin_errors`; the skills and the agent load. |

### Live run SO-1

One scripted check, 2026-11-27 (SDK 0.3.330, CLI 2.1.330; a throwaway `CLAUDE_CONFIG_DIR` with the real HOME; idle probes only, no model call; shapes only). `resolveSettings()` takes no flag settings, so the merge is read from `supportedCommands()`. The throwaway config held personal skills `mine`, `greet` and `other`, and a user `settings.json` with `skillOverrides: {mine: 'off', other: 'on'}`. Four probes, each with other flag settings:

| Flag settings | Personal skills listed |
|---|---|
| none | `greet`, `other` |
| `skillOverrides: {greet: 'off'}` | `other` |
| `skillOverrides: {other: 'off'}` | `greet` |
| `skillOverrides: {mine: 'on'}` | `greet`, `mine`, `other` |

Flag `skillOverrides` merge with the user's key by key, not as one object. A key only the user sets stays (their `mine: off` held under the flag's `greet: off`), and on a key both set the flag wins, either way. So a user's `on` for a bundled name can't bring its bare copy back in a Plumie session.

## Errors and Skyhost

- `assistant.error` and `api_retry.error` carry `SDKAssistantMessageError` (13 values, including `authentication_failed`, `cloud_credential_error`). Plumie reads `authentication_failed` and `cloud_credential_error`, and on a retry also HTTP 401 or 403, as the sign-in expired. Code: `status.ts` `AUTH_ERRORS`, `isAuthFailure`.
- Credentials that don't load give `cloud_credential_error` with no HTTP status (live run AR-1). An expired Skyhost token reads "The security token included in the request is expired · retrying in 3s · attempt 4/10"; its `error` value is `unverified`, its 403 covers it either way. A retry can also carry `error: 'unknown'` with a 403 or no status; the sentence is then the only fallback. Throttling and compaction shapes are typings-based too, never seen live.
- Plan rate limits (five-hour, weekly) are documented as unavailable on Skyhost.

## Retried requests

Documented shape (sdk.d.ts `SDKAPIRetryMessage`): `attempt`, `max_retries`, `retry_delay_ms`, `error_status` (null for a connection error with no HTTP response), `error` (one of the 13 `SDKAssistantMessageError` values), `no_response` only for the first-byte timeout. It has no error text. The CLI's sentence ("The security token included in the request is expired") is in the transcript's `system/api_error` record, written just before ([Claude Code transcripts](Claude%20Code%20transcripts.md#retried-requests)). A turn whose retries ran out ends with an `assistant` message carrying `error` and a `result` with `is_error: true` whose `result` string is the failure's sentence.

What Plumie does: every `api_retry` is "Retrying, attempt N of M" with the sentence and the countdown, not only throttling. The sentence comes from the transcript, else from `error` and `error_status` (`status.ts` `retrySentence`). One function decides whether it is an authentication failure (`status.ts` `isAuthFailure`). It checks `authentication_failed` or `cloud_credential_error`, then HTTP 401 or 403, then the record's `isCloudCredentialError`, and the sentence only when the error is `unknown` with no status. Such a retry makes the session "Needs you, sign-in expired" until a reply, a new turn or a good `auth_status`; the chat shows the signed-out line with How to sign in and Try again. Plumie runs no refresh command of its own. A failed result shows its `result` sentence. Code: `status.ts`. Test: `status.test.ts`, `session.test.ts`, page check `trouble`.

### Live run AR-1

One scripted check, 2026-11-26 (same SDK and CLI). A throwaway `query()` on Skyhost with invented SKY credentials, a throwaway HOME, `CLAUDE_CONFIG_DIR` and SKY config files, `settingSources: ['project']`, and a `settings` file whose `skyAuthRefresh` was a script that only appends to a marker file. Shapes only:
- The credentials didn't load: two `api_retry` with `error: 'cloud_credential_error'`, `error_status: null`, `max_retries: 2` (a credential error has a short budget, about 1 s apart), then an `assistant` with `error: 'cloud_credential_error'` and `result/success` with `is_error: true`.
- The transcript had one `system/api_error` per retry: `error.message` and `error.formatted` (different strings), `isCloudCredentialError: true`, `retryAttempt`, `maxRetries`, `retryInMs`. The final assistant record had `isApiErrorMessage: true`, and its text equals the result's `result`.
- `skyAuthRefresh` didn't run: no marker.

### Quirk: the CLI's own credential refresh doesn't run under the SDK

- Symptom: a session whose credentials expired keeps failing, though the user's settings name an `skyAuthRefresh` command.
- Cause: an SDK-run CLI didn't run `skyAuthRefresh` for credentials that don't load (AR-1). Whether it runs for an expired SSO token under the SDK is `unverified`; it is also reported unreliable in the terminal CLI.
- Workaround: none. Plumie doesn't depend on it, doesn't turn it off and doesn't read it: a session signed out needs you, and you sign in outside Plumie. The setting is readable through the documented `resolveSettings()` (user, project and local sources) if a later feature needs it.
- Code: none (`status.ts` `isAuthFailure` reads the expiry). Source: live run AR-1.

## Process cost

- An idle `claude` child is 256 MB just after its turn, 140 to 175 MB at 25 to 80 s, 100 to 155 MB after 90 s (macOS compresses idle pages). Each writer call adds one more `claude` (245 to 290 MB) for a few seconds.
- Idle session processes end after 30, 10 or 2 min by view and pressure, unless a scheduled task waits to fire ("Scheduled tasks"); a peer chat's only under forced pressure ("Reachable by other sessions").
- The backend stays under 200 MB RSS with the 15 largest sessions open (309 MB of JSONL); first view under 0.7 s.

Source: `app/backend/perf/transcripts.mjs`, `processes.mjs` (2026-11-23, a 16 GB Mac).

## The scripted SDK

`app/backend/dev/scripted-sdk.ts` implements the `Sdk` pair (`query`, `listSessions`) that `sdk.ts` consumes, from a script instead of a CLI. `main.ts --sdk-script <file>` passes it to `Sessions`, `Menus` and `Writer`; the page checks and `dev.sh --script` run on it, so they reach the real Sessions, status, writer and menu code with no model call. It reproduces these SDK facts:
- A query is told apart by its options: `canUseTool` set is a session's process, `persistSession: false` the writer's call, neither the idle menu probe.
- A turn starts with `system/init` (with `capabilities: ["interrupt_cancel_queued_v1"]`) and `session_state_changed: running`, and ends with `result`, then `session_state_changed: idle` ("State events need an undocumented flag"; with a background task the real CLI sends `idle` later, see "Session state and background tasks"). It writes no turn-end record, as the SDK-driven CLI with no Stop hook writes none ([Claude Code transcripts](Claude%20Code%20transcripts.md#turn-ends), run TE-1), so the page checks see a turn end that comes from `result` alone.
- A user message sent during a turn is queued. Still queued when the turn's `result` step comes, the turn takes it in ("A `!` command's end as a turn"): a `queued_command` attachment, a `system/status` with its uuid in `user_message_uuids`, then the session's `onSend` plays again in place of that result and the steps after it. `interrupt({cancelQueued: true})` lists under `cancelled` the queued uuids not yet in the transcript, and the turn ends `result/error_during_execution` with `terminal_reason: aborted_streaming`.
- For f, f ("Sending queued messages now"): `backgroundTasks(id)` (f, f's call) sends `background_tasks_changed` with that step's task, then takes the queued messages into the running turn as `queued_command` attachments, in order (`backgroundTasks()`, b, b's call, takes them in but moves no step, so `background.mjs` keeps its steps in the foreground); an interrupt while `stream_event` steps were writing a reply appends that reply's partial `assistant` record first, as the CLI does; a plain `interrupt()` ends the turn the same way, then runs them next as one turn; a message with `priority: 'now'` during a turn is taken in at once.
- A `shouldQuery: false` message joins the transcript and starts no turn ("Quirk: a `shouldQuery: false` message starts nothing"). A message that starts a turn is written to the transcript as the CLI writes a prompt.
- `supportedCommands` and `supportedModels` return the script's `menu` in the SDK's shapes, HTML-escaped hints included ("Quirk: command descriptions come HTML-escaped").
- A query's `plugins` load as PL-1 and PL-2 saw: `system/init` lists each as `{name, path, source: '<name>@inline'}`, its user-invocable skills join `supportedCommands` as `<plugin>:<skill>` with a `(<plugin>)` description, and a script row the query's `skillOverrides` turns `off` leaves the list.
- `resume` with `forkSession: true` gives a new id and copies the transcript into the new cwd's project folder with the new id and folder ("Resume and fork in another folder"); a process that took only `shouldQuery: false` context sends `system/init` and no turn.
- A `call` step calls one of Plumie's own tools as the CLI does ("Plumie's tools for agents"): the `tool_use` record, `canUseTool` with no suggestions, the tool from the session's `mcpServers` (`agent-tools.ts` `callServed`), then the `tool_result` record, text blocks when it ran, a string with `is_error` when it refused or was denied. A new session's `Options.title` becomes a `custom-title` record with its first prompt.
- MCP: every query answers `mcpServerStatus`, `reconnectMcpServer` and `toggleMcpServer` from the script's `mcp.servers`, a session's own `mcpServers` as `source: sdk` (no reconnect, as MC-1), a disabled one refusing a reconnect; `Scripted.mcpRunner` is a pretend `claude mcp login|logout`: a sign-in takes `mcp.loginMs`, and the next reconnect connects; a login asked with no pty fails as the CLI's does (MC-2), and an abort (Cancel) ends it ("MCP servers: status, sign-in").
- A `crons` step runs the query's Stop hooks with that list as `session_crons`, as the CLI does at a main turn's end ("Scheduled tasks"). It still writes no `stop_hook_summary`, so the page checks keep the turn end that comes from `result` alone (an interrupted turn has no other); `transcript.test.ts` pins the `stop_hook_summary` path.
- A `retry` step reports a retried request as the CLI does ("Retried requests"): the transcript's `system/api_error` record with the sentence, then `system/api_retry`. Under the script the credential refresh runs its command with `sh -lc`, guesses no `skyAuthRefresh`, and runs again after 1.5 s instead of 60 s (`main.ts`).
- `listSessions()` gives one `SDKSessionInfo` per fixture transcript: `cwd` and `firstPrompt` from its records, `customTitle` and `summary` from its `custom-title` and `ai-title` records, `lastModified` from its mtime.

The script format and what it seeds are in [Page checks](Page%20checks.md#the-scripted-sdk). Test: `app/backend/test/scripted-sdk.test.ts`.
