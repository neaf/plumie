# Audit: design-history-2

Ten older storyboards. Method: markup text and scripts read in full; CSS blocks (style tags, inlined JSON css in depth-storyboard) skimmed, not read line by line. Decisions checked by grep in docs/requirements.md (RQ), docs/functional-requirements.md (FR), docs/plumie-requirements.md (PQ) and app code.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| prototype/storyboards/conflict-card-storyboard.html | 1504 | yes (text and script; CSS skimmed) |
| prototype/storyboards/depth-storyboard.html | 224 | yes (CSS skimmed) |
| prototype/storyboards/depth/index.html | 59 | yes |
| prototype/storyboards/icon-storyboard.html | 176 | yes |
| prototype/storyboards/restyle/compare.html | 91 | yes |
| prototype/storyboards/waiting-on-background-storyboard.html | 621 | yes (CSS skimmed) |
| prototype/storyboards/working-vs-running-storyboard.html | 1606 | yes (text; middle script scanned by pattern for decisions, CSS skimmed) |
| prototype/table-storyboard.html | 288 | yes |
| prototype/unread-storyboard.html | 664 | yes (script frame data scanned, text read) |
| prototype/working-shell-storyboard.html | 1246 | yes (text; script frame builders scanned) |

## Per file: question, decision, recorded where, fate

