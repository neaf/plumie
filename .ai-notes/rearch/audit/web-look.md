# Audit: web-look

Scope: the look layer (CSS, grain generator) and the prototype that is the look's reference. Read-only; no checks run. Class names were matched against `app/web/js` with grep only.

## Coverage
| File | Lines | Read fully |
|---|---|---|
| app/web/css/app.css | 1497 | yes |
| app/web/css/dark.css | 129 | yes |
| app/web/css/preview.css | 43 | yes |
| app/web/img/grain.mjs | 39 | yes |
| prototype/app.html | 2002 | yes |
| prototype/menu.js | 411 | yes |

## Functional behavior
- F1: Three stylesheets load in order app.css, preview.css, dark.css (app/web/index.html:11-13). Dark overrides win by prefix `:root[data-theme="dark"]` (dark.css:1-6). Active.
- F2: Light/dark by `<html data-theme>` set by theme.js and the sidebar switch; dark.css only re-points variables plus a list of overrides for hard-coded light tints (dark.css:18-129). The switch itself (`.theme-btn`) is styled in dark.css:9-15, so the file holds light and dark UI. Active.
- F3: Frame plus cards look: plum frame `--frame` with grain on `html` (app.css:1110), sidebar transparent on the frame (1117), conversation and background panels as white cards with one soft blurred shadow drawn by `.conv::before/::after` (1152-1163). Active.
- F4: Open session is a tab of card colour with 10px left radius running into the conversation card (1145-1148, 1196-1197). Active. The `.cap` corner pieces are hidden (`display:none`, 1197) but still rendered by sidebar.js? Unclear: `.cap` spans exist only if JS emits them. Unverified.
- F5: Running marks are inline SVG boxes animated with `transform`, linear infinite, one period `--mark-period` 2s, monitor 3s, stack 1.25s (app.css:13-15, 659-664, 745-756). Reduced motion stops them (682, 757). Active.
- F6: Transcript is mono 12px, gutter marks placed by `--dot-lift` 0.084em (802-807), 150ch measure with full-width bands (110-111, 182). Active.
- F7: Prompt bands: your message (blue 2.5px edge), setting (violet), bash (pink), queued (opacity .5), "Send now" pill absolutely placed (182-209). Active.
- F8: Responsive: rail drops under the chat at 990px, whole app stacks at 684px (1062-1074, 1163-1164). Active.
- F9: Title bar: `html.in-app:not(.fullscreen)` sets `--titlebar: 28px`; the shell overrides inline with measured height (1056-1060). Active.
- F10: Fonts bundled, `font-display: block` (app.css:7-11). Active.
- F11: Preview: file preview over the main area with sticky line-number gutter, change bars, find highlights via CSS Custom Highlight API (preview.css:15-27, 22-23, 42-43). Active.
- F12: Asks/permission/plan card styling scoped to `:is(.qa-card,.ans-card).ask` (app.css:1407-1497). Active.
- F13: grain.mjs writes a deterministic 256px RGBA tile (seeded xorshift, triangular noise, dark/light specks, alpha only) to img/grain.png. Run by hand; not in any build step (grep: referenced only in docs and comments). Active tool.
- F14: prototype/app.html is a static look reference; fed by transcripts.js and menu.js built by app/web/dev/build-proto-fixture.ts (compare.sh:5). Experimental/reference only. Not shipped.
- F15: prototype/menu.js is fixture data in the shape of `supportedModels()`/`supportedCommands()` (menu.js:1). Reference only.

