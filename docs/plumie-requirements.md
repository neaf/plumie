# Plumie: functional requirements

2026-12-03. This is Plumie's source of truth for behaviour. The storyboards in `prototype/plumie/` (asks, chats, chat, files, connections, header) draw it and keep the options that lost; where a storyboard and this page differ, this page wins.

Rule for every choice: keep every function, reach each one the simplest way, and take the less invasive decision. Ids such as R5.13 and FR-BOX-01 point to the Synopia behaviour a requirement keeps or replaces, in `docs/requirements.md` and `docs/functional-requirements.md`. P ids are stable: a removed one isn't reused.

## 1. Purpose

Plumie is a Mac app that gives people who aren't developers a plainer way to use everything Claude Code can do. It needs only the Claude CLI, adds no workflow of its own, names no company, and keeps Synopia's look. It is separate from Synopia. Users fork it and improve it, so it has to keep working for months without the author.

## 2. Design principles

1. **One visible, labelled control per action.** Check: every action works with the mouse alone, on a control with a word on it or in its tooltip. Standard Mac shortcuts may exist as extras; a single-letter key never does anything.
2. **Nothing hides behind hover, right-click, drag, double-click or a modifier-click.** Check: with the pointer outside the window, every control is drawn, or is an item in a menu whose labelled button is drawn (decision 28). Drag may exist as an extra beside a visible button, and so may a double-click to rename where it is the standard Mac gesture, such as on a group's name, with its labelled button (Edit) still drawn (the author, 2026-12-04: "Yes, it's ok to double click, it's standard").
3. **No modes.** Check: when no other text field has focus, typing goes to the message box.
4. **Plumie's own words.** Check: a page check finds none of the developer words below in the visible text. Raw details appear only after a click on "Details".
5. **A message the user must act on stays.** Check: every error stays where it happened until fixed or dismissed, with a button that fixes it. Only confirmations ("Copied", "Signed in") fade.
6. **Anything Claude made opens with one click.** Check: every file Claude created or changed has its name as a link in its chat.
7. **No leading, nothing for one use or one company.** Check: no label, help text or example suggests a task (no sample prompts, templates, presets or tips), and none names a company, a repo or a tool besides the Claude CLI.
8. **Stability over features.** Check: a fresh fork builds and passes its checks offline with no accounts, and data the app doesn't know shows as a plain step line, never a broken screen.
9. **Synopia's look.** Check: the transcript is Synopia's plain monospace text (`prototype/app.html`), with no bubbles, avatars, rounded message cards or illustrations. Claude's words are in the monospace, Plumie's own words in the sans. The frame and the icon are plum, not Synopia's slate (decision 26).
10. **Nothing moves on its own.** Check: the window never switches chats, and a pick on a card never jumps to the next question.

### The words Plumie uses

This table is a guide to plain wording, not an absolute ban (the author, 2026-12-04: "if we have such list, treat it as a spirit of explaining things in common terms... but not absolute truth"). Where Synopia's own word is already plain English, Plumie keeps it, as on the sidebar's rows ("Running a command, 2m", "2 queued", decision 30). The page check (principle 4) looks for the developer words only.

| Concept | Plumie says | Avoid |
|---|---|---|
| A Claude conversation | chat, New chat, Past chats | session, transcript |
| The folder a chat works in | the folder's name | cwd, `~`, path, worktree |
| A Claude subagent | helper | subagent, fork, Main conversation |
| A background shell or watcher | command running in the background | shell, watcher, bash |
| Tool calls | steps ("Read 12 files", "Searched the web") | Bash, Read(…), Edit(…), `$`, tool |
| MCP servers | Connections | MCP, server, `mcp__…`, `/mcp` |
| Skills and slash commands | Actions, Built into Claude | slash command, skill, plugin, CLAUDE.md |
| Stop a turn | Stop | interrupt |
| A queued message | Claude reads this next; "2 queued" on a row and the panel's chat line | |
| Status on a sidebar row | Thinking, Running a command, Tidying up a long chat, Trying again (4 of 10), No sign of progress for 16 min, Needs you, Signed out, Waiting for Claude, Stopped, Failed, Done; a finished turn has no word (decisions 27, 30) | Idle, Your turn |
| What Claude does now, on the live line | Thinking, Reading 4 files, Looking in <connection name> | tool names |
| Long-chat compaction | Tidying up a long chat | compacting context |
| A retry | Trying again (4 of 10) | attempt 4 of 10 |
| A stall | No sign of progress for 16 min | No updates |
| A file Claude made or changed | its name, new, +3 −1, Show in Finder | For review, Mark reviewed, Ready for you |
| Model and effort | Change model…, Model, Thinking: Low, Medium, High (decision 31) | effort |
| The background process | (nothing) | backend, daemon, pid, process |

### Standard Mac keys

Each key does exactly what its button does, as an extra.

