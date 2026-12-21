# WKWebView and AppKit

How the Swift shell hosts the page, and what WebKit and AppKit do that the page must work around. The shell is one window with one `WKWebView` loading `http://127.0.0.1:<port>/?token=…` from the daemon ([Daemon files](Daemon%20files.md)). The page also runs in chrome-headless-shell for checks ([Page checks](Page%20checks.md)), so a fact that holds only in WebKit can't be pinned by a page check. Sources: code, Apple's AppKit and WebKit docs, and probe windows on macOS 26.

## Title bar

- The window uses `.fullSizeContentView` with a transparent, hidden title (the title stays for Mission Control and the Window menu). The traffic lights sit over the sidebar. The shell sets no title-bar colour: the strip shows the page's plum frame and grain through it.
- On macOS 26 the title bar is 32 pt (frame height minus `contentLayoutRect.height`), with or without `.fullSizeContentView`. The traffic lights sit 9 to 23 pt down and 9 to 69 pt across.
- The shell measures the height at launch and passes it to the page as `--titlebar`; until then it uses 28 pt. In Chrome `--titlebar` is 0.
- A page overlay that covers the window (fixed, top 0) must start at `top: var(--titlebar)`, or its top part sits under the drag strip and can't be clicked.
- The page gets `html.in-app`, `html.fullscreen` and `--titlebar` from a `WKUserScript` at document start, re-applied on change.
- Code: `TitleBar.swift` `WindowFrame`, `AppDelegate.swift` `applicationDidFinishLaunching`, `WebView.swift` `syncChrome`.

### Quirk: the sidebar width lives in two places

- Symptom: the drag strip and the sidebar disagree after a CSS change.
- Cause: the strip over the sidebar is native; its width can't be read from the page.
- Workaround: 270 px in `app.css` (`.app` `grid-template-columns` first track) and `WindowFrame.sidebarWidth` (`TitleBar.swift`), kept equal by hand. The strip is `sidebarWidth × zoom` points wide (see Zoom).
- Code: `TitleBar.swift` `WindowFrame.sidebarWidth`; `app.css` `.app`.

## Zoom

- View > Zoom In (⌘+, and ⌘= through a hidden twin item with `allowsKeyEquivalentWhenHidden`), Zoom Out (⌘−) and Actual Size (⌘0) set `WKWebView.pageZoom` (macOS 11+, documented: the factor by which the web view scales its content relative to its bounds). It is Safari's ⌘+: the layout viewport shrinks by the factor, so one CSS px is `pageZoom` points, `100vh` is still the window, and `getBoundingClientRect`, `innerWidth` and the page's anchored menus all stay in CSS px.
- Steps as Safari's: 50, 67, 75, 85, 100, 115, 125, 150, 175, 200, 250, 300 %, clamped; the items are disabled at the ends (`validateMenuItem`). Kept in UserDefaults (`pageZoom`) and set on the view at init and again before every `load`, so whether a navigation keeps it doesn't matter.
- The title bar doesn't zoom: it is native and stays 28 to 32 pt, the traffic lights where they were. So the shell passes `--titlebar` as `titlebar / pageZoom` px (three decimals), which the page lays out back to the same points, and widens the native drag strip to `270 × pageZoom` points to cover the zoomed sidebar. Fullscreen passes 0.
- The page's keys leave ⌘+, ⌘−, ⌘= and ⌘0 alone (`keys.js` returns on any ⌘ it doesn't use without `preventDefault`), so WKWebView hands them to the menu.
- Code: `WebView.swift` zoom, `TitleBar.swift` `WindowFrame.zoom`, `AppDelegate.swift` `zoomPage`, `Menus.swift` View.

### Double-click on the strip

`DragStrip` follows System Settings, "Double-click a window's title bar to": `AppleActionOnDoubleClick` in the global domain (`Minimize`, `None`, `Maximize` or `Fill`, which zoom; unset zooms). When it is unset, the older `AppleMiniaturizeOnDoubleClick` true means minimize. Code: `TitleBar.swift` `doubleClick`.

## Keys and focus

### Quirk: a key left to the web view beeps

