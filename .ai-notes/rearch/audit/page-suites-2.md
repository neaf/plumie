# Audit: page-suites-2

Method note: 4947 lines in 26 files. Not read line by line. Read in full: the header comment of every suite, memory.mjs lines 60-201, resources.mjs 30-82, stream.mjs 60-129. The rest was scanned with grep (hooks, env vars, imports, sleep/until/raf/perf counts, Synopia mentions). Coverage is therefore "no" except where noted. Suite bodies need a second pass before a module split relies on the per-check detail.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| made.mjs | 295 | no (header + greps) |
| mcp.mjs | 243 | no |
| memory.mjs | 201 | partial (60-201 + header) |
| menu.mjs | 233 | no |
| modes.mjs | 87 | no |
| motion.mjs | 224 | no |
| peers.mjs | 103 | no |
| preview.mjs | 202 | no |
| queued.mjs | 404 | no |
| rail.mjs | 648 | no |
| replies.mjs | 145 | no |
| resources.mjs | 82 | partial (30-82 + header) |
| restore.mjs | 202 | no |
| sandboxes.mjs | 15 | yes (header; no checks) |
| schedule.mjs | 106 | no |
| scroll.mjs | 316 | no |
| sendnow.mjs | 158 | no |
| states.mjs | 116 | no |
| steps.mjs | 373 | no |
| stream.mjs | 129 | partial (60-129 + header) |
| tables.mjs | 117 | no |
| titles.mjs | 139 | no |
| tween.mjs | 207 | no |
| viewswitch.mjs | 47 | no |
| wake.mjs | 73 | no |
| words.mjs | 82 | no |

Checks per suite (count of `check(`): made 58, mcp 57, memory 7, menu 60, modes 18, motion 23, peers 12, preview 49, queued 69, rail 108, replies 18, resources 15, restore 51, schedule 19, scroll 50, sendnow 30, states 16, steps 63, stream 9, tables 15, titles 9, tween 32, viewswitch 9, wake 18, words 5.

## Functional behavior
Per suite: behaviours pinned, hooks, timing, perf. Ids F-<suite>. All status active unless noted. Evidence is the suite header (line 1-45 of each file) unless a line is given.

