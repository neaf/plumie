// The set of open sessions (FR-SES-02, FR-SES-07, FR-SES-08, FR-SES-18): the open list in state.json, new and past sessions,
// close, and the ids the page holds. A new session is a placeholder (`new-…`) until system/init
// gives its real id; a conversation_reset moves a session to a new id. Both swaps keep an alias, so
// a late `send` or `view` with an old id reaches the session, and `rekey` moves the whole record.
// One session's process, cards, bash mode and take-over are session.ts; the router reaches it through
// `get(id)`, which follows the aliases.
// The Open list comes from the SDK's listSessions(), searched whole with the page's matcher
// (app/web/js/fuzzy.js); opening a past session adds it to the open list, and it resumes on its first
// message. The folder list (R3.3) is the known folders (folders.ts); a session whose folder is gone
// continues in another folder as a fork (R3.11).
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { SDKSessionInfo, SlashCommand } from '@anthropic-ai/claude-agent-sdk';
import { realSdk } from './sdk.ts';
import type { Sdk } from './sdk.ts';
import { restored } from './status.ts';
import type { Running, StatusEntry, Timer } from './status.ts';
import { Session } from './session.ts';
import type { Harness } from './session.ts';
import { UUID } from './session-types.ts';
import type { SendResult, TerminalSource } from './session-types.ts';
import { IDLE_MS } from './idle.ts';
import type { IdleClass } from './idle.ts';
import type { PluginError } from './sdk.ts';
import type { Transcripts } from './transcripts.ts';
import type { Publisher } from './publisher.ts';
import type { Store, OpenEntry } from './store.ts';
import { Folders } from './folders.ts';
import { rank } from '../../web/js/fuzzy.js';
import { Layouts } from './layout.ts';
import { toolServer } from './agent-tools.ts';
import { WrittenText } from './writer.ts';
import { moveEntries, pruneClosed } from './store.ts';
import type { Host as ToolHost } from './agent-tools.ts';
import type { Log } from './log.ts';
import type { Terms } from './terms.ts';
import { nullLog } from './log.ts';
import { APP } from './identity.ts';
import { displayPath, isDir } from './paths.ts';
import { pruneUi, pruneUiTo, rekeyUi } from './ui-state.ts';

export const RECENT = 50;
// The Open list rows kept for openSession: the last few lists' worth, so a row clicked while a newer search
// answers still opens.
export const RECENT_KEPT = 4 * RECENT;
export type Recent = { id: string; title: string; cwd: string; lastModified: number; terminal?: number };
// The Open list's reply: the rows, and the totals its header and last line give (R3.2).
export type RecentPage = { rows: Recent[]; total: number; folders: number; matched: number };
// How a new session starts: in a new folder of its own made inside its `cwd` with its first message, and first under
// Not in a group (protocol.js newSession `newFolder`, `first`).
export type NewOptions = { newFolder?: boolean; first?: boolean };

export type SessionsOptions = {
  store: Store;
  transcripts: Transcripts;
  publisher: Publisher;
  log?: Log;
  sdk?: Sdk; // tests inject a fake query and listSessions; the default is the SDK
  home?: string;
  now?: () => number;
  timer?: Timer; // the status's stale timer, on the same clock as `now` (the scripted SDK moves both)
  idleMs?: number;
  defaultMode?: string | null; // a new chat's start mode (session.ts SessionDeps); identity.ts's without it
  // Which idle end applies to a session now (resources.ts), and one of its Bash calls started or ended (detached.ts).
  idleClass?: (sid: string) => IdleClass;
  onBash?: (sid: string) => void;
  // The writer: a session's turn ended, a stored session was opened, one closed, one's id changed.
  onTurnEnded?: (sid: string) => void;
  onOpened?: (sid: string) => void;
  onClosed?: (sid: string) => void;
  onRekeyed?: (from: string, to: string) => void;
  // The stored titles and Now lines (the writer's, main.ts); one over the same store without it.
  written?: WrittenText;
  // A card waiting on you appeared or ended (ours, or one another process asks): the Now line follows.
  onWaiting?: (sid: string) => void;
  // A running process pushed a new command list (commands_changed).
  onCommands?: (sid: string, commands: SlashCommand[]) => void;
  // A session's model sign-in expired, or works again (main.ts records it, events.ts).
  onSignedOut?: (sid: string, cwd: string, signedOut: boolean) => void;
  // The terminals that hold sessions (cli-terminals.ts); none without it.
  terminals?: TerminalSource;
  terms?: Terms; // the terminals of the `!` runs (terms.ts)
  folders?: Folders; // the disk side of the folder list (tests count its reads); else the real one
  // Folders taken as there without a stat: the scripted SDK's made-up home (dev and checks only).
  pretendFolder?: (abs: string) => boolean;
  // The bundled harness for each process start (session.ts SessionDeps); none without --harness.
  harness?: (cwd: string) => Harness;
  // The gap between two peer chats started again after a handover (start, WAKE_GAP_MS); tests shorten it.
  wakeGapMs?: number;
};