| Button | Key |
|---|---|
| New chat | ⌘N |
| Send | Enter (Shift+Enter starts a new line) |
| Stop | Esc while Claude works, when no list or find bar is open |
| Find, Next, Previous, Close find | ⌘F; Enter or ⌘G; Shift+⌘G; Esc |
| Close chat | ⌘W |
| Save and Cancel in a name field (Rename, New group…, Edit) | Enter, Esc |
| Close a list (folders, Actions, the model list, the chat's menu) | Esc |
| The model list (Change model…) | ↓ ↑ move along the models, ← → along the thinking levels, Enter or Space picks both, Tab closes it |
| The chat's menu (the arrow beside Close chat) | ↓ or ↑ on the arrow opens it (Enter and Space too, as any button); in it ↓ ↑, Home, End, Enter or Space does the item, Tab closes it |
| The button beside a card's text field ("Next", "Send answers", "Don't allow", "Send changes") | Enter in that field; Esc does "Back" |
| Attach an image | ⌘V, or drop it on the window |
| View > Zoom In, Zoom Out, Actual Size (P9.8) | ⌘+ or ⌘=, ⌘−, ⌘0 |

Esc closes the nearest open thing first: a card's field, a list, the find bar, and only then stops Claude. A second press is never needed.

## 3. Requirements

### P1 First run and Claude itself

Plumie never installs anything, never signs in for the user and never edits Claude's settings.

- **P1.1** The first launch opens an empty chat: the title "New chat", the line "Works in: a new folder for this chat" with "Change", and the message box at the bottom with the placeholder "Ask Claude…". It has no sidebar row until its first message, as in Synopia (decision 30). No setup screen, no folder question, no sample prompt or tip. from: R3.12, FR-SES-17
- **P1.2** When the Claude CLI isn't found, the chat card's whole area reads "Plumie works through Claude Code, which isn't installed on this Mac." with "How to install Claude Code" (the official page, in the browser) and "Try again". The empty chat comes back once it is found. new
- **P1.3** When Claude is signed out, a line at the message that wasn't answered reads "You're signed out of Claude." with "How to sign in" (the official page), "Try again" and "Copy what happened". The draft stays in the box. from: R8.2, R14, FR-STAT-06
- **P1.4** The official addresses (install, sign in, adding a connection) live in one module, with a check that pins them. new

### P2 Starting a chat

- **P2.1** A "New chat" button sits at the sidebar's foot, first on its row, with "Past chats" beside it and the look switch at the row's right (decision 29); the top of the sidebar holds only the "Plumie" title. ⌘N does the same. While an empty chat exists, "New chat" shows that chat instead of making a second one. from: R3.3, FR-SES-02, FR-KEY-07
- **P2.2** Each new chat gets its own new folder in `~/Plumie/` (decision 10), named by the date and time of its first message, such as `2026-12-03 14.05`. Until the first message, "Works in: a new folder for this chat" with "Change" sits above the box. After it, the header's first small line reads "Works in <folder name>" with "Open folder". from: R3.3, FR-SES-19
- **P2.3** "Change" opens the folder list in place, above the box: "A new folder for this chat", the folders the user has added, each with "Remove from list", and "Add a folder…", which opens the Mac folder picker. Every new chat starts with "A new folder for this chat"; the last folder used isn't remembered. When two added folders share a name, each adds "in <its parent folder>". A missing folder in the list is dimmed, reads "Moved or deleted", has only "Remove from list" and can't be picked; adding a folder of the same name replaces it. The user never types a path, and the app never searches the disk. from: R3.3, FR-SES-19, R3.13, NFR-13
- **P2.4** A chat's folder can't change after the first message. from: Q7
- **P2.5** Claude writes the title and the "Now" line. "Rename…" in the chat header's menu (P3) turns the title into a field with "Save" and "Cancel". Claude stops rewriting a title the user renamed. from: R3.4, FR-SES-05, R5.16
- **P2.6** `~/Plumie/` and the chat's folder are made when the first message is sent, and made again if they were deleted. Nothing is asked. new

### P3 The chat

The chat's header holds the title and, on the title's line, one button in two halves: "Close chat", and beside it, across a 1px line, an arrow that opens the chat's menu: "Find" (⌘F), "Rename…", "Change model…" with what runs beside it (P3.16, decision 31) and "Connections" (decision 28). Only a click on the arrow opens the menu. A long title wraps onto more lines; it never ends in "…" there. Under the title, the full width of the header, are the "Now" line and two small lines: "Works in <folder name>" with "Open folder", and the group with "Move to group…". Before the first message, Close chat is greyed and the menu holds only Change model… and Connections. A helper's or a command's view has "Find" as a button of its own.

- **P3.1** The message box always takes typing. Under it, a button row: "Attach" and "Actions" on the left, "Send" on the right, greyed while the box is empty. Enter sends; Shift+Enter starts a new line. The placeholder reads "Ask Claude…". from: R5.13, FR-BOX-01, R9.1
- **P3.1a** Shell mode, as in Synopia: a `!` typed as the first character turns the box's `❯` into a pink `!`, and Enter runs the line as a shell command in the chat's folder (Send reads "Run"). Backspace on the empty box goes back to Claude, wherever the focus is, and so does Esc; an Esc that only leaves the mode does nothing else, and a typed command stays in the box as text. The placeholder reads "Run a shell command in <folder> · Backspace or Esc to go back to Claude", and the `!` mark's tooltip says the same. No button of its own. from: R5.13
- **P3.2** "Attach" adds files and screenshots; dropping or pasting does the same. Each attachment shows its name and "Remove" as a word, never a hover cross; an image also shows its picture. An attachment Claude can't read says why in red on itself, and Send waits until it is removed. from: R5.13, FR-BOX-02
- **P3.3** While Claude works, "Stop" appears left of "Send"; Send stays, so the user can still add a message. Stop asks nothing; the turn ends with "Stopped by you after 42s", and messages Claude hadn't read go back into the box. Esc does the same. from: R9.4, FR-KEY-04
- **P3.4** A live line says what Claude does in plain words: "Thinking", "Reading 4 files", "Looking in <connection name>". from: R5.5, FR-VIEW-03, R8.2
- **P3.5** A message sent while Claude works waits under the live line, at half strength with a still clock, under the heading "Claude reads this next" ("Claude reads these next" for several). One "Send now" button gives Claude all waiting messages at once. There is no Remove per message; Stop gives them back to the box. A message sent while a card waits waits the same way and goes to Claude once the last card is answered, as in Synopia. from: R5.5, FR-VIEW-04, FR-SES-14, R9.8
- **P3.6** The transcript is Synopia's plain monospace text with Markdown drawn in it. from: R5.3, FR-VIEW-02, FR-VIEW-11
- **P3.7** Every reply and every code block has a "Copy" button. from: R5.10, FR-VIEW-11a
- **P3.8** A turn's steps fold into one line such as "Read 12 files, searched twice". "Show steps" opens the list; a step's raw form sits under its "Details". A single step that still runs reads in the present, in the live line's words, "Running a command" or "Reading 1 file", and turns past ("Ran a command") when it ends; among several steps the running ones are counted, "Ran 3 commands 1 running" (2026-12-04). The live line always has words: "Running" and the command's description, "Running a command" before it has one, "Thinking" while no step runs. from: R5.6, R5.5, FR-VIEW-05
- **P3.9** Background work is one line between the chat and the box, shown while something runs or a scheduled task is set up: "2 helpers working, 1 command running, 1 scheduled task", with "Show", which opens the list in place and turns into "Hide". The list holds only what runs or is set up: running helpers with "Show steps" and "Stop", running commands with "Show output" and "Stop", and scheduled tasks. What ends leaves the list and stays in the chat: a helper's report lands as a folded line with "Read it", and a stopped command leaves a line with "Show output". from: R5.7, R5.8, R5.12, R7.1, R7.2, FR-VIEW-06, FR-VIEW-07, FR-VIEW-13, FR-BG-01 to FR-BG-06, FR-BG-09
- **P3.9a** Scheduled tasks Claude sets up (repeating or one-off) show in the same list, each with its prompt's first line and "Repeats <schedule in words>" or "Runs at <time>". A task has no Stop: to cancel one, the user asks Claude in the chat. A chat with a scheduled task stays open for it. A run the task makes shows in the chat like any turn, marked "Scheduled task". Known gap carried over from Synopia: a run that falls due while Plumie is closed or restarting is missed. from: FR-BG-08, FR-STAT-02
- **P3.10** "Find" in the header's menu (P3) opens a find bar with the count ("2 of 5" or "No matches"), "Previous", "Next" and "Close"; ⌘F, ⌘G, Shift+⌘G and Esc do the same. from: R5.12e, FR-VIEW-22, R9.9
- **P3.11** The chat stays where the user reads while replies arrive; "Jump to latest" appears when they are not at the end. from: R5.12d, FR-VIEW-21
- **P3.12** A long chat loads its start on "Show earlier". from: R5.12a, FR-VIEW-14
- **P3.13** After a restart or a crash the app shows the same chat, scroll place, draft and half-answered card. from: R3.9, FR-STATE-01, FR-STATE-02
- **P3.14** "Actions" opens a list above the box, with its own find field and "Close": the user's own skills and commands first, then Claude's built-in commands under "Built into Claude", each by plain name with a one-line description. Built-in commands that a Plumie button already does (Change model…, Connections, Find) are left out. Picking one puts it in the box as a labelled piece with "Remove"; the user adds what it's for and presses Send. Typing `/` is just text. With none of the user's own, the list says "Your Claude has no actions of its own." from: R5.14, FR-BOX-04
- **P3.15** "Close chat" in the header asks "Close this chat? Claude stops working on it." with "Close" and "Cancel" only when closing would stop something: Working, Waiting for Claude, Needs you, or a scheduled task. Otherwise it closes at once. ⌘W does the same. The chat moves to Past chats, and the next chat in the list shows. from: R3.6, FR-SES-04, R9.6
- **P3.16** "Change model…" is an item of the chat's menu (P3), after "Rename…", with what runs and how hard it thinks on its right: "Opus 5.5, Medium". With "Default" chosen it names the model Default runs now; the list marks "Default" as picked. It opens, under the header's arrow, the list headed "Model": the models Claude offers, and under the selected one how hard it thinks as "Thinking: Low, Medium, High" (the levels Claude lists). The mouse or the keys pick one; Esc, Close or a click elsewhere closes it. The choice holds for this chat and applies from the next message. A typed `/model` opens the same list. A helper's or a command's view has no chat menu, so no model item. from: R3.7, decision 31
- **P3.17** While Claude tidies up a long chat, the live line reads "Tidying up a long chat" with Synopia's shrinking rings, and Stop still works. Then one line stays in the chat: "Tidied up a long chat at 15:02. Claude now works from a summary of the earlier part; all of it stays here to read." Nothing above it leaves the view. from: FR-STAT-02

### P4 Claude's asks: questions, permissions, plans

- **P4.1** When Claude asks something, one card opens above the box with a red "Needs you" header that names the ask. The chat ends with one "Waiting for you" line and never repeats the question. The chat's sidebar row reads "Needs you" and the Dock badge counts it. With several asks, the header's right end reads "1 of 2 asks". An ask in another chat changes only that chat's row and the badge; the window never switches chats on its own. from: R6.1, R6.2, FR-NEED-01, FR-NEED-02, R2.6, FR-PLAT-11
- **P4.2** Every choice on a card is a labelled button in its footer or a clickable row. The card never takes the keyboard from the message box: its text fields are its only typing. Enter in a field does the button beside it ("Next", "Send answers", "Don't allow", "Send changes"); Esc does "Back" or leaves the field. The card takes at most 60% of the chat's height. Green marks only the buttons named Send. from: R6.4, FR-NEED-04
- **P4.3** **Questions.** One question shows at a time; each other question is one plain-text line with its answer or "Not answered". "Back" and "Next" are the one way to move, and a pick never jumps on its own. A pick is a click on its row: a round mark picks one, a square mark picks any, and "Recommended" sits under the option Claude marked. "Something else…" opens a text field in its row at once, and what the user types is the answer, with no save step. Once something is picked, one "Add a note" button sits under the options. The footer reads "Question 2 of 3" and names the questions still open; "Send answers" turns green once all are answered. from: R6.3, FR-NEED-03
- **P4.4** **Permissions.** Each button acts on one click, with no pick-then-Send. Plumie's sentence leads, such as "Claude wants to change 2 files in this chat's folder", and Claude's own words follow as "Claude's reason: …". "Details" shows the command, the folder, what "Allow for this chat" remembers, and that closing the chat forgets it. Buttons, of equal weight: "Allow once", "Allow for this chat", "Don't allow". "Don't allow" opens an optional reason with "Don't allow" and "Back". from: R6.5, FR-NEED-05
- **P4.5** **Plans.** The plan shows on the card under "Claude's plan" and scrolls inside it, so the buttons stay on screen. Buttons: one "Approve", which returns to the chat's own permission setting as Synopia does, and "Ask for changes", which opens a field with "Send changes" and "Back". from: R6.6, FR-NEED-06
- **P4.6** An ask another app holds, such as a Terminal window, shows read-only: "Claude asked this in another app. Answer it there.", with no button. The card goes when the answer arrives. "Continue here" stays on the chat's own line (P7.7). from: R6.8, FR-NEED-07, FR-NEED-08
- **P4.7** An ask left open when the app quit shows "Not answered (Plumie quit)". from: R6.8, FR-NEED-09
- **P4.8** When Claude wants to hand the work to a new chat, a permission card reads "Claude wants to start a new chat to continue this work". from: R3.15, FR-SES-20
- **P4.9** Answers show in the chat as the user's turn, in words. from: R6.7, R5.11, FR-VIEW-12
- **P4.10** A send that fails keeps the card and its picks, with one red line, "Your answers weren't sent.", and "Send again" and "Copy what happened". new
- **P4.11** When the ask closed before the answer arrived, the card reads "Claude stopped before your answers arrived." with "Put answers in the message box" and "Close". new

### P5 What Claude made

Showing files inside Plumie waits for a later round (decision D4). P5.1 is retired.

- **P5.2** Under a reply that made or changed files, a heading line ("2 files: 1 new, 1 changed"; one kind alone reads "3 files: new"), then one line per file, as Synopia's Files changed row: the file's name as a link, with "in <folder name>" when the file is outside the chat's folder; then "new" for a file Claude created, or its line counts (`+3 −1`, green and red) for one it changed, the counts lined up in one column; then a small magnifier button, "Show in Finder", always drawn and reached by Tab. Over 5 files, the first 5 show, then "Show N more", the one overflow control. The heading names every kind present with its count, so they add up to the total: "new", "changed" (a file a shell command changed with no diff reads "changed" in the counts' place), "moved or deleted" (P5.7), and "unnamed": files a shell command changed that Claude Code counts but doesn't name (its `moreFiles`), which have no line, with a tooltip saying so ("14 files: 1 new, 9 changed, 1 moved or deleted, 3 unnamed"). (2026-12-04, the author on a list that read "14 files 1 new, 10 changed", "Show 6 more" and "and 3 more files": "we have duplicated X more, and they don't even agree". The second line was Synopia's "and N more files" for those unnamed files.) (2026-12-04, the author: "I think it's generally noisy to have all the buttons there. I think we should get closer to Synopia. Maybe show the diff numbers and small loupe icon to reveal in Finder." Before, each file had a kind word such as "Text" and the buttons "Open", "Show in Finder" and "Copy file" on a second line; to copy a file, use Finder.) from: R5.9, FR-VIEW-08
- **P5.3** A click on a file's name sends a page to the browser and an image or a document to its usual app, and shows a text file in the app's preview with "Open in app" and "Close". On a changed text file the preview marks the changed lines and says "Claude changed 4 lines in this file"; the line-by-line comparison sits under "Details". The preview always shows the file as it is now. A click on a file's counts, or on "new", opens its diff in place under its line, as in Synopia's Files changed row: the view an Edit step expands to (R5.6), cut at 20 lines with "Show all N lines", a new file's whole content in green; the tooltip reads "Show changes", then "Hide changes", and a second click closes it (decision 33). The name opens the file; the counts show what changed. from: R5.9, FR-VIEW-09, FR-VIEW-10
- **P5.4** A file path in Claude's text is a link that opens on a plain click. A name of a file that isn't there stays plain text. from: R5.9, FR-VIEW-10a
- **P5.5** Dropped (2026-12-04): no "Ready for you" on created files, no "Done reading", no "Ready for you: N files" in the sidebar, and the Dock badge doesn't count files (decision 4).
- **P5.6** "Open folder", on the header's "Works in" line (P2.2), opens the chat's folder in Finder from the first message on, once the folder exists. It is how the user finds all the chat's files again. new
- **P5.7** A file that was moved or deleted reads "Moved or deleted" on its line, with no link and no "Show in Finder". Plumie checks each time it shows the chat, so a file put back opens again. new

