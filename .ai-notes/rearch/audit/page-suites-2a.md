# Audit: page-suites-2a (second pass, full read)

Suites: made, mcp, memory, menu, modes, motion, peers, preview, queued, rail (app/web/dev/cdp/). Not run. Hook object is `window.__plumie` in all ten (AGENTS.md says `window.__synopia`, see D1).
Common deps (context files, not audited): cdp.mjs `connect/load/ev/check/until/key/cdp/mouse/print/close`, helpers.mjs, run.sh fixtures (not read; the rail/menu/modes/motion/queued fixture ids below are unverified).

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/web/dev/cdp/made.mjs | 295 | yes |
| app/web/dev/cdp/mcp.mjs | 243 | yes |
| app/web/dev/cdp/memory.mjs | 201 | yes |
| app/web/dev/cdp/menu.mjs | 233 | yes |
| app/web/dev/cdp/modes.mjs | 87 | yes |
| app/web/dev/cdp/motion.mjs | 224 | yes |
| app/web/dev/cdp/peers.mjs | 103 | yes |
| app/web/dev/cdp/preview.mjs | 202 | yes |
| app/web/dev/cdp/queued.mjs | 404 | yes |
| app/web/dev/cdp/rail.mjs | 648 | yes |

## Functional behavior (behaviours pinned, per suite)

### made.mjs (files Claude made)
- F1: One `.ln.files` block per reply with files; heading "N files: <kind counts>" (new, changed, moved or deleted, unnamed); kinds sum to total. made.mjs:115-121. active.
- F2: Moved/deleted files read gone once the backend looked at them; a file put back returns link+loupe when the chat is shown again. :117-118, :287, :293. active.
- F3: Every list folded by default, heading + "(click to expand)" in the steps' hint grey, no "and N more files" line; click/Enter/Space toggles all lines; open state kept over `render('log')`, a chat switch, and per-list. :123-162, :288-292. active.
- F4: File line: guide = `.lcorner` (equal 1px arms), name a link (BUTTON data-fx=open), counts column ("new" or "+N −M") aligned, loupe (`.fx-find`, 1px svg, tabIndex 0, aria-label "Show in Finder") always drawn; "in Desktop" for files outside the chat folder; no kind word/Ready for you/Done reading/Copy file/Open. :163-176. active.
- F5: Gone line: grey, dashed-square mark, "Moved or deleted", no link, no loupe. :177-178, :203. active.
- F6: Sidebar row has no review line. :179. active.
- F7: Counts toggle diff in place (aria-expanded, title Show changes/Hide changes), new-file diff cut at 20 lines with "Show all N lines", diff survives redraw and list fold/open, second click closes; changed-file diff 1 added, 2 removed, no Show all. :206-241. active.
- F8: Loupe sends `open` with reveal:true; backend log ` open how=reveal dry=true`. :243-248. active.
- F9: Name opens by kind: page -> open (no preview), document -> open, text -> preview, no fileRead sent. :250-258. active.
- F10: Changed-file preview: "Claude changed 2 lines in this file.", 79 rows, row 60 `.chg`, row 65 `.cut`, opens scrolled to first change, Details/Hide details swap `#pv-code`/`#pv-diff`, Close. :261-275. active.
- F11: File name in Claude's text (`#log .md code`) gets `.path-ok` + underline if it exists, plain if not; plain click sends open; no ⌘ machinery (`cmd-held` class absent). :277-284. active.
- F12: Heading unnamed-files tooltip contains "didn't name". :204. active.

