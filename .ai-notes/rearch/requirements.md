# Functional requirements

Plumie, 2026-12-21, base 753aadc. Built from the 21 reports in `audit/`, STATE.md (author's goals and Decisions), AGENTS.md and code reads that settled conflicts. Every current behaviour is kept unless it is listed under Dropped.

Precedence used: the code's current working behaviour and the newest dated decision in `docs/plumie-requirements.md` (PR) win, then the `prototype/plumie` storyboards as decided, then `docs/functional-requirements.md` (FR), then `docs/requirements.md` (R), then older storyboards. Each conflict settled this way is listed under "Conflicts settled". Status words: `kept` (current behaviour), `kept (fix: <audit item>)` (the fixed behaviour of a confirmed bug), `kept (new)` (asked for by the author in this run), `open` (see Open questions).

## Platform: daemon, shell, lifecycle (PLAT)

- FR-PLAT-01: One detached Node daemon per state folder owns all sessions and state and outlives the app. An exclusive non-blocking lock on `backend.lock` enforces one per folder; the lock goes with the process. Exit codes: 0 ok, 1 crash, 2 bad args, 3 locked, 4 cannot listen; the shell waits for the other daemon's file on 3.
  Evidence: daemon-files.ts:15, :100-131; Backend.swift:180-183; audit/daemon-and-shell.md F1, F3; audit/backend-server.md F1
  Status: kept
- FR-PLAT-02: `daemon.json` `{pid, procStart, port, token, version, code, v, handover?}` is written atomically (tmp, 0600, chmod, rename), read strictly, and removed only by its own pid. The shell goldens pin daemon.json, the handover form, ping, badge and quit-check.
  Evidence: daemon-files.ts:27-57; app/shell/test/golden/*.json; audit/daemon-and-shell.md F2; audit/backend-server-tests.md G11
  Status: kept
- FR-PLAT-03: The shell finds a live daemon (pid runs, `LC_ALL=C TZ=UTC ps -o lstart` equals procStart, ping pid equals daemon.json pid) or spawns one detached (setsid, signals reset to default, stdout and stderr to daemon.log 0600) and waits up to 20 s.
  Evidence: Backend.swift:79-95, :145-187, :239-304; audit/daemon-and-shell.md F20, X2, X4
  Status: kept
- FR-PLAT-04: The shell polls `GET /api/badge` every 2 s with the host report (memory pressure, thermal state, front app). The Dock badge counts chats that need you (`--badge needs`). A handover waits 20 s for the successor; a second loss within 60 s shows the backend-down view with the last daemon.log line and a restart button.
  Evidence: Backend.swift:308-356; AppDelegate.swift:156-196; audit/daemon-and-shell.md F21, F28; audit/seams.md F8
  Status: kept
- FR-PLAT-05: The badge poll keeps running while a menu is tracked or the window resizes.
  Evidence: Backend.swift:310; audit/daemon-and-shell.md B8
  Status: kept (fix: audit/daemon-and-shell.md B8)
- FR-PLAT-06: Daemon flags `--claude-dir --state-dir --port --no-parent --sdk-script --idle-ms --exit-idle-ms --update-read-ms --successor-ms --dry-run --no-open --after --harness --badge`; an unknown flag or bad value exits 2; `--sdk-script` needs `--claude-dir`; the state folder is 0700; under `--no-parent` the first stdout line is `{port, token}`, otherwise the token goes only to daemon.json.
  Evidence: main.ts:52-114, :359-362; audit/backend-server.md F2-F5
  Status: kept
- FR-PLAT-07: The login environment is captured before anything spawns: `$SHELL -l -i -c` with a marker and NUL before `env -0`, 5 s limit with the process group killed, an allow-list merged (PATH login-first), a fallback that prepends Homebrew, asdf shims and node's folder. A successor skips it through `PLUMIE_LOGIN_ENV=1`.
  Evidence: login-env.ts:1-104; main.ts:136; audit/daemon-and-shell.md F13, X7
  Status: kept
- FR-PLAT-08: Idle exit after 30 min with no page connected and nothing running (not under `--no-parent`). `busy()` blocks idle exit and the update restart while a turn runs, work is owed, a run settles or a card waits.
  Evidence: daemon.ts:24-46, :380-386; main.ts:305-308; audit/daemon-and-shell.md F5; audit/backend-server.md F9
  Status: kept
- FR-PLAT-09: Self-update: the daemon hashes its code (SHA-256 over `src/**/*.ts`, package-lock.json and the page files, first 16 hex) every 10 s with a per-file stat cache; an update is pending after two equal new readings. It hands over to a successor (`--after <pid>`, IPC slot, waits 20 s for `loaded`; on failure it stays and toasts; an update aborts if work started meanwhile; daemon.json gets `handover`). "Restart Backend Now…" forces it. The page files are served from the snapshot taken at daemon start.
  Evidence: daemon.ts:72-210, :340-370; Menus.swift:17; README.md:30; audit/daemon-and-shell.md F6-F8; audit/docs-requirements.md D11
  Status: kept (conflict C3)
- FR-PLAT-10: Stop order: refuse frames, mark or remove daemon.json, stop modules, wait for the reaper (3 s grace), flush state.json, close the server, release the lock, exit 0. A crash writes the trace, ends every owned process tree synchronously, flushes state and exits 1.
  Evidence: daemon.ts:296-338; main.ts:363-383; audit/daemon-and-shell.md F9, F10
  Status: kept
- FR-PLAT-11: Stop always finishes: a socket that never closes or a hung listing cannot keep the daemon alive past the shell's 15 s SIGTERM window, so "Stop All Work" never leaves sessions running.
  Evidence: daemon.ts:333-335 (no timeout, verified); Backend.swift:106-110; audit/daemon-and-shell.md B1
  Status: kept (fix: audit/daemon-and-shell.md B1)
- FR-PLAT-12: "Stop All Work…" (⌥⌘Q) and "Restart Backend Now…" ask `/api/quit-check` first and show an alert when work runs, then `POST /api/stop` (SIGTERM after 15 s to the same process only) or `/api/restart`. Pressed while the shell is still starting a daemon, Stop All Work stops that daemon too. ⌘Q, a crash or SIGTERM of the app ends only the app, without a question; Claude goes on.
  Evidence: AppDelegate.swift:11-19, :58-105; Menus.swift:14-19; Backend.swift:99-123; audit/daemon-and-shell.md F22, F23, B4
  Status: kept (fix: audit/daemon-and-shell.md B4; conflict C2)
- FR-PLAT-13: A failed successor or daemon spawn leaks no file descriptor, logs its cause in `handover.failed`, and the shell keeps no per-spawn leftovers (`childExits`).
  Evidence: daemon.ts:184-188, :348-350; Backend.swift:63, :269; audit/daemon-and-shell.md B2, B5, B10
  Status: kept (fix: audit/daemon-and-shell.md B2, B5, B10)
- FR-PLAT-14: The shell is the one owner of the state folder's name and always passes `--state-dir`.
  Evidence: Backend.swift:72, :251; identity.ts:38; audit/daemon-and-shell.md A1, I7, Q5
  Status: kept (fix: audit/daemon-and-shell.md A1)
- FR-PLAT-15: One WKWebView on the daemon's origin loads `/?token=`. Navigation off the origin is cancelled and http(s) goes to the browser; new windows are refused. One script handler, `pickFolder`, shows an NSOpenPanel sheet for backend-origin frames only. A browser without the shell uses the dev fallback `<state>/pick-folder`.
  Evidence: WebView.swift:94-124, :156-172; folder-pick.js:10-20; main.ts:318-322; audit/daemon-and-shell.md F24; audit/web-app.md X5
  Status: kept
- FR-PLAT-16: The shell injects page chrome at document start and live: `html.in-app`, `html.fullscreen`, `--titlebar`, `window.PLUMIE_CLOCK24`, optional `window.PLUMIE_CHATS_DIR`. An integrated title bar has a native drag strip over the sidebar's 270 px; a double-click follows the system setting.
  Evidence: WebView.swift:81-91; TitleBar.swift; app.css:45, :1049-1060; audit/daemon-and-shell.md F25, F27
  Status: kept
- FR-PLAT-17: Safari-style page zoom, 12 steps from 50% to 300%, saved in UserDefaults `pageZoom`; the drag strip widens by the zoom (P9.8, decision 32).
  Evidence: WebView.swift:34-70; AppDelegate.swift:75-98; audit/daemon-and-shell.md F26
  Status: kept
- FR-PLAT-18: Dev and check hooks: `PLUMIE_SNAPSHOT`, `PLUMIE_DEBUG_DRAG`, `PLUMIE_STATE_DIR`, `PLUMIE_SDK_SCRIPT`, `PLUMIE_EXIT_IDLE_MS`, `PLUMIE_CHATS_DIR`; SIGUSR2 logs rss, heap, external and arrayBuffers.
  Evidence: WebView.swift:121; Backend.swift:66-72, :250-258; daemon.ts:311-316; audit/daemon-and-shell.md F11, F29
  Status: kept
- FR-PLAT-19: Logs: daemon.log rotates by copytruncate at 5 MB (checked at ready and every 60 s); the backend log writes one sanitised line per event, never throws, and names errors only.
  Evidence: daemon-files.ts:156-166; log.ts; audit/daemon-and-shell.md F4, F19
  Status: kept
- FR-PLAT-20: Opening things goes through `/usr/bin/open` by execFile only: absolute existing paths, http and https URLs only, an extension allow-list opens documents, everything else is revealed with `-R`. A folder that is a bundle (`Thing.app`) is revealed, never launched.
  Evidence: open.ts:12-89, :58; audit/daemon-and-shell.md F15, B3
  Status: kept (fix: audit/daemon-and-shell.md B3)

## Wire: server, protocol, router, fan-out (WIRE)

- FR-WIRE-01: The server binds 127.0.0.1 only, checks Host on every HTTP request and Host, Origin and path on the WebSocket upgrade. The first frame must be `auth` with the token within 10 s (timing-safe compare); a wrong token closes with 4001 and no hello.
  Evidence: server.ts:99-104, :168, :232-293; audit/backend-server.md F10; audit/backend-server-tests.md F47, F49
  Status: kept
- FR-WIRE-02: HTTP API with the token in the query: `GET /api/ping`, `/api/badge`, `/api/quit-check`, `POST /api/stop`, `/api/restart`, `GET /api/image` (refs `draft:`, `file:`, `queued:`, else a transcript image; `thumb=1`). Images answer `200 private, max-age=3600, nosniff`, 403 without a token, 415 for svg.
  Evidence: server.ts:176-211; main.ts:346-352; audit/backend-server.md F11, F29; audit/page-suites-1.md F21
  Status: kept
- FR-WIRE-03: Static page files come from the daemon's start-time snapshot (or disk under `--no-parent`); traversal, encoded slashes, NUL, backslash and out-of-root symlinks are refused; GET and HEAD only. Every response carries a strict CSP built from the server's origin (`style-src-elem 'unsafe-inline'` only for xterm); index.html has no inline script, style or handler; fonts are bundled; nothing loads from another host.
  Evidence: server.ts:81-139, :215-227; audit/backend-server-tests.md F44-F46; audit/page-suites-1.md F10
  Status: kept
- FR-WIRE-04: Back-pressure per page: past 1 MB buffered, `stream` previews are dropped (a `stream` clear is kept); past 64 MB the socket is terminated and the page reconnects to a fresh hello. Inbound frames over 32 MB close with 1009; unparseable HTTP gets 400.
  Evidence: server.ts:18-21, :230, :251-263; audit/seams.md F5, D7
  Status: kept
- FR-WIRE-05: Protocol schema `PAGE`, `SERVER`, `ACTIONS`, `VERSION` (10 today, bumped on an incompatible change) and `problem()` (strict mode in tests). A page meeting a newer daemon reloads once per version (`plumie.reloadedFor`); an older or missing one shows "Updating…" and retries.
  Evidence: protocol.js:8-243; connection.js:68-100; audit/backend-server.md F28; audit/web-app.md F3
  Status: kept
- FR-WIRE-06: The router validates each frame against `PAGE` and dispatches it. Every action with an `id` gets exactly one `ack` to the sender. A throwing handler is logged by error name only and acked `FAILED`; after stop every action is acked `STOPPING`; an unknown `t` logs `router.unknown`, a frame without `t` or bad JSON logs `ws.badFrame`; the socket stays open.
  Evidence: router.ts:98-158; audit/backend-server.md F15, F16; audit/backend-server-tests.md F56-F58
  Status: kept
- FR-WIRE-07: The ack carries the action's result (the session id a new chat, an opened chat, a continued chat or a wake made), so the page selects the chat it asked for and never one that Claude's `start_session` or another page made meanwhile.
  Evidence: router.ts:142-144 (verified: only ok and error go out); sessions.ts:300-308, :405; main.js:66-67; audit/seams.md B1, I9
  Status: kept (fix: audit/seams.md B1)
- FR-WIRE-08: A non-action request that fails (Open folder or Connections on a chat closed meanwhile) gets a reply the page shows; no panel stays on "reading".
  Evidence: router.ts:99, :230-240; audit/seams.md B2
  Status: kept (fix: audit/seams.md B2)
- FR-WIRE-09: Array and object fields of a page frame (`images`, `draft.images`, `paths`, `ui.patch`) are checked in one place, the schema or one parser per field.
  Evidence: router.ts:215, :250, :268; audit/seams.md B5
  Status: kept (fix: audit/seams.md B5)
- FR-WIRE-10: The page keeps one WebSocket to `/ws`, authenticates with `?token`, schema-checks every server frame and drops a bad one with a console warning; it reconnects with backoff from 0.5 s doubling to 8 s, shows "Reconnecting…" only after a first open, and does not retry after 4001.
  Evidence: connection.js:62-128; main.js:224; audit/web-app.md F1, F2
  Status: kept
- FR-WIRE-11: Page actions carry an id `aN` and wait for the ack; while down they are refused with a toast; a connection lost before the ack toasts and calls `done(false)`; `quiet` suppresses toasts. An action with no ack after 15 s counts as failed in the same way, so no list, card or check waits for ever.
  Evidence: connection.js:44-60 (verified: no timeout); audit/web-app.md F4, B2, I14
  Status: kept (fix: audit/web-app.md B2)
- FR-WIRE-12: Backend fan-out: `session`, `agents`, `background`, `pending`, `removed` go to every page; `items` and `stream` only to pages viewing that conversation; `restore` and `toast` to the page that acted. One flush per change batch sends `session` (only when its meta changed), `agents`, `background`, then `items`; a change during a flush re-queues the session.
  Evidence: publisher.ts:1-9, :175-218, :584-652; audit/backend-status.md F16-F18; audit/seams.md F3
  Status: kept
- FR-WIRE-13: A failure while flushing one session neither loses that session's batch nor delays other sessions' frames until an unrelated change.
  Evidence: publisher.ts:584-597, :613 (verified); audit/backend-status.md B1
  Status: kept (fix: audit/backend-status.md B1)
- FR-WIRE-14: View window: a `view` reset carries the last 160 items, or everything from the page's `from` item; `earlier` returns 160 items before an id; upserts go only to items at or after the subscription's `from`; a page has one subscription at a time.
  Evidence: publisher.ts:331-357, :814-828; audit/backend-status.md F19; audit/seams.md F4
  Status: kept
- FR-WIRE-15: Output views (shell, monitor, `!` run, terminal): a reset, then appends from the file size or the event index; reads are serialised per page; a 1 s timer runs only while a page shows one.
  Evidence: publisher.ts:400-533; audit/backend-status.md F20
  Status: kept
- FR-WIRE-16: A 60 s recheck flushes sessions so a quiet turn expires; `toolProgress` records a running tool's start once.
  Evidence: publisher.ts:34, :158-162, :303-313; audit/backend-status.md F21, F22
  Status: kept
- FR-WIRE-17: Protocol goldens pin hello (key order `t, v, code, sessions, pending, layout, menu, ui, update`), items, session, pending, agents and the menu; every frame passes strict `problem(SERVER)`. Clock and code-hash fields are normalised before the compare.
  Evidence: protocol-golden.test.ts; test/golden/*.json; audit/backend-server-tests.md F60, G1-G12
  Status: kept

## State file (STORE)

- FR-STORE-01: state.json is loaded once and normalised field by field (wrong shapes dropped), kept in memory, written atomically (tmp, chmod 0600, rename) at most once per second; a failed write stays dirty, is logged once and retried; a corrupt file moves aside as `state.json.bad-<ts>`; with no file the defaults are used and nothing is written.
  Evidence: store.ts:160-298; audit/backend-server.md F23; audit/backend-server-tests.md F14-F22
  Status: kept
- FR-STORE-02: Caps: reviewed marks 4000 (newest kept), answers 2000, plans 100.
  Evidence: store.ts:39-43, :179-188; audit/backend-server.md F24
  Status: kept
- FR-STORE-03: Any state.json an earlier Plumie build wrote loads without losing user data (today's migrations: `items` reviewed marks folded into `reviewed`, `settings.newSessionCwd` dropped).
  Evidence: store.ts:116-125, :180-194; audit/backend-server-tests.md F16; audit/backend-server.md L2, L3
  Status: kept
- FR-STORE-04: Per-session entries of closed chats (`written`, `status`, `models`, `ended`, `endedFailed`, `rules`) and titles seeded for placeholders are bounded, so state.json does not grow with every chat ever opened, while a recently closed chat still reopens with its title and model.
  Evidence: store.ts:54-86; sessions.ts:410-422 (verified: only placeholder `written` and `peers` are deleted); sessions.ts:249; audit/backend-server.md B1; audit/backend-session.md B8, P12
  Bound: the newest 500 closed chats keep their entries (author, 2026-12-21, Q3).
  Status: kept (new; decided Q3)
- FR-STORE-05: One owner per piece of state: `written`, `peers`, `cwd`, `status` and `ui` each have one writer module; other modules ask it.
  Evidence: AGENTS.md ("Keep one owner per piece of state"); audit/seams.md I4; audit/backend-session.md "Shared state written"
  Status: kept (fix: audit/seams.md I4)

## UI state and restore (UI)

- FR-UI-01: The page's UI state (current, view, theme, added folders, Past chats search, folder list, preview, viewer, and per chat scroll, earlier pages, folds, open steps, draft, cards) goes as `ui {patch}` 300 ms after the last change (2 s cap) and at once on hidden or pagehide. The backend stores it in state.json `ui`, returns it in hello, never broadcasts it; the last page to write wins; a reconnect resends all. Limits: draft text 1 MB, card blob 64 KB, lists 2000, folders 100, viewer sources 100; unknown sessions and ids that are not file names are dropped; theme is light, dark or null.
  Evidence: ui-state.js:1-12, :462-537; ui-state.ts:12-17, :164-273; audit/web-app.md F9; audit/backend-server.md F25; audit/backend-server-tests.md F23-F29
  Status: kept
- FR-UI-02: After a page reload and after a backend restart the same UI returns: the current chat, its view (a helper's view, a file preview with its find query and scroll), the scroll anchor (block key plus pixel offset, or bottom; a gone anchor falls back to bottom), open folds and steps, the draft with cursor and pasted image, a half-answered card including the "Something else…" text, the Open chat search, focus in the box. A reconnect keeps the log's blocks until the view's reset. Restore retries earlier pages up to 20 times, jumps up to 50 pages, gives up after 5 s.
  Evidence: ui-state.js:126-141, :355-419; audit/page-suites-2b.md F15-F21; audit/web-app.md F10
  Status: kept
- FR-UI-03: Pasted draft images are files under `<state>/drafts/<sid>/` (PNG or JPEG, 5 MB each, 20 MB per chat), never bytes in state.json; pruned on close and at start, re-keyed when the chat's id changes, deleted when the draft is sent.
  Evidence: ui-state.ts:3-5, :278-285; audit/backend-server-tests.md F25-F27; audit/page-suites-2b.md F18
  Status: kept
- FR-UI-04: "What you saw": an item is seen after 1 s with its first line on screen while the window is focused. Coming back, a 1px link-blue "New since hh:mm" line sits between the last seen and the first unseen item, takes no space, stays until you leave the view; your own messages are never new; a view you are not looking at never scrolls; at the bottom the view follows; a hidden window moves nothing; it survives a reload; a shell view (a terminal) has no line.
  Evidence: ui-state.js:216-343; audit/page-suites-2b.md F31-F38; audit/design-history-2.md F3
  Status: kept
- FR-UI-05: Window trim: a log with more than 320 items, at its end for 1.5 s, asks for the last 160 again.
  Evidence: ui-state.js:199-214; audit/web-app.md F12
  Status: kept
- FR-UI-06: Page state kept per chat (Connections panel, rename and group fields, folder list, take-back wait, trouble lines, path checks) follows a new chat's id change and is dropped when the chat closes.
  Evidence: main.js:167-173; ui-state.js:509, :524-529; path-links.js:24, :45-48; audit/web-app.md B3, B4; audit/web-log.md B2
  Status: kept (fix: audit/web-app.md B3, B4; audit/web-log.md B2)
- FR-UI-07: A draft image whose read failed can still be sent or removed; no endless "still being read" toast.
  Evidence: ui-state.js:73; composer.js:385; audit/web-app.md B9
  Status: kept (fix: audit/web-app.md B9)
- FR-UI-08: `#<id prefix>` selects a chat on the first hello; `?agent=` and `?open=` are test hooks.
  Evidence: state.js:113-116; main.js:179-188; connection.js:17; audit/web-app.md F33, F34
  Status: kept

## Chats (SES)

- FR-SES-01: A chat is a state machine over at most one SDK process (idle, starting, running, ending, yielded, taking over). Every message goes through one input; while starting or ending, messages wait for the next process.
  Evidence: session.ts:1-10, :96, :201-273, :427-451; audit/backend-session.md F1, F2
  Status: kept
- FR-SES-02: New chat (sidebar foot, ⌘N) makes one empty chat with no folder and no row. The folder list sits over the box with nothing picked; the box reads "Select a folder to start" and sends nothing until a pick; there is no Cancel (Close chat cancels). The list stays over a switch, ⌘N and a reload. "Add a folder…" uses the Mac's picker; "Make a new folder" makes a dated folder "YYYY-MM-DD HH.MM" (up to 99 a minute, never renamed) in the chats folder (`~/Plumie`, or `PLUMIE_CHATS_DIR`) with the first message. Added folders: at most 100, kept in UI state; one gone-check per opening. The app never scans the disk: one readdir or one stat per row on screen.
  Evidence: folder-list.js; folders.ts:59-85; session.ts:784-803; sessions.ts:258-309; audit/page-suites-1.md F6; PR decisions 5, 46, 47, 57
  Status: kept (conflict C7)
- FR-SES-03: A new chat starts in Auto when the user's settings allow it, else no mode is passed (decision 58). "Change mode…" lists Ask each time, Accept edits, Plan first, Auto, and "Skip all permission checks" marked Risky, with the current one marked; a pick sends `setMode`; approving a plan returns to the mode before it (default Auto). Mode settings are read per folder.
  Evidence: identity.ts:45; sdk.ts:501-503, :714-727; mode-list.js:13-20; audit/page-suites-2a.md F38-F39; audit/backend-sdk.md F10, F15
  Status: kept (conflict C12)
- FR-SES-04: "Change model…" lists the models with a thinking level row under the selected one; ←/→ change level; a pick sends `setModel {model, effort}`, stored per chat in state.json `models`; the menu item shows "<model>, <level>". The keyboard moves only through rows that are drawn.
  Evidence: model-list.js:21, :34, :70, :104-107; audit/page-suites-2a.md F35; audit/web-app.md B5; PR decision 31
  Status: kept (fix: audit/web-app.md B5; conflict C11)
- FR-SES-05: Rename (menu "Rename…" or `/rename name`) applies at once in header and sidebar, also mid-turn, with no band and no queue entry, and is never sent to Claude (decision 49). A chat before its first message keeps the title for its first process; later ones append a custom-title through the SDK. Refused while a terminal holds the chat. The log shows "Retitled" lines (FR-LOG-13).
  Evidence: session.ts:690-717; audit/page-suites-2b.md F69-F70; audit/backend-session.md F10, X5
  Status: kept (conflict C13)
- FR-SES-06: Titles and the Now line come from the writer: after a turn, the end of background work or a card change (20 s debounce), and once at open for a chat with no stored text; one call at a time, 2 min spacing per chat, paused only under forced memory pressure. The reply gives title (60), Now (90), `waiting`; history keeps 50 titles; the prompt is capped at 12,000 characters and every tag form in quoted text is neutralised. The call is a one-shot with no tools, no MCP, hooks disabled, no persistence.
  Evidence: writer.ts:67-312; sdk.ts:732-772; audit/backend-session.md F26, F27, B9; FR-RES-04 (2026-12-14)
  Status: kept (fix: audit/backend-session.md B9; conflict C16)
- FR-SES-07: Close chat (header button, ⌘W): when closing would stop work, the first press turns the button into a red "Confirm?" of the same width with a note naming what stops ("Stops Claude's turn, 2 helpers and 1 command.", "Cancels 1 scheduled task."); Esc, a click elsewhere, focus leaving, a switch or 4 s put it back; the second press closes; no dialog. An idle, undriven or new chat closes at once; a new chat leaves nothing in state, folder or transcript. A closed chat keeps a hidden place in its group; reopening it from Open chat puts it back there. Session rules go at close.
  Evidence: chat-head.js:118-150; sessions.ts:410-430; audit/page-suites-1.md F7; PR decision 36
  Status: kept
- FR-SES-08: Open chat (sidebar foot): search over all past sessions with the shared fuzzy matcher, id prefix of 8+ characters and id forms, path, 7 characters as a word; top 50 with totals; 120 ms debounce; one gone-check per row on screen; opens a past chat or switches to the open one.
  Evidence: sessions.ts:325-349; past-chats.js; audit/backend-session.md F24; audit/page-suites-1.md F6; PR decisions 29, 40, 43
  Status: kept
- FR-SES-09: Folders: a missing folder shows a gone line, "moved or deleted" in the header, hides Open folder, and refuses sends; "Continue in another folder" forks there ("Continued in <name>"). "Change folder…" and `/cd [path]` change a new chat's folder, and after the first message end the idle process and fork into the new folder (resume plus forkSession, new id). Refused while Claude or your `!` command works, while a terminal holds the chat, and while it starts or stops.
  Evidence: session.ts:724-770; session.ts:755 (verified: `this.bang?.running` is always undefined; Bang has `run.running`, bang.ts:40, :77); audit/backend-session.md F8, F9, B2; PR decision 61
  Status: kept (fix: audit/backend-session.md B2)
- FR-SES-10: Peer chats and Wake: a chat other chats talked to is kept in state.json `peers`; it keeps its process (idle end only under forced pressure, after 2 min); after a handover peers restart one at a time, 5 s apart. An asleep peer shows "Other chats can't reach this one until you send here or Wake it." and Wake in the menu and the Actions list; Wake starts Claude with no message. A new chat that became a peer stays one after a restart.
  Evidence: session.ts:52-58, :321-356; sessions.ts:84-86, :125-157, :558-572; audit/page-suites-2b.md F80-F83; audit/backend-session.md F14, B5; PR decision 54
  Status: kept (fix: audit/backend-session.md B5)
- FR-SES-11: Terminal take-over: a Claude Code terminal on the chat makes it read-only (yielded) with a line; Enter in the box waits for the take-back, any edit or Esc cancels; the take-back ends the terminal's CLI once it is idle (SIGTERM, SIGINT after 5 s, give up at 10 s, never SIGKILL), writes "Plumie took over this session at hh:mm" to its tty and waits for a stable transcript (500 ms, cap 5 s). A yield also drops a pending folder move or wake. While held, Connections and Change folder are refused with a note.
  Evidence: session.ts:1329-1471, :921-923 (verified: yieldTo leaves moveNext and wakeNext set); cli-terminals.ts:374-414; composer.js:586-619; audit/backend-session.md F15, B3; audit/page-suites-2a.md F26
  Status: kept (fix: audit/backend-session.md B3)
- FR-SES-12: Process start: terminal recheck then an async confirm that cannot leave the chat stuck in starting; harness plugin and append per start; model and mode; session rules as allowedTools; a fresh id for a new chat or fork. Exit: a failure toast with the stderr tail, the stored end time, queued messages start the next process, a pending move or wake runs. A closed or stopped chat never starts a process, and stop ends its `!` runs, cards, held and queued messages in one teardown.
  Evidence: session.ts:784-937, :1642-1656 (verified: no `closed` check in start, stop keeps `this.bang`); audit/backend-session.md F11, F12, A1, B1, B11
  Status: kept (fix: audit/backend-session.md B1, B11, A1)
- FR-SES-13: Idle end of a chat's process: 30 min in view, 10 min away, 2 min under pressure; scheduled tasks, work, waiting and settling hold it.
  Evidence: session.ts:39-51, :1042-1094; audit/backend-session.md F13, X17
  Status: kept
- FR-SES-14: Id changes (init of a new chat or fork, `conversation_reset`) follow through aliases; one synchronous rekey moves the record across store, layout, UI state, transcript reading and publisher; finished "For review:" helpers carry over on `/clear`. A reset to the chat's own id raises no toast.
  Evidence: sessions.ts:184-188, :545-583; session.ts:959, :987-989; transcripts.ts:132-153; audit/backend-session.md B4; audit/seams.md F7
  Status: kept (fix: audit/backend-session.md B4)
- FR-SES-15: The chat header: title (wraps, never "…"), Now line, "Works in <folder>" with Open folder, quiet memory ("Memory 2.9 GB."), and a split button "Close chat" plus an arrow ("More for this chat"). The menu holds Find ⌘F, Rename…, Move to group…, Change folder…, Change model…, Change mode…, Connections, Wake (when asleep), Copy session ID; before the first message only Change folder…, Change model…, Change mode…, Connections and a greyed Copy session ID. ↓/↑ open it, Home/End move, Tab, Esc or a click elsewhere close it, Esc does not stop Claude, a letter closes it and goes into the box. A helper's or command's view has only Find and a crumb "‹ <chat title>" back.
  Evidence: chat-head.js:40, :87; audit/page-suites-1.md F6; audit/page-suites-2a.md F75; PR decisions 28, 31, 44, 53, 59, 61
  Status: kept (conflicts C11, C18, C23)
- FR-SES-16: Copy session ID copies the bare id with a toast; greyed before the first message (decision 59).
  Evidence: chat-head.js:87; audit/page-suites-1.md F6
  Status: kept
- FR-SES-17: Sessions keep no per-id leftovers for the daemon's life: id waits of the agent tool, recent search rows and aliases are pruned.
  Evidence: sessions.ts:101-102, :347, :494-501, :554; audit/backend-session.md B7, P3
  Status: kept (fix: audit/backend-session.md B7)

## Message box (BOX)

- FR-BOX-01: The box always takes typing; Enter sends, Shift+Enter starts a line; placeholder "Ask Claude…", or "N waiting for Claude's next step". The row: Actions on the left; Send to background, Stop, Send (Run in bash mode) on the right; Send greyed while empty. Letters typed with nothing focused go into the box.
  Evidence: composer.js:252-348, :312; audit/web-app.md F14, F16; audit/page-suites-2a.md F61; audit/page-suites-1.md F22
  Status: kept (P3.1 "Attach" is Q1)
- FR-BOX-02: Actions list: `/` typed first opens it above the box (the box keeps the `/`), the Actions button opens it unfiltered. Groups "This chat" (Rename…, Move to group…, Change folder…, Change model…, Change mode…, Connections, Copy session ID, Find ⌘F, Close chat ⌘W, Wake) then "From your Claude" (`/name` with a one-line description). Prefix-first fuzzy filter, arrows, Tab, Enter, click, Esc (keeps the slash), "No matching action"; a pick goes before the draft's words; `/` mid-text opens nothing. Hidden: `__` names, `workflow-launch-exec`, bare copies of bundled skills (their bare names are rewritten to the `harness:` alias).
  Evidence: composer.js:28-170; sdk.ts:534-629; audit/page-suites-2a.md F32-F37; PR decisions 39, 61
  Status: kept (conflict C10)
- FR-BOX-03: Commands the page runs itself: `/model`, `/mcp` (opens Connections, never sent), `/cd [path]`, `/rename name`, `/rules`, `/close`, `/wake`. A command not in the menu toasts "/x works only in a terminal" and keeps the text; a path that starts with `/` is sent as a message.
  Evidence: composer.js:64-79, :409-419; audit/page-suites-2a.md F20-F21, F37; audit/page-suites-2b.md F83
  Status: kept
- FR-BOX-04: Attachments by paste or drop: images get `[Image #n]` tags (numbers never reused), PNG or JPEG, 5 MB each, the total cap of protocol.js; a round ✕ shows on hover or focus and always on a no-hover device (decision 48); Backspace, Delete or Enter remove and move focus; untagged images show dim and dashed; attachments survive a reload; a send carries only tagged images in tag order; a refused send returns text and images; an unreadable image shows its reason in red. Two images with the same tag number are both sent or the second is reported, never dropped silently.
  Evidence: composer.js:172-244, :378-434, :492-499; sdk.ts:776-826, :818; audit/page-suites-1.md F21; audit/backend-sdk.md F17, B7, B8
  Status: kept (fix: audit/backend-sdk.md B7, B8)
- FR-BOX-05: Bash mode: `!` typed first turns the mark pink, changes the placeholder and Send to Run; Backspace or Esc leave; not offered for chats Plumie does not drive. The command runs as `$SHELL -c` in the chat's folder in a pty (TERM xterm-256color, PAGER and GIT_PAGER cat, stderr apart), shows a band and a run row (last 3 lines and a state line); a card comes after 3 s, or at once when it waits for input; a plain click opens its shell view. Waiting for input is quiet, never "needs you"; a run you typed into goes to Claude as one note line with no turn; otherwise its end starts Claude's turn with command and output, queued when a turn runs. Stop ends its tree; Send to background frees the box; the last 10 runs stay for the panel (decisions 25, 56).
  Evidence: bang.ts:21-178; pty.ts:44-228; session.ts:542-661; runs.ts:9-14; audit/backend-processes.md F1-F9; audit/page-suites-1.md F4
  Status: kept
- FR-BOX-06: A `!` run's text for Claude is capped at 30,000 code points counted on the plain text only, so escapes and progress bars never cut a short output; each output chunk costs work in proportion to the chunk, not the whole run; literal "^D" text survives; the page receives the run's terminal output in bounded frames.
  Evidence: bang.ts:138-156 (verified: plainText over the whole raw buffer per chunk); pty.ts:149; terms.ts:39-50; audit/backend-processes.md B1-B4
  Status: kept (fix: audit/backend-processes.md B1, B2, B3, B4)
- FR-BOX-07: Queue: messages sent during a turn show as bands under the live line at half strength with a still clock, same shape as a sent band; while a card waits they are held. The queue is the transcript's end and scrolls with it. A landed message swaps place with the live line and nothing else moves. The third queued message plus Esc returns its text to the box. A message sent while idle shows at once with a smooth scroll to the end (a jump under reduced motion) and stays put when scrolled up. A queued image thumbnail opens the viewer. Unlanded entries drop 5 s after the turn stops, measured on one clock; giving back restores the right message when two are equal.
  Evidence: session.ts:409-424, :469-494, :513, :1535-1586 (mixed clocks at :1581); audit/page-suites-2a.md F58-F69; audit/backend-session.md F3, F4, B6, B10
  Status: kept (fix: audit/backend-session.md B6, B10)
- FR-BOX-08: Send now: one button alone on the latest queued band (absolutely placed, 16 px from the right, may overlap the last line, tooltip "Send the waiting messages now; Claude reads them next", no words), absent with nothing queued, while a card waits, and for chats Plumie does not drive; it slides with a layout tween. One click sends `sendNow` with the draft. Routes: send; `priority:'now'` only with nothing queued; background (a foreground Bash moves via backgroundTasks, waiting up to 8 s for task_started); interrupt (the queue stays; the live line stays struck through, "set aside for your messages").
  Evidence: session.ts:99-124, :1280-1319; transcript.js:511-549; audit/page-suites-2b.md F39-F46; PR P3.5 (2026-12-10), decision 34
  Status: kept (conflict C9)
- FR-BOX-09: Stop sits beside Send while Claude works; Esc closes the nearest open thing first (a list, then find) and only then stops Claude, with no question. The interrupt cancels queued messages only when the CLI lists `interrupt_cancel_queued_v1`, else a toast says they will still run; cancelled messages return to the box.
  Evidence: keys.js:76; session.ts:1113-1137; sdk.ts:327-341; audit/page-suites-1.md F22; audit/backend-session.md X7
  Status: kept
- FR-BOX-10: "Send to background" shows for a foreground Bash or Agent step whose task is known, sends `background`, asks nothing, keeps focus and draft, moves nothing; hidden when the turn ends or nothing runs in the foreground.
  Evidence: composer.js:252-348; audit/page-suites-1.md F3
  Status: kept

## Chat log (LOG)

- FR-LOG-01: The log is a list of keyed blocks `[key, html]`; a render patches the DOM by key and replaces a block only when its signature (HTML with ticking spans blanked) changed; open details and diffs carry over. One module owns the block-key vocabulary and its parsers (anchors, find, seen line).
  Evidence: transcript.js:353-461, :747-767, :909-939; format.js:50; audit/web-log.md F1; audit/seams.md "transcript.js" split map
  Status: kept
- FR-LOG-02: A turn reads: your prompt band (blue 2.5px edge), a setting command band (violet), a bash band (pink), Claude's text, folded step runs on one line ("Ran 2 commands, read 1 file, …", ellipsis inside, `)` in view; equal height and pitch for every count), helper waves, Files changed, "Worked for X, done hh:mm".
  Evidence: transcript.js:153-342; app.css:182-209; audit/page-suites-2b.md F53-F59, F63; audit/web-log.md F2
  Status: kept
- FR-LOG-03: A step expands in place to its command and the first 20 lines (4 KB) of its result; "Show all N lines" fetches `toolOutput`; Edit, MultiEdit and Write show a diff cut at 20 lines; a failed edit shows its error and no diff; a helper's edits have no line numbers; a connection's steps count by the connection's name.
  Evidence: transcript.js:64-202; audit/page-suites-1.md F16; audit/page-suites-2b.md F57; audit/web-log.md F3, F28
  Status: kept
- FR-LOG-04: Files Claude made: one block per reply, heading "N files: <kinds>", folded by default "(click to expand)" (decision 38). A line has a guide, the name as a link, "in <folder>" outside the chat's folder, "new" or "+N −M" that toggles the diff in place (20 lines, "Show all N lines"), and the loupe "Show in Finder" always drawn. A gone file is grey with a dashed square, "Moved or deleted", no link. Files with no net change drop out. The name opens by kind (page and document to the Mac's app, text to the preview). The list is checked each time the chat shows; protected folders are never stat'ed unless the chat works there.
  Evidence: made-files.js:12-87; made-files.ts:26-87; transcript.js:261-316; audit/page-suites-2a.md F1-F12; PR P5.2-P5.7, decisions 4, 33, 38
  Status: kept (conflict C14)