### conflict-card-storyboard.html (2026-11-27)
- Question: how a session shows that Synopia's bundled rules clash with the user's CLAUDE.md or a project's AGENTS.md, and how the user decides and changes it later.
- Decision: option B. One grey "Rules differ" line above the box, opens a card (Use Synopia's / Keep mine / Merged wording), `/rules` lists and changes all decisions. Never Needs you, no Later button, decisions apply from the next process start, no preselect. Rejected: open card (A), choices on the line (C), banner, toast only, per-session decisions, on/off switch.
- Recorded: RQ R3.17 (line 122), R5.17 (240), FR-HAR-05..07 (FR 172-174), code app/web/js/rules.js, app.css:1017. Scope shrank 2026-12-01: only ~/.claude/CLAUDE.md is assessed, project files are not (RQ 122, FR 361). The storyboard's AGENTS.md frames (2, 3) are stale.
- PQ line 205: "Dropped: the developer harness and 'Rules differ' card (R3.17, R5.17)". So Synopia-only and dropped in Plumie.
- Decided here and recorded nowhere else: none found (the keys j k Space i Enter Esc are Synopia keyboard-mode; PQ drops keyboard modes).
- Performance/motion/depth: none. Comparison runs once in background, ~20 s per folder; 12-conflict cap.
- Fate: delete (Synopia-only, feature dropped; git keeps it). Alternative: keep only if harness rules return.

### depth-storyboard.html (2026-12-02)
- Question: shadow strength where the conversation card lies over the open tab, and how far to take layering.
- Decision: soft shadow (blur 16px, 2px down, rgba .30; dark .65), option B: any surface lying on another casts the same shadow instead of an outline, half size (8px/1px) for panel cards. No tight 0 1px 2px contact shadow, no inner curves, explicit z-index (.side z0, .conv z1). Fix: a sub-line must always have a name (fall back to prompt first line, else "subagent").
- Recorded: RQ R4.1 (130), section 11 Depth (432-433), FR-LOOK. Later refined by depth/index.html: panel cards got hard edges instead of the half-size shadow, so B's "half-size shadow on cards" is superseded.
- Recorded nowhere else: the rejected list (shadow under every row, lifted message box, tab above card), and the stacking-order reason (Chrome paint order dependence). Unverified: whether RQ lists these.
- Performance/drawing: z-index stacking made explicit so paint order does not depend on the browser; clip-path inset(-40px 0 0 0) trick to limit the Needs-you shadow to upward. Note for UI drawing.
- Synopia-only: names, 2026-12 slate colours (Plumie is plum, PQ decision 26).
- Fate: keep as design history (the only place the rejected options and the paint-order reason live), or fold the reasons into the requirements doc then delete.

### depth/index.html (2026-12-02)
- Question: before/after record of the depth change.
- Decision (user quotes): "Let's just stick to the outside shadow."; "I like a little 3D but keep sharpness... subs panel cards have drop shadow. They shouldn't."; "I also explicitly don't like the thicker border on the left of the subs cards." Inner elements: 1px border, --raise, --hi top line, --lo bottom line, no blur.
- Recorded: RQ 432-433, AGENTS.md "Visual rules". Fully recorded.
- Depth/drawing: yes, the origin of "hard edges only, no thick or coloured left edge".
- Fate: delete or keep with its shots (shots dir is a different aspect). It is a page of images; if shots go, this goes.

### icon-storyboard.html (2026-12-02)
- Question: which slate app icon.
- Decision: D "Eye" at 60% (one white card, the still agent mark), chosen over B Board (which the storyboard itself recommended), A, C. No red in icon (competes with Dock badge R2.6), still arc (icons do not move), no letterform, no light rim on dark Dock, one SVG with grain dropped below 128 px, favicon is the cropped tile.
- Recorded: RQ section 13 (478-482) including the losers. Fully recorded.
- Synopia-only: slate tile #2E3E52, a comparison with a day-job app's icon (name redacted). Plumie has its own icon (plum). Stale: the page's own summary still recommends B while its banner says D at 60%.
- Fate: delete (decision and rejections are in RQ 13). Revalidate for Plumie icon.

### restyle/compare.html (2026-12-02)
- Question/decision: record of the slate restyle the author accepted ("I like the restyle"): one slate frame with static grain, sidebar without surface, cards 10px with soft shadow and no border, white open tab running into the card, pill buttons, headings with rule to count, status colours a step brighter for 4.5:1, dark frame #161D26 / card #242D38.
- Recorded: RQ 427, FR-LOOK-01, app.css:1077, AGENTS.md. Plum replaced slate 2026-12-04 (PQ decision 26). Page says "no border" and "soft shadow" on cards: later narrowed by the depth change.
- Drawing: grain is static (no animated grain).
- Fate: delete (before/after screenshots of a superseded palette).

### waiting-on-background-storyboard.html (2026-11-30)
- Question: tell "idle, 1 running in the background, free to talk" from "Claude blocked on a job".
- Decision in the file: option A+B, Claude calls a new tool `wait_on(jobs)`; row reads "Waiting on <name>", arrowhead on the waited sub-line, card says "Claude waits on it". Rejected: model reads reply, keyword rule, hourglass mark, amber/red tint, motion on the waiting row, manual flag. Git log: "rejected for the minimal Waiting state, 2026-11-30".
- What was actually decided: RQ 344 (waiting, minimal version, the writer R3.4 says you cannot move on; still mark, "Waiting" in quiet grey; no tool). `wait_on` appears in no doc and no code (grep app/backend/src, app/web/js, docs: no hit). So this storyboard describes a rejected design.
- Decided here and recorded nowhere else: the comparison of the three detection methods (model reader fails by flipping 1-3 s late and untraceable; keyword rule false positives), the shape rule "arrowhead shows waited line, not a state word" and "motion means doing work: waiting main agent stays still". Partly in RQ 345-346 history.
- Motion: still agent mark when nothing runs; the waited job's own mark keeps moving.
- Fate: delete (rejected, in git history). Move one line to the requirements: the rejection reason (a model or keyword guess about waiting is unpredictable).

### working-vs-running-storyboard.html (2026-11-27)
- Question: how to show thinking vs a command on the user's machine vs background work after the turn.
- Decision: option B, shell mark `>_` replaces the arc once a Bash step has run 3 s (also a foreground subagent's step), "Running a command, 2m 14s"; timer from tool_progress elapsed seconds; MCP and web tools keep the arc; Working line gains phase (waiting for the model, thinking, writing the reply); `b, b` hint on a running step; option A for background work (still agent mark, "Idle, N running in the background").
- Recorded: RQ 334-335, 345, 534 (design note), R5.5, R5.6, FR-STAT-02, CON-SDK-11, status.ts:104, transcript.js:128. The "Idle, N running" part was replaced 2026-11-30 by "Waiting" / "Your turn" (RQ 345). PQ line 42 keeps Thinking and Running a command.
- Open questions (3 s threshold, long MCP mark, live output of foreground command, sooner "No updates" after 3 missed beats, subagent tool_progress) are unanswered here; "Not checked" items: unverified. Check: scripted run of a 5-minute sleep and count tool_progress events.
- Performance/motion: yes. Rules: running things move, still things do not; reduced motion keeps shapes and stops turning; 3 s so quick git calls never flicker the mark; the timer counts from command start, not Claude's call; rejected: different arc speed per tool.
- Synopia-only: key hint b, b (keyboard modes dropped in PQ).
- Fate: keep (the 3 s rule and rejections are design reasoning not fully in RQ), or fold into requirements and delete.

### table-storyboard.html (2026-11-25)
- Question: how to render markdown tables in replies.
- Decision: B: 11px table, 1px --line-2 rule between rows, number/short cells on one line, numbers right-aligned in tabular figures, long text (>44 chars) wraps first, then first column (never inside code), then horizontal scroll in own box. Rejected: C (zebra fill), D (stacked records, lighter units).
- Recorded: RQ 206. Mismatch D1 below.
- Drawing/performance: column kinds computed once from cells; fit runs in up to three steps and re-runs on panel resize (getBoundingClientRect measurements: layout cost on resize).
- Open questions: align colons, 11px for code blocks, sticky first column: not recorded. Unverified: whether the code implements them (check md.js).
- Fate: keep or delete; decision is in RQ 206. Delete after D1 is resolved.

### unread-storyboard.html (2026-11-25)
- Question: after coming back to a session, is the kept place enough or show read/unread.
- Decision in file: C = divider "New" in transcript plus neutral dot and bold title in sidebar, 1 s on screen = seen, dot on Main conversation card only, no new key, no Dock count.
- What was accepted: RQ 215-216: divider only, "New since 2:14 PM", 1px link-blue, no space, stays until you leave the view. RQ 216 explicitly: "no sidebar dot, no bold title, nothing in the background panel, no new key". So the sidebar dot half was rejected. FR-VIEW-21 says "no 'N new below' button" (the storyboard's baseline kept it). app.css:210 cites option C.
- Decided here, recorded nowhere else: the 1 s rule, seen record per view (seen, newAt) kept in backend ui-state beside scroll; divider does not clear at the bottom; gutter rule D rejected because it shrinks under the reader. FR-VIEW-21 mentions "Seen:" (partly recorded; verify).
- Performance: the seen rule reuses the existing on-screen observer used for the "N new below" count; divider takes no space so no layout shift.
- Fate: keep as design history (rationale for divider-only and 1 s rule), or delete after the 1 s rule is confirmed in FR-VIEW-21.

### working-shell-storyboard.html (2026-11-25)
- Question 1: should the Working line be a divider between Claude's work and queued messages. Question 2: how a command differs from its output.
- Decisions in file: part 1 A (1px rule edge to edge through the live line; taken queued band hops above the line, optionally a 180 ms layout tween). Part 2 recommended B ($ prompt + drawn guide).
- Recorded: part 1: app.css:788 cites A; RQ R5.5. Part 2: app.css:160 and RQ 314 cite C (output in its own panel, command in ink), NOT the recommended B. Mismatch D2.
- Open questions (rule when nothing queued, stderr red rule, monitor event arrival times) unanswered here.
- Motion: marks keep moving; hop tween 180 ms equals the send tween; no extra space taken.
- Fate: delete after confirming RQ R5.5/R5.6/R7.2 carry the choices; or keep with D2 noted.

## Functional behavior
- F1: Rules-differ line and /rules card. Evidence: conflict-card-storyboard.html; rules.js. Status: dead for Plumie (PQ 205).
- F2: Thinking vs "Running a command" after 3 s of a Bash step, shell mark. Evidence: working-vs-running; RQ 335. Status: active.
- F3: Divider "New since <time>" on coming back; seen after 1 s on screen. Evidence: unread-storyboard; RQ 215; app.css:210. Status: active.
- F4: Tables 11px, fit steps, right-aligned numbers. Evidence: RQ 206. Status: active.
- F5: Working line rule across the live line. Evidence: app.css:788. Status: active.
- F6: wait_on tool and arrowhead pointer. Evidence: waiting-on-background storyboard only. Status: dead (never built).
- F7: App icon "Eye". Evidence: RQ 478-482. Status: active (Plumie icon: unverified).

## External facts and quirks
- X1: Agent SDK sends elapsed seconds while a tool runs (tool_progress), no output. Source: working-vs-running; FR CON-SDK-11. Used for the timer.
- X2: SDK documents no output while a foreground Bash runs; the file path of task output is not guessed. Source: working-vs-running open question 4.
- X3: Open check, unverified: whether a subagent's tools send tool_progress. Check: scripted run, record shape only.
- X4: A terminal-held session has no synopia tools and no tool_progress; its Bash timer comes from the transcript tool_use time (includes wait for Allow). Source: working-vs-running edge case.

## Doc and code inconsistencies
- D1: table-storyboard.html says alignment colons in the separator row are ignored (detection only, "Drawn: detection only"); docs/requirements.md:206 says alignment in the separator row wins. Doc wins; storyboard stale. Unverified in code (check md.js).
- D2: working-shell-storyboard.html recommends B ($ prompt) for command vs output; RQ 314 and app.css:160 implement C (output panel). Storyboard recommendation was overridden; side to change: none (storyboard is history).
- D3: unread-storyboard.html recommends C (divider plus sidebar dot); RQ 216 says no sidebar dot or bold title. app.css:210 cites "C" yet implements the divider only. The citation misleads.
- D4: icon-storyboard.html summary recommends B Board; banner says D at 60% decided; RQ 480 records D. Page contradicts itself.
- D5: working-vs-running-storyboard.html defines "Idle, N running in the background"; RQ 345 says it was replaced 2026-11-30 by Waiting / Your turn. Storyboard stale.
- D6: waiting-on-background-storyboard.html defines wait_on and arrowhead; RQ 344 records a minimal "Waiting" decided by the writer (R3.4), no tool. Storyboard describes a rejected design.
- D7: conflict-card-storyboard.html covers AGENTS.md conflicts; RQ 122 stopped comparing project files 2026-12-01. And PQ 205 drops the whole card.
- D8: depth-storyboard.html option B puts half-size shadows on panel cards; depth/index.html and RQ 432-433 replaced them with hard-edged raised cards.

## Assumptions to revalidate
- A1: A Bash step under 3 s never swaps the mark (RQ 335). If SDK elapsed events lag, the swap may flicker late.
- A2: 1 s on screen = seen, window focused (unread). Revalidate on Plumie's own scroll anchoring.
- A3: Tables column kind detection by regex NUM, >44 chars = prose. Locale numbers (1.234,5) unverified.

## Bugs
- none found in these static files. The depth-storyboard documents a historic bug (green mark with no name for a subagent without description, rail.js `a.description` with no fallback), reported fixed in depth/index.html. Unverified; check rail.js for a prompt-first-line fallback.

## Dead code, leftovers, stale comments
- L1: waiting-on-background-storyboard.html, whole file, rejected design (wait_on).
- L2: conflict-card-storyboard.html, whole file, feature dropped in Plumie.
- L3: icon-storyboard.html loads icons from a sibling checkout of a day-job repo (path redacted); box stays empty otherwise.
- L4: app.css:210 comment cites unread-storyboard "C" but code is divider-only.
- L5: prototype/open-items-storyboard.html:148 comment cites working-shell-storyboard (the open-items design was reverted, RQ 515). Outside this aspect.

## Improvement areas
- I1: These pages inline copies of the app CSS and markup builders, so they drift from the app. Reason to delete rather than maintain.
- I2: The decision reasoning (rejected options with reasons) is in storyboards only for items 3, 6, 7 below. Move these into the Plumie requirements doc before deleting.

## Decisions on performance, motion, depth and drawing (author asked for note)
- Motion: running things move, still things are still (working-vs-running, waiting storyboard). Reduced motion keeps shapes. Icons never move. Grain is static. Layout tweens fine (180 ms send tween).
- Depth: blurred shadow only where the two main panels lie on the frame (16px, 2px down); inner elements hard edges only (1px border, --raise, --hi, --lo); no thick or coloured left edge; explicit z-index stacking so paint order does not depend on the browser.
- Drawing: divider and Working rule take no space (no layout shift); the table fit re-measures on resize; the seen rule reuses the existing on-screen observer; 3 s threshold avoids mark flicker.
- RAM and performance: no explicit RAM decision in these files. The only performance-relevant items are the table fit measurement on resize, the 1 s observer rule, and the 12-conflict cap.

## Interfaces
- Exposes: none (static pages). Consumes: app CSS and marks.js copies; fonts under app/web/fonts.
- Concurrency: none.

## Open questions for the user
- Q1: Delete all ten, keeping git history? Recommended: delete conflict-card, waiting-on-background, restyle/compare, icon-storyboard, depth/index; keep depth-storyboard, working-vs-running, unread, working-shell, table only until their reasons are in the Plumie requirements doc.
- Q2: Is the "Waiting" minimal state (RQ 344) the Plumie behaviour, or should the arrowhead pointer from the rejected tool design return as shape-only? Recommended: no.

## Proposed fates
| File | Fate |
|---|---|
| conflict-card-storyboard.html | delete |
| depth-storyboard.html | keep until rejected options are in requirements |
| depth/index.html | delete (with shots) |
| icon-storyboard.html | delete |
| restyle/compare.html | delete |
| waiting-on-background-storyboard.html | delete |
| working-vs-running-storyboard.html | keep until 3 s rule and rejections are recorded |
| table-storyboard.html | delete after D1 check |
| unread-storyboard.html | keep until 1 s rule is confirmed in FR-VIEW-21 |
| working-shell-storyboard.html | delete after D2 is noted |
