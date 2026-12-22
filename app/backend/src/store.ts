// state.json: the open sessions, the layout, reviewed marks, models, session
// rules, written text, settings, the rules assessment and the page's ui state. Loaded once, kept in memory, and written
// atomically (temp file, then rename) at most once per second.
import { chmodSync, readFileSync, writeFileSync, renameSync, mkdirSync, unlinkSync } from 'node:fs';
import { APP } from './identity.ts';
import { currentRule, OWN_SERVERS } from './own-tools.ts';
import { join } from 'node:path';
import type { Log } from './log.ts';
import { nullLog } from './log.ts';
import { normalizeUi } from './ui-state.ts';
import type { UiState } from './ui-state.ts';
import { cleanLayout } from './layout.ts';
import type { Layout } from './layout.ts';

export type OpenEntry = { id: string; cwd: string; openedAt: number; closedAt: number | null };
// A new session given its folder before its first message (sessions.ts chooseFolder), kept under its placeholder id
// (`new-…`) so it is open again after a restart (Plumie decision 57). `cwd`: the folder it works in, or '' with
// `newFolderIn`, the folder its own new folder is made in. It leaves the list with its first message (its real id
// goes into `open`) or its close.
export type DraftEntry = { id: string; cwd: string; newFolderIn: string; openedAt: number };
// `model`: the model of new sessions when set (else the CLI's default).
// A `newSessionCwd` an older state.json has is dropped: New session asks for the folder (R3.3).
// `assessModel`: the model of the rules assessment (assess.ts).
export type Settings = { writerModel: string; assessModel: string; model?: string };

// The rules assessment (assess.ts, its one owner; R3.17, FR-HAR-05 to -07). `assessed`, by scope ("user", your
// CLAUDE.md): the hash pair it was compared at and what it found. `decisions`, by conflict key (assess.ts
// conflictKey, the hash of both quotes): your choice, with both quotes, so it holds while they do. A project
// file's entries (scope: its path, before 2026-12-01) are dropped on load: project files are no longer compared.
export type Conflict = { key: string; topic: string; ours: string; theirs: string; line: number; why: string; merged: string };
export type Overlap = { ours: string; theirs: string; line: number; both: string };
export type Assessed = { rules: string; file: string; at: number; conflicts: Conflict[]; overlaps: Overlap[]; effects: string[] };
export type Choice = string; // the app's id (identity.ts: its own rule), mine or merged: one of CHOICES
export type Decision = { choice: Choice; text?: string; ours: string; theirs: string; scope: string; at: number };
export type HarnessState = { assessed: Record<string, Assessed>; decisions: Record<string, Decision> };
export const CHOICES: readonly Choice[] = [APP.id, 'mine', 'merged'];

// The subagents marked reviewed (R10.2) and the files Claude made that a page opened or marked read
// (`file:<item id>|<path>`, made-files.ts), newest last: the oldest go past this many.
export const REVIEWED_MAX = 4000;
// The answer labels and answered plans kept, newest last: the oldest go past these.
// They label tool items of open or reopened sessions; a plan can be long.
export const ANSWERS_MAX = 2000;
export const PLANS_MAX = 100;

// Sets `rec[key]` as the newest entry and drops the oldest past `max` (key order is insertion order). The count is
// kept per record, so an insert costs no walk over its keys; a record not seen before is counted once.
const counts = new WeakMap<object, number>();
export function capRecord<T>(rec: Record<string, T>, key: string, value: T, max: number): void {
  let n = counts.get(rec) ?? Object.keys(rec).length;
  if (key in rec) { delete rec[key]; n--; }
  rec[key] = value;
  n++;
  for (const k in rec) {
    if (n <= max) break;
    delete rec[k];
    n--;
  }
  counts.set(rec, n);
}
const newest = <T>(rec: Record<string, T>, max: number): Record<string, T> => Object.fromEntries(Object.entries(rec).slice(-max));

// The closed chats whose entries stay, newest closed first: one reopened from the Open list comes back with its
// title, model, status, end times and rules. Older ones leave the open list and every per-session section.
export const CLOSED_KEPT = 500;
// The sections of state.json keyed by session id. Each has its own writer (docs/architecture.md, "State
// ownership"); this module moves their keys with an id and drops the keys of chats past CLOSED_KEPT.
export const PER_SESSION = ['written', 'status', 'models', 'ended', 'endedFailed', 'rules', 'peers'] as const;
// The sections whose key moves with a stored chat's new id here; `written` moves in writer.ts, `peers` in
// sessions.ts, their owners.
const MOVED = ['models', 'rules', 'status', 'ended', 'endedFailed'] as const;