- Symptom: Enter in a field, or a letter typed where nothing takes it, makes the Mac beep.
- Cause: a key event the page doesn't `preventDefault` goes back from WKWebView to AppKit, which finds no responder for it and beeps.
- Workaround: the page takes every key it acts on with `preventDefault`, and also every printable key when no field or terminal can take it, and Enter and Esc in the group-name field. `keys.mjs` asserts `defaultPrevented` for those keys (in Chrome, which doesn't beep, so it pins the rule, not the beep).
- Code: `keys.js` (the fallthrough), `sidebar.js` (group name), `card.js`, `preview.js`, `mcp-panel.js`. Test: page check `keys`.

### Quirk: a clicked button takes no focus

- Symptom: a menu that closes on `blur` stays open after a click elsewhere.
- Cause: WebKit doesn't focus a `<button>` on click (as Safari on macOS), so the menu's own element never loses focus.
- Workaround: menus close on a `mousedown` outside them, in the capture phase; a header button that must keep the menu open takes `mousedown` with `preventDefault`.
- Code: `chat-head.js`, `model-list.js`, `mode-list.js` (their document `mousedown` listeners).

### Quirk: `toggle` comes a task after its click

- Symptom: a fold opened just before a view switch was not remembered.
- Cause: a `<details>` element's `toggle` event, like `selectionchange`, is queued as a task after the click, so a view switch handled in the click's own task runs first.
- Workaround: on leaving a view, `keepFolds` reads every `details` as it is on screen instead of trusting the events seen.
- Code: `ui-state.js` `keepFolds`.

## Window tabbing takes ⌘⇧[

- Symptom: ⌘⇧[ shows the previous window tab instead of switching chats.
- Cause: AppKit's automatic window tabbing adds "Show Previous Tab" (⌘⇧[) and "Show Next Tab" to the Window menu.
- Workaround: `NSWindow.allowsAutomaticWindowTabbing = false` before the menus are built.
- Code: `AppDelegate.swift` `applicationDidFinishLaunching`.

## Timers and run-loop modes

- Symptom: the Dock badge stops changing while a menu is open or the window is being resized, and a daemon that went away meanwhile is noticed only afterwards.
- Cause: `Timer.scheduledTimer` adds the timer to the main run loop in the default mode only; menu tracking runs the loop in the event-tracking mode, and a live resize does too, so default-mode timers don't fire (Apple, `RunLoop.Mode.common`: the default, modal and event-tracking modes).
- Workaround: the badge timer is made with `Timer(timeInterval:repeats:block:)` and added with `RunLoop.main.add(_:forMode: .common)`.
- Code: `Backend.swift` `startPolling`. Not covered by a test: the shell's checks don't track a menu (`unverified` in the running app; check by holding a menu open while a chat's state changes and watching the badge).

## 24-hour clock

- Symptom: times show 12-hour although macOS is set to 24-hour.
- Cause: the web view's locale does not see the macOS 24-hour setting (System Settings, Date & Time).
- Workaround: the shell reads `DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: .current)` (`H` or `k` means 24-hour) and injects `window.PLUMIE_CLOCK24`; the page formats every time with it.
- Code: `WebView.swift` `syncChrome`; `format.js` `hhmm`.

## Links and navigation

- Symptom: a `target="_blank"` link or a `file://` link does nothing.
- Cause: WKWebView opens no new windows without a UI delegate, and has no file access.
- Workaround: the page intercepts every link and file click and sends `open` to the daemon (`/usr/bin/open`, see [macOS](macOS.md#opening-files-usrbinopen)). The shell allows only navigation to the backend origin and `about:blank`; any other main-frame navigation is cancelled and, for http and https, opened with `NSWorkspace`. `createWebViewWith` does the same and returns nil.
- Code: `transcript.js` (the document click handler at its end); `WebView.swift` `decidePolicyFor`, `createWebViewWith`.

## Clipboard

### Quirk: the clipboard needs a secure context

- Symptom: on a page served from another host, `navigator.clipboard` and `crypto.randomUUID` are undefined.
- Cause: both exist only in secure contexts. `http://127.0.0.1` is one; other hosts over http are not.
- Workaround: the daemon serves the page on `127.0.0.1` only. There the async clipboard writes in the app's web view: `isSecureContext` is true and `navigator.clipboard.writeText` resolves from a click, after which `NSPasteboard.general` holds the string; no entitlement, permission or message handler is needed. `newUuid` has a fallback for other hosts.
- Code: `transcript.js` `copyCode`; `composer.js` `newUuid`. Source: one scripted check on macOS 26 (a plain `WKWebView` with the default configuration, a page on `http://127.0.0.1:<port>`, `callAsyncJavaScript` as the user gesture).

Other clipboard facts:
- chrome-headless-shell gives no reliable gesture-free clipboard, so `copy.mjs` stubs `writeText`.
- The async clipboard writes text, HTML and PNG only. A file URL on the pasteboard would need the shell (`NSPasteboard.general.writeObjects([NSURL])` after `clearContents()`); no code does that.
- A paste gives `clipboardData.items` of type `image/*` for a pasted image; the page reads each with a `FileReader` to a `data:` URL for sending and shows an object URL as the thumbnail. Code: `composer.js` (the box's `paste` handler), `imagesOf`.

## JavaScript panels

WKWebView shows no `alert()` or `confirm()` itself: without a `WKUIDelegate` `runJavaScriptConfirmPanelWithMessage` implementation, `confirm()` returns false at once. The page uses no `alert()` or `confirm()`: closing asks in the message box, so the shell implements no panel delegate. Code: `WebView.swift` `WKUIDelegate` (createWebViewWith only).

## The folder picker

"Add a folder…" opens the Mac folder picker, which a page can't show. The shell adds a `WKScriptMessageHandlerWithReply` named `pickFolder` (macOS 11+) in the page's content world: `await window.webkit.messageHandlers.pickFolder.postMessage({})` resolves with the chosen folder's absolute path, or null when cancelled. The shell answers only messages from the backend's origin, and shows an `NSOpenPanel` (folders only, New Folder allowed, "Choose") as a sheet on the window. A folder chosen there needs no further macOS question to be read (user intent; [macOS](macOS.md#privacy-folders)); `unverified` for a folder inside `~/Documents` on a later launch, since the page's checks of it (`checkFolders` with `chosen`) are stats. `syncChrome`'s `removeAllUserScripts` leaves message handlers in place.

Outside the app (a browser on `app/dev.sh`, the page checks) there is no `window.webkit`: the page sends `pickFolder` to the backend, whose fallback answers `picked` with the first line of `<state>/pick-folder` as the chosen folder, or an error when there is none. A check writes that file before it presses "Add a folder…"; `dev.sh`'s is `app/.dev-state/pick-folder`.

The chats folder, where each new chat's own folder is made (`~/Plumie`), is the page's: `window.PLUMIE_CHATS_DIR` when the host sets it, which the shell does from the `PLUMIE_CHATS_DIR` environment variable and the page checks do from theirs (`run.sh` sets `<state>/Plumie`, `cdp.mjs` injects it before each load).

Code: `WebView.swift` `userContentController(_:didReceive:replyHandler:)`, `syncChrome`; `folder-pick.js`; `folder-list.js` `chatsDir`; backend `main.ts` `pickFolder`.

## Snapshots without permission

`WKWebView.takeSnapshot` needs no Screen Recording permission. The debug hook `PLUMIE_SNAPSHOT=/path.png` writes the first load 1.5 s after it finishes; it captures web content only, not the title bar. Code: `WebView.swift` `didFinish`. Page checks do not use it: they never launch the app.

## Rendering quirks

### Quirk: a rebuilt element restarts its animation

- Symptom: running marks jump back to phase 0 every few seconds.
- Cause: an `innerHTML` render makes new elements, and a new element's CSS animation starts at 0.
- Workaround: the sidebar and the background panel change only the nodes whose HTML differs, so a mark that reads the same is never rebuilt; a rebuilt mark's animation is pinned to the document timeline's origin, `CSSAnimation.startTime = 0`, from a document-wide `MutationObserver` (one walk of the document's animations per frame, only when a mutation added a mark) and an `animationstart` listener that pins only the animation that started. Layout tweens keep their own timing.
- Code: `patch.js` `patchKids` (used by `sidebar.js` `renderSide` and `rail.js` `renderRail`), `marks.js` `syncMarks`, `addsMark`.
- Related: `getAnimations()` on a detached node is empty, so a tween is cancelled after reinserting the node; `currentTime` on a new animation waits a frame, `startTime` doesn't. Code: `tween.js` `lineTweens`.

### Quirk: a hidden page gets no animation frames

- Symptom: a page that draws only in `requestAnimationFrame` stops updating while its window is away, and a check that hides the page sees nothing new.
- Cause: WebKit and Chrome run no animation frames for a hidden document.
- Workaround: the page renders at most once per animation frame while visible, and on a 0 ms timeout while `document.visibilityState` is `hidden`; a pass waiting on a frame when the page goes hidden moves to the timeout.
- Code: `main.js` `render`, `renderNow`. Test: the `resources` page check (a burst of frames draws at most once per animation frame), the `scroll` page check (the hidden case).

### Quirk: the message box grows by CSS

- Symptom: none now. Growing the box from script (`height: auto`, then read `scrollHeight`) laid out the dock on every key.
- Fact: WKWebView on macOS 26 supports `field-sizing: content` on a `<textarea>`: `CSS.supports('field-sizing', 'content')` is true, and with `min-height: 3lh; max-height: 198px` at 18 px lines the box is 54 px empty, 108 px with 6 lines and 198 px with 40 (scripted check: a `WKWebView` in a command-line Swift program, 2026-12-21). The app needs macOS 26 (`Info.plist` `LSMinimumSystemVersion`), so no fallback is kept. chrome-headless-shell supports it too.
- Workaround: the box's height is `field-sizing: content` between its minimum and maximum; no script sets it.
- Code: `app.css` `.composer textarea`.

### Quirk: marks move as boxes

- Symptom: the web view (WebContent) used 10 % of a core in a 2 s sample and 17 % on average since launch, with only marks moving.
- Cause: every running mark turned a shape inside its `<svg>` (a `<circle>` or `<g>` with `animation: spin`, a `<line>` with `bounce`). WebKit runs a transform animation on the compositor only for an element with a layer of its own, a CSS box; a shape inside an `<svg>` has none, so each frame restyles and repaints the mark on the main thread, for every mark in the sidebar, the panel and the log, 60 times a second. `unverified` in the app's WKWebView: the scripted check that would show it needs a window on screen and was not run. chrome-headless-shell composites both kinds (1.2 style recalcs a second either way), so a page check can't measure it.
- Workaround: the moving part of each mark is an `<svg>` of its own, stacked on the still part in the same 1em box (`.ind > *` share one grid cell), with the animation on that `<svg>` element. The shell's underscore moves about its left end, `transform-origin: 53.333% 79.167%` of the 12-unit box, and its 2.44-unit step is `.2033em`. The look is the same. Also the 1 s ticker writes a span only when its text changes, so a still page mutates nothing.
- Code: `marks.js` `MOVE`, `app.css` `.ind .rot`, `.ind .bounce`, `main.js` the ticker's `put` (it writes the text node's value, over a list of ticking spans taken again only after the page's nodes changed). Test: the `resources` page check (every running mark animated as a box; nothing but changed ticking spans mutates over 3 s idle; main-thread work under 50 ms a second).

### Quirk: the frame and the main panels' shadow repaint with the content

- Symptom: the WebContent process sat at about 51 % of a core with little moving.
- Cause: a blurred shadow and a background drawn in the same layer as changing content are painted again with every repaint of that content. With the grain as the background of `html` and of `body`, in the sidebar's layer, any repaint in the sidebar (a mark, a ticker) drew the grain under it; with each main panel drawing its two-blur shadow itself, in the layer of its text, any repaint in a panel drew the blur again. In chrome-headless-shell (CDP tracing) the main thread's work stayed the same and the compositor's grew from 2.3 ms to 5.3 ms a frame; the grain and the conversation card's own layer each cost about 3 ms of it. The WebKit cost is `unverified`: the checks never launch the app.
- Workaround: the grain sits on a fixed layer, painted once: it is the root's own background with `background-attachment: fixed`, which both engines keep on a layer of their own (Chrome's layer tree shows it as the `Viewport` layer), and the body draws none. The main panels' blur sits on a pseudo-element of `.conv` in each panel's cell with `will-change: transform`, a layer painted once; the panels keep only dark mode's inset top line (`--card-lit`). The background panel's shadow still falls across the conversation's edge: `.conv::after` sits over the conversation and under the rail. No `backdrop-filter` anywhere. In chrome-headless-shell this costs the same compositor time as without the grain and blur (8 to 10 ms a frame while a long log grows at a device scale of 2).
- Code: `app.css` `html`, `body`, `.conv::before`, `.conv::after`, `--card-shadow`, `--card-lit`; `dark.css` the same tokens. Test: the `dark` page check (the grain on the root, fixed, none on the body; the main panels' blur on the pseudo-elements with their own layer, none on the panels).

### Quirk: `image-rendering` on the root reaches every image

- Symptom: screenshots and thumbnails in the log draw with hard, blocky pixels.
- Cause: the grain needs `image-rendering: pixelated` on `html` (one tile pixel per device pixel: the 256 px tile is shown at 128 CSS px, so on a 2x display it maps one to one; on 1x it is downsampled nearest-neighbour), and `image-rendering` is inherited.
- Workaround: `body` sets it back to `auto`; the panels that draw the grain again set `pixelated` on themselves only.
- Code: `app.css` `html`, `body`, `.app > .open-list, .app > .preview`; `grain.mjs`.

### Quirk: macOS hides scroll bars

- Symptom: a scrolling box inside a card shows no sign that it scrolls.
- Cause: with the default System Settings ("Show scroll bars: when scrolling"), WebKit on macOS draws overlay scroll bars only while scrolling. Headless Chrome draws classic 15 px bars instead ([Page checks](Page%20checks.md#in-ci)).
- Workaround: a plan's box draws its own track and thumb, always shown. The sidebar keeps the native scroll bar.
- Code: `app.css` (the plan box's scroll bar rules).

### Quirk: the web view's memory grows with what it has shown

- Symptom: the WebContent process held 1,150 MB (`footprint`) after about 2 hours with 6 chats open, about 300 MB fresh; the backend held 174 MB.
- Cause: the page kept every conversation's items, every shell's output and raw stream and every whole step result it had shown, and the last shell view's terminal stayed mounted on its detached box; and an `<img>` decodes at the image's size, not its box's, so each Retina screenshot in a log is 16 MB of pixels for a 58 px thumbnail. In chrome-headless-shell the same run grew the JS heap 5.5 MB a cycle and held 322 MB of decoded images (the `memory` page check, [Page checks](Page%20checks.md#memory-over-a-long-run)).
- Workaround: the page holds the view on screen only (`state.js` `keepOnly`, `bg-view.js` `leaveRuns`, `term.js` `keepStream`), and a view coming back asks for its items again; log thumbnails come scaled from the backend (`thumbs.ts`, 240 px high) and load lazily.
- The WebKit numbers with the workaround are `unverified`: the checks never launch the app. Measure with `footprint <WebContent pid>` after a day.

### Quirk: an image that fails off the document fires no `error`

- Symptom: a thumbnail stays as an empty box for ever.
- Cause: an `<img>` that failed while it was not in the document never fires its `error` event once it is; it ends `complete` with no `naturalWidth`.
- Workaround: the sizing loop treats a `complete` image with no `naturalWidth` as failed. It looks at each thumbnail without a size each frame for 2 s after it comes, then leaves it to its `load` and `error` events, so a stalled image costs nothing each frame.
- Code: `images.js` `sizeWaiting`, `POLL_MS`.

### Quirk: a re-render loses open state

- Symptom: open `<details>` and expanded diffs close on every update.
- Cause: keyed blocks are rebuilt from HTML strings; the new elements have default state.
- Workaround: `carryState` copies open state by position and id; open steps are kept in a set keyed `sid|view|itemId`.
- Code: `transcript.js` `carryState`, `ui-state.js` `openSteps` and `afterLog`.

### Quirk: native drag on buttons

- Symptom: dragging a sidebar row starts no drag, or a click instead.
- Cause: native HTML5 drag is unreliable on `<button>` rows in WebKit.
- Workaround: drag and drop uses pointer events and `touch-action: none`.
- Code: `dnd.js` (pointer listeners), `app.css` `#groups .row { touch-action: none }`.

## Page platform facts

- Pasted images: PNG and JPEG only, 5 MB each and 20 MB together (`protocol.js`, checked by the page and again by the backend). Code: `composer.js` `imagesOf`.
- `crypto.randomUUID` exists only in secure contexts; `http://127.0.0.1` is one, other hosts may not be, so a fallback is present. Code: `composer.js` `newUuid`.
- `<img>` requests can't carry headers, so image URLs carry the token in the query (`/api/image?token=`). The stored viewer state strips it and adds it back on restore. Code: `images.js` `imageUrl`, `ui-state.js` `afterRender` and `top`.
- A `toLocaleTimeString` or `toLocaleDateString` call builds a new formatter each time; one cached `Intl.DateTimeFormat` per pattern and clock setting cut about a third of a render's script at 2,000 items (measured in chrome-headless-shell). Code: `format.js` (the formatter cache).
- `scheduler.yield()` is used to slice the find when it exists, else `setTimeout(0)`. Code: `find.js`.
- xterm.js (vendored, `app/web/vendor/xterm`, used through its documented API) adds `<style>` elements, so the CSP allows `style-src-elem 'unsafe-inline'`. Code: `term.js`; `server.ts` `contentSecurityPolicy`.

## Content Security Policy

- The daemon sends the CSP header on every response; every page response comes from it, so `index.html` has no `<meta>` copy.
- `script-src 'self'`: no inline script, no eval. `style-src-attr 'unsafe-inline'` is needed: the markup sets positions and mark sizes in style attributes (`--iw`, `--dn`), which can't run script. `style-src-elem 'self' 'unsafe-inline'` for the `<style>` elements xterm.js adds.
- `style-src 'self'` and `font-src 'self'`: the fonts are bundled in `app/web/fonts`, Atkinson Hyperlegible Next as woff2 and JetBrains Mono NL as TrueType (its release has no NL web font), each with its `OFL.txt`. Offline or behind a proxy the transcript's `ch`-based grids keep their width. See [Page checks](Page%20checks.md#web-font-swap) for a weight first used late.
- `img-src 'self' data: blob:` for `/api/image` and pasted images.
- Scripts: two. `js/theme.js`, a classic script in `<head>`, sets the theme before the first paint; then one module entry, `<script type="module" src="js/main.js">`, which imports the rest. A module needs only `script-src 'self'` and the `text/javascript` type `server.ts` sends for `.js`. Module scripts are deferred: `main.js` runs once the body is parsed, so the modules find `#conv`, `#groups` and the footer buttons when they load.
- Code: `server.ts` `contentSecurityPolicy`, `app.css` `@font-face`, `csp.mjs`.

## Web Inspector

Safari's Develop menu lists a web view only when its app sets `WKWebView.isInspectable = true` (macOS 13.3+); without it Safari says there are no inspectable applications. The shell sets it, so Develop → <this Mac> → Plumie opens the Web Inspector on the running page. Code: `WebView.swift` init.

## WebKit features used

The page uses CSS `subgrid`, `:has()`, the `lh` unit, `container-type: size`, `contain: strict`, the CSS Custom Highlight API (`CSS.highlights` and `::highlight()`, feature-detected: without it find marks are absent), `inert` and a writable `CSSAnimation.startTime`. The minimum WebKit (and so macOS) version that has all of them is `unverified`: check each against Safari's release notes and the shell's deployment target. Code: `app.css` `.o` (subgrid), `preview.js` `pvHL`, `find.js`, `tween.js` `lineTweens` (inert), `marks.js` `syncMarks`.
