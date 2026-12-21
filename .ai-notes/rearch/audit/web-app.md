# Audit: web-app

Scope: the page shell, store, connection, UI-state persistence, composer, header, sidebar, rail, lists, keys, dnd, terminal, test API. Not here: transcript.js, card.js, bg-view.js, preview.js, format.js and the other `app/web/js` files (other aspects). Nothing was run (no page checks).

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/web/index.html | 33 | yes |
| app/web/package.json | 1 | yes |
| app/web/js/chat-head.js | 293 | yes |
| app/web/js/composer.js | 619 | yes |
| app/web/js/connection.js | 129 | yes |
| app/web/js/dnd.js | 138 | yes |
| app/web/js/folder-list.js | 311 | yes |
| app/web/js/folder-pick.js | 28 | yes |
| app/web/js/keys.js | 90 | yes |
| app/web/js/main.js | 226 | yes |
| app/web/js/mcp-panel.js | 186 | yes |
| app/web/js/mem-line.js | 14 | yes |
| app/web/js/mode-list.js | 98 | yes |
| app/web/js/model-list.js | 114 | yes |
| app/web/js/new-chat.js | 28 | yes |
| app/web/js/past-chats.js | 166 | yes |
| app/web/js/rail.js | 181 | yes |
| app/web/js/rules.js | 177 | yes |
| app/web/js/runs.js | 99 | yes |
| app/web/js/sidebar.js | 175 | yes |
| app/web/js/state.js | 208 | yes |
| app/web/js/term.js | 140 | yes |
| app/web/js/test-api.js | 90 | yes |
| app/web/js/theme-switch.js | 34 | yes |
| app/web/js/theme.js | 9 | yes |
| app/web/js/toast.js | 8 | yes |
| app/web/js/trouble.js | 133 | yes |
| app/web/js/ui-state.js | 537 | yes |

28 files, 4265 lines.