// A stored chat's id changed: its entries in the sections above move to the new id.
export function moveEntries(state: State, from: string, to: string): void {
  for (const k of MOVED) {
    const rec = state[k] as Record<string, unknown>;
    if (from in rec) { rec[to] = rec[from]; delete rec[from]; }
  }
}

// Drops the closed chats past CLOSED_KEPT from the open list, and from every per-session section the entries of
// any id that is not open, not a draft, not one of the kept closed chats and not `live` (a new chat not stored
// yet). True when something went.
export function pruneClosed(state: State, live: (id: string) => boolean = () => false): boolean {
  let changed = false;
  const closed = state.open.filter((e) => e.closedAt !== null);
  if (closed.length > CLOSED_KEPT) {
    const kept = new Set(closed.sort((a, b) => (b.closedAt as number) - (a.closedAt as number)).slice(0, CLOSED_KEPT));
    state.open = state.open.filter((e) => e.closedAt === null || kept.has(e));
    changed = true;
  }
  const keep = new Set([...state.open.map((e) => e.id), ...state.drafts.map((d) => d.id)]);
  for (const k of PER_SESSION) {
    const rec = state[k] as Record<string, unknown>;
    for (const id in rec) {
      if (keep.has(id) || live(id)) continue;
      delete rec[id];
      changed = true;
    }
  }
  return changed;
}

export type State = {
  version: 1;
  open: OpenEntry[];
  drafts: DraftEntry[];
  layout: Layout;
  reviewed: string[];
  models: Record<string, { model: string; effort?: string | null }>;
  rules: Record<string, string[]>;
  answers: Record<string, string>;
  // The plan text each answered plan card showed, per ExitPlanMode tool use.
  plans: Record<string, string>;
  status: Record<string, { status: string; at: number }>;
  // When each session's last process ended (ms), so its background work then reads as stopped.
  ended: Record<string, number>;
  // That end was a process failure, so a tool left without a result reads as failed.
  endedFailed: Record<string, boolean>;
  // The open chats that took part in cross-session messaging (session.ts notePeer tells sessions.ts, the writer),
  // with when they first did: their process has only the forced idle end. Dropped when the chat closes.
  peers: Record<string, number>;
  // The peer chats whose process ran when the backend last handed over (an update or Restart Backend Now):
  // the next backend starts them again with no message, one at a time (sessions.ts start), then clears it.
  wake: string[];
  // `history`: the titles the writer gave, oldest first (at most 50), for the transcript's title items.
  // waiting: the writer's answer that the user waits on something running. writer.ts is the only writer.
  written: Record<string, { title?: string; now?: string; waiting?: boolean; at: number; history?: { title: string; at: number }[] }>;
  settings: Settings;
  harness: HarnessState;
  // The page's UI state, restored after a reload, a crash or a quit (ui-state.ts).
  ui: UiState;
};

export function defaultState(): State {
  return {
    version: 1,
    open: [],
    drafts: [],
    layout: { groups: [], others: [] },
    reviewed: [],
    models: {},
    rules: {},
    answers: {},
    plans: {},
    status: {},
    written: {},
    ended: {},
    endedFailed: {},
    peers: {},
    wake: [],
    settings: { writerModel: 'haiku', assessModel: 'sonnet' },
    harness: { assessed: {}, decisions: {} },
    ui: { sessions: {} },
  };
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
// The reviewed marks in an open-items build's `items` section ({lists: {key: {items: [{agent, closed}]}}, carried}).
function reviewedIn(items: Record<string, unknown>): string[] {
  const out = isStrArr(items.carried) ? [...items.carried] : [];
  for (const list of isObj(items.lists) ? Object.values(items.lists) : []) {
    for (const it of isObj(list) && Array.isArray(list.items) ? list.items : []) {
      if (isObj(it) && typeof it.agent === 'string' && isObj(it.closed)) out.push(it.agent);
    }
  }
  return out;
}
// A map section of state.json: each entry through `clean`, those it returns undefined for dropped.
function entries<T>(v: unknown, clean: (x: unknown) => T | undefined): Record<string, T> {
  const out: Record<string, T> = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) {
    const c = clean(x);
    if (c !== undefined) out[k] = c;
  }
  return out;
}

