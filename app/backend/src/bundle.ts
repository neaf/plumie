// The bundled agent-harness (requirements R3.17, FR-HAR-01 to -04): the one reader of the plugin
// folder `--harness` names, a copy app/build.sh put into the app or your live checkout. It gives what
// the sessions need from it: the plugin's name, the skill and agent names (sdk.ts hides their bare
// copies), the working rules with their hash, and the text appended to a session's system prompt
// (appendFor). The plugin format is the SDK's; its quirks are in docs/Agent SDK.md, "Plugins and an
// appended system prompt". A missing or unreadable bundle is null and one `harness.missing` line,
// never a crash: sessions then run with no plugin, as dev.sh and the page checks do (the menu check
// passes the test fixture). BundleWatch reads the folder again when it changes under the daemon.
import { closeSync, openSync, readSync } from 'node:fs';
import { APP } from './identity.ts';
import { readdir, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, join, relative } from 'node:path';
import type { Log } from './log.ts';

export type Bundle = {
  dir: string;
  name: string; // plugin.json `name`: its skills run as `/<name>:<skill>`, its agents spawn as `<name>:<agent>`
  skills: string[]; // the `skills/<name>/SKILL.md` folders, sorted; `user-invocable: false` ones included
  agents: string[]; // the names of the files plugin.json `agents` lists, sorted
  agentFiles: Record<string, string>; // each agent's file, absolute (assess.ts compares your own copy with it)
  rules: string; // instructions/global.md
  rulesHash: string; // sha256 hex of `rules`
  filesHash: string; // sha256 hex of every agent file's and SKILL.md's text: an in-place edit changes it
};

const MANIFEST = join('.claude-plugin', 'plugin.json');
const RULES = join('instructions', 'global.md');
const PLUGIN_NAME = /^[\w.-]+$/;

class Missing extends Error {}

async function text(dir: string, file: string, what: string): Promise<string> {
  try {
    return await readFile(join(dir, file), 'utf8');
  } catch {
    throw new Missing(what);
  }
}

// The skills, sorted, each with its SKILL.md's text.
async function skillsOf(dir: string): Promise<[string, string][]> {
  let entries;
  try {
    entries = await readdir(join(dir, 'skills'), { withFileTypes: true });
  } catch {
    throw new Missing('no skills folder');
  }
  const out: [string, string][] = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    try {
      out.push([e.name, await readFile(join(dir, 'skills', e.name, 'SKILL.md'), 'utf8')]);
    } catch {
      // a folder without SKILL.md is not a skill
    }
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

// plugin.json `agents`: paths relative to the plugin root, the files every install.py run renders
// into build/agents/. Each must be readable, or the render did not run.
function manifestOf(manifest: string): { name?: unknown; agents?: unknown } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(manifest);
  } catch {
    throw new Missing('plugin.json is not JSON');
  }
  if (!parsed || typeof parsed !== 'object') throw new Missing('plugin.json is not JSON');
  return parsed as { name?: unknown; agents?: unknown };
}

// Each agent's file and the texts in plugin.json's order.
async function agentsOf(dir: string, parsed: { agents?: unknown }): Promise<{ files: Record<string, string>; texts: string[] }> {
  const list = parsed.agents ?? [];
  if (!Array.isArray(list) || !list.every((p) => typeof p === 'string')) throw new Missing('plugin.json agents is not a list of paths');
  const files: Record<string, string> = {};
  const texts: string[] = [];
  for (const p of list as string[]) {
    texts.push(await text(dir, p, 'an agent plugin.json names is missing'));
    files[basename(p, '.md')] = join(dir, p);
  }
  return { files, texts };
}

export async function load(dir: string, log: Log): Promise<Bundle | null> {
  try {
    const manifest = manifestOf(await text(dir, MANIFEST, 'no .claude-plugin/plugin.json'));
    const name = manifest.name;
    if (typeof name !== 'string' || !PLUGIN_NAME.test(name)) throw new Missing('plugin.json has no name');
    const { files: agentFiles, texts } = await agentsOf(dir, manifest);
    const agents = Object.keys(agentFiles).sort();
    const found = await skillsOf(dir);
    const skills = found.map(([s]) => s);
    const rules = await text(dir, RULES, 'no instructions/global.md');
    const rulesHash = createHash('sha256').update(rules).digest('hex');
    const filesHash = createHash('sha256').update(JSON.stringify([texts, found])).digest('hex');
    log('harness.loaded', { skills: skills.length, agents: agents.length, rules: rulesHash.slice(0, 12) });
    return { dir, name, skills, agents, agentFiles, rules, rulesHash, filesHash };
  } catch (e) {
    log('harness.missing', { reason: e instanceof Missing ? e.message : 'unreadable' });
    return null;
  }
}

// ---------- a changed bundle (FR-HAR-08) ----------

