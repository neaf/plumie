# Final audit: page conversation log and render scheduling

Branch rearch/2026-12-21 (af8847e). Read only. Checks run: unused imports and unused top-level names (script, all 16 files: none), import cycles across app/web/js (script: 0), `window`/`globalThis` writes in the 16 files (grep: none), model names (grep: none), export-by-importer scan across app/web/js, test, dev.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/web/js/main.js | 271 | yes |
| app/web/js/transcript.js | 323 | yes |
| app/web/js/log-keys.js | 40 | yes |
| app/web/js/log-items.js | 249 | yes |
| app/web/js/log-steps.js | 217 | yes |
| app/web/js/log-live.js | 72 | yes |
| app/web/js/log-scroll.js | 137 | yes |
| app/web/js/diff.js | 89 | yes |
| app/web/js/md.js | 181 | yes |
| app/web/js/patch.js | 55 | yes |
| app/web/js/raw-cut.js | 48 | yes |
| app/web/js/tween.js | 96 | yes |
| app/web/js/made-files.js | 104 | yes |
| app/web/js/report-replies.js | 44 | yes |
| app/web/js/path-links.js | 64 | yes |
| app/web/js/table-fit.js | 25 | yes |
| Total | 2015 | |

Not read (other modules): ui-state.js, find.js, card.js, rail.js, composer.js, state.js, CSS. Behaviour that lives there is marked `unverified` below.

## Requirements
Rows of "FR to module traceability" that name these files, plus the NFR rows.

| ID | Code location | Status |
|---|---|---|
| FR-WIRE-07, 08, 09, 11 | main.js:75-196 (`onMessage`: every server frame in protocol.js SERVER except `ack` has a case or a sibling handler; no case for a deleted frame) | implemented |
| FR-UI-02 (log part) | log-scroll.js `settle`, `ui.note` calls (:124, :54, :38, :76); restore itself is ui-state.js | implemented (restore half: unverified, ui-state.js not in scope) |
| FR-UI-06 | main.js:113, :204 (`dropChat`, `rekeyChat`); path-links.js has no `perChat` entry | partial: path checks (path-links.js `known`, `shown`) are not registered with `perChat`. They follow a new id only because `scan` clears `known` when `current` differs from `shown` (:24). A closed chat's entry stays until another chat is scanned. Works, but not the one registry FR-UI-06 and the design name. |
| FR-UI-07 | composer.js (named in the row) | not in these files; main.js has no part in it. unverified, check: grep the draft-image read-failure path in composer.js. |
| FR-BOX-07, 08 (log part) | log-items.js:229-249 (`sentHTML`, `queuedHTML`, `heldHTML`, `queueHead`); Send now tween in transcript.js:46-55 | implemented, but not in log-live.js (see D1) |
| FR-LOG-01 | transcript.js:211-241 (`patchChildren`, `carryState`), :168-185; log-keys.js:1-40 (one vocabulary) | implemented |
| FR-LOG-02 | log-items.js:62-170 (`itemsHTML`), :30-51 waves, log-steps.js:122-149 folded runs | implemented |
| FR-LOG-03 | log-steps.js:55-111 (`editHTML`, `runView`, `stepHTML`), :113-118 (`showAll`), :162-166 (`connOf`) | implemented |
| FR-LOG-04 | made-files.js:31-86; diff.js:76-89 (`netPatches`); open and whole sets diff.js:12-20 | implemented |
| FR-LOG-06 | path-links.js:14-64; md.js:19-29 | implemented. 200 cap at :35. The 30 s re-check only happens when the block is built again (see B2). |
| FR-LOG-07 | md.js:39-164; table-fit.js; copy handler transcript.js:245-252 | implemented |
| FR-LOG-09 (log part) | log-keys.js:37 `foundIn` strips `peer:` | implemented (find.js not in scope) |
| FR-LOG-10 | transcript.js:137-164 (`PAGE`=160, `earlierAsked`, `renderLogKeepingPlace`) | implemented |
| FR-LOG-11 | transcript.js:187-209 (`renderStream`, signature skip, `settle(...,false)`) | implemented |
| FR-LOG-12 | log-live.js:21-72 | implemented. "Waiting" word for the main chat and the "Running only" case for an undriven chat come from `s.state` (state.js/status): unverified, check by the `states` page suite. |
| FR-LOG-13, 14, 15 | log-items.js:138-139 (Retitled), :24-27 + :149-152 (peer, report), :52-57 + report-replies.js | implemented |
| FR-REN-04, 05, 06 (`connOf`) | log-steps.js:159-166 (`OWN_SERVERS` plumie + synopia) | implemented |
| NFR-11 | md.js:54-65 (6 MB cache), format `stillSig` use transcript.js:198, :218 | implemented |
| NFR-12 | main.js:33-73 (one pass per frame, 0 ms timer while hidden, `renderNow`, `settled`); 1 s ticker :236-262 touches only changed text | implemented |
| NFR-17, 18 (tween.js) | tween.js:7 (`TW`=150, 300 ms per tween), reduced motion :29 | implemented. Motion/depth rules live in CSS (out of scope). |
| Audit bugs web-log B1 | log-keys.js:37 | fixed |
| web-log B5 | diff.js:12-14 (200 keys each) | fixed |
| web-log B2-B4, B6-B9; web-app B2 (main.js row) | phases 22, 25, 2 | not checkable in these files: unverified |

