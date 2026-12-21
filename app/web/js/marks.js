/* Marks: the status and kind marks, one table, each mark drawn one way (requirements R8.3; the look is
   prototype/app.html's). Running marks turn linearly forever, one cycle per --mark-period (a monitor's per
   --mark-watch); each kind has a still version for finished work (s_*). Colours come from the --mk-*
   variables, which the sidebar and dark mode set brighter (app.css, dark.css). */
const RL = '<svg viewBox="0 0 12 12" class="rl"><circle cx="6" cy="6" r="4.9" fill="none" stroke-width="2" pathLength="24" stroke-dasharray="3.6 2.4"/></svg>';
const SVG = '<svg class="k" viewBox="0 0 12 12" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
/* A moving part is an <svg> of its own, stacked on the still one in the same 1em box, and the animation is on that
   <svg>, a CSS box: WebKit can run a transform animation of a box on the compositor, but a shape inside an <svg>
   restyles and repaints on the main thread every frame (docs/WKWebView and AppKit.md, "Marks move as boxes"). */
const MOVE = (cls, d) => `<svg class="k ${cls}" viewBox="0 0 12 12" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${d ? ` style="--d:var(${d})"` : ""}>`;
const WORK = SVG + '<circle cx="6" cy="6" r="4.8" stroke="var(--mk-C6E9D0)" stroke-width="1.8"/><circle cx="6" cy="6" r="1.8" fill="var(--mk-1A7F37)"/></svg>'
  + MOVE("rot", "--mark-period") + '<circle cx="6" cy="6" r="4.8" stroke="var(--mk-1A7F37)" stroke-width="1.8" pathLength="4" stroke-dasharray="1.6 2.4"/></svg>';
