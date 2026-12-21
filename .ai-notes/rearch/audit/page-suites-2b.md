# Audit: page-suites-2b (second pass, full read)

Scope: 16 suites in app/web/dev/cdp/. Read in full. Not run. Context files (cdp.mjs, helpers.mjs, run.sh, test-api.js) only grepped.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/web/dev/cdp/replies.mjs | 145 | yes |
| app/web/dev/cdp/resources.mjs | 82 | yes |
| app/web/dev/cdp/restore.mjs | 202 | yes |
| app/web/dev/cdp/sandboxes.mjs | 15 | yes |
| app/web/dev/cdp/schedule.mjs | 106 | yes |
| app/web/dev/cdp/scroll.mjs | 316 | yes |
| app/web/dev/cdp/sendnow.mjs | 158 | yes |
| app/web/dev/cdp/states.mjs | 116 | yes |
| app/web/dev/cdp/steps.mjs | 373 | yes |
| app/web/dev/cdp/stream.mjs | 129 | yes |
| app/web/dev/cdp/tables.mjs | 117 | yes |
| app/web/dev/cdp/titles.mjs | 139 | yes |
| app/web/dev/cdp/tween.mjs | 207 | yes |
| app/web/dev/cdp/viewswitch.mjs | 47 | yes |
| app/web/dev/cdp/wake.mjs | 73 | yes |
| app/web/dev/cdp/words.mjs | 82 | yes |
Total 2307.

## Functional behavior
Per suite: pinned behaviours, then dependencies (hooks, selectors, modules), then timing and measurement. Every row is Status: active unless noted.

### replies.mjs (Plumie P3.20, decision 55)
- F1: A "Reports to read" card of a "For review:" helper whose report Claude answered reads `helper finished hh:mm, Claude replied hh:mm`, and its click scrolls the chat to Claude's reply, near the top (y<=60, or end-of-log), marked `.jump-mark`. replies.mjs:84, 105-115.
- F2: Two reports answered by one reply keep two cards, both going to that reply (`data-reply`), each with its own "Got it" (`data-reviewed`). :85-86, :116.
- F3: A report the turn ended on reads `Claude didn't reply`, has no `data-reply`, and its click opens the report (`report:<id>` block). :87, :117.
- F4: Only "For review:" helpers get cards; a plain helper gets none. :88.
- F5: Over a reply: `.about` line "On the report from <helper>" / "On the reports from <a> and <b>", also for a helper with no card; each name is `[data-to-report]` going to its report; the line is the first child, quiet (colour differs from `.md`); exactly 2 lines in the fixture. :91-96, :118.
- F6: Reports stay folded where they landed; chat order report1 < report2 < reply. :97-98, :119.
- F7: While Claude works on the last report: "Claude is reading it" with the turning mark `.rw .ind .rot`, animation linear infinite, no reply link. :128-132.
- F8: One short line while busy does not count as the reply; a long multi-paragraph message after it does: card reads replied, `data-reply = q-c7`, the line over it names the helper. :136-142.
- F9: Screenshots light and dark (replies-*.png), also copied to PLUMIE_SHOTS. :63-73, :121-124, :133.
- Depends on: make mode writes JSONL fixture (`type:'user'` with `isMeta`, `turnOrigin:'peer'`, `origin.kind:'peer'`, `<agent-message from=...>` envelope; `toolUseResult.agentId`; `subagents/agent-*.meta.json` with `description`, `toolUseId`, `finished`) -> backend transcript parser; `writeScript` with state idle ago 5000.
- Hooks: `current mounted restoring acting cur inject`. Selectors: `.rail .rv`, `.rv-open[data-agent]`, `.rv .m`, `.rv .rw .ind .rot`, `[data-reviewed]`, `#log .ln.claude .about`, `[data-to-report]`, `#log .log-inner > [data-key]`, `details.fold`, `.jump-mark`, `#log .ln.agent`. Injected messages: `session` (state busy, mark work), `items` (upsert with `k:'claude'`, `total`).
- Timing: `sleep(150/200/300)` after scroll/theme; 3-4 s `until` on jump. Clock regex `\d\d?:\d\d(?: [AP]M)?` is locale-tolerant. Total injection arithmetic at :135 is convoluted (`total + n + items.length - total`).
- Speed/memory/drawing: none measured. Drawing: animation name/timing/iteration of `.rot` (:129-130), computed colour of `.about` vs `.md`, screenshots.
- Synopia: none.

### resources.mjs (resource plan 2026-11-30, options A and C)
- F10: Every running mark animates a box (HTML element or `<svg>` root), never a shape inside an `<svg>` (WebKit main-thread repaint). Checked on the page as loaded and over every mark in marks.js's table. resources.mjs:26-35.
- F11: The 1 s ticker touches a `[data-live],[data-age],[data-until]` span only if its text changed; over 3 s idle all mutations are in ticking spans. :37-50.
- F12: Main-thread work while idle with running marks stays under 50 ms per second over 5 s (Performance.getMetrics TaskDuration). :52-61.
- F13: Session memory shown in the header quiet facts as `Memory 2.9 GB.` / `Memory 640 MB.` in the header's grey; none without a process. :64-71.
- F14: Under pressure (`memory` message `low:true`) one still line `#mem-low`: "Memory is low: chats use 9.4 GB. Largest: <title>, 3.2 GB.", between `.side-head` (or `#new-why`) and `#groups`, with no animation; gone when pressure ends. :72-81.
- Depends on: marks.js (`__plumie.marks()`, `__plumie.mark(k, 12)`), backend resources.ts messages `session.mem` and `memory` (injected, not real). Selectors `#groups .row[data-id^=]`, `#conv .c-head .c-meta`, `.c-mem`, `#mem-low`, `#idle-marks` (made by the suite). Uses `document.getAnimations()`, `a.effect.target.closest('.ind')`.
- Timing: sleep 500/1200/3000/1000/5000 ms; the 50 ms/s bound is loose by design. Fixture ids `1111...` idle, `4444...` working (from states-like default fixture; unverified which fixture file defines them).
- Measures: main-thread TaskDuration (CDP Performance domain), mutation count, animation targets. Memory means the Claude sessions' process memory shown to the user, not the page's heap; no page heap is measured.
- Synopia: none.