Missing IDs: none. Partial: FR-UI-06 (path checks), FR-UI-07 (not located here).

## Leftovers
- L1: transcript.js:57, `export const conv`. No module imports it (script scan; keys.js, test-api.js import other names). Needs a code change: drop `export`.
- L2: log-steps.js:162, `export function connOf`. Only used inside log-steps.js; card.js has its own (`serverOf`-based). Drop `export`. Code change.
- L3: log-scroll.js:131, `export function toEnd`. No importer; only used inside log-scroll.js:118,122. flicker.mjs:82 names it in a comment. Drop `export`. Code change.
- L4: log-scroll.js:128, comment "G, and a message you send". The g/G key is dropped (requirements DROP-04); no caller of `toEnd` for a key exists. Comment change.
- L5: report-replies.js:3, comment "for the chat's 'On the report from' line (transcript.js)". The line is built in log-items.js:55-57,149. Comment change.
- L6: transcript.js:189, comment "(up to 20 a second, session.ts STREAM_MS)". `STREAM_MS` (50 ms) is in stream-preview.ts:6. Comment change.
- L7: log-live.js:47 and log-steps.js:102, comments cite `prototype/storyboards/working-vs-running-storyboard.html`. docs-plan.md:47 deletes that file at Stage 6. Reword the pointer to the requirements doc once it holds the 3 s rule. Comment change, Stage 6.
- L8: log-items.js:113, comment "Plumie resumed a turn the credentials failed (R8.2)". Credentials refresh is gone (DROP-02); only old transcripts hold the resume text (claude-jsonl.ts:261, deviations.md:262). The branch at :114 is kept on purpose; the comment should say "an older version". Comment change.
- L9: md.js (6 exports), raw-cut.js `cutStart`, report-replies.js `lineCount`: exports used only by tests (`COPY_BUTTON`, `MD_BYTES`, `colKinds`, `colAlign`, `pathCandidate`; `cutStart`; `lineCount`). Live code inside the module; keep, no change needed. Listed so nobody flags them as dead.
- L10: about 75 comments across these files carry old ids (R5.x, P3.x, P5.x) and dates (main.js:120, :141; md.js:14, :31; path-links.js:1). docs-plan.md:66 keeps the old ids as back-links in the folded requirements doc, so they resolve. Low value; leave or strip with the doc fold.
- L11: log-live.js:1-4 header and architecture.md:129 say this module owns "Send now placement and tween, `!` run placement". It owns neither (D1).

## Doc and code mismatches
- D1: architecture.md:129 says `log-live.js` holds "the live line, queued, held and sent bands, Send now placement and tween, `!` run placement". Code: queued/held/sent bands and `queueHead` are in log-items.js:224-249; `!` run placement (`placeBangs`, `bangLiveOf`, `bgLiveOf`) is log-items.js:201-220; the Send now tween (`tweenQueueHead`, `qHeadAt`, `QHEAD_TW`) is transcript.js:46-55,174-176. log-live.js is only the live line (72 lines). deviations.md:643 and :666 record log-live.js as "the live line and its phase words" but not the other move. Doc side changes (architecture.md:129 and the FR-BOX-07/08 traceability row, which names log-live.js); the code placement is fine. If the author wants the design as written, `tweenQueueHead` moves to log-live.js.
- D2: architecture.md:124 says transcript.js "Keeps `logBuilds`" and mounts, `renderLog`, `renderStream`, earlier pages, click handlers: true. It also holds the Send now tween, `copyCode`, jump marking (`markJump`) and the link click handler; the doc list is incomplete, not wrong.
- D3: architecture.md:193 says log hooks stay `ui.useLog`, `onAnswered`, `onSending`, `onFilesRedraw`, `onSession`. `onFilesRedraw` is gone (deviations.md:646: replaced by diff.js `onDiffRedraw`, wired at transcript.js:44). Doc side changes.
- D4: log-items.js:4 "returns [key, html] blocks ... nothing here keeps state": true for module state. `placeBangs` and friends read state.js through `s`: fine.