/* key -> [extra class on the box, markup] */
export const MARKS = {
  /* a session's state (status.ts sessionState `mark`) */
  work: ['', WORK],
  /* a message of yours that waits in the queue (R5.5): a still clock in your blue, in place of `❯`; it waits, it doesn't run */
  waiting: ['', SVG + '<circle cx="6" cy="6" r="4.8" stroke="var(--mk-0550AE)" stroke-width="1.4"/><path d="M6 3.3V6l1.9 1.3" stroke="var(--mk-0550AE)" stroke-width="1.4"/></svg>'],
  /* tidying up a long chat (2026-12-17, "3 or 4 blocks somehow constantly put together on each other"): four solid
     blocks, set a little left and right in turn so they read as a stack, not a menu's bars. Each is a box of its own,
     drawn at the top and moved by CSS (app.css "stack"): it drops in from above, lands on the stack and rides down
     with it out of the box, which clips it (`v-stack`). The old rings were `<i class="cr">`, a class the Connections
     list's row also uses */
  compact: ['v-stack', [2.6, 3.4, 2.6, 3.4].map(x => MOVE("stack") + `<rect x="${x}" y="0" width="6" height="2.4" rx=".6" fill="var(--mk-1A7F37)"/></svg>`).join("")],
  pause: ['v-seesaw', '<span class="bars"><i></i><i></i></span>'],
  creds: ['', '<i class="lock"><i class="sh"></i><i class="bd"></i></i>'],
  stale: ['', '<i class="arc frozen"></i>'],
  ratelimit: ['', RL],
  /* squares as SVG so they stay square at every size */
  stopped: ['', '<svg class="k" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.3" y="2.3" width="7.4" height="7.4" rx="1.1" fill="var(--ink-3)"/></svg>'],
  failed: ['', '<svg class="k" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.3" y="2.3" width="7.4" height="7.4" rx="1.1" fill="var(--red)"/></svg>'],
  timeout: ['', '<svg class="k" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.4" y="2.4" width="7.2" height="7.2" rx="1" fill="none" stroke="var(--amber)" stroke-width="1" vector-effect="non-scaling-stroke"/></svg>'],
  done: ['', '<i class="chk"></i>'],
  /* a permission not allowed (2026-12-17): a grey cross, the answered line's mark beside the allowed one's check */
  denied: ['', SVG + '<path d="M3.3 3.3l5.4 5.4M8.7 3.3 3.3 8.7" stroke="var(--ink-3)" stroke-width="1.6"/></svg>'],
  /* an MCP server turned off (R5.15): a grey ring with a bar across, still */
  mcp_off: ['', '<svg class="k" viewBox="0 0 12 12" fill="none" aria-hidden="true"><circle cx="6" cy="6" r="4.6" stroke="var(--ink-3)" stroke-width="1.4"/><line x1="3.4" y1="6" x2="8.6" y2="6" stroke="var(--ink-3)" stroke-width="1.6" stroke-linecap="round"/></svg>'],
  review: ['', '<i class="badge"></i><i class="badge-chk"></i>'],
  /* a file Claude made that was moved or deleted (Plumie P5.7): a grey dashed square, still */
  gone: ['', '<svg class="k" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.6" y="2.6" width="6.8" height="6.8" rx="1" fill="none" stroke="var(--ink-3)" stroke-width="1.3" stroke-dasharray="2.1 1.3"/></svg>'],
  /* kinds, running: a subagent's dot in orbit, a fork's two dots parting, a shell's >_ with the underscore
     stretching, a monitor's radar hand sweeping */
  k_sub: ['', SVG + '<circle cx="6" cy="6" r="4.4" stroke="var(--mk-7CC48F)" stroke-width="1.6"/></svg>' + MOVE("rot", "--mark-period") + '<circle cx="6" cy="1.6" r="1.8" fill="var(--mk-1A7F37)"/></svg>'],
  k_fork: ['', SVG + '<circle cx="6" cy="6" r="4.4" stroke="var(--mk-E2D6F8)" stroke-width="1.4"/></svg>' + MOVE("rot", "--mark-period") + '<circle cx="6" cy="10.4" r="1.6" fill="var(--mk-8250DF)" transform="rotate(-50 6 6)"/></svg>' + MOVE("rot rev", "--mark-period") + '<circle cx="6" cy="10.4" r="1.6" fill="var(--mk-8250DF)" transform="rotate(50 6 6)"/></svg>'],
  k_shell: ['', SVG + '<path d="M1.8 3.2 5 6 1.8 8.8" stroke="var(--mk-0B7A82)" stroke-width="1.8"/><line x1="6.4" y1="9.5" x2="10.6" y2="9.5" stroke="var(--mk-B6E0E3)" stroke-width="1.9"/></svg>' + MOVE("bounce") + '<line x1="6.4" y1="9.5" x2="10.6" y2="9.5" stroke="var(--mk-0B7A82)" stroke-width="1.9"/></svg>'],
  k_mon: ['', SVG + '<circle cx="6" cy="6" r="4.8" stroke="var(--mk-0E6BA8)" stroke-width="1.4"/></svg>' + MOVE("rot", "--mark-watch") + '<path d="M6 6H1.9A4.1 4.1 0 0 1 6 1.9Z" fill="var(--mk-0E6BA8)" fill-opacity=".28" stroke="none"/><line x1="6" y1="6" x2="6" y2="2.6" stroke="var(--mk-0E6BA8)" stroke-width="1.6"/></svg>'],
  /* kinds, still: finished work */
  s_agent: ['', SVG + '<circle cx="6" cy="6" r="4.8" stroke="var(--mk-1A7F37)" stroke-width="1.8"/><circle cx="6" cy="6" r="1.8" fill="var(--mk-1A7F37)"/></svg>'],
  s_sub: ['', SVG + '<circle cx="6" cy="6" r="4.4" stroke="var(--mk-7CC48F)" stroke-width="1.6"/><circle cx="6" cy="1.6" r="1.8" fill="var(--mk-1A7F37)"/></svg>'],
  s_fork: ['', SVG + '<circle cx="6" cy="6" r="4.4" stroke="var(--mk-E2D6F8)" stroke-width="1.4"/><circle cx="2.9" cy="2.9" r="1.6" fill="var(--mk-8250DF)"/><circle cx="9.1" cy="2.9" r="1.6" fill="var(--mk-8250DF)"/></svg>'],
  s_shell: ['', SVG + '<path d="M1.8 3.2 5 6 1.8 8.8" stroke="var(--mk-0B7A82)" stroke-width="1.8"/><line x1="6.4" y1="9.5" x2="10.6" y2="9.5" stroke="var(--mk-0B7A82)" stroke-width="1.9"/></svg>'],
  s_mon: ['', SVG + '<circle cx="6" cy="6" r="4.8" stroke="var(--mk-0E6BA8)" stroke-width="1.4"/><line x1="6" y1="6" x2="6" y2="2.6" stroke="var(--mk-0E6BA8)" stroke-width="1.6"/></svg>'],
  /* a scheduled task (2026-11-30): a clock face, its hands at twelve and three, in slate; always still, as it waits
     for its time and doesn't run. Your queued message's clock is blue, with its hand at four */
  s_cron: ['', SVG + '<circle cx="6" cy="6" r="4.8" stroke="var(--k-cron)" stroke-width="1.4"/><path d="M6 2.9V6h2.6" stroke="var(--k-cron)" stroke-width="1.4"/></svg>'],
  /* a message from another Claude session (2026-12-09): a speech bubble in slate, still, as it doesn't run */
  s_peer: ['', SVG + '<path d="M2.4 2.3h7.2a1.2 1.2 0 0 1 1.2 1.2v4a1.2 1.2 0 0 1-1.2 1.2H5.6L3.2 10.4V8.7h-.8a1.2 1.2 0 0 1-1.2-1.2v-4a1.2 1.2 0 0 1 1.2-1.2Z" stroke="var(--k-cron)" stroke-width="1.3"/></svg>'],
};
export const ind = (k, size) => {
  const p = MARKS[k]; if (!p) throw new Error("no indicator " + k);
  return `<span class="ind ${p[0]}" role="img" aria-hidden="true"${size ? ` style="font-size:${size}px"` : ""}>${p[1]}</span>`;
};
/* each kind's word, one and many, Plumie's (the word table): a subagent or fork is a helper, a background shell a
   command, a watcher a "monitor" (decision 42: its word goes with its mark). The one owner of kind to word
   and, with MARKS' "k_"/"s_" + kind, kind to mark: the panel, Past, the sub-lines, the background line and Close
   chat's note all read it */
