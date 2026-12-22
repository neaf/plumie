# Final audit: backend wire and state

Branch rearch/2026-12-21. Read only. All lines of every file read. Deviations read first (`deviations.md` phases 13, 14, 15, 17, 19, 20).

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/backend/src/server.ts | 382 | yes |
| app/backend/src/router.ts | 306 | yes |
| app/backend/src/publisher.ts | 823 | yes |
| app/backend/src/output-views.ts | 315 | yes |
| app/backend/src/session-state.ts | 252 | yes |
| app/backend/src/store.ts | 373 | yes |
| app/backend/src/ui-state.ts | 280 | yes |
| app/backend/src/layout.ts | 292 | yes |
| app/backend/src/menu.ts | 263 | yes |
| app/backend/src/text-limit.ts | 13 | yes |
| app/web/js/protocol.js | 262 | yes |

Checks run: `tsc --noEmit --noUnusedLocals --noUnusedParameters` (no hit in these 10 backend files); export-use grep over app/backend/src, app/backend/test, app/web/js, app/web/dev; comment/reference grep (Synopia, bat, dual backend, removed files, names, hosts, model names); every PAGE type against the router table and ACTIONS; every `t:` the backend sends against SERVER.

## Requirements
Rows are the traceability rows that name these files, plus State ownership. FR-WIRE-10, 11 and FR-UI-04, 05, 08 are page code: only the lines the task named were checked (connection.js).