## Functional behavior
- F1: One WebSocket to `/ws`, auth frame with `?token`, every server frame schema-checked (`problem(SERVER, m)`), bad frames dropped with a console warning. Evidence: connection.js:62-78, 102-113. Status: active.
- F2: Reconnect with backoff 0.5 s doubling to 8 s; "Reconnecting…" line shown only after a first open; close code 4001 means token refused, no retry. Evidence: connection.js:114-128, main.js:224. Status: active.
- F3: Protocol version gate on `hello`: newer daemon reloads the page once per version (sessionStorage `plumie.reloadedFor`); older or none shows "Updating…" and retries; same version after that reloads. Evidence: connection.js:68-100. Status: active.
- F4: Actions (`act`) carry an id `aN`, wait for `ack`; refused with a toast while down; a loss before ack toasts and calls `done(false)`; `quiet` suppresses toasts. Evidence: connection.js:44-60, 79-85, 117-122. Status: active.
- F5: Store holds sessions (Map), layout, menu per cwd, harness per cwd, pending requests per sid; `current`/`view` have one writer (state.js). Evidence: state.js:9-19, 105-119. Status: active.
- F6: Only the viewed conversation keeps its items; other sessions and agents are emptied when a view mounts (RAM fix 2026-11-30). Evidence: state.js:183-188. Status: active.
- F7: Message dispatch switch handles 26 frame types (hello, session, started, removed, items, output, term, agents, background, pending, stream, layout, menu, toast, toolOutput, found, recent, mcp, claude, events, harness, memory, picked, folderState, preview, pathState, restore, update). `creds` is ignored on purpose. Evidence: main.js:46-162. Status: active.
- F8: 1 s ticker updates `[data-live]`, `[data-age]`, `[data-until]` text in place and re-renders the sidebar/rail when a run's card comes due. Evidence: main.js:206-217. Status: active.
- F9: UI state (current, view, theme, added folders, Past chats, folder list, preview, viewer, per-session scroll/earlier/folds/steps/draft/cards) is sent as `ui {patch}` 300 ms after the last change (2 s cap), at once on hidden/pagehide; applied from the first `hello`; a reconnect resends all. Evidence: ui-state.js:1-12, 462-522, 531-537. Status: active.
- F10: Scroll restore: anchor (block key + pixel offset, or `bottom`), earlier pages reloaded up to 20 tries, jump-to-block up to 50 pages, give-up after 5 s. Evidence: ui-state.js:126-141, 355-419. Status: active.
- F11: "What you saw" tracking (item on screen 1 s while focused) and the "New since" line above the first unseen block. Evidence: ui-state.js:216-343. Status: active.
- F12: Window trim: a log with more than 320 items, at its end for 1.5 s, asks for the last 160 again. Evidence: ui-state.js:199-214. Status: active.
- F13: Drafts per session (text, cursor, pasted images) kept across view switches and reloads; images stored by the backend as files, bytes sent once. Evidence: ui-state.js:93-114, 479-522. Status: active.
- F14: Message box: Enter sends, Shift+Enter newline, `/` opens the Actions list (chat actions then commands, fuzzy), `!` starts bash mode, pasted images get `[Image #n]` tags (PNG/JPEG, 5 MB each, total cap from protocol.js), refused sends come back to the box. Evidence: composer.js:28-244, 378-434, 524-584. Status: active.
- F15: Typed commands handled by the page: `/model`, `/mcp`, `/cd [path]`, `/rename name`, `/rules`; a bare harness skill name is rewritten through `menu.aliases`; a name not in the menu is refused as terminal-only. Evidence: composer.js:64-79, 409-419. Status: active.
- F16: Box button row: Actions, Send to background, Stop, Send/Run; view with no box gets Stop for a run or foreground step. Evidence: composer.js:252-348. Status: active.
- F17: Terminal hold: a chat open in Terminal shows a line; Enter waits for take-back; any edit or Esc cancels. Evidence: composer.js:586-619. Status: active.
- F18: Folder list over the box (choose / continue / move), added folders list max 100 persisted in UI state, one gone-check per opening, folder picker through `webkit.messageHandlers.pickFolder` or backend fallback, Change folder after the first message asks first (`continueSession`). Evidence: folder-list.js, folder-pick.js. Status: active.
- F19: Chat header: title, Rename, Close chat with 4 s "Confirm?" when it would stop work, chat menu (Find, Rename, Move to group, Change folder, Model, Mode, Connections, Wake, Copy session ID), group list with New group. Evidence: chat-head.js. Status: active.
- F20: Model list (rows capped at 40, per-model thinking level) and mode list (6 modes, "Skip all permission checks" marked risky). Evidence: model-list.js:34, mode-list.js:13-20. Status: active.
- F21: Sidebar: groups and Others from backend layout, rows with sub-lines of the rail tree, group Edit (rename, up/down, remove), double-click rename, tweens for sub-lines. Evidence: sidebar.js. Status: active.
- F22: Drag and drop of rows and group headings with pointer events, gaps between groups open while dragging, intents sent as acts. Evidence: dnd.js. Status: active.
- F23: Rail (background work panel): tree of agents, shells, monitors, crons, "Reports to read", Past (newest 50 + the one on screen), Stop on stoppable runs; chat bg line with Hide/Show. Evidence: rail.js. Status: active.
- F24: Past chats view: search with 120 ms debounce, id search, one gone-check per row on screen, open past or switch to open chat. Evidence: past-chats.js. Status: active.
- F25: Connections panel per chat (status, sign in/out, reconnect, enable/disable, details, copy what happened), "Signed in" fades after 2.6 s. Evidence: mcp-panel.js. Status: active.
- F26: Plain errors: failed connection line at the step, signed-out line with Try again, Claude Code missing screen. Evidence: trouble.js. Status: active.
- F27: Rules line and card (decide one at a time, or list all findings), merged wording field. Evidence: rules.js. Status: active.
- F28: xterm.js terminal for a shell view: one at a time, 10,000 lines scrollback, 1 MB raw stream per run kept only for the run in view, theme follows light/dark, find in terminal. Evidence: term.js. Status: active.
- F29: Keyboard: one capture-phase dispatcher with layers (preview, viewer, Past chats, Connections, drag), ⌘N, ⌘W, ⌘F, ⌘⇧[ ], Esc order, printable keys go to the box or terminal. Evidence: keys.js. Status: active.
- F30: Theme: first paint from localStorage `plumie.theme` (theme.js), stored choice from `hello`, Alt-click follows system. Evidence: theme.js, theme-switch.js. Status: active.
- F31: Memory-low line, update-ready footer line, toast (3.6 s). Evidence: mem-line.js, main.js:176, toast.js. Status: active.
- F32: Test API `window.__plumie` (frozen): getters return copies, `inject`, `spy`, `render`, `redraw`, `resetTweens`. Evidence: test-api.js:38-89. Status: active (test-only surface).
- F33: URL hooks `?agent=` and `?open=` for tests. Evidence: connection.js:17, main.js:179-188. Status: experimental (test hooks).
- F34: `#hash` selects a session by id prefix on first hello. Evidence: state.js:113-116. Status: active.

