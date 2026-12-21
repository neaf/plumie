// The merge guard: fails when a merge drops lines that one side added and neither side removed, the way a
// hand-resolved conflict can undo a recent change unnoticed. What counts as lost, and why: docs/Merge guard.md.
// Read-only git commands only; run in the repository's folder.
// usage: node app/web/dev/merge-guard.mjs              HEAD if it is a merge, else the merge in progress, else a pass
//        node app/web/dev/merge-guard.mjs <rev>        that merge commit
//        node app/web/dev/merge-guard.mjs --range <a>..<b>      every merge in a..b (CI: a pull request's, a push's)
//        node app/web/dev/merge-guard.mjs --last <n> [<ref>]   the newest n merges reachable from ref (default HEAD)
//        --all lists every lost line (default: the first 20)
// A merge that drops lines on purpose names each path in its message: `Merge-guard-drops: <path>`.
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

const USAGE = 'usage: merge-guard.mjs [<rev> | --range <a>..<b> | --last <n> [<ref>]] [--all]';
function main(argv) {
  const all = argv.includes('--all');
  const args = argv.filter((a) => a !== '--all');
  if (tryGit('rev-parse', '--git-dir') == null) { console.error('merge-guard: not a git repository'); return 2; }
  if (args[0] === '--last' || args[0] === '--range') {
    const n = Number(args[1]);
    if (args[0] === '--last' ? !Number.isInteger(n) || n < 1 || args.length > 3 : !args[1] || args.length > 2) { console.error(USAGE); return 2; }
    const list = args[0] === '--last' ? tryGit('rev-list', '--merges', '-n', String(n), args[2] ?? 'HEAD') : tryGit('rev-list', '--merges', args[1]);
    if (list == null) { console.error(`merge-guard: no such revisions: ${args.slice(1).join(' ')}`); return 2; }
    const merges = list.split('\n').filter(Boolean);
    if (!merges.length) { console.log('merge: pass (no merges)'); return 0; }
    const bad = [];
    for (const m of merges) { const [text, code] = report(short(m), lostLines(m), all); if (code) bad.push(text); }
    console.log(bad.length ? `merge: fail (${bad.length} of ${merges.length} merges lose lines)\n${bad.join('\n')}`
      : `merge: pass (${merges.length} merges, no line lost)`);
    return bad.length ? 1 : 0;
  }
  if (args.length > 1 || (args[0] && args[0].startsWith('-'))) { console.error(USAGE); return 2; }
  let m = args[0] ?? null, label;
  if (m) {
    if (tryGit('rev-parse', '--verify', '--quiet', `${m}^{commit}`) == null) { console.error(`merge-guard: no commit ${m}`); return 2; }
    label = short(git('rev-parse', m));
  } else if (tryGit('rev-parse', '--verify', '--quiet', 'MERGE_HEAD') != null) {
    label = 'the merge in progress';
  } else {
    m = 'HEAD'; label = short(git('rev-parse', 'HEAD'));
  }
  const r = lostLines(m);
  if (r.parents.length < 2) { console.log('merge: pass (not a merge)'); return 0; }
  const [text, code] = report(label, r, all);
  console.log(text);
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
