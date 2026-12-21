// The files Claude made in a session: which files the main conversation's steps created or changed (each Edit's or
// Write's `patch`, a Bash command's `patches`), whether each is still where Claude left it, and which created ones no
// page has opened yet. The one owner of that answer: the `session` frame's `files {ready, gone}` and the state's
// `ready` count (status.ts; the Dock badge counts it when the backend runs with --badge …,ready) come from here. A
// page may use them or not.
//
// - Ready: every file a step created, until a page sends `fileRead` for it. The mark is kept per creating step and
//   file (`file:<item id>|<path>`) with the subagents' reviewed marks (store.ts ReviewedMarks), so a file Claude makes
//   again later is unread again. A file that's gone isn't ready.
// - Gone: a stat each, never a read. Checked when a file first shows up and again each time a page views the session
//   (router.ts `view`), so a file put back is there again; nothing looks for where a moved file went. A file inside a
//   folder macOS protects is never stat'ed unless the session works there (a stat there can bring a privacy prompt,
//   docs/macOS.md#quirk-reading-a-protected-folder-asks-the-user): it counts as there. A check that fails counts
//   as there too.
//
// What is kept is per session and goes when it closes (main.ts). The list of a session's files is built again only
// when its transcript changed (the reducer's revision), not for every frame.
import fs from 'node:fs';
import { isProtected } from './folders.ts';
import type { Item } from './transcript-types.ts';

export const READ_PREFIX = 'file:';
export type Made = { key: string; abs: string; created: boolean };
export type Files = { ready: string[]; gone: string[] };
export type Exists = (abs: string) => Promise<boolean>;

const exists: Exists = (abs) => fs.promises.stat(abs).then(() => true, () => false);

// The files a chat's steps made or changed, in transcript order, each with the step that did it.
export function madeOf(items: readonly Item[]): Made[] {
  const out: Made[] = [];
  for (const it of items) {
    if (it.k !== 'tool') continue;
    for (const p of it.patches ?? (it.patch ? [it.patch] : [])) {
      if (p && typeof p.abs === 'string' && p.abs.startsWith('/')) out.push({ key: `${READ_PREFIX}${it.id}|${p.abs}`, abs: p.abs, created: p.created === true });
    }
  }
  return out;
}

// One session's: each file there or not when last looked, the looks on their way, and its list as of a revision.
type Chat = { sid: string; there: Map<string, boolean>; asking: Set<string>; list?: { items: readonly Item[]; rev: number; made: Made[] } };

export class MadeFiles {
  private chats = new Map<string, Chat>();
  private o: { home: string; isRead: (key: string) => boolean; markRead: (key: string) => boolean; changed: (sid: string) => void; exists?: Exists };

  constructor(o: { home: string; isRead: (key: string) => boolean; markRead: (key: string) => boolean; changed: (sid: string) => void; exists?: Exists }) {
    this.o = o;
  }

  // What the session frame carries: the created files still unread and there, and the files known to be gone.
  // A file not looked at yet counts as there, and is looked at now. `rev`: the transcript's revision; the same
  // items at the same revision reuse the list.
  files(sid: string, items: readonly Item[], cwd: string, rev?: number): Files {
    const chat = this.chat(sid);
    const made = this.listOf(chat, items, rev), ready = new Set<string>(), gone = new Set<string>(), unknown: string[] = [];
    for (const m of made) {
      const there = chat.there.get(m.abs);
      if (there === undefined) unknown.push(m.abs);
      if (there === false) gone.add(m.abs);
      else if (m.created && !this.o.isRead(m.key)) ready.add(m.abs);
    }
    if (unknown.length) this.look(chat, unknown, cwd);
    return { ready: [...ready], gone: [...gone] };
  }

  // The chat is shown: every file of it is looked at again.
  recheck(sid: string, items: readonly Item[], cwd: string): void {
    this.look(this.chat(sid), [...new Set(madeOf(items).map((m) => m.abs))], cwd);
  }

  // `fileRead` for a file: each step that created it is read. False when nothing changed.
  read(items: readonly Item[], abs: string): boolean {
    let any = false;
    for (const m of madeOf(items)) if (m.created && m.abs === abs && this.o.markRead(m.key)) any = true;
    return any;
  }

  // The chat closed: what was kept for it goes; a look still on its way tells no one.
  forget(sid: string): void { this.chats.delete(sid); }

  // The chat's id changed: what was kept moves with it.
  rekey(from: string, to: string): void {
    const c = this.chats.get(from);
    this.chats.delete(from);
    if (c && !this.chats.has(to)) this.chats.set(to, Object.assign(c, { sid: to }));
  }

  // How many chats have files kept (the map's size, for tests).
  get size(): number { return this.chats.size; }

  private chat(sid: string): Chat {
    let c = this.chats.get(sid);
    if (!c) this.chats.set(sid, (c = { sid, there: new Map(), asking: new Set() }));
    return c;
  }

  private listOf(chat: Chat, items: readonly Item[], rev?: number): Made[] {
    const l = chat.list;
    if (rev !== undefined && l && l.items === items && l.rev === rev) return l.made;
    const made = madeOf(items);
    chat.list = rev === undefined ? undefined : { items, rev, made };
    return made;
  }

  private look(chat: Chat, paths: string[], cwd: string): void {
    const todo = [...new Set(paths)].filter((p) => !chat.asking.has(p));
    if (!todo.length) return;
    const guarded = !isProtected(cwd, this.o.home);
    let moved = false;
    void Promise.all(todo.map(async (p) => {
      chat.asking.add(p);
      try {
        let there = true;
        if (!guarded || !isProtected(p, this.o.home)) {
          try {
            there = await (this.o.exists ?? exists)(p);
          } catch { /* the check failed: it counts as there */ }
        }
        if ((chat.there.get(p) ?? true) !== there) moved = true; // one not looked at yet was shown as there
        chat.there.set(p, there);
      } finally {
        chat.asking.delete(p);
      }
    })).then(() => { if (moved && this.chats.get(chat.sid) === chat) this.o.changed(chat.sid); });
  }
}