// After a handover the peer chats that ran start again one at a time, this far apart, so the starts (about 300 MB
// and the SessionStart hooks each) don't land together (Plumie decision 54).
export const WAKE_GAP_MS = 5000;
// How long wake_session waits for the woken process's pid file to give its name (cli-terminals.ts nameOf).
export const NAME_WAIT_MS = 20_000;

const gone: SendResult = { ok: false, error: "That session isn't open any more." };

export class Sessions {
  private store: Store;
  private transcripts: Transcripts;
  private publisher: Publisher;
  private log: Log;
  private opts: SessionsOptions;
  private home: string;
  private now: () => number;
  private live = new Map<string, Session>();
  private aliases = new Map<string, string>();
  // the rows of the last Open lists, for openSession's folder: at most RECENT_KEPT, and a row opened leaves
  private recent = new Map<string, Recent>();
  private idWaits = new Map<string, ((id: string) => void)[]>(); // a new session's id, awaited by start_session
  private written: WrittenText;
  private pluginToasted = false; // the bundled plugin's load errors are toasted once per daemon (FR-HAR-02)
  private stopped = false; // stop ran: no more wakes after a handover
  // The sidebar's layout (layout.ts): the open list gives it its ids.
  readonly layout: Layouts;
  readonly folders: Folders;

  constructor(opts: SessionsOptions) {
    this.opts = opts;
    this.store = opts.store;
    this.transcripts = opts.transcripts;
    this.publisher = opts.publisher;
    this.log = opts.log ?? nullLog;
    this.home = opts.home ?? os.homedir();
    this.now = opts.now ?? Date.now;
    this.written = opts.written ?? new WrittenText(opts.store);
    this.folders = opts.folders ?? new Folders(this.home, undefined, opts.pretendFolder);
    this.layout = new Layouts({ store: this.store, entries: () => this.layoutEntries(), publish: (l) => this.publisher.layout(l) });
  }

  // Opens every session of the open list that isn't closed. None has a process yet. The page's UI
  // state of any other session (closed while state.json was edited, a new session that never got its
  // id) goes, with its draft images.
  start(): void {
    this.opts.terminals?.onChange(() => this.terminalsChanged());
    for (const e of this.store.state.open) {
      if (e.closedAt !== null || this.live.has(e.id)) continue;
      this.add(e.id, e.cwd, false, restored(this.store.state.status[e.id]));
    }
    // the new sessions given a folder before their first message: open again as they were (Plumie decision 57)
    for (const d of this.store.state.drafts) {
      if (this.live.has(d.id)) continue;
      const s = this.add(d.id, d.cwd, true, null);
      s.newFolderIn = d.cwd ? '' : d.newFolderIn;
    }
    pruneUiTo(this.store, (sid) => this.live.has(sid));
    // the closed chats past the kept ones, and what a new chat that never got its id left (its seeded title)
    if (pruneClosed(this.store.state, (sid) => this.live.has(sid))) this.store.changed();
    this.layout.sync();
    // the peer chats that ran when the last backend handed over start again, with no message (Plumie decision 54)
    const wake = this.store.state.wake.filter((sid) => this.live.has(sid));
    if (this.store.state.wake.length) { this.store.state.wake = []; this.store.changed(); }
    this.wakeInTurn(wake);
  }