- FR-LOG-05a (new, author 2026-12-21: "I just want to view highlighted files"): the preview highlights code in the backend with the `highlight.js` npm package, with GitHub (light) and GitHub Dark (dark) colours, on every machine with nothing to install; bat is no longer used (Phase 25b). Until Phase 25b, FR-LOG-05's bat wording holds.
- FR-LOG-05: File preview: read-only, highlighted (by bat until Phase 25b, then per FR-LOG-05a), at most 5000 lines or 2 MB, plain escaped text when no highlighter knows the language; line numbers, gutter marks for changed lines, opens at the first change with "Claude changed N lines in this file.", Details shows the diff, its own find, Home/End/arrows, letters ignored, "Open in app", a click outside closes; binary, HTML, PDF and images go to the Mac's app; relative paths resolve under the chat's folder; restored after a reload and a theme change.
  Evidence: preview.ts:14-292; preview.js:11-246; audit/page-suites-2a.md F52-F57; audit/backend-server.md F21, F22
  Status: kept
- FR-LOG-06: Paths in replies: inline code that looks like a path is checked once per render (at most 200); an existing one becomes a link (plain click opens), a missing one stays text and is checked again after 30 s.
  Evidence: path-links.js; md.js:20-29; file-refs.ts:28-68; audit/web-log.md F15; audit/page-suites-2a.md F11, F57
  Status: kept
