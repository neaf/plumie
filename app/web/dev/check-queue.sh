# The machine-wide queue for heavy check runs (check-queue.pl; docs/Page checks.md "One heavy run at a time").
# Sourced by run.sh; bash 3.2.
#   queueTake <dir> <what> <fifo>   waits for the slot, then holds it until this shell exits; <dir> names the repository
#                                   and branch it tests. 0 once held (QUEUE_WAITED: the seconds it waited), 1 if the
#                                   queue failed. A newer run of the same branch TERMs this shell, waiting or holding
#   queueCancelled                  in that TERM's trap: prints "cancelled: superseded by …" and returns 0 when that
#                                   is why, 1 otherwise; exit with QUEUE_CANCELLED then
queuePl="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/check-queue.pl"
QUEUE_CANCELLED=75
QUEUE_WAITED=0
queueTake() {
  local repo branch sha held
  repo="$(git -C "$1" rev-parse --show-toplevel 2>/dev/null)" || repo="$1"
  branch="$(git -C "$1" symbolic-ref --short -q HEAD)" || branch=HEAD
  sha="$(git -C "$1" rev-parse HEAD 2>/dev/null)" || sha=none
  rm -f "$3"; mkfifo "$3" || return 1
  # started apart from this shell (not its job): a `wait` or a `pkill -P $$` in its teardown never meets it, and it
  # keeps the slot until this shell has exited, teardown done
  ( perl "$queuePl" take $$ "$(basename "$repo")" "$repo" "$branch" "$sha" "$2" >"$3" & )
  read -r held QUEUE_WAITED <"$3"; rm -f "$3"
  [ "$held" = held ] && return 0
  echo "check queue: no slot (check-queue.pl take failed)" >&2; return 1
}
queueCancelled() { perl "$queuePl" cancelled $$; }