  // One now, the next WAKE_GAP_MS later; a chat closed or busy by then is fine as it is.
  private wakeInTurn(sids: string[]): void {
    const [sid, ...rest] = sids;
    if (!sid || this.stopped) return;
    const s = this.live.get(sid);
    if (s && !s.hasProcess) {
      const r = s.wake();
      this.log('sessions.rewake', { sid, ok: r.ok });
    }
    if (!rest.length) return;
    const t = setTimeout(() => this.wakeInTurn(rest), this.opts.wakeGapMs ?? WAKE_GAP_MS);
    t.unref?.();
  }

  // Wake (the chat's menu, wake_session): its process starts with no message, so other sessions reach it (session.ts wake).
  wake(sid: string): SendResult {
    const s = this.get(sid);
    if (!s) return gone;
    const r = s.wake();
    this.log('sessions.wake', { sid: s.id, ok: r.ok });
    return r;
  }

  // The name other sessions list it by (ListAgents): its process's pid file `name` once the CLI wrote it (within
  // `ms`), else its title here.
  private async peerName(s: Session, ms: number): Promise<string> {
    const title = () => this.publisher.meta(s.id)?.title || 'New session';
    const terminals = this.opts.terminals; // called as a method: nameOf reads its own fields
    if (!terminals?.nameOf) return title();
    for (let waited = 0; ; waited += 500) {
      const pid = s.pid;
      const name = pid ? terminals.nameOf(s.id, pid) : null;
      if (name) return name;
      if (waited >= ms || s.reach !== 'awake') return title();
      await new Promise((r) => { const t = setTimeout(r, 500); t.unref?.(); });
    }
  }

  // The current id for an id the page may still hold.
  resolve(id: string): string {
    let cur = id;
    for (let i = 0; i < 16 && this.aliases.has(cur); i++) cur = this.aliases.get(cur) as string;
    return cur;
  }

  // The open session an id names, through its aliases.
  get(id: string): Session | undefined {
    return this.live.get(this.resolve(id));
  }

  // The ids a stored layout may hold: the open list and the new sessions not stored yet, so a
  // placeholder dragged into a group keeps its place until init renames it there.
  private layoutEntries(): OpenEntry[] {
    // a new chat not stored yet is the newest (layout.ts startOf)
    const placeholders = [...this.live.values()].filter((s) => s.placeholder)
      .map((s) => ({ id: s.id, cwd: s.cwd, openedAt: Number.MAX_SAFE_INTEGER, closedAt: null }));
    return [...this.store.state.open, ...placeholders];
  }

  // Each open session's process pid (resources.ts: the root of its tree), null with none.
  pids(): { sid: string; pid: number | null }[] {
    return [...this.live.values()].map((s) => ({ sid: s.id, pid: s.pid }));
  }

  // The Claude Code whose tree holds a session's background work (leftovers.ts), null with none known.
  workRoot(sid: string): number | null {
    return this.get(sid)?.workRoot ?? null;
  }

  // The idle class changed for some (the view moved, memory pressure began or ended): each armed idle end counts again.
  idleChanged(): void {
    for (const s of this.live.values()) s.idleChanged();
  }

  // The sessions with a running turn, for the quit check.
  running(): string[] {
    return [...this.live.values()].filter((s) => s.working).map((s) => s.id);
  }

  // The sessions whose process owes a turn it hasn't started (a background subagent's report, status.ts settling):
  // the idle exit and the update restart wait for them too (main.ts busy). Not in the quit check's words: it
  // lasts a second or so, and while background work still runs the check names that work already.
  settling(): string[] {
    return [...this.live.values()].filter((s) => !s.working && s.settling).map((s) => s.id);
  }