## External facts and quirks
- X1: WKWebView repaints a blurred shadow and a `fixed` grain with the content under it, so the grain sits on the root's own fixed background and the panel shadows live on `will-change: transform` pseudo-elements. Symptom: repaint cost on every text change in a panel. Workaround: app.css:1107-1110, 1153-1160. Source: code comment citing docs/WKWebView and AppKit.md; not re-verified here (unverified: read that doc and measure with Web Inspector's paint flashing).
- X2: `html { image-rendering: pixelated }` is inherited by every image, so body resets it to `auto` (1110-1114). Source: code.
- X3: Grain tile is 256px shown at 128 CSS px, so one tile pixel per device pixel on a 2x display (grain.mjs:2-3, app.css:1105). On a 1x display it is downsampled with nearest-neighbour. Source: code.
- X4: macOS hides native scrollbars, so the plan box draws its own track and thumb (1450-1462). Source: code comment.
- X5: Mono font is JetBrains Mono NL (no ligatures) from release v2.304 `fonts/ttf` because no NL web font exists; Atkinson Hyperlegible Next from googlefonts at 7925f50 (app.css:2-6). Source: code comment.
- X6: `.ind` mark box clips `.v-stack` at the box edge (658) and the moving part must be its own `<svg>` so the compositor runs it (742-744). marks.js:10 `MOVE` builds those boxes. Source: code.
- X7: Features relied on: `:has()`, `subgrid` (966), `lh` unit (387), `::highlight()`, `container-type: size` (199), `contain: strict`. Minimum macOS/WebKit version not stated anywhere in these files. Unverified; check app/shell deployment target.

## Doc and code inconsistencies
- D1: app.css:278 says "no control shows only on hover" (Plumie P3.7); app.css:408-413 (thumbnail ✕, opacity 0 until hover) and 1223-1225 (group Edit, opacity 0 until hover) hide controls until hover, each with a `@media (hover: none)` fallback and a decision number (48, 52). The decisions win; the comment at 278 is too broad. Doc side changes.
- D2: app.css:1049-1055 says the shell's native drag strip is 270px "kept in sync with sidebarWidth in TitleBar.swift". `.app { grid-template-columns: 270px }` (45) repeats it. Nothing in CSS reads one value. Two copies.
- D3: app.css:1-2 header "Sizes are 81% of the first draft" and prototype/app.html:14 same: historic, no behaviour.
- D4: app.css:327-329 says Files rows mirror "Synopia's Files changed row"; Synopia is deprecated. Comment side changes.
- D5: app.css:1084 and prototype/app.html:785 say plum was chosen "to tell Plumie from Synopia". Reason is moot once Synopia is gone; keep the date and the plum decision, drop the contrast.
- D6: app.css:1076-1082 "the restyle: every rule above stays, these come after it and win by order". True, and it means large parts of the first half are dead overrides (see L2). The comment hides the cost.
- D7: prototype/app.html:12 loads Google Fonts; app.css:2-6 and architecture.md:150 say "no Google Fonts". Prototype side changes (or the prototype is retired).
- D8: prototype/app.html:96-98, 133, 281, 507: uses cards with `inset 3px` coloured left edge, sticky queue block, hover-only copy button, 270px rail, `.c-drift`. AGENTS.md rule: "no thick or coloured left edge on any card", app.css has the opposite on each. AGENTS.md says prototype/app.html is the source of truth for the look, so AGENTS.md is stale on this point or the prototype is. See "Drift" below.
- D9: AGENTS.md first bullet says Plumie docs and `prototype/plumie/*-storyboard.html` win over Synopia's; but app.css:1-1497 shows that the look has moved on from prototype/app.html in about 40 places. Name the real source of truth.