### P6 Connections

The connections are whatever the user's Claude CLI has configured: the user's own, plus the shared ones of the chat's folder. Plumie shows them and offers only what the CLI offers.

- **P6.1** "Connections" in the chat header's menu (P3) opens the list over the chat, in the chat's place, with "Close" to bring the chat back. Each row shows a status word and a distinct shape: Connected, Connecting, Needs sign-in, Not working, Off. A folder's shared connection has the second line "Shared by this folder". The Connections item itself carries no mark or count. from: R5.15, FR-BOX-05
- **P6.2** A row shows only the buttons its state allows: "Sign in", "Sign out" (only on a connection that signs in), "Reconnect", "Turn off", "Turn on", and "Details" on a Not working row, which shows the raw error. "Sign in" opens the browser; the row reads "Waiting for the browser…" with the turning mark and one button, "Cancel". Success turns it Connected and "Signed in" fades. A failure leaves one sentence on the row and "Sign in"; Cancel leaves no error. from: R5.15, FR-BOX-05
- **P6.3** The live line and the step line name the connection, such as "Looking in <connection name>". from: R5.5, R8.2
- **P6.4** Plumie doesn't add or remove connections. The list has "How to add a connection", a link to the official page. new
- **P6.5** A folder's shared connections start as Claude Code starts them in an Agent SDK session, without asking, as in Synopia today. Plumie adds no approval step and writes no setting; "Turn off" on the row is the control. Pending the author's confirmation (see Open). from: R5.15, FR-BOX-05

