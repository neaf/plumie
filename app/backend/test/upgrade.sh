#!/bin/bash
# The one refused handover after the rename: a daemon of the pre-rename code, its successor refused, then
# a fresh start on this tree's code (test/upgrade.ts). Opt-in and slow (about 30 s), so not in app/check.sh.
#   app/backend/test/upgrade.sh [<git ref of the old code>]   (default rearch-base-2026-12-21)
exec node --experimental-strip-types --disable-warning=ExperimentalWarning "$(dirname "$0")/upgrade.ts" "$@"