  // For the shell's quit check: the sessions with a running turn and the background work
  // (subagents, shells, monitors) that lives in a running process.
  quitCheck(): { running: string[]; background: { sid: string; kind: string }[] } {
    const background: { sid: string; kind: string }[] = [];
    for (const s of this.live.values()) {
      if (!s.hasProcess) continue;
      for (const kind of this.transcripts.facts(s.id)?.runningWork ?? []) background.push({ sid: s.id, kind });
    }
    return { running: this.running(), background };
  }

  // An empty session in `cwd` (absolute, or `~`-relative). It isn't stored until system/init gives its id.
  // `title`: its first title (a session that start_session started, R3.15), stored as written text
  // the writer replaces after a turn; never a custom-title record.
  // `newFolder`: `cwd` is the folder its own new folder is made in, with its first message (folders.ts makeDated);
  // until then it has no folder. `cwd` '': no folder at all until chooseFolder. `first`: it goes first under Not in
  // a group, else last.
  newSession(cwd: string, title = '', o: NewOptions = {}): string {
    const id = `new-${randomUUID()}`;
    if (title) this.written.seed(id, title, this.now());
    const s = this.add(id, o.newFolder || !cwd ? '' : this.expand(cwd), true, null);
    if (o.newFolder) s.newFolderIn = this.expand(cwd);
    this.layout.sync(); // last under Not in a group
    if (o.first) this.layout.first(id);
    this.log('sessions.new', { sid: id, newFolder: Boolean(o.newFolder) });
    return id;
  }

  // A new session before its first message: the folder it will work in, which must be there, or with `newFolder`
  // the folder its own new folder will be made in. From then on it is kept (state.json `drafts`): open again after a
  // restart, until its first message or its close (Plumie decision 57).
  async chooseFolder(sid: string, folder: string, newFolder = false): Promise<SendResult> {
    const s = this.get(sid);
    if (!s) return gone;
    let res: SendResult;
    if (newFolder) {
      const abs = this.folders.expand(folder);
      res = abs ? s.chooseFolder(abs, true) : { ok: false, error: 'Type a folder that starts with ~ or /.' };
    } else {
      const r = await this.folders.ready(folder, false);
      if ('error' in r) return { ok: false, error: r.error };
      res = this.get(sid) === s ? s.chooseFolder(r.abs) : gone;
    }
    if (res.ok) this.keepDraft(s);
    return res;
  }

  // A placeholder with its folder, in state.json `drafts` (store.ts DraftEntry); `dropDraft` takes it out.
  private keepDraft(s: Session): void {
    const st = this.store.state, had = st.drafts.find((d) => d.id === s.id);
    const e = { id: s.id, cwd: s.cwd, newFolderIn: s.cwd ? '' : s.newFolderIn, openedAt: had?.openedAt ?? this.now() };
    st.drafts = [...st.drafts.filter((d) => d.id !== s.id), e];
    this.store.changed();
  }
  private dropDraft(id: string): void {
    const st = this.store.state;
    if (!st.drafts.some((d) => d.id === id)) return;
    st.drafts = st.drafts.filter((d) => d.id !== id);
    this.store.changed();
  }

  rename(sid: string, title: string): Promise<SendResult> {
    const s = this.get(sid);
    return s ? s.rename(title) : Promise.resolve(gone);
  }

  // A new session in a folder the page names (R3.3): made first with `create` (mkdir -p, folders.ts), and
  // refused when it isn't there. With `newFolder` it is the folder the session's own new folder will be made in.
  // With no folder ('') it has none until chooseFolder gives it one, and refuses to start before (Plumie decision 46).
  async newSessionIn(folder: string, create = false, o: NewOptions = {}): Promise<SendResult> {
    if (!folder && !o.newFolder) return { ok: true, sid: this.newSession('', '', o) };
    if (o.newFolder) {
      const abs = this.folders.expand(folder);
      return abs ? { ok: true, sid: this.newSession(abs, '', o) } : { ok: false, error: 'Type a folder that starts with ~ or /.' };
    }
    const r = await this.folders.ready(folder, create);
    if ('error' in r) return { ok: false, error: r.error };
    if (create) this.log('folders.created', {});
    return { ok: true, sid: this.newSession(r.abs, '', o) };
  }