| ID | Code location | Status |
|---|---|---|
| FR-WIRE-01 | server.ts:193-195 (Host), :258-269 (path, Host, Origin), :302-326 (10 s timer, auth frame, 4001), :125-130 (timing-safe) | implemented |
| FR-WIRE-02 | server.ts:200-237 (ping, badge, quit-check, stop, restart, image); refs `draft:`, `file:`, `queued:` and 415 for svg live in main.ts:326-334, file-refs.ts:98, transcripts.ts:317 | implemented |
| FR-WIRE-03 | server.ts:107-123 (CSP), :139-165 (path rules), :241-253 (GET and HEAD, snapshot `opts.page`) | implemented |
| FR-WIRE-04 | server.ts:275-296 (SEND_SOFT drop, clear kept, SEND_HARD terminate), :256 (32 MB), :187-191 (400) | implemented |
| FR-WIRE-05 | protocol.js PAGE, SERVER, ACTIONS, VERSION, `problem` | implemented. Text names VERSION 10; code says 12 (D1) |
| FR-WIRE-06 | router.ts:98-130, :144-146, :39-45; server.ts:306-336 | implemented |
| FR-WIRE-07 | router.ts:148-152 (`ack` result), protocol.js:202-204 | implemented |
| FR-WIRE-08 | router.ts:132-135 (`done`: toast for a failed non-action), :237-242 (`mcp` frame) | partial: an async non-action request that rejects only logs (B1) |
| FR-WIRE-09 | protocol.js:207-237 (`PARSE`, `parsed`), router.ts:112; `ui.patch` in ui-state.ts `patchUi` | implemented |
| FR-WIRE-10 | connection.js:23-25, :119, :136-140 | implemented (page file, spot checked) |
| FR-WIRE-11 | connection.js:23 `ACK_MS`, :56-71, :128-129 | implemented (page file, spot checked) |
| FR-WIRE-12 | publisher.ts:166-209 (broadcast, reply, toActing), :441-458, :541-551, :553-572 | implemented |
| FR-WIRE-13 | publisher.ts:441-458 (per-session try), :480-489 (carry, retry after 1 s) | implemented |
| FR-WIRE-14 | publisher.ts:326-337, :343-355, :743-757 | implemented |
| FR-WIRE-15 | output-views.ts:77-144, :223-277, :287-297 | implemented |
| FR-WIRE-16 | publisher.ts:41, :148-152, :473-478, :298-308 | implemented |
| FR-WIRE-17 | test/protocol-golden.test.ts, test/golden (hello, hello-menu, items, session, pending, agents, ack-send, stream); hello key order publisher.ts:179 | implemented |
| FR-STORE-01 | store.ts:276-347 | implemented (B2 on the bad-file rule) |
| FR-STORE-02 | store.ts:40-44, :229, :239-240, `capRecord` :49 | implemented |
| FR-STORE-03 | store.ts:162-171, :230-232 (`items` marks), :22 and normalize (`newSessionCwd` not read) | implemented |
| FR-STORE-04 | store.ts:65-102 (`pruneClosed`, 500), called sessions.ts:152, :437 | implemented |
| FR-STORE-05 | state.ui and state.layout have no writer outside ui-state.ts and layout.ts (grep); `reviewed` only in `ReviewedMarks` | implemented |
| FR-UI-01 | ui-state.ts:12-17, :112-187, hello main.ts:314 | implemented |
| FR-UI-03 | ui-state.ts:146-148, :189-220, :232-268, :270-280; pruneUiTo sessions.ts:150, pruneUi :442, rekeyUi :588 | implemented |
| FR-STAT-02 | session-state.ts:90-129 (`sessionState`), COMMAND_MS, REPORT_MS | implemented |
| FR-STAT-04 | session-state.ts:172-232 (`parseBadge`, `badgeOf`, `BadgeCounter`, `quitSummary`) | implemented |
| FR-PLAT-04 (badge) | session-state.ts `BadgeCounter`, publisher.ts:545 | implemented |
| FR-PLAT-08..11 (server part) | server.ts:213-224 (stop, restart), :363-380 (`close`, 1 s wait, `closeAllConnections`) | implemented |
| FR-SDK-05 | menu.ts:310-313, :455-554 | implemented |
| FR-SIDE-02 | layout.ts (all), router.ts:290-300; no page `layout` frame exists | implemented |
| FR-SIDE-04 | layout.ts:129-136, :145-166 (`renameGroup`, `moveGroup`, `intoGroup`, `removeGroup`) | implemented (backend part) |
| NFR-01 | menu.ts:403-419 async write; store.ts small sync write | implemented |
| NFR-04 | publisher.ts `since` trimmed (:576-592), pubs and subs dropped on close (:596-605); output views pruned by `live()`; menu maps are per folder, not per chat | implemented |
| NFR-05 | store.ts:317 compact JSON, :65 bound | implemented |
| NFR-06 | server.ts:44-51 `sendStream` appends | implemented |
| NFR-07 | server.ts:28-35 serialise once; publisher.ts:541-551 | partial: `build()` and `JSON.stringify` of the meta run on every flush of a chat, also one that only moved items (publisher.ts:542, 547). The requirement itself is marked Open (measure on the 140-helper fixture) |
| NFR-10 | menu.ts:511-535 (one probe per folder), :470-488 (one read per folder) | implemented |
| NFR-15 | server.ts:275-296, output-views.ts:232-277 | implemented |
| State ownership: `ui`, `layout`, closed-chat bound | ui-state.ts, layout.ts, store.ts | implemented. `models` is written in chat-settings.ts, not session.ts (a part of the session; table still says session.ts) |

Missing FRs: none. Partial: FR-WIRE-08, NFR-07.

