// Plumie's tools for agents (R3.15, FR-SES-20): the server that runs them. Every session Plumie
// runs gets a fresh in-process MCP server named after the identity's `mcpServer` for its process
// (sdk.ts `toolServer`, through session.ts startOptions); the writer's call and the menu probe get none.
// The model and the transcript see a tool as `mcp__plumie__<name>` (docs/Agent SDK.md, "Plumie's tools
// for agents"). A tool is one entry of TOOLS:
//   name, description, input  what the model reads (input is a zod shape)
//   run(input, caller, host)  what it does, for the session that called it
// Its card and step words, and its result texts, are in own-tools.ts (WORDS), which the transcript and
// the card read without this module and its SDK adapter.
// To add a tool: give it WORDS in own-tools.ts, write its Tool here, add it to TOOLS, and give `Host` what
// it needs from Sessions.
import { z } from 'zod';
import { APP } from './identity.ts';
import { toolServer as sdkToolServer } from './sdk.ts';
import type { ToolDef, ToolResult } from './sdk.ts';
import type { McpSdkServerConfigWithInstance } from '@anthropic-ai/claude-agent-sdk';
import { SERVER, givenTitle, startedText, titleOf, wokeText } from './own-tools.ts';

const VERSION = '1';

export type Started = { ok: true; sid: string } | { ok: false; error: string };
// What the tools need from the open sessions (sessions.ts gives it).
export type Host = {
  // The session Plumie runs with this id (through its aliases), or null: closed, or none of Plumie's.
  caller(id: string): { id: string; cwd: string; title: string; gone(): boolean } | null;
  // A new session in `cwd` with `prompt` as its first message, as New session and a send do (R3.3).
  // `title` ('' none) is only its first title: the writer's text until the writer writes its own.
  newSession(cwd: string, prompt: string, title: string): Started;
  // `sid` right under `caller` in the caller's group, or in a new group of the two named `group`
  // when the caller is in none (layout.ts is the owner).
  placeUnder(sid: string, caller: string, group: string): { ok: true } | { ok: false; error: string };
  // The pages hear that `caller` started `sid`: one viewing the caller switches to it (publisher.ts `started`).
  started(sid: string, caller: string): void;
  // The new session's real id once its system/init comes, else the id it has after `ms`.
  idOf(sid: string, ms: number): Promise<string>;
  // The open chat with this session id gets its process with no message (session.ts wake), so other sessions
  // reach it; `name` is what ListAgents lists it by, `already` that its process ran before.
  wake(sid: string): Promise<{ ok: true; sid: string; name: string; already: boolean } | { ok: false; error: string }>;
  tilde(p: string): string;
};

type Input = Record<string, unknown>;
type Tool = {
  name: string;
  description: string;
  input: z.ZodRawShape;
  run(input: Input, caller: string, host: Host): Promise<ToolResult>;
};

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const text = (t: string): ToolResult => ({ content: [{ type: 'text', text: t }] });
const refuse = (t: string): ToolResult => ({ content: [{ type: 'text', text: t }], isError: true });

// ---------- start_session ----------

// How long the tool waits for the new session's id (its system/init) before it answers without one.
export const ID_WAIT_MS = 30_000;

const startSession: Tool = {
  name: 'start_session',
  description: 'Start a new Claude Code session in this session\'s folder, with `prompt` as its first message. '
    + `${APP.name} shows it right under this session in the sidebar; this session goes on. The user approves each call. `
    + 'Use it to hand work over to a fresh session (for example after writing a handoff file the prompt names).',
  input: {
    prompt: z.string().describe('The new session\'s first message'),
    title: z.string().optional().describe('A short title for the new session'),
  },
  async run(input, callerId, host) {
    const prompt = str(input.prompt);
    if (!prompt.trim()) return refuse('The prompt is empty: give the new session its first message.');
    const caller = host.caller(callerId);
    if (!caller) return refuse(`This session isn't one ${APP.name} runs, so it can't start a session.`);
    if (caller.gone()) return refuse(`The folder ${host.tilde(caller.cwd)} no longer exists.`);
    const title = titleOf(input);
    const r = host.newSession(caller.cwd, prompt, givenTitle(input));
    if (!r.ok) return refuse(r.error);
    const placed = host.placeUnder(r.sid, caller.id, caller.title);
    if (!placed.ok) return refuse(placed.error);
    host.started(r.sid, caller.id);
    const sid = await host.idOf(r.sid, ID_WAIT_MS);
    return text(startedText(sid, title));
  },
};

// ---------- wake_session ----------

// A Plumie chat's process with no message: ListAgents lists a session only while its Claude
// Code process runs, and Plumie ends an idle chat's process; this starts it again, so SendMessage reaches it.
const SID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const wakeSession: Tool = {
  name: 'wake_session',
  description: `Start the Claude Code process of a chat open in ${APP.name}, by its session id, without sending it a message, `
    + 'so other sessions can reach it again (ListAgents lists it, SendMessage gets to it). '
    + `${APP.name} ends an idle chat's process, and a restart ends them all; use this to bring back a session you recorded `
    + '(an oracle, for example) instead of starting a new one. Returns the name other sessions reach it by. The user approves each call.',
  input: {
    session_id: z.string().describe('The Claude Code session id of the chat to wake'),
  },
  async run(input, _caller, host) {
    const sid = str(input.session_id).trim();
    if (!SID.test(sid)) return refuse('Give a Claude Code session id, such as 3f2a…-…: the full id, not a name.');
    const r = await host.wake(sid);
    if (!r.ok) return refuse(r.error);
    return text(wokeText(r.sid, r.name, r.already));
  },
};

const TOOLS: Tool[] = [startSession, wakeSession];

// ---------- for the rest of the backend ----------

// The server for one process of the session `caller` gives (its id now: it changes at init and on a reset).
export function toolServer(host: Host, caller: () => string): Record<string, McpSdkServerConfigWithInstance> {
  const d = defs(host, caller);
  const server = sdkToolServer(SERVER, VERSION, d);
  served.set(server, d);
  return { [SERVER]: server };
}

// Test-only (the scripted SDK, app/backend/dev/scripted-sdk.ts): runs a tool of a server toolServer
// made, as the CLI calls it once canUseTool allowed it. Null when the servers hold no such tool.
const served = new WeakMap<object, ToolDef[]>();
export function callServed(servers: Record<string, unknown> | undefined, toolName: string, input: Input): Promise<ToolResult> | null {
  const [, server, name] = /^mcp__(.+?)__(.+)$/.exec(toolName) ?? [];
  const cfg = server ? servers?.[server] : undefined;
  const def = cfg && typeof cfg === 'object' ? served.get(cfg)?.find((t) => t.name === name) : undefined;
  return def ? def.run(input) : null;
}

// The definitions a server holds (the scripted SDK calls them as the CLI would, through `call`).
export function defs(host: Host, caller: () => string): ToolDef[] {
  return TOOLS.map((t) => ({
    name: t.name, description: t.description, input: t.input,
    run: async (args) => {
      try {
        return await t.run(args, caller(), host);
      } catch (e) {
        return refuse(`${APP.name} couldn't do it: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
      }
    },
  }));
}