## External facts and quirks
- X1: A key left to WKWebView with no handler makes AppKit beep. The page takes Enter/Esc in the group-name field and every printable key when no field or terminal can take it. Code: sidebar.js:131-132, keys.js:70-73, mcp-panel.js:178-186. Source: code (docs/WKWebView and AppKit.md named in comment, not re-read).
- X2: WebKit does not focus a clicked button, so blur never fires; menus close on `mousedown` capture instead. Code: chat-head.js:241-242, model-list.js:94-95, mode-list.js:83-84. Source: code.
- X3: `selectionchange`/`toggle` events arrive a task after the click, so a fold changed just before a view switch can be missed; `keepFolds` rereads all `details` on leave. Code: ui-state.js:447-457. Source: code.
- X4: Native HTML5 drag is unreliable on buttons in WKWebView; dnd.js uses pointer events. Code: dnd.js:1-2. Source: code comment.
- X5: Shell bridge `window.webkit.messageHandlers.pickFolder.postMessage({})` returns the path or null; absent in a browser, then the backend's `pickFolder`/`picked` fallback. Code: folder-pick.js:10-20. Source: code.
- X6: `window.PLUMIE_CHATS_DIR` is injected by the shell (from env) or by the page checks; default `~/Plumie`. Code: folder-list.js:28. Source: code. The Swift side was not read: unverified; check by grepping app/shell for `PLUMIE_CHATS_DIR`.
- X7: xterm.js 6.0.0 vendored at `app/web/vendor/xterm`; documented API only. Code: term.js:1-9. Source: code comment.
- X8: The daemon serves page files itself; during an update the old daemon serves new page files, so a hello of another protocol version is caught before the schema check. Code: connection.js:5-9. Source: code comment.
- X9: The CSP arrives as a header from server.ts, not a meta tag. Code: index.html:28-30. Source: code comment; unverified (check backend/src/server.ts).
- X10: A paste in WKWebView gives `clipboardData.items` of `image/*`; images read with FileReader to a `data:` URL; object URL for thumbnails. Code: composer.js:492-499. Source: code.
- X11: Time zone and locale: `toLocaleDateString("en-GB")` in rules.js:33, `[]` locale (system) in past-chats.js:42, "en-US" for line counts in runs.js:61. Mixed locales for dates. Source: code.

## Doc and code inconsistencies
- D1: AGENTS.md:24 says page checks act through `window.__synopia`; test-api.js:38 and the check scripts (app/web/dev/cdp/gap.mjs:21) use `window.__plumie`. Doc side changes.
- D2: AGENTS.md:24 says "no import cycles". Not checked across the whole graph. main.js:3 and ui-state.js:34-39, rules.js:22-24, trouble.js:131-133, new-chat.js:11-13 use injected hooks to avoid cycles, which shows the rule is enforced by hand. Unverified; check with a madge-style scan of app/web/js.
- D3: ui-state.js:86 says the Open list is "Past chats, stored under its old name": the UI-state key is still `openList` (ui-state.js:28, 472). Code keeps the old name on purpose; the comment is current, the name is a leftover (see L2).
- D4: chat-head.js:88-95 comment (`actsHTML`) lists menu items "Find, Rename, Change model, Change mode, Connections and Copy session ID"; the code also has Move to group, Change folder and Wake (chat-head.js:87). The comment at 70-77 is stale.
- D5: main.js:153 comment says "`creds` isn't shown: Plumie leaves the typed sign-in refresh out (R2.3)". The page does drop it (no case), but connection.js:75 schema still accepts it. Unverified whether protocol.js SERVER still lists `creds`; check app/web/js/protocol.js.
- D6: state.js:1-4 says a session is `{id, title, now, cwd, prs, state, model, effort, items, total, agents, background, stream}`; blankSession adds `outbox` (state.js:126) and the page reads `bangs`, `detached`, `crons`, `bang`, `gone`, `peer`, `reach`, `mem`, `mode`, `modes`, `newFolder`. Comment stale.
- D7: connection.js:61 says `on: { message(m), open(), close(wasOpen), refused(), toast(text) }`; main.js:222-223 `close` ignores its argument. Fine; no mismatch beyond an unused parameter.

