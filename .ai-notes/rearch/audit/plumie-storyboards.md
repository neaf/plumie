# Audit: plumie-storyboards (chat, files, header), second pass

Sources compared: `docs/plumie-requirements.md` (279 lines, read in full), code in `app/web/js` and `app/web/css` (grep). `unverified` marks facts a grep did not settle.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| prototype/plumie/chat-storyboard.html | 899 | yes (CSS skimmed; all text, captions, scripts read) |
| prototype/plumie/files-storyboard.html | 937 | yes (CSS skimmed; all text, captions, scripts read) |
| prototype/plumie/header-storyboard.html | 802 | yes (CSS skimmed; all text, captions, scripts read) |
| docs/plumie-requirements.md (context) | 279 | yes |

All three storyboards open with a banner "design history, not the spec; docs/plumie-requirements.md wins". Footer dates: chat 2026-12-03, files 2026-12-03, header 2026-12-04. Frames are drawn with Synopia's old slate palette in header-storyboard (`--frame: #2E3E52`, header-storyboard.html:20); chat and files use plum `#462F40`.

---

## 1. chat-storyboard.html

### Question answered
Five scenarios: (1) where Stop goes while Claude works; (2) how waiting messages are controlled; (3) what clicking an Action does, plus where the Claude version is chosen; (4) where background work (helpers, commands, scheduled tasks) shows; (5) find and attach. Plus shortcuts, edge cases, rejected list.

