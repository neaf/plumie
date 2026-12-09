#!/bin/bash
# usage: chrome.sh <profile-dir>; starts headless Chrome with its own profile and a remote-debugging port
# Chrome picks itself (port 0), waits until it answers, writes <profile-dir>/pid and prints the port.
# ../chrome-bin.sh picks the binary: chrome-headless-shell when installed, so no window takes focus.
# --blink-settings: the pointer the app's WKWebView has on a Mac (a mouse or trackpad: hover, a fine pointer). Headless
# Chrome on Linux (CI) has none and matches `(hover: none)`, which shows every hover-only control at rest; CDP's
# Emulation.setEmulatedMedia can't set hover or pointer (docs/Page checks.md "In CI"). Hover types: 2 hover; pointer: 4 fine.
# Off macOS, --disable-font-subpixel-positioning: Linux's default rounds each glyph's advance to whole pixels, so text
# runs wider than in WebKit on a Mac (a 13px sans line 332 px against 330.83); with it, the advances keep their fractions
dir=$1; mkdir -p "$dir"; rm -f "$dir/DevToolsActivePort"
bin="$("$(dirname "$0")/../chrome-bin.sh")" || exit 1
fonts=(); [ "$(uname -s)" = Darwin ] || fonts=(--disable-font-subpixel-positioning)
"$bin" --remote-debugging-port=0 --user-data-dir="$dir" \
  --window-size=1280,820 --no-first-run --no-default-browser-check --disable-background-timer-throttling \
  --disable-backgrounding-occluded-windows --disable-renderer-backgrounding \
  --blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4 \
  "${fonts[@]}" about:blank > "$dir/out" 2>&1 &
echo $! > "$dir/pid"
for _ in $(seq 150); do
  port=$(head -1 "$dir/DevToolsActivePort" 2>/dev/null)
  [ -n "$port" ] && curl -sf "http://127.0.0.1:$port/json/version" >/dev/null && { echo "$port"; exit 0; }
  kill -0 "$(cat "$dir/pid")" 2>/dev/null || break
  sleep 0.1
done
echo "chrome.sh: Chrome did not start (see $dir/out)" >&2; exit 1