### P7 Errors and recovery

- **P7.1** A failed turn stays in the chat as a line that says what happened, with one fixing button ("Try again", or "How to sign in", since Plumie never signs in for the user) and the raw text under "Details". from: FR-SES-12, R8.2
- **P7.2** A connection that fails during a turn leaves a line in the chat at that step. It names the connection and has "Reconnect" (or "Sign in"), "Open Connections" and "Copy what happened". Claude finishes its turn; once the connection is fixed, the line reads "<connection name> works again" and stays as a record. The user writes the next message. from: R5.15, FR-BOX-05
- **P7.3** A refused action, such as sending while the app reconnects, shows next to its control until the next action. from: Arch Q9
- **P7.4** After 16 minutes without progress, the live line reads "No sign of progress for 16 min" with "Stop" and "Try again". from: R8.2
- **P7.5** A retry reads "Trying again (4 of 10) in 3 s"; the CLI's sentence sits under "Details". from: R8.2
- **P7.6** When the window loses the background part, it reads "Reconnecting…"; if that fails, "Something went wrong" with "Try again" and "Copy what happened". from: R2.8, FR-PLAT-10
- **P7.7** A chat open in Terminal reads "This chat is open in Terminal" with "Continue here". from: R3.2, R3.10, FR-SES-08 to FR-SES-11
- **P7.8** When a chat's folder was moved or deleted, the chat stays readable and reads "This chat's folder was moved or deleted" with "Continue in another folder", which opens the folder list (P2.3). Continuing keeps the row, the title and the group, and the chat reads "Continued in <folder name>". from: R3.11, FR-SES-16
- **P7.9** "Copy what happened" sits on every error line, where it is needed, and nowhere else (decision 29). It copies a plain-text log: app version, Claude version, recent steps and errors with times, including a failed connection's name and its raw error. No chat text, no secrets. Its tooltip says: paste it into a Claude chat and ask what went wrong. new
- **P7.10** When the Mac runs low on memory, a sidebar line names the largest chat with "Close it". from: R2.9, FR-RES-07