### restore.mjs (R3.9)
- F15: After a page reload the same UI state returns: current session, subagent view (no default view first), file preview open with its find query and scroll (within 1 px), session 1 scroll anchor within 2 px, tool-group fold open, step open, draft text and cursor selection (2..7), pasted image (naturalWidth 8, data bytes). restore.mjs:57-124.
- F16: A question card's picks and question index return, single-choice click replaces, multi-choice click toggles, Next opens next question. :72-86, :112-116.
- F17: After a backend restart (SIGTERM, same state folder), the card's "Something else…" field returns open, focused, with typed text "half" (`qa-own`). :126-138.
- F18: After a second restart the message box keeps focus and selection; draft image is a file under `<state>/drafts/<sid>`; a send (Enter) clears the draft and deletes the file; `state.json` has `ui` with `current` and no image bytes. :140-155.
- F19: A stored anchor whose item is gone falls back to bottom. :156-162.
- F20: A reconnect (second `hello` with sessions without items) keeps the log's blocks until the view's reset, then shows the same blocks. :163-177.
- F21: Open chat with its search ("demo") comes back after reload. :178-181.
- F22: A card answered while the backend is dead (SIGKILL): page sees socket down, card shows "Your answers weren't sent. Plumie can't reach Claude right now." with `#qa-again`, nothing sent, picks kept; after restart picks kept and the answer goes with an id and is acked, then picks go. :183-199.
- Hooks: `current mounted restoring cur anchor attachments cards focused view preview pastChats pending layout data inject spy sent received readiness`. Helpers: `keyTable`, `serverSend`, `clickOn`. Selectors: `.side .row[data-id]`, `#log details.fold`, `details.step`, `.qa-card .acc-open .o[data-oi]`, `#qa-next`, `#qa-send`, `#qa-again`, `.nd-err`, `.o.other`, `#qa-own`, `#msg`, `.composer .attach .thumb img`, `#pv-findbtn #pv-find #pv-q #pv-code`, `#past-chats #pc-q`, `a[data-path]`.
- Modules: ui-state.js (flush on `pagehide`, debounce), card.js, preview.js, transcript.js; backend `state.json`, `pid`, `url` files in state dir, `backend.sh`, `--sdk-script`, `--claude-dir`; protocol messages `ui` patch, `hello`, `answer`/`ack`.
- Timing: `flush()` = pagehide + sleep 300; `restart()` polls pid death up to 5 s; sleeps 100-400 ms; waits 6 s default, 8 s for socket down. Preview scroll compares with 1 px tolerance.
- Measures: scroll offsets in px only.
- Synopia: none. Hard-coded sessions `1111…`, `2222…`, `4444…` and agent `aaaa0001`; preview file is `app/backend/src/open.ts` (repo file, breaks if renamed; :24).

### sandboxes.mjs (helper, no checks)
- F23: Creates `/tmp/...` folders named by `"cwd":"/tmp/..."` in the fixture's transcripts, so a session's folder exists (a missing one reads "Folder gone", R3.11). sandboxes.mjs:1-15. run.sh runs it after fixture build for all suites except `chats` (run.sh:276). Status: active.

### schedule.mjs (R7.1, R8.2, P8.2, P3.9)
- F24: Stop hook's two cron tasks reach the page (`cur().crons` length 2); panel Main-conversation tree has one still `.card.sched` per task with clock, prompt as name, schedule in words ("scheduled, weekdays at 9.00 and 14.00", "scheduled, once on 30 <month> at 15.05"); clock not animated. schedule.mjs:59-65.
- F25: "Nothing running in the background": a task is not work. :66.
- F26: Sidebar row mirrors tasks (`.r-agent.kc-cron`, name and clock only, no schedule, no timer). :67-69.
- F27: Chat's background line says "2 scheduled tasks", clock still, Hide/Show button hides and restores the panel. :68-74.
- F28: The one-shot fires with no user message: session works (a `session` frame with busy/thinking/work), its prompt shows as `.ln.sched` "Scheduled task" (clock in gutter, no `.prompt` band added), Claude's reply, then "Worked for" (`.doneln`); the line leaves the tree. :77-89.
- F29: With only scheduled tasks and nothing running the row shows no word and the still grey square (rect with `--ink-3`); once the scripted writer says the user waits, backend word is "Waiting" but row and panel card still show no word, with the still ring (`r="4.8"`). :91-100.
- F30: Last task deleted: no panel, no sidebar sub-line, no word. :102-105.
- Depends on: SDK script `crons` field (docs/Agent SDK.md "Scheduled tasks"), `turnOrigin:'scheduled'` meta user record, writer script `{writer:{now,waiting}}` in `writeScript`. Selectors `.rail .now .kid .card.sched`, `.rail .main-row .m/.w`, `#bgline .bgline`, `[data-bgline]`, `.row .r-state .r-side`, `#log .ln.sched`. Hooks `current mounted spy received cur`.
- Timing (fragile): steps are relative to backend start: crons at 1.5 s, one-shot fires at 14 s, delete at +26 s after the turn's end; waits up to 25 s, 40 s (Waiting word), 20 s. Comment :31 records a past flake (fired before page loaded at load 12). Total wall time about 60 s, the slowest of the group. The 40 s wait for `word === 'Waiting'` depends on the writer's 20 s delay.
- Measures: nothing about speed/memory; checks `getAnimations().length === 0` on clocks.
- Synopia: :91, :94, :98 (comments and a check title use "Synopia" for the predecessor behaviour, Waiting rule and still mark).

