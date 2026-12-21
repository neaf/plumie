# Audit: web-log

Commit 753aadc, branch rearch/2026-12-21. Page code of the transcript log, the cards, the files and preview views, text and format helpers. Read-only; no suite or page check run.
Line numbers: single-file reads. Tests are cited by file and test name.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/web/js/bg-view.js | 250 | yes |
| app/web/js/card.js | 591 | yes |
| app/web/js/diag-copy.js | 62 | yes |
| app/web/js/find.js | 291 | yes |
| app/web/js/format.js | 145 | yes |
| app/web/js/fuzzy.js | 115 | yes |
| app/web/js/images.js | 181 | yes |
| app/web/js/made-files.js | 87 | yes |
| app/web/js/mark-time.js | 35 | yes |
| app/web/js/marks.js | 107 | yes |
| app/web/js/md.js | 165 | yes |
| app/web/js/official.js | 8 | yes |
| app/web/js/path-links.js | 63 | yes |
| app/web/js/plain-click.js | 22 | yes |
| app/web/js/preview.js | 241 | yes |
| app/web/js/report-replies.js | 44 | yes |
| app/web/js/row-state.js | 51 | yes |
| app/web/js/table-fit.js | 25 | yes |
| app/web/js/transcript.js | 1021 | yes |
| app/web/js/tween.js | 82 | yes |
| app/web/test/connection.test.js | 74 | yes |
| app/web/test/contrast.test.js | 22 | yes |
| app/web/test/diag-copy.test.js | 27 | yes |
| app/web/test/escape.test.js | 71 | yes |
| app/web/test/format.test.js | 119 | yes |
| app/web/test/fuzzy.test.js | 36 | yes |
| app/web/test/md.test.js | 117 | yes |
| app/web/test/official.test.js | 13 | yes |
| app/web/test/path-candidate.test.js | 29 | yes |
| app/web/test/preview.test.js | 26 | yes |
| app/web/test/report-replies.test.js | 80 | yes |
| app/web/test/row-state.test.js | 63 | yes |
| app/web/test/stub-dom.js | 19 | yes |
| app/web/test/transcript.test.js | 162 | yes |

34 files, 4444 lines.

