#!/bin/bash
# Runs every check: the backend's type check and unit tests, a type check of the shell and its DaemonFilesTest, a
# check of the page scripts (classic and modules), and the merge guard on HEAD. Prints one pass or fail line per part, plus
# the names of failing tests, and exits nonzero if any part fails.
#   app/check.sh             the fast parts, no Chrome
#   app/check.sh --changed   then the page suites a change against main can break (run.sh changed): while you work
#   app/check.sh --page      then every headless page check (app/web/dev/cdp/run.sh all): the gate before a merge
#   --times (with any of them) adds each part's seconds, and each page suite's row with its seconds
#   app/check.sh --queue     who holds the machine-wide slot for heavy page runs and who waits, one line each
#   app/check.sh --shell     only the shell's part (typecheck, DaemonFilesTest): the CI macOS job (docs/Page checks.md "In CI")
#   PLUMIE_BUDGETS=1 app/check.sh   also the backend's budgets, alone after the fast parts, one line each (docs/Page checks.md "Budgets")
# A heavy page run (--page, a --changed of 6 suites or more) waits for that slot after the fast parts, and exits 75
# when a newer run of the same branch cancels it (docs/Page checks.md "One heavy run at a time")
set -uo pipefail
page=""; times=0; only=""
app="$(cd "$(dirname "$0")" && pwd)"
for a in "$@"; do
  case $a in --page) page=all ;; --changed) page=changed ;; --times) times=1 ;;
    --queue) exec perl "$app/web/dev/check-queue.pl" status ;; --shell) only=shell ;;
    *) echo "usage: app/check.sh [--page|--changed|--queue|--shell] [--times]" >&2; exit 2 ;; esac
done
failed=0
tmp="$(mktemp -d "${TMPDIR:-/tmp}/plumie-check.XXXXXX")"
ledger="$tmp/pids"; : > "$ledger"
trap 'rm -rf "$tmp"' EXIT
# Run from inside a Plumie session, nothing here may carry its mark: the session would show the tests'
# processes as its detached runs (docs/macOS.md "Processes by an environment variable"). Everything started
# is tagged with this run instead, and the processes tests own are listed in the ledger, for the leak guard.
# The backend's tests are Synopia's own code (the same backend, app/backend/dev/same-backend.sh): they run as
# Synopia and read its tooling names, SYNOPIA_TEST_RUN and SYNOPIA_TEST_LEDGER.
unset PLUMIE_SESSION SYNOPIA_SESSION
export SYNOPIA_TEST_RUN=$$ SYNOPIA_TEST_LEDGER="$ledger"
# --times: a part's seconds after its line
took() { [ $times -eq 1 ] && echo "  ($(( SECONDS - $1 )) s)"; return 0; }