  // The Open list: past sessions from listSessions(), without the open ones. No filter: the newest
  // RECENT. A filter: every past session ranked by the matcher on "title folder", a tie to the one with
  // more of the match in its title, then the newer; at most RECENT. With the totals (R3.2). A session
  // without a folder can't resume, so it isn't listed.
  // `idPrefix` (Plumie decision 40): a session id, or its first 8 characters and more, instead of the filter: the
  // past sessions whose id starts with it, newest first. The page parses it (past-chats.js idQuery) and finds the
  // open ones itself.
  async searchRecent(filter = '', idPrefix = ''): Promise<RecentPage> {
    const all = await (this.opts.sdk ?? realSdk).listSessions();
    const past: Recent[] = [];
    const folders = new Set<string>();
    for (const s of [...all].sort((x, y) => y.lastModified - x.lastModified)) {
      // Only an id that is open itself: after a /clear the old id is an alias of the new one, but
      // its conversation is a past session of its own (R3.2).
      if (!s.cwd || this.live.has(s.sessionId)) continue;
      // A session Plumie closed keeps the title Claude wrote for it, so the
      // Open list names it as the sidebar did.
      const written = this.store.state.written[s.sessionId]?.title;
      const title = (!s.customTitle?.trim() && written?.trim()) || titleOf(s);
      past.push({ id: s.sessionId, title, cwd: s.cwd, lastModified: s.lastModified });
      folders.add(s.cwd);
    }
    const prefix = idPrefix.trim().toLowerCase();
    const hits = prefix.length >= 8 ? past.filter((r) => r.id.toLowerCase().startsWith(prefix)).map((row) => ({ row }))
      : rank(past, filter, (r) => `${r.title} ${this.tilde(r.cwd)}`, (r) => [...r.title].length);
    const out = hits.slice(0, RECENT).map((h) => {
      const term = this.opts.terminals?.holder(h.row.id);
      return { ...h.row, ...(term ? { terminal: term.pid } : {}) };
    });
    for (const r of out) { this.recent.delete(r.id); this.recent.set(r.id, r); } // newest last
    for (const id of this.recent.keys()) {
      if (this.recent.size <= RECENT_KEPT) break;
      this.recent.delete(id);
    }
    return { rows: out.map((r) => ({ ...r, cwd: this.tilde(r.cwd) })), total: past.length, folders: folders.size, matched: hits.length };
  }

  async listRecent(filter = ''): Promise<Recent[]> {
    return (await this.searchRecent(filter)).rows;
  }

  // R3.11: a session whose folder is gone goes on in another folder, as a fork with a new id; the old id
  // stays a past session. The folder is made first with `create`.
  // `newFolder`: it continues in a new folder of its own made inside `folder` now (folders.ts makeDated).
  // A chat whose folder is still there moves (Change folder, `/cd`, Plumie decision 61: Session.moveTo), refused
  // before any folder is made.
  async continueSession(sid: string, folder: string, create = false, newFolder = false): Promise<SendResult> {
    const s = this.get(sid);
    if (!s) return gone;
    const moving = !s.checkFolder();
    const refused = moving ? s.moveRefusal() : '';
    if (refused) return { ok: false, error: refused };
    const parent = newFolder ? this.folders.expand(folder) : null;
    const r = newFolder ? (parent ? this.folders.makeDated(parent, this.now()) : { error: 'Type a folder that starts with ~ or /.' }) : await this.folders.ready(folder, create);
    if ('error' in r) return { ok: false, error: r.error };
    if (this.get(sid) !== s) return gone; // closed meanwhile
    const res = moving ? s.moveTo(r.abs) : s.continueIn(r.abs);
    this.log('sessions.continue', { sid: s.id, ok: res.ok, created: create, moving });
    return res;
  }

