#!/bin/bash
# Runs a page check over CDP against the scripted SDK (app/backend/dev/scripted-sdk.ts), in a fresh state folder.
#   app/web/dev/cdp/run.sh [--times] all   every check below, one per core at a time (PLUMIE_CDP_JOBS): the failing suites and their
#                                  failures, then one line with the result and the time; --times: every suite's row with its seconds
#   app/web/dev/cdp/run.sh [--times] <suite> <suite>…   those suites, as `all` runs them
#   app/web/dev/cdp/run.sh [--times] changed [base]     the suites a change against base (default main) can break (`changedSuites`
#                                  below; app/check.sh --changed): a cheap check while you work, never the gate before a merge
#   app/web/dev/cdp/run.sh perf    the performance budgets, opt-in and never in `all`: stream, find and bigchat with PLUMIE_PERF=1, one at a time,
#                                  each bounding the main thread's longest task and summed work from a Chrome trace; run it on a quiet machine
#   app/web/dev/cdp/run.sh dnd     drop rules (R4.5), then a backend restart and the restored layout
#   app/web/dev/cdp/run.sh gap     the gap between groups (R4.5, 2026-12-01), light and dark: open while dragging with the tween, dashed "New group", a drop makes a group of that session alone there, its name field on the title, Esc keeps it, out of a two-session group, with shots
#   app/web/dev/cdp/run.sh grouporder  reordering groups (R4.5, 2026-12-02), light and dark: a heading drags the whole group, only the places between groups are targets (blue line and dot, no row, no gap), the third group to first kept over a reload, a click stays a click, a double-click renames, Not in a group isn't dragged, a session's drag as before, with shots
#   app/web/dev/cdp/run.sh keys    no keyboard modes (Plumie P3): typing goes to the box from anywhere, old letters only type, Esc closes the nearest thing then stops Claude, ⌘⇧[ ], the box's Stop, cards answered by clicks ("Something else…" focused on one click, Add a note, Don't allow's reason, Ask for changes, Esc doing Back), a new card never takes the focus
#   app/web/dev/cdp/run.sh menu    the Actions list (P3.14) and the model list (R5.14, R3.7, P3.16, decision 31: no button on the box row; the header menu's "Change model…" with what runs beside it, Default named for what runs and marked in the list, opened by a click, by keys and by /model, a pick, Esc and Close; full-window shots in PLUMIE_MODEL_SHOTS when set), with the invented harness plugin: `/` typed first and the Actions button open the one list (decision 39), typing narrows it, ↑↓, Tab, Enter and a click pick, an action runs its menu item's function, a skill goes in as `/<name> ` text, Esc and Close keep the text, a `/` mid-text opens nothing (shots of `/re` in PLUMIE_SLASH_SHOTS), its row, a typed bare name sent as `harness:` (FR-HAR-03)
#   app/web/dev/cdp/run.sh modes   Change mode… (P3.18, decision 44): the mode beside the item, the list headed "Mode" by a click, by keys and from the Actions list, the current mode marked, the risky mode worded as risky, a pick sends setMode and the item follows the backend's answer, Esc and Close send nothing; shots in PLUMIE_MODE_SHOTS when set
#   app/web/dev/cdp/run.sh states  session states of status.ts (R8.2) on the states fixture, with shots
#   app/web/dev/cdp/run.sh earlier loading earlier items, on a long transcript generated into the temp state: nothing loads at the top by itself, its Show N earlier button keeps the place
#   app/web/dev/cdp/run.sh bigchat a very long chat (2026-12-15) of a real one's shape: the log holds a window of it, typing and scrolling stay off the log's layout, Find and the report links still reach its first turns; with PLUMIE_PERF=1 (run.sh perf) also the key-to-frame and scroll frame budgets
#   app/web/dev/cdp/run.sh peers   messages between sessions (2026-12-09): an incoming one reads "Message from <name>" on its card where a prompt goes, no envelope or paragraph for Claude, not a helper's report, the name a link to a chat Plumie has; a SendMessage step reads "Sent a message to <name>" and expands to its text; a helper's report unchanged, its text clean, with shots
#   app/web/dev/cdp/run.sh replies  Claude's reply to a helper's report (P3.20): the "Reports to read" card's "Claude replied", "Claude didn't reply" and "Claude is reading it" with the turning mark, its click on the reply or the report, two cards sharing one reply, a short line not counting, "On the report(s) from" over each reply with each name going to its folded report, with light and dark shots
#   app/web/dev/cdp/run.sh csp     the page under its CSP, the H1 payload, an injected handler blocked
#   app/web/dev/cdp/run.sh files   files changed with a Bash command's edits (R5.9), with a shot
#   app/web/dev/cdp/run.sh made    the files Claude made under each reply (Plumie P5.2 to P5.7) on a generated chat with real files, with --dry-run: the lines (a link, new or +N −M, the loupe), the name opening by kind, a changed file's preview and Details, "and N more files (click to expand)", a gone file and one put back, with shots
#   app/web/dev/cdp/run.sh steps   Claude's Bash steps, foreground and background, and its Monitor folded into one line and expanded in place, no run row; the background shell's and monitor's cards opening the shell view with its crumb, a Past line for one over at once; a running Bash expanded in place, no card, its live line opening its shell view, its crumb back (K and J switch nothing), its result landing in the open view, other steps expanded with show all and a live update, a single step folded, every step line one line at a wide and a narrow window, the gutter marks (no selection, no click, the row's time on hover) (R5.6, R7.1, R7.2), with shots
#   app/web/dev/cdp/run.sh preview the file preview (R5.9) on a generated session pointing at a repo file, a binary and HTML, with --dry-run: arrows, Home and End, letters taken, the header Find and ⌘F, the find bar's Previous, Next and Close
#   app/web/dev/cdp/run.sh tween   sidebar sub-lines: height then fade, fade then height, no jump, guides aligned, instant with reduced motion (R8.1, R4.3)
#   app/web/dev/cdp/run.sh images  image thumbnails, the viewer and pasted images (R5.13): the viewer's Previous, Next (disabled at the ends), Actual size / Fit to window and Close, the always-drawn Remove, on made-up images generated into the temp state, with shots
#   app/web/dev/cdp/run.sh rail    the background panel's tree on the rail fixture: a subagent's own shells and monitors under it, guides, a Stop on each running shell's and monitor's card and none on a subagent (R7.1), a shell or monitor opened in the pane with its output, the wheel and Show earlier output, its row's Stop (R7.2), a To review card jumping to its report (R7.1), cards from before a /clear marked reviewed and a refused mark's toast (FR-REV-01), stuck subagents read done: left over after its report, finished with no word, a step with no result (FR-BG-10), with shots
#   app/web/dev/cdp/run.sh motion  running marks always move (R8.1), the sub-line tween, reduced motion (R8.5), square marks, marks on the box and gutter (R8.6)
#   app/web/dev/cdp/run.sh extcard a question and a plan asked in another app: needs you, the read-only card with the plan on it and "Answer it there", then answered (R6.8, P4.6), with shots
#   app/web/dev/cdp/run.sh asks    Claude's asks (Plumie P4): a question set one question at a time with Back, Next and Send answers, a pick that never jumps, multi-select, Add a note, Something else…; a permission's sentence per kind of step, Claude's reason, Allow once, Allow for this chat, Don't allow with its reason, Details; a plan scrolling in the card at most 60% high with its scroll bar, Ask for changes; another chat's ask changing only its row and the badge, 1 of 2 asks; a failed send's Send again and Copy what happened, Claude stopped first and Put answer in the message box, with shots
#   app/web/dev/cdp/run.sh restore the exact UI state after a page reload and two backend restarts on the same state folder (R3.9): card picks by click, an open "Something else…" field and the box's focus come back
#   app/web/dev/cdp/run.sh background  Send to background (R9, P3): the box row's button shown only while a foreground step runs in a driven session, also in its shell view, one click sends, keeps the focus; b, b types; one Esc stops Claude, with shots
#   app/web/dev/cdp/run.sh dark    dark mode (section 11): follows the system live, the switch stored and kept over a reload, no light background left, with shots
#   app/web/dev/cdp/run.sh titles  title changes in the transcript (R5.12c): two Retitled lines in place, kept over a reload and a backend restart, with a shot
#   app/web/dev/cdp/run.sh queued  the pane as one panel and messages sent during a turn (R5, R5.5): the box as the last row under its line with its row of buttons, the band edge whole and edge to edge, clock bands with Send now alone on the latest band's bottom edge below the live line, pinned when scrolled up, the box counts them, they land with nothing moving, a send scrolls to the end only from the end, an interrupt puts one back in the box, long tokens wrap, with shots
#   app/web/dev/cdp/run.sh bang    bash mode (R5.13) and its run row (R7.1, 2026-11-26): ! as the first character enters it and Send reads Run, Backspace leaves it, output, stderr and exit in a 3-line row with no field, the row opens the shell view, no card for an instant command and one after 3 s, Esc reaches the command only in its focused terminal, the ! band's click or a letter focuses it, its row's Stop stops it, a command that waits for Enter is needs you (row, red card, sidebar) and takes the Enter in the shell view's ! band, with shots
#   app/web/dev/cdp/run.sh close  Close chat and ⌘W (R3.6, P3.15): at once when nothing would stop, else the question in the box with what stops, Close and Cancel, cancel by a click, a switch or Esc, back from the Open list in its group, not driven removed at once, with a shot
#   app/web/dev/cdp/run.sh chats   chats and folders (Plumie P1.1, P2, P7.8, P8): the rows' words, New chat and ⌘N's one empty chat, Works in and Change, the folder list over the box, Add a folder… through the dev fallback (<state>/pick-folder), the dated folder made by the first message, Open folder, the chat's menu beside Close chat (decision 25: opened by a click or ↓, ↓ ↑ Tab Esc, a click elsewhere, a letter to the box), Rename… by keys and by a click, the header 900 wide with a long title in light and dark (shots, also in $PLUMIE_SHOTS when set), Move to group… and New group…, a group's Edit (rename, Move up, Remove group), Open chat with its search and its search by session id (decision 40: a whole id, a prefix, a resume line, a path, an open chat, an unknown id, no id drawn), Close chat showing the next chat, a missing folder continued in another, an empty chat once none is left, with shots
#   app/web/dev/cdp/run.sh viewswitch  back from a subagent the view renders once (R3.9): one view message, one reset, no other range first, on the earlier transcript
#   app/web/dev/cdp/run.sh scroll  what you last saw stays put, with a "New since" line above what came (R3.9, R5.12d): away on another session, in a subagent view, the window hidden, a reload; the line between the last seen and the first unseen item, nothing moves, it stays until you leave; it follows the bottom while you look, with shots
#   app/web/dev/cdp/run.sh tables  markdown tables in a reply 1000px and 640px wide (R5.10): short cells on one line, numbers right, stated alignment, 11px, rules between rows, inside the reply or scrolling in their box, prose still wraps a long token, with shots
#   app/web/dev/cdp/run.sh copy    the copy button on a reply's code blocks (R5.10, 2026-12-01), light and dark: always drawn at the top right in the block's own right margin, no text covered or moved, a click copies the exact text (a stubbed clipboard), the still check for 1.5 s on a fake clock, Tab and Enter, none on your prompt's block, with shots
#   app/web/dev/cdp/run.sh stream  a long reply with three tables streamed in small deltas while the view resizes, scrolls and switches: the live line, tables while it streams, three landed, then a reload (R5.10); its main-thread budgets only under `perf`
#   app/web/dev/cdp/run.sh flicker  a long chat while a reply streams: a stream frame replaces only the streaming block, never builds the whole log; every other block the same node; scrolled up, the place holds (the chase after a send ends); at the end it follows; the anchor's binary search matches a walk from the top
#   app/web/dev/cdp/run.sh sendnow  Send now (R9.8, P3.5): the queue's Send now alone, no words, its middle on the latest band's bottom edge, gone with nothing queued, a card waiting or not driven, one sendNow with the draft, the bands land, f types; the background route's row reads "in the background", the interrupt route's struck-through "set aside" line (2026-11-26), with shots
#   app/web/dev/cdp/run.sh agenttools  Plumie's tools for agents (R3.15): a scripted session calls start_session, the permission card, the new session under the caller in its group or a new group, shown only when you look at the caller, Allow for this chat, the step's link, with shots (also in $PLUMIE_SHOTS when set)
#   app/web/dev/cdp/run.sh wake    chats other chats talk to (decision 54): with no Claude running, "Other chats can't reach this one until you send here or Wake it." on the Works in line and Wake in the chat's menu; Wake sends `wake` and no message, the backend starts its Claude and both go; none on a chat that never talked to another; the Actions list's Wake
#   app/web/dev/cdp/run.sh mcp    Connections (P6, P7.2): the header menu's item opens the list over the chat, words and mark shapes, only the buttons each state allows, Shared by this folder, Details, Sign in waits for the browser with Cancel then Connected and "Signed in" fades, Sign out, Reconnect, Turn off and on, a failed sign-in's sentence on its row, Close and Esc, the official page; /mcp isn't a way in; a connection failing mid-turn: the line at its step, Reconnect, Open Connections, Copy what happened, "works again"; a Terminal chat; /unknowncmd works only in a terminal (R5.16), with shots (also in $PLUMIE_SHOTS when set)
#   app/web/dev/cdp/run.sh trouble   Claude Code missing (P1.2), retried requests (R8.2) and signed out (P1.3): the missing screen with the official page, Try again and Copy what happened; the retry's attempt, sentence and countdown; the signed-out line at the unanswered message with How to sign in, Try again, Copy what happened and Details, no dock line or refresh command, with shots
#   app/web/dev/cdp/run.sh find    find in the transcript (R5.12e, R9.9) on a generated long transcript: ⌘F with nothing focused and from the box, the header Find, the count, Enter and Shift+Enter, the bar's Previous and Next (greyed with No matches) and Close, ⌘G, a match in an earlier page, one in a collapsed group, Esc and Close keep the place, a subagent's own transcript, with a shot; its main-thread budgets only under `perf` (also in $PLUMIE_SHOTS when set)
#   app/web/dev/cdp/run.sh harness the rules line and card (R3.17, R5.17, FR-HAR-05 to -07) with an invented bundle and the scripted assessment: the grey line, the card in place, one conflict at a time, picks by click, Choose, Close and Esc, /rules typed in the box, a folder's AGENTS.md never compared, your CLAUDE.md compared again at a process start, the merged wording's field on one click, the decisions in the next process's append, /rules listing every finding and a clash, a changed decision, a question card taking the dock, dark mode, with shots
#   app/web/dev/cdp/run.sh schedule  scheduled tasks (R7.1, 2026-11-30): a still line per task in the panel's tree with its clock and its schedule in words, the sidebar's mirror, the one-shot's turn with no message of yours (the task's line in the log, Claude's reply, "Worked for"), its line gone after, none left: no panel, with shots
#   app/web/dev/cdp/run.sh detached  detached processes (R7.1, R7.2, 2026-11-30, 2026-12-01): two real `nohup … &` jobs the scripted SDK's Bash steps leave running are cards marked "detached", named by their calls, 30 s after them, with a moving mark and sidebar sub-lines; a test run's short-lived re-parented helpers and a foreground one never show; the file one's view is a read-only terminal growing with its file, the /dev/null one's says so; its view's Stop stops one (Past: "detached, stopped"), each card has a Stop; after a backend restart the other is found again and its card's Stop stops it; it kills what it started, with shots
#   app/web/dev/cdp/run.sh resources  the page's idle work and memory (2026-11-30): every running mark animated as a box, never a shape inside an <svg>; the ticker touches only text that changes; the main thread's idle work bounded; a session's memory in its header, the warning line under pressure with the largest session, gone after, with a shot
#   app/web/dev/cdp/run.sh words   Plumie's own words (principle 4): the visible text of every fixture chat with the sidebar, a helper's view, Past chats, Help and Connections holds none of the word table's "never shown" words, with nothing opened
#   app/web/dev/cdp/run.sh memory  the page's memory over a long day (2026-11-30): ten cycles over six long sessions (earlier pages, the subagent, a big shell's terminal, ⌘F, a long Past); the JS heap after a GC under a bound and not growing from the second cycle, nor the DOM's nodes and listeners; each visit back lands where it was, with one range shown
# PLUMIE_CDP_THEME=dark run.sh <name|all> runs any check with the system appearance dark (the page follows it).
# Each run starts its own headless Chrome (its own profile, a debugging port Chrome picks) and its own backend
# (a port it picks), so runs in parallel and the app you have open never meet; both stop on exit, Ctrl-C
# included. Prints "N/M pass" and the failures; exits nonzero on a failure.
# A heavy run (HEAVY or more suites through the pool: all, changed, or that many named) first takes the machine-wide
# check slot (../check-queue.sh): one heavy run at a time across worktrees and clones, the others wait in arrival order;
# a newer run of the same branch cancels it, and it exits 75 after its teardown (docs/Page checks.md "One heavy run at
# a time"). `app/check.sh --queue` shows the queue.
set -uo pipefail
# never a Plumie session's mark on a check's processes: run from inside one, they'd show as its detached runs
unset PLUMIE_SESSION
here="$(cd "$(dirname "$0")" && pwd)"
SUITES=(dnd gap grouporder keys menu modes states earlier bigchat peers replies csp files made steps preview tween images rail motion extcard asks restore background dark close titles queued bang viewswitch chats tables copy scroll stream agenttools wake sendnow mcp trouble find harness schedule detached resources memory words flicker)
times=0; [ "${1:-}" = --times ] && { times=1; shift; }
name="${1:-}"
# several suite names: those through the pool below, as `all` runs every suite (check.sh --changed)
pool=(); if [ "$name" = all ]; then pool=("${SUITES[@]}"); elif [ "$name" != changed ] && [ $# -gt 1 ]; then pool=("$@"); name=all; fi

# the suites that read colours, sizes or positions (computed styles, boxes, what shows), and dark: what a change to the
# page's CSS, fonts or images can break. A suite that starts asserting a colour or a layout goes here
STYLE=(asks background bang bigchat copy csp dark earlier files flicker gap grouporder harness images keys mcp memory modes replies motion preview queued rail resources restore scroll sendnow states steps tables titles tween words)
# changedSuites <base>: the suites for the files changed against <base> (committed, staged, unstaged and new), mapped
# simply and on the safe side: a suite's own file, that suite; the page's CSS, fonts and images, STYLE; the page's
# modules, index.html, the harness (cdp.mjs, helpers.mjs, these scripts), the backend's code or fixtures, every suite;
# docs, notes, prototypes, the shell and unit tests, none (app/check.sh's fast parts run those)
changedSuites() {
  local root base f all=0 out=() css=0
  root="$(git -C "$here" rev-parse --show-toplevel)" || return 1
  base="$(git -C "$root" merge-base HEAD "$1")" || { echo "run.sh: no merge base with $1" >&2; return 1; }
  while read -r f; do
    case $f in
      app/web/dev/cdp/*.mjs) s="$(basename "$f" .mjs)"
        case " ${SUITES[*]} " in *" $s "*) out+=("$s") ;; *) all=1 ;; esac ;;
      app/web/dev/cdp/*|app/web/dev/chrome-bin.sh) all=1 ;;
      app/web/css/*|app/web/fonts/*|app/web/img/*|app/web/icon/*) css=1 ;;
      app/web/test/*|app/web/dev/*) ;;
      app/web/*) all=1 ;;
      app/backend/test/*.test.ts|app/backend/test/support/*|app/backend/test/golden/*|app/backend/test/end/*) ;;
      app/backend/*.md) ;;
      app/backend/*) all=1 ;;
      app/harness/*) out+=(harness menu) ;;
    esac
  done < <({ git -C "$root" diff --name-only "$base"; git -C "$root" ls-files --others --exclude-standard; } | sort -u)
  if [ $all -eq 1 ]; then printf '%s\n' "${SUITES[@]}"; return; fi
  [ $css -eq 1 ] && out+=("${STYLE[@]}")
  # in SUITES order, each once
  for s in "${SUITES[@]}"; do case " ${out[*]:-} " in *" $s "*) echo "$s" ;; esac; done
}
if [ "$name" = changed ]; then
  list="$(changedSuites "${2:-main}")" || exit 2
  # nothing a page suite reads changed: no suite runs, and that passes
  [ -n "$list" ] || { echo "pass: no page suite reads what changed against ${2:-main}"; exit 0; }
  read -r -d '' -a pool <<<"$list"; name=all
  echo "changed against ${2:-main}: ${#pool[@]} of ${#SUITES[@]} suites"
fi
# Off macOS (the Linux CI job, docs/Page checks.md "In CI") `all` and `changed` leave out the suites that drive macOS
# itself, each for its reason; the Mac runs them. Named alone, a suite still runs
#   bang      every ! command runs under BSD script(1)'s pty
#   detached  `ps -E` environments and lsof's view of a job's stdout
MACOS_ONLY=(bang detached); skipped=""
if [ "$(uname -s)" != Darwin ] && [ "$name" = all ] && { [ "${1:-}" = all ] || [ "${1:-}" = changed ]; }; then
  kept=(); for s in "${pool[@]}"; do case " ${MACOS_ONLY[*]} " in *" $s "*) skipped="$skipped $s" ;; *) kept+=("$s") ;; esac; done
  pool=(${kept[@]+"${kept[@]}"}); [ -n "$skipped" ] && skipped="; macOS only, skipped:$skipped"
  [ ${#pool[@]} -gt 0 ] || { echo "pass: no page suite to run off macOS$skipped"; exit 0; }
fi

# the 1-minute load average: sysctl on macOS, /proc/loadavg on Linux (CI). The test is on sysctl itself: a pipe's
# status is cut's, which succeeds on empty input
load1() {
  local l
  if l="$(sysctl -n vm.loadavg 2>/dev/null)"; then echo "$l" | cut -d' ' -f2
  else cut -d' ' -f1 /proc/loadavg 2>/dev/null; fi
}

# Each run's time limit in seconds: past it the run stops its check and its teardown runs, and it fails with
# "FAIL timeout", so one hang can't stall the whole run. 180 s for a check; a check that runs past about 2 minutes on
# a loaded machine gets its own limit here (docs/Page checks.md "Time limits").
limitOf() {
  case $1 in
    detached|memory) echo 600 ;;
    bigchat|trouble|find|harness|mcp|schedule|resources|bang|rail) echo 360 ;;
    *) echo 180 ;;
  esac
}

if [ "$name" = all ]; then
  logs="$(mktemp -d "${TMPDIR:-/tmp}/plumie-cdp-all.XXXXXX")"
  failed=0; fails=""
  # PLUMIE_CDP_JOBS suites at a time (default: the machine's cores): each run has its own Chrome, backend, ports and
  # state folder, so they share nothing (docs/Page checks.md "Many at a time")
  # (sysctl on macOS, nproc on Linux: CI, docs/Page checks.md "In CI")
  jobs="${PLUMIE_CDP_JOBS:-$(sysctl -n hw.ncpu 2>/dev/null || nproc 2>/dev/null || echo 4)}"
  # the longest suites start first, so none of them starts last and runs alone at the end (seconds measured 2026-12-04,
  # 8 at a time); the rest in SUITES order
  SLOW=(detached memory bang tween schedule scroll states dnd dark chats mcp rail images tables)
  order=(); for s in "${SLOW[@]}"; do case " ${pool[*]} " in *" $s "*) order+=("$s") ;; esac; done
  for s in "${pool[@]}"; do case " ${SLOW[*]} " in *" $s "*) ;; *) order+=("$s") ;; esac; done
  # one suite: its run stops itself at its limit; one that doesn't (stuck in a step a signal waits for) is
  # SIGKILLed 60 s later, and whatever still names its state or profile folder (its backend, its Chrome) with it
  one() {
    local s=$1 dirs="$logs/$s.dirs" lim; lim=$(( $(limitOf "$1") + 60 ))
    local t0=$SECONDS
    PLUMIE_CDP_DIRS="$dirs" "$here/run.sh" "$s" > "$logs/$s.log" 2>&1 & local p=$!
    ( exec 2>/dev/null; sleep "$lim" && kill -0 "$p" || exit 0
      echo "FAIL timeout: killed past ${lim}s" >> "$logs/$s.log"; kill -9 "$p" 2>/dev/null
      while read -r d; do [ -n "$d" ] && pkill -9 -f -- "$d" 2>/dev/null; done < "$dirs" ) & local w=$!
    # the whole run stopped: this run's teardown first, and no watchdog left sleeping
    trap 'kill -TERM "$p" 2>/dev/null; wait "$p"; pkill -P "$w" 2>/dev/null; kill "$w" 2>/dev/null; exit 130' INT TERM
    wait "$p"; echo $? > "$logs/$s.code"; echo $((SECONDS - t0)) > "$logs/$s.secs"
    pkill -P "$w" 2>/dev/null; kill "$w" 2>/dev/null; wait "$w" 2>/dev/null
  }
  # stopped (Ctrl-C, a TERM, a newer run of this branch): every suite's teardown, then 75 when the queue cancelled it
  . "$here/../check-queue.sh"
  trap 'pkill -TERM -P $$; wait; queueCancelled && exit $QUEUE_CANCELLED; exit 130' INT TERM
  for s in "${pool[@]}"; do
    case " ${SUITES[*]} " in *" $s "*) ;; *) echo "run.sh: no suite $s" >&2; exit 2 ;; esac
    # one log and result file per suite: a suite named twice would share them
    [ "$(printf '%s\n' "${pool[@]}" | grep -cx "$s")" -eq 1 ] || { echo "run.sh: $s named twice (run several run.sh at once instead)" >&2; exit 2; }
  done
  # a heavy run waits for the slot (its waiting lines on stderr), then sizes its pool to the cores the rest of the
  # machine leaves idle (top's second sample: the last second, where the load average still counts a run that just
  # ended), at least 2; PLUMIE_CDP_JOBS keeps its own size. A few suites (a light run) never queue. On Linux (CI, a
  # machine of its own) top has no -l: no reading, every core
  HEAVY=6; waited=""
  if [ ${#pool[@]} -ge $HEAVY ]; then
    queueTake "$here" "${PLUMIE_CHECK_WHAT:-run.sh $*}, ${#pool[@]} suites" "$logs/queue" || exit 2
    [ "$QUEUE_WAITED" -gt 0 ] && waited=", waited $QUEUE_WAITED s"
    if [ -z "${PLUMIE_CDP_JOBS:-}" ]; then
      idle="$(top -l 2 -s 1 -n 0 2>/dev/null | sed -n 's/.* \([0-9.]*\)% idle.*/\1/p' | tail -1)"
      jobs="$(awk -v c="$jobs" -v i="${idle:-100}" 'BEGIN { n = int(c * i / 100 + 0.5); print (n < 2 ? 2 : n) }')"
    fi
  fi
  start=$SECONDS
  for s in "${order[@]}"; do
    while [ "$(jobs -rp | wc -l)" -ge "$jobs" ]; do sleep 0.2; done
    one "$s" &
  done
  wait
  [ $times -eq 1 ] && printf '%-10s %-12s %s\n' check result time
  nfail=0; checks=0
  for s in "${pool[@]}"; do
    code="$(cat "$logs/$s.code" 2>/dev/null || echo 1)"
    pass=0; total=0
    while read -r a b; do pass=$((pass + a)); total=$((total + b)); done < <(sed -n 's/^\([0-9]*\)\/\([0-9]*\) pass$/\1 \2/p' "$logs/$s.log")
    checks=$((checks + total))
    if [ $code -eq 0 ] && [ "$total" -gt 0 ] && [ "$pass" -eq "$total" ]; then r="pass $pass/$total"
    else
      failed=1; nfail=$((nfail + 1)); r="FAIL $pass/$total"; [ $code -ne 0 ] && [ "$pass" -eq "$total" ] && r="$r (exit $code)"
      f="$(grep -E '^FAIL|Error|error:' "$logs/$s.log" | head -8)"; [ -n "$f" ] || f="$(tail -5 "$logs/$s.log")"
      fails="$fails$s:"$'\n'"$(sed 's/^/  /' <<<"$f")"$'\n'
    fi
    # by default only a failing suite's row; --times: every row, with its seconds
    if [ $times -eq 1 ]; then printf '%-10s %-12s %4ss\n' "$s" "$r" "$(cat "$logs/$s.secs" 2>/dev/null || echo '?')"
    elif [ "${r%% *}" = FAIL ]; then printf '%-10s %s\n' "$s" "$r"; fi
  done
  [ -n "$fails" ] && printf '\n%s' "$fails"
  echo "$( [ $failed -eq 0 ] && echo pass || echo FAIL ): $(( ${#pool[@]} - nfail ))/${#pool[@]} suites, $checks checks, $((SECONDS - start)) s, $jobs at a time, load $(load1)$waited$skipped"
  echo "logs: $logs"
  exit $failed
fi
# the perf mode: the suites with budgets, one after another (a task's duration grows with the machine's load, so
# never beside other suites), each with its main-thread readings; the load before it, to read them by
if [ "$name" = perf ]; then
  failed=0
  echo "load $(sysctl -n vm.loadavg 2>/dev/null || cat /proc/loadavg)"
  for s in stream find bigchat; do
    out="$(PLUMIE_PERF=1 "$here/run.sh" "$s" 2>&1)" || failed=1
    printf '%s: %s\n' "$s" "$(grep -E '^[0-9]+/[0-9]+ pass$' <<<"$out" | tail -1)"
    grep -E '^(main thread|FAIL)' <<<"$out" | sed 's/^/  /'
  done
  exit $failed
fi
case " ${SUITES[*]} " in *" $name "*) ;; *) echo "usage: run.sh all|perf|${SUITES[*]// /|}" >&2; exit 2 ;; esac