## Leftovers
- L1: publisher.ts:323, comment says "(its earlier items, ui.js)". No `ui.js` exists; the page file is `ui-state.js`. Needs a comment edit.
- L2: protocol.js:110 and :211, comments name "sdk.ts imageError". It lives in `prompt-content.ts:19` (used by session.ts:352, controls.ts:100). Needs a comment edit (composer.js:382 has the same words, outside this module).
- L3: router.ts:1, header cites "(FR-PLAT-15, NFR-07)". FR-PLAT-15 is the WKWebView requirement; the router is FR-WIRE-06. Needs a comment edit.
- L4: layout.ts:1, header cites "(FR-SIDE-03..05)". The layout owner is FR-SIDE-02 (03 is drag and drop, 05 is keys). Needs a comment edit.
- L5: store.ts:23, "plan open question 7" points at a planning note that is not in the repo docs. Needs a comment edit.
- L6: store.ts:1-3, header lists only part of state.json (no drafts, peers, wake, answers, plans, status, ended). Not wrong, incomplete. Optional.
- L7: menu.ts:308, `export type { FolderMenu, MenuCommand, MenuModel, MenuSource } from './sdk.ts'`. No file imports these from menu.ts (grep: only `Menus` is imported, by main.ts, router.ts, menu.test.ts). Dead re-export. Code change (delete one line).
- L8: publisher.ts:40, `export { WINDOW } from './transcripts.ts'`. Only test/publisher.test.ts:7 uses it. Point the test at transcripts.ts and delete. Optional code change.
- L9: Exports with no importer in src, test or web (internal use only): server.ts `AUTH_TIMEOUT_MS`, `contentSecurityPolicy`, `tokenMatches`, `ServerOptions`; output-views.ts `OutputViewsOptions`; store.ts `Decision`, `HarnessState`; ui-state.ts `DRAFT_SESSION_MAX`, `Anchor`, `DraftImage`, `UiSession`, `PatchOptions`; layout.ts `OTHERS`, `NEW_GROUP`, `LayoutsOptions`; menu.ts `PROCESS_TIMEOUT_MS`, `RETRY_MAX_MS`, `SAVE_MS`, `MenusOptions`; publisher.ts `RECHECK_MS`. Types and constants are harmless; drop `export` only if the author wants a smaller surface. No code change required.
- L10: Used only by tests, not dead: `waitedStep`, `REPORT_MS` (session-state.ts), `CLOSED_KEPT`, `PER_SESSION`, `defaultState` (store.ts), `reconcile`, `intoGroup`, `renameId` (layout.ts), `STOPPING`, `FAILED`, `UNREADABLE` (router.ts).
- L11: Dates, decision numbers and R-numbers remain in comments of these files although other phases removed them elsewhere (deviations.md phases 13, 17, 19): router.ts:52, 53, 61, 251, 256 (2026-11-27, -30; "decision 56"); store.ts:17 ("decision 57"), :29, :230; layout.ts:103, :116; protocol.js:58, 93, 99, 102, 129-139, 146, 170, 172, 198. Not stale, just style. Optional.
- L12: store.ts:230-232 `reviewedIn` and the `items` read ("open-items build, tried and reverted"). Required by FR-STORE-03 today; not a leftover to remove until the author drops that migration.
- L13: store.ts:188-190, :236-238 and protocol.js:104 read the Synopia ids (`synopia`, `mcp__synopia__`) on purpose (FR-REN-05, read-both). Not leftovers.
- L14: deviations.md:28, says `Client.buffered` is never called. It is: output-views.ts:267. Deviations note is stale; no code change.
- Dead code found by `tsc --noUnusedLocals`: none. Commented-out code: none. TODO/FIXME: none. Unreachable branches: none found.

## Doc and code mismatches
- D1: requirements.md FR-WIRE-05 says VERSION is 10 "today"; protocol.js:10 says 12, docs/architecture.md:225 says 12. The requirement text changes (not the code).
- D2: architecture.md "State ownership" row `status`, `ended`, `endedFailed`, `models` names session.ts as the only writer; `models` is written in chat-settings.ts:54, :118 and `moveEntries` (store.ts:74) moves keys for models, rules, status, ended, endedFailed from sessions.ts:576. The table changes (names chat-settings.ts and the move helper).
- D3: requirements.md NFR-07 says no full meta build and stringify for an unchanged chat. Code builds and stringifies on every flush of a changed chat (publisher.ts:542, :547). Either side: the requirement is still marked Open; measure first.

## Model names
- N1: store.ts:152, `writerModel: 'haiku'`, `assessModel: 'sonnet'` are short aliases, no ids. menu.ts:42, a comment example "Haiku 5.5". No dated model id in these files. I found no repo rule that lists forbidden names; the caller should judge the alias and the comment.