- F-made: Files Claude made under the reply: heading with kinds adding to total; one line per file (guide, link name, "in Desktop" outside folder, new or +N -M, loupe always drawn); no kind word, no Done reading/Copy file/Open, no sidebar line; name opens by kind (page/document to `open`, text to preview); changed-file preview "Claude changed N lines", Details/Hide details; lists folded by default, "(click to expand)", no "and N more files" (decision 38); fold by click/Enter/Space, kept over redraw and return; diff toggle in place, cut at 20 lines "Show all N lines"; gone file grey, no link; file name in Claude's text opens on click. Hooks: preview, sent, spy, current, render. Backend `--dry-run` (`open` logs branch). Shots made-*-<theme>.png. made.mjs:1-18.
- F-mcp: Connections list opened from chat header (and `/mcp`, not sent); row word/mark per state (Connected, Connecting, Needs sign-in, Not working, Off), buttons per state; "Shared by this folder"; Details raw error; Sign in/Cancel/Sign out/Reconnect/Turn off/on; "Signed in" fades; failed-step line with Reconnect, Open Connections, Copy what happened (no chat text, no path); no "MCP" word; `/unknowncmd` only in a terminal; terminal chat shows note, no buttons. Hooks: mcp, mcpFrame, folderList, head, sent, inject, mounted. Needs scripted SDK dev/scripted-sdk.ts with pretend `claude mcp login|logout`.
- F-memory: after forced GC, JS heap < 16 MiB (memory.mjs BOUND), heap not >10% up from cycle 2 to last, DOM nodes not >5% up, listeners not up; off-screen sessions hold no items (also subagents); Past draws newest PAST lines; coming back to a session lands within 1 px of the old place showing exactly one range (R3.9). Hooks: readiness, find, term, restoring, mounted, data, inject. Perf/RAM: HeapProfiler.collectGarbage x3, Runtime.getHeapUsage, Memory.getDOMCounters, renderer RSS via `ps`/`lsof` (macOS), optional Tracing memory-infra dump (PLUMIE_MEMORY_DUMP).
- F-menu: `/` first in box opens list, text narrows; Actions button opens unfiltered; picks run menu function or put `/<name> ` in the box; model picker with effort row (R3.7). Hooks: sent, mcp, folderList, find, spy, prompt, head, buttons.
- F-modes: Change mode… list headed "Mode", current marked, arrows/Enter/click pick, Esc sends nothing; pick sends `setMode`; risky mode worded as risky. Hooks: sent, spy, head.
- F-motion: every running mark (marks.js table, three colour sets) is linear, infinite, no alternate, no opacity animation; sub-line tween one run (height then linear fade), none under reduced motion; squares stay square 9-64 px; marks centred; app.css scanned for forbidden words (motion.mjs reads app.css by path). Hooks: inject, mark, marks, render, data. Shot motion-reduced.png.
- F-peers: messages between sessions render as "Message from <name>" quiet card, no envelope/socket framing, known name is a link, unknown plain text; SendMessage folds "Sent a message to <name>"; helper report "Report from <helper>" with wrapper stripped.
- F-preview: file preview overlay (R5.9): bat colours, line numbers, changed lines marked, first-change scroll, arrows/Home/End, letters ignored, find (button, Cmd+F, Enter, Shift+Enter, Prev/Next/Close, Esc order, outside click, typing after), Open in app; binary/HTML falls back to `open`; Alt-click on HTML nothing more; path links in replies (text to preview, image to app, folder via `open`). Hooks: sent, preview, spy, current, focused. 19 sleeps.
- F-queued: messages sent during a turn queue as bands below live line; one Send now on latest band; box placeholder counts; panel is one panel (header/log/box rows, 1px line); queue pinned at most half of panel; landing swaps places; band geometry (height, line breaks, text centred) stable through Send now moves and landing; third message + Esc returns text to box; send while idle shows at end, smooth scroll (jump with reduced motion), stays when scrolled up; queued image thumbnail opens viewer; one click Send now sends both. Hooks: cur, mounted, current, spy, sent, received, focused, data. Uses rAF sampling (queued.mjs:126, 297).
- F-rail: background panel tree (R7.1): Main + children, subagent shells/monitors a level deeper, guides, corner on last child, Past naming; shell/monitor opened in pane (R7.2): header, output, live, earlier output, wheel, letters/J/K inert, back, kept over reload, Stop on running cards and view rows (none on subagent); "To review" cards: click/Enter goes to report (earlier pages loaded, marked, kept over reload), "Mark reviewed" only marks, no report falls back; `/clear` (conversation_reset) keeps old cards, mark persists over reload, refused mark toasts (FR-REV-01). Largest suite, 108 checks, 29 sleeps. Hooks: view, term, current, inject, sent, render, focused, buttons, restoring, head, acting.
- F-replies: "Reports to read" card reads "Claude replied hh:mm", click lands on reply; two reports one reply = two cards each with "Got it"; "Claude didn't reply" opens report; "Claude is reading it" while busy; one short line doesn't count; "On the report from <helper>" headers, folded reports.
- F-resources: running marks animated as boxes (never shape in svg); 1 s ticker touches only spans whose text changed (3 s MutationObserver); main-thread TaskDuration < 50 ms/s over 5 s idle (resources.mjs:56-61); header shows "Memory 2.9 GB."/"640 MB." quiet; `memory` frame low=true shows one still line "Memory is low: chats use 9.4 GB. Largest: <title>, 3.2 GB." above session list, goes when pressure ends. Hooks: current, inject, data, marks, mark.
- F-restore: exact UI state returns after page reload and backend restart (R3.9): scroll, open tool group/step, draft + cursor + pasted image, half-answered card, "Something else…" field text, subagent view with file preview + scroll + find query, focus in box; send removes draft files; card answered while backend down is refused with toast, picks kept, answered when back. Restarts backend via execFileSync. Hooks: focused, attachments, restoring, preview, current, mounted, sent, view, spy, received, pastChats, cards, readiness, pending, layout, anchor.
- F-sandboxes: not a check; makes /tmp folders so sessions do not read "Folder gone" (R3.11). run.sh runs it per fixture except the folders suite. Folders under /Users/fixture need nothing.
- F-schedule: Stop hook lists two scheduled tasks; panel Main tree shows one still line each (clock, prompt, schedule in words), sidebar mirrors (name, clock); one-shot fires with no user message (task line with clock in gutter, reply, "Worked for"), line leaves tree; weekday task with nothing running shows no word (P8.2); last deleted leaves no panel.
- F-scroll: unseen views never scroll; "New since 2:14 PM" 1px line between last seen and first unseen item (seen = 1 s on screen focused, SEE=1300 ms scroll.mjs:128); cases bottom-follow, mid-way, away on Y, subagent view, hidden window, reload while away; shell view is a terminal with no line. Backend state is checked through a second socket (`backendHas`). 20 sleeps, Date.now timing (scroll.mjs:174,296).
- F-sendnow: Send now (R9.8, P3.5): absent with nothing queued; on latest band only; hidden while a card waits; typing keeps bands queued at half strength; keeps box focus; with draft sends one `sendNow` and empties box; backend route (foreground Bash to backgroundTasks) lands bands, Bash stays a step with shell card; unsupported for undriven sessions; interrupt route: live line struck through "set aside for your messages". Band geometry via bandShape/headPlace/offCentre helpers.
- F-states: R8.2 states from status.ts: queued, compacting, retrying, sign-in expired, no updates, waiting on background work, your turn, running a command; finished turn after auto-mode block shows no word; sidebar sub-lines nested as panel tree (R4.2). Hook: data.
- F-steps: tool steps (R5.6): Bash folds with neighbours ("2 Bash commands, read 1 file"), expand in place to command and output panel (outPanel helper); mixed fg/bg Bash + Monitor fold into one line; cards in panel while running (R7.1); shell view crumb "‹ <session title>"; `toolOutput` 20 lines + "Show all 32 lines"; one-line step at 2000 and 640 px; gutter marks inert, hover tip with time; running foreground Bash (tool_progress 42 s) "Running, 42s" ticking, no card, live line opens shell view; undriven session shows "Running" only; folded line height/pitch/colour equal across counts, both themes. Hooks: view(19), cur(16), inject(12).
- F-stream: long reply with three markdown tables streamed in 6-14 char deltas every 20 ms; live line "Thinking waiting for Claude" then "Thinking writing the reply"; tables show as tables while streaming; landed reply holds three; survives resize, scroll, session switch; reload of long session lands on oldest item. PLUMIE_PERF=1: trace budgets, no task over 200 ms, total work stream <= 16000 ms, reload <= 1500 ms (stream.mjs:70-74); needs `c.trace()` from cdp.mjs. Hooks: cur, mounted, current, restoring, anchor.
- F-tables: markdown tables (R5.10) at 1000 and 640 px: no wrap of numbers/short cells, number columns right aligned, separator colons win, 11px font, 1px row rule, never past reply (10-column scrolls in own box), prose wraps long token. Hooks: inject, current, cur. Shots tables-<width>-<theme>.png.
- F-titles: "Retitled" lines (R5.12c): three, last two "by you", none for first; placed after "Worked for" and before next prompt; no gutter mark; same after reload and backend restart; mid-turn Rename… and `/rename` name chat at once with no band/queue; custom command keeps band (Plumie decision 49). Restarts backend (execFileSync).
- F-tween: sidebar sub-line tweens (R8.1, R4.3, R4.4) sampled each rAF while sidebar re-renders every 40 ms: height opens then fade in; out then close; no jump; guide spans row each frame; end geometry equals fresh render; reduced motion instant; dragged row keeps dimmed state. Hooks: render, resetTweens, inject, data. Animation ids `side-line`, `rail-line` (tween.mjs:66,161).
- F-viewswitch: back from subagent sends `view` with `from` = oldest loaded item, gets one reset, asks for no earlier pages, log shows nothing stale in between (R3.9, R5.12a). Needs earlier.mjs fixture. Hooks: cur, restoring, current, spy, sent, received, from.
- F-wake: chat in state.json `peers` with no Claude running shows "Other chats can't reach this one until you send here or Wake it." and Wake in menu; Wake sends `wake` only, backend starts Claude with no message; hint and item go; chat that never talked has neither; Actions list Wake same. (Plumie decision 54.)
- F-words: visible text of main screens (chat list, sidebar, helper view, Open chat, Help, Connections) holds none of the word table's never-shown words or developer words; Details/Show steps closed; Claude/user text skipped. Only 5 checks but wide sweep. Hooks: mounted, data, current, pastChats, mcp, cur.