### scroll.mjs (R3.9, R5.12d)
- F31: A view you are not looking at never scrolls; looking at the bottom while it grows follows the bottom and shows no line. scroll.mjs:161-167.
- F32: Coming back after new items arrived, "New since hh:mm" 1px line in link blue sits between the last seen item and first unseen, with that item's time; the last block seen stays where it was (<=2 px), not at the new end; exactly one line; nothing moves when the line is added or removed; stays when scrolling up or to the end; gone when back with nothing new. :170-226.
- F33: Mid-way scroll: same anchor kept (2 px), line stays under the end seen before; a quick flick through Y sees nothing, line back in the same place. :228-242.
- F34: Same in a subagent view. :244-249.
- F35: Window hidden while the shown view grows: nothing moves, no line; visible again: same place, with the line. (visibilityState override, :251-270).
- F36: What you wrote is never "new": only your prompt while away gives no line; your prompt then Claude's answer puts the line under your prompt. :272-290.
- F37: A reload while away keeps place and line; a second reload on it keeps the line where it was. :292-310.
- F38 (seen rule): an item is seen after 1 s with first line on screen, window focused (SEE=1300). :128.
- Hooks: `anchor current mounted restoring render data cur`. Selectors `#log .log-inner > [data-key]`, `.new-at`, `.nl-at`, `.nlab`, `.earlier`, `#groups .row`, `.rail .card[data-agent]`, `#conv [data-back]`. `data-key` prefixes `earlier|day:|live|stream|held:|queue` are treated as non-anchors (:110). Uses pseudo-element `::before` computed style for height and colour (:138).
- Backend side: the suite opens its own WebSocket (`ws` imported from `backend/node_modules/ws/wrapper.mjs`, `auth` token from URL query, `view` message with `agent` or `bg`) and waits for `items` or `output` frames containing the tag (backendHas, :90-107), retrying `view` every 300 ms; 8 s timeout.
- Timing (fragile): many `sleep(SEE=1300)` per case; viewport 1100x560 tuned to the "last block fits" (comments :68-71 record two retunes); the transcript append uses `Date.now()` timestamps; files appended with fs while the backend tails them. Whole-suite time is long (dozens of 1.3 s sleeps).
- Measures: pixel positions; `noMove()` snapshot of scrollTop, scrollHeight and rects x10 rounding (:146-153); no speed/memory.
- Synopia: none.

### sendnow.mjs (R9.8, P3.5)
- F39: With nothing queued no Send now; `f` just types in the box; no keyboard modes (`document.body.dataset.mode` absent). sendnow.mjs:69-73, :151-156.
- F40: One or two queued messages: a single "Send now" button on the latest band (`.qpin .q-last > .q-now[data-send-now]`), no "Claude reads this/these next" words (since 2026-12-10); button's middle on the latest band's bottom edge, inset 16 px from the right, may overlap the last line; first band keeps height and text place as Send now moves; long second band wraps; every band's text centred vertically (<=1 px). :75-89.
- F41: A pending permission card takes Send now away, its going brings it back, bands stay. :91-96.
- F42: Typing keeps messages queued, sends nothing, bands at opacity 0.5. :98-103.
- F43: With a draft in the box one click sends exactly one `sendNow` message with `{text, images, uuid}`, box empties and keeps focus, ack ok, no toast, queued messages land as `you` items, the draft waits as a queued band. :105-115.
- F44: Background route (foreground Bash with `task_started`): the Bash stays a step, its shell runs on in the background with a card (`[data-bg="toolu_nbuild"]`), not struck through, no set-aside line. :117-122.
- F45: Interrupt route (Claude only writing): `sendNow` without draft; the live line stays as a still `.asideln` "Thinking set aside for your messages" with struck-through "Thinking", the cut reply greyed (colour `--ink-3`), queued messages land below it, bands keep shape after landing. :124-149.
- F46: A session Plumie doesn't drive (`state.driven === false`) has no Send now. :151-156.
- Hooks: `current mounted cur focused inject received` plus `spySent`, `bandShape`, `shapeMoved`, `headPlace`, `offCentre`, `running`. Selectors `#log .qpin .prompt.qc`, `.q-last > .q-now`, `[data-send-now]`, `.composer.asking`, `.liveln.rule`, `.asideln`, `.ln.tool.runrow`, `.ln.claude.aside`.
- Timing: `c.until` default wait only; animation guard `!getAnimations().length` before measuring shape (:81, :130); 1280x820 at deviceScaleFactor 2. Sub-pixel tolerances (<=1, 0.5).
- Order dependence: final check `sent().length === 2` assumes the two earlier sends and none from session B. :156.
- Drawing: screenshots sendnow-asking-<theme>.png, sendnow-aside-<theme>.png; theme from env `PLUMIE_CDP_THEME`.
- Synopia: none.

### states.mjs (R8.2, status.ts)
- F47: Per-session sidebar word, tone and mark and the backend's state word, on 8 scripted sessions: a1a1 "Thinking, 1 queued" (rot mark, green); b2b2 "Tidying up a long chat" (stack mark); c3c3 "Trying again (3 of 10) in Ns" (amber, `class="rl"`; live line adds "· Rate limited (HTTP 429)"); d4d4 "Signed out, N min" (red, bars); e5e5 "No sign of progress for 15-19 min" (grey, frozen arc); f6f6 "Waiting for Claude" (still ring `r="4.8"`, no live line, panel says "2 running in the background", sub-lines move, main mark still); f7f7 "Running a command, Nh Nm" (bounce shell mark); a8a8 finished turn after an auto-mode-blocked step: no word, still grey square, step reads "…, blocked by auto mode", not failed. states.mjs:17-35, :44-50, :102-112.
- F48: Before the writer answers the row of f6f6 already reads "Waiting for Claude" with the still ring (backend word Your turn or Waiting). :37-42.
- F49: The queue never gives a mark a queued (blue) centre; the row's word fits on one line (scrollWidth <= clientWidth). :52-57.
- F50: Sidebar nests a helper's helper and command under its helper (`--depth`), same order as the panel; corner x equals parent mark centre (<=1 px). :64-74.
- F51: Live line for f7f7 has `cmd` class, bounce mark, "Running" in shell colour `rgb(11, 122, 130)`, panel card says "Running a command". :78-81.
- F52: Signed-out line `.eline[data-trouble="signedout"]`: "You're signed out of Claude, so this message wasn't answered.", no dock status, no live line. :82-85.
- Hooks: `data` only (plus DOM). Selectors `.row[data-id^=]`, `.r-state`, `.r-side`, `.r-agent[data-line^=a:|b:]`, `.r-gone`, `.rail .main-row`, `#bgline .txt .marks`, `.liveln`, `.dock .status`, `.ln.tool.denied`.
- Timing (fragile): waits up to 40 s for the writer's 20 s answer; 1 s sleep per row (8 rows + 1); minute counters (`1[5-9] min`, `\d+ min`) grow with suite duration (comment :26-27 notes 17 min at load 12; the upper bound 19 caps the suite run time to about 3 min after backend start).
- Drawing: full-page screenshots states-N.png at 1280x760 dsf 2; optional light/dark mark shots to `PLUMIE_MARK_SHOTS` (named `restored-*`, :89-100). Exact colour literals `rgb(11, 122, 130)`.
- Synopia: :18 (comment: "The row has Synopia's state, mark and details in Plumie's words"), :104 ("Synopia's still grey square").