### Recommended design and requirement changes it names
| Storyboard id | Change | Requirements doc today | Dated decision? |
|---|---|---|---|
| P3.1 | Button row: Attach, Actions left; Send right, greyed when empty | P3.1 keeps it, adds `/`-first opens Actions and `!` shell mode | No date for the row itself; doc is dated 2026-12-03 as a whole |
| P3.3 | Stop left of Send, Send stays; "Stopped by you after 42s" | P3.3 same, adds "unread messages go back into the box" | Same, no own decision |
| P3.5 | Waiting messages under live line, half strength, still clock, heading "Claude reads this next", one "Send now", no per-message Remove | P3.5 and decision 34 (2026-12-04, 2026-12-10): heading removed, button absolutely positioned on latest band | Yes, decisions 34 and P3.5 quote 2026-12-10 |
| P3.9 | One line between chat and box, counted by kind, "Show"/"Hide", list holds only running things; reports land as folded "Read it" line | P3.9, decision 1 (undated), decision 42 (2026-12-09, adds monitor kind) | Decision 1 undated |
| P3.9a | Scheduled task row has "Stop" (sends "Please cancel the scheduled task…" as user's message) | Decision 20 and P3.9a: no Stop, user asks Claude | Decision 20 undated; storyboard recommendation overridden |
| P3.10 | Find bar: Previous, Next, Close, "2 of 5"/"No matches" | P3.10 same; Find now lives in chat menu (decision 28) | Decision 28 dated 2026-12-04 |
| P3.14 | Actions opens from its button only; `/` opens nothing; picked action = labelled piece with Remove, list has own find field | Reversed: P3.14 and decision 39 (2026-12-08): `/` first char opens the list, picked skill goes into the box as `/<name> `, piece and find field gone | Yes, decision 39, 2026-12-08 |
| P3.2 | Attachment: thumbnail, name, "Remove" word, never a hover cross; unreadable image shows reason in red | Reversed in part: decision 48 (2026-12-09): round ✕ on hover/focus, always on no-hover devices. Red reason kept | Yes, 2026-12-09 |
| New P3.16 | Header button "Claude version: Sonnet" opens list plus "Thinking: Low, Medium, High" | Decision 18 (undated) keeps the function; button moved to box row (decision 28), then to chat menu "Change model…" (decision 31, 2026-12-04) | Yes |
| New P3.17 | Tidying up: live-line text "Tidying up a long chat" with Synopia's shrinking rings; one line "Tidied up a long chat at 15:02. …" | P3.17 keeps text; mark replaced by four stacking blocks (decision 60, 2026-12-17) | Yes, 2026-12-11 and 2026-12-17 |

Open questions of the storyboard and how the requirements doc closed them:
- Q1 version choice: closed by decision 18 (undated) then 28/31.
- Q2 built-in commands in Actions: decision 19 (undated); P3.14 groups them under "From your Claude" (decision 39). The storyboard's "Built into Claude" group heading is not in code (grep `Built into Claude` in app/web: no match; only `From your Claude` in composer.js).
- Q3 Stop on scheduled task: rejected (decision 20).

### Decided in the storyboard, not recorded in any requirements doc
- C1: Actions list rows show name plus a one-line description, "Find an action" field, a "Close" button. The "Close" and one-line description survive in P3.14. The own "Find an action" field was dropped by decision 39. Recorded.
- C2: After "Send now" the chat shows a quiet line "Paused to read your messages" (chat-storyboard.html:499). Not in `docs/plumie-requirements.md`. Grep `Paused to read` in app/web: no match. Status: unrecorded and not implemented. Decide: keep or drop.
- C3: Live line word "Looking at 1 image" after sending an image (chat-storyboard.html:756). Not in P3.4 (which lists Thinking, Reading 4 files, Looking in <connection>). Grep `Looking at` in app/web/js: no match. Unrecorded, not implemented.
- C4: A chat step "Claude version set to Opus" recorded in the chat after a version pick (chat-storyboard.html:615; header-storyboard.html:535 "Claude version set to Sonnet 5, Thinking: Low"). Not in requirements. Grep `Claude version set` in app/web/js: no match. Unrecorded, not implemented.
- C5: A scheduled run shows "Scheduled task" tag in the user-message place, in muted style (`.prompt` with `--line` edge, chat-storyboard.html:699). P3.9a records "marked 'Scheduled task'". Code: transcript.js:407 draws `<div class="ln sched">…Scheduled task`. Consistent in text; styling not compared.
- C6: Find: matches yellow, current match has selection tint plus thin blue underline "so it differs by shape too" (chat-storyboard.html:728, CSS `mark.f.cur` line 147). Not in requirements. Check code (unverified): grep `mark.f` / find CSS.
- C7: "Attach opens the Mac's own file picker (not drawn)" (chat-storyboard.html:752). P3.2 says "Attach adds files and screenshots". See conflict K1 below.
- C8: Edge cases: "Six helpers at once": list scrolls in a fixed height (`.bglist` max-height 330px, chat-storyboard.html:171, 817). Not in requirements. Code: unverified.
- C9: "No actions yet": plain statement "Your Claude has no actions of its own." with no tips (chat-storyboard.html:810). Principle 7 covers "no tips", the exact sentence is unrecorded. Grep for the sentence: no match in app/web.
- C10: "Esc closes the nearest open thing first: a list, then find, then it stops Claude" (chat-storyboard.html:781). Recorded in requirements "Standard Mac keys" paragraph.
- C11: Rejected: Esc Esc / f f, pinned queued messages over the box, hover cross, `/` opens Actions, side panel. Two of these were later reversed (hover cross = decision 48, `/` = decision 39). Requirements doc does not list the rejected items; the reversal is recorded in decisions 39 and 48.

### Conflicts with current code (grep in app/web)
- K1: Attach button. Storyboard and P3.1/P3.2 want "Attach" on the box row. Code row `ROW` (app/web/js/composer.js:312) has Actions, spacer, Send to background, Stop, Send. No `Attach` button string in composer.js or index.html (grep `Attach` hits only `renderAttachments`). Attachments arrive by paste or drop only. Violates principle 1 (one visible labelled control per action) for attaching files. Status: missing in code, or lives elsewhere (unverified: grep `type="file"`).
- K2: Stop beside Send: matches (composer.js:312, `data-box="stop"` hidden until Claude works).
- K3: "Send now": code composer.js/transcript.js:534 draws a button alone with tooltip "Send the waiting messages now; Claude reads them next". Matches decision 34, not the storyboard heading. Storyboard heading "Claude reads this next" is stale.
- K4: Background line: rail.js:150-156 draws `bgline` with marks, counts, "Show"/"Hide". Matches P3.9. Code draws it in the rail slot (`document.getElementById("bgline")`); the storyboard puts it inside the dock above the composer. Position equivalent: unverified in a browser.
- K5: Report "Read it" button. Storyboard (chat-storyboard.html:676) and P3.9 say the report's folded line has "Read it"/"Hide report". Code transcript.js:443 draws `<details class="fold"><summary>Report from <name> … (click to read)</summary>`, no button named "Read it" (grep `Read it` in app/web/js: no match). Doc P3.9 says "Read it"; code says "(click to read)". Doc side should change, or code. Decision needed.
- K6: Scheduled task Stop: no Stop for cron in code (grep `Stop` in bg-view.js finds only run Stop, and rail.js lists tasks as plain rows). Agrees with decision 20, disagrees with storyboard.
- K7: Header version button: header "Claude version: Sonnet" does not exist. Code has `model-list.js` and chat menu "Change model…". Matches decisions 28/31. Helper view still prints "Claude version" inside its Now line (transcript.js:685), which is what header-storyboard.html:744 says ("the helper's own version stays in its 'Now' line").
- K8: Actions: composer.js:118 draws title "Actions" with "Close". Names rows "From your Claude" (grep composer.js). Matches decision 39.
- K9: Tidying up mark: marks.js:19-24 four blocks (decision 60), not rings. Storyboard chat-storyboard.html:866 `compact` mark and caption line 792 ("Synopia's shrinking rings") are stale.

### Decisions about speed, motion, depth, drawing
- M1: Running marks always move; the storyboard's own marks use linear infinite animation: `spin`, `bounce`, `shrink`, `see` (chat-storyboard.html:232-242). Scheduled task's clock is still "because nothing runs until it falls due" (line 355). Queued message clock is still. Recorded: principle 5 of AGENTS.md and P8.2, decision 27 (2026-12-04).
- M2: Reduced-motion preview button and `@media (prefers-reduced-motion: reduce)` stop marks (line 243-244). Recorded in decision 60 for tidy marks only ("with reduced motion three blocks stand still"). General reduced-motion rule for all marks: not stated in requirements. Grep in app/web css (unverified): `prefers-reduced-motion`.
- M3: Depth: menus use "hard edges, no blur" (`--bevel` plus `0 2px 0 var(--lo)`, chat-storyboard.html:181-182); card has one blurred shadow (`--card-depth`, line 25); no coloured left edge except the user prompt band (`border-left: 2.5px solid var(--link)`, line 124) and `.prompt.wait` at half strength. AGENTS.md says "no thick or coloured left edge on any card" and allows the band as Synopia's look. Not recorded as a decision in plumie-requirements; it is in AGENTS.md "Visual rules".
- M4: Waiting message design uses opacity .5 (`.prompt.wait > .g, > .md { opacity: .5 }`, line 128). That is "half strength", recorded in P3.5. Not a pulse or fade.
- M5: Send now "slides down" in decision 34: "a layout tween, never a jump or a flash". Recorded in decision 34. Code: transcript.js:540 `tweenQueueHead`.
- M6: Speed: nothing in the storyboard. P3.12a (2026-12-15, windowed transcript of 160 items) postdates it.

---

## 2. files-storyboard.html

### Question answered
Where files Claude made show, how they open, how to find all of them again, how "Ready for you" tells what is new, how a changed text file reads, what a missing file looks like.

### Recommended design and requirement changes it names
| Storyboard id | Change | Requirements doc today | Dated decision? |
|---|---|---|---|
| P5.2 | Heading + one line per file: name, kind, new/changed, "in <folder>"; Open, Show in Finder, Copy file below each, always drawn; first 5 then "Show 35 more" | Superseded in steps: 2026-12-04 stripped to Synopia's row (name link, new/+N −M, magnifier "Show in Finder"); decision 35 expand line; decision 38 (2026-12-08) every list folded, "(click to expand)", no first-5 cut | Yes: P5.2 quotes 2026-12-04 twice; decision 38 dated 2026-12-08; decisions 24 and 35 undated except via 38 |
| P5.3 | Open on changed text file marks changed lines, says "Claude changed 4 lines"; comparison under Details; Open always shows the file as it is now | P5.3 keeps preview marks and Details; adds diff in place from counts (decision 33, 2026-12-04) | Yes |
| P5.4 | Name in Claude's text that isn't there stays plain text | P5.4 same | No own date |
| P5.5 | "Ready for you" mark, "Done reading", sidebar line "Ready for you: N files", Dock badge counts files | Dropped: P5.5 and decision 4 (2026-12-04) | Yes |
| P5.6 | "Open folder" from first message on, once folder exists | P5.6 same | No own date |
| New P5.7 | "Moved or deleted", no buttons, checked each time chat shows | P5.7 same, minus "no buttons" detail (the name stays plain, no "Show in Finder") | No own date |

Open questions and outcome:
- Gone file stops counting: moot after decision 4.
- First 5 then "Show 35 more": decision 24 adopted, then superseded by decision 38.
- Show in Finder and Copy file clear Ready for you: moot.

### Decided in the storyboard, not recorded in any requirements doc
- F1: Kind word per file ("Page, new", "Document, new", "Image", "Text") and the table "Where Open sends each kind": page to browser, image and document to usual app, text to Plumie's preview with "Open in app" and "Close" (files-storyboard.html:495-502). Kind word was removed (P5.2 quote 2026-12-04). The routing table is in P5.3. Recorded.
- F2: A file Claude saved outside the chat folder says "in Desktop", the folder's name, never a path (files-storyboard.html:547). P5.2 records "in <folder name>". Recorded.
- F3: A file created Tuesday and changed today appears under both replies, "new" then "changed"; both Open buttons show the file as it is now; Plumie keeps no older copies (lines 551, 562). "Plumie keeps no older copies" is in P5.3 ("always shows the file as it is now"). The "Rejected: keeping a copy of each file before Claude changes it" (line 904) is not in plumie-requirements.md. Unrecorded.
- F4: A changed file Plumie cannot show (a spreadsheet): the line looks like any other, only Claude's reply says what changed (line 780). Unrecorded. Code: unverified.
- F5: Long file name wraps, never cut; buttons wrap before shrinking (line 882). Unrecorded.
- F6: "The chat's own folder is gone": every file line reads "Moved or deleted"; "Open folder" not drawn; chat line offers "Continue in another folder" (line 891). P7.8 records the chat line; "Open folder isn't drawn while the folder is gone" is implemented (chat-head.js:40 shows "moved or deleted" in place of the button) but not in plumie-requirements P5.6/P7.8. Unrecorded in doc, implemented.
- F7: New chat edge case: header says "Works in: a new folder for this chat" with "Change" and no "Open folder" (line 851). Stale: decisions 45, 46, 47, 57 changed the first-chat flow.
- F8: Rejected list: "Folding the file lines, as Synopia's 'Files changed' does" (line 902). Reversed by decision 38 (every list folded). "Buttons on hover or right-click" rejected (kept by principle 2, except decisions 48 and 52 exceptions). "Showing pages, images and documents inside Plumie" waits (decision D4). "Following a moved file to its new place": needs disk search, never done (P2.3 "the app never searches the disk"). Recorded: D4, P2.3.
- F9: The Dock badge counts questions plus files, "Changed files never count" (line 569). Dock badge counting files dropped (P5.5). Dock badge for questions kept (P4.1).

### Conflicts with current code (grep in app/web)
- K10: made-files.js:12 comment: "2026-12-04: no Ready for you, Done reading or Copy file". Code line shows name link, counts, magnifier `data-fx="reveal"` (made-files.js:68). Matches P5.2. Storyboard main picture is out of date throughout (Open, Show in Finder, Copy file buttons, "Your turn", Help button, "Ready for you: 1 file").
- K11: Fold: made-files.js:47-51 draws `<details class="fold"><summary>` with "(click to expand)". Matches decision 38.
- K12: "Show N more": transcript.js:299 has a stale comment "so a redraw keeps 'Show N more'" (no longer true after decision 38).
- K13: "Moved or deleted" in made-files.js and folder-list.js. Matches P5.7. Whether the name stays unlinked and "Show in Finder" is dropped on a gone file: unverified.
- K14: "Open in app" and "Claude changed N lines" in preview.js and made-files.js. Matches P5.3.

### Decisions about speed, motion, depth, drawing
- M7: Marks: `.arc` spin `.75s linear infinite`, bars `see 1.1s linear infinite` (files-storyboard.html:238-247). Linear, infinite, matches rule. Reduced-motion class stops all (line 255). The page uses its own mark drawing (`.arc`, `.badge`, `.sq`, `.sqo`) instead of the SVG marks of the other two pages. The `.badge` blue check ("Ready for you") is dead after decision 4. The `.sqo` dashed square for "moved or deleted" (lines 249, 793): shape carries meaning. Not recorded in plumie-requirements.md; code: unverified (grep `dashed` in made-files.js / app.css).
- M8: Depth: page is one light card on the plum frame with `--card-depth` (line 55). Inner elements `--bevel`. Diff rows use flat fills. "A preview card with a picture" rejected because it "breaks the plain transcript (no cards or pictures)" (line 429). That is principle 9 in requirements. Recorded.
- M9: Preview marks use shape not only colour: green bar for changed line, red triangle for removed (`.sw-a`, `.sw-r`, lines 222-225). Not recorded in plumie-requirements P5.3 (it says "marks the changed lines" only). Code: unverified (grep `sw-a`/`.pl.r` in css/preview.css).
- M10: Copy file shows "Copied" with check for a moment (line 482). Gone (copy file dropped 2026-12-04). Confirmations fade is principle 5.

---

## 3. header-storyboard.html

### Question answered
How to give the title its room back: where Rename, Find, Connections, Close chat and the Claude version go; how the title wraps; how the menu works by keyboard.

### Recommended design and requirement changes it names
The storyboard's own recommendation is option C (Find, "Chat" menu, Close chat) and the version on the box row. The banner (header-storyboard.html:238) and decision 28 record that the author picked option A (Close chat with an arrow, the storyboard's "Not recommended"), not C. The storyboard's labelled "Recommended" frames therefore show the losing design; option A frames (header-storyboard.html:368-395) show the winning one.

