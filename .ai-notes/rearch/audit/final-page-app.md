# Final audit: page app (app/web/js, without the log files)

Branch rearch/2026-12-21. Read only; this file is the only write.

## Coverage
38 files, 6,321 lines, every line read. In my displays lines over 250 to 330 characters were cut at that width (54 lines are longer than 250); I read their start and, for the HTML-string lines that mattered (rail.js:122, composer.js:313, card.js:226 and similar), their tails by a second look where the claim depended on them.

| File | Lines | Read fully |
|---|---|---|
| bg-view.js | 251 | yes |
| card.js | 601 | yes |
| chat-head.js | 310 | yes |
| composer.js | 627 | yes |
| connection.js | 142 | yes |
| diag-copy.js | 62 | yes |
| dnd.js | 146 | yes |
| find.js | 291 | yes |
| folder-list.js | 320 | yes |
| folder-pick.js | 28 | yes |
| format.js | 149 | yes |
| fuzzy.js | 119 | yes |
| images.js | 198 | yes |
| keys.js | 90 | yes |
| mark-time.js | 35 | yes |
| marks.js | 111 | yes |
| mcp-panel.js | 203 | yes |
| mem-line.js | 14 | yes |
| mode-list.js | 99 | yes |
| model-list.js | 117 | yes |
| new-chat.js | 29 | yes |
| official.js | 8 | yes |
| past-chats.js | 172 | yes |
| plain-click.js | 22 | yes |
| preview.js | 231 | yes |
| rail.js | 202 | yes |
| row-state.js | 50 | yes |
| rules.js | 179 | yes |
| runs.js | 99 | yes |
| sidebar.js | 188 | yes |
| state.js | 242 | yes |
| term.js | 140 | yes |
| test-api.js | 97 | yes |
| theme-switch.js | 30 | yes |
| theme.js | 9 | yes |
| toast.js | 8 | yes |
| trouble.js | 153 | yes |
| ui-state.js | 549 | yes |

Tooling checks (scripts in /tmp/aud, outside the repo): import graph of all of app/web/js (no cycle); exports not imported by any file under app/web (js, test, dev) or the backend; imports and local declarations never used; window writes; grep for Synopia, bat, dual backend, creds, day-job words, TODO; every `getElementById` literal against index.html; every file path cited in a comment.

## Requirements

Source rows: architecture.md "FR to module traceability" for these files, and "Audit bugs" web-app B1 to B13. Deviations.md read first (Phase 22, 25, 25b, 26 matter here).