## Functional behavior
- F1: The log is a list of keyed blocks `[key, html]`. A render builds all blocks, then patches the DOM by key. A block is replaced only when its signature (HTML with ticking spans blanked) changed. Open `<details>` and open diffs carry over. Evidence: transcript.js:353-461 (itemsHTML), 747-767 (renderLog), 909-939 (patchChildren, carryState), format.js:50 (still). Status: active.
- F2: A turn reads as: your prompt band, Claude's text, folded step runs ("3 Bash commands", click to expand), subagent waves, a Files changed block, a "Worked for X, done hh:mm" line. Evidence: transcript.js:153-181, 321-342, 353-461. Status: active.
- F3: Step expansion shows the command and the first 20 lines (4 KB) of the result. "Show all N lines" asks the backend (`toolOutput`); the full text is kept in `fullOut`. Edit, MultiEdit and Write expand to a diff cut at 20 lines. Evidence: transcript.js:67-150. Status: active.
- F4: Files changed uses net patches. A command and its exact reverse (merge, then merge --abort), and edits whose lines cancel, drop out with their bare files. Evidence: transcript.js:261-316; test "Files changed leaves out files with no net change". Status: active.
- F5: A file line shows new or +N -M. The counts toggle the diff in place, cut at 20 lines. The name opens a preview, the browser or the OS app. The loupe reveals in Finder. Files the backend lists as gone are grey with no link. Evidence: made-files.js:35-87. Status: active.
- F6: Preview is a read-only highlighted file view (backend bat output, max 5000 lines / 2 MB, preview.ts:14-15), with its own find, gutter marks for lines Claude changed, and a Details diff. It restores after a reload and a theme change. Evidence: preview.js:11-246. Status: active.
- F7: Transcript Find (⌘F): backend `find` over the whole view. Hits are taken in 8 ms slices, a key cancels the running search, and only matches within one screen of the view are highlighted (CSS Custom Highlight API). Next and Previous load earlier pages and open folds. Evidence: find.js:1-291 (cat-n offset: this file starts at its line 1). Status: active.
- F8: Needs-you card: questions (one at a time, Back and Next, a note per question, "Something else..."), permission (Allow once, Allow for this chat, Don't allow with a reason), plan (Approve, Ask for changes). Another app's ask is read-only. A failed send keeps every pick. Evidence: card.js:195-271, 498-577. Status: active.
- F9: An answered card stays in the log as a read-only card. An answered permission collapses to one quiet fold line. The log holds the screen still while a permission answer is on its way (`held`, `tail`, `room`). Evidence: card.js:273-408, transcript.js:768-870. Status: active.
- F10: A shell, monitor, detached process, Claude's foreground Bash or your `!` run opens in the pane. The pane has a header, a terminal box, a live line or an end line, and earlier output on request. Your `!` run takes keys while its pty runs. Evidence: bg-view.js:1-250. Status: active.
- F11: `!` commands render on the prompt band, with a run row from runs.js. A live run is placed in time order. Evidence: transcript.js:462-509. Status: active.
- F12: Queue: messages sent during a turn show as one block at the log's end, under the live line. "Send now" slides to the newest band (180 ms layout tween). A message sent while idle shows at once as a normal prompt. Evidence: transcript.js:511-549. Status: active.
- F13: The live line is derived from state: Thinking, a named running step, a command with the shell mark, Tidying up, Trying again (n of m) with a countdown, No sign of progress, Waiting. Evidence: transcript.js:550-630. Status: active.
- F14: Claude's reply to a helper's report gets an "On the report from X" line. The reply is the first message over 2 lines after the report. A message of yours in between means no reply. Evidence: report-replies.js:27-44, transcript.js:345-350, 440. Status: active.
- F15: Inline code that looks like a path is asked about once per render (`resolvePaths`, max 200). Existing ones become links; missing ones are retried after 30 s. Evidence: path-links.js, md.js:20-29. Status: active.
- F16: Markdown renderer: code blocks with a copy button on replies, tables with column kinds, nested lists, quotes, bold, links, `[Image #N]`. Every prefix of a streaming reply must render. Evidence: md.js:39-148; test "every prefix of a reply renders". Status: active.
- F17: Tables fit their reply in three steps: wrap the text column, wrap the first column, scroll sideways. Refit on width change, fold toggle and font load. Evidence: table-fit.js. Status: active.
- F18: Image thumbnails and viewer: backend thumbnails (`&thumb=1`) for sized ones, lazy load, fit and 100% zoom, pan, step through a row. A 404 becomes an "Image gone" tile. Evidence: images.js. Status: active.
- F19: Hover on a row's mark for 300 ms shows its time. Marks are not clickable. Evidence: mark-time.js. Status: active.
- F20: Running marks keep their phase across rebuilds: animation startTime is pinned to 0 on the document timeline. Evidence: marks.js:88-107. Status: active.
- F21: Fuzzy matcher, a port of nota's fzf v2, with accent and case folding and multi-word AND. Used by the slash menu and Past chats (composer.js:17, past-chats.js) and by the backend Open list (sessions.ts:27 imports `../../web/js/fuzzy.js`). Evidence: fuzzy.js. Status: active.
- F22: "Copy what happened": asks `events`, words them, and writes the clipboard from a promise so the click gesture holds. Evidence: diag-copy.js. Status: active.
- F23: Row state: the sidebar row word and mark derived from backend state. Evidence: row-state.js:30-51. Status: active.
- F24: Plain-click guard: a click acts only when no text was selected and no double-click follows (300 ms wait). Evidence: plain-click.js. Status: active.
- F25: Keyed line tweens (open height, fade) and a 5 s finish grace for the sidebar and rail. Evidence: tween.js. Status: active.
- F26: A message from another Claude session shows as a card ("Message from <name>"). The name is a link when Plumie has that chat. Evidence: transcript.js:49-52, 205-211. Status: active.
- F27: A SendMessage step shows as "to "<name>": summary". A reply to a helper or a peer links to its chat or helper. Evidence: transcript.js:123, 216-230. Status: active.
- F28: A connection's steps count by the connection's name ("looked in calendar"). Evidence: transcript.js:156-166, 188-202. Status: active.
- F29: `data-fg` marking of a foreground Bash or Agent (isFg, fgMark, onLive, liveFg) from the old b,b key. Evidence: transcript.js:35-42, 561. No CSS rule uses `data-fg` (grep of app/web/css: none). Only page checks read it (web/dev/cdp/background.mjs:60-173, motion.mjs:199). Status: unclear. Likely legacy of Synopia's keyboard modes, which Plumie removed (docs/requirements.md:381). See Q1.
- F30: A "f, f" interrupt leaves an `aside` item: the live line struck through, "set aside for your messages". Evidence: transcript.js:439, 476-479, 481-489. Backend still writes it (session.ts:1302, transcript.ts:1086). The trigger is the interrupt-keeping-queue route. Status: unclear (see Q1).

## External facts and quirks
- X1: A WKWebView on http://127.0.0.1 is a secure context, so `navigator.clipboard.writeText` works from a click. Code: transcript.js:940-950. Source: docs/WKWebView and AppKit.md ("Page platform facts"), cited in the code; unverified here.
- X2: An Enter the page acts on must be `preventDefault`'ed, or WKWebView hands it to AppKit, which beeps. A letter key left alone beeps too. Code: card.js:553-555, preview.js:236. Source: code comment.
- X3: WebKit runs a transform animation of a box on the compositor, but shapes inside an `<svg>` restyle on the main thread. Marks are therefore separate `<svg>` boxes. Code: marks.js:7-10. Source: docs/WKWebView and AppKit.md "Marks move as boxes", cited; unverified here.
- X4: A rebuilt element's CSS animation starts from zero. Pinning `startTime = 0` keeps all marks in phase. Code: marks.js:88-107. Source: code comment, docs.
- X5: An image that failed while off the document never fires `error`; it ends `complete` with no `naturalWidth`. The sizing loop catches it. Code: images.js:40-47. Source: code.
- X6: A thumbnail of a transcript image comes from `/api/image?...&thumb=1`, scaled to 240 px high. A full image decoded by a web view is about 16 MB for a Retina shot. Code: images.js:18-23. Source: code comment (backend thumbs.ts).
- X7: A `toLocale...String` call builds a new formatter each time. A cached `Intl.DateTimeFormat` per pattern and clock setting cut about a third of a render's script at 2,000 items. The 12/24-hour setting comes in as `window.PLUMIE_CLOCK24` because the web view cannot see macOS's setting. Code: format.js:53-67. Source: code comment (measured 2026-12-09).
- X8: `scheduler.yield` is used when present, else `setTimeout 0`, to slice the find. Code: find.js:151-154 in the file's own numbering (about line 90). Source: code.
- X9: The SDK's `tool_progress` carries only elapsed time, so a driven session's running step says "Output shows when it finishes". Code: transcript.js:125-131. Source: sdk.d.ts SDKToolProgressMessage, cited.
- X10: The CLI's AskUserQuestion result text is `"q"="a" notes: ...` joined, ends "Read the answers carefully", and a multi-select joins picks with ", ". `parseAnswers`, `parseNotes` and `splitAnswer` parse it. Code: md.js:150-165, card.js:312-325. Source: code and tests.
- X11: The CLI's ExitPlanMode answer text is "Approved" or "Changes: ...". An AskUserQuestion turned down reads "doesn't want to proceed". Code: card.js:329-344. Source: code, test "decision 50".
- X12: The page's HTML preview of a monitor counts events, not bytes. `outEnds` counts UTF-8 bytes for a shell and events for a monitor. Code: bg-view.js:41-54. Source: code.
- X13: `CSS.highlights` and `Highlight` are the mark mechanism; the code falls back to nothing (no marks) when absent. Code: find.js:86 (own numbering 24), preview.js:149. Source: code.
- X14: Official doc URLs (code.claude.com/docs/en/setup, authentication, mcp), "checked 2026-12-03". Code: official.js:4-8. Source: pinned by test; vendor page not re-checked here. unverified; check: curl the three URLs.

## Doc and code inconsistencies
- D1: bg-view.js:36 says `outFrom` serves "the view request after a reload (ui-state.js)". ui-state.js never calls it (grep: only bg-view.js:37). The comment is stale and the export is dead.
- D2: fuzzy.js:2-3 says the folder list and the model picker match with it. Only composer.js:17 and past-chats.js (comment) reference fuzzy.js in app/web/js; the backend uses it too (sessions.ts:27). The folder list and model picker claims are unverified: check folder-list.js and the model menu code.
- D3: transcript.js:35 is a comment about "a foreground Bash or Agent still running: b, b" placed above `REPLY`. The `isFg` line it describes is at 38. transcript.js:45 is a comment about a start_session step above peerHTML's own comment; `startedHTML` is at 53. Misplaced comments. Comments at 1000 ("b, b") and 438 ("f, f") describe keys the docs say Plumie no longer has (docs/requirements.md:381).
- D4: made-files.js:12-13 says `files.ready`, the state's `ready` and `fileRead` "stay for Synopia's backend and go unused here". They are still live: protocol.js:80 (`fileRead`), protocol.js:124 (ACTIONS), made-files.ts:3-9 (ready). The backend carries them. Doc is right; the code to remove stays until Synopia's backend is no longer a target.
- D5: row-state.js:23-24 says "Synopia's own 'Waiting' also asks the writer and counts scheduled jobs". Synopia's code is no longer the reference once it is deprecated; the sentence explains a difference from an app that is going away.
- D6: transcript.js:29 and docs cite "P1.3, P7.2" and "R5.x". Two id spaces (R from Synopia's requirements.md, P from plumie-requirements.md) are mixed across all comments. Requirement ids will change in the rearchitecture.
- D7: card.js:1 says the card renders "the oldest pending request"; the code also renders a held (stopped or failed) send's ask (card.js:183-190, 440-441). The header omits the held-card path.
- D8: transcript.js:746 says `logBuilds` serves "flicker.mjs". Verified: app/web/dev/cdp/flicker.mjs exists. No mismatch.
- D9: find.js header (own line 4-5) says "The backend searches... (find.ts)". Not re-verified here.

## Assumptions to revalidate
- A1: Item ids are unique per conversation, and a block key is `<kind>:<id>` or the id itself. find.js `keyId` strips only `you|bang|ans`. Baked in: find.js:193 (own numbering), transcript.js:378. If a block kind gets a new prefix, find silently stops matching it (see B1).
- A2: HTML sniffing picks block keys. `whole.startsWith('<div class="ans-card')`, `'<div class="prompt setting"'`, `'<div class="ln peer"'`. Baked in: transcript.js:378. Any class-order change in the builders breaks keys, which breaks keyed patching and find.
- A3: The backend sends the last 160 items and `earlier` returns 160 more. Baked in: transcript.js:717. The 160 must match backend `view(last = 160)` (transcript.ts:494).
- A4: A `stream` frame arrives at most every 50 ms and replaces only the last block (renderStream). Baked in: transcript.js:873-890. If other blocks change on a stream frame, they are not drawn until the next full render.
- A5: `toolUseId` is unique across sessions. `answeredHere` and `unanswered` key by it alone. Baked in: card.js:281, 303. A re-asked tool_use id in a resumed turn would be hidden until reload (unverified; check the SDK on resume).
- A6: `#conv` and `#log` exist at module load. Baked in: transcript.js:633 (`document.getElementById("conv")`), find.js:279 (own numbering), table-fit and images observers on documentElement. A test needs stub-dom.js to import these modules.
- A7: Mark animations are the only CSS animations inside `.ind`. Baked in: marks.js:92-98.
- A8: Chrome-style `contain`, `content-visibility` are not used. Baked in: absence in app.css (grep). The log is laid out whole.
- A9: `md()` is pure, so caching is safe. Baked in: md.js:40-48. True now; an option that depends on session state would break it.
- A10: One viewed conversation at a time. Module-level singletons: `room`, `tail`, `held`, `chasing`, `fullOut`, `stepAsked`, `earlierAsked`, `onLive`, `rowOf`. A second pane or a window per chat needs them per view.

## Bugs
- B1 [medium]: Find cannot locate a non-queued peer message. transcript.js:378 gives a non-queued peer block the key `peer:<uuid>` (`<div class="ln peer"` matches only when not queued; queued is `ln peer mid`, so it falls to `bang:<uuid>`). find.js keyId (own line 193: `/^(you|bang|ans):/`) does not strip `peer:`, and peerHTML has no `data-item`. Scenario: a hit on the text of a message from another session -> `elsOf(id)` is empty -> the match counts but is never marked or scrolled to. Backend item id is the bare uuid (transcript.ts:840). Verify with a page check (unverified).
- B2 [low]: path-links.js `applyPathState` (path-links.js:45-48) re-creates `known.get(m.sid)` for a session the page left, because `known.delete(sid)` ran on switch (line 24). A late reply re-adds a map that is never cleaned. Scenario: switch chats right after a render -> one stray map per switch, each up to 200 paths. Memory only.
- B3 [low]: card.js `heldOf` (183-190) mutates a send's state (`failed` -> `stopped`) inside a getter called from `renderCard` and `withPending` paths. Scenario: reading the held card from a code path that is not a render changes what the card shows. No failure seen; a side effect in a getter.
- B4 [low]: tween.js:67 `graceSeen` removes an item only when it is later seen as not running. A running item that disappears from the list (chat closed while running) stays in the set for the page's life. Memory only.
- B5 [low]: made-files.js:21 and transcript.js:80 `openDiffs` and `fullDiffs` never shrink; keys include the block key and path, so every opened diff stays. Memory only, small.
- B6 [low]: marks.js:107 `animationstart` listener (capture, document) calls `syncMarks()` (walks `document.getAnimations()`) once per started animation. Scenario: a render that adds 50 marks fires 50 `animationstart` events, so 50 full walks in one frame, besides the single rAF walk at 100-105. Performance bug, not a visible one.
- B7 [low]: images.js `sizeWaiting` (39-47) repeats every frame while any non-sized thumb exists in the document. A thumb whose image never loads or fails (a server stall) keeps a per-frame `querySelectorAll` running. Scenario: one stalled thumbnail -> 60 document queries per second for as long as it hangs.
- B8 [low]: mark-time.js:30 listens for `mouseleave` on `document`. `mouseleave` does not bubble and, on `document`, fires only when the pointer leaves the window in some engines. The tip then relies on the `mouseover` change to hide. Unverified; check in WKWebView: show a tip, move the pointer out of the window.
- B9 [low]: card.js `fit()` runs on every `renderCard`, including the early-return path at 446. It re-wires every plan card in the log (`wireDone` writes `maxHeight` then `drawBar` reads `clientHeight`/`scrollHeight`). Scenario: a chat with several answered plans -> a layout per plan card per render. Cost grows with plans in the loaded window.

## Dead code, leftovers, stale comments
- L1: bg-view.js:18 imports `termOn`; unused in bg-view.js (grep: import only).
- L2: transcript.js:9 imports `bytes`; unused in transcript.js.
- L3: transcript.js:14 and 24 import from bg-view.js twice; 15 and 23 import from runs.js twice (`FIND_BTN`, `canStop, stopRun`). Merge.
- L4: bg-view.js:37 `outFrom` is exported and unused (D1).
- L5: format.js:31 `ago` exported; no importer in app/web/js (grep). card.js only has the word in a comment.
- L6: transcript.js:205 `peerChat` and 901 `toEnd` are exported; used only inside transcript.js. card.js `plainName` (38), `answerWords` (143), `askKey` (129), `remembers` (74) are exported and used elsewhere only by test-api.js or nowhere; check test-api.js before unexporting.
- L7: bg-view.js:223 `void runView;` keeps an unused parameter in `ownLogEntries`. Drop the parameter.
- L8: transcript.js `fgMark`, `onLive`, `liveFg`, `isFg`, `data-fg` (F29) have no CSS rule. Only page checks read them.
- L9: Duplicate helpers: `folderName` in card.js:39 and in state.js (imported by transcript.js:5); `connOf` in card.js:35 (returns the server key) and transcript.js:190 (returns the display name); `escHtml` in fuzzy.js:102 duplicates `esc` (format.js:3, also DOM-free); three different `lineHTML` functions (format.js:7, card.js:206, made-files.js:54).
- L10: Three "find" implementations: transcript Find (find.js), preview find (preview.js:148-218), terminal find (term.js). Preview and transcript find share only `findIn`; `rangesIn` (find.js) and `pvRange` (preview.js:189) both build Ranges across text nodes.
- L11: format.js:129-131 model-id example comments are fine (no forbidden model name rule applies outside final mode).
- L12: official.js:3 "checked 2026-12-03" is a date stamp with no re-check path.
- L13: tween.js header says "shared by the sidebar's sub-lines and the background panel's tree"; `inGrace` and `lineTweens` are used only by sidebar.js and rail.js. Naming fits.
- L14: transcript.js has a comment block at 745 ("Appends new blocks and replaces changed ones by key...") placed above `onFilesRedraw(...)` and `logBuilds`, not above `renderLog` (747). Misplaced.
- L15: transcript.js:128 refers to "decision 41" and several `(2026-11-26)` date tags; these refer to docs the rearchitecture will renumber.

### Synopia mentions and dependencies in these files
| Where | What | Becomes |
|---|---|---|
| made-files.js:2 | comment "as Synopia's Files changed row (R5.9)" | reword: "the Files changed row (FR id)" |
| made-files.js:6 | "as Synopia's folded steps" | "as the folded steps" |
| made-files.js:12-13 | `files.ready`, state `ready`, `fileRead` "stay for Synopia's backend and go unused" | delete the unused backend and protocol parts (made-files.ts `ready`, protocol.js:80 `fileRead`, ACTIONS) together with the comment; protocol VERSION bump |
| made-files.js:47 | "as Synopia's folded steps" | "as the folded steps" |
| marks.js:64 | "a watcher Synopia's 'monitor' (decision 42...)" | "the CLI's 'monitor'" |
| marks.js:2 | look is "prototype/app.html's" (the Synopia look source) | keep as a reference only if app.html stays; else name the Plumie prototype |
| md.js:59 | "as the prototype does" (prototype/app.html) | same as above |
| row-state.js:1, 3, 7, 12, 23-24 | "Synopia's marks and details", "Synopia's where they are plain", "Synopia's 'Your turn' and 'Idle'", "Synopia's own 'Waiting'" | describe the words and marks directly; drop the comparison |
| test/row-state.test.js:2-3, 15, 31, 42 | test names and comments "Synopia's Your turn and Idle show Synopia's still mark", "a running turn has Synopia's mark and details" | rename ("Your turn and Idle show the still mark, no word") |
| fuzzy.js:1, 8, 15, 87; test/fuzzy.test.js:1 | "nota's FuzzyMatch" | not Synopia; keep as attribution to another project (check its licence: unverified) |
| transcript.js (R-ids, "Plumie P..." ids, decision numbers throughout) | the R ids come from Synopia's docs/requirements.md | FR ids / the Plumie requirement ids after the rearchitecture |
| transcript.js:438, 128, 35, 1000; background.mjs | b,b / f,f key names from Synopia's keyboard modes | remove with F29/F30 once the user decides (Q1) |

None of these files has `window.__synopia`, `SYNOPIA_*`, `--app`, `identity.ts` or `same-backend.sh`. No dual-backend rule is encoded here. Cross-boundary dependency worth naming: the backend imports `../../web/js/fuzzy.js` (sessions.ts:27), so a page file is also backend code.

## Improvement areas
Severity and evidence for each item.

### Hot paths and repeated work
- I1 [high]: Every `renderLog` rebuilds the HTML of every loaded item, then runs `still()` (a regex over the block's HTML) on each. `logEntries` -> `itemsHTML` (transcript.js:353-461, 699-714) -> `patchChildren` (909-929). The comment at 873-876 measured 20-100 ms at 2,000 items; only the stream frame was shortcut (`renderStream`). Any state or items frame still takes the full path. ui-state.js trims the window back to 160 items after TRIM_MS at the end (ui-state.js:193-196 comment), which bounds the common case. A chat read from far above the end keeps all loaded pages. Evidence of per-render work: `md()` for each reply, `placeBangs`, `placeAsides`, `withPending`, `withAnswered`, `reportReplies`, `netPatches` (O(turn steps squared) in `undoes` at 289), all per call. Seam: cache a block's HTML by (item object identity, the few state inputs) so unchanged items skip building.
- I2 [high]: The `md()` cache (md.js:49) is an LRU of 1000 entries and is also filled by list items (md.js:117 recursion: each list item calls `md`). A render loops over all N items in order; when the distinct texts exceed 1000 the LRU evicts the entry it will need next, so the hit rate falls to 0 (cyclic access on an LRU). With 800+ Claude replies plus the list items inside them this is reached. Fix: bound by bytes, not count, and keep list-item fragments out of the cache.
- I3 [medium]: Memory of the md cache is bounded by count, not size. A 100 KB reply holds its source (the key) and its HTML. 1000 such entries is hundreds of MB worst case (md.js:43-49). Typical replies are small; risk is a pasted-log chat.
- I4 [medium]: `el._sig` holds each block's full HTML string next to the DOM that was built from it (transcript.js:916-919, 884). Store a short hash instead. Roughly doubles per-block memory.
- I5 [medium]: Forced layouts in one render. `ui.atEnd(log)` reads before the patch (751); `qHeadAt` reads rects before (753) and after (544, in tweenQueueHead) the patch; `fitTables` reads `clientWidth` on each fresh block with tables (table-fit.js:10-13); `atEndAgain` reads `scrollHeight` (868); `ui.note` reads anchors (869). At least three synchronous layouts of the whole log per render, with no `content-visibility`/`contain` on blocks (grep of app/web/css finds only `.fx-dv` and `.rail`). Add `content-visibility: auto` with `contain-intrinsic-size` on `.log-inner > *` (find, scroll anchoring and `getBoundingClientRect` binary search in find.js markNear need a page check) and read once.
- I6 [medium]: Three document-wide MutationObservers (images.js:48, marks.js:102, path-links.js:41) fire on every childList change anywhere. The 1 s ticker sets `textContent` on every `[data-live]`, `[data-age]` and `[data-until]` that changed (main.js:211-216), which is a childList mutation, so each observer wakes every second while a running line is on screen. path-links runs `document.querySelector("#log code[data-pc]:not([data-pr])")` which scans the whole log when none match; images runs `document.querySelector("button.thumb:not(.sized)")`, same. Narrow the observers to `#log` and ignore single text-node swaps. (The ticker's effect on observers is inferred from main.js; unverified: count observer callbacks in a page check.)
- I7 [medium]: Terminal output. `applyOutput` on a prepend re-feeds the whole held text into the terminal (bg-view.js:72-73). `outEnds` rescans the whole held text after every append (41-54) and ui-state.js:242 calls it on each `note` while a run is on screen. A busy shell is O(output) per frame. Keep line ends incrementally.
- I8 [medium]: `fuzzy.js` per keystroke: `prepare` runs three regex tests per character (`charClass`, line 16) and `fold` runs `normalize("NFD")` per character (25) for every candidate text, and `matchTerm` allocates `m * W` arrays (35). The backend runs it over every past session for the Open list (sessions.ts:27). Cache `prepare(text)` per row, and use a code-point table for ASCII.
- I9 [low]: find.js `firstBelow` calls `elsOf(id)` for every id with matches (own line 168-175). `elsOf` filters with `a.some(o => o !== el && o.contains(el))` (O(n squared) per id) and sorts by `compareDocumentPosition`. Cost grows with the hits per answer (capped at 10,000).
- I10 [low]: preview.js builds 3 nodes per line for up to 5000 lines (15,000 nodes) and `pvFind` creates a Range per hit with a tree walk each (189-198). Acceptable; a find on a one-letter query makes thousands of Ranges and `getBoundingClientRect` in `pvFirstBelow` (214-218) per hit.
- I11 [low]: tween.js:48 reads `n.getBoundingClientRect()` inside the per-line loop between `animate()` writes (layout thrash per tweened line). The panels rebuild their markup on every render (tween.js:3-4), so each render re-creates all animations.
- I12 [low]: card.js `fit()` per `renderCard` (B9). `renderCard` runs after every `renderLog`/`renderConv` (transcript.js:675).

### Unbounded caches, buffers, per-session memory
- I13 [low]: Module Maps and Sets that only grow during a page's life: `fullOut` (transcript.js:67; cleared for other sessions on a view change, not within one; each "Show all" holds the whole result), `stepFull` (bg-view.js:182, same), `openDiffs` (transcript.js:80), made-files.js:21 (two Sets), `imageSizes` and `failedImages` (images.js:10-11), `answeredHere` (card.js:281, holds plan text and questions per answer), `refocused` (card.js:433), `graceSeen` (tween.js:67), `known` in path-links.js:11 (one Map per visited session, never evicted on leaving), `fmts` (format.js:58, tiny). None is large alone; together they are the only page memory that survives a chat switch without a trim.
- I14 [low]: `outs` (bg-view.js:22) holds the whole loaded output of the run on screen as a JS string and again in the terminal's scrollback (term.js, not audited here). "Show earlier output" grows both without a limit.
- I15 [info]: Per-session item memory is bounded elsewhere (state.js `keepOnly`, ui-state trim); not part of these files.

### Reliability and structure
- I16: Mutable module singletons are set as side effects of pure-looking calls: `onLive` (transcript.js:41, set in `logEntries` 703), `rowOf` (60, set in `itemsHTML` 354). `itemsHTML` is exported and tested directly; a test or a second caller sees whatever the last call left. Pass them as arguments.
- I17: `itemsHTML` is one 110-line closure with 12 locals acting as a turn state machine and key sniffing (A2). Split into: classify item -> block descriptor `{key, html}`; turn bookkeeping; files and "Worked for" flush.
- I18: Scroll choreography (`room`, `tail`, `held`, `chasing`, `holdStill`, `fillTail`, `dropTail`, `releaseRoom`, 768-870) is 100 lines of interlocking module state tied to renderLog's end. It is the part most likely to regress and has no unit seam; page checks cover it.
- I19: HTML as strings for everything, then `template.innerHTML` per block. Escaping is correct and tested (escape.test.js), but the safety rests on every builder calling `esc`. A tagged template that escapes by default would remove the class of error.
- I20: No unit tests for card.js (interaction), find.js, images.js, bg-view.js, made-files.js interactions, path-links.js, tween.js. Only builders and pure functions have Node tests. Page checks (outside this aspect) cover the rest.
- I21: 45 parameters of module-level coupling: transcript.js imports 28 names from state.js alone and from 20+ modules. `card.js`, `bg-view.js`, `made-files.js` and `rail.js` all call back into transcript.js through setter hooks (`onAnswered`, `onSending`, `onFilesRedraw`, `onSession`, `runView` passed as an argument) to avoid import cycles (AGENTS.md rule). The hook set is the real interface of the log.
- I22: `test/stub-dom.js` is a single global stub that grows with every module that touches the DOM at load. Modules with load-time `document.getElementById(...).observe(...)` (find.js, transcript.js) cannot be imported in Node; moving the wiring into an `install()` function (as `installMarkTimes` does) would let the tests import them.
- I23: Two parallel copies of the 20-line cut in diff views (transcript.js:80 `DIFF_LINES` and `openDiffs`; made-files.js:21 `fullDiffs`), toggled by different keys (`diff:<id>` vs `<block>|<abs>`). One "Show all" state owner would remove the duplicate.

### Proposed split of transcript.js (1021 lines)
| Range | Responsibility | Proposed module |
|---|---|---|
| 1-32 | imports (28 names from state.js; 20+ modules) | each new module imports only what it uses |
| 33-62 | shared constants, `peerHTML`, `startedHTML`, session hook | `log/blocks-small.js` (peer, started) |
| 64-150 | step expansion: `runView`, `stepHTML`, `showAll`, `applyToolOutput`, `fullOut`, `stepAsked` | `log/step-view.js` (owns `fullOut`, `stepAsked`, `openDiffs`) |
| 151-230 | folded run line `toolsHTML`, word table, `connOf`, `stepCount`, `peerChat`, `sentTo`, `objOf` | `log/tools-line.js` plus `log/step-words.js` (pure; testable) |
| 231-316 | diffs and Files changed: `diffHTML`, `diffBox`, `netPatches`, `filesHTML` | `log/diff.js` (pure, `netPatches` and `lineCounts` have tests) |
| 318-350 | subagent waves and report line | `log/waves.js` |
| 351-461 | `itemsHTML`, the turn state machine | `log/items.js` (returns `[key, html]`; no module state) |
| 462-519 | bash mode, aside placement, `placeBangs`, live bang | `log/bang.js` |
| 511-549 | held, sent, queued bands; Send now tween | `log/queue.js` |
| 550-630 | live line, phase words | `log/live-line.js` (pure from `s`, `A`) |
| 632-714 | frame (`renderConv`, `renderHeader`), `logEntries` | `conv.js` (mounts the view) |
| 715-742 | earlier pagination, `renderLogKeepingPlace` | `log/earlier.js` |
| 743-767 | `renderLog` | `log/render.js` (orchestrates patch, scroll, cards) |
| 768-870 | scroll choreography: room, held, tail, `atEndAgain` | `log/scroll.js` (owns `room`, `tail`, `held`, `chasing`) |
| 871-906 | `renderStream`, `toEnd` | `log/render.js` |
| 908-939 | `patchChildren`, `carryState` | `log/patch.js` (pure DOM, testable with a DOM stub) |
| 940-1021 | click, toggle and link handlers, `copyCode`, `toBlock`, `markJump` | `log/events.js` with `install()` |

Seams to keep stable: the `[key, html]` block contract, `still()`, the setter hooks to card.js, and the keys list in find.js `keyId`.

## Interfaces
- Exposes (transcript.js): `conv`, `renderConv`, `renderHeader`, `renderLog`, `renderStream`, `renderLogKeepingPlace`, `loadEarlier`, `toEnd`, `applyToolOutput`, `clearAsked`, `onSession`, `itemsHTML`, `filesHTML`, `netPatches`, `heldHTML`, `peerChat`, `logBuilds`. Block contract: `.log-inner > [data-key]`, with keys `you:`, `bang:`, `ans:`, `peer:`, `run:`, `wave:`, `files:`, `done:`, `day:`, `perm:`, `wait:`, `na:`, `q:`, `queue`, `live`, `stream`, `earlier`, `held:`.
- Exposes (card.js): `renderCard`, `resetCard`, `qaHTML`, `askOf`, `withPending`, `withAnswered`, `extAsk`, `pendingAsk`, `answeredLocal`, `inDock`, `onAnswered`, `onSending`, `permSending`, `doneHTML`, `permLineHTML`, `doneOfAsk`, `doneOfPlan`, `doneOfStep`, `wireDone`, `qstate`, `askKey`, `remembers`, `answerWords`, `plainName`.
- Exposes (bg-view.js): `shownBg`, `leaveRuns`, `outFrom`, `outEnds`, `lineAt`, `applyOutput`, `applyTerm`, `applyStepOutput`, `loadEarlierOutput`, `titleWithCrumb`, `bgHeaderHTML`, `bgLogEntries`, `FIND_BTN`, `typesTo`, `runDockHTML`, `syncRunDock`.
- Exposes (others): find.js `openFind`, `closeFind`, `applyFound`, `stepFind`, `findKey`, `findShown`, `findState`, `findPace`, `FIND_BTNS`; format.js (all time, duration, model, cron and `markAt` helpers, `still`, `live`, `age`, `until`); fuzzy.js `match`, `rank`, `marked`, `terms` (also imported by the backend, sessions.ts:27); images.js `thumbsHTML`, `thumbHTML`, `showViewer`, `viewer`, `viewerKey`, `imageUrl`; made-files.js `filesBlockHTML`, `openFile`, `onFilesRedraw`; mark-time.js `installMarkTimes`; marks.js `ind`, `kind`, `KG`, `kindCount`, `kindTitle`, `MARKS`, `sessionMark`, `kindKey`, `bgMarkKey`; md.js `md`, `linkText`, `pathCandidate`, `colKinds`, `colAlign`, `parseAnswers`, `parseNotes`, `COPY_BUTTON`; official.js `OFFICIAL`; path-links.js `applyPathState`; plain-click.js `plainClick`; preview.js `previewClick`, `restorePreview`, `showPreview`, `previewRetheme`, `previewShown`, `previewKey`, `findIn`, `pv`; report-replies.js `reportReplies`, `lineCount`; row-state.js `rowState`, `cmdTimer`; table-fit.js `fitTables`, `watchTables`; tween.js `lineTweens`, `graceScan`, `inGrace`, `onGraceEnd`; diag-copy.js `copyWhatHappened`, `applyEvents`, `diagText`, `HINT`, `HOW`.
- Consumes: state.js (store, current, view, cur, requestsOf, waitingOf, queuedOf, agentsOf, agentById, bgById, ownBg, keepOnly, nowish, signInFor, isEmptyChat, folderName); connection.js (`request`, `send`, `act`, `TOKEN`); ui-state.js (openSteps, `leave`, `requestView`, `holding`, `atEnd`, `note`, `afterLog`, `jumpTo`, `expectReset`, `useCards`; also calls back `outEnds`, `lineAt`, `showViewer`); rail.js (`bgOf`, `bgState`, `renderRail`); runs.js; composer.js; chat-head.js; folder-list.js; new-chat.js; mcp-panel.js; trouble.js; rules.js; toast.js; term.js; theme-switch.js; protocol.js (via connection.test.js). Backend frames the page reads: `items`, `stream`, `output`, `term`, `toolOutput`, `found`, `preview`, `events`, `resolvePaths` replies.
- Concurrency: one page thread. Timers: find 150 ms debounce and 8 ms slices (yield between), plain-click 300 ms, mark-time 300 ms, `room` 300 ms, jump mark 1500 + 600 ms, copy check 1500 ms, tween rAF/Web Animations, the 1 s ticker in main.js. Observers: three document-wide MutationObservers (images, marks, path-links), one on `#conv` and one on `.log-inner` for find, a ResizeObserver per mounted log (table-fit) and one on `#conv` (card.js `watchFit`). Backend replies arrive on the WebSocket and render synchronously inside `onMessage` (coalescing is not in these files; unverified: check main.js `render` for batching).

## Open questions for the user
- Q1: Keep the `data-fg` mark (b,b) and the `aside` line (f,f)? Plumie has no single-letter keys, `data-fg` has no CSS rule, and only background.mjs and motion.mjs read it. Recommendation: remove `data-fg` code and its checks; keep `aside` only if the Esc-keeping-the-queue interrupt (session.ts:1302) is reachable from a Plumie button, else remove with the backend route. Check: grep Plumie's buttons for `interruptKeepingQueue` callers.
- Q2: fuzzy.js is imported by the backend (sessions.ts:27). Recommendation: move it to a shared folder (not under `web/js`) so the page and the backend both import it from a neutral place.
- Q3: Should `files.ready`, `fileRead` and the Dock badge count (made-files.ts:3-9) be deleted now that Synopia is deprecated? Recommendation: yes, with a protocol VERSION bump (protocol.js:8).
- Q4: Add `content-visibility: auto` on log blocks to cut layout cost? It needs page checks for find, scroll anchoring and the jump marks. Recommendation: try it behind one page-check run, since the log has no virtualization.