Cross-suite hook set the suites need kept by a page split (all verified present in js/test-api.js): acting anchor attachments buttons cards cur current data find focused folderList from head inject layout mark marks mcp mcpFrame mounted pastChats pending preview prompt readiness received render resetTweens restoring sent spy term view. Also DOM ids/classes the suites hard-code: #log .log-inner [data-key] #groups .row[data-id] #conv .c-head [data-head-menu] #head-menu #msg .dock .composer #log .qpin .q-now #log .prompt .md #mem-low #new-why .liveln .rail .past .pr [data-bg] [data-agent] [data-back] [data-earlier] [data-live] [data-age] [data-until] .tw table #log .earlier button.

## External facts and quirks
- X1: Headless Chrome drops the first key after a load and sends no animation frames when hidden or unfocused. Workaround in cdp.mjs (Shift no-op, focus emulation). Source: code (cdp.mjs, context only).
- X2: A forced GC is needed before reading JS heap: three `HeapProfiler.collectGarbage` calls. memory.mjs:measure. Source: code.
- X3: Renderer RSS is read with `lsof -ti tcp:<port>` then `ps` children with `--type=renderer`. macOS/BSD ps flags; fails to 0 on error (memory.mjs rss()). Source: code.
- X4: Streamed-table detection under load: a stream drawn between polls showed no table (2026-12-04), so a MutationObserver records the max (stream.mjs:~78). Source: code comment.
- X5: Perf budgets were measured at load average 16 (stream 11.4 s in 13 s trace, reload 0.46 s). Source: stream.mjs comment, docs/Page checks.md.
- X6: WebKit restyles and repaints shapes inside an `<svg>` on the main thread each frame; marks must animate as boxes (resources.mjs header, docs/WKWebView and AppKit.md "Marks move as boxes"). Note: the checks run in Chrome, so they pin the CSS structure, not WebKit behaviour. unverified in WebKit: measure with a Safari/WebKit timeline of the app.
- X7: The scripted SDK (dev/scripted-sdk.ts) pretends `claude mcp login|logout` and runs no process; resources injects `session.mem`/`memory` frames itself. Source: code.