| Storyboard id | Change | Requirements doc today | Dated decision? |
|---|---|---|---|
| P3 header paragraph | Find, Chat menu, Close chat; Rename and Connections in the menu; lines run full width | P3 header paragraph: one split button "Close chat" plus arrow; menu holds Find, Rename…, Move to group…, Change folder…, Change model…, Change mode…, Connections, Copy session ID | Yes, decision 28 (2026-12-04), later 31, 44, 53, 59, 61 |
| P2.5, P6.1 | Rename and Connections become menu items | Same | Yes, decision 28 |
| P3.16, P3.1, decision 18 | Version button on box row: "Opus 5.5 · Thinking: Medium", tooltip "Claude version" | Superseded: decision 31 (2026-12-04) puts "Change model…" in the menu | Yes |
| P8.1 | Title wraps; never ends "…" in the header | P3 header paragraph: "A long title wraps … never ends in '…'"; P8.1 keeps "…" on the sidebar row | Yes (decision 28) |
| P3.10, P3.15 | Unchanged | Find moved into menu; P3.15 now confirms in place (decision 36, 2026-12-08), not in the box | Yes |
| Principle 2 check | "or is an item in a menu whose labelled button is drawn" | Principle 2 has that wording, plus hover/focus clauses | Yes (decision 28; extended by 48, 52) |
| Standard Mac keys | New row for the menu button | In the doc's key table, extended | Yes |
| New decision 25 | Menu decision | Landed as decision 28 (number differs: 25 now means shell mode) | n/a |