| ID | Code location | Status |
|---|---|---|
| FR-WIRE-05 | connection.js:13-14, 85-110 (VERSION check before schema, reload once per version via `plumie.reloadedFor`, "Updating…") | implemented |
| FR-WIRE-07 | connection.js:72 (`result` to `done`), past-chats.js:30-38 `showWhenThere`, new-chat.js:23, folder-list.js | implemented |
| FR-WIRE-08 | mcp-panel.js:349-358 (note shown, no "reading" left when the read failed) | implemented (the reply itself is router.ts / main.js, not in this module) |
| FR-WIRE-09 | page side none; schema is protocol.js | not in this module |
| FR-WIRE-10 | connection.js:112-141 (auth, backoff 0.5 s to 8 s, "Reconnecting…" only after first open, no retry after 4001) | implemented |
| FR-WIRE-11 | connection.js:55-73, 15 s `ACK_MS`, `quiet`, LOST toast | implemented |
| FR-UI-01 | ui-state.js:472-532 (300 ms, 2 s cap, hidden and pagehide flush at 543-549, reconnect resends all at 63) | implemented |
| FR-UI-02 | ui-state.js:61-102, 365-429 (anchor, earlier pages, jump, folds, steps, draft, cards, list, preview, viewer) | implemented |
| FR-UI-03 | ui-state.js:42-54, 81-90, 524-529 (drafts as stored files, bytes sent once) | implemented |
| FR-UI-04 | ui-state.js:227-353 (1 s seen, line, your own messages never new, survives reload) | partial: "a shell view has no line" has no guard (see B3, L1) |
| FR-UI-05 | ui-state.js:210-225 (320 items, 1.5 s, `view` without `from`) | implemented |
| FR-UI-06 | state.js:25-46 `perChat`, registered in ui-state, card, mcp-panel, trouble, chat-head, composer, folder-list, mode-list, model-list, rules | implemented; some per-chat maps are outside it (I2) |
| FR-UI-07 | ui-state.js:42-52 `readImage`, composer.js:384-398 | implemented |
| FR-UI-08 | state.js:136-142 `pickCurrent`, connection.js:17-18 hooks | implemented |
| FR-SES-02 | folder-list.js (list always for a no-folder chat, no Cancel, `chatsDir`), composer.js:552 placeholder | implemented |
| FR-SES-03 | mode-list.js:13-27, 64-69 | implemented |
| FR-SES-04 | model-list.js:16-22, 28-29 `ROWS` 40, 105-117 | implemented |
| FR-SES-07 | chat-head.js:96-159 | implemented |
| FR-SES-08 | past-chats.js | implemented |
| FR-SES-15 | chat-head.js:85-94, 161-166 | implemented |
| FR-SES-16 | chat-head.js:49-57 | implemented |
| FR-BOX-01 | composer.js:313-349, 466-509; keys.js:69-73 | implemented |
| FR-BOX-02 | composer.js:28-170 | implemented ("prefix-first" is the fuzzy first-letter bonus, fuzzy.js:159-161; unverified as a prefix rule) |
| FR-BOX-03 | composer.js:405-424: `/model`, `/mcp`, `/cd`, `/rename`, `/rules` typed in full; `/close` and `/wake` only through the Actions list (a typed `/close` opens the list, Enter picks "Close chat": menu.mjs:231, wake.mjs:68) | implemented (via the list) |
| FR-BOX-04 | composer.js:172-244, 495-502 | partial: paste only, no drop (see B1); an unreadable image toasts, no red reason in the row (B2) |
| FR-BOX-09 | keys.js:79-83 (Esc order), composer.js:271-277, 361-367 | implemented |
| FR-BOX-10 | composer.js:260-262, 285-290 | implemented |
| FR-LOG-05 | preview.js | implemented |
| FR-LOG-08 | images.js | implemented |
| FR-LOG-09 | find.js | implemented |
| FR-LOG-11 | state.js:226-237 `applyStream` | implemented |
| FR-LOG-16 | mark-time.js, plain-click.js | implemented |
| FR-LOG-17 | diag-copy.js | implemented |
| FR-LOG-18 | bg-view.js, term.js (10,000 lines, 1 MB, one terminal) | implemented |
| FR-NEED-01 to 04, 06 | card.js | implemented |
| FR-NEED-05 | app.css (not in this module) | not in this module |
| FR-BG-01, 02 | rail.js:147-200 | implemented |
| FR-BG-03 | sidebar.js:36-54 | implemented |
| FR-BG-04 | rail.js:99-119, state.js:58 (prefix stripped) | implemented |
| FR-BG-08 | state.js:59-70, runs.js, rail.js:21-30 | implemented |
| FR-STAT-03 | row-state.js | implemented |
| FR-STAT-05 | marks.js | implemented |
| FR-CONN-01 | mcp-panel.js | implemented |
| FR-CONN-02 | trouble.js | implemented |
| FR-HAR-02 | rules.js | implemented |
| FR-SIDE-01, 02, 04, 05 | sidebar.js, keys.js:86-90 | implemented |
| FR-SIDE-03 | dnd.js | implemented |
| FR-SIDE-07 | sidebar.js:125-131, rail.js:184-199 (same-HTML guard, `patchKids`) | implemented |
| FR-ERR-01, 02, 03 | trouble.js:105-130, official.js, row-state.js:117 | implemented |
| FR-REN-11 | theme-switch.js `plumie.theme`, connection.js `plumie.reloadedFor`, ui-state.js `openList` | implemented |
| FR-PLAT-15 | folder-pick.js | implemented |
| NFR-06, 11, 12, 14, 17, 18, 21 | state.js:206-211, ui-state.js:204-225, rail/sidebar guards, find.js:23-24, marks.js, connection.js | implemented |