# The three parts run at once, each into its own files, and print in this order: the shell's and the page scripts'
# few seconds hide under the backend's
# Backend, then the leak guard (test/end): no process the suite started is still alive. A light part, never queued
# (about 1.3 cores for 45 s), but niced while a heavy page run holds the machine's slot, so it yields to that run
# Off macOS (the Linux CI job) the files that drive macOS itself are left out, each for its reason; they run on the
# Mac's fast parts and in the CI macOS job when their sources change (docs/Page checks.md "In CI")
MACOS_ONLY=(
  bang         # every ! command runs under BSD script(1)'s pty
  creds        # its pty test runs under BSD script(1)
  daemon-files # the backend.lock is open(2)'s O_EXLOCK, which Linux lacks
  daemon       # one daemon per state folder rests on that lock: a second one never stops
  reap         # ps's stopped state and launchd as the orphans' parent
  resources    # footprint(1) and taskpolicy(8)
)
backend() {
  local out="$tmp/backend.out" guard="$tmp/backend.guard" t=$SECONDS suite leaks nice=() files=() f skipped=""
  for f in "$app"/backend/test/*.test.ts; do
    if [ "$(uname -s)" != Darwin ] && [[ " ${MACOS_ONLY[*]} " == *" $(basename "$f" .test.ts) "* ]]; then continue; fi
    files+=("$f")
  done
  [ "$(uname -s)" = Darwin ] || skipped="; macOS only, skipped: ${MACOS_ONLY[*]}"
  perl "$app/web/dev/check-queue.pl" busy && nice=(nice -n 10)
  # the type check first (tsconfig.json: src, dev and test, no emit); Node only strips the types
  if [ ! -x "$app/backend/node_modules/.bin/tsc" ]; then
    echo "backend: fail (no TypeScript: run (cd app/backend && npm ci))"; return 1
  elif ! ${nice[@]+"${nice[@]}"} "$app/backend/node_modules/.bin/tsc" -p "$app/backend" >"$out" 2>&1; then
    echo "backend: fail (type check: $(grep -c 'error TS' "$out") errors)"; grep -E 'error TS' "$out" | head -20 | sed 's/^/  /'; return 1
  fi
  # the budgets run on their own, after the parts (budgets below)
  ${nice[@]+"${nice[@]}"} env -u PLUMIE_BUDGETS node --experimental-strip-types --disable-warning=ExperimentalWarning \
    --test --test-reporter=tap "${files[@]}" >"$out" 2>&1; suite=$?
  node --experimental-strip-types --disable-warning=ExperimentalWarning \
    --test --test-reporter=tap "$app"/backend/test/end/*.test.ts >"$guard" 2>&1; leaks=$?
  if [ $suite -eq 0 ] && [ $leaks -eq 0 ]; then
    echo "backend: pass (types, $(sed -n 's/^# pass //p' "$out" | tail -1) tests, none left running$skipped)$(took $t)"
  else
    [ $suite -eq 0 ] || { echo "backend: fail ($(sed -n 's/^# fail //p' "$out" | tail -1) failing)"; grep -E '^ *not ok ' "$out" | grep -v ' # TODO' | sed -E 's/^( *)not ok [0-9]+ - /\1  /'; }
    [ $leaks -eq 0 ] || { echo "backend: fail (processes left running, now ended)"; grep -E "^ *[+-] +'[0-9]+ " "$guard" | sed 's/^ */  /'; }
    return 1
  fi
}

