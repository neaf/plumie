# Final audit: backend chat session

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/backend/src/sessions.ts | 621 | yes |
| app/backend/src/session.ts | 1124 | yes |
| app/backend/src/session-types.ts | 112 | yes |
| app/backend/src/outbox.ts | 125 | yes |
| app/backend/src/stream-preview.ts | 110 | yes |
| app/backend/src/bash-mode.ts | 230 | yes |
| app/backend/src/takeover.ts | 157 | yes |
| app/backend/src/chat-settings.ts | 214 | yes |
| app/backend/src/idle.ts | 86 | yes |
| app/backend/src/controls.ts | 137 | yes |

Total 2916. `tsc --noUnusedLocals --noUnusedParameters` on the backend: no finding in these ten files.

## Requirements
Rows of "FR to module traceability" that name these files, plus the audit-bug section for backend-session.

| ID | Code location | Status |
|---|---|---|
| FR-SES-01 | session.ts:116-223 (phases), `input` 383, `queue` for starting/ending 388 | implemented |
| FR-SES-02 | sessions.ts:262 `newSession`, 276 `chooseFolder`, 314 `newSessionIn`; session.ts:527 `chooseFolder`, 628 `newFolder` made at start. Folder list, picker, 99/minute naming are folders.ts and the page (not read here) | implemented (this module's part) |
| FR-SES-03 | chat-settings.ts:138 `setMode`, 169 `defaultMode` (APP.defaultMode `auto` only where settings allow), 184 `note` keeps mode before plan, 197 `readModeSettings` per folder | implemented |
| FR-SES-04 | chat-settings.ts:110 `setModel`, stored in `state.models` 118; `resolveModel` session-types.ts:72 | implemented |
| FR-SES-05 | session.ts:544 `rename` (placeholder keeps title 547; else `sdk.rename`; terminal refused 553) | implemented |
| FR-SES-07 | sessions.ts:424 `close`; rules go via session.ts:781 `cards.close`. Confirm button is page | implemented (backend part) |
| FR-SES-08 | sessions.ts:333 `searchRecent` (rank, id prefix 8+, RECENT 50, totals), 389 `openSession` (switches if open 390) | implemented |
| FR-SES-09 | session.ts:598 `moveRefusal` (terminal, same folder, working/settling/facts/`bash.running`, starting/stopping), 606 `moveTo`, 571 `continueIn`, 733 `onExit` runs the move; gone line 514 | implemented |
| FR-SES-10 | session.ts:301 `notePeer`, 314 `wake`; sessions.ts:138-172 re-wake 5 s apart, 452 `stop(handover)`; idle.ts:278 peer held until `forced` | implemented |
| FR-SES-11 | takeover.ts (whole), session.ts:1015 `yieldTo`; yield drops move/wake 772; Change folder refused while held 600. SIGTERM/SIGINT timings live in cli-terminals.ts (not read) | implemented |
| FR-SES-12 | session.ts:624 `start` (closed refused 625, recheck 646, async confirm 654), 673 `launch`, 733 `onExit`, 768 `teardown` | implemented |
| FR-SES-13 | idle.ts:225-299, session.ts:913 `idleDue` (facts working or settling re-arm) | implemented |
| FR-SES-14 | sessions.ts:560 `rekey` (alias 584, layout 587, ui 588, transcripts 590, same-id no toast 562). "Finished For review helpers carry over on /clear" is `transcripts.rekey(…, true)`; not in these files | implemented here; carry-over unverified |
| FR-SES-15, 16 | page only; sessions.ts supplies Wake (175) and the `reach` field | implemented (backend part) |
| FR-SES-17 | sessions.ts `idWaits` pruned 439-440 and 508-510, aliases 438, `recent` bounded 355-359 (RECENT_KEPT 200), `pruneClosed` 152, 437 | implemented |
| FR-BOX-05 | bash-mode.ts (whole), session.ts:490-508 | implemented |
| FR-BOX-07 | outbox.ts (5 s grace 125, one clock 139-143, uuid give-back 202), session.ts:356-361 | implemented |
| FR-BOX-08 | controls.ts:326 `nowRoute`, 397 `sendNow`, NOW_WAIT_MS 8000 | implemented |
| FR-BOX-09 | session.ts:945 `interrupt` (restored 963, still-queued toast 965-968) | implemented |
| FR-LOG-11 | stream-preview.ts:243 `STREAM_MS` 50, 305 `StreamPusher`; session.ts:849-852 | implemented |
| FR-NEED-08 | sessions.ts:473-517 `toolHost` (caller, newSession, wake, placeUnder, started, idOf). The 30 s wait and the refusals are agent-tools.ts | implemented (host part) |
| FR-STORE-04 | sessions.ts:152, 437 `pruneClosed` | implemented |
| FR-STORE-05 | `peers` written only in sessions.ts (431, 581, 602); `written` through `WrittenText` (130, 264, 430, 573-578); `status`/`ended`/`endedFailed` in session.ts:244, 872-877, 891-894; `models` in chat-settings.ts:54, 118 | implemented |
| FR-PLAT-08, 09, 10 | sessions.ts:234 `running`, 241 `settling`, 247 `quitCheck`, 452 `stop`; rest daemon.ts/main.ts | implemented (this module's part) |

Audit bugs, backend-session:
| Bug | Where fixed | Status |
|---|---|---|
| B1 | session.ts:625 `start` refuses closed; 774-786 teardown ends `!`, cards, queue | fixed |
| B2 | session.ts:602 `this.bash.running` (bash-mode.ts:62) | fixed |
| B3 | session.ts:772 yield clears move/wake, keeps fork | fixed |
| B4 | sessions.ts:562 same-id no toast | fixed |
| B5 | sessions.ts:581 peer mark stored at rekey | fixed |
| B6 | outbox.ts:139-162 on chat clock and timer | fixed |
| B7 | sessions.ts:500-514 | fixed |
| B8 | sessions.ts:152 `pruneClosed` drops seeded titles; 430 `written.drop` | fixed |
| B9 | writer.ts, outside these files | not checked |
| B10 | outbox.ts:199-206 uuid match | fixed |
| B11 | session.ts:774-786 | fixed |

Missing FR ids: none. No deviation needed to explain a gap.

## Leftovers
Needs a code change: C. Comment only: K. No change: N.

- L1 [C, low]: session.ts:907 `get scheduled()` is called by no source file; only test/session.test.ts:170,175,182. Test-only accessor on production code. Test could read `idle.crons` through a cast, or the getter stays and is documented as test-only.
- L2 [C, low]: session.ts:52 `export function peerOrigin` has no importer outside session.ts (grep over app/). Drop `export`.
- L3 [C, low]: sessions.ts:212 `layoutEntries()` is public but called only at sessions.ts:132. Make private.
- L4 [C, low]: session.ts:47 and sessions.ts:50 re-export `TerminalSource`; the only importers are tests (sessions.test.ts:16, session.test.ts:12, takeover.test.ts:11). Tests can import session-types.ts; then both re-exports go. Same for `Harness` (session.ts:114) used by session.test.ts:12, which is a real type of session.ts, so keep.
- L5 [N]: exports used only inside their file, kept as the file's public vocabulary: `RECENT`, `RecentPage`, `NewOptions`, `SessionsOptions`, `WAKE_GAP_MS`, `NAME_WAIT_MS` (sessions.ts), `SessionDeps` (session.ts), `BANGS_KEPT`, `BashCore`, `TakeoverCore`, `SettingsCore`, `OutboxOptions`, `IdleOptions`, `ControlsCore`, `NOW_WAIT_MS`, `BangEnd`, `ShownBang`, `QueuedMessage`. Not dead; no change needed.
- L6 [K, low]: sessions.ts:9-10, 48, 257, 311, 328, 339, 367, 406, 415, 421 carry old R-numbers (R3.2, R3.3, R3.6, R3.11, R3.15) and sessions.ts:1 names "FR-SES-01..04" (03 and 04 are chat-settings.ts). deviations.md (lines 435, 460, 485) says ids left comments in the files each phase touched; sessions.ts kept these. docs/requirements.md still exists, so the pointers resolve today. Remap or drop when FR-DOC-01 folds the three requirement docs.
- L7 [K, low]: "Plumie decision N" in comments, sessions.ts:95, 144, 154, 275, 313, 330, 370 (decisions 54, 57, 45, 40, 61). They resolve in docs/plumie-requirements.md. sessions.ts:313 cites decision 45 for "refuses to start before a folder"; 45 is superseded by 46 (plumie-requirements.md:255). Cite 46 or drop.
- L8 [K, low]: sessions.ts:341 "(section 10's order)": docs/requirements.md section 10 is "Deliverables for review" (line 417); it does not hold a title order. Stale pointer. `unverified`: the title order may sit in another section; check docs/requirements.md for "title" order.
- L9 [K, low]: deviations.md:431 and 457 say `rekeyTo` returns `{from, wasNew, choice}` and `Session.choice` has a setter; code returns `{from, wasNew}` (session.ts:237) and `ChatSettings.stored()` moves the choice. History note, not code.
- L10 [N]: session.ts is 1124 lines; the phase goal was about 850 (deviations.md:453). Known.

Synopia, bat, dual backend, removed-file words: none in the ten files (grep on `synopia|\bbat\b|dual|legacy|TODO|FIXME|phase N`). Day-job or personal data: none (grep for names, paths, providers, trackers, mail).

## Doc and code mismatches
- D1: architecture.md:182 says the parts are "given the core"; code gives each part a small callback object (e.g. `BashCore`, session.ts:188), not a `SessionCore`. Name `SessionCore` exists nowhere (grep). Doc side changes (say "a callback object each").
- D2: architecture.md:70 lists `Reach`, `By`, `SendResult`, `ModelChoice` in session-types.ts; code also holds `UUID`, `Prompt`, `Context`, `BangEnd`, `Input`, `TerminalSource`, `ModeView`, `SessionMeta`, `Shown` there. Doc side changes (incomplete list, no behaviour issue).

## Model names
- N1: none. grep for claude-, opus, sonnet, haiku in the ten files finds nothing.

## Bugs
- none found in the ten files beyond the audit's own list, which is fixed (table above).
- B-note [low, unverified]: takeover.ts keeps `waiting` and `held` after `Session.close()` (session.ts:774-786 does not call into `takeover`). Harmless because the chat is deleted from `live` (sessions.ts:429) and `start()` refuses a closed chat; a late `terminals.end` result is guarded by `closed()` (takeover.ts:358). Check: a test that closes a chat in `takingOver` and asserts no `deliver`.
