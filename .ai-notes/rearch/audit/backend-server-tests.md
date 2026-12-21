# Audit: backend-server-tests

Paths: T = app/backend/test, G = app/backend/test/golden, SG = app/shell/test/golden. Line numbers are per file.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| T/layout.test.ts | 187 | yes |
| T/menu.test.ts | 210 | yes |
| T/preview.test.ts | 151 | yes |
| T/router.test.ts | 233 | yes |
| T/server.test.ts | 330 | yes |
| T/store.test.ts | 177 | yes |
| T/ui-state.test.ts | 159 | yes |
| G/hello-menu.json | 72 | yes |
| G/hello.json | 567 | yes |
| G/items-agent.json | 22 | yes |
| G/items-session.json | 115 | yes |
| G/pending-request.json | 24 | yes |
| G/session.json | 52 | yes |
| SG/badge.json, daemon-handover.json, daemon.json, ping.json, quit-check.json | 1 each | yes |

Also read (context, for how goldens are made): T/protocol-golden.test.ts (102 lines, the only reader of G/*; shell goldens are read by T/shell-contract.test.ts, not read here, unverified).
Not in my list but in G/: agents.json (24), pending-cleared.json (5): not read.

## Functional behavior
Each is a requirement candidate pinned by a test. Source module in brackets.

Layout [src/layout.ts, src/store.ts]
- F1: Reconcile: new open sessions go last under "Not in a group" (others). layout.test.ts:26. active.
- F2: Closed ids stay hidden in their group at their place; a group with only hidden ids is kept; an empty group goes; reopened session returns to its place. layout.test.ts:30,35,44.
- F3: Unknown and repeated ids are dropped, first place wins; malformed layout input is treated as empty. layout.test.ts:40,49.
- F4: moveSession (before/after/group/others), refused with a string for a gone target or group; no-op onto itself; input not mutated; emptied group goes. layout.test.ts:56,70 (hidden id keeps place among moved ones).
- F5: newGroup (drop a not-grouped session on another), id must be free, not `others`, not containing a space; name trimmed, default "New group". layout.test.ts:75.
- F6: ownGroup (one session alone in a new group, before a group or last). layout.test.ts:86.
- F7: moveGroup whole; `others` cannot be dragged or be a target; before-itself no-op. layout.test.ts:99.
- F8: renameGroup trims; empty name or gone group refused. layout.test.ts:113.
- F9: renameId swaps in place or appends to others. layout.test.ts:120.
- F10: Layouts owner is the only writer of state.layout; stores and publishes the whole layout per accepted intent; refused or no-op intents change and send nothing; closed or ghost sessions cannot be moved. layout.test.ts:134.
- F11: An id swap keeps the place and is not published alone (session frame carries it). layout.test.ts:152.
- F12: Router resolves old ids (placeholder) via sessions.resolve for sid/onto/before; two targets (before+after) are refused; moveGroup reaches owner, `others` refused. layout.test.ts:166.
- F13: Over the real socket: every open session has a place in hello.layout; intents broadcast `layout` to every page; ack error 'That group is gone.'; a whole-layout `layout` frame from a page is ignored and logged `router.unknown t=layout`. router.test.ts:65-83 (file lines 216-234 of the printed range = test "layout").

Store [src/store.ts]
- F14: Defaults without a state file, no file written (writerModel 'haiku'). store.test.ts:11.
- F15: Partial file filled with defaults; layout 7 -> empty layout. store.test.ts:19.
- F16: Legacy migrations: `items` reviewed marks fold into `reviewed` and `items` is not written back (:29); per-folder `refresh` collapses to the last non-blank as `refreshCommand` and `refresh` is not written (:43); `settings.newSessionCwd` dropped (:55).
- F17: Corrupt file is moved aside as `state.json.bad-*`, defaults used. store.test.ts:63.
- F18: Atomic debounced write: first write at once on next tick, later change waits minIntervalMs, temp file left behind never, reload gives same state. store.test.ts:72 (fake clock).
- F19: flush writes at once. store.test.ts:96.
- F20: Failed write stays dirty, logged once (`store.writeFailed` code), retried until it works (`store.writeOk`), file mode 0600; close() with a failing last write arms nothing. store.test.ts:105.
- F21: Per-entry validation on load for models, rules, answers, plans, status, ended, endedFailed, written; wrong entries dropped. store.test.ts:131.
- F22: reviewed keeps the newest REVIEWED_MAX; ReviewedMarks.mark returns false if already marked, drops oldest past max. store.test.ts:160,166.

UI state [src/ui-state.ts, src/store.ts normalize]
- F23: patchUi merges top-level and per-session fields; null removes; unknown fields ignored; offsets rounded; bad mode/anchor dropped; theme only light/dark else null; ids not file names and sessions not `known` dropped. ui-state.test.ts:21 (file lines 197-233 printed).
- F24: ui survives restart through state.json; a damaged ui loads as `{sessions:{}}`; normalizeUi. ui-state.test.ts:59.
- F25: Draft images are files under `<dir>/drafts/<sid>/`, `<id>.png|.jpg`; no bytes in state.json; draftImage serves them (`draft:<id>`), 404 for unknown; patch without data keeps stored image; `n` (the [Image #n] tag) kept if valid; clearing the draft removes the folder and the session entry. ui-state.test.ts:71.
- F26: Draft image limits 5 MB each (DRAFT_IMAGE_MAX), 20 MB per session, toast text matches /over 5 MB/ and /20 MB/; only PNG and JPEG listed. ui-state.test.ts:96.
- F27: pruneUi drops data, draft files, and current/view if it was current; rekeyUi moves data, files, current; late patch with old id goes through `resolve`. ui-state.test.ts:113,127.
- F28: An emptied entry of the current session keeps current and view; persists across reload. ui-state.test.ts:142.
- F29: Over the socket: `ui` patch stored, comes back in hello.ui; null clears a field, rest stays. router.test.ts (test "ui").

Menu [src/menu.ts, src/sdk.ts toCommands/toModels/unescapeHtml]
- F30: Command rows: HTML-unescaped, one row per name with Claude Code's own (builtin) winning, `__` names and server-only (workflow-launch-exec) rows dropped. Model rows map to {value, resolved, name, description, effort[]}. menu.test.ts:36.
- F31: One idle query per folder fills the cache (no prompt, no model call, closed after read, cwd = folder); each page gets the `menu` frame once; hello carries Menus.all(). menu.test.ts:48.
- F32: Bundled harness plugin: idle probe loads it (`plugins:[{type:'local',path}]`); menu carries `aliases` {bare: 'harness:name'}; bare duplicate dropped; no plugin row, no alias. menu.test.ts:66.
- F33: A running process's supportedCommands/Models give the menu; commandsChanged pushes to pages; models stay. menu.test.ts:84.
- F34: Hung process times out (processTimeoutMs), logs `menu.processFailed {"error":"timeout"}`, idle probe fills it. menu.test.ts:99.
- F35: Failed probe backs off: retryMs, doubling per failure (1000, 2000...), no probe in a missing folder. menu.test.ts:114.
- F36: Hung idle query times out (timeoutMs) and is closed; stop() aborts it via abortController. menu.test.ts:143,153.
- F37: Model lists persist in cacheFile so hello names the model at once on next launch; commands do not; broken cache file ignored. menu.test.ts:166.
- F38: commandsChanged before any view keeps cached models; with no models known the first view probes once, keeps the process's commands. menu.test.ts:187.

Preview [src/preview.ts]
- F39: ansiToHtml: 24-bit/256/basic colours, bold, italic, reset, background skipped, HTML escaped, spans closed per line, neighbouring runs merged, other escapes dropped; light and dark palettes (themeOf: only 'dark' else 'light'). preview.test.ts:22-63.
- F40: planPreview: absolute path required ("not absolute"), missing ("no longer exists"); images, PDFs, folders, binaries (NUL in first 8 KB) -> `open`; text/scripts/html/Makefile -> `preview`; symlink judged by both names. preview.test.ts:65-97.
- F41: Caps: MAX_LINES 5000, MAX_BYTES 2097152; byte cut ends at last whole line. preview.test.ts:99.
- F42: bat optional: missing -> plain escaped text, lang 'Plain text'; bat args include --theme=GitHub|Coldark-Dark, --file-name, --paging=never, --line-range=:MAX_LINES when truncated; bat failure/timeouts fall back to plain. preview.test.ts:115-139.
- F43: previewFile: reply `preview` frame / open non-text / toast on error. preview.test.ts:141. Over socket: `preview` frame has path, lines, html; pdf gives `{t:'preview',path,opened:true}` and logs `preview.open`. router.test.ts (test "preview").

Server [src/server.ts]
- F44: Static page served from webRoot, 404 else; fonts with font/woff2, font/ttf; traversal refused (encoded, backslash, NUL); with `page` map (daemon's embedded files) serves only those, same types, `//` collapsed, never disk. server.test.ts:92-166 region (tests "serves the page", "fonts", "path traversal", "page files").
- F45: Strict CSP on every response: default-src/script-src 'self' (no unsafe), connect-src self + origin + ws://127.0.0.1:port, img-src self data: blob:, style-src self, style-src-elem self unsafe-inline (xterm), font-src self. server.test.ts "strict CSP".
- F46: index.html has no inline script/style/handler, no meta CSP, no remote host, loads `js/main.js` as a module; every font url in app.css is bundled with OFL.txt beside it, at least 5. server.test.ts "the real page", "every font".
- F47: Host must be 127.0.0.1:port (403 for localhost, evil); upgrade checks Host and Origin (no Origin = 403). server.test.ts.
- F48: /api/quit-check needs ?token=; returns quitCheck(). server.test.ts.
- F49: WebSocket: first frame must be auth with the right token else close 4001, no hello; after auth hello from onAuthed then each frame to onMessage; handler throw logged `ws.failed`, socket continues. server.test.ts.
- F50: Back-pressure: past sendSoft, `stream` text frames dropped but `stream clear` and other frames kept, log `ws.behind`; past sendHard the page is cut off, log `ws.slow`. server.test.ts "a page that doesn't read".
- F51: Unparseable HTTP gets 400 and log `http.clientError`; frames over MAX_PAYLOAD close with 1009 (also before auth). server.test.ts.
- F52: close(): pending sends delivered, then close 1001; later frames reach nothing. server.test.ts last test.

Router [src/router.ts, via real daemon]
- F53: `reviewed` stored once per agentId, unknown agent acked false, hello shows agent.review false, state.review 0, badge -1; hello has no `reviewed` field. router.test.ts (test "reviewed", R10.2).
- F54: `fileRead` for unknown session or file acks ok:true; `open` with reveal:true reveals in Finder. router.test.ts.
- F55: `open`: path -> how=open, folder -> how=reveal, http(s) url -> how=url, `file:` url -> toast 'Only http and https links open from Synopia.' (names the predecessor), relative path -> toast "the path is not absolute". router.test.ts:109 region.
- F56: Unknown `t` logged `router.unknown t=...`; frame without t or non-JSON logged `ws.badFrame`; socket stays open. router.test.ts.
- F57: Acks: one per action with `id`, to the sender only, `{t:'ack',id,ok,error?}`; none without id; errors "That session isn't open any more.", "That subagent isn't in an open session any more.", UNREADABLE (answer without requestId, log `router.invalid`). router.test.ts.
- F58: Router isolation: throwing handler acks FAILED and logs `router.failed` (error name only), next frame served (NFR-07); rejected async acks FAILED; stop() acks running action STOPPING at once and refuses later ones (no ack for `view`). router.test.ts (3 stand-in tests).
- F59: chooseFolder: acks, then the picking page gets that folder's `menu` frame. router.test.ts last test.

Protocol goldens [protocol-golden.test.ts]
- F60: Frames on the fixture tree equal the recorded files: hello, items (session, agent), session, pending (request, cleared), agents, hello.menu. Every received frame and every hello session passes `problem(SERVER, msg, true)` from web/js/protocol.js with no unnamed field. hello.v equals VERSION. protocol-golden.test.ts.

## What the golden files fix in the protocol
- G1: hello keys, in order: t, v (10), code (normalized `<code>`), sessions[], pending[], layout, menu, ui, update (false). hello.json:2-4, 549-567.
- G2: Session object keys (all in hello): id, title, name, now, cwd, prs[], state{status, since, detail, light, tone, word, mark, command, background, resting, stopped, needsYou, review, ready, driven}, ask, model, effort, mode, modes[], outbox[], bang, bangs[], gone, crons[], detached[], mem, files{ready,gone}, newFolder, reach, peer; hello adds agents[], background[], stream, held[]. A standalone `session` frame (session.json) lacks the four hello-only keys. hello.json:5-56; session.json.
- G3: Status vocabulary seen: status idle|waiting|busy; light/tone amber|red|green; word "Your turn"|"Needs you"|"Thinking"; mark stopped|pause|work; needsYou question|permission|plan|null; detail.phase model|reply. hello.json:15-23,70-79,127-135,.
- G4: modes list is [default, acceptEdits, plan, auto] plus bypassPermissions for some sessions. hello.json:33-39 vs 90-95.
- G5: cwd shortened to `~/...` for the home folder; `/tmp/fixture` unchanged; but `files.gone` carries absolute paths with the fixture home `/Users/fixture/...` (not shortened). hello.json:5-6, 47-53. Inconsistent shortening (see I2).
- G6: Agent entry keys: id, type, fork, description, toolUseId, model, depth, finished, running, review, stopped, waiting, [noReport], start, end, total, prompt. hello.json:313-.
- G7: background entry: toolUseId, taskId, kind shell|monitor, description, command, [timeout], persistent, start, status completed|failed|running, summary, end. hello.json:196-240.
- G8: pending entry {sid, request{id, kind question|permission|plan, since, toolName, toolUseId, agentId, input, cwd, description, title, decisionReason, defaultToNo, suppressAlwaysAllowRule, suggestions[], always}}. A standalone `pending` frame is {t:'pending', sid, request}. pending-request.json.
- G9: items frame: {t:'items', sid, agent, upsert[], total, reset}. Item kinds: you (text, images), claude (text), tool (name, verb, obj, state, toolUseId, input, [bg], out{text,lines,cut,at}), report (agent, text). Item ids: `<uuid>-<n>` or `<msgid>:<block>`. items-session.json, items-agent.json.
- G10: Menu cache shape: {"<cwd>": {commands[{name,description,hint}], models[{value,resolved,name,description,effort[]}]}}. In hello-menu.json the aliases field is absent (no plugin in this fixture); menu.test.ts:262 shows `aliases` when plugin present. hello-menu.json.
- G11: Shell goldens (one-line JSON): daemon.json {pid, procStart, port, token(64 hex), version, code, v:1}; daemon-handover.json adds `handover:{reason:'update', successor}`; ping {ok,pid,code,v:1}; badge {badge:n}; quit-check {running[], background[{sid,kind}], counts{monitor,subagent}, summary}. Note shell `v:1` (daemon file) differs from hello `v:10`.
- G12: Normalization applied before comparison: numbers under keys `statusAt`/`since` -> `<time>`; string under `code` -> `<code>`; temp claude dir -> `<claude>`. So golden compare does not pin clock values or the code hash. protocol-golden.test.ts:20-29.

## External facts and quirks
- X1: A Claude Code transcript-based session shows `files.gone` absolute paths; the fixture home is `/Users/fixture`. Source: golden. hello.json:47-53.
- X2: `ws` package: pausing `ws._socket` simulates a page that does not read; relies on the private `_socket` field. server.test.ts (back-pressure test). Source: test. Breaks if `ws` renames it.
- X3: Agent SDK `Query` idle probe: menu uses a query with no prompt that is closed once `supportedCommands()`/`supportedModels()` are read; options.abortController and options.plugins are used. menu.test.ts:48-60,66. Source: test (fake-query.ts stands in).
- X4: Command descriptions from the SDK are HTML-escaped (`&lt;`, `&amp;`, `&quot;`, `&#39;`); `__*` names are internal; `workflow-launch-exec` is server-launched only; a builtin and a user command can share a name. menu.test.ts:15-20,36. Source: test, from a live capture (unverified).
- X5: Node: `mock.timers` with apis ['setTimeout','Date'] is used on store tests; `import.meta.dirname` needs Node 20.11+. store.test.ts:72; server.test.ts.
- X6: bat (external CLI) supplies highlighted ANSI output; its output is already HTML-escaped partly (`&lt;y>`), so ansiToHtml double-escapes `&` (`&amp;lt;y&gt;`). preview.test.ts:130-132. Source: test (pinned as current behavior; unverified whether bat does this or whether it is a made-up input).
- X7: Browser CSP: xterm injects `<style>` elements, hence `style-src-elem 'unsafe-inline'`. server.test.ts CSP test. Source: test.

## Doc and code inconsistencies
- D1: protocol-golden.test.ts:1-6 header says it covers hello, items, session, pending, agents, menu; test also reads `pending-cleared`, which the header lists only as "a clear". Minor, true.
- D2: layout.test.ts:1-4 header says it also tests the router; the router test sits in layout.test.ts:166 and again with the real daemon in router.test.ts. Two places pin the same router intents (duplicate coverage).
- D3: router.test.ts header (lines 1-5) mentions "fixture tree under the scripted SDK"; matches code. No stale claim found.
- D4: protocol-golden.test.ts:5 names the env var `SYNOPIA_GOLDEN=update`; the project is Plumie (predecessor name). Code-side rename needed with the test.

## Assumptions to revalidate
- A1: Layout test expects the whole id set `[S1..S5]` from the fixture tree in router.test.ts "layout" test; adding a fixture session breaks it.
- A2: Goldens hold the fixture's model `claude-opus-4-1` and `v:10`; a protocol bump or fixture change fails hello.json (update with SYNOPIA_GOLDEN=update, read the diff). hello.json:3,27.
- A3: Timing-based waits: `sendThenHello` waits a fixed 200 ms (router.test.ts, helper `sendThenHello`); menu "view goes on" under 1000 ms; server tests poll 5 s. A loaded machine can flake the 200 ms wait.
- A4: server.test.ts back-pressure loops send up to 4000 x 16 KB frames and rely on sendSoft 64 KB / sendHard 1 MB options of startServer.
- A5: preview tests assume file mode bits work on tmpdir (0o755 vs 0o644) and that symlinks are allowed.
- A6: menu "no query in a missing folder" assumes the folder is checked with fs existence, not the SDK. menu.test.ts:140.
- A7: the real page (`app/web/index.html`, `css/app.css`, `fonts/`) is read by server.test.ts, so a web-layout change (path `../../web`) breaks the server tests.

## Bugs
- B1 [low]: layout.test.ts:166 test is titled "router:" but lives in layout.test.ts and uses `as unknown as RouterOptions` stand-ins; if Router adds a required option the cast hides it, so the test passes while production breaks. Scenario: Router starts to call `publisher.something` on construct -> TypeError only at call time.
- B2 [low]: router.test.ts "open" test uses `p.next('toast', (m) => m !== p.frames[at], 5000, at + 1)`: the predicate compares to a frame by identity and the start index at+1 assumes the first toast is at `at`. If an unrelated frame lands between, the test could match the wrong toast. Flake risk, no product bug.
- B3 [low]: server.test.ts after() calls `server.close()` without await (`after(() => server.close())` returns the promise, so node:test awaits it; ok). No bug. Listed to say it was checked.

## Dead code, leftovers, stale comments
- L1: layout.test.ts:128, menu.test.ts:34, preview.test.ts:12, server.test.ts:14, store.test.ts:8, ui-state.test.ts:15: temp-dir prefix `synopia-*` (predecessor name). Harmless.
- L2: router.test.ts:109: expected toast text 'Only http and https links open from Synopia.' Product string with the predecessor name. The source string (src/open.ts or router) must change with this test, unverified which file.
- L3: protocol-golden.test.ts:5,23 `SYNOPIA_GOLDEN` env var.
- L4: Other test files outside my list that mention Synopia in strings: agent-tools.test.ts (1,30,71,75,77,131,146,214,223), cli-terminals.test.ts (15,52,76,83,87,220,222,242,362: note text "Synopia took over this session at 12:04"), daemon.test.ts (16,312: log text "Synopia backend: uncaughtException"), publisher.test.ts (50,505,513,816,866), scripted-sdk.test.ts (31,59,89,263,301,302,340,356: `mcp__synopia__start_session`, server key 'synopia'), session.test.ts (29,415), assess.test.ts (92,181,193,226: `<synopia>` prompt tag, choice 'synopia'), chats.test.ts (1,21). Not audited further; listed for the rename sweep. Some are wire-visible (MCP server name `synopia`, tool name `mcp__synopia__*`, assess choice `'synopia'`, takeover note text, daemon log text).
- L5: Goldens contain no "Synopia" (grep of G/ and SG/ is empty).
- L6: ui-state.test.ts and router.test.ts both pin the `ui` patch (router over socket, ui-state unit): overlap, fine.

## Improvement areas
- I1: Fixed sleeps (router.test.ts `sendThenHello` 200 ms, ui/ router setTimeout 10 ms in stand-in tests, menu 5 ms, store `wait(80)`) can be replaced by waiting on the condition (as `logged`/`waitFor` already do).
- I2: hello.json `files.gone` keeps absolute `/Users/fixture/...` while `cwd` is shortened to `~`; one convention would be cleaner and the golden would stop carrying a home path. hello.json:47-53.
- I3: Two tests (layout.test.ts:166 and router.test.ts layout test) cover the same router-to-Layouts path; one could go once the module split is final.
- I4: server.test.ts reads the real `web/` tree; those two tests (page has no inline script, fonts bundled) are page checks, not server tests, and would fit the page-check suites.
- I5: The golden normalizer replaces `since`/`statusAt` and `code` only; any new clock field must be added there or the golden flakes.

## Interfaces
- Exposes: nothing at runtime. For a module split these are the exports each test needs to keep (path in src/):
  - layout.test.ts: store.ts `openStore`, type `OpenEntry`; layout.ts `Layouts` (ctor {store, entries(), publish}; methods sync, newGroup, renameGroup, move, rename), `cleanLayout`, `moveGroup`, `moveSession`, `newGroup`, `ownGroup`, `reconcile`, `renameGroup`, `renameId`, type `Layout`; router.ts `Router` (ctor options sessions{resolve, layout}, publisher{reply, toast}, log; `handle(client, frame)`), type `RouterOptions`; server.ts type `Client` (send, close, buffered).
  - menu.test.ts: menu.ts `Menus` (ctor {reply, clients, sdk, plugin?, cacheFile?, retryMs?, now?, timeoutMs?, processTimeoutMs?, log?}; methods viewed(client, key, dir, proc), all(), commandsChanged(key, cmds), stop()); sdk.ts `toCommands`, `toModels`, `unescapeHtml`; support/fake-query.ts `fakeQuery`.
  - preview.test.ts: preview.ts `ansiToHtml`, `planPreview`, `capText`, `looksText`, `color256`, `themeOf`, `findBat`, `parseLanguages`, `langOf`, `batArgs`, `render`, `previewFile`, `MAX_LINES`, `MAX_BYTES`, types `RunBat`, `PreviewReply`.
  - router.test.ts: daemon-harness.ts (`startDaemon`, `connectPage`, `waitFor`, `scripted`, `tmp`, `api`, type `Daemon`); router.ts `Router`, `FAILED`, `STOPPING`, `UNREADABLE`, `RouterOptions`; whole daemon over a socket with flags `--no-parent --dry-run` and the scripted SDK.
  - server.test.ts: server.ts `startServer` (options port, token, webRoot, page, onAuthed, onMessage, quitCheck, log, sendSoft, sendHard), `MAX_PAYLOAD`, types `Server` (port, origin, clients, close), `Client`.
  - store.test.ts: store.ts `openStore` (options minIntervalMs, log; returns state, changed, flush, close, path), `defaultState`, `ReviewedMarks`, `REVIEWED_MAX`.
  - ui-state.test.ts: store.ts `openStore`, `normalize`; ui-state.ts `patchUi` (options known, resolve, toast), `pruneUi`, `rekeyUi`, `draftImage`, `normalizeUi`, `DRAFT_IMAGE_MAX`.
  - protocol-golden.test.ts: web/js/protocol.js `SERVER`, `VERSION`, `problem`; daemon-harness `fixtureCopy`, `START_MS`.
- Consumes: the fixture tree and scripted SDK (`sdk-script.json` with `onSend`/`ask` steps), `ws`, `@anthropic-ai/claude-agent-sdk` types, `bat` binary (optional).
- Concurrency: node:test, files run in separate processes; router and protocol-golden start a real daemon child per file; others in-process. Speed/memory: none of the seven files measure memory or speed. Only time bounds: menu.test.ts:95 (`< 1000` ms, a hang guard, not a benchmark); fake clocks in store.test.ts:72 and menu.test.ts retry test; back-pressure byte limits in server.test.ts (buffered > 64 KB soft, > 1 MB hard), which pin a memory bound per slow page, not a measurement.

## Open questions for the user
- Q1: Rename the wire-visible "Synopia" strings (toast text, takeover note, MCP server `synopia`, assess choice `'synopia'`, `SYNOPIA_GOLDEN`) in the rearchitecture, or keep them for compatibility with live sessions and saved state? The assess choice is stored in state, so renaming needs a migration.
- Q2: Keep real-`web/` checks in server.test.ts, or move them to the page checks?