## Doc and code inconsistencies
- D1: stream.mjs:7 says live line reads "Thinking waiting for the model"; stream.mjs:95 checks "Thinking waiting for Claude". Header is stale.
- D2: schedule.mjs:91-98 says "Plumie doesn't (6163d81)" count a scheduled job as waiting, yet the check at :98 still names "Synopia's still ring". Wording only; behaviour pinned is "no word, still ring".
- D3: made.mjs:7 and :123 cite "Synopia's Files changed row" and "Synopia's folded steps" as the design source; those docs are deprecated. Reword to Plumie's own spec.

## Assumptions to revalidate
- A1: memory.mjs BOUND 16 MiB heap and 5%/10% slack are tuned to the current fixture (K sessions, CYCLES). A rewrite that caches differently fails or passes wrongly. Check: run with PLUMIE_MEMORY_LOG=1 before and after.
- A2: resources.mjs "50 ms/s" idle bound and stream perf budgets assume a quiet machine; stream runs only via run.sh perf, never in `--page`. If the rewrite drops perf mode the budgets are lost.
- A3: scroll "seen" needs 1 s on screen plus focus; SEE=1300 ms is real time (scroll.mjs:128). Any change to the seen timer breaks it.
- A4: Suites assume the scripted SDK script format and `writeScript` (helpers.mjs). A backend rewrite must keep that dev tool.
- A5: DOM selectors listed above are the contract; a module split that renames ids breaks 25 suites at once.
- A6: rail/restore restart the real backend (stop, start on same state folder); backend must keep file-based state.
- A7: Hard-coded `/tmp/plumie-*`, `/Users/fixture` paths (made.mjs, memory.mjs `-tmp-plumie-memory`) assume the fixture home.

## Bugs
- none confirmed (suites not run; bodies not read in full). Candidates: B? memory.mjs rss() swallows every error to 0, so a failed RSS probe passes silently (RSS is only logged, not asserted: low).
- B1 [low]: memory.mjs:`rss()` returns 0 on any `ps` failure and `renderers = []` on `lsof` failure, so the "renderer MB" log silently reads 0. Scenario: lsof missing -> log shows 0 MB; no check depends on it.

## Dead code, leftovers, stale comments
- L1: stream.mjs:7 stale phrase (see D1).
- L2: Header comments in made.mjs:7, made.mjs:123, queued.mjs:183, rail.mjs:522, schedule.mjs:91,94,98, states.mjs:18,104, words.mjs:19 mention Synopia (see list below).
- L3: sandboxes.mjs is a fixture helper, not a check; listed among suites in the inventory.
- L4: usage lines use `run.sh <name>` or `node x.mjs` inconsistently (headers only).