// The daemon outlives the app, so a rebuilt app, a re-pinned bundle or an edited live checkout changes
// the folder under a running daemon (2026-12-09: the rules card quoted a rule the rebuilt app no longer
// had). The daemon reads the folder again in place, never through a handover: the bundle only enters a
// process at its start and the assessment's call, so nothing that runs is touched, and a daemon whose
// sessions are rarely all idle still gets it. Each reading stats the files a load reads (plugin.json,
// global.md, the skills and agents folders: a rewrite, an added or removed entry or a swapped-in folder
// changes one), and each agent file and SKILL.md of the current bundle (an edit in place changes no folder);
// a new stamp counts once two readings in a row agree (no load halfway through a copy).
// A stamp whose load fails or reads the same bundle keeps the current one until the next change. The first
// stamp is taken before the first load, without the files, so the first readings load once more, the same bundle.
const STAMPED = [MANIFEST, RULES, 'skills', join('build', 'agents')];
const filesOf = (b: Bundle): string[] => [...Object.values(b.agentFiles).map((f) => relative(b.dir, f)), ...b.skills.map((s) => join('skills', s, 'SKILL.md'))];
async function stampOf(dir: string, b?: Bundle): Promise<string> {
  const parts = await Promise.all([...STAMPED, ...(b ? filesOf(b) : [])].map(async (f) => {
    try {
      const st = await stat(join(dir, f));
      return `${st.size}:${st.mtimeMs}:${st.ctimeMs}:${st.ino}`;
    } catch {
      return '-';
    }
  }));
  return parts.join('|');
}
const sameBundle = (a: Bundle, b: Bundle): boolean => a.name === b.name && a.rulesHash === b.rulesHash && a.filesHash === b.filesHash
  && a.skills.join('\0') === b.skills.join('\0') && JSON.stringify(a.agentFiles) === JSON.stringify(b.agentFiles);

// Read with the daemon's code reading, every 10 s (daemon.ts `Parts.read`).
export class BundleWatch {
  current: Bundle;
  private log: Log;
  private loaded: string; // the stamp `current` was read at
  private last: string; // the previous reading's
  private tried: string | null = null; // a stamp whose load failed or read the same bundle
  private reading = false;
  onChange: (b: Bundle, was: Bundle) => void = () => {};

  private constructor(first: Bundle, stamp: string, log: Log) {
    this.current = first;
    this.loaded = this.last = stamp;
    this.log = log;
  }

  // The first load, stamped before it reads; null as `load` gives it (no watch then: a bundle missing at
  // daemon start stays missing until the next daemon).
  static async open(dir: string, log: Log): Promise<BundleWatch | null> {
    const stamp = await stampOf(dir);
    const b = await load(dir, log);
    return b && new BundleWatch(b, stamp, log);
  }

  // One reading; true when the bundle changed (`onChange` has run).
  async read(): Promise<boolean> {
    if (this.reading) return false;
    this.reading = true;
    try {
      const stamp = await stampOf(this.current.dir, this.current);
      const steady = stamp === this.last;
      this.last = stamp;
      if (!steady || stamp === this.loaded || stamp === this.tried) return false;
      const b = await load(this.current.dir, this.log);
      if (!b || sameBundle(b, this.current)) { this.tried = stamp; return false; }
      const was = this.current;
      this.current = b;
      this.loaded = stamp;
      this.tried = null;
      this.log('harness.reloaded', { from: was.rulesHash.slice(0, 12), to: b.rulesHash.slice(0, 12) });
      this.onChange(b, was);
      return true;
    } finally {
      this.reading = false;
    }
  }
}

// ---------- the append (FR-HAR-04) ----------

// What a session's process appends to Claude Code's prompt, and which parts it used (session.ts logs
// them, never the text). `rules` false: `<claude dir>/CLAUDE.md` already holds them.
export type Append = { text: string; rules: boolean; decisions: number };

// The rules name skills and agents by their bare names ("follow the `handoff` skill"), which a
// Plumie session hides (sdk.ts): this line points the model at the plugin's names. It goes in even
// when the rules themselves are skipped.
export function nameLine(b: Bundle): string {
  return `Skills and agents these rules name are the \`${b.name}\` plugin's: \`<name>\` is \`${b.name}:<name>\`.`;
}

// Line ends and trailing spaces aside, and the blank lines around the rules.
function plain(s: string): string {
  return s.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').replace(/^\n+|\n+$/g, '');
}

// Whether a CLAUDE.md holds the rules whole (an install.py install, perhaps with lines of your own).
export function holdsRules(claudeMd: string, rules: string): boolean {
  const r = plain(rules);
  return r !== '' && plain(claudeMd).includes(r);
}

// Built at each process start, so a CLAUDE.md edited meanwhile counts: the name line, then the
// rules unless `<claude dir>/CLAUDE.md` holds them. `claudeDir` is --claude-dir, so a check never
// reads your own. `decided`: the lines of the conflicts you decided (assess.ts decidedLines), last,
// under their own heading, with or without the rules (2026-12-01: a choice holds on every machine). Given as
// a function, `decided` gets the CLAUDE.md this start read (null: none), so both see one reading.
export const DECIDED_HEADING = `Decided for ${APP.name} sessions, where these rules and the user's own files disagree:`;
// Your CLAUDE.md is read on the loop at each start, so at most its first MAX_CLAUDE_MD bytes (NFR-01: sync work on
// small files only). Rules past that are not seen, and go in again: a longer prompt, never a missing rule.
export const MAX_CLAUDE_MD = 1024 * 1024;
function readHead(file: string, max: number): string {
  const fd = openSync(file, 'r');
  try {
    const buf = Buffer.alloc(max);
    const n = readSync(fd, buf, 0, max, 0);
    return buf.toString('utf8', 0, n);
  } finally {
    closeSync(fd);
  }
}
export function appendFor(b: Bundle, claudeDir: string, decidedBy: string[] | ((mine: string | null) => string[]) = []): Append {
  let mine: string | null = null;
  try {
    mine = readHead(join(claudeDir, 'CLAUDE.md'), MAX_CLAUDE_MD);
  } catch {
    // no CLAUDE.md of yours: the rules go in
  }
  const decided = typeof decidedBy === 'function' ? decidedBy(mine) : decidedBy;
  const rules = !holdsRules(mine ?? '', b.rules);
  const parts = [nameLine(b), ...(rules ? [b.rules.trimEnd()] : []), ...(decided.length ? [`${DECIDED_HEADING}\n${decided.map((l) => `- ${l}`).join('\n')}`] : [])];
  return { text: parts.join('\n\n'), rules, decisions: decided.length };
}