## Assumptions to revalidate
- A1: One page per backend at a time ("the last one to write wins", ui-state.js:11-12). A second window or tab overwrites stored UI state. Breaks if Plumie ever opens two windows.
- A2: Frame order: `hello` before any other frame, and a `memory` frame follows `hello` (main.js:52). If memory frames precede hello the store is reset by applyMemory.
- A3: `hello` carries `ui` once; `uiLoaded` set on the first (ui-state.js:50). A page reload resets it. If the backend sent `ui` late, the default view would flash.
- A4: A session's id starts with `new-` iff it has no Claude session yet (state.js:89-90, chat-head.js:52, composer.js and others). Backend id scheme change breaks empty-chat, copy-id and want.new logic.
- A5: `items` of every non-viewed session are empty (state.js:183). Any page code that reads `s.items` of a session other than `current` sees nothing: `waitingOf` (state.js:101) then lists every outbox message as waiting for such a session; `isEmptyChat` relies on `s.total` for the same reason (state.js:90).
- A6: Log DOM shape: `#log > .log-inner > [data-key]` blocks, one under another in time order (ui-state.js:145-179, binary search needs monotonic tops). A layout with floats, columns or sticky blocks breaks `firstWhere`.
- A7: `act()` always gets an ack or a socket close. No timeout (connection.js:49-56). A silent backend leaves `fl.busy`, `rc.sending`, `waiting` set for good.
- A8: `document.hasFocus()` and `visibilityState` are reliable in WKWebView for the "seen" timer (ui-state.js:264).
- A9: `crypto.randomUUID` may be absent; fallback exists (composer.js:24). `crypto.getRandomValues` assumed (ui-state.js:42).
- A10: Elements by id exist at import time: `conv`, `groups`, `past-chats`, `new`, `theme`, `upd`, `conn`, `mem-low`, `toast` (folder-list.js:279, chat-head.js:238, model-list.js:77, mode-list.js:70, sidebar.js:151, dnd.js:93, past-chats.js:166, new-chat.js:28, theme-switch.js:33). Module imports cannot move before body parse; index.html defers the module.
- A11: Display names typed in the page, `rules.js` strings "Your CLAUDE.md" (rules.js:32): the one file compared is CLAUDE.md. A second compared file changes the words.
- A12: Model effort values are lowercase words capitalised by `charAt(0).toUpperCase()` (model-list.js:21).

## Bugs
- B1 [medium]: Sidebar and rail are rebuilt as whole HTML on every frame, and a rebuilt node restarts its CSS animations. `sidebar.js:121` does `el.innerHTML = html` with no "same html" guard; `rail.js:177` does `old.outerHTML = html`. The chat bg line has the guard (rail.js:160, "the same line keeps its marks moving"), which shows the known cost. Scenario: a `session` frame for any chat (main.js:72) while another chat's turn runs -> every running mark in the sidebar restarts its spin phase and loses hover/focus; the rule "running things always move" shows as a visible jerk. Also see I1.
- B2 [medium]: `act()` has no timeout. connection.js:49-56 puts the id in `waiting` and never expires it while the socket stays open. Scenario: backend drops an ack (bug or slow handler) -> folder list stays `busy` (folder-list.js:244-250), rules card `sending` (rules.js:126), `acting()` never returns to 0 for the page checks.
- B3 [low]: Per-session page state is rekeyed only for `uiS`, `sentSess`, `drafts`, `openSteps` and `qstate` (main.js:167-173, ui-state.js:524-529). Not rekeyed: `cards` is (via qstate alias), but `mcp frames` (mcp-panel.js:20), `trouble.asked/broken/raw` (trouble.js:21), `signInFor` (state.js:23), `mp.sid`, `fl.sid`, `rn/gp/hm/ml/cc/rc.sid`, `returned` (composer.js:353), `takeoverWait.sid` keep the old `new-…` id. Scenario: a new chat gets its real id with Connections or Rename open -> the panel closes or asks again; a take-back wait on the old id is lost.
- B4 [low]: Closed sessions leak page state. ui-state.js:509 deletes `uiS`, `sentSess`, `drafts` for a closed sid but `openSteps` (ui-state.js:32), `cards` entries of that sid (ui-state.js:486-491 never reached), `frames` in mcp-panel.js:20, `mp.details/signing/signed`, `trouble.*`, `signInFor`, `stored` (ui-state.js:25) stay. flush also keeps enumerating them (ui-state.js:506). Grows with every chat closed in a long-lived window.
- B5 [low]: model list draws 40 rows (`slice(0, 40)`, model-list.js:34) but ↓/↑ and pick walk the full `items()` (model-list.js:104-107, 70). With more than 40 models the selection leaves the drawn rows.
- B6 [low]: term.js:52-60: when a stream passes 1.25 MB it is cut to the last 1 MB by characters, so the cut can land inside an escape sequence or a surrogate pair, and the terminal is reset and rewritten whole. Scenario: a chatty shell -> every 250 KB of output rewrites 1 MB into xterm (4x amplification), scroll position lost, colours wrong until the next reset sequence.
- B7 [low]: chat-head.js:88: `actsHTML` (a string builder) calls `endConfirm()` which writes to the DOM (`paintClose`, `say`) and creates `#close-say` (chat-head.js:90, 108-113, 145-150). Scenario: a render while the DOM is half built paints the old header's button; order-dependent.
- B8 [low]: trouble.js:41-58 and 61-82 mutate state while building HTML (`trouble.broken`, `signInFor`, `trouble.asked`, `was.fixedAt`). The sidebar row word "Needs you, sign-in" (read in row-state.js, not in my files) depends on the log having rendered first. Scenario: a chat shown in the sidebar but not current never gets the word until it is opened.
- B9 [low]: ui-state.js:73 the draft image read has `.catch(() => {})` only on fetch; a failed blob read leaves `a.data = null` forever, and `imagesOf` then toasts "still being read" on every send (composer.js:385) with no way out except removing the image.
- B10 [low]: composer.js:363-364 restoreTexts builds `url` as the `data:` URL; `free()` calls `URL.revokeObjectURL` on it (composer.js:230): harmless but wrong. The `data:` URL doubles memory (url and data hold the same string).
- B11 [low]: dnd.js:116 moves the ghost with `left`/`top` on each pointermove (layout, not compositor). Same file clears drop classes with a 6-selector `querySelectorAll` on every move (dnd.js:17, 117).
- B12 [low]: past-chats.js:33 initial `openList` has no `scrollTimer` field, added later (past-chats.js:64). Harmless; shape drifts from its declaration.
- B13 [low]: connection.js:98 `otherVersion` calls `ws.close()` while `ws` may be mid-handshake; `onclose` then schedules `open` again, fine; but `conn.textContent = "Updating…"` is never reset to "Reconnecting…" if the page stays (version matches again reloads, so only a loop of other versions keeps it). No user effect found.

