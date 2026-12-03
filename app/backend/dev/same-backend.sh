#!/bin/bash
# Checks that this repo and another (Synopia and Plumie) run the same backend: every file of app/backend
# and app/web/js/protocol.js, as the working trees hold them, without what git ignores (node_modules,
# generated output). Prints "same backend", or each differing file with how it differs, and exits 1.
#   app/backend/dev/same-backend.sh <other repo>
set -uo pipefail
[ $# -eq 1 ] && [ -d "$1/app/backend" ] || { echo "usage: app/backend/dev/same-backend.sh <other repo>" >&2; exit 2; }
here="$(cd "$(dirname "$0")/../../.." && pwd)"
there="$(cd "$1" && pwd)"
paths=(app/backend app/web/js/protocol.js)
files() { git -C "$1" ls-files -co --exclude-standard -- "${paths[@]}"; }
diffs=0
while IFS= read -r f; do
  if [ ! -e "$here/$f" ]; then echo "only in $there: $f"
  elif [ ! -e "$there/$f" ]; then echo "only in $here: $f"
  elif cmp -s "$here/$f" "$there/$f"; then continue
  else echo "differs: $f"
  fi
  diffs=$((diffs + 1))
done < <({ files "$here"; files "$there"; } | sort -u)
if [ $diffs -eq 0 ]; then echo "same backend"; else echo "$diffs files differ"; exit 1; fi
