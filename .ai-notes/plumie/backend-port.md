# Phase 2 backend changes, to port to Synopia

Phase 2 merged into Plumie's main on 2026-12-03 in four merges: chats, connections, files and asks. This note lists every change those branches made under `app/backend/`, so that Synopia's backend can take the same changes and the two backends stay identical. Each change is generic: no client-specific branch, and every existing frame field keeps its meaning. A page that ignores a new field keeps working.

How to port: apply the four backend commits to Synopia in order (`b39eaf5`, `52b55f6`, `bd4eeda`, `88ca6ac`), then the merge resolutions listed under "Merge resolutions" below. In Synopia, user-facing sentences say "Synopia" where Plumie's say "Plumie".

Protocol: one `VERSION = 10` (Synopia's base was 9) covers all four branches. Its comment in `app/web/js/protocol.js` lists every schema addition. Golden: `app/backend/test/golden/hello.json` has `v: 10`, `state.ready` and `session.files`.

## Chats (backend commit b39eaf5)

| File | What | Why |
|---|---|---|
| `src/folders.ts` | `datedName(d)` ("2026-12-03 14.05", no colon) and `Folders.makeDated(parent, at)`: makes `parent` and a dated folder inside it, adding " 2" or " 3" when the name is taken | A new chat works in a new folder of its own, made with its first message (P2) |
| `src/session.ts` | `newFolder` dependency; `newFolderIn` (the parent until the first message); `chooseFolder(abs, newFolder)`, refused after the first message; `rename(title)`: before the first message it seeds the title and passes `Options.title`, after it `sdk.rename`; the dated folder is made on the first send | Choose the folder before the first message, Rename (P2.5) |
| `src/sessions.ts` | `NewOptions {newFolder, first}` on `newSession` and `newSessionIn`; `continueSession(..., newFolder)` makes a dated folder now; `chooseFolder(sid, folder, newFolder)`; `rename(sid, title)`; `newFolder` wired to `folders.makeDated` | Same |
| `src/layout.ts` | `first(layout, id)`, `intoGroup(layout, id, group, startOf)` (newest first by start), `removeGroup(...)` (its chats go to Not in a group in start order); `Layout.toGroup`, `removeGroup`, `first`, `startOf` | Move to group…, Remove group, a new chat first under Not in a group (P8.4) |
| `src/router.ts` | Actions `chooseFolder`, `rename`, `moveToGroup`, `removeGroup`; `newSession` and `continueSession` take `newFolder` and `first`; requests `openFolder {sid}` and `pickFolder` (replies `picked`); `PICK_NONE`; a chat with no folder yet gets the home folder's menu | The page's new intents |
| `src/open.ts` | `OpenRequest.folder`: a folder opens in Finder itself instead of being revealed in its parent | Open folder (P2.2) |
| `src/main.ts` | `pickFolder`: the dev fallback picker reads the first line of `<state>/pick-folder` | Page checks and a browser page have no native picker |
| `src/sdk.ts` | `RenameFn` and `Sdk.rename`, from the SDK's `renameSession` | Rename after the first message |
| `src/ui-state.ts` | `ui.folders` (at most `FOLDERS_MAX` = 100), kept and not read | The page's own folder list |
| `dev/scripted-sdk.ts` | `rename` appends a `custom-title` record | Checks for Rename |
| `test/chats.test.ts` | New tests for the above | |

## Connections (backend commit 52b55f6)

| File | What | Why |
|---|---|---|
| `src/events.ts` (new) | `Events`: the last 60 events (time, folder name only, kind `mcp`, `signedout` or `claude`, raw error scrubbed) and the versions (backend, Claude Code, macOS), sent as an `events` frame | "Copy what happened" (P7.9) without chat text or secrets |
| `src/mcp.ts` | Each row gains `raw` (a failed server's status error, scrubbed, at most `RAW_CAP` = 300) and `fail {action, kind, why, minutes?}` (its last action's error, until the next action on that row); `run` returns the sentence and the data together; status changes and failed actions go to `event`; `scrub()` strips URL queries, token-like values and control characters | The page words connection errors itself, at the step where they happened (P6, P7.2) |
| `src/macos.ts` | `osVersion()` via `/usr/bin/sw_vers -productVersion`, asked once, asynchronously | The versions in events |
| `src/sdk.ts` | `claudeCodeVersion()` reads the SDK package's `claudeCodeVersion` field | Same |
| `src/main.ts` | `Events` wired to mcp and to `onSignedOut`; `claudeFound()` (`bundledCli()`, or a `no-claude` file under the scripted SDK) and `claudeFrame()`; a `claude {found}` frame after hello | "Claude Code isn't installed" (P1.2) |
| `src/router.ts` | Requests `events` and `claude`; `events` and `claude` options | Same |
| `dev/scripted-sdk.ts` | A step can set a server's status mid-turn (`Step.mcp`); a server can carry a status `error` | Checks for connection lines |
| `test/events.test.ts`, `test/mcp.test.ts` | New and extended tests | |

## Files (backend commit bd4eeda)

| File | What | Why |
|---|---|---|
| `src/made-files.ts` (new) | `madeOf(items)` (the files a session's steps created or changed), `MadeFiles.files` (`{ready, gone}`), `recheck`, `read`; existence checked asynchronously, protected folders never statted; read marks are `file:<item id>\|<path>` keys in the reviewed marks | Files under replies and Ready for you (P5.2 to P5.7) |
| `src/publisher.ts` | The session frame gains `files {ready, gone}`; the state gains `ready`; the badge goes through `badgeCounts` | Same |
| `src/status.ts` | `SessionState.ready`; `BadgeCounts`, `BADGE_DEFAULT` (needs and review), `parseBadge`; `badgeOf(s, counts)` | What the Dock badge counts is a flag (decision 4) |
| `src/main.ts` | `--badge needs,review,ready` flag (default `needs,review`; exits on a bad value); `MadeFiles` wired to the marks and the publisher | Same |
| `src/router.ts` | Action `fileRead {sid, path}`; `open` takes `reveal`; a view of the main conversation rechecks its files | Done reading, Show in Finder |
| `src/open.ts` | `reveal`: `open -R` for any file; office documents and more image kinds open with their app | Open by kind |
| `src/store.ts` | `REVIEWED_MAX` from 1000 to 4000 | The file read marks share the list |
| `test/made-files.test.ts`, `open`, `router`, `status`, `store` tests; golden `hello.json`, `session.json` | New and updated | |

Shell, not the backend, for completeness: `app/shell/Backend.swift` passes `--badge needs` (it was `needs,ready`, and `WebView.swift` had a `copyFile` handler, until Plumie dropped "Ready for you" and Copy file on 2026-12-04; the backend's `ready`, `files.ready` and `fileRead` stay, unused by Plumie's page). Synopia keeps its default badge unless it decides otherwise.

## Asks (backend commit 88ca6ac)

| File | What | Why |
|---|---|---|
| `src/cards.ts` | Permission choice `session`: like "Always allow", but `forSession()` sets every suggested update's destination to `session`, label "Allowed for this session", `decisionClassification: 'user_temporary'`; refused when the request has no "Always allow" | "Allow for this chat" (decision 12, Q6): nothing written to a settings file |
| `test/cards.test.ts` | Tests | |

## Merge resolutions

- `src/main.ts`: one `Router` call takes `pickFolder`, `events`, `claude` and `madeFiles`.
- `src/router.ts`: the options type has `pickFolder`, `events`, `claude` and `madeFiles`; `open` passes `reveal`, and `openFolder` passes `folder`.
- `src/open.ts`: `OpenRequest = { path, url, folder?, reveal? }`.
- `app/web/js/protocol.js`: `open {path?, url?, reveal?}` and `openFolder {sid}`; `ACTIONS` has `fileRead` and the chats actions; one `VERSION = 10`.

## Leftovers each branch reported

These are not done. They are listed here so that they aren't lost.

Chats:
- P8.5: Past chats lists every past Claude session.
- Help and "Copy what happened" are missing from the sidebar footer.
- Background sub-lines are still on the rows.
- `completeFolder` and `listFolders` are no longer used.
- The group line makes the main header taller.

Connections:
- "works again" is lost on reload.
- The sidebar's "Copy what happened", and a greyed New chat while Claude Code is missing.
- The "Looking in <connection>" step and its live lines (P6.3).
- The sidebar's signed-out word.
- Inert credential-refresh code in `state.js`, `bg-view.js` and `rail.js`.
- Open question: does Turn off on a shared connection persist?

Files:
- Dead `diffs` code in the page's `ui-state.js`.
- The `file:` ref in `/api/image` is not used.
- Only the main conversation's files count.
- The preview header shows the path instead of "Text, 47 lines, in <folder>".

Asks:
- The plan is hidden from the chat while its card waits.
- The start_session Details show raw backend text.
- The docs still say "Always allow".
- The card's own "Copy what happened" text should use the shared events log (`events.ts`).

## Done on the `sweep` branch (page and docs only, 2026-12-03)

Done: Help and "Copy what happened" in the sidebar footer; New chat greyed with its reason while Claude Code is missing; rows read "Signed out" and "Needs you, sign-in"; "Looking in <connection>" on the live line and "looked in <connection>" on the step line; the asks card's Copy on the shared log; the sidebar's background sub-lines replaced by the chat's background line (with Hide and Show for the panel); the credential-refresh code and the ui-state `diffs` gone; the preview header "Text, N lines, in <folder>"; the docs' "Always allow" and keyboard modes marked replaced; the word sweep, with the `words` page check (principle 4).

Still open, for the backend: P8.5 (Past chats lists only chats Plumie started) needs `listRecent` to filter, by Plumie's own open history in `state.json` or by the chats folder and the added folders; the page can't, since it lists the newest N the backend picked, its counts and search are the backend's, and it doesn't know the home folder behind `~/Plumie`. Backend sentences the page shows as they come (toasts, refusals, a failed step's error) still use the backend's words.

Still open, page: the opened step list (after a click on a folded step line) and a step's expanded view keep the CLI's raw names (`Bash(…)`, `Read(…)`); the side panel stays beside the chat, the background line's Hide and Show toggle it, rather than the list in place that P3.9 draws.