## Dead code, leftovers, stale comments
- L1: term.js:111-112 `blurTerm`, `sendKeys` exported and used nowhere in app/web/js, web/dev or backend/test (grep). Dead.
- L2: ui-state.js:28, 85-86 and 472: the UI-state field `openList` and `past-chats.js` export `openList` still carry the old name; "stored under its old name" is a rename left half done. Keep only if the stored state in users' `state.json` needs it.
- L3: Exports used only inside their own file: `watchSeen`, `drawNew` (ui-state.js:261, 318), `samePath`, `showFolderList`, `resolvePath` (folder-list.js:50, 54, 178), `UNREACHABLE`, `closeStops`, `closeHeadMenu` (chat-head.js:45, 118, 185), `bgLineHTML` (rail.js:149), `showPastChats` (past-chats.js:45), `LABEL`, `actionsOf`, `hideMcp` (mcp-panel.js), `modelListShown`, `modeListShown`, `termLines`. `railHTML`, `rowHTML` are exported only for app/web/test/escape.test.js (comments say so). `export` can go on the rest.
- L4: state.js:90 `=>!!s` spacing; state.js:11 `data` kept in sync by `syncData` after each change (an array copy per session frame).
- L5: rail.js:174-176 two comments in a row, the first ("the panel coming or going…") has no code under it; it belongs to the line below.
- L6: composer.js:30-31 comment "the commands by name, then the one matcher" with no code under it; the code is at :57-60.
- L7: composer.js:244 `ui.useBox`, card.js:25 `ui.useCards`: injected objects replace what a normal import would give; kept to avoid cycles (design, not dead).
- L8: main.js:153 comment about `creds` frames: the page ignores them via `default: break`.
- L9: package.json is `{"type":"module"}` only: marks the folder as ESM for node tests.
- L10: Dev-only paths in shipped page: `folder-pick.js` backend fallback and `?agent=`/`?open=` hooks (main.js:179-188, connection.js:17), `window.PLUMIE_CHATS_DIR` read.