  // Adds a past session to the open list (or reopens a closed one, which keeps its place in the
  // layout). Its transcript shows at once; it resumes on its first message.
  async openSession(id: string): Promise<SendResult> {
    if (this.live.has(id)) return { ok: true, sid: id };
    if (!UUID.test(id)) return { ok: false, error: "That isn't a session id." };
    if (!this.recent.has(id)) await this.listRecent();
    const r = this.recent.get(id);
    if (!r) return { ok: false, error: 'That session is no longer in the Open list.' };
    if (this.live.has(id)) return { ok: true, sid: id };
    this.recent.delete(id); // open now: no Open list row
    // The id names this conversation again, not the one a reset moved it to: page messages with it
    // reach it, and older ids that led through it keep leading where they did.
    if (this.aliases.has(id)) {
      const to = this.resolve(id);
      for (const [k, v] of this.aliases) if (v === id) this.aliases.set(k, to);
      this.aliases.delete(id);
    }
    const st = this.store.state;
    const e = st.open.find((x) => x.id === id);
    if (e) { // reopened: the most recently opened again, for the new-session folder (R3.3)
      e.closedAt = null;
      e.cwd = r.cwd;
      e.openedAt = this.now();
    } else {
      st.open.push({ id, cwd: r.cwd, openedAt: this.now(), closedAt: null });
    }
    this.store.changed();
    const s = this.add(id, r.cwd, false, restored(st.status[id]) ?? { status: 'idle', at: r.lastModified });
    s.checkFolder(); // the row you chose: gone or not (R3.11)
    this.layout.sync(); // a reopened one is back in its place
    this.log('sessions.open', { sid: id, reopened: Boolean(e) });
    return { ok: true, sid: id };
  }

  // Close (R3.6): marks it closed and ends its process now, background work included (the page
  // asked first when something ran). It stays in its layout group, hidden; the Open list lists it
  // again, and reopening it puts it back there. A placeholder is simply dropped.
  close(sid: string): SendResult {
    const id = this.resolve(sid);
    const s = this.live.get(id);
    if (!s) return gone;
    const running = s.close();
    this.live.delete(id);
    if (s.placeholder) { this.written.drop(id); this.dropDraft(id); } // a chat given a folder and no message: nothing of it stays
    if (id in this.store.state.peers) { delete this.store.state.peers[id]; this.store.changed(); } // closed: no longer a peer chat
    const e = this.store.state.open.find((x) => x.id === id);
    if (e) {
      e.closedAt = this.now();
      this.store.changed();
    }
    if (pruneClosed(this.store.state, (x) => this.live.has(x))) this.store.changed(); // past the kept closed chats
    for (const k of [...this.aliases.keys()]) if (this.resolve(k) === id) this.aliases.delete(k); // its old ids
    for (const w of this.idWaits.get(id) ?? []) w(id); // a start_session waiting for its id: it won't come
    this.idWaits.delete(id);
    this.opts.onClosed?.(id);
    pruneUi(this.store, id); // its scroll, draft and the rest of the page's state for it
    this.layout.sync(); // a placeholder's id goes; a stored one keeps its place, hidden
    this.transcripts.close(id); // the pages get `removed` (publisher.ts)
    this.log('sessions.close', { sid: id, running });
    return { ok: true, sid: id };
  }

  // Quit: every process ends now. A handover (an update, Restart Backend Now) first keeps the peer chats whose
  // process runs, for the next backend to start again (start); any other stop (Stop All Work, the idle exit, a
  // quit) starts nothing again.
  stop(handover = false): void {
    this.stopped = true;
    this.store.state.wake = handover ? [...this.live.values()].filter((s) => s.isPeer && s.hasProcess && !s.placeholder).map((s) => s.id) : [];
    this.store.changed();
    for (const s of this.live.values()) s.stop();
    this.store.flush();
  }