const isStr = (v: unknown): v is string => typeof v === 'string';
const isLine = (v: unknown): v is number => isNum(v) && v >= 1;
function listOf<T>(v: unknown, ok: (x: Record<string, unknown>) => boolean): T[] {
  return Array.isArray(v) ? v.filter((x) => isObj(x) && ok(x)) as T[] : [];
}
// A decision's choice for the app's own rule, stored as the predecessor's id (`synopia`) or today's, is the
// app's id; any other value as it is.
const ownChoice = (c: unknown): unknown => (typeof c === 'string' && OWN_SERVERS.includes(c) ? APP.id : c);
// The harness section, each entry checked: a finding or decision of the wrong shape, or of a project file, is dropped.
function harnessOf(raw: Record<string, unknown>): HarnessState {
  const decisions = entries(raw.decisions, (v) => (isObj(v) ? { ...v, choice: ownChoice(v.choice) } : v));
  const assessed = isObj(raw.assessed) && 'user' in raw.assessed ? { user: raw.assessed.user } : {};
  return {
    assessed: entries(assessed, (v) => !isObj(v) || !isStr(v.rules) || !isStr(v.file) || !isNum(v.at) ? undefined : {
      rules: v.rules, file: v.file, at: v.at,
      conflicts: listOf<Conflict>(v.conflicts, (c) => ['key', 'topic', 'ours', 'theirs', 'why', 'merged'].every((k) => isStr(c[k])) && isLine(c.line)),
      overlaps: listOf<Overlap>(v.overlaps, (o) => isStr(o.ours) && isStr(o.theirs) && isStr(o.both) && isLine(o.line)),
      effects: Array.isArray(v.effects) ? v.effects.filter(isStr) : [],
    }),
    decisions: entries(decisions, (v) => !isObj(v) || !CHOICES.includes(v.choice as Choice) || !isStr(v.ours) || !isStr(v.theirs) || v.scope !== 'user' || !isNum(v.at)
      || (v.choice === 'merged' && !(isStr(v.text) && v.text.trim())) ? undefined
      : { choice: v.choice as Choice, ...(v.choice === 'merged' ? { text: v.text as string } : {}), ours: v.ours, theirs: v.theirs, scope: v.scope, at: v.at }),
  };
}

// Fills every missing or malformed top-level field with its default, so a
// state file from an older or partial write still loads.
export function normalize(raw: unknown): State {
  const s = defaultState();
  if (!isObj(raw)) return s;
  if (Array.isArray(raw.open)) {
    s.open = raw.open.filter(
      (e): e is OpenEntry => isObj(e) && typeof e.id === 'string' && typeof e.cwd === 'string',
    ).map((e) => ({
      id: e.id,
      cwd: e.cwd,
      openedAt: typeof e.openedAt === 'number' ? e.openedAt : 0,
      closedAt: typeof e.closedAt === 'number' ? e.closedAt : null,
    }));
  }
  if (Array.isArray(raw.drafts)) {
    s.drafts = raw.drafts.filter((e): e is DraftEntry => isObj(e) && typeof e.id === 'string' && e.id.startsWith('new-')
      && typeof e.cwd === 'string' && typeof e.newFolderIn === 'string' && Boolean(e.cwd || e.newFolderIn))
      .map((e) => ({ id: e.id, cwd: e.cwd, newFolderIn: e.newFolderIn, openedAt: isNum(e.openedAt) ? e.openedAt : 0 }));
  }
  s.layout = cleanLayout(raw.layout);
  if (isStrArr(raw.reviewed)) s.reviewed = raw.reviewed.slice(-REVIEWED_MAX);
  // The open-items build (tried and reverted, 2026-11-27) kept the marks in `items`: `carried`, and the agent id of
  // each closed review item. They come back as reviewed marks once; `items` is not written again.
  if (isObj(raw.items)) s.reviewed = [...new Set([...s.reviewed, ...reviewedIn(raw.items)])].slice(-REVIEWED_MAX);
  // Each entry checked: a wrong-shaped one is dropped, not passed on.
  s.models = entries(raw.models, (v) => isObj(v) && typeof v.model === 'string'
    ? { model: v.model, ...(typeof v.effort === 'string' || v.effort === null ? { effort: v.effort } : {}) } : undefined);
  // A rule for one of Plumie's own tools stored under the predecessor's name (`mcp__synopia__…`) loads under
  // today's (own-tools.ts), so its "Always allow" still covers the tool.
  s.rules = entries(raw.rules, (v) => (isStrArr(v) ? [...new Set(v.map(currentRule))] : undefined));
  s.answers = newest(entries(raw.answers, (v) => (typeof v === 'string' ? v : undefined)), ANSWERS_MAX);
  s.plans = newest(entries(raw.plans, (v) => (typeof v === 'string' ? v : undefined)), PLANS_MAX);
  s.status = entries(raw.status, (v) => (isObj(v) && typeof v.status === 'string' && isNum(v.at) ? { status: v.status, at: v.at } : undefined));
  s.ended = entries(raw.ended, (v) => (isNum(v) ? v : undefined));
  s.endedFailed = entries(raw.endedFailed, (v) => (typeof v === 'boolean' ? v : undefined));
  s.peers = entries(raw.peers, (v) => (isNum(v) ? v : undefined));
  if (isStrArr(raw.wake)) s.wake = [...raw.wake];
  s.written = entries(raw.written, (v) => {
    if (!isObj(v) || !isNum(v.at)) return undefined;
    const w: State['written'][string] = { at: v.at };
    if (typeof v.title === 'string') w.title = v.title;
    if (typeof v.now === 'string') w.now = v.now;
    if (v.waiting === true) w.waiting = true;
    if (v.history !== undefined) {
      w.history = Array.isArray(v.history) ? v.history.filter((h): h is { title: string; at: number } => isObj(h) && typeof h.title === 'string' && isNum(h.at)) : [];
    }
    return w;
  });
  if (isObj(raw.harness)) s.harness = harnessOf(raw.harness);
  s.ui = normalizeUi(raw.ui);
  if (isObj(raw.settings)) {
    const st = raw.settings;
    if (typeof st.writerModel === 'string') s.settings.writerModel = st.writerModel;
    if (typeof st.assessModel === 'string' && st.assessModel) s.settings.assessModel = st.assessModel;
    if (typeof st.model === 'string' && st.model) s.settings.model = st.model;
  }
  return s;
}

