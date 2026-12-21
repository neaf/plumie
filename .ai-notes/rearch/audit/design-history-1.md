# Audit: design-history-1

Ten design-history files in prototype/. Read-only audit. Compared against docs/requirements.md (R), docs/functional-requirements.md (FR), docs/plumie-requirements.md (P). Dates are as stated in the files or in the docs; undated files say so.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| prototype/composer-storyboard.html | 780 | yes |
| prototype/folders-storyboard.html | 878 | yes |
| prototype/kind-storyboard.html | 642 | yes |
| prototype/needs-you-storyboard.html | 547 | yes |
| prototype/open-items-design.md | 446 | yes |
| prototype/open-items-storyboard.html | 1638 | yes |
| prototype/queued-storyboard.html | 472 | yes |
| prototype/shell-inventory.md | 55 | yes |
| prototype/shell-storyboard.html | 1655 | yes |
| prototype/status-storyboard.html | 849 | yes |

Total 7962 lines. The copied-CSS blocks in open-items and shell storyboards (app.css and dark.css snapshots, 2026-11-26) were read; they restate app CSS, not new decisions.

## Per-file record
Format: question, decision (date), recorded where, decided only here, Synopia-only, perf/motion/depth/drawing notes, proposed fate.

### composer-storyboard.html (undated; v3 chosen 2026-11-25 per R9.2)
- Question: where does the message box sit relative to the transcript, and how do sent, queued and being-written messages differ?
- Decision: one panel from title down; box is the last row under a 1px line; insert mode = the `❯` band's fill and 2.5px blue left edge in the place it lands; queued = still clock in place of `❯` (v3 recommends C: clock band, line above the queue); no Send button, no mode label; Esc, Esc puts queued text back in the box; unsent part pinned at most half the panel when scrolled up.
- Recorded: R5.13 (box as band, 1px line), R9.2 ("storyboard v3 A"), R9.4 (Interrupt?), FR-BOX-01, FR-KEY-02, FR-VIEW-04, P3.5. Partly superseded: FR-VIEW-04 says the whole band at half opacity, queue scrolls with the transcript and is not pinned (2026-11-25), and "no send tween". The storyboard's v3 C (line above the queue, pinned half-panel, send tween, 1-line box) was not adopted: R5.13 keeps a 3-line box.
- Decided only here: none that survives. Open questions (clock vs queued arc, 1-line box, queue cap, edit one queued message) are answered or dropped elsewhere; nothing records "after Esc, Esc the text is marked in the box".
- Synopia-only: all of it, as Synopia's chat shape. Plumie P3.5 replaces the queue look (waiting band, "Send now" button, decision 34).
- Perf/motion/depth/drawing: send tween guess 150 to 200 ms, then decided no tween (FR-VIEW-04). Ruler ticks prove "nothing moves when Claude takes a message" (layout-stable queue: only the veil/line top moves). Insert-mode 2px ring moved onto the row (shape, not tint). Dark palette copied. Loads Google Fonts from the network (line 9-10).
- Fate: keep as design history (it is the only drawing of the box states), or delete once the Plumie requirements doc carries the queue and box rules (P3.5, R5.13, R9.2 text). Lean: keep until Plumie has its own composer storyboard under prototype/plumie/.