fix="$(cd "$here/../../../backend/test/fixtures/claude" && pwd)"
[ "$name" = states ] && fix="$fix-states"
[ "$name" = rail ] && fix="$fix-rail"
state="$(mktemp -d "${TMPDIR:-/tmp}/plumie-cdp-state.XXXXXX")"
profile="$(mktemp -d "${TMPDIR:-/tmp}/plumie-cdp-chrome.XXXXXX")"
# new chats make their folders here, never in ~/Plumie (cdp.mjs hands it to the page as the app's shell does)
export PLUMIE_CHATS_DIR="$state/Plumie"
# under run.sh all: the folders a process of this run names, for a sweep if this run has to be SIGKILLed
[ -n "${PLUMIE_CDP_DIRS:-}" ] && printf '%s\n' "--state-dir $state" "--user-data-dir=$profile" > "$PLUMIE_CDP_DIRS"

# teardown: only this run's backend (its latest pid, after restarts) and this run's Chrome and its helpers, then
# any process still naming this run's state folder (a backend a check started, one left by a failed restart)
stopPid() { local p=$1; [ -n "$p" ] || return 0; kill "$p" 2>/dev/null || return 0; for _ in $(seq 50); do kill -0 "$p" 2>/dev/null || return 0; sleep 0.1; done; kill -9 "$p" 2>/dev/null; }
check=""; dog=""
cleanup() {
  trap '' INT TERM # a second signal (Ctrl-C twice, the time limit) never cuts the teardown short
  [ -n "$dog" ] && { pkill -P "$dog" 2>/dev/null; kill "$dog" 2>/dev/null; }
  stopPid "$check"
  stopPid "$(cat "$state/pid" 2>/dev/null)"
  pkill -9 -f -- "--state-dir $state" 2>/dev/null
  # jobs a check started to outlive its backend (detached's `nohup` jobs): each pid, and what runs under it
  while read -r j; do [ "${j:-0}" -gt 1 ] 2>/dev/null && { pkill -9 -P "$j" 2>/dev/null; kill -9 "$j" 2>/dev/null; }; done < <(cat "$state/jobs.pids" 2>/dev/null)
  stopPid "$(cat "$profile/pid" 2>/dev/null)"
  pkill -9 -f -- "--user-data-dir=$profile" 2>/dev/null
  rm -rf "$profile"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
# its time limit (limitOf): a TERM to this run, so the teardown above runs
limit="${PLUMIE_CDP_LIMIT:-$(limitOf "$name")}"
# (only a sleep that ran out goes on: one the teardown killed ends the watchdog)
( exec 3>&2 2>/dev/null; sleep "$limit" && { echo "FAIL timeout: $name ran past ${limit}s" >&3; kill -TERM $$; } ) & dog=$!

if [ "$name" = viewswitch ]; then fix="$state/claude"; node "$here/earlier.mjs" make "$fix" || exit 1; fi
if [ "$name" = earlier ] || [ "$name" = images ] || [ "$name" = background ] || [ "$name" = close ] || [ "$name" = titles ] || [ "$name" = queued ] || [ "$name" = bang ] || [ "$name" = chats ] || [ "$name" = scroll ] || [ "$name" = stream ] || [ "$name" = agenttools ] || [ "$name" = wake ] || [ "$name" = asks ] || [ "$name" = sendnow ] || [ "$name" = mcp ] || [ "$name" = trouble ] || [ "$name" = find ] || [ "$name" = harness ] || [ "$name" = schedule ] || [ "$name" = detached ] || [ "$name" = memory ] || [ "$name" = flicker ] || [ "$name" = peers ] || [ "$name" = replies ] || [ "$name" = bigchat ]; then fix="$state/claude"; node "$here/$name.mjs" make "$fix" || exit 1; fi
dry=(); if [ "$name" = preview ] || [ "$name" = made ]; then fix="$state/claude"; dry=(--dry-run); node "$here/$name.mjs" make "$fix" || exit 1; fi
# the menu check runs with the invented harness plugin (FR-HAR-03): its skill's row, and a typed bare name sent as it
[ "$name" = menu ] && dry=(--harness "$(cd "$here/../../../backend/test/fixtures/harness" && pwd)")
# the harness check's bundle: the invented fixture with rules of its own, written by its make beside the tree
[ "$name" = harness ] && dry=(--harness "$state/harness")
if [ "$name" = extcard ]; then node "$here/extcard.mjs" make "$fix-ext" "$state/claude" || exit 1; fix="$state/claude"; fi
if [ "$name" = steps ]; then node "$here/steps.mjs" make "$fix" "$state/claude" || exit 1; fix="$state/claude"; fi
# the scripted SDK writes to the transcripts as a CLI would: never to a tracked fixture tree
if [ "$fix" != "$state/claude" ]; then cp -R "$fix" "$state/claude" || exit 1; fix="$state/claude"; fi
# the rail check's shells write their output under this run's state folder (made up, R7.2)
if [ "$name" = rail ]; then node "$here/rail.mjs" make "$fix" "$state/tasks" || exit 1; fi

# the made-up sessions' sandbox folders under /tmp exist, as a real session's folder does (a missing one reads
# "Folder moved or deleted", R3.11); the chats check keeps its moved one missing
[ "$name" = chats ] || node "$here/sandboxes.mjs" "$fix" || exit 1
PLUMIE_CHROME_PORT="$("$here/chrome.sh" "$profile")" || exit 1
export PLUMIE_CHROME_PORT
# the check's own guard (cdp.mjs connect) stops it at the same limit, not at a shorter one of its own
export PLUMIE_CDP_CHECK_S="$limit"
port=0 # the backend picks a free port; a restart reuses it
# --no-open on every suite: a check never opens a real Finder or browser window (2026-12-03, the chats
# suite's "Open folder" opened one per run on the author's screen)
start() { "$here/backend.sh" "$port" "$state" --claude-dir "$fix" --sdk-script "$fix/sdk-script.json" --no-open ${dry[@]+"${dry[@]}"} >/dev/null || exit 1; port="$(sed -n 's/^http:\/\/127.0.0.1:\([0-9]*\)\/.*/\1/p' "$state/url")"; }
stop() { stopPid "$(cat "$state/pid")"; }
start
# the check runs as a waited child, so a signal runs the teardown at once (and stops the check too)
runCheck() { node "$@" & check=$!; wait $check; local c=$?; check=""; return $c; }
runCheck "$here/$name.mjs" "$(cat "$state/url")" "$state" "$fix"; code=$?
case $name in
  menu) echo "picker shot: $state/menu-picker.png" ;; earlier) echo "link shot: $state/earlier-link.png" ;;
  states) echo "shots: $state/states-*.png" ;; files) echo "shot: $state/files-changed.png" ;; steps) echo "shots: $state/steps*.png" ;;
  gap|grouporder|extcard|asks|preview|made|images|rail|background|dark|close|titles|queued|bang|chats|tables|copy|replies|scroll|agenttools|sendnow|mcp|trouble|find|harness|schedule|detached|resources|peers) echo "shots: $state/$name-*.png" ;;
esac
if [ "$name" = dnd ]; then stop; start; runCheck "$here/dnd.mjs" "$(cat "$state/url")" "$state" after-restart || code=1; fi
# the detached check's second phase, always: the job left running is found again after the restart, and it kills what it started
if [ "$name" = detached ]; then stop; start; runCheck "$here/detached.mjs" "$(cat "$state/url")" "$state" "$fix" after-restart || code=1; fi
exit $code