### P8 List of chats

The sidebar is Synopia's (decision 30): its layout, structure, behaviour and look are R4.1 to R4.7, in Plumie's words, with only the exceptions below. Its keys stay Plumie's (⌘⇧[ and ⌘⇧], no Ctrl+J/K).

- **P8.1** As Synopia (R4.2): each row shows its status mark in its 1px box, the title, the state word with its details, the "Now" line, then one sub-line per item running in the background (P8.10). A long title ends in "…" on the row; the header shows it whole, wrapping onto more lines. As Synopia, a chat with no message yet has no row: it gets one with its first message (P1.1); while it exists, "New chat" shows it (P2.1). A chat whose folder is gone has a row like any other; the chat itself says so (P7.8). No "N to review" and no "Ready for you" line (P5.5). from: R4.2, FR-SIDE-02
- **P8.2** As Synopia (R8.2): the row has the backend's state, its mark and its details, in Synopia's words where they are plain and the live line's otherwise: "Thinking", the turning arc; "Running a command, 2m 14s", the moving `>_`; "Tidying up a long chat", the shrinking rings; "Trying again (4 of 10) in 3s", the amber dashes turning backwards; "No sign of progress for 16 min", the frozen arc; "Needs you, 12 min", two red bars seesawing; "Waiting for Claude", the still ring, whenever the turn is over, not stopped or failed, and a helper or a command of Claude's runs in the background (the backend's count), whatever the writer says; a scheduled task alone doesn't count (kept from Plumie: else a helper running after the turn left the row blank); "Stopped, 5 min", a grey square; "Failed, 5 min", a red square; Done, a grey check, shown only in Past chats on a chat the user closed. Messages Claude reads next add ", 2 queued" to the words, never to the mark, here and on the panel's "Main chat" line. Kept from Plumie: Synopia's "Your turn" and "Idle" show no word, no age and an empty mark box, and the background panel's "Main chat" line shows no word and no mark then either (decision 27); signed out reads "Signed out" with the red bars (P1.3). Running marks always move. from: R8.1 to R8.3, FR-STAT-01, FR-STAT-03
- **P8.3** A "Past chats" button at the sidebar's foot, beside "New chat" (P2.1), opens Past chats in the conversation card, with a search field and "Back to chat". When nothing matches, one plain line says so and the field keeps its text. Opening a past chat puts it back in its old group. from: R3.2, FR-SES-03
- **P8.4** "Move to group…", on the header's second small line, lists the groups, "Not in a group" and "New group…". Groups are Synopia's tree (R4.3 to R4.7): a double-click on a group's name opens its name field in the heading, as Synopia's (Enter or leaving the field saves, Esc cancels), and a drop that makes a new group opens the same field. Kept from Plumie as well: each group heading has one "Edit" button: a name field with "Save" and "Cancel", "Move up", "Move down" and "Remove group". Removing a group moves its chats to "Not in a group". There are no "…" buttons. Dragging rows and groups works as in Synopia. from: R4.3 to R4.7, FR-SIDE-03 to FR-SIDE-05
- **P8.5** The list shows only chats started in Plumie. from: R3.1, FR-SES-01
- **P8.6** Removed (decision 29): Plumie has no Help page. Every control says what it does by its word and its tooltip (principle 1).
- **P8.7** The look control offers three labelled choices: Light, Dark, Match my Mac. from: R11, FR-LOOK-02
- **P8.9** As Synopia (R4.3): the "Not in a group" heading always shows, at the same level as the groups, with the same indent and no guides. In each group, chats keep the order they started, newest at the top; dragging a row reorders it. from: R4.3, R4.7
- **P8.10** As Synopia (R4.2, R4.4): under a row, one sub-line per helper and command running in the background for that chat, and each scheduled task: exactly the items of the background list (P3.9), in the same order and nesting at every depth, each indented one level per depth with its 1px corner under its parent's mark. Each line has its kind mark, moving while it runs, and its name; no timer, no count and no state word. The user's own `!` commands carry the `!`; a command Claude left running reads "Left running" on hover. A line goes when its item ends, after the same 5 s the list keeps it. The chat's background line (P3.9) stays. Decision 30. from: R4.2

### P9 Stability and updates

- **P9.1** Plumie has its own name, bundle id, state folder and background process, runs next to Synopia and shares nothing with it. decision D1
- **P9.2** Closing the window keeps Claude working. Quit asks "Claude is still working on 2 chats" with "Keep working in the background" and "Stop Claude and quit". from: R2.8, FR-PLAT-04 to FR-PLAT-07
- **P9.3** The Agent SDK and the Claude CLI are used through their documented surface only. The SDK version is pinned; moving it is a change of its own that passes the checks. from: R2.2, FR-PLAT-02
- **P9.4** An entry or step the app doesn't know shows as "Claude did a step", its raw form under "Details". new
- **P9.5** The app doesn't update itself. An "About" window shows its version and build date. from: R2.8, FR-PLAT-08, FR-PLAT-09
- **P9.6** A fork builds with one command and checks with one command, offline, with no accounts. A README written for the user's Claude session explains the layout and the rules. new
- **P9.7** Idle chats release their memory and wake within seconds on the next message, the live line reading "Waking up…". from: R2.9, FR-RES-03, FR-RES-08, FR-RES-10
- **P9.8** View > Zoom In (⌘+, also ⌘=), Zoom Out (⌘−) and Actual Size (⌘0) zoom the whole window's content as Safari does, in Safari's steps from 50 % to 300 %; Zoom In and Zoom Out stop at the ends. The zoom is kept across launches and applied before the first paint. At every step the sidebar keeps the traffic lights' strip free and the window moves by that strip. Decision 32. new

## 4. Left out from Synopia

"Advanced" means kept in the code and shown only after "Details" or "Show steps".

- **Dropped:** keyboard modes and single-letter keys (R9.1, R9.2, R9.5, R9.8); typing `/` to open the command list (R5.14); the developer harness and "Rules differ" card (R3.17, R5.17); backend self-update (FR-PLAT-08); the typed sign-in refresh (R2.3); typed folder paths (FR-SES-19); the CLI slug as title (R3.4); hidden clicks on the live line and Alt-click (R5.5, R5.9); PRs and tab name in the header, since a chat is never about one PR (R5.1); the closing note (FR-SES-15); setup checks.
- **Advanced:** memory per chat (R2.9); step diffs with `+N −M` (R5.6).

## 5. Decisions

1. **Helpers and background commands:** one line between the chat and the box, with "Show" (P3.9), no side panel. Why: everything stays reachable, and the user steers only the main chat.
2. **Skills shipped with Plumie:** none; "Actions" shows what the user's Claude has. Why: a bundle would be a workflow of its own.
3. **The sentence on a permission card:** Plumie writes it from a fixed sentence per kind of step (reading files, changing files, running a command, the web, a connection); any other kind shows Claude's description and the step's plain name. Why: Claude's own sentence can be wrong about what a command does, so it follows as "Claude's reason".
4. **"Ready for you": dropped (2026-12-04).** Files Claude made get no mark, no "Done reading", no sidebar count and no Dock badge count (P5.5). The author: "Let's drop it, strip it closer to claude shell, try not to be smart on what is usable for PM or not." and "We said to drop done reading. They can copy from finder". Why: the file line shows what changed, as Claude Code does, and Plumie doesn't guess which files the user should read. Before, every file Claude created was "Ready for you" until "Open" or "Done reading". The `For review: ` helper prefix is a developer convention Plumie doesn't ship.
5. **Chat folder names:** the date and time of the first message, never renamed. Why: renaming a folder Claude works in can break its paths.
6. **How a fork gets the author's fixes:** tagged releases with short notes, no automatic pull. Why: nothing changes under the user without notice.
7. **"Open with…":** no. Why: "Show in Finder" already reaches every app, so a second button is a duplicate way.
8. Replaced by decision 21.
9. **Files per chat:** files show under the reply that made them (P5.2), and "Open folder" on the header's "Works in" line (P5.6) shows them all. There is no header "Files" list and no second "Open folder" button. Why: each was a second way to open the same thing.
10. **Where chat folders live:** `~/Plumie/` (the author, 2026-12-03). Why: `~/Documents/` makes macOS ask for access first, a setup step; Application Support hides the files.
11. **Connections:** the same as Synopia's MCP panel (FR-BOX-05), every action a visible button (the author, 2026-12-03: "allow connecting like we do in Synopia now").
12. **"Allow for this chat", not "Always allow":** Why: the rule is forgotten when the chat closes, and "Always" says the opposite.
13. **A message sent while a card waits:** it waits as "Claude reads this next" and goes after the last card is answered, as Synopia holds it (FR-SES-14). Why: the card stays the one place to answer.
14. **Plan approval:** one "Approve", as Synopia. Claude Code's second approval, which also lets Claude change files without asking, is a setting, and Plumie keeps Claude's settings untouched; it is under Later ideas.
15. **"Done":** shown only in Past chats. Why: marking an open chat as done would need a new "seen" state; an open chat that finished shows no word (decision 26).
16. **Close chat asks only when it would stop Claude** (P3.15). Why: otherwise nothing is lost, since Past chats reopens the chat with its whole history. Asking every time, as the earlier draft did, lost.
17. **Ordering groups and chats:** "Move up" and "Move down" in each group's Edit are the visible way to reorder groups; chats in a group keep newest first. Dragging stays as an extra for both. Why: every function keeps a visible button, and drag costs nothing for those who use it. Dropping drag, which the storyboard recommended, would have lost reordering chats inside a group.
18. **The Claude version:** chosen from a button, with effort shown as "Thinking: Low, Medium, High" (P3.16). Why: Synopia lets the user choose it; read-only, as the earlier draft had it, would drop a function. Superseded in part by decision 28 (2026-12-04): the button moved from the header to the box's row; and by decision 31: it is "Change model…" in the chat's menu.
19. **Claude's built-in commands:** listed in Actions under "Built into Claude", except those a Plumie button already does (P3.14). Why: commands such as tidying up on demand stay reachable, with one way to do each thing.
20. **Scheduled tasks have no Stop:** the user asks Claude to cancel one. Why: no documented call cancels a task, and a Stop that sends a message in the user's name would write for them.
21. **A folder's shared connections:** they start without asking, as in Synopia today, show "Shared by this folder" and have "Turn off" (P6.5). Why: it is what Claude Code does for every Agent SDK client, the row says where it came from, and asking would mean Plumie writing Claude's settings. The author accepted the design as recommended (2026-12-03).
22. **No "Try again" on a failed connection's line** (P7.2). Why: Claude has already answered without the connection; after Reconnect the user says what to do next, so Plumie writes nothing for them.
23. **No mark on the Connections button.** Why: the problem shows in the chat at the step that hit it; a mark would be a second place for the same news.
24. **Many files under one reply:** the first 5, then "Show N more" (P5.2). Why: forty file lines would push Claude's reply off the screen.
25. **Shell mode stays** (P3.1a; the author, 2026-12-04: "we should not really lose functionality. I just wanted better discoverability and movement in Plumie."). Plumie keeps Synopia's functions and makes them easier to find: Esc leaves the mode as Backspace does, and the placeholder and the `!` mark's tooltip say how.
26. **A plum frame and icon** (the author, 2026-12-04: "plum frame and icon, to tell Plumie from Synopia"). The app frame and the icon tile are a muted plum, `#462F40` in light mode and `#20171E` in dark mode, where Synopia keeps its slate; in dark mode the cards are a low-chroma plum-grey (`#312A2F`) to match. Everything else of Synopia's look stays: the grain, the content on light cards, the white card and green agent mark on the icon, and status colours that keep their contrast on the frame. Why: side by side, the two apps looked the same.
27. **No "Your turn" indicator** (P8.2; the author, 2026-12-04: "Completely remove your turn indicator."). A finished turn that isn't stopped, failed, waiting or needing you shows no status word, no age and an empty mark box on its sidebar row, and no word or mark on the background panel's "Main chat" line. Why: a quiet row already says Claude is done; only the states that need attention or are still moving get a word.
28. **The chat's header** (the author, 2026-12-04, picked option A of `prototype/plumie/header-storyboard.html`; P3, P2.5, P3.1, P3.10, P3.16, P6.1, P8.1, principle 2): "Close chat" with an arrow beside it, across a 1px line, whose menu holds Find, Rename… and Connections. The Claude version moved to the box's row as "<name> · Thinking: <level>", naming what runs, with Default marked in its list. The buttons share only the title's line; the title wraps, and the Now, Works in and group lines run the full width. The menu has a Mac menu button's keys; ⌘F and ⌘W stay. Principle 2's check allows an item in a menu whose labelled button is drawn. Why: five text buttons took the title's room, and the version label alone was the widest. The split's known risk, a near miss on the arrow closing the chat, is met by two separate halves, an arrow wide enough to hit, the menu opening only from the arrow, and P3.15's question whenever closing would stop something. Not picked: option B, a "Chat" menu button with Close chat beside it, the same menu behind a second button; option C, Find, a "Chat" menu and Close chat, which the storyboard recommended to keep Find one click. The author picked A. The version as a short header button lost because it kept half the width and "Medium" alone doesn't say what it is; as a menu item, because which version runs was hidden. The storyboard is design history; this page wins where they differ.
29. **New chat and Past chats at the sidebar's foot; no Help, and no footer "Copy what happened"** (the author, 2026-12-04: "I think I liked the New chat and Open chat in the bottom of sidebar better. Remove the help and copy what happened."). The foot is one row, as in Synopia's: "New chat" (the pill), "Past chats" (quiet), the look switch at the right (P2.1). The Help page is gone: the shell's menu bar has no Help menu to take it, and each control already says what it does. "Copy what happened" stays on every error line (P7.9). Why: the two buttons that start or reopen a chat sit together where Synopia keeps them, and the foot carries nothing that is needed only when something goes wrong.
30. **The sidebar is Synopia's** (P8.1, P8.2, P8.4, P8.9, P8.10; R4.1 to R4.7; the author, 2026-12-04: "Just restore synopia left sidebar for me.", "There was nothing wrong with left sidepanel in Synopia." and "Restore the sidebar layout from Synopia. Keep Plumie vocabulary and maybe skip the keyboard shortcuts."). Back from Synopia: the background sub-lines under each row; the row's state, mark and details in Synopia's own words where they are plain ("Running a command, 2m 14s", "Thinking, 2 queued"; the author, 2026-12-04, on the word table: "treat it as a spirit of explaining things in common terms... but not absolute truth"), and the live line's where it already says the same thing ("Tidying up a long chat", "Trying again (4 of 10) in 3s", "No sign of progress for 16 min"); "Not in a group" always shown; a double-click on a group's name renames it (the author: "Yes, it's ok to double click, it's standard"); no row for a chat with no message yet and no "Folder moved or deleted" note on a row (the author: "Well, we were supposed to restore Synopia layout"). "Left running" stays on hover, since Synopia's "Detached process" is a developer's word. Kept from Plumie: "Waiting for Claude" whenever Claude's background work runs, whatever the writer says, and not for a scheduled task alone (P8.2); no "Your turn" word or mark (decision 27), no "Ready for you" line (decision 4), no Help and no "Copy what happened" in the foot, "New chat" and "Past chats" in the foot (decision 29), the plum frame (decision 26), each group's Edit button, and Plumie's keys (no Ctrl+J/K). Why: Synopia's sidebar already showed at a glance what each chat does and what runs for it; Plumie's changes there took information away and gained nothing.
31. **The model is in the chat's menu** (the author, 2026-12-04: "Whoa, move the model button from my text box and put it into the chat menu as Change model."; P3, P3.1, P3.16). "Change model…" sits after Rename… in the header's menu, with what runs on its right ("Opus 5.5, Medium"), and opens the list headed "Model" under the arrow; the box's row is back to Attach and Actions, then Stop and Send. The word "model" is shown: the word table guides plain wording but is no ban (the author, 2026-12-04). Supersedes decision 28's version button on the box's row. Why: the message box is for writing; a setting that changes rarely belongs with the chat's other settings. Decision 28 had kept it out of a menu so that which model runs stays seen; the item's right side shows it whenever the menu opens.
32. **The window zooms as Safari does** (the author, 2026-12-04: "Please allow Cmd +/- to zoom for when I'm screen sharing."; P9.8). A View menu holds Zoom In, Zoom Out and Actual Size with the Mac's usual keys; the menu is the one way, the keys are its extras. The whole page zooms (WKWebView `pageZoom`), not the text alone, so the layout keeps its proportions; the zoom is remembered, since a screen-sharing setup repeats. Why: on a shared screen the viewers need everything larger, and ⌘+ is the key every Mac user tries first.
33. **A file's diff opens in place from its counts** (the author, 2026-12-04: "where are my diffs in Plumie? I see the numbers but can't expand diff"; P5.3). The `+N −M` counts, and "new", are the diff's toggle, as in Synopia's Files changed row (R5.9), in the same diff view an Edit step expands to (R5.6), cut at 20 lines with "Show all N lines"; the name keeps opening the file. Why: the numbers looked like they would open the change, and the comparison was only one level down inside the preview's Details. The preview's marked lines and Details stay for now.

## 6. Later ideas

- Claude Code's "approve and auto-accept edits" on a plan: approve the plan and let Claude change files without asking for the rest of the chat (decision 14).

## 7. Open

- **"Something else…" opens its text field on the first click** (P4.3). To check in the build: Synopia's docs don't say whether its click opens the field today.