Open questions: Q1 principle 2 amendment (adopted); Q2 button name "Chat" (not adopted: A has no word label, an arrow beside Close chat); Q3 "Default" naming (decision 31: "Opus 5.5, Medium" with Default marked); Q4 wrapped title (adopted, wrap).

### Decided in the storyboard, not recorded in any requirements doc
- H1: Menu keys detail: Enter/Space/↓ on the button opens it with first item picked, ↑ opens with last picked; ↓↑ stop at first and last; Esc closes menu, returns focus to the button, does not stop Claude; Tab or click elsewhere closes; "A letter closes the menu and the letter goes into the box" (header-storyboard.html:681-686). Doc has a key row (↓ or ↑ on arrow opens; Home, End; Tab closes; "Esc … Close a list") but not "a letter goes into the box" nor "Esc does not stop Claude" explicitly. The doc's last line of the keys section says Esc closes the nearest open thing first. Partly recorded.
- H2: Before the first message, the menu "never changes shape": unavailable items stay in the menu greyed with the reason ("after your first message", header-storyboard.html:700). Doc P3 header paragraph says before the first message the menu holds only Change folder…, Change model…, Change mode…, Connections and a greyed Copy session ID: it removes items instead of greying them. Conflict between storyboard and doc; doc wins (decisions 47, 57). Items other than Copy session ID are removed, not greyed.
- H3: Helper's view: header keeps Find only; box still sends to the chat so its version button is the chat's; helper's own version stays in its Now line (header-storyboard.html:744). Doc P3: "A helper's or a command's view has 'Find' as a button of its own" and no model/mode item. Code transcript.js:685 matches. Partly recorded.
- H4: Edge: long group name fits because lines run full width; "moved or deleted" warning in amber on the Works in line (header-storyboard.html:726). Header group line was removed (decision 53, 2026-12-09). Code chat-head.js:40 shows `<span class="warn">moved or deleted</span>`. Warning text recorded in code only; P7.8 says the chat "reads 'This chat's folder was moved or deleted'" with a button.
- H5: Title edit field holds at most 200 characters (header-storyboard.html:718 "Rename's field holds 200 characters at most"). Not in requirements. Code: unverified (grep `maxlength` in chat-head.js).
- H6: "Tab order is Find, Chat, Close chat, then the lines' links" (line 649). With the split button, order is Close chat then arrow. Tab order not recorded; code: unverified.
- H7: Rejected: all in one menu including Close chat; "…" button (P8.4 "no '…' buttons"); icons instead of words (principle 1 plus word on control); wrapping buttons onto a second row; menu only in the Mac menu bar; Rename by clicking the title; Connections on the box row. Not in requirements as a list; the equivalents live in principles 1 and 2 and decision 28 ("Not picked" paragraph).
- H8: Close chat confirm drawn as a question in the message box with Close and Cancel (header-storyboard.html:627). Reversed by decision 36 (2026-12-08): confirm in place on the button. Storyboard stale.

