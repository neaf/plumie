// The made-up sessions' sandbox folders under /tmp, made as a real session's folder is there (a missing one reads
// "Folder moved or deleted", R3.11). run.sh runs it on each check's fixture tree, except the folders check, which keeps its
// gone folder gone. Folders under the script's made-up home (/Users/fixture) need nothing: the scripted SDK
// counts them as there.
// It reads the records' `cwd` as JSON, in the main conversations and their subagents' files, and skips anything in
// `projects/` that is not a folder.
// usage: node sandboxes.mjs <claude-dir>
import fs from 'node:fs';
import path from 'node:path';

const projects = path.join(process.argv[2], 'projects'), dirs = new Set();
// every .jsonl file under a folder, subagents/ included
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? files(p) : e.isFile() && e.name.endsWith('.jsonl') ? [p] : [];
});
// every `cwd` in a record, at any depth (a tool's result can name one too)
const cwds = (o) => {
  if (!o || typeof o !== 'object') return;
  for (const [k, v] of Object.entries(o)) {
    if (k === 'cwd' && typeof v === 'string' && v.startsWith('/tmp/')) dirs.add(v);
    else cwds(v);
  }
};
for (const d of fs.existsSync(projects) ? fs.readdirSync(projects, { withFileTypes: true }) : []) {
  if (!d.isDirectory()) continue;
  for (const f of files(path.join(projects, d.name))) {
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      if (!line.includes('"cwd"')) continue;
      let rec;
      try { rec = JSON.parse(line); } catch { continue; } // a fixture's half-written last line
      cwds(rec);
    }
  }
}
for (const d of dirs) fs.mkdirSync(d, { recursive: true });