### Drift: app/web/css/app.css vs prototype/app.html
- Rail width: 320px (app.css:76) vs 270px (app.html:86).
- Mark system: app.css has the SVG kind marks, period variable, `.v-stack`, `.rl`; app.html also has dozens of old marks (`.arc`, `.sat`, `.radar`, `.orb`, `.hg`, `.cr`, `.spinner`, `.ping`, stripes `.bar.st-running`, app.html:293-475) with mixed speeds (.6s to 3s), contradicting one speed for every mark.
- Queue: app.css:196-209 not pinned, Send now pill; app.html:133 `.qpin` sticky with background.
- Copy button: always drawn (app.css:277-289) vs hover opacity (app.html:153-162).
- Cards: neutral with 1px border (app.css:547-557) vs `inset 3px` coloured edge (app.html:507), later overridden at 878.
- Missing from prototype: `.conv::before/::after` shadow layers, `.fxs` files, `.hm` header menu, `.c-split`, `.conns`, `.cr`, `.eline`, `.past-panel`, `.fo`, `.g-edit`, `.ask` card block, `.ans-card`, `.peer-card`, grain on `html fixed`, dark theme switch, `.runrow`, `.term-box`, `.bgline`.
- Only in prototype: `.summary`, `.c-drift`, `.g-why`, `.g-proc`, `.gagg`, `.qsteps/.qstep/.qo/.qrev` (old question card), `.mode` and `body[data-mode]` vim modes (app.html:678-683, 1911-1949), `.demo-tag`. Vim modes are gone from the app (app.css:926 says "no keyboard modes").
- Grain: app.html:802 `html, body {background: grain, frame}` with `image-rendering` on body vs app.css:1110 `html` fixed only.
- Title bar, `--titlebar`, responsive `.open-list` placements: only in app.css.

## Assumptions to revalidate
- A1: Sidebar width 270px baked into app.css:45 and TitleBar.swift. If one changes, drag strip and layout disagree.
- A2: `.log { container-type: size }` (199) assumes the log's size comes from the flex parent, never its content. Any `.log` placed outside a sized flex parent collapses to 0 height. No `@container` rule exists (grep), so the property is used for size containment alone; intent not written down. Unverified: ask author or git blame line 199.
- A3: `.rail { contain: strict }` only at width >= 991px (526) assumes the rail has its own definite grid size. Below 991px it has `max-height: 234px` only (1064), so no containment there.
- A4: `.ind` mark sizes assume mono 12px/1.45 line and `--dot-lift` .084em measured for JetBrains Mono NL (802). Changing font or `--log-font` breaks the mark alignment; motion.mjs pins it (comment 802).
- A5: `.log-inner > .new-at::before` uses `left:-100vw` (218). Relies on `.log { overflow-x:hidden }` (798) to clip it.
- A6: `.c-meta` fixed `height: 16.5px` (89) assumes one line, nowrap, so long Works-in text is clipped, never wrapped.
- A7: Palette: contrast comments claim 4.5:1 (dark.css:3-4); no check in these files. Unverified: `docs/Page checks.md` colour suites.
- A8: `html.in-app` and `html.fullscreen` classes are set by the Swift shell (app.css:1047-1055). If the shell is replaced, `--titlebar` stays 0.