### Conflicts with current code (grep in app/web)
- K15: Decision 28's "known risk" mitigation and header shape: code chat-head.js builds items via `item('data-find data-k="find"', "Find", "⌘F")` (chat-head.js:87). Matches the menu. Not compared in a browser.
- K16: "Works in <folder> … Open folder": chat-head.js:40 matches; adds Memory and "unreachable" notes not in the storyboard (decision 54 plus R2.9 memory per chat, 'Advanced').
- K17: Header storyboard shows a group line "Group <name> Move to group…" (lines 320, 379). Gone (decision 53). Code chat-head.js has no group line (unverified by full read; grep `Group ` not run).

### Decisions about speed, motion, depth, drawing
- M11: Menu: "hard edges, no blur" (`.cm` box-shadow `--bevel, 0 2px 0 var(--lo)`, header-storyboard.html:143-144). Matches AGENTS.md "blurred shadow only where the two main panels lie on the frame". Recorded in AGENTS.md; not in plumie-requirements.
- M12: Split button: one pill, two halves, a 1px line between (`.split`, lines 138-142). Decision 28 records "two separate halves, an arrow wide enough to hit". Recorded.
- M13: Focus ring `2px solid var(--link)`, offset 2px (line 53). Not in requirements.
- M14: Title wraps; header height varies per chat and between chat and helper view (open question 4). Decision 28: "title wraps". Height variance accepted implicitly.
- M15: The chevron is a drawn SVG, not a character; the storyboard rejects icon-only buttons but allows a chevron beside a word (header-storyboard.html:116, rejection line 753). In option A the arrow half has no word, only a tooltip "More for this chat" (line 375). This breaks principle 1 ("a word on it or in its tooltip" allows the tooltip). Principle 1 says "on a control with a word on it or in its tooltip"; satisfied.
- M16: Only motion: status marks `spin` and `see` linear infinite (lines 227-228), reduced-motion handled (229-230). No menu animation drawn. "A menu simply appears with no fade" is not stated here; for the group Edit button decision 52 says "no fade".