# Shell
shell() {
  local out="$tmp/shell.out" t=$SECONDS swift bin
  # the shell is AppKit and WebKit: off macOS (the Linux CI job) it can't be typechecked; CI's macOS job runs it
  [ "$(uname -s)" = Darwin ] || { echo "shell: skip (macOS only, the CI macOS job runs it)"; return 0; }
  shopt -s nullglob
  swift=("$app"/shell/*.swift)
  if [ ${#swift[@]} -eq 0 ]; then
    echo "shell: fail (no Swift files in app/shell)"; return 1
  elif ! swiftc -typecheck "${swift[@]}" >"$out" 2>&1; then
    echo "shell: fail (typecheck)"
    grep -E 'error:' "$out" | head -20; return 1
  fi
  # DaemonFilesTest: DaemonFiles.swift on the goldens, as a plain binary (no window)
  bin="$tmp/shelltest"; mkdir -p "$bin"
  if ! swiftc "$app"/shell/DaemonFiles.swift "$app"/shell/test/DaemonFilesTest.swift -o "$bin/t" >"$out" 2>&1; then
    echo "shell: fail (DaemonFilesTest build)"
    grep -E 'error:' "$out" | head -20; return 1
  elif "$bin/t" "$app/shell/test/golden" >"$out" 2>&1; then
    echo "shell: pass (typecheck, $(sed -n 's/.*pass (\(.*\))/\1/p' "$out") in DaemonFilesTest)$(took $t)"
  else
    echo "shell: fail (DaemonFilesTest)"
    sed '1d' "$out" | head -20; return 1
  fi
}

# Page scripts: each parses as index.html loads it (classic or module), and module imports resolve; then
# the page's unit tests (app/web/test: the pure parts of the modules, in Node). --experimental-vm-modules lets
# check-web.mjs parse each module in its own process (vm.SourceTextModule) instead of a node start per file
web() {
  local out="$tmp/web.out" t=$SECONDS n c m
  if ! node --experimental-vm-modules --disable-warning=ExperimentalWarning "$app"/web/dev/check-web.mjs >"$out" 2>&1; then
    echo "web: fail"
    sed '$d' "$out" | sed 's/^/  /' | head -20; return 1
  fi
  read -r n c m < <(tail -1 "$out")
  if node --test --test-reporter=tap "$app"/web/test/*.test.js >"$out" 2>&1; then
    echo "web: pass ($n files: $c classic, $m modules; $(sed -n 's/^# pass //p' "$out" | tail -1) tests)$(took $t)"
  else
    echo "web: fail ($(sed -n 's/^# fail //p' "$out" | tail -1) failing tests)"
    grep -E '^ *not ok ' "$out" | sed -E 's/^( *)not ok [0-9]+ - /\1  /'; return 1
  fi
}

# Merge guard (docs/Merge guard.md): the merge in progress, or a merge at HEAD, loses no line one side added; a plain
# commit at HEAD takes back none of the commits just before it
merge() {
  local t=$SECONDS line code
  line="$(cd "$app/.." && node "$app/web/dev/merge-guard.mjs" 2>&1)"; code=$?
  echo "$line$( [ $code -eq 0 ] && took $t)"
  return $code
}

# Budgets (docs/Page checks.md "Budgets"): with PLUMIE_BUDGETS=1, the backend's performance and memory figures, alone
# after the other parts so nothing runs beside them, each budget's line under the part's
budgets() {
  local out="$tmp/budgets.out" t=$SECONDS code
  PLUMIE_BUDGETS=1 node --experimental-strip-types --disable-warning=ExperimentalWarning \
    --test --test-reporter=tap "$app"/backend/test/budgets.test.ts >"$out" 2>&1; code=$?
  if [ $code -eq 0 ]; then
    echo "budgets: pass ($(grep -c '^# budget ' "$out") budgets)$(took $t)"
  else
    echo "budgets: fail ($(sed -n 's/^# fail //p' "$out" | tail -1) failing)"
    grep -E '^ *not ok ' "$out" | sed -E 's/^( *)not ok [0-9]+ - /\1  /'
  fi
  sed -n 's/^# \(budget .*\)/  \1/p' "$out"
  return $code
}

if [ "$only" = shell ]; then shell; exit $?; fi
backend >"$tmp/backend.line" 2>&1 & b=$!
shell >"$tmp/shell.line" 2>&1 & s=$!
web >"$tmp/web.line" 2>&1 & w=$!
merge >"$tmp/merge.line" 2>&1 & g=$!
# a TERM or Ctrl-C here reaches the parts (and the tests' own teardown) at once
trap 'kill -TERM $b $s $w $g 2>/dev/null; wait; exit 130' INT TERM
for part in "$b backend" "$s shell" "$w web" "$g merge"; do
  wait "${part%% *}" || failed=1
  cat "$tmp/${part#* }.line"
done
[ "${PLUMIE_BUDGETS:-}" = 1 ] && { budgets || failed=1; }

# Page checks: headless Chrome against the scripted SDK, each in its own Chrome and backend; all of them (--page) or
# those a change can break (--changed). run.sh prints the failing suites, then its result line
if [ -n "$page" ]; then
  t=$SECONDS; out="$tmp/page.out"; flag=(); [ $times -eq 1 ] && flag=(--times)
  # waited as a background child, so a TERM or Ctrl-C here reaches it at once and each run's teardown runs
  # its stderr (the queue's waiting lines, an error) shows at once; its stdout goes to the file
  PLUMIE_CHECK_WHAT="check.sh $( [ "$page" = all ] && echo --page || echo --changed )" "$app"/web/dev/cdp/run.sh ${flag[@]+"${flag[@]}"} "$page" 2>&1 >"$out" & pages=$!
  trap 'kill -TERM "$pages" 2>/dev/null; wait "$pages"; exit 130' INT TERM
  wait "$pages"; code=$?
  if [ $code -eq 75 ]; then
    # a newer run of this branch took the slot: no result, not a failure
    echo "page: $(grep -m1 '^cancelled: ' "$out")"
    [ $failed -eq 0 ] && failed=75
  elif [ $code -eq 0 ]; then
    r="$(grep -E '^pass: ' "$out" | tail -1)"; r="${r#pass: }"
    echo "page: pass (${r:-no suites})$( [ "$page" = changed ] && sed -n 's/^changed against \([^:]*\): \(.*\)$/; the change against \1: \2/p' "$out")"
    [ $times -eq 1 ] && grep -E '^[a-z]+ +(pass|FAIL) ' "$out" | sed 's/^/  /'
  else
    failed=1
    echo "page: fail"
    grep -v -E '^(changed against |[a-z]+ +pass )' "$out" | sed 's/^/  /'
  fi
  [ $times -eq 1 ] && echo "  ($((SECONDS - t)) s)"
fi

exit $failed