## Bugs
- B1 [low]: preview.css:8 `.pv-path { direction: rtl; text-align: left }` to keep the file name when truncated. rtl on a path with a leading `/` or trailing punctuation renders it reordered in WebKit (bidi neutral characters move to the other side). Scenario: path `/tmp/x/file.ts` may display as `tmp/x/file.ts/`. Unverified; check with one screenshot.
- B2 [low]: app.css:545-546 `.pr[aria-current]` and `.pr::before` use `border: 1px solid transparent` then `border-color: var(--ink)`; fine in light. In dark the `.pr` hover bg `var(--sub)` is 1 step from card `--panel` (dark.css:25: #382F36 vs #312A2F), so the hover is barely visible (about 1.1:1). Visual, not a defect of logic. Unverified: look in dark mode.
- B3 [low]: `.ol-keys` (app.css:492) is still used by preview.js:64 but sits in the dead "Open list" block (L1). Deleting that block per L1 would unstyle the preview's key hint. Scenario: cleanup of L1 -> hint loses padding and colour.
- B4 [low]: app.css:1396-1397 `.claude-missing` re-declares the grain background (`var(--grain) fixed, var(--frame)`) without `image-rendering: pixelated` that `.open-list`/`.preview` get (1113). Scenario: the grain is smoothed there on 1x displays and differs from the surrounding frame. Unverified.
- B5 [low]: grain.mjs:5 says "the same seed gives the same bytes", true only for one zlib version (`deflateSync` level 9 output can change across zlib builds). Scenario: Node upgrade -> regenerated PNG differs in bytes, no visual change; a "grain.png is current" check would false-alarm. No such check exists today.
- B6 [medium, privacy]: prototype/app.html:970-998 and 1016-1026, 1668 hold text that looks like it comes from the author's day job: project, bot and repo names, a ticket-tracker project, pull-request numbers, a branch name, a folder name and a team name (quotes redacted from these notes by the orchestrator, 2026-12-21; read the lines themselves). AGENTS.md privacy rule: nothing from the author's day job in code, fixtures, docs or notes; the repo is public. Scenario: repo is public, file is committed. Confirm with the author and replace with invented data. (Also see menu.js, Q3.)
- B7 [low]: prototype/app.html:2 `<link>` to fonts.googleapis.com makes the prototype call the network from a public repo page; the same page says the app has no Google Fonts. See D7.

## Dead code, leftovers, stale comments
- L1: app.css:474-511 and 477-495: the "Open list" and "folder list" blocks `.open-list`, `.ol-panel`, `.ol-head`, `.ol-filter`, `.ol-list`, `.ol-it`, `.ol-empty`, `.ol-note`, `.fl-it`, plus dark.css:81 (`.ol-it`, `.fl-it` selected rule). JS no longer emits them (grep in app/web/js: only `.ol-keys` in preview.js:64, `open-list` once in past-chats.js:48 as a class, `.ol-it` and `.fl-it` zero hits). Also app.css:1113-1114 and 1164 (`.app > .open-list` placements). Check past-chats.js:48 before deleting `.open-list` rules.
- L2: app.css:817-870, 818-823, 826-827, 831-870 and 880-887: the first-generation "dark sidebar" hard-coded blue-grey colours (#22272E, #E6EDF3, #2D333B, #9198A1, #58A6FF, #1C2D41) are almost all overridden by the restyle block (1116-1148). Dead but still cascaded. Examples: `.side {background:#22272E}` (818) overridden by 1117; `.side .row[aria-current] {background: var(--canvas)}` (848) by 1145. Delete once a colour page check passes both ways. Medium effort; reduces selector count.
- L3: app.css:1056 `--titlebar:0px` then 1057 `html.in-app...28px`: fine; but 51-52 `.conn` comment "quiet, no motion" is stale if `.conn` has no motion anywhere. Low.
- L4: app.css:592, 1261-1264 etc. use `var(--red-bg, #FFEBE9)`, with the fallback only in light; `--red-bg`/`--red-line`/`--green-bg` are defined only in dark.css:40. Light uses separate hard-coded values at 599, 959. Half-moved token; unify as light variables.
- L5: `.k-sub` (app.css:718 `--k-sub` var, not class) and `.kd-cron`: no JS use; `.kc-cron` var present at 720. `k-sub`/`kd-cron` as class names are not used (grep). Low.
- L6: `.c-drift`, `.summary`, `.g-why`, `.qsteps`, `.mode` exist only in prototype/app.html (see Drift). prototype/app.html:456 `.ind .bars i, .ind .arc, .ind .dot { }` empty rule; 1842 `const noteHint = ... ? "" : ""` dead.
- L7: app.css:51 `.conn` comment says nothing moves; `.conn` also matched 34 times elsewhere only as substring, so uncertain. Skip.
- L8: grain.mjs:1 comment says "app.css --grain, prototype/app.html"; true. grain.mjs has no `--check` mode and is not run by app/build.sh (grep: not referenced there). Manual tool, fine, but document the command (it is in the header, line 5).
- L9: prototype/app.html:1998-1999 demo hooks (`?agent`, `?open`, `?type`, `?demo`), 988-1029 `applyDemo`. Test hooks of the old prototype.
- L10: dark.css:80, 79 `.slash` box-shadow with blur 21.5px (`--shadow`) contradicts the no-blur rule for inner elements except where AGENTS says "blurred shadow only where the two main panels lie". Also app.css:425, 436 (light, 21.5px blur on `.viewer img` and `.slash`) and 606 (`.ghost`, 10px blur). These are popups/ghosts, not inner cards, but they break the written rule. Either allow popups in AGENTS.md or switch to hard edges as `.hm` already does (1269).

## Improvement areas
Performance, RAM and drawing, with severity and evidence.

- I1 [medium] Two full-panel composited layers with large blurred shadows: `.conv::before, .conv::after { box-shadow: 0 2px 16px, 0 16px 32px -18px; will-change: transform }` (app.css:1158; blur from 1095). Each layer is the card's size plus the shadow bleed (about 32+16px each side); at a 1400x900 window on 2x that is two layers of roughly 17 MB each before tiling. It buys not repainting the blur on text changes (X1). Keep, but: (a) layer is created even when the rail is shown at <=990px (1163); (b) when `.conv:not(:has(> .rail))::after` is `display:none` (1162) the layer is freed, good. Alternative if memory matters: pre-rendered 9-slice shadow image; unverified cost. Measure with Web Inspector Layers.
- I2 [medium] `:has()` on large ancestors re-evaluated on DOM change: `.thread:has(.dock-inner > :not(.composer)) > .log` (200), `.thread:has(#term-in:focus) .dock .composer.term-mode` (930), `.conv:not(:has(> .thread))` / `:not(:has(> .rail))` (1162), `.dock.nobox:not(:has(.composer.has-acts))` (377), `.log:has(> .log-inner > .term-box)` (231-232), `.log:has(> .log-inner > .qpin)` (200), `.composer.held:has(textarea:placeholder-shown)` (463), `.c-head > .c-title:has(> .c-crumb)` (98), `.rv:hover:not(:has(.rv-done:hover))` (715). WebKit invalidates `:has` ancestors on subtree mutation; the `.thread` ones sit above the `.log` that gets a node per streamed item. The author already measured a 7.8 ms key press with 140 helpers before containment (525). Mitigation: replace by a class set by JS (`.thread.has-card`, `.log.has-term`) at the place that knows. Child-combinator forms (231, 200 first half) are cheap; descendant forms on `.thread` (200, 930) are the ones to remove. Unverified: profile with 140 helpers and a long log.
- I3 [medium] No `content-visibility: auto` or containment on transcript items. `.ln`, `.prompt`, `.md` blocks, tool runs (123, 182) have none; the log relies on JS paging ("Show N earlier", 115-118) to bound DOM size. `content-visibility: auto; contain-intrinsic-size` on `.log-inner > .ln` would cut layout and paint for off-screen history, but size-estimates change scroll height and break "scroll to bottom" and find-in-page (tf-find highlights). Needs a page check pass. Unverified benefit.
- I4 [low-medium] Mask on a scrolling list: `.past { mask-image: linear-gradient(...) }` (527-528). A mask on a scroller forces an offscreen pass per paint of the whole list; the list holds one row per finished helper (can be 140). It needs only a 57px fade at the bottom. Alternative: an overlay `::after` gradient (`position: sticky; bottom:0`, background `var(--panel)` fade) which composites cheaply, but the fade shows over content colour (rv rows, hover) so keep the mask unless the profile shows cost. Unverified.
- I5 [low-medium] Many composited animated SVG boxes: every running mark is one to three `<svg class="k rot">` with infinite `transform` animation (745, 756-757, 659). Each animated box becomes its own layer. A sidebar with 20 running sub-lines plus the rail's cards plus wave rows in the log can reach hundreds of layers. Mitigation without changing motion: one shared rotating element per mark kind is not possible, but `contain: paint` on `.ind` (size 1em, clip already hidden for `.v-stack`) limits repaint, and animating only what is visible (off-screen log rows are paused by the browser anyway). Keep the motion rule (linear, infinite). Unverified count.
- I6 [low] `.ind .bounce` (756) and `.ind .rl circle` (665) animate a transform on an element inside the svg (the shell underscore `<line>` and a `<circle>` rotation via `.rl` on the svg box). The comment at 742-744 says animations are on the box, yet `.bounce` is on a `<line>` (marks.js:20ish uses class `bounce` on a child). Child-of-svg transform animations repaint the svg each frame (not compositor). It is one 1em svg, so cost is small. Low.
- I7 [low] Grain: `html { background: var(--grain) fixed, var(--frame) }` plus three more copies on `.app > .open-list`, `.app > .preview`, `.claude-missing` (1113, 1394), each `fixed`. A `fixed` background attached to elements that scroll or are re-created can force repaint on scroll in WebKit; the root one is intended to stay on its own layer. Texture is a 46 KB PNG, 256 KB decoded: RAM trivial. The three overlays are full-main-area opaque covers, so they paint grain twice (root under them is hidden). Low. Consider drawing the overlays with `background: transparent` over a hidden-by-covering root (they must hide the page behind), or one shared class.
- I8 [low] `box-shadow` use: inset bevels on every `.btn`, `.card`, `.kind`, `.peer-card`, `.fo`, `.cr` (1172, 1200, 1210, 1246, 1309, 1369). Inset shadows with 0 blur are cheap. Blurred outer shadows only on `.slash` 21.5px (436), `.viewer img` (425), `.ghost` (606): popups and a drag ghost, short-lived. OK. No `backdrop-filter` anywhere (grep). No `will-change` except 1158.
- I9 [low] `filter: brightness()` on `.main-row:hover` (913, dark.css:109): filter creates a render surface for a small hover target. Replace by a background colour step like `.card:hover` (550). Low.
- I10 [low] `.log .jump-mark.fading` transitions `background-color` and `box-shadow` over .6s (472): non-composited but one block, one shot. Fine.
- I11 [low] Selectors: `.r-agent[style*="--depth"]` (894) is an attribute-substring match on inline style, evaluated for every `.r-agent`; use a class or `data-depth`. Long `:is(.qa-card, .ans-card).ask ...` chains (1407-1497) are cheap per node but repeat 60 times; a single `.ask` class on both would shorten them. `all: unset` on `.row`, `.card`, `.main-row`, `.pr`, `.o`, `.acc`, `.alink`, `.fx .fn`, `.thumb` (57, 548, 560, 533, 966, 996, 320, 336, 398) resets all properties for each element, then re-adds them: some of those lists hold hundreds of nodes. Cost is style recalc, small; mention only.
- I12 [low] Layout: `.conv` grid with `.log` flex and `container-type:size` (199) lets resize skip log content layout (good). `.rail` has `contain: strict` (526). The sidebar scroller (`.side-scroll`) has none; add `contain: layout paint` (not `strict`, since it paints the tab's `.cap`). Unverified benefit.
- I13 [low] `.md .tw` tables use `overflow-x:auto` with a custom 5px webkit scrollbar (298-299): custom scrollbars force the non-overlay scrollbar path in WebKit and cost a layer each; table fit is done in JS (table-fit.js) on every resize.
- I14 Style structure: app.css is one 1497-line file with first-generation rules plus a "restyle" override layer (1076-1497) and a second per-theme file; split by area (tokens, sidebar, log, cards, asks, marks) and delete L2 to halve the cascade. No build step, so use several `<link>`s or `@import` (extra requests only on local files).
- I15 Tokens: colours hard-coded outside variables remain, e.g. `#DDF4FF` selection (443, 489, 502, 614, 616), `#54AEFF` (471, 977, 1009, 1419), `#FFEBE9/#FFCECB` (599, 959, 1263), `#E6F6EA/#B4E2C0` (908), `#F1F8FF/#B6E3FF` (704). Dark.css re-lists each as an override. Turn into `--sel`, `--sel-line`, `--red-bg`, `--red-line`, `--green-bg` variables once, removing about 15 dark overrides.

## Synopia mentions and dependencies (files in scope)
| Where | What | Becomes |
|---|---|---|
| app.css:327 | Comment "as Synopia's Files changed row (R5.9, 2026-12-04)" | Reword to "the Files changed row (R5.9)" |
| app.css:1084 | Comment "plum (2026-12-04, to tell Plumie from Synopia)" | Keep date, drop contrast |
| prototype/app.html:785 | same plum comment | same |
| app.css:2, 3, 5 etc. | Decision ids Q8, R-numbers, P-ids (`R5.6`, `Plumie P3.7`) refer to docs/requirements.md (Synopia's R-numbers) and plumie-requirements.md | Renumber into one requirements file with the rearch |
| app.css:12 palette, prototype/app.html:1165 `plumie.layout.v1` | Not Synopia; Plumie's own key | none |
| app.html:1668 | `/tmp/plumie-compare/proto/...`: Plumie | none |
| prototype/app.html, header comment 14-26 | "Light theme with visible panels" first-draft CSS inherited from Synopia's prototype | Retire or regenerate from app.css |
| AGENTS.md "same-backend.sh" (not in scope) | none here | none |

No code dependency on Synopia from these files. All references are comments and requirement numbering that came from Synopia's docs.

## Interfaces
- Exposes: CSS custom properties (`--frame*`, `--panel`, `--sub`, `--raise`, `--bevel`, `--sel`, `--mark-period`, `--mark-watch`, `--mark-stack`, `--titlebar`, `--log-font`, `--dot-lift`, `--thumb-h`, `--iw/--ih`) and the class vocabulary for every page module; `html[data-theme]`, `html.in-app`, `html.fullscreen`; `window` none.
- Consumes: class names emitted by app/web/js (chat-head.js, card.js, transcript.js, marks.js, sidebar.js, composer.js, preview.js, past-chats.js, mcp-panel.js, trouble.js, rail.js, runs.js, made-files.js, md.js, table-fit.js, find.js); inline styles `--iw --ih --depth --d --nw --dn --kc` set by JS; the Swift shell for `html.in-app`, `html.fullscreen`, inline `--titlebar`; fonts folder; img/grain.png; vendor/xterm/xterm.css for `.term-box .xterm`.
- Concurrency: all CSS runs in the WebKit main/compositor threads; animations on transform run on the compositor. grain.mjs is a one-shot Node script. prototype files are not loaded by the app.

## Open questions for the user
- Q1: Delete the dead Open list and folder list CSS (L1) and the first-generation dark sidebar block (L2) now, using the page checks as the net? Recommendation: yes, in two commits, run `app/check.sh --page` after each.
- Q2: Should prototype/app.html stay as the look's source of truth (AGENTS.md says so) or be retired in favour of app.css plus the `prototype/plumie/*` storyboards? Recommendation: retire it from the "source of truth" role and update AGENTS.md; it is 40 places behind.
- Q3: prototype/app.html:970-998 and menu.js (work-style skill names, Skyhost-style model ids `north.anthropic.claude-*`, menu.js:29-123) look like work data. Are they day-job content? If yes, replace with invented data (privacy rule). Recommendation: replace both.
- Q4: Allow blurred shadows on popups (`.slash`, viewer image, drag ghost) in AGENTS.md, or convert them to hard edges as `.hm` already is? Recommendation: convert, one rule.
- Q5: Remove `will-change: transform` shadow layers if memory matters more than text-change repaint cost? Needs a measurement; no change without it.
- Q6: Minimum macOS version, to settle which CSS features (X7) are safe.