  // From the transcripts: what runs by the transcript changed, and an assistant record landed.
  runningChanged(sid: string, r: Running): void {
    this.live.get(sid)?.runningChanged(r);
  }

  landed(sid: string, messageId: string, types: string[]): void {
    this.live.get(sid)?.landed(messageId, types);
  }

  // ---------- Plumie's tools for agents (agent-tools.ts) ----------

  // What the tools reach: the calling session, a new session with its first message, its place
  // under the caller (layout.ts), the pages, and the new session's id once its init gives it.
  readonly toolHost: ToolHost = {
    caller: (id) => {
      const s = this.get(id);
      if (!s || s.placeholder || !s.hasProcess) return null;
      return { id: s.id, cwd: s.cwd, title: this.publisher.meta(s.id)?.title || 'New session', gone: () => s.checkFolder() };
    },
    newSession: (cwd, prompt, title) => {
      const id = this.newSession(cwd, title);
      const r = this.live.get(id)?.send(prompt) ?? gone;
      if (!r.ok) { this.close(id); return r; }
      this.log('tools.startSession', { sid: id });
      return { ok: true, sid: id };
    },
    wake: async (sid) => {
      const id = this.resolve(sid);
      const s = this.live.get(id);
      if (!s || s.placeholder) {
        const closed = this.store.state.open.some((e) => e.id === id && e.closedAt !== null);
        return { ok: false, error: closed ? `That chat is closed in ${APP.name}: open it from Past chats first.` : `${APP.name} has no open chat with session id ${sid}.` };
      }
      const already = s.hasProcess;
      const r = this.wake(id);
      if (!r.ok) return r;
      return { ok: true, sid: s.id, name: await this.peerName(s, NAME_WAIT_MS), already };
    },
    placeUnder: (sid, caller, group) => this.layout.placeUnder(this.resolve(sid), this.resolve(caller), group),
    started: (sid, caller) => this.publisher.started(this.resolve(sid), this.resolve(caller)),
    idOf: (sid, ms) => {
      if (this.resolve(sid) !== sid) return Promise.resolve(this.resolve(sid));
      return new Promise((done) => {
        const t = setTimeout(() => finish(), ms);
        t.unref?.();
        const finish = () => {
          clearTimeout(t);
          // a wait that ends by its time leaves the list; the last one takes the id's entry with it
          const left = (this.idWaits.get(sid) ?? []).filter((w) => w !== finish);
          if (left.length) this.idWaits.set(sid, left);
          else this.idWaits.delete(sid);
          done(this.resolve(sid));
        };
        this.idWaits.set(sid, [...(this.idWaits.get(sid) ?? []), finish]);
      });
    },
    tilde: (p) => this.tilde(p),
  };

  // ---------- the set ----------

  private terminalsChanged(): void {
    const reg = this.opts.terminals;
    if (!reg) return;
    for (const s of [...this.live.values()]) s.terminalChanged(reg.holder(s.id));
  }

  private add(id: string, cwd: string, placeholder: boolean, init: StatusEntry | null): Session {
    const s = new Session(id, cwd, placeholder, init, {
      store: this.store, transcripts: this.transcripts, publisher: this.publisher, log: this.log, sdk: this.opts.sdk ?? realSdk, terminals: this.opts.terminals ?? null,
      now: this.now, timer: this.opts.timer, idleMs: this.opts.idleMs ?? IDLE_MS, defaultMode: this.opts.defaultMode, idleClass: this.opts.idleClass, onBash: this.opts.onBash, tilde: (p) => this.tilde(p),
      isDir: (p) => Boolean(this.opts.pretendFolder?.(p)) || isDir(p),
      newFolder: (parent) => this.folders.makeDated(parent, this.now()),
      onTurnEnded: this.opts.onTurnEnded, onWaiting: this.opts.onWaiting, onCommands: this.opts.onCommands,
      onSignedOut: (x, on) => this.opts.onSignedOut?.(x.id, x.cwd, on),
      rekey: (x, newId, why) => this.rekey(x, newId, why),
      onPeer: (x) => this.notePeer(x),
      seedTitle: (sid, title) => this.written.seed(sid, title, this.now()),
      tools: (caller) => toolServer(this.toolHost, caller),
      terms: this.opts.terms,
      harness: this.opts.harness,
      onPluginErrors: (errors) => this.pluginErrors(errors),
    });
    this.live.set(id, s);
    s.open();
    if (!placeholder) this.opts.onOpened?.(id);
    return s;
  }

