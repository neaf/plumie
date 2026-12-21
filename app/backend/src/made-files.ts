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
//   folders.ts isProtected): it counts as there.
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

export class MadeFiles {
  private there = new Map<string, boolean>(); // abs -> there when last looked
  private asking = new Set<string>();
  private o: { home: string; isRead: (key: string) => boolean; markRead: (key: string) => boolean; changed: (sid: string) => void; exists?: Exists };

  constructor(o: { home: string; isRead: (key: string) => boolean; markRead: (key: string) => boolean; changed: (sid: string) => void; exists?: Exists }) {
    this.o = o;
  }

  // What the session frame carries: the created files still unread and there, and the files known to be gone.
  // A file not looked at yet counts as there, and is looked at now.
  files(sid: string, items: readonly Item[], cwd: string): Files {
    const made = madeOf(items), ready = new Set<string>(), gone = new Set<string>(), unknown: string[] = [];
    for (const m of made) {
      const there = this.there.get(m.abs);
      if (there === undefined) unknown.push(m.abs);
      if (there === false) gone.add(m.abs);
      else if (m.created && !this.o.isRead(m.key)) ready.add(m.abs);
    }
    if (unknown.length) this.look(sid, unknown, cwd);
    return { ready: [...ready], gone: [...gone] };
  }

  // The chat is shown: every file of it is looked at again.
  recheck(sid: string, items: readonly Item[], cwd: string): void {
    this.look(sid, [...new Set(madeOf(items).map((m) => m.abs))], cwd);
  }

  // `fileRead` for a file: each step that created it is read. False when nothing changed.
  read(items: readonly Item[], abs: string): boolean {
    let any = false;
    for (const m of madeOf(items)) if (m.created && m.abs === abs && this.o.markRead(m.key)) any = true;
    return any;
  }

  private look(sid: string, paths: string[], cwd: string): void {
    const todo = [...new Set(paths)].filter((p) => !this.asking.has(p));
    if (!todo.length) return;
    const guarded = !isProtected(cwd, this.o.home);
    let moved = false;
    void Promise.all(todo.map(async (p) => {
      this.asking.add(p);
      try {
        const there = guarded && isProtected(p, this.o.home) ? true : await (this.o.exists ?? exists)(p);
        if ((this.there.get(p) ?? true) !== there) moved = true; // one not looked at yet was shown as there
        this.there.set(p, there);
      } finally {
        this.asking.delete(p);
      }
    })).then(() => { if (moved) this.o.changed(sid); });
  }
}