### steps.mjs (R5.6, R5.5, R7.1, R7.2)
- F53: A foreground Bash folds with neighbours (`Ran 2 commands, read 1 file, …`), expands in place to command and result (in the output panel), no run row, no view opened; second click closes. steps.mjs:63-77.
- F54: Three foreground Bash, a background Bash and a Monitor fold into "Ran 4 commands, started a monitor", closed, 5 steps, one-line high, expanding in place; your `!` command is a run row `.bang.runrow` outside the fold with `!` gutter. :79-106.
- F55: Background shell and monitor have cards in the panel (R7.1) counted ("2 running in the background"), no card for foreground Bash; card opens shell view `#log .bg-run`; header crumb `‹ <session title>` is the first child of `.c-title`, same line, single back link; crumb returns to Main conversation. :110-127.
- F56: A background run over at once has its Past line (`.rail .past .pr[data-bg]`), opening its view with crumb. :128-137.
- F57: Search group: step expands to input `pattern: TODO` and 20 lines, "Show all 32 lines" sends one `toolOutput {sid, agent:null, toolUseId}`, loads 32 lines; survives a live item update (step, fold and block key stay open). :139-164.
- F58: A single step folds too ("Searched once"). :165-172.
- F59: A step's line and its fold line are one line high at 2000 and 640 px: `Bash(`, command cut with ellipsis (`.oneln-t` text-overflow ellipsis), closing `)` in view; full command with line breaks in the expanded step; the live line naming it is one line too. :174-198, :300-306.
- F60: Gutter marks (dot, spinner): default cursor, user-select none, no `title`, not in copied text, click does nothing, hover shows `.mark-time` tip (position fixed) with the row's time to the second ("20 Nov, hh:mm:ss" for earlier days; time only today; spinner uses `since`). :200-212, :222-236.
- F61: A running foreground Bash of a driven session (tool_progress 42 s): live line "Running <desc> Ns" with `cmd` class and bounce mark; own step expands to command, shell mark, "Running, 4Xs" ticking, "Output shows when it finishes", no Send-to-background hint (no `fg`), no panel card; live line click opens shell view "A command in Claude's turn… Claude waits for it", crumb back (also when no card/panel); K and J (shift) switch nothing; result written to the transcript lands in the open shell view ("Finished after"); open step turns into finished view in place. :214-293.
- F62: A session Plumie doesn't drive: expanded step shows command and "Running", no note. :294-299.
- F63: A folded step line has equal height, pitch and colour for "Ran a command", "Ran 2 commands" and "Ran 57 commands, wrote 2 files, read 1 file, edited 2 files 2 failed 1 running", in light and dark. :309-336.
- F64: The live line always has words: "Running <description>", "Running a command" (no description or no phase), and while a single step runs its fold reads "Running a command (click to expand)"; done reads "Ran a command (click to expand)"; with no step: "Thinking", "Thinking waiting for Claude" (phase model), "Thinking writing the reply" (phase reply); the `<b>` word is drawn whole. :338-371.
- Hooks: `current spy cur view inject sent`. Test hooks via DOM: `details.step[data-step]`, `details.fold`, `.step-out .cmd/.out/.res.running/.res.note`, `.runrow`, `.bang.runrow[data-bang]`, `[data-full]`, `.rail [data-bg]`, `.c-head > .c-title > .c-crumb[data-back]`, `.mark-time`, `#log .liveln`, `.oneln`, `.oneln-t`, `.bg-run`, `.bg-end`, `.dock [data-box="bg"]`.
- Protocol: `background` upsert, `items` upsert, `session` state injections; `toolOutput`; `tool_progress` SDK message; `elsewhere(dst, 7102, N, ...)` helper marks session N as run by another process (pid file, port 7102 unverified meaning).
- Timing (fragile): ticking timer regex `^Running, ((4|5)\ds|1m \d\ds)$` (42 s plus elapsed); `sleep(2100)` then compare text; `sleep(1200)` "3 s on"; waits 2-8 s; the file append of the result uses `fresh(60)` timestamp. Two viewports 2000/640.
- Measures: element heights to 0.5 px, pitch, colour; no speed/memory.
- Synopia: none.

### stream.mjs (R5.10, R5.5)
- F65: A long reply streamed in 6-14 character deltas every 20 ms (3 markdown tables, after 1.5 s waiting): live line reads "Thinking waiting for Claude" before the first block and "Thinking writing the reply" while streaming; the page never hangs while resizing four times, scrolling up and to the end, and switching to another session and back. stream.mjs:82-107.
- F66: Streamed tables render as tables while streaming (>= 2 seen) and the landed reply holds three. :87-90, :108-114.
- F67: A reload of the long session read from its oldest item restores there (scrollTop < 400, `restoring` false), after loading earlier items. :117-125.
- Performance (PLUMIE_PERF=1 only, never in `--page`): trace of the main thread; no task over 200 ms; total work under 16000 ms for the stream, 1500 ms for reload (budgets stream.mjs:69-77; docs "Performance budgets").
- Hooks: `current mounted cur` (`cur().stream`, `cur().state.driven`, `cur().items`, `.total`) `anchor restoring`. Selectors `#log [data-key="stream"] .tw table`, `#log .liveln`, `#log [data-earlier]`, `#groups .row`. Page API `c.trace()`.
- Timing: `STREAM_MOST` MutationObserver counts tables at each render (not in PERF) because polling missed them on a loaded machine (comment :87-88). Waits 5 s / 20 s; sleeps 250-500 ms.
- Measures: main-thread task durations (perf mode), table count; drawing: tables.
- Synopia: none.

### tables.mjs (R5.10)
- F68: Markdown tables in a reply at 1000 and 640 px reply width: no number or short cell on two lines; number columns right-aligned to the edge (15 and 18 numeric cells); table font 11 px; 1px rule between rows, none under the last; table stays inside the reply (a 10-column table scrolls in its own `.scrolls` box when it must); header alignment by column type and by separator colons (left,right,right,right,left; left,center,right,left); long text column wraps; log never scrolls sideways; prose outside tables wraps a long token; at 1000 the endpoint table does not wrap its first column; at 640 it does (`wrap1`), not scroll. tables.mjs:60-111.
- Hooks: `current cur inject` only. Selectors `[data-key="tbl-1"] .md .tw > table`, `td.num`, `td.short`, `td.prose`, `.al`, `.ac`, `.wrap1`, `.scrolls`.
- Timing: `widthFor()` iterates viewport width up to 4 times to reach reply width; waits two rAF for the fit on resize (:64).
- Drawing: computed font size, border widths, text-align; Range rects for line counts; screenshots tables-<w>-<theme>.png at dsf 2, 1500x1500.
- Synopia: none. Contains example.com URLs and made-up names (OK for privacy).