  // The first time a process says the bundled plugin didn't load whole: one toast to every page.
  private pluginErrors(errors: PluginError[]): void {
    if (this.pluginToasted || !errors.length) return;
    this.pluginToasted = true;
    this.publisher.toast(`The bundled harness didn't load: ${errors[0].message}`);
  }

  // The session's id changed: the whole record moves (the session, its view, its UI state, and its
  // entries in the open list, layout, models, rules, status and end times); a reset also drops the
  // written title and Now line. An id another open session holds is refused, logged and toasted:
  // the CLI writes to that id now, so the transcript shown is no longer this session's.
  private rekey(s: Session, newId: string, why: 'init' | 'reset' | 'moved'): void {
    const old = s.id;
    if (newId === old) return; // a reset to its own id: nothing moves
    if (this.live.has(newId)) {
      this.log('sessions.swapRefused', { from: old, to: newId, why });
      this.publisher.toast(`Claude moved a session to an id another open session has (${newId.slice(0, 8)}). Close one of them and open it again.`);
      return;
    }
    const st = this.store.state;
    const wasNew = s.placeholder;
    if (wasNew) {
      st.drafts = st.drafts.filter((d) => d.id !== old);
      st.open.push({ id: newId, cwd: s.cwd, openedAt: this.now(), closedAt: null });
      this.written.move(old, newId); // its first title
    } else {
      for (const e of st.open) if (e.id === old) { e.id = newId; e.cwd = s.cwd; } // a fork into another folder moves it
      moveEntries(st, old, newId);
      if (why === 'reset') this.written.drop(old);
      else this.written.move(old, newId);
    }
    // a peer chat stays one under its new id; a new chat's peer mark is stored now that it has one
    if (s.isPeer || old in st.peers) { st.peers[newId] = st.peers[old] ?? this.now(); delete st.peers[old]; }
    s.rekeyTo(newId); // its own fields under the new id: the model a new chat chose, its status
    this.opts.onRekeyed?.(old, newId);
    this.aliases.set(old, newId);
    this.live.delete(old);
    this.live.set(newId, s);
    this.layout.rename(old, newId); // before the `session` frame with `replaces`, which carries it
    rekeyUi(this.store, old, newId); // the page's state for it moves too
    this.store.changed();
    this.transcripts.rekey(old, newId, why === 'reset'); // the reading starts again; the pages follow (publisher.ts)
    this.log('sessions.swap', { from: old, to: newId, why });
    const waits = this.idWaits.get(old);
    this.idWaits.delete(old);
    for (const w of waits ?? []) w(newId);
  }

  // It became a peer chat (session.ts notePeer): kept in state.json `peers` once it has its id (rekey stores a new
  // chat's then).
  private notePeer(s: Session): void {
    const st = this.store.state;
    if (s.placeholder || st.peers[s.id] !== undefined) return;
    st.peers[s.id] = this.now();
    this.store.changed();
  }

  private expand(p: string): string {
    if (p === '~') return this.home;
    if (p.startsWith('~/')) return path.join(this.home, p.slice(2));
    return path.resolve(p);
  }

  private tilde(p: string): string {
    return displayPath(p, this.home);
  }
}

// The Open list's title: the custom title, else the summary, else the first prompt.
export function titleOf(s: SDKSessionInfo): string {
  const t = [s.customTitle, s.summary, s.firstPrompt].find((x) => typeof x === 'string' && x.trim()) ?? '';
  return t.trim().split('\n')[0].slice(0, 120) || 'Untitled session';
}
