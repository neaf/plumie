// Recent events, for a client's diagnostic text (such as a "copy what happened" button): the last
// MAX_EVENTS things that went wrong or changed, oldest first, each with its time, the folder's name (never
// its path) and its data, plus the versions (this backend, the Claude Code the pinned SDK runs, macOS).
// Fed through main.ts: the `event` callback mcp.ts is given (a server's status changed, an action on it
// failed), and main.ts's own (a session signed out, Claude Code not found). The client words them: here are names, states and raw errors only, every raw error
// through mcp.ts scrub; never a message's text, a file's content or a secret. Answered as one `events`
// frame to the client that asked (router.ts).
import { basename } from 'node:path';
import { scrub, RAW_CAP } from './mcp.ts';
import type { McpEvent } from './mcp.ts';

export const MAX_EVENTS = 60;

export type Event =
  | { at: number; folder: string; kind: 'mcp'; name: string; status?: string; action?: string; fail?: string; raw: string | null }
  | { at: number; folder: string; kind: 'signedout'; raw: string | null }
  | { at: number; folder: string; kind: 'claude'; found: boolean };
export type About = { app: string; claude: string | null; os: string | null };

const raw = (s: string | null | undefined): string | null => (s ? scrub(s).slice(0, RAW_CAP) || null : null);
const folderOf = (cwd: string): string => (cwd ? basename(cwd) : '');

export class Events {
  private list: Event[] = [];
  private now: () => number;
  private about: () => About;

  constructor(o: { about: () => About; now?: () => number }) {
    this.about = o.about;
    this.now = o.now ?? Date.now;
  }

  private push(e: Event): void {
    this.list.push(e);
    if (this.list.length > MAX_EVENTS) this.list.splice(0, this.list.length - MAX_EVENTS);
  }

  mcp(e: McpEvent): void {
    this.push({ at: this.now(), folder: folderOf(e.cwd), kind: 'mcp', name: e.name, ...(e.status ? { status: e.status } : {}), ...(e.action ? { action: e.action, fail: e.kind } : {}), raw: raw(e.raw) });
  }

  signedOut(cwd: string, why: string | null | undefined): void {
    this.push({ at: this.now(), folder: folderOf(cwd), kind: 'signedout', raw: raw(why) });
  }

  // Claude Code not found (or found again): kept only when it changes
  claude(found: boolean): void {
    const last = [...this.list].reverse().find((e) => e.kind === 'claude');
    if ((last ? (last as { found: boolean }).found : true) !== found) this.push({ at: this.now(), folder: '', kind: 'claude', found });
  }

  frame(): object {
    return { t: 'events', ...this.about(), events: this.list.map((e) => ({ ...e })) };
  }
}