### folders-storyboard.html (approved 2026-11-25)
- Question: how do you start or open a session in any folder, on a new machine and after a year, without scanning the disk?
- Decisions (2026-11-25): n opens a folder list (folder on screen preselected); Open session via o; one fuzzy matcher (port of nota, fzf v2) for folder list, Open list, `/` menu, model picker; typed path completes on Tab with one readdir; missing path offers "Create folder X and start there" (mkdir -p, Synopia's only disk write); gone folders named, opened read-only, continue as a fork; no Finder row, no worktree rows, no ⌘N/⌘O, no guessing a moved repo; no directory scans ever; stat only rows on screen.
- Recorded: R3.2, R3.3, R3.11, R3.13, R3.14, R9.7; FR-SES-02/03/16/18/19, NFR-13, FR lines 270-271 (rejected list), "Design notes".
- Decided only here: protected-folder list lives in one backend module (the table in "What Synopia reads from disk"); score constants for the matcher (16 per letter, bonus 10/9/8/7, gap -3/-1, title tie-break `total*64+min(63,title)`). Check whether FR-SES-18 or fuzzy.js records the constants; unverified (check: grep the constants in app/web/js/fuzzy.js and its test).
- Synopia-only: yes (n/o keys, sidebar footer, nota). The folder/session picker may carry into Plumie; the keys do not.
- Perf/motion/drawing: no scans, one stat per on-screen row, one readdir on Tab; matcher runs in the backend, page only draws highlights (page stays light); linear 2 s marks. Uses `box-shadow: 0 8px 24px` on rejected-option mock-ups (menu, finder), not an adopted element. Local fonts, no network.
- Fate: keep as design history (the only place the full flow table and the rejected list live in picture form), OR delete after the folder list rules are copied into the Plumie requirements. Lean: keep.

### kind-storyboard.html (undated; header says requirements win, R8.3)
- Question: one mark per kind of work (main, subagent, fork, shell, monitor) and how kind combines with status.
- Decision in the file: recommended set is spark (agent), spark on shoulders (subagent), beads on a branch (fork), cursor on prompt (shell), radar (monitor); status as a corner badge on the still kind mark.
- Recorded: R8.3 (table), R8.7, "Kind marks" notes lines 549-553. The adopted set differs: ring with core and arc (agent), one dot orbiting a ring (subagent), two dots parting (fork), `>_` with stretching underscore (shell, `#0B7A82`), radar (monitor, `#0E6BA8`). So the storyboard's recommended marks for agent, subagent, fork and shell were NOT adopted; colours differ too (subagent slate `#57606A` vs green; shell `#0A6C74` vs `#0B7A82`; monitor pink `#BF3989` vs `#0E6BA8`).
- Decided only here: the badge-on-still-mark combination (statuses as a corner badge over the still kind mark, "Stopped work always has a badge", reduced motion keeps trail/track) is not clearly in R8.x; R8.3 says "each kind has a still version" and Past rows use status mark plus still kind mark (see rail markup in the open-items copy: `.pm` pair). Treat the badge design as unadopted. The squint test (grayscale blur, shape and motion must separate rows) and the "no two kinds share shape and motion" rule are not stated as requirements.
- Synopia-only: the particular marks; Plumie's marks may differ (check prototype/plumie).
- Perf/motion: every motion linear and endless, no blink or fade, only red stripes move up and down; cycle 0.8 to 2.4 s per kind (R8.1 later fixed 2 s, monitor 3 s); transform/dashoffset animations only. Depth: cards with `inset 3px 0 0` coloured left edge (lines 149, 142), which Plumie's AGENTS rule forbids ("no thick or coloured left edge on any card"). Loads Google Fonts from network.
- Fate: delete candidate for the drawing set (superseded), but it holds the rejected-options reasoning (A/B/C per kind). Lean: keep as design history, marked superseded in the Plumie doc; or delete since R8.3 and notes lines 549-553 carry the reasons.

### needs-you-storyboard.html (undated; "decided design", matches app.html)
- Question: how to show Claude's questions, permission prompts and plan approval so the decision is findable.
- Decision: one question open at a time, accordion lines for the rest, red header with "k of N answered", one waiting line in the transcript (no repeat of the question), "your own words" always last row, border = mode (no label, no Send in the box), rows not boxes, "Files changed" before the waiting line and "Worked for" only at turn end.
- Recorded: R6.1 to R6.6, FR-NEED-03/04, Design-notes list (requirements.md 560: "Numbers like 2.1 suggested a chord"). R6.4 differs from the storyboard keys: the storyboard has h/l and Space-picks-and-advances; R6.4 says "No number keys, no h/l, no Tab" and "Space selects only. It never advances"; j/k moves through all options of all questions as one list. Requirements win.
- Decided only here: the footers "k of N" hint style is in R6.3; "Claude's words in mono, Synopia's in sans" (rule 10) is not found in R or FR (unverified; check grep "mono, Synopia" in docs).
- Synopia-only: card placement in the dock. Plumie P-numbers re-design the card ("The card stays once answered", decision 50), so the stacking blocks in this file are Synopia-shaped.
- Perf/motion/depth: running arc 0.75 s and bars 1.1 s (later 2 s); `.rc` uses `border-left: 3px solid green` and the main row `inset 3px 0 0 red` (coloured left edges, forbidden in Plumie). Past list uses a `mask-image` fade (a paint cost, kept in app.css).
- Fate: keep as design history; it is the only picture of the six-question and permission cards. Mark that h/l keys are dead.

### open-items-design.md (2026-11-26, "approved the same day, nothing is built yet")
- Question: how to keep the "waiting on you" ledger without the user curating it.
- Decision: AI-kept ledger file `.ai-notes/<area>/open-items.md`, Y/A ids, skill in agent-harness, a "keeper" model call in Synopia, panel groups "Waiting on you / Claude will check", `w` list, subagent rules (brief names owned ids; report closes them; questions become Y items; review = item kind).
- Recorded: tried and reverted 2026-11-27 (R section 15 line 515; FR line 374: FR-ITEM-01 to -13, ledger.ts, keeper.ts, `open_items` tool and `openItems` frame removed). The author: "I like simple and predictable experiences... don't want people to stop looking at the transcript. Hence the panels on the right were wrong." The agent-harness skill may still exist outside this repo (unverified; check ~/dev/agent-harness/skills/open-items).
- Decided only here: nothing live. The subagent brief/report convention (`Open items:` and `Closed:` lines) and the quote-verbatim guard for model-written ops are reusable ideas, recorded nowhere.
- Stale: line 3 "Nothing is built yet" (it was built and removed); section 4 references R3.15/R3.16 numbering that no longer holds; line 229 notes the block was superseded 2026-11-26.
- Synopia-only: yes (panel, sidebar line, Synopia keeper). Not part of Plumie.
- Perf: one keeper call per exchange, 12,000 chars cut, ~4,000 tokens in, 300 out, own queue so titles don't wait (a cost model, never shipped).
- Fate: delete (git history keeps it), or keep one line in the Plumie requirements "rejected" list pointing at the commit. Lean: delete both open-items files after copying the reversal quote.

### open-items-storyboard.html (2026-11-26)
- Same question as the design doc, drawn. Same fate as the design doc: reverted 2026-11-27.
- Decided only here: nothing live. Its CSS block is a dated copy of app.css/dark.css (2026-11-26) and is the only place that snapshot lives (including `.qpin`, `.liveln.rule` rule, `.new-at`). Not needed once app.css is in git.
- Perf/drawing: frames use container-type: size, mask-image on .past, viewer `box-shadow 0 7px 21.5px` (popup shadow; Plumie rule limits blurred shadows to the two main panels).
- Fate: delete. Largest file (1638 lines) with no live decision.

### queued-storyboard.html (2026-11-25 per R5.5/FR-VIEW-04; header says R5.5 and R6.4 win)
- Question: how to draw messages sent while Claude works.
- Decision in file: v3 recommended B: one band with a 1px line between messages, one veil (panel colour at 50%) from the first queued band down, taking no space; v2 block with edge; v1 cursor line. f, f sends all now.
- Recorded: R5.5, R9.8 (f marks the queued bands), FR-VIEW-04. The adopted result is NOT the storyboard's: FR-VIEW-04 says "no veil; the whole band at half opacity; the queue ends the transcript and scrolls with it, not pinned; the empty box says 'N waiting for Claude's next step'". So v3 B (joined bands, veil) was rejected after build. P3.5 replaces f, f with a "Send now" button.
- Decided only here: "Claude takes a message: only the band's tone changes, every band keeps its y" is stated in FR-VIEW-04 ("nothing else moves"). Ruler tick method (measure band tops) is a check idea, recorded in docs/Page checks.md? unverified.
- Synopia-only: yes (f, f; veil). Plumie has its own queue (P3.5).
- Perf/drawing: veil is a pseudo overlay painted over the log (no layout, `pointer-events: none`), a deliberate "takes no space" choice; `color-mix` tints. Never shipped.
- Fate: delete or fold into composer-storyboard as one design-history note. Lean: delete; FR-VIEW-04 states what was decided.

### shell-inventory.md (2026-11-26, commit 4c7ea36)
- Question: every way a shell command appears in a Claude Code session and how Synopia shows each.
- Content: 26-row table (who starts it, foreground/background, input, output location, transcript record, Synopia display, how it ends), with Claude Code doc sources read 2026-11-26.
- Recorded: R5.6, R5.13, R7.1, R7.2, R9.4, `docs/Claude Code transcripts.md` ("Bash mode records", "Background work"), `docs/Agent SDK.md`. The table is an external-facts source: timeouts (default 2 min, `BASH_MAX_TIMEOUT_MS` 10 min), 30,000/10,000 char output cut, `backgroundTaskId` fields, `TaskStop`, `TaskOutput` removed in CLI 2.1.277, 30-minute SDK background limit, 3 min subagent background move, `<task-notification>` shapes, Monitor 5 to 30 min. Some of these facts are in the topic docs; whether all are is unverified (check: grep each term in docs/Claude Code transcripts.md and docs/Agent SDK.md).
- Stale: says "Synopia has no way to stop" (row 10, Q11); later x, x stop was added (R7.2, 2026-11-27). "Today" columns describe 2026-11-26 behaviour and branch `synopia-improvements`.
- Synopia-only: the "How Synopia shows it today" column. The first columns are Claude Code facts and apply to Plumie.
- Fate: keep (as a facts reference) until its facts are moved into the topic docs; then delete. This is the one file of the ten with lasting external-fact value.

### shell-storyboard.html (2026-11-26)
- Question: one way to show every shell command, whoever starts it.
- Decision in file: every run is one row (command, last 3 lines, state line); the row opens the shell view; card after 3 s; grey `$` gutter for Claude's commands; `!` for yours, lock for Synopia's; waiting for input = needs you (red); input and stop only in the shell view (Esc, Esc); credential refresh is a run.
- Recorded and partly reversed the same day: FR-VIEW-05 "it replaces the same day's run rows with a grey `$`, last 3 lines and a state line" (rows reverted: steps fold and expand in place); R7.1 line 308 "replaces the same day's rule that gave every run its card after 3 s": only your `!` commands and the refresh get a card after 3 s, Claude's foreground Bash gets none; R7.2 line 317 every run opens a shell view (adopted); stop is x, x not Esc, Esc (R7.2 line 320, 2026-11-27); "waiting for input = needs you" for your `!` command was replaced 2026-12-01 by quiet (FR lines 364 and 382: "the refresh keeps it"); the sign (pink `!`, lock) adopted (R7.1). Credential refresh as a run: adopted in part (R8.2).
- Decided only here: open questions on how to detect "waiting for input" (1 s after a line with no newline, or 10 s quiet; `ps -o wchan` printed `-`) are not in R; check docs/macOS.md or Claude Code terminals.md (unverified). Edge cases: huge output loads 64 KB at a time (unverified in code; check app/web/js/bg-view.js); output file gone after macOS clears temp files.
- Synopia-only: the run row design; reverted in part. Plumie's shell/run rows are in prototype/plumie (not audited here).
- Perf/drawing: 3 s card threshold to stop `git status` churning the panel; row never grows (fixed 3 lines); shell view paging 64 KB; `!` band 2.5px pink left edge (an edge on a band, not a card). Dark mode copy.
- Fate: delete after the facts it names and the reversal notes sit in the Plumie requirements; or keep as design history for the rejected-options list. Lean: delete (1655 lines); the decisions it records were each re-decided and recorded in R7.1/R7.2/FR-VIEW-05.

### status-storyboard.html (undated; oldest)
- Question: what each session and each background item shows next to its name.
- Decision: circle family = working; two seesawing red stripes = needs you; amber dot = your turn; squares for stopped (grey) / failed (red) / timed out (amber outline); check = done; blue badge = review; lock = signed out; frozen arc = no updates; rate-limit dashes backwards; compacting rings shrinking; kind tag (pale tinted glyph and word) after the mark; banner for SKY sign-in.
- Recorded: R8.2 (statuses), R8.1 (always move, linear), R8.3 (kind marks; the kind tag idea was dropped in favour of kind marks), R8.4. Differences: working arc 0.75 s here, 2 s in R8.1; kind tags (glyph + word) replaced by kind marks (kind-storyboard); "your turn" is a grey stopped square in R (2026-11-30, requirements.md line 348 area), the storyboard recommends an amber dot; idle-with-background "dot with satellite" is not in R (replaced by the sub-line tree).
- Decided only here: the rejected-options reasons for motion (escalator, meter, sliding, turning pause, countdown ring that "jumps back", marching outline) feed R8.1's "no pause, ease, fade, pulse, ping or blink" rule; "shapes mean one thing; speed alone is never the only difference" is not a requirement.
- Synopia-only: yes (SKY sign-in banner, Skyhost rate limits).
- Perf/motion: only CSS transform/dashoffset animations; reduced-motion keeps shape, stops motion. `mask-image` not used. Loads Google Fonts from network.
- Fate: delete candidate (superseded by R8.x and kind marks); keep only if the author wants the motion-options comparison. Lean: delete.

## Functional behavior
Requirement candidates that these files carry and that Plumie may still need (each already in R/FR/P unless stated):
- F1: A queued message shows as a band with a still clock at half strength; it never changes size when taken. Evidence: queued-storyboard.html:138-146, composer-storyboard.html:190-193. Recorded FR-VIEW-04, P3.5. Status: active (reshaped in Plumie).
- F2: New session asks the folder; typed path completes on Tab with one readdir; missing path creates one folder. Evidence: folders-storyboard.html:269-318. Recorded R3.3, FR-SES-02/19. Status: active in Synopia; Plumie fate unverified.
- F3: Gone folders open read-only and fork to continue. Evidence: folders-storyboard.html:804-820. R3.11. Status: active.
- F4: One fuzzy matcher for all lists. Evidence: folders-storyboard.html:479-545. R3.14, FR-SES-18. Status: active.
- F5: Needs-you card: one question open, accordion lines, "your own answer" last row. Evidence: needs-you-storyboard.html:271-292. R6.3. Status: active.
- F6: Every shell run opens a shell view; stop from the view. Evidence: shell-storyboard.html:1132. R7.2. Status: active.
- F7: Open-items ledger and keeper. Evidence: open-items-design.md. Status: dead (reverted 2026-11-27).
- F8: Kind marks per kind of work, status as badge. Evidence: kind-storyboard.html:1-640. R8.3 (different marks). Status: active (different drawing).

## External facts and quirks
- X1: Claude Code shell facts (timeouts, output caps, `backgroundTaskId`, `TaskStop`, `TaskOutput` removed in CLI 2.1.277, Monitor task notifications, 30-minute SDK background limit, `!` records with `queueTranscriptOnly`). Source: shell-inventory.md lines 17-44; vendor doc read 2026-11-26. Check each against docs/Claude Code transcripts.md and docs/Agent SDK.md before deleting the file.
- X2: macOS prompts for Desktop/Documents/Downloads/Pictures/Music/Movies/iCloud/Library reads, so Synopia never scans home. Source: folders-storyboard.html:312, 367. Recorded NFR-13.
- X3: `claude` fork into another folder gets a new id and its file lands in the new folder's project; a plain resume writes into the old folder's file. Source: folders-storyboard.html:300 ("one scripted check", 2026-11-25). Recorded R3.11 (fork); the check's evidence is unverified (check docs/Claude Code transcripts.md).
- X4: `ps -o wchan` printed `-` for a blocked command on macOS, so no exact "waits for input" signal. Source: shell-storyboard.html:1152. Unverified beyond one check.
- X5: Claude Code task tools (`TaskCreate` etc.) are off by default on newer models and live in `~/.claude/tasks/`. Source: open-items-design.md:260. Vendor doc v2.1.268. Stale risk; open-items is reverted.

## Doc and code inconsistencies
- D1: kind-storyboard.html:464-465 recommends spark, beads, cursor; R8.3 (requirements.md:354-362) adopts ring-core-arc, orbiting dot, parting dots. Requirements win; storyboard header says so.
- D2: needs-you-storyboard.html:279-290 has h/l and Space-advances; R6.4 (requirements.md:267-278) says no h/l, Space never advances.
- D3: queued-storyboard.html:174 recommends joined bands with a veil; FR-VIEW-04 says no veil, band at half opacity.
- D4: open-items-design.md:3 says "Nothing is built yet"; it was built and reverted 2026-11-27 (requirements.md:515).
- D5: shell-storyboard.html:1126-1133 recommends run rows and needs-you for waiting input; FR-VIEW-05 and FR line 364/382 record both reversed.
- D6: status-storyboard.html:56 working arc 0.75 s; R8.1 / FR-STAT-01 say one cycle per 2 s, monitor 3 s.
- D7: composer-storyboard.html header says requirements R5.12 for views without a box; check that R5.12 still numbers that rule (unverified; grep "R5.12" in requirements.md).

## Assumptions to revalidate
- A1: The 2.5px coloured left edge on bands and cards (needs-you `.rc`, kind `.card`, composer `.prompt`). AGENTS.md forbids a thick or coloured left edge on any card for Plumie; the composer band edge is the prompt band, not a card, but Plumie's P-requirements decide whether it stays. Unverified; check prototype/plumie and plumie-requirements.md for the band edge.
- A2: Several files load fonts from fonts.googleapis.com (composer, kind, needs-you, queued, status). They break offline and AGENTS says nothing loads from the network in the app; harmless in storyboards but not self-contained. folders, open-items and shell use local fonts.
- A3: The 3 s card threshold (shell storyboard) is not in R for Claude runs after the reversal; confirm no code still applies it.
- A4: The matcher score constants in folders-storyboard.html:480 equal the ones in app/web/js/fuzzy.js. Check with a diff of constants.

## Bugs
- none (design files, not running code). Cosmetic: composer-storyboard.html:229 `.tick span` uses a hard-coded background `#F6F7F9`; open-items-storyboard.html:1103 `kbd` rule double-scopes; not defects of record.

## Dead code, leftovers, stale comments
- L1: open-items-design.md and open-items-storyboard.html: whole feature reverted 2026-11-27 (requirements.md:515; FR line 374).
- L2: queued-storyboard.html v1 and v2 sections are superseded within the file itself ("for comparison").
- L3: composer-storyboard.html v1/v2 sections same.
- L4: shell-storyboard.html and shell-inventory.md "today" columns describe 2026-11-26 code on branch `synopia-improvements`.
- L5: kind-storyboard.html recommended set not adopted (D1).
- L6: open-items-storyboard.html lines 9-1031 are a dated app.css/dark.css copy (2026-11-26); shell-storyboard.html lines 9-1000 the same. About 1,900 lines of CSS that duplicate app CSS.

## Improvement areas
- I1: Delete or move the CSS snapshots (about 1,900 lines) in the two big storyboards; they cannot be rebuilt (the build that generated them is not in the repo, unverified) and add nothing the git history lacks.
- I2: Move shell-inventory.md's Claude Code facts into docs/Claude Code transcripts.md or docs/Agent SDK.md, then delete the file.
- I3: Add a one-line header to each kept file naming what superseded it (kind: R8.3; queued: FR-VIEW-04; shell: R7.1/R7.2/FR-VIEW-05).

## Decisions about performance, motion, depth and drawing (author asked to take note)
- Performance and memory: the folder list reads no folder except one readdir on Tab, one stat per on-screen row (folders-storyboard.html:309-317); the matcher runs in the backend and sends match positions, the page only draws (:329); shell row is fixed at 3 lines and the view loads 64 KB at a time (shell-storyboard.html:1623); the 3 s card rule keeps the panel from churning (:1128); queued veil is paint-only and takes no layout (queued-storyboard.html:116-124); open-items keeper cost model about 4,000 tokens in per call (design md:129).
- Motion: running marks linear, infinite, no blink/fade/pulse; needs-you stripes are the only up-and-down motion; reduced motion keeps shape and stops motion (kind-storyboard.html:64-66; status-storyboard.html:121-132); rejected: escalator, meter, sliding, rotating pause, countdown ring that jumps back, marching outline, hourglass (status-storyboard.html:641-648, 668-673, 721-726); layout tweens about 150 to 200 ms accepted, send tween later dropped.
- Depth: 1px lines, hard edges, no blur on cards; popups use `0 7px 21.5px` shadows in copied CSS (slash menu, viewer) and `0 8px 24px` in rejected folder-menu mock-ups; coloured 2.5 to 3px left edges appear on cards in kind, needs-you and composer (forbidden for cards in Plumie's AGENTS.md); insert-mode box uses a 2px ring (a shape, not a tint); "shape carries meaning, not only colour" runs through all ten files.
- Drawing: marks drawn on a 12-unit SVG grid, so 64px view equals the 9px mark enlarged (kind-storyboard.html:38); every part in em; squint test (grayscale blur) to compare shape and motion (kind :365; status :471); `container-type: size` on the log and `mask-image` fade on the Past list in the copied CSS (paint cost; check app/web/css).

## Interfaces
- Exposes: none (static HTML and Markdown design history). Cross-references: AGENTS.md calls prototype/app.html and prototype/plumie/*-storyboard.html the look and Plumie source; these ten files are not on that list.
- Consumes: invented data only; local fonts via `../app/web/fonts/...` in folders, open-items, shell storyboards.
- Concurrency: none. The pages run their own script in the browser (composer: rulers via `getBoundingClientRect`; folders: live fuzzy matcher demo).

## Open questions for the user
- Q1: Delete open-items-design.md and open-items-storyboard.html (reverted feature, 2084 lines)? Recommendation: yes, keep the reversal quote in the Plumie requirements.
- Q2: Delete queued-storyboard.html, status-storyboard.html, kind-storyboard.html as superseded? Recommendation: delete queued and status; keep kind only if the author may revisit the spark/beads set.
- Q3: Keep needs-you-storyboard.html, composer-storyboard.html and folders-storyboard.html as design history until Plumie has its own versions? Recommendation: keep.
- Q4: Move shell-inventory.md facts into the topic docs, then delete it and shell-storyboard.html? Recommendation: yes.
