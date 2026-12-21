# Docs plan

Plumie, 2026-12-21. The target doc set follows the rearchitect docs style: README, one requirements doc, one architecture doc, one topic doc per external system, an AGENTS.md under 60 lines. Fates come from audit/docs-requirements.md, audit/design-history-1.md, audit/design-history-2.md, audit/plumie-storyboards.md and audit/web-look.md. "Stage 6" means the orchestrator's cleanup after the last phase. Day-job data in any file is replaced in the phase named (Phase 26 for everything not touched earlier) and then scrubbed from history (Phase 27); the items are audit/web-look.md B6 and Q3, audit/docs-requirements.md S10 and Q3, audit/daemon-and-shell.md D17, audit/design-history-2.md L3.

## Fate of every current doc

| Current doc | Fate | Target |
|---|---|---|
| README.md | keep, rewrite at Stage 6: what Plumie does, build, run, test; takes DEVELOPMENT.md's build and run steps; no Synopia | README.md |
| AGENTS.md | Phase 2 updates the pass lines and adds the merge guard; Phase 8 drops "Working on Synopia" and the same-backend lines; rewrite under 60 lines at Stage 6 (commands plus pointers) | AGENTS.md |
| DEVELOPMENT.md | Phase 1 moves its facts (env names, state folder recipe, harness pin) into topic docs; fold the rest into README.md, delete at Stage 6 | README.md, docs/Daemon files.md, docs/Page checks.md |
| LICENSE | keep | LICENSE |
| docs/requirements.md | Phase 26 replaces day-job data; fold at Stage 6 (FR-DOC-01) | docs/requirements.md (Plumie) |
| docs/functional-requirements.md | Phase 26 replaces day-job data; fold at Stage 6, delete | docs/requirements.md |
| docs/plumie-requirements.md | fold at Stage 6 (its dated decisions become the decisions log), delete | docs/requirements.md |
| docs/architecture.md | Phase 1 moves its external facts into topic docs; rewrite at Stage 6 from architecture.md | docs/architecture.md |
| docs/Agent SDK.md | keep, Phase 1 rewrite to the topic-doc rules (quirk in four parts, code location by symbol, Plumie names) | docs/Agent SDK.md |
| docs/Claude Code transcripts.md | keep, Phase 1 rewrite (Synopia to Plumie, the moved-line names of FR-REN-04, fixture rules incl. `@TASKS@`) | docs/Claude Code transcripts.md |
| docs/Claude Code terminals.md | keep, Phase 1 rewrite | docs/Claude Code terminals.md |
| docs/Daemon files.md | keep, Phase 1 rewrite (handover, the one refused handover after the rename) | docs/Daemon files.md |
| docs/macOS.md | keep, Phase 1 rewrite; the day-job item of audit/daemon-and-shell.md D17 is replaced there | docs/macOS.md |
| docs/WKWebView and AppKit.md | keep, Phase 1 rewrite (plum frame, not slate); Phase 22 adds the `field-sizing` result | docs/WKWebView and AppKit.md |
| docs/Page checks.md | keep, Phase 1 rewrite; Phases 3 to 5 add budgets and check rules; suite count named from `run.sh`, not hand-written | docs/Page checks.md |
| (new) docs/bat.md | Phase 1: CON-BAT-01 and preview.ts quirks | docs/bat.md |
| (new) docs/Merge guard.md | Phase 2: the algorithm, git facts it relies on, where it runs | docs/Merge guard.md |
| prototype/app.html | delete in Phase 26 (open question 4, default A; holds day-job data, web-look B6) | none (tag keeps it until the scrub) |
| prototype/menu.js | delete in Phase 26 with app.html | none |
| prototype/shell-inventory.md | Phase 1 moves its Claude Code facts to docs/Claude Code transcripts.md and docs/Agent SDK.md, then deletes it | topic docs |
| prototype/shell-storyboard.html | delete at Stage 6 (choices are in R7.1, R7.2, FR-VIEW-05; record in the decisions log) | decisions log |
| prototype/open-items-design.md | delete at Stage 6 (reverted feature, DROP-07); keep the reversal line in the decisions log | decisions log |
| prototype/open-items-storyboard.html | delete at Stage 6 | none |
| prototype/queued-storyboard.html | delete at Stage 6 (superseded by FR-BOX-07) | none |
| prototype/status-storyboard.html | delete at Stage 6 (superseded; rejected motions go to the "do not bring back" list) | requirements "Not planned" |
| prototype/kind-storyboard.html | keep as design history with a banner (open question 6, default A) | prototype/kind-storyboard.html |
| prototype/needs-you-storyboard.html | keep as design history with a banner | same |
| prototype/composer-storyboard.html | keep as design history with a banner | same |
| prototype/folders-storyboard.html | keep as design history with a banner | same |
| prototype/table-storyboard.html | Stage 6: confirm its rule (design-history-2 D1) is in the requirements doc, then delete | requirements |
| prototype/unread-storyboard.html | Stage 6: confirm the 1 s seen rule is in the requirements doc (FR-UI-04), then delete | requirements |
| prototype/working-shell-storyboard.html | Stage 6: note design-history-2 D2 in the decisions log, then delete | decisions log |
| prototype/storyboards/conflict-card-storyboard.html | delete at Stage 6 | none |
| prototype/storyboards/depth-storyboard.html | Stage 6: rejected depth options into the requirements doc, then delete | requirements |
| prototype/storyboards/depth/index.html and shots/ | delete at Stage 6 | none |
| prototype/storyboards/icon-storyboard.html and icon/ | delete in Phase 26 (its day-job reference, design-history-2 L3) | none |
| prototype/storyboards/restyle/compare.html and shots/ | delete at Stage 6 | none |
| prototype/storyboards/waiting-on-background-storyboard.html | delete at Stage 6 (DROP-08) | none |
| prototype/storyboards/working-vs-running-storyboard.html | Stage 6: the 3 s rule and its rejections into the requirements doc, then delete | requirements |
| prototype/plumie/*-storyboard.html (7) | keep as design history; Stage 6 adds one banner each ("design history; docs/requirements.md wins") instead of the hand-copied notes | same |
| .ai-notes/README.md | keep, Stage 6 drops the Synopia line and lists the areas | same |
| .ai-notes/app/README.md, sessions.md | delete at Stage 6 (handover of the 2026-11-24 run, stale) | none |
| .ai-notes/plumie/backend-port.md, sessions.md | delete at Stage 6 (porting recipe for Synopia, stale) | none |
| .ai-notes/rearch/* | run state; Phase 26 replaces the day-job strings quoted in audit/docs-requirements.md (S10, Q3), audit/web-look.md (B6), audit/daemon-and-shell.md (D17) and audit/design-history-2.md (L3) with neutral words | same |
| app/backend/test/fixtures/harness/**/*.md | keep (test fixtures, invented) | same |
| app/web/fonts/*/OFL.txt | keep (font licences) | same |
| app/harness/bundle/** | out of scope (pinned external plugin) | same |
| protocol.js inline field notes | Stage 6 moves the dated history in its comments (VERSION list, decision numbers) to docs/architecture.md "Protocol"; the schema keeps one-line field notes | docs/architecture.md |

## Code comments

Each phase applies the docs-style comment rules to the files it touches: comments say why, link the topic doc section, and drop Synopia comparisons, dated history, decision and finding ids that the fold renumbers (the fold keeps old ids as back-links, FR-DOC-01). A code comment that holds an external fact keeps a one-line pointer to the topic doc, which Phase 1 fills first.

## Target docs

- `README.md`: what Plumie is, requirements (macOS 26, Node 22.13), build (`app/build.sh`), run (`app/dev.sh`), test (`app/check.sh`), the bundled harness.
- `AGENTS.md`: under 60 lines: read-first list, commands, the rules for every change (page plain ES modules, adapters and topic docs, visual rules, privacy). No Synopia.
- `docs/requirements.md`: Plumie's one requirements doc: one id scheme, each rule once in its current form, old R, FR and P ids as back-links, a dated decisions log, a "Not planned" list (written at Stage 6 from `.ai-notes/rearch/requirements.md`).
- `docs/architecture.md`: modules, data flow, concurrency, interfaces, protocol, state ownership (from `.ai-notes/rearch/architecture.md`).
- `docs/Agent SDK.md`: the SDK and the bundled CLI as Plumie uses them: options, spawn, control calls, MCP, menu probes, the writer one-shot (CON-SDK-*).
- `docs/Claude Code transcripts.md`: transcript and helper files, record shapes, wording the reader depends on, Plumie's own context lines (CON-CC-01 to -07).
- `docs/Claude Code terminals.md`: pid files and terminals, take-over (CON-CC-08).
- `docs/Daemon files.md`: daemon.json, the lock, daemon.log, exit codes, handover, state folder layout.
- `docs/macOS.md`: process listing, signals, footprint, taskpolicy, script, sips, privacy folders, memory pressure (CON-MAC-*).
- `docs/WKWebView and AppKit.md`: the web view, title bar, zoom, keys and focus, drawing costs (CON-WK-01).
- `docs/bat.md`: bat themes, the Ubuntu name, colour depth, failure fallback (CON-BAT-01).
- `docs/Page checks.md`: chrome-headless-shell, suites, the queue, CI, budgets, rules for writing a check (CON-CHROME-01, CON-NODE-01).
- `docs/Merge guard.md`: what counts as a lost line, the git commands used, CI and local runs.