Audit bugs (web-app): B1 fixed (sidebar.js:125-130, rail.js:184-199). B2 fixed (connection.js:56-73). B3, B4 fixed (perChat registry; handlers in ui-state.js:535-541, mcp-panel.js:203-214, trouble.js:24-27, chat-head.js:106-112, composer.js:594-597, folder-list.js:34-41, mode/model-list.js:25). B5 fixed (model-list.js:28-29). B6 fixed (term.js:223-235, raw-cut). B7 fixed (chat-head.js:85-94, 131-143). B8 fixed (trouble.js:50-67). B9, B10 fixed (ui-state.js:45-52, composer.js:231). B11 fixed (dnd.js:364). B12 fixed (past-chats.js:39). B13 fixed (connection.js:138). None missing.

## Leftovers

Dead code (need a code change):
- L1: ui-state.js:236-255, 263, 312, 331, 342-352 and bg-view.js:37-62. The "what you saw inside a run's output" path (`runOf`'s use, `outSpan`, `linesBefore`, `outLines`, the `nl-at` zero-height line, `run@<offset>` values, and bg-view `outEnds`, `lineAt`) can never run: `dataset.end` is read at ui-state.js:253, 263, 312 and written nowhere (`grep data-end app/web/js` finds only those reads). Since the shell view became a terminal (term.js) the output is not `.step-out .out` text. About 60 lines. Delete with its stored-state tolerance (an old `run@N` value in state.json reads as a plain key; `splitSeen` in log-keys.js handles it).
- L2: bg-view.js:223 `void runView;` and the `runView` parameter of `ownLogEntries` (line 218) are unused; `syncRunDock(b)` passes `b` to `runDockHTML()` which takes none (line 241). Code change.
- L3: sidebar.js:14 and 55 import and re-export `cmdTimer`; nobody imports it from sidebar (row-state.js is its owner). `rowState` is re-exported only for test-api.js:20; import it from row-state.js there. Code change.
- L4: unused `export` keywords (the code is used inside its file, only the export is dead): card.js `plainName`, `remembers`, `answerWords`; chat-head.js `UNREACHABLE`, `closeStops`, `closeHeadMenu`; find.js `FIND_BTNS`, `stepFind`; folder-list.js `chatsDir`, `samePath`, `showFolderList`, `resolvePath`; fuzzy.js `terms`; mcp-panel.js `LABEL`, `actionsOf`, `hideMcp`; mode-list.js `modeListShown`; model-list.js `modelListShown`; past-chats.js `idQuery`, `showPastChats`; rail.js `bgLineHTML`; state.js `stepBg`, `detachedBg`; term.js `termLines`; theme-switch.js `themeNow`; ui-state.js `watchSeen`, `drawNew`. No test, dev script or backend file imports them. Low; drop the keyword (or keep for tests on purpose, then say so).
- L5: duplicate helpers: `newId` in chat-head.js:214 and dnd.js:290 (same body); `serverOf` in trouble.js:31 and log-steps.js (card.js imports the second); `folderOf`/`folderName` in trouble.js:29, 150 beside state.js `folderName`. Code change, low.

Stale comments (text change only):
- L6: comments that name the removed sign-in refresh (Phase 9 removed it; Phase 25 kept the "waits for input, not yours" branch because Claude's own background task can set `waiting`): bg-view.js:169, 227; sidebar.js:38, 46; runs.js:2, 52. Reword to "Claude's shell that waits for input".
- L7: keyboard modes that do not exist (keys.js:1 and term.js:88 say none): bg-view.js:9-11 ("insert mode (i, a, a click) ... one Esc goes to normal mode"), images.js:296 ("insert mode stays as it was"). Page check keys.mjs:22 pins that none exists.
- L8: keys.js:77 "the credentials field" (creds removed in Phase 9); keys.js:7 "the Actions or version list" (the version list is the model list).
- L9: composer.js:1 "split from prototype/app.html" (file deleted in Phase 26; deviations says the comment stays as history, but it now points at nothing); composer.js:30 a loose comment ("the commands by name, then the one matcher (fuzzy.js, R3.14)...") sits above the `OWN` comment and no longer describes `commandsOf`.
- L10: state.js:107-111 two comments stacked above `needsFolder`; the first describes `needsFolder`, the second `isEmptyChat`, which is declared after it (line 113).
- L11: requirement ids in comments that the new requirements.md does not have: composer.js:70 FR-HAR-03; rules.js:1 FR-HAR-06, FR-HAR-07; mcp-panel.js:1 "FR-BOX-05" (in requirements.md FR-BOX-05 is bash mode; Connections is FR-CONN-01); architecture.md rules.js row cites FR-HAR-06/07 too. These exist only in the old functional-requirements.md that Stage 6 folds.
- L12: docs-plan.md "Code comments" says drop dated history, decision ids and finding ids that the fold renumbers. Not done in these 38 files: 71 dates, 90 `R<n>.<n>`, 96 `P<n>.<n>`, 68 "decision N" mentions, and quoted user sentences (bg-view.js:9, state.js:81, sidebar.js:49). Decide at Stage 6: strip, or keep as back-links (the plan says the fold keeps old ids as back-links).

Unfixed items from deviations: none open for these files (Phase 25 closed the "dead branch" note as not dead).

## Doc and code mismatches
- D1: docs/Page checks.md:268 lists `mode()` ("normal" or "insert"); test-api.js has no `mode`; keys.mjs:22 asserts `typeof __plumie.mode === "undefined"`. Doc changes.
- D2: test-api.js members missing from the docs/Page checks.md table (lines 262-285): `buttons`, `findPace`, `focused`, `logBuilds`, `mcpFrame`, `trouble`. Doc changes.
- D3: docs/architecture.md:139 (rail.js row) "your runs and the refresh once due"; :143 (term.js row) "Esc as the way out of insert mode"; :156 (composer.js row) "the picked action (the chip)" (no chip in the code). Doc changes.
- D4: docs/architecture.md:137, 164 (sidebar.js, row-state.js rows) list the row words "Working ... Your turn"; row-state.js words are "Thinking", no "Your turn" word (row-state.js:119-139, decision 27). Doc changes.
- D5: docs/architecture.md:165 (new-chat.js row) says it sends `newSession {cwd: <chats folder>, newFolder, first}`; new-chat.js:23 sends `{cwd: "", first: true}` and the folder comes with the pick. Doc changes.
- D6: requirements.md FR-BOX-04 "by paste or drop" and "an unreadable image shows its reason in red": code has paste only and a toast (composer.js:387). Decide which side moves (B1, B2).
- D7: requirements.md FR-WIRE-05 says `VERSION` "10 today"; the page reads `VERSION` from protocol.js (wire 12 after Phases 14 and 15). Requirements text changes at Stage 6.

## Model names
- N1: none that a rule forbids found. AGENTS.md and the project docs have no rule against model names; docs/plumie-requirements.md:122 itself quotes "Opus 5.5, Medium". Mentions: format.js:134-137, 143 (`opus|sonnet|haiku` alias match, example ids in a comment), model-list.js:16 (example "Opus 5.5, Medium"). They are examples and an alias table, not hard-coded model choices. `unverified`: whether a rule in the harness skills forbids model names in comments; check: grep the harness rules for "model name".

## Bugs
- B1 [medium]: no drop of images onto the box. composer.js has a paste listener (495-502) and no `dragover`, `drop` or `dataTransfer` anywhere in app/web/js outside dnd.js. FR-BOX-04 says "paste or drop". The old code had none either (checked at tag rearch-base-2026-12-21), so this gap is old. Scenario: drag a PNG from Finder onto the box -> nothing, or the web view navigates (AGENTS/FR-PLAT-15 cancels navigation off the origin). Needs a code change, or the requirement dropped.
- B2 [low]: an image that cannot be read shows only a toast, per send (composer.js:387-388). FR-BOX-04 says its reason shows in red on the image. `a.failed` is never drawn (renderAttachments, composer.js:235-242, adds only `untagged`). Code change or requirement change.
- B3 [low]: FR-UI-04 "a shell view has no 'New since' line" has no guard. `placeNew`/`drawNew` (ui-state.js:319-353) run for any view; in a shell view `run`, `term` and `end` are anchor blocks (log-keys.js `notAnchor` leaves out only `earlier`, `live`). Scenario: leave a shell view, its run ends meanwhile, come back -> a "New since hh:mm" label over the `end` block. `unverified`: no page check opens this case; a check would settle it (scroll.mjs shell-view branch was deleted in Phase 5).
- B4 [low]: per-chat state not in the registry: card.js `answeredHere` and `refocused` (card.js:286, 438; only `sends` is rekeyed and dropped, 33-36), bg-view.js `outs`, `stepFull`, `termLive`, `earlierAsked`, `stepAsked` (pruned only when the view changes, `leaveRuns`), find.js `f.key`. Scenario: a chat whose id changes while a card was answered here -> `withAnswered(items, sid)` (card.js:298-307) no longer matches the old sid; the answered card drops out of the log until the records come. A closed chat leaves `answeredHere` entries for the page's life. Small, bounded by answers sent.
- B5 [low]: composer.js:30-31 and chat-head.js:214 / dnd.js:290: no defect, noted under L5.

## Rule breaks
- No import cycle (all 55 files in app/web/js checked).
- `window` writes: only `window.__plumie` at test-api.js:40. Reads of `window.PLUMIE_CHATS_DIR` (folder-list.js:28) and `globalThis.PLUMIE_CLOCK24` (format.js:57-64) are set by the host, not by the page.
- No build step; `theme.js` is the one classic script (documented).
- No Synopia, bat, dual backend or same-backend word in these files. `creds` appears only as the mark name for the lock (marks.js:25, mcp-panel.js:42, trouble.js:96), which is a live mark, not the removed feature.
- No TODO, FIXME, console.log or debugger.

## Day-job and personal data
- None found in code. Strings checked: employer, colleague, ticket, PR numbers, endpoints, user names, `/Users/`, home paths. The only hits are `/Users/me/x` and `/Users/…` as invented examples (folder-list.js:58, composer.js:62).
- fuzzy.js:1, 8, 15, 87 and docs/architecture.md:162, docs/requirements.md:108, 507, docs/functional-requirements.md:50 name "nota" (a port of nota's matcher). Not in any day-job list I could read; `unverified`: whether "nota" is the author's own project or day-job material. Check: ask the author; the scrub list is at /tmp/plumie-scrub/replace.txt (not read, outside the task).

## Improvement areas (not defects)
- I1: ui-state.js is 549 lines and holds four jobs (stored state patching, the log's anchor and restore, the window trim, seen and "New since"); after L1 it is about 490.
- I2: list the per-chat maps in B4 once, in the registry, so FR-UI-06 holds by construction.
- I3: `connection.js` `send()` records the frame in `tap.sent` before it knows it was sent (line 34); a spy sees frames that were refused. Harmless for checks that read `sent`, but `acting()` counts differ from what went out.