## Improvement areas
- I1: Many suites use fixed `sleep()` (rail 29, menu 21, scroll 20, steps 20, preview 19). Each is a flake risk under load and a time cost. Replace with `until` on a page condition; the fake CLOCK in helpers.mjs is used by none of these 26 suites (grep `__clock|CLOCK` = 0 in all).
- I2: Perf coverage is thin: only resources (idle task time), stream (opt-in trace), memory (heap/DOM), tween and queued (frame sampling). No check of paint or layout cost for long lists (bigchat, find are other aspects).
- I3: Fixture builders repeat per suite (`new Date(Date.now()-60_000+s*1000)` inline in peers.mjs:22,26,46,53,54 and scroll.mjs:43-51 though `fresh()` exists in helpers.mjs).
- I4: rail.mjs (648 lines, 108 checks) and queued.mjs (404) bundle many topics; a module split should split them by panel/queue/review.
- I5: Screenshots use many env vars (PLUMIE_SHOTS, _SLASH_SHOTS, _MODE_SHOTS, _MARK_SHOTS, _MODEL_SHOTS), one convention would do.

## Interfaces
- Exposes: pass/fail lines through `c.print()` to run.sh; PNGs in state dir and `$PLUMIE_SHOTS`; `make` mode (fixture writers) for 14 suites: made, mcp, memory, peers, preview, queued, replies, schedule, scroll, sendnow, steps, stream, titles, wake (plus sandboxes).
- Consumes: cdp.mjs `connect`, `load`, `ev`, `until`, `check`, `key`, `mouse`, `trace`, `onEvent`, `print`; helpers.mjs (records, writeScript, running, terminal, elsewhere, outPanel, bandShape, shapeMoved, headPlace, offCentre, spySent, serverSend, clickOn, fromHeadMenu, keyTable, boxButtons, png, shot); `window.__plumie` (js/test-api.js); backend with `--dry-run`, scripted SDK, state.json fixtures; env PLUMIE_CHROME_PORT, PLUMIE_CDP_THEME, PLUMIE_CHATS_DIR, PLUMIE_CDP_STEPS.
- Concurrency: each suite is one Node process driving one headless Chrome page over CDP; suites can run in parallel (run.sh), PLUMIE_PERF suites one at a time. memory.mjs reads process table of its own Chrome.

## Synopia mentions in these 26 files
No `__synopia`, `SYNOPIA_*` env var or "Synopia" code identifier in them: window hook is already `__plumie`, env vars are `PLUMIE_*`. Only prose comments:
- made.mjs:7 "Synopia's Files changed row": reword to "the Files changed row (Plumie spec)".
- made.mjs:123 "Synopia's folded steps (decision 38)": drop "Synopia's".
- queued.mjs:183 "the row has Synopia's words, its timer and the 2 queued": "the row's words".
- rail.mjs:522 "Synopia's still grey square": "the still grey square".
- schedule.mjs:91 "Synopia counts a scheduled job like background work ... Plumie doesn't": drop the comparison; keep "a scheduled job isn't background work for Waiting".
- schedule.mjs:94 and :98 "Synopia's still mark / still ring" (the :98 one is in a check name string, so renaming changes run output only).
- states.mjs:18 "The row has Synopia's state", states.mjs:104 "Synopia's still": drop.
- words.mjs:19 "Synopia's plain row words": drop.
Related, outside these files (context files, other aspects): helpers.mjs `window.__synClickL`, `window.__synClicked` (helpers.mjs, clickOn); cdp.mjs `window.__synSeen` (SEEN, READY); these become `__plumieClickL`, `__plumieClicked`, `__plumieSeen`. AGENTS.md still says "Working on Synopia", `window.__synopia`, same-backend.sh, `docs/requirements.md` R-numbers: the suites cite R-numbers heavily (R3.9, R5.x, R7.x, R8.x), so the rename must keep or remap those ids.

## Open questions for the user
- Q1: Is `run.sh perf` (stream, find, bigchat with PLUMIE_PERF=1) to stay opt-in after the rewrite, and who runs it?
- Q2: Should memory/idle budgets (16 MiB heap, 50 ms/s) be kept as requirements for the new page, or re-measured?
- Q3: Should the suites' R-number citations be remapped to the new requirement ids?