## Improvement areas
- I1 [medium, perf/draw]: Sidebar full innerHTML rebuild on every `session`/`agents`/`background`/`pending`/`layout` frame (sidebar.js:121; main.js:72, 115, 121, 126, 135). Mechanism: each rebuild recomputes `rowState` and the whole sub-line tree for every row, then re-tweens. Fix direction: skip when the html string is equal (as bgline does, rail.js:160), then patch per row keyed by `data-id`.
- I2 [medium, perf]: Rail rebuilt whole on every `items` frame while a turn runs (main.js:91 `render("log","card","header","rail")`; rail.js:173-177). `itemsOf(s)` is rerun by `mainTree` (once per sidebar row), `bgCounts`, `hasBackground`, `railHTML`, `scanGrace` (twice per frame: sidebar.js:94, rail.js:95) and the 1 s ticker (main.js:209 via `cardsDue`). `bgAll(s)` rebuilds arrays with `stepBg` scanning every item of the viewed chat on every call (state.js:50-57, 76), uncached, unlike `ownBg`/`detachedBg` (WeakMap). On a 2,600-item chat that is one pass per call, many calls per frame. Memoise per session per frame, or cache `stepBg` on `items` identity plus `background`.
- I3 [medium, perf]: Per-keystroke work in the box: `ta.style.height = "auto"` then read `scrollHeight` (composer.js:477, 95) forces a synchronous layout of the dock (and its `:has()` rules, per composer.js:319-320 comment) on every key. Use a mirrored hidden element or `field-sizing: content` (check WKWebView support: unverified, settle with one scripted check).
- I4 [medium, perf]: Actions list redraws all rows via innerHTML on each key and arrow, with `rank()` over every command and skill, no cap (composer.js:106-114, 59). With 100+ skills each ArrowDown rebuilds 100+ nodes plus `scrollIntoView`. Update `aria-selected` in place for arrow moves; cap or window the rows.
- I5 [medium, RAM]: Terminal scrollback 10,000 lines (term.js:16). The comment gives about 2.4 KB per line at 200 columns, so about 24 MB for one terminal, plus the raw 1 MB-char stream (about 2 MB as UTF-16) per run in view. Disposed on leave (term.js:21-24), so bounded to one; flagged because it is the largest single object on the page. Settle the real number with one heap measurement.
- I6 [medium, RAM]: Drafts hold pasted images twice or three times per non-visible session: object URL blob, `data:` base64 string (+33%), and restored drafts add a fetched blob (ui-state.js:73, composer.js:494-497, 363). No cap on count or bytes at paste time; caps only apply at send (composer.js:382-395). `stored` Set (ui-state.js:25) never shrinks. Cap at paste; drop `data` once `stored` has the id and refetch on send.
- I7 [low, perf]: `ui.changed()` is wired to six document events in capture phase (ui-state.js:458: input, click, keyup, focusin, focusout, toggle) plus `selectionchange`; each call does `clearTimeout`/`setTimeout`. `flush` (ui-state.js:501-522) then stringifies top-level state and every session's `scroll`, `earlier`, `folds`, `steps`, `draft`, `cards` to compare with what was sent, for every sid ever seen (B4). Mark dirty fields instead of diffing by JSON of everything.
- I8 [low, perf]: Scroll handler on `document` capture (ui-state.js:435): each `#log` scroll event runs `note()` -> `anchor()` (binary search, 2 `getBoundingClientRect` per probe) + two `JSON.stringify` + `watchSeen()` (`onScreen` loops visible blocks, `since` Map). Fine per event but unthrottled; use `requestAnimationFrame` coalescing.
- I9 [low, perf]: `afterLog` rebuilds a Map of all `#log .log-inner > [data-key]` blocks on every log render when any fold exists (ui-state.js:427); `blocks()` already caches the list (ui-state.js:149-159). `firstUnseen` walks all blocks (ui-state.js:301). `drawNew` runs a `querySelectorAll` per render (ui-state.js:322).
- I10 [low, perf]: 1 s ticker runs three `document.querySelectorAll` over the whole document and `state.data.filter(rail.cardsDue)` (main.js:209-216), which calls `bgOf(s)` for every session. Cheap with a few chats, grows with chat count. Index live nodes once per render.
- I11 [low, perf]: Every global listener in these files is added once at import (no leaks), but `renderSide` re-sets `onclick`/`ondblclick`/`onkeydown` on every row per render (sidebar.js:124-134); use one delegated listener (as `sideEl.addEventListener("click")` already does at :154).
- I12 [low, structure]: Duplicated list code. model-list.js and mode-list.js share open/close/pick/keys/mouse/focusout almost line for line (model-list.js:44-114, mode-list.js:39-98); the chat menu, folder list, group list and Actions list repeat the "press keeps focus / press outside closes / focusout closes" trio (chat-head.js:240-248, model-list.js:94-101, mode-list.js:83-89, composer.js:168). One `popup()` helper would remove about 150 lines.
- I13 [low, structure]: HTML builders with side effects (B7, B8) and DOM-lookup-at-import (A10) make module order matter. Move `getElementById` into init functions called from main.js.
- I14 [low, reliability]: Add an ack timeout (about 15 s) in `act()` (B2) and jitter in the reconnect backoff.
- I15 [low, structure]: Module-level state objects exposed for the test API (`fl`, `rc`, `mp`, `openList`, `trouble`, `qstate`) are mutated from other modules (e.g. `want` in main.js:66-67, past-chats.js:152). One owner per piece of state (AGENTS.md rule) is kept loosely; `want` is written by main.js, new-chat.js, past-chats.js.