### mcp.mjs (Connections, terminal-only commands)
- F13: Chat header menu has "Connections" (button, role menuitem, no mark/count); click opens `#mcp-list` under the header over the chat, menu closed; head text "Connections for this chat Close"; second pick closes; Close/Esc restore chat with draft; a letter does nothing while open. mcp.mjs:94-100, :150-160. active.
- F14: Server list `calendar,docs,localdb,plumie,portal,search,wiki` (Plumie's own included). :103. active.
- F15: Per-state word, mark shape (ring, arc, lock, square, barred ring: 5 distinct svgs), buttons allowed, drawn without hover: Needs sign-in/Connected/Not working/Connecting/Off; "Shared by this folder"; Plumie's own: only Turn off; no "MCP"/"server" in list text. :106-120. active.
- F16: Details shows/hides raw error; Connecting turns Connected by itself. :116, :121. active.
- F17: Sign in -> "Waiting for the browser…" + moving mark + Cancel only; Cancel -> Needs sign-in, no error; second Sign in -> Connected + "Signed in" that fades; Sign out; Reconnect; Turn off; Turn on. :124-140. active.
- F18: Failed sign-in: one sentence `Couldn't sign in to wiki: Authentication failed…`, buttons Sign in/Turn off/Copy what happened, one `.sub.err` in the list. :142-148. active.
- F19: "How to add a connection" sends open url https://code.claude.com/docs/en/mcp. :151. active.
- F20: `/mcp` typed opens Connections, never sent, box emptied; Actions list has no mcp row but has compact. :162-172. active.
- F21: `/unknowncmd` -> toast "/unknowncmd works only in a terminal", not sent, text kept; a path starting with `/` is sent as a message; chat-list command (`/compact`) stays text and is sent. :174-187. active.
- F22: Mid-turn connection failure: `.eline[data-trouble="conn"]` after the step, before Claude's reply, text "calendar stopped working, so Claude couldn't look in it.", buttons Reconnect/Open Connections/Copy what happened/Details, no Try again. :189-201. active.
- F23: Sidebar row "Needs you, sign-in, …" with red `.bars` while a connection awaits sign-in, back when not. :203-210. active.
- F24: Copy what happened: clipboard text has versions line, "Paste this into a Claude chat and ask what went wrong.", connection state with raw, step names; no chat text, no `/tmp/` path; "Copied" fades. :211-218. active.
- F25: Reconnect -> "calendar works again (reconnected at …)", no buttons, still mark, record stays. :222-227. active.
- F26: Terminal-held chat: note "This chat is open in Terminal, so its connections are changed there.", zero buttons; Change folder… `aria-disabled` with tooltip "open in a terminal"; `/cd ~` refused with toast, no continueSession sent, no folder list. :229-240. active.

### memory.mjs (long-day memory)
- F27: 10 cycles x 6 sessions (1200 items each, subagent 300, 60 shells): after forced GC, JS heap max < 16 MB; second->last heap <= 1.10x; DOM nodes <= 1.05x; listeners <= second. memory.mjs:195-199. active.
- F28: Each revisit lands at the same block key and y (±1 px) with exactly one range of keys shown in the mutation frames (R3.9). :123-138. active.
- F29: Past lists newest 50 of 61 lines. :193. active.
- F30: Sessions not in view hold no items, nor subagents. :194. active.
- F31: Per visit: two earlier pages (first cycle), subagent view and back, shell view from Past with >100 terminal lines, 4000-line toolOutput inject, Cmd+F "Reply" count, scroll to 30%+5%k. :139-169. active.

### menu.mjs (Actions list, model picker)
- F32: `/` first in empty box opens `#slash` above the box, box keeps `/`, focus stays in `#msg`; rows = ACTS (9: Rename…, Move to group…, Change folder…, Change model…, Change mode…, Connections, Copy session ID, Find ⌘F, Close chat ⌘W) then 8 fixture skills/commands as `/name`; groups "This chat"/"From your Claude"; no `/mcp`/`/model` rows; `/rules` present; `/harness:greet` (bundled harness skill) present, `/greet` and kit-common absent; `__` commands hidden. menu.mjs:25-42. active.
- F33: Arrows/Tab/Enter/click/Esc; prefix-first ranked filter; word-inside-name match ("/dep" -> `/fixture:deploy <env>`); Tab picks `/pr-review `; Send sends `/pr-review march`; `/` mid-text opens nothing; "No matching action". :43-72. active.
- F34: `/ren`+Enter runs Rename…; Actions button opens same list unfiltered with `/`, aria-expanded, typing narrows; Find, Change model…, Close, second press closes; Connections/`/mcp`/`/cd` actions never sent to Claude; pick goes before draft words; next typed key closes. :74-135. active.
- F35: Model list: header "Model", models Default/Fixture Large/Fixture Small, effort row (low,medium,high) under selected, ←/→ levels, Enter sends setModel `{model:fixture-large,effort:medium}`, stored in state.json `models[sid]`, menu item shows "Fixture Large, Medium"; click by mousemove+mousedown on `[data-eff]`; keyboard from arrow; Esc/Close send nothing; no model button on box row. :137-190. active.
- F36: Typed `/greet the team` is sent as `/harness:greet the team` (FR-HAR-03, R5.16). :192-199. active.
- F37: `/close` runs Close chat (sent 'close' or prompt 'close'). :229-232. active.

### modes.mjs (Change mode…)
- F38: Item right after Change model… in head menu; shows current mode ("Auto"); list headed "Mode" under arrow, focused; modes `Ask each time, Accept edits, Plan first, Auto, Skip all permission checks`; current marked `❯` + `aria-current`; each row one-line description; risky row `.risky` starts "Risky:". modes.mjs:26-39. active.
- F39: ↑/Enter sends setMode `plan`, list closes, focus `msg`, item updates to backend's status ("Plan first"); keyboard path; Esc sends nothing; click on `[data-mode]` row; Actions-list row "Change mode…" with "now Accept edits"; its Close sends nothing. :40-72. active.

### motion.mjs (R8.1, R8.2, R8.5, R8.6)
- F40: app.css source: no ease/alternate/pulse/blink in animation declarations, all @keyframes parsed, none animate opacity/visibility/color/fill/stroke. motion.mjs:18-24. active.
- F41: Sidebar sub-line tween: one 300 ms run, 3 keyframes (h 0px, h, h; opacity 0,0,1), middle offset 0.5 linear, id `side-line`; none under reduced motion. :25-38, :118. active.
- F42: Every running animation: linear, infinite, no alternate, props limited to transform/strokeDashoffset/backgroundPosition*, inside `.ind`; >20 running. :49-62. active.
- F43: Tidying-up (`compact`) mark: 4 `svg.stack`, per-frame at 60 fps over one loop+200 ms at 64 px: no jump >1 px, >=4 restarts out of sight, no overlap, no size change, <=2 distinct speeds, `overflow:hidden`, period/4 in 1000-1500 ms; no `.cr` rings. :63-90, :135-140. active.
- F44: Reduced motion: nothing playing, marks keep part count and box, none collapse; all parts inside 1em box; squares square at 9-64 px. :106-142. active.
- F45: Placement: sidebar marks centred in `.r-side` (<0.3 px); transcript marks centred on the ● column; each transcript mark's drawn centre within 0.5 px of ● ink centre at 1x and 2x on claude, running tool, agent one, wave row, live rule, compact, queued clock, done line. :145-212. active.
- F46: Live line mark on its 1px absolute `::before` rule, animations running/infinite/linear. :192-196. active.
- F47: Rebuilt mark keeps phase: `startTime === 0` before and after `render('side')`. :216-223. active.

### peers.mjs (messages between sessions)
- F48: Peer message cards `#log .ln.peer` x2: head "Message from <name>"; known writer name is a link (`[data-session]`) to that chat, unknown stranger plain; Markdown body; quiet card with own mark, not in `.prompt` band; no envelope, socket, framing, receipt, or CLI paragraph anywhere in the log; never "Report from a helper". peers.mjs:68-80. active.
- F49: Claude's SendMessage reply folds as "Sent a message to <name>", row `to “<name>”: <summary>` with link, expands to the sent Markdown text (class `.res.sent`), not the tool receipt. :82-89. active.
- F50: Real helper report keeps "Report from <description>" with clean text (hand-back wrapper stripped). :91-94. active.
- F51: Click on the name link shows that chat (`__plumie.current()`). :100-102. active.

### preview.mjs (R5.9 file preview, P5.2-P5.4)
- F52: Source file name opens preview (sends `preview`, not `open`); header name `open.ts`, meta `Text, N lines, in src`, no path; one `.pl` row per line; ≥4 bat theme colours incl. keyword `rgb(167,29,93)` light / `rgb(198,153,227)` dark; mono 12px JetBrains, `white-space:pre`; aligned right-aligned gutter; long line scrolls sideways; changes marked in gutter only (transparent bg); opens at first change with "Claude changed 1 line in this file."; only spans in code. preview.mjs:71-88. active.
- F53: Keys: Home/End/↓/↑ scroll; j k G g n / ignored; Ctrl+J does not switch sessions. :94-110. active.
- F54: Find: Find button, Cmd+F, count "1 of N" (N 3-9) for "execFile", `CSS.highlights` `pv-find`/`pv-cur`, Enter/Shift+Enter, Previous/Next/Close buttons (field keeps focus), wrap, Enter with bar closed steps, Esc closes bar then preview; Esc doesn't reach box or send interrupt; keys type in box after. :112-147. active.
- F55: Open in app sends `open`; click outside closes. :149-155. active.
- F56: Binary: no preview, backend log ` preview.open` + ` open how=reveal dry=true`; HTML: sent as `open`, no preview, Alt-click same. :157-166. active.
- F57: Paths in reply: existing ones (relative, absolute file, image, folder) get `.path-ok` + underline + pointer; missing path and `npm test` not; link colour = decoration colour; click text -> preview, relative -> preview under session folder (`REPO/REL`), image -> open, folder -> open, missing -> nothing. :168-200. active.

### queued.mjs (R5.5 queue, R5 one panel)
- F58: One panel: `#conv > .thread.panel` holds head, log, dock; none has own border/radius/panel class; box is last row under a 1px solid `--line-2` border, button row at its bottom. queued.mjs:94-103. active.
- F59: Posted band left edge 2.5px in app.css source (regex) and painted ≥2, starts at log edge, hit-testable. :104-111. active.
- F60: Messages sent mid-turn show as `.qpin [data-key^="q:"]` bands in order below `.liveln`; each at 0.5 opacity, still clock mark (circle+path, no animation), `--ink-3` text, same fill/edge/padding as posted band; no `.qveil`; "Send now" only on latest band (`.q-last > .q-now[data-send-now]`), middle on the band's bottom edge, 16px from right, tooltip "Send the waiting messages now; Claude reads them next", no words; Send now slides to the new latest band without being drawn at the new place first (Animation rate 0.1). :113-167. active.
- F61: Placeholder "N waiting for Claude's next step" / "Ask Claude…"; box buttons `actions,bg,stop,send`; idle `actions,send` with Send disabled. :168, :197, :234, :256, :272. active.
- F62: Running foreground Bash is a folded step "Running a command (click to expand) Bash(…)" above live line and queue; live line on 1px rule edge to edge taking no space; sidebar "Running a command, <t>, 2 queued"; shell mark `.bounce`; expanded state "Running, Ns" + note "Output shows when it finishes · Click the live line to watch it". :169-196. active.
- F63: Queue is the transcript's end (not pinned): 11px under live line, no line/shadow at top; scrolled up it scrolls away with the log, box stays. :202-215. active.
- F64: A landed message (appended `queued_command` attachment) becomes the posted prompt, swaps places with live line by exact offsets, nothing else moves, exactly one band at every observed frame, shapes of bands unchanged, text centred (offCentre ≤1). :221-256. active.
- F65: A third queued message + Esc: band vanishes, text returns to box, landed prompts stay. :258-266. active.
- F66: Idle session send: not queued (outbox `queued:false`), band at once, no copies; smooth scroll to end (scrollTo smooth, no jump, never back, rest ≤1); reduced motion jump; scrolled up stays. :268-336. active.
- F67: Queued image: paste -> `[Image #1]` tag + thumb; queued thumbnail loads from backend (`ref=queued:`), 240 px wide, click opens `.viewer`, Esc closes; on landing the transcript thumbnail has the same width/height. :338-370. active.
- F68: Two more queued, one click on Send now sends exactly one `sendNow {sid:C}` with no draft; both land. :372-382. active.
- F69: Wide windows 2400 and 900: band fills to log's inner right, box to panel right, band text ≤148ch, no step line overflows. :384-402. active.

### rail.mjs (R7 background panel, To review, who-started signs)
- F70: Tree under Main conversation: depth-1 children `Build image thumbnails`, `Serve the demo`; depth-2 `Resize the images`, `Watch the resize log`; ticks/corners geometry within 1px; main card "2 running in the background". rail.mjs:157-164. active.
- F71: Stop button beside each running shell/monitor card (`button.kstop[data-stop-bg]`, always drawn, card `.has-stop`), none on subagents. :165-174. active.
- F72: Opening a subagent card moves nothing (≤1px) and expands nothing. :175-182. active.
- F73: Past lines name the subagent ("X failed in Y"). :183-185. active.
- F74: Selected item: exactly one visible edge, 1px ink `rgb(31,35,40)` light / `rgb(230,237,243)` dark; no geometry change on selection; cards have even 1px border, inset bevel only, no blur, a name. :186-223. active.
- F75: Header shape identical across main/subagent/shell views (tops, heights, baselines ±0.5px); subagent crumb "‹ <title>" is only `[data-back]`; main header buttons `close-chat:Close chat,more:More for this chat`, subagent: `find:Find` only. :224-254. active.
- F76: Sidebar sub-lines mirror panel tree (keys, depth, names, order), bare names only, no count line; `#bgline .bgline` "N helpers, N commands and N monitors running" with moving marks above box. :255-275. active.
- F77: Shell/monitor view in pane: header (title, "Running, …", "Claude hears when it ends. In “…”"), crumb back, terminal output (`__plumie.term().lines`) with ANSI drawn, monospace, bold, read-only (`writable===false`), live append, monitor events, Past failed shell shows "Failed after … Optimiser ran out of memory" and CR-progress last state, no live line. :276-315. active.
- F78: Long output (6000 lines): tail first, "Show earlier output" (`[data-earlier]`), wheel scroll to top/end, place kept, loads to line 1, each line once, one `.term-box`. :316-348. active.
- F79: Subagent/shell views have no message box (shell with running: only Stop row); i, /, a, g, Esc, x, J, K do nothing; Main keeps draft; view restored after reload. :349-398. active.
- F80: Stop on shell card sends `stopTask {bg}` and opens nothing; monitor view Stop (title "Stop this command") sends stopTask, view stays. :399-412. active.
- F81: To review cards (`.rail .rv`): pointer cursor; click goes to Main with `[data-key="report:<id>"]` within 0..40 px of top, `.jump-mark` + 4px ring + tint, fades; marks nothing reviewed; `[data-reviewed]` sends `reviewed {agentId}` only, no view change/scroll; Past row opens subagent view; older report loads earlier pages (≥2 'earlier'); jump survives reload; missing report opens subagent view with no toast; Enter on focused card works. :413-473. active.
- F82: After `/clear` (conversation_reset): session continues under CL2, both pre-clear cards still to review, mark works, persists over reload, refused mark toasts "isn't in an open session". :474-495. active.
- F83: Waiting subagent: stays running with still kind mark "helper, started …, waiting on its background work", its shell under it with moving mark; main says "1 running in the background", word "Waiting for Claude", no moving main mark, no live line; after report moves to Past, shell as done (`class="chk"`), "Nothing running in the background", word empty, still grey square; sidebar sub-lines go. :496-526. active.
- F84: Leftover subagent with only CLI-listed work and a subagent whose meta says finished with no notification go to Past ("ended without a report"); leftover shell/monitor read "left over in …"; Past tooltips Command/Monitor; repeated waiting notifications fold to one `.waitnote` "…waiting on its own background work, 3 times, last at H:MM"; unfinished step reads "stopped". :528-551. active.
- F85: `!` runs: card "!<cmd>" pink `who`, "command, started by you", waiting-for-input is quiet (no pause bars), under-3s run no card until due, over-at-once no card/Past, ended run Past with `!`, creds refresh hidden, Claude's runs unmarked, Main counts only Claude's work. :554-587. active.
- F86: 11-item, 3-level sidebar tree (forks, subagents, shells, monitors), named by description else command, marks moving, no grouping/cap; `#bgline` "5 helpers, 4 commands and 2 monitors running"; monitor card tag "monitor", shell "command", same mark in card/sub-line/bgline; sub-lines go on end. :589-646. active.
- F87: Group creation from head menu (`#group-list [data-h="group-new"]`, `gp-input`, `group-save`) -> `Invoices|Not in a group`; only with PLUMIE_SHOTS. :629-641. active.

## External facts and quirks
- X1: Chrome snaps a 2.5px border to 2px; WebKit at 2x draws 2.5px. Suite runs at deviceScaleFactor 2 and reads the CSS source. Source: code (queued.mjs:69, :104-111).
- X2: Linux Skia rounds glyph ink boxes to whole pixels (● ascent 8.04 reads 9 at 12px), macOS does not; motion.mjs measures at 100x font size and scales. Source: code (motion.mjs:171-172).
- X3: A `<summary>` activates on Enter only if the keypress carries `text:'\r'`; `K.enter()` sends none. Source: code (made.mjs:153-156, rail.mjs:469-470).
- X4: First CDP key after a load is "primed" by cdp.mjs; rail.mjs sends Shift first. Source: code (rail.mjs:469).
- X5: Mouse wheel events each scroll the xterm about a line; ten dispatched at once take about one frame's ack (77 s vs fast). Source: code (rail.mjs:327-330).
- X6: Machine-load race: Send-now slide drawn between two frames on a loaded machine; fix = `Animation.setPlaybackRate 0.1` (queued.mjs:117-119). mcp sign-in at 2.5 s finished before Cancel at load average 8-12; fixture now loginMs 8000 (mcp.mjs:50-52). Source: code.
- X7: Smooth scroll at 2x rests up to 1px short of rounded end; dock height 111.17px fractional. Source: code (queued.mjs:305-307).
- X8: `HeapProfiler.collectGarbage` x3, `Runtime.getHeapUsage`, `Memory.getDOMCounters` (CDP) used for memory; renderer RSS via `lsof -ti tcp:$PLUMIE_CHROME_PORT` then `ps` children `--type=renderer` (macOS/BSD ps flags). Source: code (memory.mjs:91-107).
- X9: Memory trace dump via `Tracing.requestMemoryDump` (PLUMIE_MEMORY_DUMP). Source: code (memory.mjs:178-191).
- X10: Transcript formats pinned by fixtures: Write/Edit `toolUseResult` (`create`, `structuredPatch`), Bash `bashEditDiff {files, changedFiles, moreFiles}` (made.mjs:88-89), `queued_command` attachment (string or text+image prompt), `origin.kind:'peer'` + `<cross-session-message>`/`<agent-message>` envelopes (peers.mjs:21-24, :46-47), `conversation_reset`, `stop_hook_summary`, `task-notification`, `isAsync/async_launched`, meta.json `{agentType, description, toolUseId, spawnDepth, requestShape, finished}`. Source: code; the Claude Code transcripts topic doc is the home.
- X11: Scripted SDK (dev/scripted-sdk.ts) knobs used: `menu`, `mcp {loginMs, pendingMs, failLogin, servers}`, `sessions{start,state,steps,onSend}`, per-record `after`, `mcp:{name,status,error}`, `append`. The fixture's shells come from the transcript, so the backend can't stop them (rail.mjs:405-406). Source: code.

## Doc and code inconsistencies
- D1: AGENTS.md says page checks act through `window.__synopia`; all ten suites use `__plumie.*` (e.g. rail.mjs:138+). Doc side is stale (unverified: grep js/test-api.js for the exposed name).
- D2: rail.mjs:250 and :251 name the head menu as Find, Rename…, Move to group…, Change model…, Connections, Copy session ID; chat-head.js:87 builds Find, Rename…, Move to group…, Change folder…, Change model…, Change mode…, Connections, (Wake), Copy session ID. See B1.
- D3: motion.mjs:35 comment says tween is "height (eased) then opacity (linear)"; the check at :38 only requires the middle keyframe easing `'linear'` and offset 0.5. Comment/check wording differ (unverified which keyframe holds the ease).
- D4: made.mjs header (:14-16) lists screenshots `made-folded/photos-*/kinds-*/diff-<theme>.png` and code also writes `made-lines.png`, `made-changed.png`, `made-details.png`, `made-reply-<theme>.png` (:180, :185, :268, :271) not in the header. Doc side incomplete.
- D5: queued.mjs header :21-22 lists shots `default-, typed-, queued-typed-, scrolled-<theme>.png`; code also keeps `steady-before/after`, `centred-waiting/delivered` (queued.mjs:139-140, :252-253), writes queued-wide.png (:401) and queued-image.png.
- D6: mcp.mjs:9 header says `/unknowncmd works only in a terminal`; code matches. mcp.mjs:162 refers to "decision 61" while header says "Plumie P6, P7.2, decisions 21-23" (decisions listed incomplete; harmless).

## Assumptions to revalidate
- A1: preview.mjs depends on the real file `app/backend/src/open.ts`: its path (:18), its line count (:77), a long line (:85), `execFile` matching 3-9 times (:118), a hand-written patch at lines 24-27 (:41) giving "Claude changed 1 line", kw colour of bat theme. A rearchitecture that renames or rewrites open.ts breaks preview.mjs. Fix by pointing at a generated fixture file instead.
- A2: Hard-coded colours: `rgb(167,29,93)`/`rgb(198,153,227)` (preview.mjs:81), `rgb(31,35,40)`/`rgb(230,237,243)` (rail.mjs:215), `rgb(191,57,137)|rgb(247,120,186)` (rail.mjs:573). Theme tokens change break them.
- A3: Source-text coupling to css: motion.mjs:18 reads `../../css/app.css`; queued.mjs:111 regex `\.prompt \{[^}]*border-left: 2\.5px solid` on app.css. A CSS split or rename of app.css (plus `dark.css`) breaks both.
- A4: Fixture identities not in these files: menu/modes use session `11111111…` with a scripted process, 8 skills/commands in the folder, `harness:greet` bundle, models Default/Fixture Large/Fixture Small, mode set incl. risky; motion uses `44444444`; rail uses `66666666`, `bbbb0001/2`, `toolu_rsh/bmon1/bsh1/bsh2/bsh3` (from run.sh's fixture; unverified: read run.sh and the fixture generator).
- A5: Page DOM contract (ids/classes) is baked in: see list under "Selectors" below. A rewrite must keep them or these ten suites change.
- A6: made.mjs expects exactly 5 file blocks and heading strings (:120), 9 photos; depends on backend's one-time file stat ("looks at each file once", :116). A backend that re-stats would not break; one that never stats would.
- A7: made.mjs `open` with `--dry-run` logs ` open how=reveal dry=true` and ` preview.open` (made.mjs:248, preview.mjs:161): backend log line format is an interface.
- A8: memory.mjs bound 16 MB heap and 5% node slack (:195-198) are tuned to the current page; small baseline changes (e.g. bundled xterm) can trip. rss measured but not asserted (:95, :176).
- A9: rail.mjs assumes clock offsets: `.waitnote` "last at H:MM [AP]M" in locale (:544) and `Date.now()`-relative bangs (:558-565). Locale 24h or other formats are accepted by the regex only for H:MM and AM/PM.

## Bugs
- B1 [medium]: rail.mjs:251 regex `…groups:Move to group…,model:Change model….+,connections:Connections,copy-id:Copy session ID$` cannot match the menu built at chat-head.js:87, which has `cd:Change folder…` between `groups` and `model` (and `mode` after `model`; `.+` after `Change model…` covers mode but not cd). Scenario: head menu opened in the main view -> that check reports a failure. Not run; unverified: run `run.sh rail` or compare menuItems output. Likely stale since decision 61 added Change folder….
- B2 [low]: made.mjs:185 and :221 recompute theme from the env instead of using `THEME` (:124); harmless duplicate. rail.mjs repeats the same expression 5 times.
- B3 [low]: rail.mjs:398 and :486 both name checks 'the page reloads' (duplicate labels) and :458 'the page reloads after the jump'; a duplicate name makes failure lists ambiguous.
- B4 [low]: mcp.mjs:114 calls `row('plumie')` twice and the second `await` can see a different frame; benign flake only.
- B5 [low]: memory.mjs:100 `rss()` swallows every ps error and returns 0; if `PLUMIE_CHROME_PORT` is unset, `lsof -ti tcp:undefined` throws -> renderers [] -> rss 0 forever with no message. The check never asserts RSS, so a memory regression in native memory (images decoded at 16 MB each, the stated 2026-11-30 cause) is invisible; only the JS heap and DOM are asserted. Header says "1.1 GB" case but the 1.1 GB was renderer memory.
- B6 [low]: motion.mjs:61 check regex `^(...)$` is anchored but the diagnostic `bad()` at the same line uses an unanchored prefix test, so the failure message can list the wrong animations. Cosmetic.
- B7 [low]: queued.mjs:108 has an empty line inside the template literal body between statements (harmless); queued.mjs:298 `delete log.scrollTop` removes an own property but if the sample throws before, the log keeps patched `scrollTo`/`scrollTop` for the rest of the run (no try/finally).
- B8 [low]: preview.mjs:200 asserts `sent('open','preview').length === 2` after earlier clicks; this depends on exactly two sends since the last `spy()` at :194 (image open + folder open). Adding any automatic `open`/`preview` message breaks it (fragile count).

## Dead code, leftovers, stale comments
- L1: queued.mjs:9-10 header says "no veil", the check at :158 pins `.qveil` absent; keep as a negative regression check or drop with the class (unverified: grep css for `.qveil`).
- L2: motion.mjs:12 `check` ok; `writeFileSync` import used. made.mjs imports `clickOn, shot, png, line, keyTable` all used. preview.mjs imports `shot, keyTable, png, clickOn` used; `sleep` used. No unused imports found in the ten files.
- L3: preview.mjs:90 comment/`header` "Alt-click on HTML doing nothing more (P5.3)" and :165-166 test; Alt modifier test remains though the "hidden way" was removed. Keep as negative check.
- L4: rail.mjs:336-337 "g and G are gone with the keyboard modes" and :365 "no keyboard modes": checks pin the absence of removed features (negative regression pins; keep or retire together with the feature).
- L5: made.mjs:284 "no ⌘ machinery is left" (negative pin of removed `cmd-held` class).
- L6: Stale predecessor wording in comments (see Synopia list).
- L7: rail.mjs:11 header lists outputs `rail-tree.png, rail-open.png, rail-shell-*.png`; actual shots also `rail-review-jump, rail-waiting, rail-leftover, rail-noword, rail-who, rail-side-tree` (:473, :513, :546, :551, :586, :619).
- L8: mcp.mjs:21 hard-codes `/tmp/plumie-mcp-check/Garden party`, memory.mjs:14 `/tmp/plumie-memory`, queued `/tmp/plumie-queued`, peers `/tmp/plumie-peers`, rail `/tmp/fixture`: shared fixed folders; two parallel worktree runs collide (the mcp.mjs:75 comment says it removed one such fixed folder for shots).

## Improvement areas
- I1: Sleeps: rail 31, menu 22, preview 19, queued 8, made 4, modes 4, motion 4, mcp 2, memory 2, peers 0. Replace blind `sleep(N)` after clicks with `until(...)` (rail.mjs:139, :279, :297 etc.; menu.mjs:21 `sleep(300)`; preview.mjs:96-147 `sleep(50)` after keys). Speeds the suites and removes load-dependent flake.
- I2: Selector duplication: the same element lookups (`#log .fx[data-file=…]`, `#mcp-rows .cr[data-name]`, `.rail .card[data-agent]`) are repeated inline across suites; one small page-object module (helpers.mjs) would give a single place to change on rearchitecture.
- I3: made.mjs, preview.mjs and rail.mjs copy transcript record builders (`edit`, `write`, `report`, `wj`) rather than use helpers `records`; peers/queued/mcp use `records()`. Convergence reduces format drift.
- I4: made.mjs:143 and others set `id` attributes on elements to click by selector (`#sum-photos`, `#dv-rota`, `#pick-compact`, `pick-mode`) because the page re-renders; a `clickOn(elementExpression)` helper would remove the mutation of the page under test.
- I5: preview.mjs A1 coupling to a real source file; move to a generated fixture.
- I6: memory.mjs: assert RSS growth (renderer process) as well as heap, since images are decoded outside the JS heap (B5).
- I7: queued.mjs is 404 lines of one linear script mixing four concerns (layout, queue ordering, scroll, image); splitting into suites would localise failures (the file needs an unordered-state reset between scenarios).

## Interfaces
- Exposes: process-level contract of each suite: `node <suite>.mjs make <claude-dir> [<tasks-dir>]` (made, mcp, memory, peers, preview, queued, rail) then `node <suite>.mjs <url> <state-dir> [<claude-dir>]`; menu, modes, motion take `<url> <state-dir>` only. Outputs PNGs into state-dir and, via PLUMIE_SHOTS / PLUMIE_SLASH_SHOTS / PLUMIE_MODEL_SHOTS / PLUMIE_MODE_SHOTS / PLUMIE_MARK_SHOTS, to named dirs. Env: PLUMIE_CDP_THEME, PLUMIE_CHROME_PORT, PLUMIE_MEMORY_LOG, PLUMIE_MEMORY_DUMP.
- Consumes (test hooks `window.__plumie.*`): `current, cur, data, mounted, restoring, acting, readiness, view, term, find, mcp, mcpFrame, head, folderList, preview, buttons, focused, prompt, sent(type…), received(type…), spy, inject(frame), render(name), mark(key,size), marks`. Per suite:
  - made: current, preview, render, sent, spy
  - mcp: cur, current, folderList, head, inject, mcp, mcpFrame, mounted, sent
  - memory: cur, current, data, find, inject, mounted, readiness, restoring, term
  - menu: buttons, find, folderList, head, mcp, prompt, sent, spy
  - modes: head, sent, spy
  - motion: cur, current, data, inject, mark, marks, render
  - peers: current, mounted
  - preview: current, focused, preview, sent, spy
  - queued: cur, current, data, focused, mounted, received, sent, spy
  - rail: acting, buttons, cur, current, focused, head, inject, render, restoring, sent, term, view
- Injected wire frames (backend protocol shape pinned): `{t:'session', id, now|outbox|agents|background|bangs}`, `{t:'agents', sid, upsert}`, `{t:'items', sid, agent, upsert, total}`, `{t:'toolOutput', sid, agent, toolUseId, text}`, `{t:'creds', root, sids, phase, command, output, error, at, waiting, quiet, cardAt}`. Sent message types read: open{path,url,reveal}, preview, fileRead (must be 0), send, setModel{model,effort}, setMode{mode}, continueSession, interrupt, close, sendNow{sid,draft}, stopTask{bg}, reviewed{agentId}, view, earlier. Received: session{outbox[].queued}, ack, toast.
- Selectors (DOM contract), grouped: file lines `#log .ln.files > details.fold`, `.fx[data-file]`, `.fn`, `.fc`, `.fw`, `.gw`, `.fx-n`, `.fx-find`, `.fx-dv`, `[data-fx=open|reveal|diff|all|more]`, `.lcorner`, `.fxs`; preview `#preview`, `#pv-open|close|note|said|details|diff|code|lines|path|meta|find|findbtn|q|count`, `.pl.chg|cut`, `.no`, `.tx`, `[data-pv-step]`, `[data-pv-close]`, CSS highlights `pv-find`,`pv-cur`; Connections `#mcp-list|rows|close|note`, `.cr[data-name]` (`.wd .g .rot .lock .bt .btn[data-act] .sub .sub.err .sub.okm .raw`), `.cn-head .cn-foot`, `.eline[data-trouble=conn] [data-tr=raw|copy|open|reconnect] .copied`; head `.c-head #head-menu .hm-it[data-h|data-k] .hm-v [data-head-menu] .c-title .c-name .c-now .c-meta .c-acts .c-crumb[data-back]`, `[data-back-main]`; box `#msg #slash .it .n .d .h .grp .empty [data-i] [data-menu-close] .dock .composer .c-row [data-box=actions|send|stop|bg|model] #toast #model-list .eff .eff-o [data-eff] [data-ml-close] #mode-list [data-mode] [data-mo-close] .it.risky`; queue `.qpin .q-last .q-now[data-send-now] .prompt .liveln[.rule|.cmd] .qveil .thumbs .thumb.sized .viewer`; peers `.ln.peer .peer-head [data-session] .md .res.sent details.step details.fold .ln.agent .body`; rail `.rail .now .kid .tg .card[data-agent|data-bg] .main-row .pr[data-agent|data-bg] .rv .rv-open .m [data-reviewed] .kstop[data-stop-bg] .term-box .xterm-rows .bg-run .bg-end [data-earlier] .waitnote .who .ind .bars .bounce #bgline .bgline .txt`; sidebar `#groups .row[data-id] .r-side .r-state .r-main .r-agent[data-line] .g-name`; marks `.ind svg.stack`, animation id `side-line`; groups `#group-list [data-h=group-new|group-save] #gp-input`.
- Concurrency: each suite is one Node process driving one chrome-headless-shell page over CDP; sequential awaits; run.sh runs suites in parallel on separate chrome ports/state dirs (PLUMIE_CHROME_PORT). Page side: queued/preview/made run `requestAnimationFrame` samplers and MutationObservers inside the page. Backend runs `--dry-run` with the scripted SDK; fixtures appended to jsonl files live (queued.mjs:224, :245; rail.mjs:301, :516) and the backend's file watcher delivers them.

### Speed, memory, drawing measured
- memory.mjs: JS heap (GC'd) < 16 MB and no growth (10%), DOM nodes (5%), listeners; RSS logged only; cycle times logged (`PLUMIE_MEMORY_LOG`). Wall time: 10 cycles x 6 sessions x ~10 actions; 8-15 s waits.
- motion.mjs: animation property/easing/iteration/direction; per-frame geometry at 60 fps of the compact mark; painted size per mark x 3 colour sets x 7 sizes; centre offsets (<0.3 px, <0.5 px); reduced-motion screenshot.
- queued.mjs: per-frame scrollTop/scrollHeight, band position, Send now slide steps; frame counts printed not asserted (:326); geometry offsets ±0.5-1 px; opacity 0.5.
- rail.mjs: geometry within 1px/0.5px, computed edges and shadows, colours, wheel-scroll duration (comment: 77 s earlier, fixed by batching).
- made.mjs, preview.mjs, mcp.mjs, menu.mjs, modes.mjs, peers.mjs: no speed or memory measure; computed styles and geometry only (made: hint colour, guide 1px borders, grid column gap 0; preview: font, gutter, highlight colours; mcp: overlay bounds ±1.5 px; menu/modes: list right edge = arrow right edge ±1).

### Timing-sensitive or flaky patterns
- Fixed sleeps after input (see I1). Highest counts: rail.mjs (31): :139, :183, :278 `sleep(400)`, :301 etc. `sleep(800)` waits for "the UI state's patch" before reload (rail.mjs:392, :457, :485; a debounce interval assumed).
- Backend-timed events: made.mjs:117 5 s for gone detection, :247 `sleep(400)` for the backend log line; preview.mjs:160 `sleep(600)` for log; queued.mjs:239 `sleep(1500)` for outbox drop; mcp.mjs sign-in 8000/2500 ms with waits 3000/20000; mcp.mjs:225 `sleep(1500)` ("record stays"); menu.mjs:161 `sleep(1200)` for state.json write.
- Wall-clock dependent: queued.mjs live line "Running" after 3 s (scripted `running(58000)`), rail.mjs bangs `cardAt` windows (+2000 ms), mcp "Signed in fades" within 6 s.
- Animation sampling: queued.mjs slide (300 frames max) with playbackRate 0.1; motion.mjs pausing animations and stepping `currentTime`.
- Count assertions on `sent()` totals (menu.mjs:107, preview.mjs:200, mcp.mjs:181-187) break if the page adds any new message of that type.
- Environment: memory.mjs needs `lsof`, `ps` (macOS flags); queued.mjs `document.fonts.ready`; motion.mjs font metrics (JetBrains Mono, macOS vs Linux Skia, see X2).
- Shared mutable state: menu.mjs ends by closing the chat (`/close`); modes/menu use the same session `1111…`, so they must not share a state dir.

## Mentions of the predecessor name "Synopia" in the ten files
- made.mjs:7: "one line per file as Synopia's Files changed row (2026-12-04)".
- made.mjs:123: "folded by default, as Synopia's folded steps (decision 38)".
- queued.mjs:183: "the row has Synopia's words, its timer and the 2 queued".
- rail.mjs:522: "a finished turn has no word and Synopia's still grey square".
- No "synopia" in made import paths, urls, env names, or code strings; all four are comments. Also AGENTS.md says `window.__synopia` (D1).

## Open questions for the user
- Q1: Is `window.__plumie` the final name of the test hook, or does the rearchitecture rename it back or to a neutral name? All ten suites use it ~250 times.
- Q2: Should preview.mjs stop reading `app/backend/src/open.ts` (A1) before the backend is restructured? Recommend yes: generate a source fixture with a long line and the `execFile` token.
- Q3: Do `g`, `G`, `J`, `K`, `x`, ⌘-hold negative checks (L4, L5) stay as regression pins in the new architecture, or retire with the removed features?
- Q4: Is rail.mjs:251 (B1) currently failing on main? Settle: `app/web/dev/cdp/run.sh rail` (not run here).