### titles.mjs (R5.12c, Plumie decisions 37, 48, 49)
- F69: Three `.retitle` lines "Retitled “…”" (the last two "by you"; none for the first title; a case/space-equal title written by the writer is not repeated), each after the turn's "Worked for" and before the next prompt; the /rename's after its command band; quiet (no gutter, no capitals, title a step darker); header keeps the rename; same after a reload and after a backend restart. titles.mjs:69-94.
- F70: Rename… (head menu) and a typed `/rename` mid-turn rename at once (header and sidebar `.r-title`) while Claude is busy; no band, no outbox entry, no waiting placeholder; `/greet` (a custom command) keeps its prompt band; both Retitled lines appear in order by the next prompt (held until the next record, transcript.ts heldTitle). :95-137.
- Hooks: `current cur`. Selectors `#log .retitle`, `.c-head .c-title`, `.r-title`, `#title-input`, `[data-h="rename"]`, `[data-h="rename-save"]`, `#msg` placeholder, `#log .prompt`, `.prompt.setting`. Uses `cur().outbox` (unverified exposure in test-api) and `fromHeadMenu`.
- Fixture: transcript record types `ai-title`, `custom-title`, `agent-name`, `queue-operation`, `system/turn_duration`, `system/local_command`, command XML; `state.json` `written[sid].history`.
- Timing: backend restart (SIGTERM, `backend.sh`), 8 s waits; each turn takes 4 s via script.
- Drawing: screenshot titles-log.png via raw Page.captureScreenshot.
- Synopia: none.

### tween.mjs (R8.1, R4.3, R4.4, R7.1)
- F71: Sidebar sub-line (background shell line `b:tw-bg`, `now` line) coming: height opens first, line transparent until full height, then fades; going: fades at full height, then height closes, line removed. No jump (first frame keeps old height; steps small; row top and gap to next row unchanged; guide `.tg` spans the row every frame); about 150 ms a step (done at 260-400 ms timeline); no animation left (`id==='side-line'`); geometry afterwards equals fresh render (`resetTweens` + render). tween.mjs:73-112.
- F72: A turn-around mid-way continues from the current height. :114-117.
- F73: A text-only change of the `now` line does not animate. :119-124.
- F74: A row being dragged stays dimmed (`.dragging`) and guide aligned through a tween. :126-133.
- F75: With `prefers-reduced-motion: reduce` both directions are instant. :135-141.
- F76: Panel (rail) child tweens like the sub-lines (`rail-line` animation id): height, card fade, guide stays full opacity. :143-173.
- F77: Five-second grace on finishing: shell and subagent kept in the panel and sidebar (ended, still marks, no duration, running order subagent before shell, tree first) at 4 s even across a session switch and back; after the grace gone from tree and sidebar, the shell appears in Past; same under reduced motion. :175-205.
- Hooks: `data render inject resetTweens`. Protocol: `newGroup {sid, onto, group, name}` via `serverSend`; injected `background`, `agents`, `session` messages; CDP `Animation.setPlaybackRate`, `Emulation.setEmulatedMedia`, mouse events. Selectors `#groups .group .g-name`, `.row .tg`, `.r-main > [data-line]`, `.rail .kid[data-line]`, `.rail .pr .n`, `.rail .now > .kids`.
- Timing (the most timing-sensitive): document timeline slowed to 0.1x (`RATE`; comment :18-20 records 0.25 failing at load 5); sampling every rAF while the sidebar re-renders every 40 ms; `Page.bringToFront` first (background tab gets no frames); race timeout `ms/RATE + 3000`; absolute wall-clock waits (sleep 4000 and 5000 minus elapsed, 8 s `until`), so the grace test takes about 6 x 5.5 s.
- Measures: per-frame geometry, opacity, count of frames (>=3 intermediate), tween duration window 260-400 ms. This is the main drawing/animation measure in the group.
- Synopia: none.

### viewswitch.mjs (R3.9, R5.12a)
- F78: Back from a subagent view, the page sends one `view {sid, agent:null, from:'m120'}` (the oldest item it had loaded), gets one `items` reset of 480 items from `m120` (no prepend), asks for no earlier pages, and the log never shows another range first (first, last and count equal in every frame); first block is m120/m121; link reads "Show 120 earlier". viewswitch.mjs:13-45.
- F79: Pages of 160 (160, 320, 480 items) via `#log .earlier button`; the subagent view loads 160 items. :13-22.
- Depends on: `earlier.mjs make` fixture (run.sh:260), `__plumie.from(sid, null)`, `spy sent received`, `restoring cur`. Selectors `#log .earlier`, `#conv [data-agent]`, `#conv [data-back]`; MutationObserver on `#conv`. Key prefix filter `earlier|day:|live|stream|held:`.
- Timing: sleep 300 only; mostly event-driven `until`.
- Measures: count of renders (frames) of the log.
- Synopia: none.

### wake.mjs (Plumie decision 54)
- F80: A peer chat (state.json `peers`) with no Claude running (`reach === 'asleep'`, `peer === true`) shows the Works-in line `.c-works .c-reach` "Other chats can't reach this one until you send here or Wake it." and its head menu holds Wake (title mentions "without sending anything"). wake.mjs:46-49.
- F81: Wake sends exactly one `wake {sid}` and no `send`; backend starts Claude (`reach === 'awake'`); hint and menu item go. :50-55.
- F82: A chat that never talked to another has no hint and no Wake. :57-59.
- F83: The Actions list (`/` then "wake") offers Wake first; picking wakes the chat; no `/wake` text left in the box. :61-71.
- Hooks: `current mounted cur` (`reach`, `peer`); `spySent`. Selectors `#head-menu [data-h="wake"]`, `#slash .it .n`, `#msg`.
- Timing: 10 s waits; `sleep(50)` at end is a no-op settling pause. Second check uses `.slice(1)` on the sent list (order dependence).
- Synopia: none.

