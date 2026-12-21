// Paths as the page shows them. The CLI and listSessions() give real paths, so on macOS a folder
// under /tmp reads /private/tmp/…, and a home folder reached through a link reads its target. Both
// map back (the real path of /tmp to /tmp, the real path of home to home), then home becomes `~`,
// so a folder reads the same in the header, the Open list, files changed and the cards.
import fs from 'node:fs';

// One prefix rule: `from` becomes `to`; `re` finds `from` where a path starts inside a text (displayIn).
type Rule = { from: string; to: string; re: RegExp };

// The rules per home, made once: every tool line and command shown goes through them. A home whose real
// path couldn't be read (not readable yet, not a missing path) gets its rules made again next time, not
// that guess kept.
const made = new Map<string, Rule[]>();

// [from, to] prefixes, longest first: the real paths back to the ones you know, then home to `~`.
function rules(home: string): Rule[] {
  const hit = made.get(home);
  if (hit) return hit;
  let sure = true;
  const realOf = (p: string) => {
    try {
      return fs.realpathSync(p);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') sure = false; // a made-up home has no real path, for good
      return p;
    }
  };
  const pairs: [string, string][] = [];
  const tmp = realOf('/tmp');
  if (tmp !== '/tmp') pairs.push([tmp, '/tmp']);
  if (home) {
    const rh = realOf(home);
    if (rh !== home) pairs.push([rh, '~']);
    pairs.push([home, '~']);
  }
  const out = pairs.sort((a, b) => b[0].length - a[0].length).map(([from, to]) => ({
    from, to, re: new RegExp('(?<=^|[\\s"\'`(\\[{=<>,;|&])' + escapeRe(from) + '(?=/|$|[\\s"\'`)\\]])', 'g'),
  }));
  if (sure) made.set(home, out);
  return out;
}

const under = (p: string, dir: string) => p === dir || p.startsWith(dir + '/');

// One path: its start mapped.
export function displayPath(p: string, home: string): string {
  let out = p;
  for (const { from, to } of rules(home)) {
    if (under(out, from)) out = to + out.slice(from.length);
  }
  return out;
}

// Paths inside a text (a tool line's object, a command): every occurrence that starts a path. A
// path starts the text or follows a space, a quote, a bracket or a shell operator, so a URL
// (`https://host/Users/x`) or a longer path (`/mnt/private/tmp`) stays as it is.
export function displayIn(text: string, home: string): string {
  let out = text;
  for (const { re, to } of rules(home)) out = out.replace(re, to);
  return out;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Whether `p` is a folder now (a session's, the menu probe's).
export function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}