- FR-LOG-07: Markdown: code blocks on replies with a copy button always drawn at the top right (20x20, 3 px in, 1px border and bevel, a check for 1.5 s, exact text, none on your own prompt); tables at 11 px with 1px row rules, numbers right-aligned, separator colons win, fit in three steps (wrap the text column, wrap the first column, scroll in its own box); lists, quotes, links, `[Image #N]`; every prefix of a streaming reply renders.
  Evidence: md.js:39-148; table-fit.js; audit/page-suites-1.md F8; audit/page-suites-2b.md F68; audit/web-log.md F16, F17
  Status: kept
- FR-LOG-08: Images: thumbnails 3 lines high, at most 320 px wide (centre crop), never scaled up, sized before load; transcript images come as 240 px high backend thumbnails made one at a time by `sips` (16 MB cache, one `sips` per image even for two requests at once); lazy loading; a 404 or 415 shows "Image gone". The viewer: fit and 100% with pan, ← →, buttons, wheel, Esc, click outside.
  Evidence: images.js; thumbs.ts:17-68 (verified: the second request's check runs before the first stores its result); audit/page-suites-1.md F21; audit/backend-transcripts.md F40, B2
  Status: kept (fix: audit/backend-transcripts.md B2)
- FR-LOG-09: Find (⌘F with nothing focused, from the box or the menu): the backend searches the whole view; "2 of 4"; Enter, Shift+Enter, ⌘G, Shift+⌘G; Previous, Next, Close greyed at "No matches"; a match in an unloaded page loads it and opens its fold; Esc and Close keep the place and return focus to the box; a helper's view searches its own transcript; 10,000 matches cap ("10,000+ matches"); only matches near the view are marked. Every block kind is findable, messages from other chats included.
  Evidence: find.js:1-291, :193 (verified: keyId does not strip `peer:`); transcript.js:378; find.ts:26-82; audit/page-suites-1.md F17; audit/web-log.md F7, B1
  Status: kept (fix: audit/web-log.md B1)
- FR-LOG-10: Earlier items: "Show 160 earlier (N more)" sends one `earlier` per click, keeps the place (±1 px), loads nothing on scrolling to the top, ends with no link; a helper's view pages its own transcript; back to the main chat asks one `view` with `from` and shows no other range first; a file rewrite resets to the last 160.
  Evidence: transcript.js:715-742; audit/page-suites-1.md F14; audit/page-suites-2b.md F78-F79
  Status: kept
- FR-LOG-11: Streaming: text deltas show as a stream preview pushed at most every 50 ms and cleared when the record lands or at the result; only the streaming block re-renders; tables render while streaming; the scroll anchor holds when scrolled up and follows at the end.
  Evidence: session.ts:63, :1513-1529, :1684-1738; transcript.js:871-906; audit/page-suites-1.md F18; audit/page-suites-2b.md F65-F67
  Status: kept
- FR-LOG-12: The live line, from state: "Thinking", "Thinking waiting for Claude", "Thinking writing the reply", "Running <description>" or "Running a command, Ns" with the shell mark after 3 s, "Tidying up a long chat", "Trying again (n of m) in Ns", "No sign of progress for N min", "Waiting"; it sits on a 1px rule edge to edge and takes no space; a click on a running command opens its shell view. A chat Plumie does not drive shows "Running" only.
  Evidence: transcript.js:550-630; audit/page-suites-2b.md F61, F62, F64; audit/web-log.md F13
  Status: kept (conflict C15)
- FR-LOG-13: Retitled lines: quiet "Retitled “…”" after the turn's "Worked for" and before the next prompt, "by you" for your renames, none for the first title, the same after reload and restart.
  Evidence: transcript.ts:403-406, :1163-1200; audit/page-suites-2b.md F69
  Status: kept
- FR-LOG-14: A message from another chat is a quiet card "Message from <name>" (a link when Plumie has that chat), with no envelope; Claude's SendMessage folds as "Sent a message to <name>"; a helper's report is "Report from <helper>", folded, wrapper stripped, "(click to read)"; a scheduled task's prompt is a "Scheduled task" line with a clock.
  Evidence: transcript.js:49-62, :205-230, :407, :443; audit/page-suites-2a.md F48-F51; audit/page-suites-2b.md F28
  Status: kept (conflict C6)
- FR-LOG-15: Claude's reply to a helper's report gets "On the report from <helper>" above it. The reply is Claude's first message longer than two lines (a line per 100 characters) after the report; a message of yours in between means no reply (P3.20, decision 55).
  Evidence: report-replies.js:27-44; transcript.js:345-350, :440; audit/page-suites-2b.md F5, F8
  Status: kept
- FR-LOG-16: A gutter mark shows its time after a 300 ms hover (to the second, with the date for earlier days); marks are not clickable, not selectable, not copied. A click acts only when no text was selected and no double-click follows.
  Evidence: mark-time.js; plain-click.js; audit/page-suites-2b.md F60; audit/web-log.md F19, F24
  Status: kept
- FR-LOG-17: "Copy what happened": a 60-event ring (folder basenames only, scrubbed raw errors, versions) worded into the clipboard with a versions line and "Paste this into a Claude chat and ask what went wrong."; never chat text or paths.
  Evidence: events.ts:12-55; diag-copy.js; audit/page-suites-2a.md F24; audit/backend-status.md F24
  Status: kept
- FR-LOG-18: Shell, monitor, detached, Claude's foreground Bash and your `!` run open in the pane: header ("Running…", "Claude hears when it ends"), crumb back, a read-only xterm terminal (ANSI, CR progress, live append, monitor events), tail first with "Show earlier output", Stop where it can stop; no message box (only a Stop row); letters inert; restored after reload. One terminal at a time, 10,000 lines scrollback, 1 MB raw per run in view; a cut never lands inside an escape sequence or a character.
  Evidence: bg-view.js; term.js:16, :52-60; terms.ts:41; audit/page-suites-2a.md F77-F80; audit/web-app.md F28, B6; audit/backend-processes.md B8
  Status: kept (fix: audit/web-app.md B6; audit/backend-processes.md B8)

## Asks: questions, permissions, plans (NEED)

- FR-NEED-01: Question card: one question open, the others as lines; Back and Next; picks never jump; radio for single, squares for multi; one note per question; "Something else…" takes focus on one click; the footer names open questions; Send turns green only when all are answered. Plan card: rendered, at most 60% of the chat's height, its scroll bar always drawn, Approve and Ask for changes. Permission card: a fixed sentence per kind of step (decision 3), Claude's reason, Details, Allow once, Allow for this chat, Don't allow with an optional reason; Esc goes back. No developer words on a card.
  Evidence: card.js:195-271, :498-577; audit/page-suites-1.md F2; audit/web-log.md F8
  Status: kept
- FR-NEED-02: An ask in another chat changes only that chat's row and the Dock badge; the window never switches; "1 of 2 asks" shows when more wait. Messages sent while a card waits are held and go when the last card is answered.
  Evidence: audit/page-suites-1.md F2; session.ts:409-424
  Status: kept
- FR-NEED-03: A failed send keeps every pick with "Send again" and "Copy what happened"; "Claude stopped" offers "Put answer in the message box"; a card answered while the backend is down reads "Your answers weren't sent. Plumie can't reach Claude right now." and goes, acked, once it is back.
  Evidence: card.js:183-190, :440-441; audit/page-suites-1.md F2; audit/page-suites-2b.md F22
  Status: kept
- FR-NEED-04: An answered card stays in the log, read-only, in the same box as the dock card, and is drawn the same from records after a reload (decision 50); questions and plans keep the full card. An answered permission collapses to one quiet fold line with a check or a cross and the reason, on its request (2026-12-17); a helper's keeps its place; nothing moves when it goes in. An ask left open at quit reads "Not answered (Plumie quit)".
  Evidence: card.js:273-408; transcript.js:768-870; audit/page-suites-1.md F2; PR P4.7, P4.9
  Status: kept (conflict C8)
- FR-NEED-05: On an answered question card ("Claude asked N questions", after Send, when the answers can no longer change) no option shows a hover state: the selected answer keeps its highlighted box (fill and blue border) unchanged under the pointer, and the other options show no hover fill either. Today `.o:hover` (app.css:967) gives every option row a hover fill, and the answered card's override `:is(.qa-card, .ans-card).ask .o.ro:hover { background: none; }` (app.css:1423) also clears the selected row's `.o.on` fill (app.css:972, border at :1419) while hovered. The rows are `div.o.ro` built by `optRow(..., ro=true)` and `.o.other.ro` (card.js:201-203, `doneQuestionHTML`). Another app's read-only card (`.qa-card.ro .o:hover`, app.css:992) behaves the same.
  Evidence: the author's screenshot of an answered card, 2026-12-21; app.css:967, :972, :992, :1419, :1423; card.js:201-203, doneQuestionHTML
  Status: kept (new)
- FR-NEED-06: An ask from another app's Claude Code shows read-only ("Claude asked this in another app. Answer it there."), the row reads red "Needs you", the badge counts it; answered there, the card turns answered.
  Evidence: card.js:224, :270; audit/page-suites-1.md F15
  Status: kept
- FR-NEED-07: Backend cards: canUseTool requests park in arrival order; an answer becomes the PermissionResult; "Always allow" and "Allow for this chat" rules are stored per chat in state.json `rules`, passed back as allowedTools, dropped at close and kept at quit; Plumie's own tools always ask and their allow is a chat rule on the tool name; labels and plans are capped; an aborted request (helper stop, tool cancel) still releases held messages.
  Evidence: cards.ts:52-292; sdk.ts:501-524; audit/backend-session.md F21, F22, X11-X13
  Status: kept
- FR-NEED-08: Claude's `start_session` tool asks "Claude wants to start a new chat to continue this work."; Allow for this chat opens the new chat right under the caller in its group (a new group named after the caller when it has none), the caller stays shown; the step reads "Start session(<title>)" with a link; the tool waits up to 30 s for the real id. `wake_session` wakes a chat. Refusals: empty prompt, unknown caller, gone folder, bad id.
  Evidence: agent-tools.ts:78-155; sessions.ts:467-504; audit/page-suites-1.md F1; audit/backend-sdk.md F19, F20
  Status: kept

## Background work (BG)

- FR-BG-01: The background line between chat and box counts by kind with each kind's mark ("1 helper, 1 command and 1 monitor running", "2 scheduled tasks") and has Show/Hide for the panel; an unchanged line keeps its marks moving (decision 42).
  Evidence: rail.js:149-166; audit/web-app.md F23; audit/page-suites-2a.md F76
  Status: kept
- FR-BG-02: The background panel beside the chat (320 px; under the chat below 990 px): a tree under "Main conversation" of helpers, their helpers, shells, monitors and forks (three levels, guides, corners), the main card "N running in the background"; Stop on running shell and monitor cards (never on helpers) sends `stopTask`; opening a card moves nothing; the selected item has one 1px edge; Past lists the newest 50 plus the one on screen, named ("X failed in Y", "ended without a report", "left over in …"); a finished item stays 5 s, then goes to Past; tweens in and out.
  Evidence: rail.js:168-180; tween.js; audit/page-suites-2a.md F70-F87; audit/page-suites-2b.md F71-F77
  Status: kept (conflict C1)
- FR-BG-03: The sidebar's sub-lines mirror the panel tree (keys, depth, names, order), bare names, each named by its description, else its command, else its prompt's first line; they leave on end.
  Evidence: sidebar.js; audit/page-suites-2a.md F76, F86; audit/page-suites-2b.md F50; audit/page-suites-1.md F11
  Status: kept
- FR-BG-04: Reports to read: only helpers started with the "For review: " prefix get a card (the prefix is stripped from shown names). "helper finished hh:mm, Claude replied hh:mm" goes to the reply; "Claude didn't reply" opens the report; "Claude is reading it" shows a moving mark; "Got it" marks it reviewed (stored once per helper); cards survive `/clear` and reload; reaching an old report loads earlier pages.
  Evidence: state.js:33-35; audit/page-suites-2b.md F1-F8; audit/page-suites-2a.md F81-F82; PR P3.20, decision 55
  Status: kept (conflict C5)
- FR-BG-05: Scheduled tasks come from the Stop hook's `session_crons` (main turn only): one still clock line per task with its prompt and schedule in words, mirrored in the sidebar by name and clock; no Stop (decision 20); a task is not background work; a fired one-shot shows a "Scheduled task" line and a turn; deleting the last leaves nothing.
  Evidence: sdk.ts:126-131, :211-217; session.ts:1042-1057; audit/page-suites-2b.md F24-F30
  Status: kept (conflict C19)
- FR-BG-06: Detached processes: processes carrying `PLUMIE_SESSION=<id>` that outlive their Bash call by 30 s show once as a card ("command left running, started …") with Stop, a sub-line and the count; tied to one call by lineage, then by start window (1 s slack); scans every 3 s for 60 s after a Bash call, else every 15 s; the view is a read-only growing terminal of its stdout file (64 KB first, 1 MB per look) or says the output is thrown away; found again after a restart with the same id; 10 ended kept per chat. Stop signals the members and descendants found at stop time, then SIGKILL after 3 s, also when the app quits within those 3 s; runs of closed chats are pruned.
  Evidence: detached.ts:43-45, :117-339; audit/backend-processes.md F13-F16, B5, B10, I11; audit/page-suites-1.md F12
  Status: kept (fix: audit/backend-processes.md B5, B10, I11)
- FR-BG-07: Helper liveness: the registry comes from `.meta.json` and the helper's own transcript (notification, waiting, resumed by SendMessage, finished meta, leftover, process end); repeated waiting notices fold to one line; a report is recovered from the helper's own hand-back when its process ended before the report turn; leftover work is checked by one `ps` per 15 s, matching tasks by their whole command and start (10 s slack), with a 30 min fallback; a helper's end owes a turn ("settling", 30 s) that holds the restart and idle exit.
  Evidence: transcript.ts:1504-1667; leftovers.ts:28-123 (substring match at :49-55); status.ts:120-124; audit/backend-transcripts.md F28-F32; audit/backend-processes.md F17, B7
  Status: kept (fix: audit/backend-processes.md B7)
- FR-BG-08: Your `!` runs in the panel: a card "!<cmd>" with a pink sign, "command, started by you"; under 3 s no card; waiting for input is quiet; Claude's runs are unmarked; the main card counts only Claude's work.
  Evidence: audit/page-suites-2a.md F85; runs.ts
  Status: kept

## Status (STAT)

- FR-STAT-01: One status per chat from SDK messages: busy, idle, waiting, stopped, failed, signed out, stale, retrying, compacting. A pending card or a held ask wins, then signed out; only SDK signals make "needs you". A main turn runs from send or init to `result`; a result with `queued_turn_count` > 0 keeps it open; a later `running` of the same run opens none. Stale after 15 min without any SDK message plus an announced retry delay. Retrying carries attempt, max, due time and sentence. Sign-in expiry is read from assistant `error`, `api_retry` fields, the transcript sentence and `auth_status`, and clears on a reply, a new turn or a good `auth_status`. Settling: the CLI run is not idle, no main turn, last message under 30 s ago. A turn in another process comes from the transcript. After a restart busy and waiting read idle, the rest is kept.
  Evidence: status.ts:6-175, :261-512; audit/backend-status.md F1-F10, F25, X1-X4
  Status: kept
- FR-STAT-02: `sessionState` gives light, tone, word, mark, command (the Bash step the main turn waits on, its own or a foreground helper's, after 3 s), background counts and an unread report (under 60 s), resting, stopped, needsYou, review, ready, driven. The page renders it and decides nothing.
  Evidence: status.ts:623-701; publisher.ts:839-873; audit/backend-status.md F11-F13; audit/seams.md A7
  Status: kept
- FR-STAT-03: Sidebar row words: "Thinking, 1 queued", "Tidying up a long chat", "Trying again (3 of 10) in Ns" (the live line adds "· Rate limited (HTTP 429)"), "Signed out, N min", "No sign of progress for N min" (frozen arc), "Waiting for Claude" (still ring), "Running a command, Nh Nm", "Needs you, N min", "Needs you, sign-in". A finished turn shows no word and a still grey square (decision 27); an auto-mode-blocked step reads "…, blocked by auto mode", not failed; the word fits one line; a queued centre is never blue.
  Evidence: row-state.js:30-51; audit/page-suites-2b.md F47-F52; audit/page-suites-2a.md F23
  Status: kept (conflicts C15, C17)
- FR-STAT-04: Dock badge per chat share (`--badge` needs, review or ready; Plumie uses needs). The quit-check sentence "N sessions are working and … will stop." keeps the older `background` list shape for old shells.
  Evidence: status.ts:721-793; publisher.ts:628; audit/backend-status.md F14, F15
  Status: kept (conflict C26)
- FR-STAT-05: One mark per kind of work (agent, helper, fork, shell `>_` with a moving underscore, monitor radar, scheduled clock, queued clock), the tidy-up mark of four stacking blocks (decision 60); every state differs by shape, not only colour.
  Evidence: marks.js; app.css:13-15, :659-757; audit/page-suites-2a.md F40-F47
  Status: kept (conflict C29)

## Transcript reading (READ)

- FR-READ-01: A chat's file is the first `projects/*/<sid>.jsonl` in name order, looked up at open and rekey and then each second until a new chat's file appears. Tailing reads by byte offset, keeps the partial last line, skips bad lines, resets on shrink, inode change or an in-place rewrite (first and last 4 KB signature) and ignores a bare touch; a backlog reads in 4 MiB slices per event-loop turn; every record's byte span is kept for re-reads. A slice that ends exactly at the end of the file still records size and signature.
  Evidence: transcripts.ts:396-405, :482-514; tail.ts:26, :83-233, :128; audit/backend-transcripts.md F1-F4, B5
  Status: kept (fix: audit/backend-transcripts.md B5)
- FR-READ-02: Helper files: `<sid>/subagents/agent-<id>.jsonl` reported once, `.meta.json` re-read on stamp change, unparsable meta skipped, the folder may appear later; running helpers each scan, quiet finished ones every 10th scan after 3 calm scans.
  Evidence: tail.ts:262-355; transcripts.ts:56-168; audit/backend-transcripts.md F5, F6, X3
  Status: kept
- FR-READ-03: Records become items: classification of record kinds and user bodies; stable item ids and a changed-id set; tool step lines (verb, object), 20-line and 4 KB previews; diffs from `structuredPatch`, `create`, `bashEditDiff` and tool input, capped at 400 lines and in bytes per line; tool states running, done, failed, stopped, denied (auto or you); AskUserQuestion and ExitPlanMode items with stored answers and plans winning; turn open and close rules; interrupt markers; bash-mode records; setting commands; titles held for three bookkeeping records; permission mode; retried requests; peers; scheduled prompts; images (refs, sizes from PNG, GIF, WebP with its start code, JPEG); background shells and monitors; monitor events; the last 200 Bash calls; SDK event inputs.
  Evidence: claude-jsonl.ts; transcript.ts; transcript.ts:193-200 (verified: lines capped by count only); audit/backend-transcripts.md F9-F34, B3, B13
  Status: kept (fix: audit/backend-transcripts.md B3, B13)
- FR-READ-04: Task notifications are read only from notification and system bodies and queued notification records, never from text you typed or pasted or a peer sent; a summary or result that contains `<` is read whole.
  Evidence: claude-jsonl.ts:385 (verified: every body kind except results, bash and meta), :213-215; audit/backend-transcripts.md B1, B10
  Status: kept (fix: audit/backend-transcripts.md B1, B10)
- FR-READ-05: Plumie's own context lines (the moved line, the resume text, a helper's done note) are written into the CLI's transcript and read back (names: FR-REN-04).
  Evidence: claude-jsonl.ts:205-208, :322-359; audit/backend-transcripts.md F42
  Status: kept
- FR-READ-06: Inline paths resolve (`~`, relative, absolute) with the protected-folder guard applied to the path and its real path, 200 per request; `file:` images are served only for a path the chat resolved, with an image extension on name and real path, at most 20 MB, type sniffed. A closed chat's resolved paths and made-file checks are forgotten.
  Evidence: file-refs.ts:28-95, :45, :77; made-files.ts:38; audit/backend-transcripts.md F36-F38, B8, B11
  Status: kept (fix: audit/backend-transcripts.md B8, B11)
- FR-READ-07: Task output windows: 64 KB byte windows in whole lines and whole UTF-8 characters, 500-event windows; a running foreground shell's file is found by task id under `/tmp/claude-<uid>`.
  Evidence: task-output.ts:11-125; audit/backend-transcripts.md F41, X12
  Status: kept
- FR-READ-08: Backend find: item text per kind, case-insensitive offsets, 10,000 cap, shell output last 4 MB.
  Evidence: find.ts:26-82; audit/backend-transcripts.md F39
  Status: kept
- FR-READ-09: A failure inside the per-second look for a new file is caught and logged, never an unhandled rejection; a result that comes while a backlog is still being sliced closes the turn only after the turn's own records are read; text cuts never split a surrogate pair.
  Evidence: transcripts.ts:85, :328; tail.ts:99; transcript.ts:124, :138, :235; audit/backend-transcripts.md B4, B6, B7
  Status: kept (fix: audit/backend-transcripts.md B4, B6, B7)

## Processes (PROC)

- FR-PROC-01: Ending a process tree: take the tree by parent pid (each Bash tool command leads its own session), SIGCONT stopped members, SIGTERM leaves first, SIGKILL after 3 s to survivors with the same start time; owned roots are ended synchronously on a crash; the daemon waits until settled before exit.
  Evidence: reap.ts:1-165; audit/backend-processes.md F3, F19, X7, X8
  Status: kept
- FR-PROC-02: At start, bundled CLIs left by a previous backend (parent pid 1, the mark of a chat open in this state folder) are ended with their trees.
  Evidence: orphans.ts:28-48; main.ts:255-261; audit/backend-processes.md F18
  Status: kept
- FR-PROC-03: Terminal registry from `~/.claude/sessions/<pid>.json` (only `^\d+\.json$`, never `.key`), scanned every 2 s and on fs.watch. A file counts when its pid is alive, procStart matches (UTC), kind is interactive, entrypoint is cli, not spare, and it is not the daemon's descendant (8 parents). The pid file `name` gives the agent list's name.
  Evidence: cli-terminals.ts:23-325; audit/backend-processes.md F10, F11, X3-X6
  Status: kept
- FR-PROC-04: Resources: each chat's memory (footprint every 15 s, tree walk every 5 s); pressure is a macOS warning or critical level or chats above half of RAM, forced is critical or above half; `taskpolicy -b/-B` per pid for chats not in view, within 5 s; when hot and not frontmost the viewed chat is backgrounded too. Under pressure one still line "Memory is low: chats use 9.4 GB. Largest: <title>, 3.2 GB." sits above the chat list; the header shows memory quietly.
  Evidence: resources.ts:27-255; audit/backend-processes.md F20; audit/page-suites-2b.md F13, F14
  Status: kept
- FR-PROC-05: Pty runs: `/bin/sh` plus `cat` plus `script`, INT and TERM trapped so the shell writes its exit; waiting for input means a prompt-shaped last line quiet for 1 s (10 s quiet is only a hint). Terminals keep the last 512 KB per run, a 16 ms tick, keys and size to the pty, 20 ended. Resizing a read-only view never sets the next run's pty size.
  Evidence: pty.ts:44-228; terms.ts:9-151, :129-134; audit/backend-processes.md F5, F21, B6, X1, X2
  Status: kept (fix: audit/backend-processes.md B6)
- FR-PROC-06: Every child command the backend runs (MCP login and logout, bat, ps, footprint, taskpolicy, sips) settles: a spawn error resolves it, SIGTERM escalates to SIGKILL, output caps hold per chunk.
  Evidence: mcp.ts:321-338; audit/backend-sdk.md B4, B5, B6
  Status: kept (fix: audit/backend-sdk.md B4, B5; B6 is a check, see Open questions)
- FR-PROC-07: The backend tests' leak guard: a ledger plus a run tag; the suite fails on processes a test left.
  Evidence: test/end/leaks.test.ts; test/support/procs.ts; check.sh:29-31; audit/backend-processes.md F22
  Status: kept

## Agent SDK adapter (SDK)

- FR-SDK-01: One adapter module is the only value importer of the Agent SDK; `query`, `listSessions`, `rename` and `modeSettings` are injectable for tests and the scripted SDK.
  Evidence: sdk.ts:17, :55, :59; AGENTS.md; audit/backend-sdk.md F1
  Status: kept
- FR-SDK-02: A chat's process is one `query()` fed by an async input queue, so messages before init and during a turn keep their order. Start options: partial messages, per-task stop, `bashEditDiffEnabled`, the state-events env flag, the chat's mark, sessionId only for a new chat or fork, plugin with skillOverrides and Agent() deny rules, preset system prompt with `snapshot:false`, resume or fork, model, validated effort and mode, allowedTools, the in-process MCP server, a title for a new chat. The Stop hook passes the main turn's scheduled tasks.
  Evidence: sdk.ts:126-235; audit/backend-sdk.md F2-F4
  Status: kept
- FR-SDK-03: Plumie spawns the CLI itself (detached, stderr piped into a 20-line tail with each line capped), reports its pid to the reaper, and a spawn failure is a failed start, never an uncaught exception. Push variants: normal, `priority:'now'` with human origin, bang (`client_composed`), quiet (`shouldQuery:false`); a push after the input ended is refused and not counted as queued; the last 100 texts stay for an interrupt's give-back.
  Evidence: sdk.ts:243-322, :399-404 (verified: no 'error' listener on the child); audit/backend-sdk.md F5, F6, B1, B9, I8
  Status: kept (fix: audit/backend-sdk.md B9, I8; B1 crash is a check, see Open questions)
- FR-SDK-04: Control calls refuse with "no running process": setModel, setPermissionMode (validated against the mode list), setEffort, backgroundTasks(id?), stopTask; an idle end takes the process tree and continues stopped members; close ends the tree.
  Evidence: sdk.ts:351-393, :446-478; audit/backend-sdk.md F8, F9
  Status: kept
- FR-SDK-05: Menu: commands and models from the running process, else one idle probe per folder (no prompt, closed after the read, 30 s timeout, abortable); a failed probe retries after 60 s doubling to 30 min; no probe in a missing folder; a page gets `menu` once per folder per connection and again on change; `commands_changed` replaces commands, not models; model lists persist in `menu-cache.json` (atomic), commands do not; a broken cache is ignored; hello carries all.
  Evidence: menu.ts:18-178; sdk.ts:534-629; audit/backend-server.md F20; audit/backend-server-tests.md F30-F38
  Status: kept
- FR-SDK-06: Plumie's in-process tool server `plumie` serves `start_session` and `wake_session`, every tool `always_ask` with `destructiveHint` and `alwaysLoad`. Plugin errors from init are filtered by name or path and scrubbed to 200 characters.
  Evidence: sdk.ts:485-524; agent-tools.ts; audit/backend-sdk.md F11, F18
  Status: kept
- FR-SDK-07: The scripted SDK plays `sdk-script.json` (sessions with start, state, steps, onSend; step kinds message, append, ask, call, retry, bash, crons, after, ago, writer) as query, listSessions, rename and modeSettings; it writes CLI-shaped records, fakes MCP login and logout and the terminals probe, forks, and shifts the clock. Its script format stays stable for the page checks.
  Evidence: dev/scripted-sdk.ts:604-657; audit/backend-sdk.md F24; audit/page-suites-1.md A5
  Status: kept

## Connections (CONN)

- FR-CONN-01: Connections (chat menu or `/mcp`) opens under the header over the chat: one row per server with a word, a distinct mark shape and the buttons of its state (Connected, Connecting, Needs sign-in, Not working, Off), "Shared by this folder" where it applies, Plumie's own with only Turn off; Details shows the raw error; Sign in runs `claude mcp login` in a pty under `script` ("Waiting for the browser…" with Cancel); Sign out, Reconnect, Turn off, Turn on; "Signed in" fades; a failed sign-in is one sentence; "How to add a connection" opens the docs page; no "MCP" or "server" words; Close or Esc return to the chat with the draft. A terminal-held chat shows a note and no buttons.
  Evidence: mcp.ts:120-339; mcp-panel.js; audit/page-suites-2a.md F13-F21, F26; audit/backend-sdk.md F22
  Status: kept
- FR-CONN-02: A connection failing mid-turn shows a line after the step, before Claude's reply: "<name> stopped working, so Claude couldn't look in it." with Reconnect, Open Connections, Copy what happened and Details, no Try again (decision 22); after Reconnect, "<name> works again (reconnected at …)"; the row reads "Needs you, sign-in" while a connection waits for sign-in.
  Evidence: trouble.js; audit/page-suites-2a.md F22-F25
  Status: kept

## Bundled harness and rules (HAR)

- FR-HAR-01: The app ships the agent-harness plugin, pinned (`app/harness/PIN`, `pin.sh`) or from a live checkout (`app/.harness-live`); it loads per process as a plugin; bare skill names are hidden through skillOverrides and offered by their bare name as aliases; the system-prompt append holds the name line, the rules unless the user's CLAUDE.md holds them whole, and the decided lines under their heading; the bundle is re-read 10 s after a change seen twice; a missing bundle is logged once.
  Evidence: bundle.ts:1-226; build.sh:34-37; pin.sh; sdk.ts:105-116; audit/daemon-and-shell.md F14; audit/page-suites-2a.md F32, F36
  Status: kept (conflict C4)
- FR-HAR-02: Rules card: one comparison of `~/.claude/CLAUDE.md` with the bundled rules, one call at a time, quotes checked verbatim, at most 12 conflicts, 12 overlaps, 5 effects; decisions keyed by both quotes' hash, choices plumie, mine, merged; a grey "Rules differ" line opens the card (one at a time, or the list), `/rules` lists them; never "needs you"; applies from the next process start; a failed comparison retries at the next daemon start; a reply with prose after its JSON still parses.
  Evidence: assess.ts:117-407, :150; rules.js; audit/backend-sdk.md F21, B10; harness suite (audit/build-and-tooling.md F22)
  Status: kept (fix: audit/backend-sdk.md B10; conflict C4)

## Sidebar and groups (SIDE)

- FR-SIDE-01: The sidebar lies on the frame: groups, then "Not in a group" as a heading at the same level, rows with word, mark and sub-lines, the open chat as a tab of card colour running into the conversation card; the foot holds the theme switch, Open chat and New chat; no Help, no footer "Copy what happened" (decisions 29, 30, 43).
  Evidence: sidebar.js:115-125; app.css:1110-1148; audit/page-suites-1.md F6; audit/web-look.md F3, F4
  Status: kept
- FR-SIDE-02: The layout has one owner in the backend and goes whole to every page per accepted intent. Reconcile: new chats go last under "Not in a group", closed chats keep a hidden place, unknown and repeated ids drop, empty groups vanish. Operations: move before, after or into a group; a new group of two (its name field opens; default "New group"); a group of one; move a group; rename (trimmed, at most 200); move to group; remove group; place under a caller. Refused or no-op intents send nothing; a whole-layout frame from a page is ignored.
  Evidence: layout.ts:50-291; audit/backend-server.md F18, F19; audit/backend-server-tests.md F1-F13
  Status: kept
- FR-SIDE-03: Drag and drop with pointer events: drop on a row's middle merges, top and bottom edges insert, the ghost is 50% opaque 14 px right of the pointer, gaps (32 px, dashed, "New group") open between groups and make a group of one; a group heading drags the whole group to slots between groups; "Not in a group" is not draggable; Esc cancels and keeps names; no automatic sorting; the order survives restart.
  Evidence: dnd.js; audit/page-suites-1.md F13, F19, F20
  Status: kept
- FR-SIDE-04: A group heading's Edit shows on hover or focus, always on a no-hover device (decision 52): rename, Move up, Move down, Remove group; a double-click on the name renames; "Move to group…" offers New group.
  Evidence: sidebar.js:124-134; app.css:1223-1225; audit/page-suites-1.md F6, F20
  Status: kept
- FR-SIDE-05: ⌘⇧[ and ⌘⇧] switch chats in sidebar order with wrap and skip removed ones; no single-letter keys.
  Evidence: keys.js; audit/page-suites-1.md F22
  Status: kept
- FR-SIDE-06: The sidebar keeps the native scrollbar: no custom scrollbar CSS on it (the author, 2026-12-21).
  Evidence: STATE.md "Author's goals"; app.css:298-299, :1455-1456 (the only scrollbar rules: tables and the plan box)
  Status: kept (new)
- FR-SIDE-07: The sidebar and the panel redraw only what changed: a frame that changes no row leaves their DOM untouched, and rows keep hover and focus across frames.
  Evidence: sidebar.js:121 (verified: whole innerHTML every render, no equality guard); rail.js:177; audit/web-app.md B1, I1, I2
  Status: kept (fix: audit/web-app.md B1)

## Errors and recovery (ERR)

- FR-ERR-01: Claude Code missing: a screen covers the chat with three buttons, New chat greyed with its reason, Try again flips back when it is found.
  Evidence: trouble.js; official.js; audit/page-suites-1.md F9
  Status: kept
- FR-ERR-02: Signed out: the line at the unanswered message reads "You're signed out of Claude, so this message wasn't answered." with How to sign in, Try again (resends the same message, the draft stays), Copy what happened and Details; no dock line; the row reads "Signed out, N min".
  Evidence: trouble.js; audit/page-suites-2b.md F52; audit/page-suites-1.md F9
  Status: kept (conflict C17)
- FR-ERR-03: Retry: the row and live line read "Trying again (4 of 10) in Ns" with the CLI's sentence, or a worded one from `error` and `error_status`.
  Evidence: status.ts:145-153; audit/page-suites-1.md F9
  Status: kept

## Rename to Plumie (REN)

- FR-REN-01: One identity, Plumie, as constants: name Plumie, id `plumie`, env prefix `PLUMIE_`, state folder `~/Library/Application Support/Plumie`, log `~/Library/Logs/Plumie/backend.log`, mark `PLUMIE_SESSION`, MCP server `plumie`, temp prefix `plumie-`, Auto as the new-chat mode. No identity switch and no Synopia default; backend tests run as Plumie.
  Evidence: identity.ts:28-69 (verified: `DEFAULT_APP = 'Synopia'`, `defaultMode: name === 'Plumie' ? 'auto' : null`); Backend.swift:244-246; audit/daemon-and-shell.md I8; STATE.md "Author's goals"
  Status: kept (new)
- FR-REN-02: The old switches `--app`, `--fake` and `--dry-open` are removed at once (author, 2026-12-21, Q2). A successor started from a pre-rename daemon's command line may then refuse to start once; the architecture says how the app recovers from that one failed handover (for example the shell starts a fresh backend) without losing open chats.
  Evidence: main.ts:67-72, :89; daemon.ts:167-175; audit/daemon-and-shell.md Q1, Q4; audit/backend-server.md L1
  Status: kept (new; decided Q2)
- FR-REN-03: The process mark: processes carry `PLUMIE_SESSION` only; the `SYNOPIA_SESSION` mark is no longer recognised (author, 2026-12-21, Q2: remove at once). Tests unset `PLUMIE_SESSION`.
  Evidence: detached.ts:32, :40; orphans.ts; check.sh:30; audit/backend-server.md Q2; audit/backend-processes.md Q1; audit/backend-session.md X20
  Status: kept (new; decided Q2)
- FR-REN-04: The moved line: Plumie writes `<plumie-moved to="…">…</plumie-moved>` and reads both `<plumie-moved` and `<synopia-moved` for ever (they live in transcripts).
  Evidence: claude-jsonl.ts:322, :328, :358 (verified: the tag is hard-coded `<synopia-moved` today); audit/backend-transcripts.md Q1
  Status: kept (new)
- FR-REN-05: Own tool names: Plumie writes `mcp__plumie__*`; `mcp__synopia__*` steps in old transcripts read as Plumie's own tool steps (step words, session links, not a connection named "synopia"); `mcp__synopia__*` entries in state.json `rules` are rewritten to `mcp__plumie__*` at load.
  Evidence: agent-tools.ts:20-22, :202; transcript.js:191 (verified: only the literal "plumie" is excluded); audit/seams.md X1, Q3; audit/backend-session.md Q2
  Status: kept (new)
- FR-REN-06: A stored rules decision with choice `synopia` loads as `plumie`.
  Evidence: store.ts:35, :152 (verified: `CHOICES = [APP.id, 'mine', 'merged']`); rules.js:26; audit/backend-sdk.md A8, Q2
  Status: kept (new)
- FR-REN-07: Every text a person sees says Plumie: the open-link toast ("Only http and https links open from Plumie."), the take-over note, the stop line in daemon.log, error strings. The decided-lines heading in the model's prompt keeps its exact current text.
  Evidence: open.ts; cli-terminals.ts:361; daemon.ts:325; bundle.ts:215; audit/backend-server-tests.md F55; audit/daemon-and-shell.md A3
  Status: kept (new)
- FR-REN-08: Dev and test names: `SYNOPIA_TEST_RUN`, `SYNOPIA_TEST_LEDGER`, `SYNOPIA_GOLDEN`, `SYNOPIA_PERF`, `SYNOPIA_BANG_T` become `PLUMIE_*` in one change with check.sh; the backend package is `plumie-backend`; temp prefixes `plumie-*`; check globals `__synSeen`, `__synKeys`, `__synClicked`, `__synClickL` become Plumie-named; test names and comments drop "Synopia".
  Evidence: check.sh:28-31; package.json:2, :8; cdp.mjs:9-15, :83-88; helpers.mjs:74-80; audit/build-and-tooling.md "Synopia mentions"; audit/backend-server-tests.md L1-L4
  Status: kept (new)
- FR-REN-09: The two-repo rule goes: `app/backend/dev/same-backend.sh`, the AGENTS.md "Working on Synopia" title and same-backend lines, and every code comment and doc line that names Synopia (except the read-both names of FR-REN-03 to FR-REN-06).
  Evidence: same-backend.sh; AGENTS.md:1, :17-18; audit/docs-requirements.md D1, D2, D25; STATE.md "Author's goals"
  Status: kept (new)
- FR-REN-10: Plumie never reads, writes or deletes Synopia's folders (`~/Library/Application Support/Synopia`, `~/Library/Logs/Synopia`).
  Evidence: audit/daemon-and-shell.md Q2
  Status: kept
- FR-REN-11: Plumie's persisted names stay as they are: the state and log folders, `PLUMIE_SESSION`, `mcp__plumie__*`, `plumie.theme`, `plumie.reloadedFor`, UserDefaults `pageZoom`, the window autosave "Plumie main window", bundle id `local.plumie`, and the UI-state key `openList` (read as is; a rename reads both).
  Evidence: audit/daemon-and-shell.md "What a running user's data depends on"; ui-state.js:28, :85-86, :472; audit/web-app.md L2
  Status: kept

## Tooling and checks (TOOL)

- FR-TOOL-01: `app/check.sh` runs backend, shell and web parts at once, one pass or fail line each, exit 0, 1, 2 (usage) or 75 (cancelled by a newer run); `--page` adds all page suites, `--changed` the suites a diff against main can break, `--times`, `--queue`, `--shell`. Heavy page runs (6 suites or more) queue machine-wide in arrival order; a newer commit of the same branch cancels the older run.
  Evidence: check.sh:271-405; run.sh:78-156; check-queue.pl; check-queue.test.js; audit/build-and-tooling.md F1-F12
  Status: kept
- FR-TOOL-02: Page checks run on chrome-headless-shell only, each suite with its own Chrome, backend and state folder, the scripted SDK over a copy of an invented fixture tree, through `window.__plumie` and the DOM; no macOS permissions; every browser started is killed; per-suite time limits (180, 360, 600 s).
  Evidence: run.sh:128-240; cdp.mjs; test-api.js:38-89; AGENTS.md; audit/build-and-tooling.md F7-F9
  Status: kept
- FR-TOOL-03: CI on every push to main and every pull request: the Linux job runs `app/check.sh --page` (skipping macOS-only parts), the macOS job runs the shell and fast parts when shell or macOS-module files change; failure logs upload for 7 days.
  Evidence: .github/workflows/check.yml; audit/build-and-tooling.md "What each gate runs"
  Status: kept (macOS page suites: Q5)
- FR-TOOL-04: Merge guard: a check fails when a merge drops lines that a commit on either side added and no commit on either side removed, and names each file and line. It also fails a plain commit that, for one of the 10 commits before it, removes at least 10 and at least half of the lines that commit added and puts back at least half of the lines that commit removed, unless its message names the commit it undoes ("This reverts commit <hash>" or "Drops: <hash>") (Phase 2b, 2026-12-21: on main's history it flags 5191a05, the 2026-12-11 incident, and nothing else). It runs in CI on every pull request (on GitHub's merge commit) and on every push to main, before the page job, and as a fast local `check.sh` part when HEAD is a merge or a merge is in progress. It has its own test that builds a throwaway repo with a hand-resolved merge that drops a line.
  Evidence: STATE.md "Author's goals" (2026-12-11 a merge undid the tidying-up mark); audit/build-and-tooling.md B10, "Merge guard: where it would fit"
  Status: kept (new)
- FR-TOOL-05: Backend type check: a TypeScript check without emit over `app/backend/src`, `dev` and `test` runs in `check.sh` and CI and fails on any type error. Today it would report `session.ts:755` (`this.bang?.running`).
  Evidence: check.sh (no tsc, verified); app/backend has no tsconfig.json or typescript dependency (verified); STATE.md "Progress" (orchestrator verified B2)
  Status: kept (new)
- FR-TOOL-06: `npm test` in app/backend unsets the session mark (`PLUMIE_SESSION`, and `SYNOPIA_SESSION` in the window) and runs the leak guard as `check.sh` does.
  Evidence: package.json:8 (verified: `env -u SYNOPIA_SESSION` only); audit/build-and-tooling.md B1
  Status: kept (fix: audit/build-and-tooling.md B1)
- FR-TOOL-07: Page checks are robust: no suite reads backend source files as fixtures (preview and restore read `open.ts` today), no fixed `/tmp/plumie-*` or `/tmp/folder-review` folder is shared between parallel runs, screenshots go only under the state folder or one `PLUMIE_SHOTS` folder, `clickOn` reports a missed click, a standalone suite exits non-zero on failure, and page-owned timers are checked on the fake clock.
  Evidence: audit/page-suites-2a.md A1, L8; audit/page-suites-2b.md A7, B1; audit/page-suites-1.md B1, B3, B4, A9
  Status: kept (fix: the audit items named)
- FR-TOOL-08: Stale checks match current behaviour: the rail suite's header-menu check includes Change folder… and Change mode… (it cannot match chat-head.js:87 today); the asks badge check waits for the badge; count checks of sent frames tolerate unrelated sends.
  Evidence: rail.mjs:250-251 vs chat-head.js:87 (verified); audit/page-suites-2a.md B1, B8; audit/page-suites-1.md B2; audit/page-suites-2b.md B3; baseline.md (rail 108/109)
  Status: kept (fix: audit/page-suites-2a.md B1)
- FR-TOOL-09: Main is green (`app/check.sh --page` and CI) before the run takes its base, and every phase leaves it green.
  Evidence: baseline.md (backend 1 fail, page 41/48, CI red since 7b8f0cc); STATE.md Decisions 2026-12-21
  Status: kept (new)
- FR-TOOL-10: Measuring tools stay: `run.sh perf` (stream, find, bigchat with Chrome-trace budgets, opt-in, one at a time, after a load line), the memory and resources suites in `--page`, `--times`, and the manual backend probes (`perf/transcripts.mjs`, `perf/processes.mjs`) and SDK probes.
  Evidence: run.sh:211-222; cdp.mjs:113-146; audit/build-and-tooling.md F13, F19, "Performance, RAM and UI drawing"
  Status: kept
- FR-TOOL-11: Builds: `app/build.sh` makes `build/Plumie.app` (swiftc -O, Info.plist lint, icns, `config.json` with node, backend and harness paths, swapped in whole); `app/dev.sh [--script]` runs the backend on port 4727 for a browser.
  Evidence: build.sh:14-86; dev.sh:1-45; audit/build-and-tooling.md F14-F16
  Status: kept
- FR-TOOL-12: Day-job data is replaced with invented data in code, fixtures, prototypes and docs (the items in audit/web-look.md B6 and Q3, audit/docs-requirements.md S10 and Q3, audit/daemon-and-shell.md D17, audit/design-history-2.md L3), and the git history is scrubbed of it before any further push.
  Evidence: STATE.md Decisions 2026-12-21 (user); AGENTS.md "Privacy"
  Status: kept (new)

## Documents (DOC)

- FR-DOC-01: One Plumie requirements doc replaces `docs/requirements.md`, `docs/functional-requirements.md` and `docs/plumie-requirements.md`: one id scheme, each rule stated once in its current form, the dated decisions in a log, the old ids kept as back-links so code comments can be remapped; storyboards marked design history.
  Evidence: STATE.md "Author's goals"; audit/docs-requirements.md I1, I2, Q8
  Status: kept (new)
- FR-DOC-02: Docs name what the code uses: `PLUMIE_*` env names, `window.__plumie`, `build/Plumie.app`, the suite count from `run.sh`; topic docs hold each quirk with its code location by symbol, not line number.
  Evidence: audit/docs-requirements.md D3, D4; audit/build-and-tooling.md D1-D6; audit/daemon-and-shell.md D1-D16
  Status: kept (fix: the audit items named)

## Non-functional

- NFR-01: The backend event loop is never blocked longer than one 4 MiB slice read; no synchronous child process; synchronous file work on the loop is limited to small files. File preview reads, menu-cache writes and the rules assessor's reads move off the loop or are cached by mtime. Bound: one 4 MiB slice (NFR-06 of the old doc). Open: the ack delay while a 55 MB transcript opens with a result arriving; measure with `perf/transcripts.mjs` and set the bound from it.
- NFR-02: Transcript reading: 50 MB parsed in under 2 s; first view of the largest sessions 15 to 515 ms (measured in ARCH:380).
- NFR-03: Backend memory: under 200 MB RSS with the 15 largest sessions open (old NFR-09; measured 42 MB heap, 0.7% CPU idle). Open: whether old items are evicted per file; measure RSS and heap per session with `perf/transcripts.mjs` on the largest session.
- NFR-04: No backend map or buffer grows with chats closed over the daemon's life (resolved paths, made-file checks, aliases, recent rows, id waits, writer timers, assessor folders, detached runs, publisher tool starts). Per-session buffers are bounded in bytes: monitor events (today 20,000 x 4,000 characters per task), diff lines, `!` raw buffers (drop after cut), terminal history 512 KB, stderr line. Open: the monitor byte budget; measure a 30 min chatty monitor.
- NFR-05: state.json is written at most once a second and its write cost does not grow with closed chats (FR-STORE-04). Open: the write time with 500 chats and 10 drafts; measure it.
- NFR-06: Streaming: at most 20 stream frames a second (50 ms); the bytes sent for one streamed reply grow linearly with its length; only the streaming block re-renders (the flicker suite's build counter).
- NFR-07: Fan-out: each frame is serialised once for all pages; a flush costs in proportion to what changed (no full meta build and stringify for an unchanged chat; helpers' list built once per flush); the 60 s recheck touches only chats with a running or transcript-only state. Open: flush time on the 140-helper fixture; measure in a backend test.
- NFR-08: One process-table snapshot per tick serves resources, detached runs and leftovers; tree building is linear; `taskpolicy` calls run in small parallel batches. Open: idle CPU with 10 chats; measure with `perf/processes.mjs` (baseline 0.7%).
- NFR-09: Filesystem polling: per chat per second at most one stat of the main file, the helper folder read only when its stamp changed; pid-file scans have a minimum interval and read changed files only; the code-hash walk skips dev, test and dot folders while walking; a missing transcript is looked for with back-off. Open: file-system calls per second with 20 open chats; count them in a backend test with a wrapped `fs`.
- NFR-10: Idle CLIs (about 250 MB each, about 300 MB for the writer): at most one MCP idle probe per folder, closed right after its read when nothing is pending; one menu probe per folder; one writer call at a time.
- NFR-11: Page memory: only the viewed conversation keeps items; the window is 160 items (at most 200 blocks), trimmed after 1.5 s at the end with more than 320. The memory suite: JS heap under 16 MB after three GCs, cycle 10 within 10% of cycle 2, DOM nodes within 5%, listeners not more; Past draws the newest 50. Caches are bounded in bytes (the markdown cache, block signatures). Open: a renderer RSS bound (measure renderer RSS across the memory suite's cycles) and the markdown cache budget (measure hit rate and bytes on the 2,600-item chat).
- NFR-12: Page drawing: idle main-thread work under 50 ms a second with running marks (resources suite); the 1 s ticker touches only spans whose text changed; running marks animate as boxes on the compositor, never a shape inside an `<svg>`; a rebuilt mark keeps its phase; renders coalesce to at most one per animation frame; typing changes nothing in the log and lays out neither log nor panel; the box grows without a forced layout per key. Open: whether WKWebView supports `field-sizing: content`; settle with one scripted check.
- NFR-13: Opt-in budgets (`run.sh perf`, quiet machine): bigchat key at most 25 ms, wheel step 35 ms, longest task while typing 100 ms, scrolling 150 ms, streaming 150 ms, DOM nodes at the end at most 110% of as loaded; stream no task over 200 ms, stream work at most 16,000 ms, reload 1,500 ms; find longest 200 ms and total 8,000 ms on 1,200 items, longest 50 ms while typing on 3,000 items.
- NFR-14: Find starts 150 ms after the last key, works in slices of about 8 ms, and a new key cancels a running search.
- NFR-15: A page that does not read costs the daemon a bounded amount: stream previews drop past 1 MB, the socket closes past 64 MB, terminal and output appends are coalesced per tick. Open: the per-tick terminal frame size; measure a `yes` run against a paused page.
- NFR-16: Start-up: the login-environment capture takes at most 5 s; the shell waits at most 20 s for a daemon and treats a 2 s ping as slow; hello carries everything the page needs; the page snapshot (about 2.4 MB) is bounded by the checkout. Open: daemon start to ready; measure with `--times` style timing in a backend test.
- NFR-17: Motion: running things always move, linear and infinite, with no ease, alternate, pulse, fade or blink and no opacity, colour, fill or stroke animation; one cycle per 2 s (monitor 3 s, stack 1.25 s); layout tweens of about 150 ms a step (a sidebar sub-line: 300 ms, height then fade); under reduced motion nothing plays and every mark keeps its shape; a text-only change does not animate; the theme switches instantly; nothing moves on its own (the window never switches chats). Pinned by the motion and tween suites.
- NFR-18: Depth and shape: a blurred shadow only where the two main panels lie on the frame (16 px blur, 2 px down, `rgba(6,12,20,.30)`, dark `rgba(0,0,0,.65)`) and on overlays (Actions list, image viewer, drag copy); every inner element raised by hard edges only (1px border, `--raise`, `--hi`, `--lo`, `--bevel`); no thick or coloured left edge on any card (prompt bands are bands, not cards); 1px lines; no ALL CAPS; shape carries meaning (dashed square for a gone file, change bars in the preview, distinct marks). Plum frame `#462F40` light, `#20171E` dark, dark cards `#312A2F` (decision 26), content on light cards, the frame with the sidebar the darkest surface in dark mode, status colours keep their contrast on the frame. Pinned by the dark suite.
- NFR-19: Platforms: macOS 26 or later (Info.plist; the true floor is unverified), Node 22.13 or later with type stripping; the page is plain ES modules with no build step, no import cycles and no `window` writes outside test-api.js; fonts are bundled and the app fetches nothing from the network; checks run on macOS and on Linux CI.
- NFR-20: Security: localhost only, a 64-hex token, strict CSP, state folder 0700 and files 0600, only http and https links open, logs carry error names and never request URLs or tokens.
- NFR-21: Reliability: one failing handler, flush or child command never stops the others; the page reconnects by itself; every action ends in an ack or a failure within 15 s; a crash ends every owned process.
- NFR-22: Soft real-time paths (streaming text, terminal output, running marks, live timers) never wait on backend file or process I/O; there is no hard real-time path.

## Constraints from external systems

- CON-SDK-01: `options.env` replaces the environment; spread `process.env` first. See docs/Agent SDK.md.
- CON-SDK-02: Live state events need `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1` (undocumented); without it status falls back to send and result.
- CON-SDK-03: `interrupt()` is typed with no argument; `{cancelQueued:true}` works when init lists `interrupt_cancel_queued_v1`.
- CON-SDK-04: With a custom `spawnClaudeCodeProcess` the SDK never calls `Options.stderr`; the SDK's signal aborts only after a stdin-EOF grace of about 2 s.
- CON-SDK-05: `sessionId` cannot be combined with resume unless forking; resume with another cwd keeps the id and the old file, only resume plus forkSession plus a new cwd makes a new id; the SDK has no `/cd`.
- CON-SDK-06: Approving ExitPlanMode does not restore the earlier mode; `updatedPermissions` setMode is needed.
- CON-SDK-07: A bare skill is hidden by `settings.skillOverrides {name:'off'}`; a deny rule hides the plugin copy too; bare agents only by `Agent(name)` deny.
- CON-SDK-08: An appended system prompt needs the `claude_code` preset with `snapshot:false`, else a resumed session ignores it.
- CON-SDK-09: Command descriptions come HTML-escaped; `__` names are internal; `workflow-launch-exec` is server-only (still listed: unverified).
- CON-SDK-10: `shouldQuery:false` messages merge into the next querying one; `backgroundTasks()` with no id returns true even when nothing moved; `tool_progress` carries elapsed seconds only; `task_started` reaches only the process that runs the task, about 2 s in.
- CON-SDK-11: The Stop hook gives `session_crons`, also for helpers (`agent_id`); scheduled tasks fire only while a process runs.
- CON-SDK-12: `claude mcp login` refuses without a TTY (run under `/usr/bin/script -q /dev/null` with stdin `/dev/null`); reconnecting an `sdk` or disabled server throws; the first `mcpServerStatus()` after `query()` can be empty.
- CON-SDK-13: The SDK hides its package.json through `exports`; the platform package `@anthropic-ai/claude-agent-sdk-<platform>-<arch>/claude` holds the bundled CLI. Pinned SDK 0.3.330.
- CON-CC-01: Transcripts live at `~/.claude/projects/<folder>/<sid>.jsonl`, helpers at `<sid>/subagents/agent-<id>.jsonl` plus `.meta.json`; the folder name is never rebuilt; the file appears about 1 s after init. See docs/Claude Code transcripts.md.
- CON-CC-02: Plan approval rewrites the session file (shrink, new inode, or the same inode rewritten); a change only in the middle is missed.
- CON-CC-03: One assistant record holds one content block; records of one response share `message.id`; `toolUseResult` describes the first tool_result only and an SDK-driven CLI writes none in a helper's records.
- CON-CC-04: Wording the reader depends on is CLI text that can change silently: interrupt markers, auto-mode denial and unanswered-permission prefixes, `<tool_use_error>`, background task id phrases, "is waiting on its own background work".
- CON-CC-05: An SDK-driven CLI writes no turn end unless a Stop hook ran; the interactive CLI writes `stop_hook_summary` then `turn_duration`.
- CON-CC-06: A foreground Bash's output file is `/tmp/claude-<uid>/<slug>/<sid>/tasks/<task>.output` (not `os.tmpdir()`), only while it runs.
- CON-CC-07: `/rename` writes custom-title, agent-name, two queue-operations, a caveat and the command; a message sent during a turn lands as a `queued_command` attachment with its own uuid, a long one cut with "[cut: message continues]".
- CON-CC-08: Pid files `~/.claude/sessions/<pid>.json` are undocumented: `procStart` is UTC; SDK children write `entrypoint: sdk-ts`; `name` appears 8 to 20 s after start; a CLI started with inherited `CLAUDE_CODE_*` variables writes none. See docs/Claude Code terminals.md.
- CON-MAC-01: `open(2)` O_EXLOCK is 0x20 (absent from Node's constants); `writeFileSync` modes are masked by the umask. See docs/macOS.md.
- CON-MAC-02: `ps -o lstart` depends on locale and zone (use `LC_ALL=C TZ=UTC`), has whole seconds; `ps -E` shows no environment for shells; `ps` shows stopped as `T`; a stopped process with a handler dies on SIGTERM only after SIGCONT.
- CON-MAC-03: `footprint -j` cannot write to stdout and exits 66 for no pid; `taskpolicy -b/-B` is per pid and children inherit it.
- CON-MAC-04: The app ignores SIGTERM and ignored signals pass through posix_spawn (reset them); a Dock-started app gets launchd's short PATH.
- CON-MAC-05: `script(1)` cannot take a socket as stdin; it sends `^D` when its stdin ends; its pty child dies when it exits.
- CON-MAC-06: Reading protected folders (Desktop, Documents, Downloads, Pictures, Music, Movies, iCloud, Library) raises a privacy prompt; `fs.watch` merges or drops events; `/usr/bin/sips` scales PNG, JPEG and WebP; the memory-pressure source has no current-level read.
- CON-WK-01: An Enter or letter key left to WKWebView makes AppKit beep; a clicked button is not focused, so blur never fires; HTML5 drag is unreliable on buttons; shapes inside an `<svg>` restyle on the main thread; a blurred shadow and a fixed grain repaint with the content under them; http://127.0.0.1 is a secure context for the clipboard; the page cannot see the 12/24-hour setting. See docs/WKWebView and AppKit.md.
- CON-BAT-01: bat has no GitHub Dark theme (Coldark-Dark is used); Ubuntu installs it as `batcat`; `COLORTERM=truecolor` forces 24-bit colour.
- CON-CHROME-01: Headless Chrome drops the first key after a load, gives hidden pages no frames, cannot emulate `(hover: none)`, rounds glyph advances on Linux; Ubuntu 24.04 AppArmor blocks it without the sysctl lift; Google Chrome.app takes focus even headless. See docs/Page checks.md.
- CON-NODE-01: `node --test` needs a glob, not a folder (22.13); `crc32` from `node:zlib` needs 22.2; `vm.SourceTextModule` needs `--experimental-vm-modules`.

## Dropped

- DROP-01: The Synopia identity and the two-repo backend: `DEFAULT_APP = 'Synopia'`, the `--app` switch (after the window of Q2), `same-backend.sh`, "Working on Synopia". Reason: Synopia is deprecated (STATE.md, 2026-12-21).
- DROP-02: The typed sign-in refresh (`creds.ts`, `creds` frames and their replay on hello, `credsSave`, `credsCancel`, the `refreshing` status, the resume after a refresh, the per-folder refresh migration). Reason: Synopia-only; Plumie's page has no UI for it and ignores the frames (main.js:153; PR section 4; audit/docs-requirements.md S1; audit/seams.md D5). Its bugs audit/backend-sdk.md B2, B3, B13 go with it.
- DROP-03: Unused protocol and state paths: page frames `listFolders`, `completeFolder`, `fileRead` (verified: no page sender); server frames `folders`, `completion`; `files.ready` and the review count of made files; UI-state fields `mode`, `openBg`, `diffs`. Reason: dead, kept only for Synopia's page (audit/seams.md L1-L3, D3, D4; audit/web-log.md D4).
- DROP-04: Keyboard modes and single-letter keys (b,b; f,f; x,x; j/k; g/G). Reason: dropped by PR section 4; the checks that pin their absence stay. The `data-fg` attribute stays only as a check hook.
- DROP-05: "Ready for you", "Done reading", "Copy file", the sidebar file count and the Dock count of files. Reason: decision 4 (2026-12-04).
- DROP-06: PRs and tab name in the header, the closing note, the first-grouping suggestion, the signed-out banner, setup checks. Reason: PR section 4; R and FR mark the rest `future`.
- DROP-07: The open-items ledger and keeper. Reason: tried and reverted 2026-11-27 (audit/design-history-1.md F7).
- DROP-08: The `wait_on` tool and arrowhead pointer. Reason: rejected 2026-11-30, never built (audit/design-history-2.md F6).
- DROP-09: `prototype/app.html` as the look's source of truth. Reason: app.css is about 40 places ahead and is the working look (audit/web-look.md D8, D9, "Drift"); conflict C20.
- DROP-10: Dead code: `isOurs` (agent-tools.ts:194), `outFrom` (bg-view.js:37), `blurTerm` and `sendKeys` (term.js:111-112), `Transcripts.pathOf`, `Tailer.catchingUp`/`skipped` outside tests, `format.js ago`, the shell-view branch of scroll.mjs, the `startIdle` hook moves to the scripted SDK's side. Reason: no caller (verified for the first four; audit/backend-transcripts.md L1-L5; audit/web-log.md L4, L5; audit/page-suites-2b.md L1).

## Conflicts settled

- C1: Background panel. Decision 1 ("no side panel") vs the code's panel beside the chat with Show/Hide on the background line (rail.js:168-180) and the rail suite. Winner: the code.
- C2: Quit. P9.2 (Quit asks "Claude is still working on 2 chats") vs R2.8, FR-PLAT-06 and the code (⌘Q quits only the app, no question; Menus.swift:19). Winner: the code.
- C3: Self-update. PR section 4 lists it as dropped; the code, README.md:30 and DEVELOPMENT.md:15 have it. Winner: the code.
- C4: Bundled harness and rules card. Decision 2 and PR section 4 drop them; the code ships both, the menu and harness suites pin them, and decision 25 (2026-12-04, "we should not really lose functionality") is later. Winner: the code.
- C5: "For review: " prefix. Decision 4 (2026-12-04) says Plumie doesn't ship it; P3.20 and decision 55 (2026-12-10) build the Reports to read cards on it, as the code does. Winner: decision 55 and the code.
- C6: A report's fold. P3.9 and the chat storyboard say "Read it"; the code says "(click to read)" (transcript.js:443). Winner: the code.
- C7: Folder flow. Decisions 10, 45, 46, 47, 57 in turn. Winner: decision 57 (2026-12-10).
- C8: Answered cards. R6.7, then decision 50, then its 2026-12-17 amendment (answered permission as one fold line). Winner: the amendment.
- C9: Send now. The chat storyboard's heading "Claude reads this next" vs decision 34 amended 2026-12-10 (button alone). Winner: the amendment.
- C10: Actions and slash. Decision 39 (2026-12-08), then decision 61 (2026-12-17, `/mcp` and `/cd` back). Winner: decision 61.
- C11: Model choice. Decisions 18, 28, then 31 (2026-12-04, "Change model…" in the menu). Winner: decision 31.
- C12: New chat's mode. R6.5 and Q6 (the user's mode) vs decision 58 (2026-12-13, Auto). Winner: decision 58.
- C13: Rename. Decision 37 (sent to Claude) vs decision 49 (2026-12-09, never sent). Winner: decision 49.
- C14: Files list. Decisions 24, 35, then 38 (2026-12-08, every list folded); the files storyboard is older. Winner: decision 38.
- C15: Status words. R ("Retrying, attempt 4 of 10", "Compacting context", "No updates for 16 min") vs PR and the code ("Trying again (4 of 10)", "Tidying up a long chat", "No sign of progress for 16 min"). Winner: PR and the code.
- C16: Writer under pressure. R2.9 ("none under memory pressure") vs FR-RES-04 (2026-12-14, only forced pressure) and the code. Winner: FR-RES-04.
- C17: Signed-out wording. P1.3, the connections storyboard, R8.2 and P8.2 differ. Winner: the code ("You're signed out of Claude, so this message wasn't answered."; row "Signed out, N min").
- C18: The menu before the first message. The header storyboard greys items; PR (decisions 47, 57) and the code remove them except a greyed Copy session ID. Winner: PR and the code.
- C19: Stop on a scheduled task. The chat storyboard draws one; decision 20 and the code have none. Winner: decision 20.
- C20: Source of the look. AGENTS.md names prototype/app.html; app.css is the working look. Winner: the code.
- C21: Repo visibility. AGENTS.md says public at the predecessor's name; README.md and STATE.md (2026-12-21) say private `neaf/plumie`. Winner: STATE.md. The privacy rule still applies (FR-TOOL-12).
- C22: Shadows on overlays. AGENTS.md allows a blurred shadow only under the two main panels; R11 lets overlays keep theirs, as the code does (app.css:425, :436, :606). Winner: R11 and the code, written into NFR-18.
- C23: Header shape. The header storyboard recommends option C; decision 28 picked option A. Winner: decision 28.
- C26: Dock badge. FR-PLAT-11 counts needs plus review; the shell passes `--badge needs`. Winner: the code.
- C29: Tidy-up mark. Shrinking rings in the storyboards vs four stacking blocks (decision 60, 2026-12-17) in the code. Winner: decision 60.
- C30: Unread. The unread storyboard's option C adds a sidebar dot; R5 and the code have the divider only. Winner: the code.
- Not settled: the theme control (Q4) and the Attach button (Q1), where the code and a current requirement disagree and no dated decision chooses.

## Refuted audit findings

- audit/backend-server-tests.md F50 (back-pressure at 64 KB soft and 1 MB hard): those are the tests' overrides; production is 1 MB and 64 MB (server.ts:20-21; audit/seams.md D7).
- audit/web-app.md B1, the visible part ("every running mark restarts its spin phase"): marks.js:88-107 pins each animation's startTime to 0 and the motion suite checks a mark's phase across `render('side')`. The rebuild cost and the loss of hover and focus stand (FR-SIDE-07).
- audit/web-log.md F29 and Q1 (`data-fg` unclear, likely legacy): the "Send to background" button it serves is live (composer.js:312 `data-box="bg"`; background suite F3); only the CSS hook is missing.
- audit/web-log.md F30 (`aside` unclear): Send now's interrupt route reaches it (session.ts:107-111; audit/page-suites-2b.md F45).
- audit/docs-requirements.md D9 (unclear whether the side panel is built): rail.js:168-180 builds `.rail` beside the chat.
- audit/docs-requirements.md D11 and S9 (self-update dropped): built (daemon.ts:72-210; Menus.swift:17).
- audit/docs-requirements.md D10 (unverified whether Quit asks): Menus.swift:19 binds Quit to plain `terminate`.
- audit/daemon-and-shell.md A3 (the rules choice stored as the literal `synopia`): under the shell the value is `APP.id`, `plumie` (store.ts:35; rules.js:26; the shell passes `--app Plumie`).
- audit/backend-session.md X20 (state.json `rules` already hold `mcp__synopia__*`): Plumie writes `mcp__plumie__*` (identity.ts `mcpServer: id`); only transcripts of chats Synopia drove hold the old name.
- audit/page-suites-2.md "Bugs: none confirmed": the rail suite's header-menu check cannot match chat-head.js:87 (audit/page-suites-2a.md B1, verified).

## Open questions

### Answers (author, 2026-12-21)

- Q1: B. Drop "Attach" from P3.1 and P3.2; paste and drop stay the ways to attach.
- Q2: B. Remove the old switches and the `SYNOPIA_SESSION` mark at once (FR-REN-02, FR-REN-03). Old names inside transcripts are still read.
- Q3: A. The newest 500 closed chats keep their saved entries (FR-STORE-04).
- Q4: A. Keep the theme switch as it is in this run; P8.7 comes later as its own change.
- Q5: B. The macOS-only page suites stay local (`app/check.sh --page`).
- Q6: A. Leave the three undecided storyboard ideas out.
- K1-K10: run each check in the test-harness phase; fix the ones that reproduce in the phase that owns the code.

### Author decisions (as asked)

- Q1: The "Attach" button. P3.1 and P3.2 name an "Attach" button on the box row; the code has none, and PR's own key table says images attach by ⌘V or drop (plumie-requirements.md:75). [A: add an Attach button that opens the Mac's file picker / B: drop "Attach" from P3.1 and P3.2 and keep paste and drop], recommended: B for this run, since the run keeps current behaviour; add the button later as its own change.
- Q2: Compatibility window for the old names (FR-REN-02, FR-REN-03): how long the daemon keeps parsing `--app`, `--fake`, `--dry-open` and recognising `SYNOPIA_SESSION`. [A: until the first daemon handover after the rename, then remove in a later change / B: remove at once / C: keep for ever], recommended: A. The `<synopia-moved` tag and `mcp__synopia__*` names are read for ever either way, since they live in transcripts.
- Q3: How many closed chats keep their saved data (title history, model, status, end times, rules) for reopening (FR-STORE-04). [A: the newest 500 closed chats / B: drop at close / C: keep all], recommended: A.
- Q4: The theme control. P8.7 asks for three labelled choices (Light, Dark, Match my Mac); the code has one switch that flips the theme, and Alt-click goes back to following the Mac, which principle 2 ("nothing hides behind a modifier-click") and PR section 4 (Alt-click dropped) forbid. [A: keep the code as it is in this run and build P8.7 later / B: build the three choices in this run], recommended: A.
- Q5: The macOS-only page suites (`!` commands, detached processes) run only on the author's Mac today; no CI job runs them. [A: add a macOS CI job that runs them when their files or the page change, at 10x minutes / B: keep them local], recommended: B, since `app/check.sh --page` runs them before each merge.
- Q6: Three storyboard ideas never decided or built: a "Paused to read your messages" line after Send now, a "Looking at 1 image" live word, a "Claude version set to …" line after a model pick (audit/plumie-storyboards.md C2-C4). [A: leave them out / B: add the first two], recommended: A.

### Checks to run (unverified findings)

Each: [fix if the check reproduces it / leave as is], recommended: run the check in the test-harness phase and fix what reproduces.

- K1: audit/backend-sdk.md B1: does a failed CLI spawn (bad path, EACCES) throw an uncaught exception? Check: spawn a missing command through `cliSpawner` and watch for `uncaughtException`.
- K2: audit/backend-sdk.md B6: does `cliRunner` hang when `/usr/bin/script` cannot spawn? Check: run it with the script path pointing at a missing file on Node 22.
- K3: audit/backend-transcripts.md B6: does a throw inside the per-second look crash the daemon through `unhandledRejection`? Check: make `attach` throw in a backend test.
- K4: audit/seams.md B3: after `/clear` with a carried helper open, do page and backend agree on the view? Check: fixture with a carried helper, `/clear`, compare the `items` frames' agent with the page's `view()`.
- K5: audit/backend-server.md B8: can `server.close()` exit before closing sockets when no client closes? Check: a server test with a client that never closes.
- K6: audit/plumie-storyboards.md B4: does Esc with the chat menu open stop Claude? Check: a page check opens the menu during a turn and presses Esc.
- K7: audit/web-log.md B8: does the mark time tip hide when the pointer leaves the window in WKWebView? Check: show a tip, move the pointer out (in the app, by hand or a scripted WKWebView probe).
- K8: audit/web-look.md B1: does the preview's right-to-left path reorder a leading slash? Check: one screenshot of a preview with `/tmp/x/file.ts`.
- K9: audit/daemon-and-shell.md A6: is an in-place edit of a bundled agent file seen by the bundle watch? Check: edit `build/agents/x.md` in place and wait for `harness.reloaded`.
- K10: audit/backend-status.md A2: can `Client.send` throw during a flush? Check: read server.ts `send` and add a test with a closed socket.