### words.mjs (Plumie principle 4, decisions 31, 42)
- F84: Visible text of the sidebar and chat on every fixture chat, a helper's own view, Open chat and a chat's Connections contains none of the "never shown" words (session, transcript, cwd, worktree, subagent, fork, main conversation, shell, watcher, bash, tool, mcp, server, slash command, skill, plugin, claude.md, interrupt, idle, compacting, attempt, no updates, for review, mark reviewed, reviewed, effort, backend, daemon, pid, process, path, stdout, stderr, exit code, detached, `~/`), whole words, any case. Skipped: `.theirs .md .r-title .r-now .c-title .c-now .pc .t .pcs .f .rail .n .r-agent .kw .alink .qa-card .o .hd .ans .why2`, hidden elements, closed `details`, invisible via `checkVisibility`. words.mjs:21-39, :44-79.
- Hooks: `data current mounted cur pastChats mcp`. Selectors `.row[data-id]`, `#conv [data-agent]`, `#past-chats`, `#pc-back`, `#pc-list`, `[data-connections]`, `#mcp-rows`.
- Timing: 300 ms settle per chat, 6 s waits; waits for "Reading" to disappear in lists.
- Synopia: :19 (comment: "Synopia's plain row words").

## External facts and quirks
- X1: chrome-headless-shell keeps a tab visible under another one in front, so window-hidden is faked by overriding `document.visibilityState`/`hidden` and dispatching `visibilitychange` (as WKWebView does). Code scroll.mjs:254-256, 263. Source: code (tried 2026-11-25 per comment).
- X2: A background tab gets no animation frames; `Page.bringToFront` is called before sampling. tween.mjs:24-25, :164. Source: code.
- X3: WebKit restyles and repaints SVG shapes inside an `<svg>` on the main thread each frame; marks are animated as boxes. resources.mjs:3-5 cites docs/WKWebView and AppKit.md "Marks move as boxes". Source: code and doc (unverified here).
- X4: CDP `Animation.setPlaybackRate` slows the document timeline for all animations and rAF `document.timeline.currentTime`. tween.mjs:16-23. Source: code.
- X5: CLI transcript record shapes the fixtures imitate: scheduled-turn start = user record `isMeta:true, promptSource:'system', turnOrigin:'scheduled'` (schedule.mjs:34); peer message = `isMeta, turnOrigin:'peer', origin:{kind:'peer', from}` with `<agent-message from="…">` envelope (replies.mjs:27-28); typed `/rename` = `custom-title` and `agent-name` records written before the command's `queue-operation`, caveat and `<command-name>` records (titles.mjs:38-46); async agent = `toolUseResult.status:'async_launched', agentId`; background shell = `backgroundTaskId` plus `tasks/<id>.output` file. Source: code (fixtures); capture unverified (docs/Claude Code transcripts.md should hold them).
- X6: SDK Stop hook lists scheduled tasks (`crons`), docs/Agent SDK.md "Scheduled tasks". schedule.mjs:1-3. Source: code and doc claim, unverified.
- X7: SDK `tool_progress` message `{tool_use_id, tool_name, elapsed_time_seconds}` sets a foreground Bash's running time (steps.mjs:49); `task_started` marks a foreground Bash that can go to background (`fg`, sendnow.mjs:40). Source: code.
- X8: Auto mode blocks a step: a finished turn, not "needs you"; the step reads "…, blocked by auto mode" (states.mjs:102-112). Source: code (user decision 2026-11-27 quoted).
- X9: Locale: the clock format varies ("2:14 PM" vs "14:14"); suites use regexes `(?: [AP]M)?`, `(15.05|3.05\s?PM)` and `toLocaleTimeString` in the page. replies.mjs:83, schedule.mjs:63-64, scroll.mjs:129. Source: code.
- X10: `ws` is imported from `backend/node_modules/ws/wrapper.mjs`; the socket needs `Origin` header equal to the URL origin and an `auth` frame with the URL's token (scroll.mjs:91-103). Source: code.

## Doc and code inconsistencies
- D1: stream.mjs:7 header says live line reads "Thinking waiting for the model"; code expects "Thinking waiting for Claude" (:95). Header stale.
- D2: steps.mjs:7-8 header says fold reads "2 Bash commands, read 1 file, …" and "4 Bash commands, started 1 monitor"; code expects "Ran 2 commands, read 1 file, …" (:68) and "Ran 4 commands, started a monitor" (:93). Header stale. Likewise :25 "1 Bash command"/"2 Bash commands" vs code "Ran a command"/"Ran 2 commands" (:320).
- D3: words.mjs:5 header lists "Help" among scanned screens; code scans chats, a helper's view, Open chat and Connections only (:44-79). Help is not scanned. Either the header or the suite changes.
- D4: viewswitch.mjs:4 usage says `<url> <state-dir> <claude-dir>`; code reads only `url` (:9).
- D5: scroll.mjs:7-17 header says cases are tested "in the main conversation, the subagent view and the shell view where it applies" and (b) "a shell view is a terminal since 2026-11-27 (no line inside its output)" while (d) reload says nothing of views; code runs reload only for main (:310) and has no shell case at all; the shell branches (`where==='shell'` in grow/grew/backendHas/lineAfter/divider `.nl-at`, SHELL, tasks file with 120 lines, `bgl` view) are unused. Header also omits case (e) (:272-290).
- D6: scroll.mjs:68 comment "520 px high (480 until the header's group line)" and :69-71 "560 high (520 until 2026-12-03)" double comments; code sets 560 (:71). Stale first comment.
- D7: states.mjs:1-2 header mentions "no updates, waiting on background work as the scripted writer answers, your turn before it does" — code replaces "your turn before it" with "Waiting for Claude" before the writer answers (:37-42); and the comment at :37 says "backend's word for f6f6 is your turn". Consistent but header's "your turn" is only the backend word, not the row. Minor.
- D8: steps.mjs:3-4 header says make "copies the fixture and adds two running steps"; code adds two sessions (S, N) each with one Bash plus an `elsewhere` entry and an SDK script entry for S (:40-52). Close enough; low.
- D9: sendnow.mjs:4 header says "f just types" (kept); but also says "one queued or two: Send now alone ... on the latest band" while :87 cites "decision 34" (Plumie doc). Not a mismatch; unverified against docs/plumie-requirements.md.
- D10: tween.mjs:8 header says the "sidebar re-renders every 40 ms"; true (:63). Header does not mention the rail tween and grace sections (:143-205), which are half the suite. Header incomplete.
- D11: restore.mjs:1-8 header does not mention the reconnect/hello check (:163-177), Open chat search restore (:178-181) or stale-anchor fallback (:156-162). Header incomplete.
- D12: titles.mjs:3 usage "writes the fixture and a state.json beside it"; code writes `state.json` at `path.dirname(claudeDir)` (:51) = state dir. Consistent.
- D13: run.sh:260 builds the `viewswitch` fixture with `earlier.mjs make`; viewswitch.mjs header names it; consistent.