export type Store = {
  state: State;
  path: string;
  changed: () => void;
  flush: () => void;
  close: () => void;
};

export function openStore(stateDir: string, opts: { log?: Log; minIntervalMs?: number } = {}): Store {
  const log = opts.log ?? nullLog;
  const minInterval = opts.minIntervalMs ?? 1000;
  mkdirSync(stateDir, { recursive: true });
  const path = join(stateDir, 'state.json');
  const tmp = join(stateDir, `state.json.tmp-${process.pid}`);

  let state = defaultState();
  let text: string | null = null;
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      // A read error (EACCES, EMFILE, EIO) says nothing about the file: the start fails and the file stays as it
      // is, for the next start (the shell restarts the backend once) to read.
      log('store.unreadable', { code: code ?? 'unknown' });
      throw new Error(`${APP.name} backend: state.json could not be read (${code ?? 'unknown'}): ${(e as Error).message}`);
    }
    log('store.new');
  }
  if (text !== null) {
    try {
      state = normalize(JSON.parse(text));
      log('store.loaded');
    } catch {
      // Not JSON, or not a state: keep it aside rather than overwrite it.
      const aside = `${path}.bad-${Date.now()}`;
      try { renameSync(path, aside); } catch { /* ignore */ }
      log('store.bad', { code: 'parse' });
    }
  }

  let timer: NodeJS.Timeout | null = null;
  let lastWrite = 0;
  let dirty = false;
  let failedWith: string | null = null; // the last write's error code, logged once until a write works

  function arm() {
    if (timer) return;
    const wait = Math.max(0, lastWrite + minInterval - Date.now());
    timer = setTimeout(write, wait);
  }

  // A failed write keeps the state dirty and tries again after the interval.
  function write() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!dirty) return;
    lastWrite = Date.now();
    try {
      // compact: indenting made the file larger, and each write costs its whole length
      writeFileSync(tmp, JSON.stringify(store.state) + '\n', { mode: 0o600 });
      chmodSync(tmp, 0o600); // the mode above is masked by the umask (docs/macOS.md#file-modes)
      renameSync(tmp, path);
      dirty = false;
      if (failedWith) log('store.writeOk');
      failedWith = null;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? 'unknown';
      if (code !== failedWith) log('store.writeFailed', { code });
      failedWith = code;
      try { unlinkSync(tmp); } catch { /* ignore */ }
      arm();
    }
  }

  const store: Store = {
    state,
    path,
    changed() {
      dirty = true;
      arm();
    },
    flush: write,
    // The last write, synchronous (a stop or a crash exit); no retry is left armed.
    close() {
      write();
      if (timer) { clearTimeout(timer); timer = null; }
    },
  };
  return store;
}

// "Mark reviewed" (R10.2): the marks in state.json `reviewed`, with a set to look them up.
export class ReviewedMarks {
  private store: Store;
  private set: Set<string>;

  constructor(store: Store) {
    this.store = store;
    this.set = new Set(store.state.reviewed);
  }

  has(agentId: string): boolean {
    return this.set.has(agentId);
  }

  // Stores the mark; false when it was there already. The oldest go past REVIEWED_MAX, in place: no copy of the list.
  mark(agentId: string): boolean {
    if (this.set.has(agentId)) return false;
    const list = this.store.state.reviewed;
    list.push(agentId);
    this.set.add(agentId);
    for (const gone of list.splice(0, Math.max(0, list.length - REVIEWED_MAX))) this.set.delete(gone);
    this.store.changed();
    return true;
  }
}