### Big-module maps (the aspect holds no module in the named three; its two largest are mapped)
ui-state.js (537 lines), proposed seams:
- 1-47, 48-90 header, `applyHello`, `afterRender`: stored-state intake -> `ui-persist.js` with 461-529 (`changed`, `top`, `sessionNow`, `flush`, `rekey`) and 531-537 (visibility, pagehide). About 130 lines.
- 92-114 `leave`, `enterComposer`, `held`, drafts Map: -> `drafts.js` with the draft part of `sessionNow` (479-483).
- 115-141 `requestView`, `expectReset`, `holding`, `resetIn`, `giveUp`, 344-419 `scrollTo`, `jumpTo`, `items`, `output`, `restored`: -> `view-restore.js` (restore state machine, the `restoring` and `jump` variables).
- 143-214 `blocks`, `anchor`, `firstWhere`, `note`, `trimLater`: -> `log-anchor.js` (DOM reads of the log, pure helpers). `scroll` listener 435-438.
- 216-343 `watchSeen`, `touchSeen`, `timeOf`, `firstUnseen`, `placeNew`, `drawNew`: -> `seen-line.js`.
- 420-457 `afterLog`, fold listeners, `keepFolds`: -> `folds.js` (or inside log-anchor).
Shared mutable state to hand through one small object: `uiS`, `restoring`, `jump`, `mounted` (from state.js).

composer.js (619 lines), proposed seams:
- 28-170 slash/Actions list (`attachMenu`, `commandsFor`, `ACTIONS`, `terminalOnly`, `unaliased`, `runOwn`) -> `actions-list.js` (the list is already a closure with a `menu` handle).
- 172-244 images (`attachments`, tags, `renderAttachments`, `free`, `flying`) -> `attachments.js`.
- 246-348 box button row (`syncActs`, `canInterrupt`, `bgSteps`, `ownFg`, `toBackground`, `stopClaude`) -> `box-row.js`.
- 350-376 `giveBack`, `restoreTexts`, `takeReturned`; 378-459 `imagesOf`, `sendMsg`, `sendNow`, `takeSent` -> `send.js`.
- 524-584 bash mode -> `bash-mode.js`; 586-619 terminal hold -> `terminal-hold.js`; 461-522 `mountComposer`, `mountGone` stay as the thin coordinator.
Cycles to watch: `syncActs` is called from all of these; `takeoverWait` and `sent` are module variables shared by send, takeover and mount.

## Synopia mentions and dependencies (these files)
- S1: composer.js:81, 86, 125 comments "Synopia's slash menu", "as in Synopia". Becomes: plain description ("the slash menu").
- S2: sidebar.js:19 "as Synopia's (R4.2)"; sidebar.js:37-40 quotes "There was nothing wrong with left sidepanel in Synopia."; sidebar.js:133 "as Synopia's". Becomes: comments without the predecessor; keep the dated author quote only if wanted, reworded as a Plumie decision.
- S3: mcp-panel.js:1 "Synopia's MCP panel, FR-BOX-05, R5.15". Becomes: Plumie requirement id only (needs the new requirements numbering).
- S4: The R-numbers and FR ids in comments (R4.2, R5.13, R7.1, FR-HAR-03, FR-HAR-06, FR-BOX-05) are Synopia's `docs/requirements.md` / `functional-requirements.md` ids across about 40 comments in these files. Becomes: Plumie's own ids once the docs are merged; a mapping table is needed.
- S5: `Plumie P*` and `decision N` references point at docs/plumie-requirements.md and are Plumie's own: keep.
- S6: No `SYNOPIA_*` env var, no `--app` or identity switch, no same-backend.sh and no `window.__synopia` in these 28 files (grep). The page already uses `window.__plumie` (test-api.js:38), `plumie.theme` and `plumie.reloadedFor` storage keys, `PLUMIE_CHATS_DIR`.
- S7: Outside these files: AGENTS.md:24 still names `window.__synopia` (see D1); AGENTS.md "same-backend.sh" lines and "Working on Synopia" title are in the docs aspect.
- S8: Page strings are Plumie's ("Plumie is reconnecting…", index.html title "Plumie"). index.html:18-19 heading and aria are Plumie. state.js:33-35 `agentName` strips a "For review: " prefix as "a developer convention Plumie doesn't ship": a Synopia-era workaround, keep or drop as a decision.
- S9: Dual-backend rule: the page speaks protocol.js (shared with the backend); there is no Synopia identity in the page. Once Synopia is gone the "same backend" constraint on `protocol.js` disappears; version number `VERSION` (connection.js:12) is the only coupling.