## Assumptions to revalidate
- A1: All suites assume `/tmp/plumie-<name>` working folders and fixture ids with fixed prefixes (`1111…`, `4444…`); two worktrees running at once share `/tmp` folders and `/tmp/plumie-*` appends. scroll.mjs:26, sandboxes.mjs. If runs overlap, folders collide (the queue serialises heavy runs, not light ones).
- A2: `__plumie` hooks exist as named (cur, current, mounted, restoring, acting, focused, anchor, cards, view, preview, pastChats, mcp, marks, mark, layout, from, pending, resetTweens, readiness, data, render, inject, spy, sent, received, attachments). All 26 hooks used were found in test-api.js (grep). `cur().outbox`, `cur().stream`, `cur().crons`, `cur().reach/peer`, `cur().state.driven` are fields of copies; renames in the rearchitecture break them silently (no `readiness` check).
- A3: CSS class and `data-*` names are the contract: see selector lists per suite. The largest surface is in steps.mjs (30+ selectors) and states.mjs.
- A4: Exact colour literal `rgb(11, 122, 130)` (shell colour) in states.mjs:80; colours compared to `--ink-3` via a probe element in sendnow.mjs:147. A palette change breaks them.
- A5: Backend start time is the clock: scripted steps (`after`, `ago`) run from backend start; suites that start late relative to the script (schedule 14 s, states 20 s writer, tween 5 s grace) fail under load.
- A6: The scripted SDK counts folders under `/Users/fixture` as existing (sandboxes.mjs:3-4). If that rule changes, fixtures with `/Users/fixture` cwd read "Folder gone".
- A7: `restore.mjs:24` previews `app/backend/src/open.ts` and checks the find query "export" occurs in it; renaming or moving that file breaks the preview check. Hard dependency on repo layout.
- A8: Fixed ports: `elsewhere(dst, 7102, …)` in steps.mjs:46 (meaning unverified; probably a fake pid).
- A9: restore.mjs uses `new URL(url0).port` for the restart, assuming the backend keeps its port (`backend.sh <port> <state>`).
- A10: viewswitch.mjs assumes page size 160 and the fixture ids `m120`, agent `e1e1e1e1`.

## Bugs
- B1 [low]: words.mjs:82 ends with `process.exit(0)` after `c.print()`, which sets `process.exitCode = 1` on failure (cdp.mjs:111). `process.exit(0)` overrides it, so a failing run standalone exits 0. run.sh counts pass/total from output (run.sh:200) so the full runner still sees failure. Scenario: `node words.mjs <url>` with a failed check -> exit status 0.
- B2 [low]: sandboxes.mjs:10-11 `fs.readdirSync(path.join(projects, d))` throws ENOTDIR if `projects/` holds a plain file; regex `/"cwd":"(\/tmp\/[^"]+)"/` misses records with JSON whitespace and escaped characters; ignores `subagents/*.jsonl` (only direct files). Scenario: a fixture with a stray file or spaced JSON -> missing sandbox -> session reads "Folder gone" for the wrong reason.
- B3 [low]: sendnow.mjs:156 `(await sent()).length === 2` couples the last check to the two earlier sends; wake.mjs:69 `.slice(1)` the same. A new earlier send changes the count and reads as a wake failure.
- B4 [low]: sendnow.mjs:114 puts two `check(...)` calls on one line (`));check(`). Style only; hides a check boundary when reading failures.
- B5 [low]: scroll.mjs:98 and :100 duplicate the `view` message; the 300 ms retry timer at :100 may fire after `ws.close()`; guarded by `readyState === 1`. Not a bug; harmless. Real minor bug: `backendHas` `const t = setTimeout(...)` is not cleared when `got` resolves false on timeout, fine, but when `ws` errors after open the promise `got` never settles until 8 s.
- B6 [low]: restore.mjs:42 and titles.mjs:65 poll process death for max 5 s and then proceed (no error) and start a second backend on the same state folder. Scenario: slow shutdown under load -> `backend.sh` fails on a live pid or two backends run.
- B7 [low]: replies.mjs:135 `total: ${total} + ${items}.length + cur().items.length - ${total}` evaluates to `items.length + cur().items.length`, not `total + n` as written; works because `total` was read from `cur().total` equal to items length in the fixture. If the fixture grows beyond one page the total is wrong.
- B8 [low]: schedule.mjs:80 treats `m.state.mark === 'work'` as busy; the one-shot's 2.5 s turn may end between frames; mitigated by `spy` but `spy()` is armed after `c.load` (:54), so frames sent between load and spy are missed. Scenario: a loaded machine where the turn started before spy -> the check times out at 25 s.
- B9 [low]: states.mjs:28 `1[5-9] min` fails after 19 minutes since the script's origin; a loaded machine running the suite > 3 min after backend start would fail with no bug.

