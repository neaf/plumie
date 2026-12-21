# Audit: docs-requirements

Scope: the three requirement docs, AGENTS.md, DEVELOPMENT.md, README.md, docs/architecture.md, the `.ai-notes` handover files, the seven Plumie storyboards. Goal: fold into one Plumie requirements doc where the current decisions win. Code claims were checked by grep only; anything else is `unverified`.

Short names: PR = docs/plumie-requirements.md (P-ids, principles, decisions "dec N"); R = docs/requirements.md; FR = docs/functional-requirements.md; ARCH = docs/architecture.md; SB = prototype/plumie storyboard.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| .ai-notes/README.md | 6 | yes |
| .ai-notes/app/README.md | 31 | yes |
| .ai-notes/app/sessions.md | 5 | yes |
| .ai-notes/plumie/backend-port.md | 104 | yes (lines 1-13 via a 2 KB preview) |
| .ai-notes/plumie/sessions.md | 7 | yes |
| AGENTS.md | 32 | yes |
| DEVELOPMENT.md | 87 | yes |
| LICENSE | 21 | partial (first 5 lines; standard MIT text, copyright line "2026 Tomasz Werbicki") |
| README.md | 71 | yes |
| docs/architecture.md | 545 | yes |
| docs/functional-requirements.md | 405 | yes |
| docs/plumie-requirements.md | 279 | yes |
| docs/requirements.md | 581 | yes |
| prototype/plumie/asks-storyboard.html | 845 | yes, as tag-stripped text (CSS, script, SVG dropped; lines cut at 420 chars) |
| prototype/plumie/reports-storyboard.html | 441 | yes, as tag-stripped text |
| prototype/plumie/connections-storyboard.html | 547 | yes, as tag-stripped text |
| prototype/plumie/chats-storyboard.html | 772 | yes, as tag-stripped text |
| prototype/plumie/header-storyboard.html | 802 | partial: stripped lines 1-120, 380-446 and a grep of the rest; the middle is mock frames |
| prototype/plumie/chat-storyboard.html | 899 | partial: stripped lines 1-50 and the summary, requirement-change, open-question blocks; mock frames and edge cases not read |
| prototype/plumie/files-storyboard.html | 937 | partial: same as chat-storyboard |

Not run, by instruction: tests, page checks.

## Functional behavior
Requirement map by area: which doc says what, and what wins. Dates are the docs' own.