## Interfaces
- Exposes: `main.js` (entry; no exports). `state.js` store and helpers (`store`, `data`, `current`, `view`, `mounted`, `cur`, `select`, `selectView`, `pickCurrent`, `apply*`, `keepOnly`, `bgAll`, `agentName`, `needsFolder`, `isEmptyChat`, `harnessOf`, `signInFor`, `memory`). `connection.js` (`connect`, `send`, `request`, `act`, `acting`, `tap`, `TOKEN`, `hooks`). `ui-state.js` (`useLog`, `useBox`, `useCards`, `requestView`, `expectReset`, `holding`, `resetIn`, `items`, `output`, `afterLog`, `afterRender`, `leave`, `enterComposer`, `note`, `anchor`, `atEnd`, `jumpTo`, `changed`, `flush`, `openSteps`, `newId`, `held`, `from`). `composer.js` (`mountComposer`, `syncActs`, `syncTakeover`, `syncGone`, `focusBox`, `restoreTexts`, `takeSent`, `unattach`, `stopClaude`, `escapeBox`, `leaveBash`, `paintBash`, `canSendNow`, `sendNowNow`, `attachments`). `sidebar.js` (`renderSide`, `KEYS`, `onPick`, `onRendered`, `shownGroups`, `groupOf`, `closeSession`, `tweens`, `rowHTML`). `rail.js` (`renderRail`, `railHTML`, `mainTree`, `bgCounts`, `bgLineHTML`, `cardsDue`, `scanGrace`). `chat-head.js` (`headHTML`, `keepFields`, `onHeadChange`, `registerHeaderSlot`, `closeChat`, `endConfirm`, `escapeHead`). `folder-list.js` (`renderDockOwn`, `fl`, `askFolder`, `changeFolder`, `focusList`, `hideFolderList`). `past-chats.js` (`want`, `openList`, `applyRecent`, `pastChatsKey`). `mcp-panel.js` (`mp`, `mcpOf`, `showMcp`, `toggleMcp`, `connAction`). `rules.js` (`rc`, `rulesLineHTML`, `rulesCardHTML`, `wireRules`, `onRulesChange`). `runs.js` (`bgState`, `canStop`, `stopRun`, `ownRun`, `ownRowHTML`, `whoHTML`). `term.js` (`mountTerm`, `feed`, `keepStream`, `unmountTerm`, `focusTerm`, `termFind`). `test-api.js` (`installTestApi` -> `window.__plumie`). `toast.js` (`toast`). `theme-switch.js` (`themePref`, `themeSet`, `onThemeChange`).
- Consumes: `protocol.js` (VERSION, SERVER schema, `problem`, ACTIONS, image caps), `format.js` (`esc`, `hhmm`, `bytes`, `live`, `took`, `dur`, `left`, `tookLive`, `markAt`, `modelLabel`, `cronWords`), `marks.js`, `tween.js`, `row-state.js`, `transcript.js` (`renderConv`, `renderHeader`, `renderLog`, `renderStream`, `renderLogKeepingPlace`, `loadEarlier`, `clearAsked`, `applyToolOutput`, `onSession`, `logBuilds`), `card.js` (`renderCard`, `qstate`, `pendingAsk`, `askKey`), `bg-view.js` (`applyOutput`, `applyTerm`, `shownBg`, `outEnds`, `lineAt`), `preview.js`, `images.js`, `find.js`, `path-links.js`, `diag-copy.js`, `official.js`, `fuzzy.js`, `md.js`, `report-replies.js`, `mark-time.js`, `made-files.js`, vendor `xterm`, and the Swift shell's `pickFolder` message handler and `PLUMIE_CHATS_DIR`.
- Concurrency: one browser main thread; all handlers run on it. Timers: 1 s ticker (main.js), ui flush debounce 300 ms/2 s (ui-state.js), seen timer, trim timer 1.5 s, restore give-up 5 s, close confirm 4 s, toast 3.6 s, mcp "Signed in" 2.6 s + 0.4 s, Past chats search 120 ms, reconnect backoff. Observers: MutationObserver on `.log-inner` (ui-state.js:151) and on `<html data-theme>` (term.js:44), ResizeObserver on the terminal box and on the header (mcp-panel.js:88). No workers. Socket frames are handled one at a time in arrival order; FileReader and fetch callbacks (drafts, pasted images) arrive between frames.

## Open questions for the user
- Q1: Are the old `openList` UI-state field and the R-number/FR-id comments to be renamed in this rearchitecture, or kept so stored `state.json` and requirements links keep working?
- Q2: Is a second Plumie window (two pages on one backend) a goal? A1 and the drafts/UI-state design say no.
- Q3: Should `act()` get a timeout (B2, I14), and what text should the toast say?
- Q4: Keep the `?agent=` / `?open=` URL hooks and the `window.PLUMIE_CHATS_DIR` read as test-only, or move them to the test API?
- Q5: Is the "For review: " prefix strip in `agentName` (state.js:35) still wanted, now that Synopia is deprecated?