## Dead code, leftovers, stale comments
- L1: scroll.mjs:13, :39-46, :54, :86, :90-107 (shell branch), :98, :195-200, :134-139, :124-126: the shell-view support (`SHELL`, `bscroll1.output`, tasks dir, `where==='shell'` branches, `.nl-at` divider handling, `bg` in the `view` message) is unreachable: no case passes 'shell'. Dead since the shell view became a terminal (2026-11-27).
- L2: scroll.mjs:8-9, :30-32: `side()` helper and `sideSaid` are used; `report` array is only printed. `SHELL` constant is passed in the fixture's Bash tool call only to make a background task id; used for the dead branch.
- L3: scroll.mjs:122 comment "the G key is gone" (history note); keep or delete.
- L4: scroll.mjs:312 blank double line and :313 `console.log(report.join('\n'))` (prints a report outside the pass/fail lines).
- L5: states.mjs:29 comment "(R4.2, 2026-11-27)" etc. ok. states.mjs:89-100 optional mark shots saved under the name `restored-*` while the suite is states (naming leftover).
- L6: steps.mjs:215 `reload()` (navigates to about:blank then loads) duplicated in stream.mjs:122-124 and others; helpers does not hold it.
- L7: titles.mjs:47 creates `/tmp/plumie-titles` though sandboxes.mjs does it for all except `chats` (run.sh:276). Redundant. Also resources.mjs imports `sleep` and `shot` used; fine.
- L8: tween.mjs:14-15 `const ev = c.ev` after `const { check, mouse } = c;` (inconsistent destructuring). Style.
- L9: wake.mjs:72 `await sleep(50)` before print; sendnow.mjs:157 same: no purpose.
- L10: restore.mjs:15 `repo` and `PREVIEW` ok; `fs`/`path` fine. restore.mjs:39 `stopBackend(signal)` ok.
- L11: viewswitch.mjs:8 constant `SID` and `AID` fixed; `sleep` used. ok.
- L12: resources.mjs:1 header calls the plan "options A and C" with no pointer to the plan doc path (unverified: no doc named in the repo grep).
- L13: titles.mjs:88 and states.mjs:86-87, :113 use raw `Page.captureScreenshot` instead of helpers' `shot`. Duplication.
- L14: replies.mjs:63-73 defines a theme-looping `shot` locally; other suites use env `PLUMIE_CDP_THEME` run per theme (sendnow, steps, tables). Two ways to do light and dark shots.

## Improvement areas
- I1: Replace wall-clock waits in schedule.mjs (14 s, 26 s, 40 s), states.mjs (writer's 20 s), tween.mjs (4000/5000 ms grace) with a test clock or scripted-step trigger events; today these suites cost 30-60 s each and flake at high load (comments name load averages 5, 8, 12 as failure points: schedule.mjs:31, tween.mjs:19, tween.mjs:197, states.mjs:26).
- I2: A fixed `sleep` of 1300 ms (scroll.mjs:128) is called about 25 times; a hook that reports "seen" state (the page's seen rule) would replace it and cut the suite's time by about half.
- I3: Common helpers repeat: `reload` (about:blank then load), `goTo`/`show` (click row then wait), `flush` (pagehide + 300 ms), `restart` backend (restore.mjs, titles.mjs duplicate it), `until`-with-default-wait. Move to helpers.mjs.
- I4: Selector contracts are inlined as strings across 16 files (about 200 selectors). A rearchitecture that renames a class touches every suite; a single map of test ids (`data-testid` or a selector module) would localise it.
- I5: `sandboxes.mjs` makes `/tmp` folders and never removes them; per-run unique prefixes under `$state` would stop collisions across worktrees and leave nothing behind.
- I6: Only resources.mjs (50 ms/s idle) and stream.mjs (perf mode, PLUMIE_PERF=1) measure speed; no suite measures page heap or DOM node count. The "memory" suite part is the Claude-process memory display. Restore, scroll and viewswitch could assert render counts as in viewswitch.
- I7: words.mjs is a text scan; it skips `.rail .n`, `.md` etc. wholesale, so a never-shown word placed in a skipped class is invisible to it. Add a negative control (a known bad word injected, expected to hit).
- I8: stream.mjs perf budgets (16 s work for a 13 s trace) are loose: 16000 ms main-thread work in a 13 s trace cannot fail on busy-time alone; the 200 ms longest task is the real bound.

## Interfaces
- Exposes: nothing the app uses. Suites are executed by run.sh: `<suite>.mjs make <dir>` for fixture writers (replies, schedule, scroll, sendnow, stream, titles, wake, steps with two args `make <fixture-dir> <claude-dir>`); `<suite>.mjs <url> <state-dir> [<claude-dir>]` for checks; `sandboxes.mjs <claude-dir>`. Outputs: lines `N/M pass`, `FAIL ...`, `shots: <paths>`, PNGs in the state folder, env `PLUMIE_SHOTS`, `PLUMIE_MARK_SHOTS`, `PLUMIE_CDP_THEME`, `PLUMIE_PERF`.
- Consumes: cdp.mjs (`connect`, `ev`, `until`, `check`, `key`, `load`, `mouse`, `cdp`, `print`, `close`, `trace`); helpers.mjs (`records`, `writeScript`, `shot`, `clickOn`, `keyTable`, `spySent`, `serverSend`, `running`, `fresh`, `outPanel`, `elsewhere`, `fromHeadMenu`, `bandShape`, `shapeMoved`, `headPlace`, `offCentre`); backend.sh with `--claude-dir` and `--sdk-script`; scripted SDK (`sdk-script.json`: `sessions[sid].{start,state,steps,onSend}`, step fields `after`, `message`, `append`, `crons`, `ago`, `writer`); `state.json` fields `version`, `written`, `peers`, `ui`; backend protocol messages (`hello session items background agents memory pending ack toast view output ui newGroup wake send sendNow answer toolOutput`); page `window.__plumie`; files `pid`, `url`, `drafts/<sid>` in the state dir.
- Concurrency: Node process per suite drives one headless chrome page over CDP; the backend runs in a separate process (restart suites kill and respawn it, restore.mjs, titles.mjs). Fixtures append to JSONL files from the suite process while the backend tails them (scroll.mjs, steps.mjs). scroll.mjs also opens a second WebSocket as another client. Page-side: MutationObservers, `setInterval(render, 40)` (tween), `requestAnimationFrame` sampling. Suites run in parallel under run.sh (6+ suites queue machine-wide).

## Open questions for the user
- Q1: Is the shell view's "New since" line deliberately dropped (shell view is a terminal since 2026-11-27)? If yes, delete the shell branches of scroll.mjs (L1); if the terminal gets a new line, the case is missing.
- Q2: Should words.mjs scan Help (header says it does), or should the header drop it?
- Q3: Are the Synopia-named comments (states.mjs:18,104; schedule.mjs:91,94,98; words.mjs:19) kept as history, or renamed to Plumie terms in the rearchitecture? schedule.mjs:98 puts "Synopia's still ring" in a check title (output text).
- Q4: Is the 7102 in steps.mjs:46 a fake pid or a port? (unverified; check `helpers.mjs elsewhere`.)
- Q5: Should speed and memory be measured by more suites than resources.mjs and the PERF mode of stream.mjs?