- F1 First run and no Claude CLI/sign-in. R3.12/FR-SES-17 (folder list for good), R14/FR-STAT-06 (signed-out banner, `future`) -> PR P1.1 to P1.4, P7.1. Winner: PR. P1.2 and P1.3 are new; P1.3 text conflicts with SB connections (D14). Status: active (`js/trouble.js`, `official.js` in ARCH:143-145; unverified in code).
- F2 Start a chat and its folder. R3.3 (n key, folder list over main area, last folder selected, typed path, `mkdir -p`), R3.13/NFR-13 (never scan disk), FR-SES-02/-19, SB chats ("every new chat starts in a new folder") -> PR P2.1 to P2.6. Chain of supersession: dec 10 (2026-12-03, `~/Plumie/`) -> dec 45 (2026-12-09, "Select folder", superseded same day) -> dec 46 (2026-12-09, no chat without a chosen folder) -> dec 47 (2026-12-09, list stays, type beside it; addendum 2026-12-09 "no default folder") -> dec 57 (2026-12-10, folder first, box inactive until a pick, chat kept at pick). Winner: dec 57 as written in P2.2/P2.3. Dropped from R: typed paths (kept only as `/cd`, dec 61, 2026-12-17), keys n/o, "Create folder <path>" row. Active.
- F3 Open past chats. R3.2 (Open list, o key, "812 past sessions…"), FR-SES-03 -> PR P8.3, dec 29 (2026-12-04, "Past chats" at foot), dec 40 (2026-12-08, renamed "Open chat", id search), dec 43 (2026-12-09, foot order). Winner: dec 40/43. P8.5 (list only Plumie-started chats) is still open in backend-port.md:~88 (`unverified`).
- F4 Close chat. R3.6, R9.6 (x, x), FR-SES-04 -> PR P3.15, dec 16 (2026-12-03, ask only when stopping), dec 36 (2026-12-08, in-place "Confirm?"), dec 47/57 (no confirm before first message). Winner: dec 36 + P3.15. Active.
- F5 Titles and Now line. R3.4, FR-SES-05 (haiku, 20 s, 2 min spacing; FR-RES-04 2026-12-14 pause only at hard pressure) -> PR P2.5. Active.
- F6 Rename. R5.12c, FR-SES-06 -> PR P2.5, dec 37 (2026-12-08, rename also in CLI, sent to running Claude) -> dec 49 (2026-12-09, immediate, never to Claude). Winner: dec 49. Active.
- F7 Model and mode. R3.7 (header model button), Q6 (user's `auto`), R6.5 -> PR dec 18 (header button) -> dec 28 (2026-12-04, box row) -> dec 31 (2026-12-04, "Change model…" in chat menu) = P3.16; dec 44 (2026-12-09, "Change mode…", default Ask each time) -> dec 58 (2026-12-13, new chat starts in Auto) = P3.18. Winner: dec 31, dec 58. Active.
- F8 Terminal take-over, one writer. R3.2, R3.10, Q12, FR-SES-08 to -11 -> PR P7.7 (only the "Continue here" line). The take-over rules (SIGTERM/SIGINT, note to tty) are in R/FR only; PR never repeats them. Active, keep from R/FR.
- F9 Gone folders and "Change folder…". R3.11, FR-SES-16 -> PR P7.8 + dec 61 (2026-12-17). Winner: PR. Active.
- F10 State restore. R3.9, FR-STATE-01/02, ARCH "state.json" -> PR P3.13 (one line). Keep R3.9 detail. Active.
- F11 Message box. R5.13 (no Send button, "/ for commands", modes), FR-BOX-01 to -03 -> PR P3.1, P3.1a, P3.2, P3.3. Winner: PR (Send button, Attach, Actions, Stop beside Send; placeholder "Ask Claude…"). `!` shell mode: R5.13/FR-BOX-03 hold the detail; dec 25 (2026-12-04) keeps it; dec 56 (2026-12-10) adds "Send to background". Active.
- F12 Attachments. R5.13 (hover ✕ on thumbnail, `[Image #N]`), SB chat ("Remove" word, never a hover cross) -> dec 48 (2026-12-09, hover ✕ back). Winner: dec 48. SB chat is stale here (D6).
- F13 Queued messages / Send now. R5.5, R9.8 (f, f), FR-VIEW-04, SB chat ("Claude reads this next" heading) -> P3.5, dec 34 (2026-12-04, button on latest band with heading) -> 2026-12-10 amendment inside dec 34 and P3.5 (button alone, absolute, overlap allowed). Winner: P3.5 (2026-12-10).
- F14 Actions list and slash. R5.14, R5.15 (`/mcp`), FR-BOX-04/05, SB chat ("typing / opens nothing", "Actions picked as a chip"), SB connections ("Rejected: typing /mcp") -> dec 39 (2026-12-08, `/` list back, chip gone) -> dec 61 (2026-12-17, `/mcp` and `/cd` back as names for actions) = P3.14. Winner: P3.14.
- F15 Live line, steps, running command. R5.5, R5.6, R7.2, FR-VIEW-03/05 -> P3.4, P3.8, dec 41 (2026-12-08, running command shows stdout), dec 60 (2026-12-11/17, tidying up = stacking blocks). Winner: PR. Active.
- F16 Background work. R7.1 (side panel to the right, cards, Past, scheduled tasks, detached processes), R4.2 sub-lines, FR-BG-01 to -10 -> PR P3.9, P3.9a, P8.10, dec 1 (2026-12-03, one line between chat and box, no side panel), dec 30 (2026-12-04, sidebar sub-lines back), dec 42 (2026-12-09, "monitor"). Conflict: dec 1 says no side panel; backend-port.md "Done on the sweep branch" says the side panel stays beside the chat (D9). Unclear which is built (`unverified`; check `app/web/js/rail.js` mount).
- F17 Reports. R5.8, R7.1 "To review", R10, FR-REV-01, FR-BG-03 -> P3.19/P3.20, dec 51 (2026-12-09, messages from other sessions), dec 55 (2026-12-10, report card goes to Claude's reply). Winner: dec 55. See D8 for the "For review:" conflict.
- F18 Asks (questions, permission, plan). R6.1 to R6.9 (j/k, Space, i, Enter keys; Allow once/Always allow/Deny), FR-NEED-01 to -09 -> PR P4.1 to P4.11, dec 3, 12, 13, 14. Winner: PR (clicks, "Allow for this chat", Don't allow). Chain for the answered card: R6.7 (answer shows as your turn) -> dec 50 (2026-12-09, card stays, read-only) -> amendment inside dec 50 (2026-12-17, answered permission collapses to one folded line with check/cross). Winner: P4.9 (2026-12-17). Questions and plans keep the full card.
- F19 Files Claude made. R5.9 (Files changed row folded, counts open diff, ⌘-click paths), FR-VIEW-08/09/10/10a, SB files (Open/Show in Finder/Copy file buttons, Ready for you, first 5 then "Show 35 more") -> PR P5.2 to P5.7. Chain: dec 24 (first 5) -> dec 35 (2026-12-04, expand line) -> dec 38 (2026-12-08, whole list folded); dec 4 (2026-12-04, "Ready for you" dropped, P5.5), dec 33 (2026-12-04, counts toggle diff). Winner: P5.2 (decision 38 state). SB files is stale (D6).
- F20 Connections. R5.15, FR-BOX-05, SB connections -> P6.1 to P6.5, P7.2, dec 11, 21, 22, 23. Winner: PR. P6.5 text is stale (D13).
- F21 Errors and recovery. R8.2 sign-in expired + credential refresh, R2.8 "Reconnecting…", R2.9 memory line -> P7.1 to P7.10. Credential refresh and "Needs you, sign-in expired" are Synopia-only (see list below). P7.9 "Copy what happened" -> `events.ts`.
- F22 Sidebar. R4.1 to R4.9, FR-SIDE-01 to -06, SB chats (no "Not in a group" until a group exists; no drag; no double-click rename; no Move up/down) -> P8.1 to P8.10, dec 17 (2026-12-03, Move up/down + drag kept), dec 27 (2026-12-04, no "Your turn" word), dec 29/30 (2026-12-04, sidebar is Synopia's again), dec 52 (2026-12-09, Edit on hover), dec 53 (2026-12-09, no group line in header). Winner: PR P8 + dec 30. SB chats stale (D5).
- F23 Status words and marks. R8.1 to R8.7, FR-STAT-01 to -06 -> P8.2, dec 27, dec 60. Differences: R "Retrying, attempt 4 of 10" vs P "Trying again (4 of 10)"; R "Compacting context" vs P "Tidying up a long chat"; R "No updates for 16 min" vs P "No sign of progress for 16 min"; R "Your turn"/"Idle" words vs none. Winner: PR. Kind marks (R8.3 table) carry over unchanged; keep R8.3/FR-STAT-03.
- F24 Header and chat menu. R5.1 (title, Now, folder, PRs, tab name, memory, model button) -> P3 header paragraph, dec 28 (2026-12-04, option A split button; the SB body still recommends option C), dec 31, dec 53, dec 59 (2026-12-16, Copy session ID), dec 54 (Wake). PRs, tab name and memory dropped from header (Plumie "Dropped": PRs/tab name; memory "Advanced"). Winner: PR.
- F25 Peer chats and Wake. R2.9 third bullet (line 45) and dec 54 (2026-12-09), FR-RES-03. Active.
- F26 Zoom. PR P9.8/dec 32 only (2026-12-04). Active.
- F27 Look. R11 (slate), dec 26 (2026-12-04, plum `#462F40`/`#20171E`/cards `#312A2F`), FR-LOOK-01 to -03, R13 icon. Winner: dec 26 for colours; R11 for everything else. Dark switch: R11 "moon/sun icon, Alt-click follows system" vs P8.7 "three labelled choices Light, Dark, Match my Mac" -> winner P8.7.
- F28 Platform: daemon, handover, idle exit, Stop All Work. R2.8, FR-PLAT-04 to -10 -> P9.2 (quit asks "Claude is still working on 2 chats"). R2.8 says ⌘Q quits without asking and Stop All Work is ⌥⌘Q; P9.2 says Quit asks. Conflict (D10). Self-update: PR section 4 "Dropped: backend self-update (FR-PLAT-08)" vs README and DEVELOPMENT.md:15 saying the daemon restarts on code change (D11).
- F29 Process trees, resources, detached, find, harness. FR-PRC-01 to -04, FR-RES-01 to -10, FR-BG-09/10, FR-VIEW-22, FR-HAR-01 to -08: no Plumie-side counterpart in PR except P9.7 (idle release), P7.10 (low-memory line), "Advanced: memory per chat". Keep from FR; mark harness per D7.
- F30 Tooling and checks. FR-TOOL-01 to -08, NFR-01 to -13, AGENTS.md commands. Keep; fix counts (D17).

Synopia-only or likely Synopia-only requirements (drop or rewrite when folding):
- S1 R2.3 / FR-PLAT-03 Skyhost + SKY SSO auth, R8.2 "sign-in expired" credential refresh, `creds.ts` (ARCH:62 already says Plumie's page ignores `creds` frames), FR-STAT-02 refresh paragraph, R7.1 refresh card, R7.2 "Refresh credentials". PR section 4: "the typed sign-in refresh (R2.3)" dropped.
- S2 R9 keyboard modes, FR-KEY-01/02/04 to -08, FR-NEED-04 card keys, R6.4 keys, R5.12b viewer keys (z, 0, j k), R9.9 note. PR section 4 drops them; R9.3 (⌘⇧[ ]) and R9.9 (⌘F) stay.
- S3 R3.17 harness card ("Rules differ", `/rules`, R5.17), FR-HAR-05 to -07, `assess.ts`, `rules.js`. PR section 4 drops "the developer harness and 'Rules differ' card". README still ships the harness bundle (D7).
- S4 R4.8 / FR-SIDE-06 first-grouping suggestion (`future`), R3.6 closing note / FR-SES-15 (`future`), R14 signed-out banner / FR-STAT-06 (`future`): carry as "not planned" or delete.
- S5 R10 / FR-REV-01 "For review:" deliverables, blue badge, "To review" group, "N to review" (dec 4 calls the prefix a developer convention).
- S6 R2.7 window title "Synopia", R2.6 badge counting reviews, FR-PLAT-12 title strings.
- S7 FR-SES-20 / R3.15 `start_session` tool: PR P4.8 keeps one card ("Claude wants to start a new chat"), so keep, reworded.
- S8 R12 Gotchas that cite `defaultMode: auto` as the user's setting: Plumie sets Auto itself (dec 58, `identity.ts:45`).
- S9 Dropped by PR section 4 but still built: "backend self-update" and "setup checks" (D11).
- S10 R2.1 (a device-management tool), R2.3 (the author's sign-in setup), Q3 (why model calls cost nothing), FR (what the fixed default folder was), icon storyboard naming another app's layout (R:482): author's day-job context in a public repo (A5, Q4).

Performance, RAM and UI drawing requirements (collect for the new doc; all active unless noted):
- Perf-R2.9 (R:42-53, FR-RES-01 to -10). Light host. Pressure = macOS warning/critical or sessions above half of RAM. Idle end of a session's Claude process: 30 min in view, 10 min not in view, 2 min under pressure. Peer chats keep their process except under forced pressure (critical or above half RAM), then 2 min (dec 54, R:45). Titles/Now calls: one at a time, 2 min spacing per session, paused only at hard pressure (FR-RES-04, 2026-12-14; R:46 still says "none under memory pressure"). Detached scan every 3 s while Bash runs, else 15 s. Memory per session = physical footprint every 15 s, shown "Memory 2.9 GB." in header (R says header; PR calls memory "Advanced"). Low-memory line "Memory is low: sessions use 9.4 GB. Largest: …" (P7.10). Background priority `taskpolicy -b/-B`, applied within 5 s; thermal serious/critical also demotes the viewed session when the app is not frontmost. Not yet: SIGSTOP pausing; not planned: turn limit, runner per session.
- Perf-page-memory (R:49, FR-RES-10). Web view holds only the view on screen; other sessions keep sidebar data; shell terminal disposed on leaving; whole step results dropped; thumbnails 240 px high max, backend-scaled via `sips`, cached 16 MB, lazy-loaded; Past lists newest 50. Cause: 1.1 GB web view after 2 h with 6 sessions (2026-11-30), about 300 MB fresh.
- Perf-window (P3.12a, R5.12a, ARCH:286, 2026-12-15). The page holds the last 160 items plus pages you loaded; after 1.5 s at the end with more than 320 loaded it drops back to 160. Typing in the box changes nothing in the chat and lays out neither chat nor background panel.
- Perf-streaming (ARCH:121, 2026-12-09). `stream` frames up to 20 per second; only the streaming block re-rendered; `flicker.mjs` pins it. Stream throttle 50 ms (FR-VIEW-17).
- Perf-find (R5.12e, FR-VIEW-22, 2026-12-09). Search starts 150 ms after last key; slices of about 8 ms; no task above about 50 ms; cap 10,000 matches.
- Perf-idle drawing (R2.9:48, FR-RES-09, ARCH:192). Every running mark is its own `<svg>` or HTML box so the compositor turns it; the 1 s ticker writes a span only when text changes; marks.js syncs phases only when a mark came in. Known gap: not measured in WKWebView (FR:353).
- Perf-backend (NFR-06, NFR-09). Event loop never blocks past one 4 MB slice; no synchronous child process; first reads sliced at 4 MB. Targets: 50 MB parsed under 2 s; backend under 200 MB RSS with the 15 largest sessions (measured: first view 15 to 515 ms, 42 MB heap, 0.7% CPU idle, ARCH:380). Idle `claude` child 100 to 256 MB. State write at most 1 per s; code hash every 10 s; hash skips unchanged files.
- Perf-checks (AGENTS.md, DEVELOPMENT.md). Heavy page runs queue machine-wide, one at a time. `--changed` for work, full `--page` once before merge.
- Motion rules. R8.1/FR-STAT-01/NFR-03/AGENTS.md: running marks always move, linear, infinite, no ease, pulse, fade or blink; one cycle per 2 s, monitor 3 s; layout tweens allowed, about 150 ms per step, instant under reduced motion; a line whose text alone changes does not animate; every animation has a reduced-motion fallback that keeps the shape (R8.5). Dark/light switch instant (R11). No motion on its own: window never switches chats, a pick never jumps (principle 10). Send now "layout tween, never a jump" (dec 34). Tidying up: one block falls every 1.25 s, nothing overlaps, scales or fades; reduced motion shows three still blocks (dec 60). Sidebar sub-line leaves after 5 s with tween (R4.2). Smooth scroll to end on send, jump under reduced motion (R5.5). `motion.mjs` reads the CSS for banned motion (NFR-03).
- Depth/shadow rules. R11, AGENTS.md, FR-LOOK-01: blurred shadow only where the two main panels lie on the frame (conversation card above sidebar, shadow across the open tab: 16 px blur, 2 px down, `rgba(6,12,20,.30)`, dark `rgba(0,0,0,.65)`); overlays (slash menu, image viewer, drag copy) keep theirs; every inner element uses hard edges only: 1px border, `--raise` step, `--hi` top line, `--lo` bottom line (`--bevel`); no thick or coloured left edge on any card (R7.1:301, R11:435); message box flat (fill and left edge = mode indicator in R9.2, which Plumie dropped, so the reason is stale); attachment ✕ has "no blur shadow" (dec 48). Lines 1px; no ALL CAPS; shape carries meaning; sizes 81% of first draft; transcript 12 px JetBrains Mono NL, UI Atkinson Hyperlegible Next, both bundled.
- Frame/dark. Plum frame `#462F40` light, `#20171E` dark, dark cards `#312A2F` (dec 26); R11 dark values `#161D26`/`#242D38` are Synopia's. Frame with sidebar stays the darkest surface; status colours keep contrast on frame; WCAG AA text.
- Native scrollbar. The sidebar's native scrollbar stays as it is (author's note to this run). No doc states a rule on it; `unverified` in CSS (check: grep `scrollbar` in `app/web/css/app.css`).
- Layout numbers: rail 320 px (FR-LOOK-03), rail drops under the transcript below 990 px (R7.1), card at most 60% of chat height (P4.2), thumbnails at most 3 lines high / 320 px wide, page zoom 50% to 300% in Safari steps (P9.8), drag strip 270 pt (FR-PLAT-12).

## External facts and quirks
Doc-side facts only; each needs its topic doc. Sources are the docs, so `unverified` unless a grep confirmed.
- X1: `claude` pid files `~/.claude/sessions/<pid>.json` are undocumented; a format change makes terminals invisible, logged once. Source: FR CON-CC-11, R3.2. Code: `cli-terminals.ts`. unverified here.
- X2: `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1` is undocumented; without it status falls back to `send`/`result`. Source: R:470, FR CON-SDK-01, ARCH:369.
- X3: A folder's `.mcp.json` servers load without approval in SDK sessions (docs checked 2026-12-03 per SB connections). Source: vendor doc, via SB. Code: none (Plumie writes no setting).
- X4: Resume with another `cwd` keeps the id and writes into the old folder's transcript; only `resume` + `forkSession` + new `cwd` makes a new id. Source: FR CON-SDK-16, R3.11. Plumie dec 61 (2026-12-17) adds that CLI 2.1.345 answers "/cd isn't available in this environment." through the SDK (docs/Agent SDK.md "No /cd through the SDK", not read here).
- X5: `renameSession`/rename written at once, running Claude keeps the old name in memory (dec 49). Source: docs/Claude Code transcripts.md "A session's name" (not read here).
- X6: Claude Code writes a running Bash's output to a file found by task id about 2 s into the command (dec 41). unverified here.
- X7: `footprint` counts shared memory once per process (FR:356); `taskpolicy -b -p` is the only lever that works both ways (FR:367).
- X8: Native drag unreliable on `<button>` rows (CON-WK-06); WKWebView `pageZoom` used for zoom (dec 32); `navigator.clipboard.writeText` works on `http://127.0.0.1` (ARCH:394).
- X9: macOS 26 is the stated floor (README:5, Info.plist per NFR-10) but FR NFR-10 calls the true floor `unverified`.
- X10: The SDK pin: FR says SDK 0.3.330 / CLI 2.1.325-2.1.330; dec 61 cites CLI 2.1.345. The pin file was not read (`app/backend/package.json`: check `@anthropic-ai/claude-agent-sdk` version).

## Doc and code inconsistencies
- D1: AGENTS.md:1, DEVELOPMENT.md:1 and 5 say "Synopia"; README.md says Plumie; the repo remote is `git@github.com:neaf/plumie.git`. AGENTS.md:23 says "The repo is public (github.com/neaf/synopia)"; README.md:11 says private repo `neaf/plumie`. Fix both to Plumie (privacy rule then needs a decision, Q3).
- D2: AGENTS.md:17 and :18 are two same-backend lines that contradict each other (first: Plumie runs Synopia's backend, run with `<synopia repo>`; second: Synopia runs this backend, run with `<plumie repo>`). `app/backend/dev/same-backend.sh` exists (21 lines, takes one other repo). Both go when Synopia is dropped.
- D3: Env names. DEVELOPMENT.md:24 and :28, ARCH:297, FR-TOOL-04 give `SYNOPIA_STATE_DIR`, `SYNOPIA_SNAPSHOT`, `SYNOPIA_SDK_SCRIPT`, `SYNOPIA_EXIT_IDLE_MS`, `SYNOPIA_DEBUG_DRAG`; the shell reads `PLUMIE_STATE_DIR`, `PLUMIE_SNAPSHOT`, `PLUMIE_SDK_SCRIPT`, `PLUMIE_EXIT_IDLE_MS`, `PLUMIE_DEBUG_DRAG`, `PLUMIE_CHATS_DIR` (`app/shell/Backend.swift:66-68,251` and a grep of `app/shell/*.swift`). Docs change. DEVELOPMENT.md:24 also uses `build/Synopia.app` and `pkill -x Synopia`; `app/build.sh:11` builds `build/Plumie.app`. AGENTS.md:21 names `build/Synopia.app`. `identity.ts:9-13` keeps `SYNOPIA_` as the backend's env prefix by design (tests: `SYNOPIA_TEST_RUN`, `SYNOPIA_GOLDEN`, `SYNOPIA_PERF`); decide whether that prefix stays.
- D4: `.ai-notes/app/README.md:14` says `open build/Synopia.app`; build output is `build/Plumie.app`. Its title "Synopia app: handover" and the "22 suites"/"23 page suites" counts (:9, :10) are stale: `app/web/dev/cdp/run.sh:70` lists about 48 suites (`unverified` count by token split), 51 `.mjs` files in `app/web/dev/cdp/`. FR-TOOL-01 says 23 suites, ARCH:171 says 35 suites. Pick one and generate it.
- D5: SB chats (2026-12-03) says: "Not in a group" heading shows only once a group exists, no dragging ("Rejected"), no double-click rename ("Rejected"), no Move up/Move down ("Rejected"), every new chat starts in a new folder, row "Past chats", "Help" and "Copy what happened" in the foot, "Your turn" word. PR P8.9, P8.4, dec 17, dec 30, dec 29, dec 43, dec 46/57, dec 27 say the opposite. SB notes at the top flag only some of these. PR wins; storyboards stay as history.
- D6: SB chat (2026-12-04) says Stop on scheduled task (P3.9a row has Stop, open Q3), "Claude reads this next" heading, "Remove" word on attachments, typing `/` is plain text, Actions picks a chip, version button in header, shrinking rings, "Past chats". PR says no Stop (P3.9a, dec 20), no heading (dec 34 amended 2026-12-10), ✕ (dec 48), `/` opens list (dec 39), no chip (dec 39), model in menu (dec 31), blocks (dec 60). SB files (2026-12-04): Open/Show in Finder/Copy file buttons, Ready for you, "Done reading", first 5 + "Show 35 more", sidebar "Ready for you: N files", Dock badge counts files: PR P5.2 to P5.5, dec 4, dec 38 replace all of it. SB asks (2026-12-03): Dock badge counts "Ready for you" (P5.5 dropped); first sidebar notes added later. SB connections: "The sidebar's footer always has Copy what happened and Help" (dec 29 removed); "Rejected: Typing /mcp" (dec 61 allows).
- D7: PR dec 2 (2026-12-03) "Skills shipped with Plumie: none", PR section 4 "Dropped: the developer harness and 'Rules differ' card (R3.17, R5.17)" and "setup checks" conflict with README.md:49-57 ("The bundled skills", `app/harness/` pinned agent-harness, `/harness:` list), DEVELOPMENT.md:44-52, ARCH rows `bundle.ts`, `assess.ts`, `rules.js`, FR-HAR-01 to -08, `.ai-notes` leftovers. Code location `app/harness/PIN` and `bundle.ts` exist per ARCH (`unverified`: file listing not run). Q1.
- D8: PR dec 4 (2026-12-04) says "The `For review: ` helper prefix is a developer convention Plumie doesn't ship" and P5.5/decision 4 drop review marks; P3.20 and dec 55 (2026-12-10) build the "Reports to read" card for "For review:" helpers only, with "Got it". R10 and FR-REV-01 describe the same card as "To review"/"Mark reviewed". One of them is wrong about whether the prefix is part of Plumie (Q2). FR Known gaps:313 "For review: prefix stripped only in To review".
- D9: PR dec 1 (2026-12-03) "no side panel, one line with Show" vs backend-port.md "Still open, page: the side panel stays beside the chat, the background line's Hide and Show toggle it" vs PR P8.10/dec 30 sub-lines. R7.1/FR-BG-01 still describe the panel as the main thing (card tinting, Main conversation card, "Past"). Needs a code check of `app/web/js/rail.js` and `index.html`.
- D10: R2.8:38 ⌘Q "quits only the app, without asking"; P9.2 "Quit asks 'Claude is still working on 2 chats' with 'Keep working in the background' and 'Stop Claude and quit'". FR-PLAT-06 matches R. Shell: `Menus.swift` has "Quit Plumie" at line 19 (`unverified` whether it asks).
- D11: PR section 4 lists "backend self-update (FR-PLAT-08)" as dropped; README.md:30 and DEVELOPMENT.md:15 describe the daemon hashing its code every 10 s and handing over; ARCH and FR-PLAT-08/-09 describe it; "Restart Backend Now…" is documented as a feature (README:30). The "dropped" line is stale (probably meant the app binary does not self-update, P9.5).
- D12: R2.9:46 says Title/Now calls run "none under memory pressure"; FR-RES-04 (2026-12-14) and ARCH:70 say only hard pressure. R2.9 is stale. R2.9:48 sidebar/marks fine.
- D13: PR P6.5 ends "Pending the author's confirmation (see Open)". PR section 7 Open lists only the "Something else…" check; dec 21 says "The author accepted the design as recommended (2026-12-03)". Stale. Same for dec 18 (kept with a "superseded in part" note, fine).
- D14: P1.3 says the line "reads 'You're signed out of Claude.'" with "How to sign in", "Try again", "Copy what happened"; SB connections scenario 5 says "You're signed out of Claude, so this message wasn't answered." R8.2 says "Needs you, sign-in expired". P8.2 says "Signed out". Pick one sentence.
- D15: PR numbering gaps and order: P3.17 printed after P3.18 (:123-124), P5.1 retired, P8.6 removed, P8.8 absent, dec 8 "Replaced by decision 21". Intended (ids stable). FR: two `FR-BG-07` entries (:117 and :119), `FR-KEY-07` before `FR-KEY-06` (:159-160), `FR-SES-20` before `FR-SES-19` (:51-52), `NFR-13` before `NFR-12`, R3.16 absent, ARCH traceability lists FR-BG-07 twice (:492-493) and has no FR-SES-20..., FR-VIEW-21 and FR-STAT-... missing rows (`FR-VIEW-21`, `FR-SES-...`: not in traceability table; `FR-VIEW-21` appears only in FR). ARCH:121 starts a table row without `|` (`js/transcript.js` row renders broken).
- D16: Reports numbers: PR dec 55 says "993 reports in 59 chats", SB reports says "878 helper reports in 59 local chats". Both "measured 2026-12-10" (`unverified`: no script).
- D17: PR P3.1 placeholder "Ask Claude…" vs R5.13 "/ for commands"; FR-BOX-01 same as R. PR wins.
- D18: SB header (2026-12-04) top line says option A was picked; its body marks option C "Recommended" and A "Not recommended", and still shows the version button on the box row, "Chat" menu name, "Find" as header button. Dec 28 records this ("storyboard is design history").
- D19: R5.1 header content (folder, PRs, tab name, memory) vs P3 header (title, Now, "Works in", no PRs). R5.1/FR-VIEW-01 "model button" gone (dec 31).
- D20: R4.1/R11 describe "the sidebar is the only dark area" on slate; FR-SIDE-01 says slate `#2E3E52`; dec 26 plum. AGENTS.md has plum. FR-LOOK-01 notes plum in parentheses. Fine but must be merged.
- D21: R6.5:279 "a new session starts in the user's permission mode (`auto`)"; Q6 same. dec 44 first said new chats start "Ask each time"? No: dec 44 says until now Auto; dec 58 says start in Auto via `identity.ts` `defaultMode` ('Plumie' => 'auto', `identity.ts:45`, confirmed). Doc wording in R/Q6 should point to dec 58.
- D22: `.ai-notes/README.md:6` "Synopia is being dropped, 2026-12-04, so no more ports" vs AGENTS.md:17-18 dual-backend rule and `backend-port.md:3` "so that Synopia's backend can take the same changes". backend-port.md is a porting recipe for a project being dropped and lists leftovers already done on the `sweep` branch (:~92-100).
- D23: README.md "The first window asks you to pick a folder" (:30) and "A chat with a new folder works in ~/Plumie/" (:68) fit dec 57/P2.2. README:7 "Access to the private repo" OK. README does not say macOS floor source. Fine.
- D24: FR-PLAT-11 Dock badge = needs + review; PR dec 4, ARCH:295 and `--badge needs` (Plumie's shell, ARCH:295; `app/shell/Backend.swift` has `ready`/badge text, unverified exact args). FR line is Synopia's.
- D25: FR line 3 and R line 3 banners say "read Plumie where it says Synopia" but body text still says "Synopia" 72 times in R, 43 in FR, 42 in PR, 25 in ARCH, 8 in DEVELOPMENT.

## Assumptions to revalidate
- A1: Claude Code CLI and the SDK keep the undocumented bits (pid files, state-events env, JSONL record shapes, `claude mcp login` needing a TTY). Baked in: `cli-terminals.ts`, `sdk.ts`, `claude-jsonl.ts`, `mcp.ts`. If false: terminals invisible, no live status, diffs gone.
- A2: macOS 26+ and the WebKit floor (subgrid, CSS.highlights, inert, `Array.findLast`, `CSSAnimation.startTime`) (CON-WK-04, NFR-10). `unverified`. Breaks: page features on older macOS.
- A3: One user, one machine, 16 GB (NFR-09, R2.9). Memory thresholds (half of RAM, 10/30/2 min) assume it. Plumie's audience (people who aren't developers, P1) may differ: ARCH:379 notes "Not measured: MCP servers, long-session growth".
- A4: Plumie runs Claude with the user's settings; Auto mode needs the settings to allow it (P3.18). If the setting is absent, nothing is passed (dec 58).
- A5: `~/Plumie/` writable without a macOS prompt (dec 10, P2.6). If macOS adds privacy gating, chat creation fails.
- A6: Reply detection by shape (P3.20: first message longer than two lines, 100 chars a line) measured on one author's chats (dec 55). Revalidate on other users' chats.
- A7: Page checks on chrome-headless-shell are the contract (NFR-04/05): "no manual checklist" while FR Known gaps lists shell behaviours no check covers (FR:317).
- A8: One window and one page per daemon (Q7). Two windows would break UI-state last-writer-wins (R3.9).
- A9: `window.__synopia` and DOM ids as the page-check contract (ARCH:301); the new doc must keep ids stable or move them with suites.
- A10: Fonts bundled, nothing fetched at run time (R2.1/NFR-10). The prototype storyboards load Google Fonts when opened (R:529).
- A11: AGENTS.md rule "git history up to the Phase 2 commit holds real work data; scrub first, asking the user" (FR:358, `.ai-notes/app/README.md:22`, "Done 2026-11-24; history scrubbed" in the same file): whether the scrub is done is contradicted inside one file (`unverified`: check `git log` for the pre-scrub commits).

## Bugs
Doc defects (no code was changed or run):
- B1 [medium]: AGENTS.md:17-18, two contradictory same-backend commands. Scenario: an agent runs the first with the Plumie repo as the "synopia repo" -> prints differing files or exits 2, then the second is run -> unclear which repo is source of truth.
- B2 [medium]: DEVELOPMENT.md:24-28 gives `SYNOPIA_*` env names and `build/Synopia.app`. Scenario: a developer follows the "test app on its own state" recipe -> `open` runs a missing bundle; env ignored (shell reads `PLUMIE_*`, `Backend.swift:66`).
- B3 [medium]: PR dec 4 vs P3.20/dec 55 (D8). Scenario: a requirement author removes the "For review:" prefix per dec 4 -> the "Reports to read" card (P3.20) loses its trigger.
- B4 [low]: ARCH:121 is a table row missing its leading `|`; it renders as plain text under the table, so the `js/transcript.js` module is missing from the page-module table in rendered markdown.
- B5 [low]: FR duplicate ids (`FR-BG-07` twice, :117/:119) make "FR to module traceability" ambiguous (ARCH:492-493 repeats it).
- B6 [low]: PR P6.5 "Pending the author's confirmation (see Open)" points at a missing item (D13).
- B7 [low]: PR P3.17/P3.18 order; `P3.9a` row says "A task has no Stop" while SB chat's P3.9a says Stop; doc readers pick the wrong one if they read the SB first.

## Dead code, leftovers, stale comments
- L1: `.ai-notes/plumie/backend-port.md` whole file (porting recipe for a dropped Synopia; "Leftovers each branch reported" :~75-95 mostly closed by the `sweep` branch).
- L2: `.ai-notes/app/README.md` (handover for the 2026-11-24 rearchitecture; "State on 2026-11-24"; "What is left" first two bullets already done).
- L3: R4.9/R5.4/R6.9/R7.4/R8.7 "Rejected" lists and R16 Design notes: keep only as a "do not bring back" appendix.
- L4: R:481-482 icon files section describes "Eye" slate; Plumie is plum (dec 26, FR-PLAT-18 still "Eye" slate wording).
- L5: R2.7 `window title "Synopia"`; FR-PLAT-12 same.
- L6: FR "Known gaps" entries about Synopia-only tools: FR:279-282 process trees (kept), FR:313 "For review prefix", FR:358 Q1 scrub.
- L7: R:515 and FR:374 "Open items tried and reverted (2026-11-27)" and `FR-ITEM-*`: history only. `prototype/open-items-design.md` and `open-items-storyboard.html` exist (not assigned); fold or delete with the rest.
- L8: FR "Decisions (2026-11-24)" Q1 to Q11, Q-numbers cited in code comments (FR:9); a merged doc must keep the Q ids that code comments cite, or the comments change.
- L9: ARCH:196 protocol history line "Synopia's backend has them too, and its page ignores them" (Synopia-only note).
- L10: ARCH:62 `creds.ts` row says Plumie's page shows none of it: module is alive in the backend only for Synopia.
- L11: `docs/` has no file for Plumie-only topics other than PR; `prototype/app.html`, `prototype/*-storyboard.html` (kind, status, needs-you, composer, folders, queued, shell, table, unread, working-shell), `prototype/storyboards/` are Synopia design history (DEVELOPMENT.md:77 says docs/requirements.md wins over them).

## Improvement areas
- I1: Three docs say the same thing with two id schemes (R-numbers, FR ids, P ids) plus "from:" back-links. A single doc keeps one id scheme (P ids are stable and already carry `from:` links) and a trace table P-id -> module -> check.
- I2: Dated decision history lives inside requirement bodies (long parentheticals in P2.2, P3.5, P4.9, R5.5, R7.1, R8.2). In the new doc, keep the current rule as one sentence and move the "until <date>" history to a decisions log with ids and dates.
- I3: Every claim about code in ARCH (module names, timers, caps) is hand-written and already drifts (D4, D12, D24). Generate counts (suites, protocol VERSION, caps) from code or drop them.
- I4: The word table (PR section 2) is guidance (author, 2026-12-04) but principle 4's check says a page check finds none of the developer words: mark which words are checked.
- I5: Perf/RAM numbers are scattered across R2.9, FR-RES, ARCH Risks, NFR-09: gather into one "Performance and memory" section with owner module per number.
- I6: The "Left out from Synopia" section (PR section 4) is the only place saying what was removed; once Synopia is gone, turn it into "Not planned".
- I7: Storyboard HTML repeats hand-copied notes at the top ("Note, 2026-12-04…") because they are never regenerated; one banner "design history; requirements doc wins" would do.

## Interfaces
- Exposes: the requirement ids other aspects cite: P ids (PR), decisions 1-61, R-numbers, FR ids, Q1-Q11, NFR-01 to -13, CON-* facts. Code comments cite these (for example `identity.ts`, `status.ts`, `web/js/*.js` headers cite "decision 47", "R5.9", "P3.12a"). Renumbering breaks those citations.
- Consumes: code facts checked here: `app/backend/src/identity.ts` (defaultMode, DEFAULT_APP = 'Synopia' at :31), `app/web/js/protocol.js:8` (`VERSION = 10`, matches ARCH:196 and backend-port.md), `app/web/dev/cdp/run.sh:70` (suite list), `app/build.sh:11` (Plumie.app), `app/shell/Backend.swift` (PLUMIE_* env), `app/check.sh` (four pass lines: backend, shell, web, page), `app/backend/dev/same-backend.sh`.
- Concurrency: none (docs). Docs describe: one Node event loop in the daemon, AppKit main actor in the shell, one page main thread (ARCH:185-192).

## Open questions for the user
- Q1: Does Plumie keep the agent-harness bundle (README, DEVELOPMENT, `app/harness/`, FR-HAR) or drop it (PR dec 2, section 4)? Recommend: keep the bundle; drop the "Rules differ" card and `/rules` (README says users get skills; the conflict card is a developer feature). Then rewrite dec 2 and section 4.
- Q2: Does the "For review:" prefix stay (P3.20/dec 55 build on it) or go (dec 4)? Recommend: keep it only as the trigger for the "Reports to read" card and say so in dec 4.
- Q3: AGENTS.md says the repo is public at `neaf/synopia`; README says private `neaf/plumie`. Which, and does the privacy rule (no day-job content) apply as strictly? Docs name a device-management tool, the author's sign-in setup, the default folder's origin, the machine's origin and another app (R:21,23,482; FR:269, Q3). Recommend: remove them in the fold.
- Q4: Keep the backend env prefix `SYNOPIA_` (tests and tools, `identity.ts:12`) or rename to `PLUMIE_` now that the shell reads `PLUMIE_*`? Recommend: rename; one prefix.
- Q5: Quit behaviour: ⌘Q with no question (R2.8) or with the "Claude is still working" sheet (P9.2)? Recommend: the sheet only when something runs (matches Stop All Work logic).
- Q6: Is the side panel beside the chat still built, or only the one line between chat and box (dec 1, backend-port.md "Still open, page")? Needs a look at the page.
- Q7: Does the sidebar's native scrollbar need a written rule? No doc states one; you said it stays as it is. Recommend: one line in the new doc ("sidebar uses the native scrollbar; no custom scrollbar CSS"), and a grep check.
- Q8: Fold order. Recommend: one `docs/requirements.md` (Plumie), P ids as the main ids, R/FR ids kept only as `from:` back-links, Q1-Q11 and decisions 1-61 kept in a dated log at the end, storyboards marked history.