---

## Doc and code inconsistencies
- D1: chat-storyboard.html:285 and 296 ("Read it" on the report's folded line) vs code transcript.js:443 `(click to read)`. P3.9 (plumie-requirements.md:113) also says "Read it". Change: doc P3.9 or code; decide which. Doc and storyboard side has no matching button in code.
- D2: P3.1 (plumie-requirements.md:104) and P3.2 say an "Attach" button on the box row; code composer.js:312 has none. Change: either code gets the button or P3.1/P3.2 drop it.
- D3: Header storyboard recommends C (Find button, "Chat" menu); decision 28 picked A. The storyboard's "Recommended" tags (header-storyboard.html:426-427) mislead a reader; banner at line 238 says A. Doc wins.
- D4: P3.15 text (plumie-requirements.md:121) describes confirm in place; header-storyboard.html:627-629 says "Unchanged (P3.15): the question … in the box". Storyboard stale (decision 36).
- D5: chat-storyboard.html header-banner 253-256 lists four stale notes (sidebar foot, Synopia sidebar, Your turn gone). Page's own sidebar still draws "Past chats", "Help", "Copy what happened", "Your turn", "Needs you" (chat-storyboard.html:323-327). Doc: decisions 29, 30, 27. Storyboard is marked stale in its own notes.
- D6: files-storyboard.html:322-327 summary recommends Open, Show in Finder, Copy file, Ready for you, first 5 then "Show 35 more", unfolded lines. Doc P5.2, P5.5, decisions 4, 38 reverse every item.
- D7: plumie-requirements.md:3 says the storyboards are "asks, chats, chat, files, connections, header". `prototype/plumie/` holds also `reports-storyboard.html` (decision 55 cites it). Not read in this pass (outside the assigned files). unverified: `ls prototype/plumie`.
- D8: P3.9a (doc:114) says a scheduled-task row has no Stop; chat-storyboard.html:297 and 669 draw Stop. Doc wins (decision 20).
- D9: Decision 18 (doc:227) says the button moved "from the header to the box's row", then decision 31 moves to menu. Three stacked statements for one item; the rearchitected doc should state only the final form (P3.16).
- D10: Decision numbering: header-storyboard.html:286 names "New decision 25"; the doc's decision 25 is shell mode, the header decision is 28. Storyboard ids drifted.
- D11: transcript.js:299 comment mentions "Show N more" (gone since decision 38). Code comment stale.

## Assumptions to revalidate
- A1: Scheduled-task cancel: "No documented call cancels one" (chat-storyboard.html:310, decision 20). If the SDK adds a cancel call, a Stop becomes possible. Baked in P3.9a.
- A2: "Claude's documented interface can stop a turn and keep the waiting messages, but has no call to withdraw one message" (chat-storyboard.html:442). If that changes, per-message Remove (rejected) becomes possible. Baked in P3.5.
- A3: Waiting messages go to Claude "between its steps" and "Send now" interrupts the current step and Claude reads all (chat-storyboard.html:505). Depends on SDK queue semantics. Test: composer.js:264 comments describe it; the "Paused to read" line is not implemented.
- A4: A file-name check each time the chat shows (files-storyboard.html:787, "Synopia already checks"). If the check is only on chat open, a file deleted while open still shows a link.
- A5: Header storyboard: option A's near-miss risk on the arrow (header-storyboard.html:370) mitigated by P3.15. If P3.15 stops asking for a stopped state (decision 36), a mis-click closes a chat that has stopped work only after the question. Closing with nothing to stop is non-destructive (Past chats).
- A6: Unreadable image kinds (HEIC) "Claude can't read this kind of image" (chat-storyboard.html:802). Which kinds are readable is Claude's; code made-files.js:26 lists HEIC as an outside-file type only. unverified: where unreadable attachments are detected (grep `can.t read` returned nothing in app/web/js).

## Bugs
- B1 [medium]: Attach button missing. app/web/js/composer.js:312. Scenario: a user without a pasted image wants to add a file: the box row has no Attach button, and dropping or pasting is the only path. Violates principle 1 and P3.1/P3.2.
- B2 [low]: P3.9 names a "Read it" button on a folded report line; code draws `(click to read)` summary (app/web/js/transcript.js:443). Scenario: a check or QA step written from P3.9 searches for "Read it" and finds nothing.
- B3 [low]: transcript.js:299 stale comment (see D11); no behaviour effect.
- B4 [low]: Unverified: header-storyboard.html says Esc inside the menu "does not stop Claude"; keys.js:76 orders Esc "nearest open thing first". If the chat menu isn't in that list, Esc could stop a turn while the menu is open. Check: open menu while Claude works, press Esc, see whether Stop fires (page check on `window.__synopia`).

## Dead code, leftovers, stale comments
- L1: chat-storyboard.html:253-256 four banner notes; the page's own sidebar and picture (lines 319-354) stale (Help, Copy what happened, Your turn, Claude version header button, `Stop beside Send` fine).
- L2: files-storyboard.html: entire Ready for you mark system (`.badge`, `.badge-chk`, `.rdy`, `.dockbar`, `.r-review`, lines 127, 195, 207-209, 250-252) and sections 3 "Ready for you" (567-665); Copy file and Done reading buttons throughout. Dead after decision 4.
- L3: files-storyboard.html:1-2 banner comments; line 297 2026-12-04 note.
- L4: header-storyboard.html: "Today" frames (lines 336-361) show Synopia's header; Option C frames (426-454); version-on-box-row frames (497-541) and the "Changing the version" flow; close-question frame (616-629). Superseded.
- L5: header-storyboard.html:15-17 comment "the frame is today's slate; another change is turning it plum" (stale: plum since decision 26, 2026-12-04). Page still draws slate (line 20).
- L6: chat-storyboard.html:866 `compact` mark (shrinking rings) and `.cr`/`@keyframes shrink` (233-235, 240): dead after decision 60.
- L7: Sample text: "Sonnet", "Opus", "Haiku" in chat-storyboard.html:602-604 and "Opus 5.5", "Sonnet 5", "Haiku 5" in header-storyboard.html:521-524, 168 etc. Model names are invented example data in storyboards; repo rules on model names: unverified (AGENTS.md says nothing about forbidden names; the caller's final-mode check "Model names" is not in scope here).
- L8: `/* A "click anywhere"... */` none. Footers of all three pages describe 2026-12-03/04 as the current design.

## Improvement areas
- I1: Retire or redraw: the three storyboards carry four layers of notes (banner after banner). Each decision after 2026-12-04 is only in the requirements doc. A reader of the storyboard sees the losing design as "Recommended". Move the storyboards to a `history/` folder with a README, or redraw once from the current doc.
- I2: One mark vocabulary: files-storyboard.html draws its own `.arc/.bars/.sq` marks; chat and header use Synopia's SVG marks drawn by JS (`M` table). Three drawings of the same marks; the app has `marks.js`.
- I3: Page checks reference `window.__synopia`; the storyboards cannot be checked against the app automatically. A screenshot comparison of the key frames (chat window, header menu) from `?theme=` would catch drift. Check cost: one scripted run on chrome-headless-shell.
- I4: Requirements P3.9's "Read it", P3.1's "Attach": fix the doc or the code so a page check can assert each labelled control (principle 1).

## Interfaces
- Exposes: none (static HTML, invented data). Reads fonts from `../../app/web/fonts/` and `../../app/web/img/grain.png`.
- Consumes: `docs/plumie-requirements.md` ids (P2.5, P3.x, P5.x, P6.1, P8.1, decisions 1, 4, 7, 9, 18, 19, 20, 24, 25, 28); Synopia's `prototype/app.html` look tokens (copied, chat-storyboard.html:15).
- Concurrency: none; one inline script per page sets marks, theme (`?theme=` or system) and reduced-motion toggle, and writes `root.dataset.h` for `shoot.py` (screenshot tool, location unverified).

## Open questions for the user
- Q1: Attach button. P3.1 and P3.2 name an "Attach" button; the app has none. Add it (recommended: principle 1 says every action is one labelled control and the Mac file picker is the only non-drag way to attach a file) or drop it from the doc.
- Q2: "Read it" on a helper's report line. Doc says "Read it"; code says "(click to read)". Recommendation: change the doc to the code's wording; the folded line already reads as clickable.
- Q3: Three unrecorded storyboard ideas not in the app: the "Paused to read your messages" line after Send now; the "Looking at 1 image" live word; the "Claude version set to …" step line after a model pick. Recommendation: record the first two as requirement candidates (small, plain-word, consistent with P3.4); drop the third (the menu's right side already shows what runs, decision 31).
- Q4: Before the first message, the chat menu: storyboard greys unavailable items with a reason, doc removes them (except Copy session ID greyed). Recommendation: keep the doc (decisions 47, 57).
- Q5: Reduced motion for all running marks: only the tidy mark states a reduced form (decision 60). Recommendation: add one line to the requirements: every moving mark has a still form under reduced motion. Check app css for `prefers-reduced-motion` first (unverified).
- Q6: The shape-over-colour cues drawn in the storyboards (find current match underline; preview change bar and removed triangle; dashed square for a gone file) are in no requirement. Recommendation: add them to the requirements doc if the code has them (grep css/preview.css and made-files.js), since principle "shape carries meaning" is in AGENTS.md.
