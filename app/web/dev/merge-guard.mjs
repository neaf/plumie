// The merge guard: fails when a merge drops lines that one side added and neither side removed, the way a
// hand-resolved conflict can undo a recent change unnoticed; and when a plain commit takes back most of what one of
// the commits just before it did (a stale copy committed over newer files). What counts, and why: docs/Merge guard.md.
// Read-only git commands only; run in the repository's folder.
// usage: node app/web/dev/merge-guard.mjs              the merge in progress, else HEAD
//        node app/web/dev/merge-guard.mjs <rev>        that commit
//        node app/web/dev/merge-guard.mjs --range <a>..<b>      every commit in a..b (CI: a pull request's, a push's)
//        node app/web/dev/merge-guard.mjs --last <n> [<ref>]   the newest n commits reachable from ref (default HEAD)
//        --all lists every lost line (default: the first 20)
// A merge that drops lines on purpose names each path in its message: `Merge-guard-drops: <path>`. A plain commit
// that takes back a commit on purpose names it: git revert's `This reverts commit <hash>.`, or `Drops: <hash>`.
// Prints one line `merge: pass (...)` or `merge: fail (...)` and the lost lines under it; exits 0, 1, or 2 (usage,
// not a git repository).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };

// Blobs by spec (`<rev>:<path>`, `:<path>` for the index), one `git cat-file --batch` for the lot. A missing
// path, a submodule or a binary file reads as null.
function blobs(specs) {
  const out = new Map();
  if (!specs.length) return out;
  const r = spawnSync('git', ['cat-file', '--batch'], { input: specs.join('\n') + '\n', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`git cat-file: ${String(r.stderr).trim()}`);
  const buf = r.stdout;
  let at = 0;
  for (const spec of specs) {
    const nl = buf.indexOf(10, at);
    const head = buf.subarray(at, nl).toString('utf8');
    at = nl + 1;
    const m = /^\S+ (\S+) (\d+)$/.exec(head);
    if (!m) { out.set(spec, null); continue; } // "<spec> missing", "ambiguous"
    const size = Number(m[2]);
    const body = buf.subarray(at, at + size);
    at += size + 1;
    out.set(spec, m[1] === 'blob' && !body.includes(0) ? body.toString('utf8') : null);
  }
  return out;
}

// Lines that carry content: blank and whitespace-only lines, and trailing whitespace, don't count.
function counts(text) {
  const c = new Map();
  if (text == null) return c;
  for (const raw of text.split('\n')) {
    const l = raw.trimEnd();
    if (l.trim()) c.set(l, (c.get(l) ?? 0) + 1);
  }
  return c;
}

// Two sides' changes to one line's count, as a clean three-way merge would add them: changes in the same
// direction are the same change made twice (a cherry-pick, both sides merging one branch), so the larger one
// counts; changes in opposite directions add up.
const combine = (a, b) => (a >= 0 && b >= 0) || (a <= 0 && b <= 0) ? (Math.abs(a) >= Math.abs(b) ? a : b) : a + b;

// How much line b looks like line a edited (a number changed, a word added), 0 to 1: the share of the same
// start and end, or of the same words, whichever is more. 0.6 and up counts as an edit.
const EDITED = 0.6;
function likeness(a, b) {
  const x = a.trim(), y = b.trim(), max = Math.max(x.length, y.length);
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let s = 0;
  while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
  const wx = x.split(/\s+/), wy = new Set(y.split(/\s+/));
  const both = wx.filter((w) => wy.has(w)).length;
  return Math.max((p + s) / max, (2 * both) / (wx.length + wy.size));
}

// Renamed paths between two revisions: old path -> new path.
function renames(from, to) {
  const out = new Map();
  const lines = tryGit('diff', '--find-renames', '--name-status', '-z', ...(to ? [from, to] : ['--cached', from])) ?? '';
  const f = lines.split('\0');
  for (let i = 0; i < f.length;) {
    const s = f[i];
    if (!s) { i++; continue; }
    if (s.startsWith('R') || s.startsWith('C')) { if (s.startsWith('R')) out.set(f[i + 1], f[i + 2]); i += 3; } else i += 2;
  }
  return out;
}

// The paths a merge's message says it drops lines from on purpose, one `Merge-guard-drops: <path>` line each
// (a folder ends in /); for the merge in progress, the message git prepared (MERGE_MSG).
function dropsOf(m) {
  let msg = '';
  if (m) msg = tryGit('log', '-1', '--format=%B', m) ?? '';
  else { const f = tryGit('rev-parse', '--git-path', 'MERGE_MSG'); if (f && existsSync(f)) msg = readFileSync(f, 'utf8'); }
  return [...msg.matchAll(/^Merge-guard-drops:[ \t]*(\S.*?)[ \t]*$/gm)].map((x) => x[1]);
}

// The lost lines of merge `m` (a commit, or null for the merge in progress, whose result is the index and,
// for a path git hasn't resolved yet, the working tree): [{ path, line, text, commit }].
export function lostLines(m) {
  const parents = m ? git('rev-list', '--parents', '-n', '1', m).split(' ').slice(1)
    : [git('rev-parse', 'HEAD'), git('rev-parse', 'MERGE_HEAD')];
  if (parents.length < 2) return { parents, lost: [], files: 0 };
  if (parents.length > 2) return { parents, lost: [], files: 0, octopus: true };
  const [p1, p2] = parents;
  const base = tryGit('merge-base', p1, p2);
  if (!base) return { parents, lost: [], files: 0, unrelated: true };
  const changed = new Set();
  for (const p of [p1, p2]) for (const f of git('diff', '--no-renames', '--name-only', '-z', base, p).split('\0')) if (f) changed.add(f);
  const paths = [...changed];
  const moved = renames(base, m);
  const top = git('rev-parse', '--show-toplevel');
  const unmerged = m ? new Set() : new Set(git('diff', '--name-only', '-z', '--diff-filter=U').split('\0').filter(Boolean));
  const result = (p) => m ? `${m}:${p}` : `:${p}`;
  const specs = [];
  for (const p of paths) specs.push(`${base}:${p}`, `${p1}:${p}`, `${p2}:${p}`, result(p), ...(moved.has(p) ? [result(moved.get(p))] : []));
  const got = blobs(specs);
  const mergedText = (p) => {
    if (!m && unmerged.has(p)) return existsSync(join(top, p)) ? readFileSync(join(top, p), 'utf8') : null;
    return got.get(result(p)) ?? (moved.has(p) ? got.get(result(moved.get(p))) : null) ?? null;
  };
  const drops = dropsOf(m);
  const lost = [];
  for (const p of paths) {
    if (drops.some((d) => p === d || (d.endsWith('/') && p.startsWith(d)))) continue;
    const b = counts(got.get(`${base}:${p}`)), s1 = counts(got.get(`${p1}:${p}`)), s2 = counts(got.get(`${p2}:${p}`));
    const r = counts(mergedText(p));
    // the lines the merge itself wrote (on neither side): a lost line that one of them edits was changed, not lost
    const wrote = [];
    for (const [text, n] of r) for (let k = Math.max(s1.get(text) ?? 0, s2.get(text) ?? 0); k < n; k++) wrote.push(text);
    const file = [];
    const had = got.get(`${base}:${p}`) != null;
    for (const [side, mine, other, otherSide] of [[p1, s1, s2, p2], [p2, s2, s1, p1]]) {
      // the other side deleted the file: what this side added to it goes with it
      if (had && got.get(`${otherSide}:${p}`) == null && !moved.has(p)) continue;
      // the base's lines the other side removed or changed: a line this side wrote in place of one of them is a
      // conflict both sides changed, which the merge resolves either way
      const gone = [...b].filter(([text, n]) => (other.get(text) ?? 0) < n).map(([text]) => text);
      for (const [text, n] of mine) {
        const was = b.get(text) ?? 0, added = n - was;
        if (added <= 0) continue;
        const otherNet = (other.get(text) ?? 0) - was;
        const expected = was + combine(added, otherNet);
        const short = Math.min(added, expected - (r.get(text) ?? 0));
        if (short <= 0) continue;
        // the other side also added it: reported once, from the first side
        if (side === p2 && otherNet > 0) continue;
        if (gone.some((g) => likeness(text, g) >= EDITED)) continue;
        file.push({ path: p, side, text, n: short });
      }
    }
    // each line the merge wrote pairs with the lost line it looks most like, best pairs first
    const pairs = [];
    for (const l of file) wrote.forEach((w, i) => { const k = likeness(l.text, w); if (k >= EDITED) pairs.push([k, l, i]); });
    pairs.sort((a, b) => b[0] - a[0]);
    const used = new Set();
    for (const [, l, i] of pairs) if (l.n > 0 && !used.has(i)) { used.add(i); l.n--; }
    for (const l of file) if (l.n > 0) lost.push(l);
  }
  // where each lost line sits on its side, and the commit that added it
  for (const l of lost) {
    const lines = (got.get(`${l.side}:${l.path}`) ?? '').split('\n');
    l.line = lines.findIndex((x) => x.trimEnd() === l.text) + 1;
    const blame = l.line ? tryGit('blame', '--porcelain', '-L', `${l.line},${l.line}`, l.side, '--', l.path) : null;
    l.commit = blame ? blame.slice(0, 40) : '';
  }
  return { parents, base, lost, files: paths.length };
}

// A plain commit C takes back commit A, one of the WINDOW commits before it along first parents (merges are
// counted but not compared), when C removes at least MIN_LINES of the lines A added and at least SHARE of them,
// and puts back at least SHARE of the lines A removed (if A removed any). Measured on main's history:
// docs/Merge guard.md "Plain commits".
export const WINDOW = 10, MIN_LINES = 10, SHARE = 0.5;

// C and the WINDOW commits before it, each with the lines it adds and removes per path, net of the whole commit
// (a line moved to another path is neither): [{ sha, parents, add: Map<path, Map<text, n>>, rem }]. A merge's
// diff is not read.
function recent(c) {
  const raw = git('log', '--first-parent', '-n', String(WINDOW + 1), '--format=%x01%H %P', '-p', '-U0', '--no-renames',
    '--no-color', '--no-ext-diff', '--no-textconv', c);
  const out = [];
  for (const chunk of raw.split('\x01').slice(1)) {
    const nl = chunk.indexOf('\n');
    const [sha, ...parents] = (nl < 0 ? chunk : chunk.slice(0, nl)).trim().split(' ');
    const files = new Map();
    let path = null, old = null;
    if (parents.length === 1 && nl >= 0) for (const l of chunk.slice(nl + 1).split('\n')) {
      if (l.startsWith('diff --git ')) { path = old = null; continue; }
      if (l.startsWith('--- ')) { old = l.slice(4).replace(/^a\//, ''); continue; }
      if (l.startsWith('+++ ')) { path = l.slice(4) === '/dev/null' ? old : l.slice(4).replace(/^b\//, ''); continue; }
      if (!path || (l[0] !== '+' && l[0] !== '-')) continue;
      const text = l.slice(1).trimEnd();
      if (!text.trim()) continue;
      if (!files.has(path)) files.set(path, { add: new Map(), rem: new Map() });
      const m = files.get(path)[l[0] === '+' ? 'add' : 'rem'];
      m.set(text, (m.get(text) ?? 0) + 1);
    }
    const net = (kind, other) => {
      const all = new Map(), r = new Map();
      for (const f of files.values()) for (const [t, n] of f[other]) all.set(t, (all.get(t) ?? 0) + n);
      for (const [p, f] of files) for (const [t, n] of f[kind]) {
        const k = n - (all.get(t) ?? 0);
        if (k > 0) { if (!r.has(p)) r.set(p, new Map()); r.get(p).set(t, k); }
      }
      return r;
    };
    out.push({ sha, parents, add: net('add', 'rem'), rem: net('rem', 'add') });
  }
  return out;
}

// The lines both per-path counts share: [{ path, text, n }]
function shared(x, y) {
  const out = [];
  for (const [p, m] of x) { const o = y.get(p); if (o) for (const [t, n] of m) { const k = Math.min(n, o.get(t) ?? 0); if (k) out.push({ path: p, text: t, n: k }); } }
  return out;
}
const total = (x) => { let r = 0; for (const m of x.values()) for (const n of m.values()) r += n; return r; };
const sum = (l) => l.reduce((s, x) => s + x.n, 0);

// The commits plain commit c takes back: { taken: [{ commit, lines: [{ path, line, text, n }], removed, added,
// restored, removedThere }], excused: [hash] }. A commit c's message names (`This reverts commit <hash>`, `Drops:
// <hash>`) is excused.
export function takenBack(c) {
  const [me, ...before] = recent(c);
  const msg = tryGit('log', '-1', '--format=%B', c) ?? '';
  const named = [...msg.matchAll(/^(?:This reverts commit|Drops:)[ \t]*([0-9a-f]{7,40})/gm)].map((x) => x[1]);
  const taken = [], excused = [];
  for (const a of before) {
    if (a.parents.length !== 1) continue;
    const lines = shared(me.rem, a.add), removed = sum(lines), added = total(a.add);
    if (removed < MIN_LINES || removed < SHARE * added) continue;
    const removedThere = total(a.rem), restored = sum(shared(me.add, a.rem));
    if (removedThere && restored < SHARE * removedThere) continue;
    if (named.some((h) => a.sha.startsWith(h))) { excused.push(a.sha); continue; }
    taken.push({ commit: a.sha, lines, removed, added, restored, removedThere });
  }
  // where each line stood in c's parent
  const got = blobs([...new Set(taken.flatMap((t) => t.lines.map((l) => `${me.parents[0]}:${l.path}`)))]);
  for (const t of taken) for (const l of t.lines) l.line = (got.get(`${me.parents[0]}:${l.path}`) ?? '').split('\n').findIndex((x) => x.trimEnd() === l.text) + 1;
  return { taken, excused };
}

const short = (sha) => sha.slice(0, 7);
function report(label, r, all) {
  if (r.octopus) return [`merge: pass (${label}: more than two parents, not checked)`, 0];
  if (r.unrelated) return [`merge: pass (${label}: no common base)`, 0];
  if (!r.lost.length) return [`merge: pass (${label}: ${r.files} files, no line lost)`, 0];
  const n = r.lost.reduce((s, l) => s + l.n, 0);
  const rows = (all ? r.lost : r.lost.slice(0, 20)).map((l) => {
    const subject = l.commit ? tryGit('log', '-1', '--format=%h %s', l.commit) : '';
    return `  ${l.path}:${l.line}  ${l.text.trim().slice(0, 100)}${l.n > 1 ? ` (x${l.n})` : ''}${subject ? `  (added in ${subject})` : ''}`;
  });
  if (!all && r.lost.length > 20) rows.push(`  … ${r.lost.length - 20} more (--all)`);
  return [`merge: fail (${label}: ${n} line${n === 1 ? '' : 's'} lost)\n${rows.join('\n')}`, 1];
}

function reportPlain(label, r, all) {
  if (!r.taken.length) return [`merge: pass (${label}: not a merge, takes back no recent commit${r.excused.length ? `; takes back ${r.excused.map(short).join(', ')} as its message says` : ''})`, 0];
  const parts = r.taken.map((t) => {
    const subject = tryGit('log', '-1', '--format=%h %s', t.commit) ?? short(t.commit);
    const rows = (all ? t.lines : t.lines.slice(0, 20)).map((l) => `  ${l.path}:${l.line}  ${l.text.trim().slice(0, 100)}${l.n > 1 ? ` (x${l.n})` : ''}`);
    if (!all && t.lines.length > 20) rows.push(`  … ${t.lines.length - 20} more (--all)`);
    return `  takes back ${subject}: removes ${t.removed} of the ${t.added} lines it added${t.removedThere ? `, puts back ${t.restored} of the ${t.removedThere} it removed` : ''}\n${rows.join('\n')}`;
  });
  return [`merge: fail (${label}: not a merge, takes back ${r.taken.length === 1 ? 'a recent commit' : `${r.taken.length} recent commits`})\n${parts.join('\n')}`, 1];
}

// one commit: a merge's lost lines, a plain commit's taken-back commits, a root commit passes
function check(rev, label, all) {
  const parents = git('rev-list', '--parents', '-n', '1', rev).split(' ').slice(1);
  if (!parents.length) return [`merge: pass (${label}: the first commit)`, 0, false];
  if (parents.length === 1) return [...reportPlain(label, takenBack(rev), all), false];
  return [...report(label, lostLines(rev), all), true];
}

const USAGE = 'usage: merge-guard.mjs [<rev> | --range <a>..<b> | --last <n> [<ref>]] [--all]';
function main(argv) {
  const all = argv.includes('--all');
  const args = argv.filter((a) => a !== '--all');
  if (tryGit('rev-parse', '--git-dir') == null) { console.error('merge-guard: not a git repository'); return 2; }
  if (args[0] === '--last' || args[0] === '--range') {
    const n = Number(args[1]);
    if (args[0] === '--last' ? !Number.isInteger(n) || n < 1 || args.length > 3 : !args[1] || args.length > 2) { console.error(USAGE); return 2; }
    const list = args[0] === '--last' ? tryGit('rev-list', '-n', String(n), args[2] ?? 'HEAD') : tryGit('rev-list', args[1]);
    if (list == null) { console.error(`merge-guard: no such revisions: ${args.slice(1).join(' ')}`); return 2; }
    const commits = list.split('\n').filter(Boolean);
    if (!commits.length) { console.log('merge: pass (no commits)'); return 0; }
    const bad = [];
    let merges = 0;
    for (const c of commits) { const [text, code, merge] = check(c, short(c), all); if (merge) merges++; if (code) bad.push(text); }
    console.log(bad.length ? `merge: fail (${bad.length} of ${commits.length} commits lose lines)\n${bad.join('\n')}`
      : `merge: pass (${commits.length} commits, ${merges} merges, no line lost)`);
    return bad.length ? 1 : 0;
  }
  if (args.length > 1 || (args[0] && args[0].startsWith('-'))) { console.error(USAGE); return 2; }
  let m = args[0] ?? null;
  if (!m && tryGit('rev-parse', '--verify', '--quiet', 'MERGE_HEAD') != null) {
    const [text, code] = report('the merge in progress', lostLines(null), all);
    console.log(text);
    return code;
  }
  m ??= 'HEAD';
  if (tryGit('rev-parse', '--verify', '--quiet', `${m}^{commit}`) == null) { console.error(`merge-guard: no commit ${m}`); return 2; }
  const [text, code] = check(m, short(git('rev-parse', m)), all);
  console.log(text);
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