export const KG = { sub: ["helper", "helpers"], fork: ["helper", "helpers"], shell: ["command", "commands"], mon: ["monitor", "monitors"], cron: ["scheduled task", "scheduled tasks"] };
/* "Monitor", for a tooltip */
export const kindTitle = k => KG[k][0].replace(/^./, c => c.toUpperCase());
/* "1 monitor", "2 commands" */
export const kindCount = (k, n) => `${n} ${KG[k][n === 1 ? 0 : 1]}`;
/* kind tag: the still version of the kind's own mark plus its name (no person or eye glyphs) */
export const kind = (k, glyphOnly) => `<span class="kind kd-${k}${glyphOnly ? " g" : ""}"${glyphOnly ? ` title="${KG[k][0]}" aria-label="${KG[k][0]}" role="img"` : ""}>${ind("s_" + k)}${glyphOnly ? "" : KG[k][0]}</span>`;

/* which mark each thing shows: a session's comes with its state (status.ts sessionState) */
export const sessionMark = s => ind(s.state.mark);
export const kindKey = x => x.cron ? "cron" : x.agent ?(x.agent.fork ? "fork" : "sub") : x.bg ? (x.bg.kind === "monitor" ? "mon" : "shell") : "sub";
export function bgMarkKey(x) {
  if (x.cron) return "s_cron"; // a scheduled task's mark is still, scheduled or not
  if (x.running) return "k_" + kindKey(x);
  if (x.agent && x.agent.review) return "review"; // a finished deliverable not marked reviewed (the backend's flag)
  if (x.failed) return "failed";
  if (x.st === "timed out") return "timeout";
  if (x.st === "stopped" || x.st === "killed") return "stopped";
  return "done";
}

/* Every running mark keeps its phase when the page rebuilds it (docs/WKWebView and AppKit.md). A rebuilt
   element's CSS animation starts from zero, so each mark animation's startTime is pinned to the document
   timeline's origin: its phase depends only on the clock, a rebuilt mark continues where it was, and all
   marks turn in step. Only mark animations (inside .ind) are touched; layout tweens keep their own timing. */
function syncMarks() {
  for (const a of document.getAnimations()) {
    const t = a.effect && a.effect.target;
    if (!(a instanceof CSSAnimation) || !t || !t.closest || !t.closest(".ind")) continue;
    if (a.startTime !== 0) a.startTime = 0;
  }
}
let syncQueued = false;
/* only when a mark came in: the ticker's text changes every second add none, and walking every animation then is waste */
const addsMark = list => list.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches(".ind") || n.querySelector(".ind"))));
new MutationObserver(list => {
  if (syncQueued || !addsMark(list)) return;
  syncQueued = true;
  requestAnimationFrame(() => { syncQueued = false; syncMarks(); });
}).observe(document.documentElement, { childList: true, subtree: true });
/* a mark created any other way, too: only the animation that started, so a render that adds 50 marks walks the
   document's animations once, in the frame above, not once per mark */
document.addEventListener("animationstart", e => {
  const t = e.target; if (!t.closest || !t.closest(".ind")) return;
  for (const a of t.getAnimations()) if (a instanceof CSSAnimation && a.animationName === e.animationName && a.startTime !== 0) a.startTime = 0;
}, true);