## Model names
- N1: none. Grep for claude-opus/sonnet/haiku, opus/sonnet/haiku with a digit, gpt-, gemini in the 16 files found nothing. (`log-steps.js:161` names the server `synopia` on purpose, for old transcripts; FR-REN-04..06 keep it.)

## Bugs
- B1 [low]: main.js:47-69, `renderNow` clears `dirty` and the frame/timer before drawing, then resolves `waiters` only after the draw. A part that throws (inside `rail.inPass`'s `try/finally`, rail.js:53) skips the remaining parts of that pass (for example `rail`, `side` after a `log` throw) and leaves `settled()` promises unresolved until the next successful pass. Scenario: `transcript.renderLog` throws on one odd item -> that frame's sidebar and rail update is lost, a page check waiting on `settled()` waits for the next frame. Fix: draw each part in its own try/catch, or resolve waiters in a `finally`. Code change.
- B2 [low]: path-links.js:14-16, `mark` sets `data-pr="1"` on a missing path too, and `scan` only looks at spans without `data-pr` (:25,:42,:51). A missing path therefore is asked again after 30 s (AGAIN_MS) only when its block is rebuilt, not on a timer. FR-LOG-06 says "checked again after 30 s". Scenario: Claude writes `src/new.js` in a reply, then creates the file; the span stays plain text until that block redraws (the comment at :10 says "once a render shows it", so this may be the intended reading). Needs the author's reading of FR-LOG-06; code change only if the timer reading is wanted. Also the 200 cap (:35) leaves later spans unmarked with no retry until the next DOM change.
- B3 [low]: path-links.js:11-12,24 `known` keyed by sid but holds one chat; FR-UI-06 wants `perChat` registration. Scenario: chat renames (new id) while a path request is in flight -> its reply is dropped (:47 `known.get(m.sid)` undefined) and the spans ask again on the next scan. No wrong output, one extra request. Code change if the registry rule is to hold.
- B4 [low, unverified]: log-steps.js:56 and diff.js:24 call `p.hunks.reduce(...)` with no `|| []`, while diff.js:28 and :66 guard `p.hunks`. `lineTotal(diffs)` at made-files.js:43 runs on non-bare patches. If the backend can send a non-bare patch with no `hunks`, the render throws. Check: backend `Patch` type in transcript-types.ts: is `hunks` required when `bare` is false?
- B5 [low, unverified]: main.js:125 and :136 call `renderNow()` from inside `onMessage`, and the restore hooks may call it while a pass is running. A nested `renderNow` runs a second `rail.inPass`, whose `finally` sets `pass = null` (rail.js:53) while the outer pass still draws: the outer pass then rescans items per call (slower, same result). Check: grep for `renderNow` callers reached from inside `renderConv` (ui.afterRender, restore).

## Rule breaks
- No `window` write, no import cycle, no build step in the 16 files. One `document`-level click listener each in made-files.js:94, path-links.js:58 and transcript.js:318 (capture phase): allowed; order is by import order (transcript.js loads made-files.js through log-items.js first), and they match disjoint targets (`#log [data-fx]`, `code.path-ok`, `a[href]`).
- transcript.js:54, tween on Send now uses `ease-out` easing. Not a running mark; layout tweens are allowed (AGENTS.md visual rules). No change.

## Summary counts
Requirements: 20 implemented, 2 partial (FR-UI-06 path checks, FR-UI-07 not located here), 0 missing. Leftovers 11 (3 export drops, 5 comment fixes, 1 Stage 6 pointer, 2 keep/leave). Doc mismatches 4 (D1 needs a doc change). Model names 0. Bugs 5, all low (2 unverified). Rule breaks 0.

Need a code change: L1, L2, L3 (drop three unused `export`s); B1 (try/finally in `renderNow`). Comment-only: L4, L5, L6, L7, L8. Need an author's call: B2/B3 (path checks: timer re-check and `perChat` registration), D1 (move the Send now tween to log-live.js or fix the doc).