## Personal or day-job data
- none. Grep for names, email, hosts, ticket words, folders and `/Users/` in all 11 files found nothing. The Synopia words are the read-both lines above (L13).

## Bugs
- B1 [medium]: router.ts:106-108 (`handle`), :137-141 (`failed`). A non-action request whose handler rejects (checkFolders, find, resolvePaths, toolOutput, preview) is logged and nothing goes to the page, because `id` is null and `failed` only acks. Scenario: `sessions.folders.check` rejects -> the folder list stays on "checking" for ever. FR-WIRE-08 wants a reply. Needs a code change (toast to that client for a non-action). `listRecent` and `mcp` already handle it themselves. unverified: whether each underlying promise can reject; check by a router test with a rejecting fake.
- B2 [medium]: store.ts:287-296. Any read error other than ENOENT (EACCES, EMFILE, EBUSY) renames a good state.json to `state.json.bad-<ts>` and the daemon starts with defaults. Scenario: a transient EMFILE at start -> open chats and layout vanish from the app until the author restores the file by hand. Fix: move aside only on a JSON parse error; fail the start or retry on an I/O error.
- B3 [low]: ui-state.ts:103, :176-182. A draft text over TEXT_MAX (1 MB) fails `draftOf`, so the patch deletes the stored draft and its image files. Scenario: paste 1.2 MB -> reload -> draft gone, no toast.
- B4 [low]: output-views.ts:225-228. `run()` swallows a failing job with `() => {}`: no log, no frame. Scenario: `outputTail` throws on an unreadable file -> the view stays empty with no `lost` mark and no trace in backend.log. Add a log line.
- B5 [low]: layout.ts:249. `startOf` returns MAX_SAFE_INTEGER for `openedAt` 0, and store.ts:219 sets 0 for an entry without the field. Scenario: an old entry sorts as the newest in `moveToGroup` and `removeGroup`. Comment says only unstored new sessions are newest.
- B6 [low]: server.ts:195. `new URL(req.url, origin)` treats `//x/y` as host `x`, path `/y`. Host and Origin are checked before, so it only maps an odd path to a file; no escape from root (staticPath still checks). Harmless; note only.

## Assumptions to revalidate
- A1: publisher.ts:498-500 calls `p.shown.landed(...)` before the part of a flush that can throw; the retry (`carry`) calls it again with the merged batch. If `landed` is not idempotent, a retried flush double-settles queued messages. unverified: read session.ts `landed` or add a test.
- A2: publisher.ts:206-209. A toast or `restore` for a page that has gone is broadcast to every page. A second open page then gets another page's restored message text in its box. FR-WIRE-12 says "to the page that acted".
- A3: router.ts:259 `termSize` floors cols and rows from the page; zero or negative values reach terms.resize. unverified: terms.ts rejects them.

## Interfaces
- Exposes: `startServer`, `Client`, `sentOnce`, `frameJson`, `sendStream`; `Router.handle/stop`; `Publisher` (changed, setStatus, setStream, setPending, view, hello, toast, restore, broadcast); `OutputViews`; `sessionState`, `commandOf`, `backgroundOf`, `BadgeCounter`, `quitSummary`; `Store`, `normalize`, `pruneClosed`, `moveEntries`, `ReviewedMarks`; `patchUi`, `pruneUi`, `pruneUiTo`, `rekeyUi`, `draftImage`; `Layouts`; `Menus`; `limit`; protocol.js `PAGE`, `SERVER`, `ACTIONS`, `VERSION`, `problem`, `parsed`.
- Concurrency: one Node loop. Flushes run synchronously on the loop (per-session try); output reads are chained per page; menu cache writes async after 1 s, sync at stop; store writes sync, at most once a second.

## Counts
Requirements: 37 rows, 35 implemented, 2 partial, 0 missing. Leftovers: 14 entries (5 comment edits, 1 dead re-export, 2 optional export trims). Doc mismatches: 3. Bugs: 6 (0 high, 2 medium, 4 low). Day-job data: 0.
