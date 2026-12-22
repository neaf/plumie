// Plumie's own tools by name (docs/Agent SDK.md, "Plumie's tools for agents"): their full names, the
// words of their permission cards and transcript steps, and the session a start_session step started.
// Pure: the server that runs them is agent-tools.ts. The transcript (transcript.ts), the card
// (cards.ts, session.ts) and stored rules (store.ts) read the names here, so none of them imports the
// server and its SDK adapter.
// Transcripts and state.json written under the predecessor's name hold `mcp__synopia__<tool>`: those
// read as Plumie's own tools too (OWN_SERVERS).
import { APP } from './identity.ts';
import { limit, MAX_TITLE } from './text-limit.ts';

export const SERVER = APP.mcpServer;
// Every server name Plumie's tools were written under: today's and the predecessor's.
export const OWN_SERVERS: readonly string[] = ['plumie', 'synopia'];
export const fullName = (tool: string): string => `mcp__${SERVER}__${tool}`;

// The tool's own name when `toolName` is one of Plumie's (under either server name), else null.
function ownTool(toolName: string): string | null {
  const m = /^mcp__(.+?)__(.+)$/.exec(toolName);
  return m && OWN_SERVERS.includes(m[1]) ? m[2] : null;
}
// A stored rule for one of Plumie's tools under today's server name; any other rule as it is.
export function currentRule(rule: string): string {
  const tool = ownTool(rule);
  return tool === null ? rule : fullName(tool);
}

// How the card asks: its header, what Claude wants to do, the line it shows, the "Allow once" hint,
// and the "Always allow" text (kept as a session rule, cards.ts, until the session closes).
export type CardText = { header: string; wants: string; text: string; once: string; always: string };

type Input = Record<string, unknown>;
type Words = {
  verb: string;
  card(input: Input, folder: string): CardText;
  step(input: Input): string; // the step's object in the transcript, after `verb`
};

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
export const firstLine = (s: string): string => s.trim().split('\n')[0].trim();
// A short title from a prompt: its first line, at most 8 words and 60 characters.
export function firstWords(s: string): string {
  const words = firstLine(s).split(/\s+/).filter(Boolean);
  const t = words.slice(0, 8).join(' ');
  if (t.length > 60) return t.slice(0, 59).trimEnd() + '…';
  return words.length > 8 ? t + '…' : t;
}
// The caller's title, cut as a written title is (text-limit.ts), else the prompt's first words.
export const givenTitle = (input: Input): string => limit(str(input.title), MAX_TITLE);
export const titleOf = (input: Input): string => givenTitle(input) || firstWords(str(input.prompt));

// start_session's result names the new session; the transcript reads its id back (startedFrom).
const STARTED = /^Started session ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}) “/;
export const startedText = (sid: string, title: string): string => `Started session ${sid} “${title}”. It runs on its own; this session goes on.`;
export function startedFrom(result: string): string | null {
  return STARTED.exec(result)?.[1] ?? null;
}

export const wokeText = (sid: string, name: string, already: boolean): string => already
  ? `Session ${sid} “${name}” is already running. Other sessions reach it as “${name}”.`
  : `Woke session ${sid} “${name}”. Other sessions reach it as “${name}” now; no message was sent to it.`;

// By tool name; agent-tools.ts gives each its description, input and run.
export const WORDS: Record<'start_session' | 'wake_session', Words> = {
  start_session: {
    verb: 'Start session',
    card: (input, folder) => ({
      header: 'Start session',
      wants: 'start a new session',
      text: `Start a new session in ${folder} with: ${firstLine(str(input.prompt))}`,
      once: 'Starts this session now. Claude asks again next time.',
      always: 'Starts new sessions from this session without asking, until you close it.',
    }),
    step: (input) => titleOf(input),
  },
  wake_session: {
    verb: 'Wake session',
    card: (input) => ({
      header: 'Wake session',
      wants: 'wake a chat',
      text: `Start the process of chat ${str(input.session_id).slice(0, 8)} so other sessions can reach it. Nothing is sent to it.`,
      once: 'Wakes this chat now. Claude asks again next time.',
      always: 'Wakes chats from this session without asking, until you close it.',
    }),
    step: (input) => str(input.session_id).slice(0, 8),
  },
};

const wordsOf = (toolName: string): Words | null => {
  const tool = ownTool(toolName);
  return tool !== null && Object.hasOwn(WORDS, tool) ? WORDS[tool as keyof typeof WORDS] : null;
};

// The card's words for a call of one of Plumie's tools, or null for another tool.
export function cardOf(toolName: string, input: Input, folder: string): CardText | null {
  return wordsOf(toolName)?.card(input, folder) ?? null;
}

// The step's verb and object in the transcript, or null for another tool.
export function stepOf(toolName: string, input: Input): [string, string] | null {
  const w = wordsOf(toolName);
  return w ? [w.verb, w.step(input)] : null;
}

// The session a finished start_session step started, from its result text (null for anything else).
export function sessionOf(toolName: string, result: string): string | null {
  return ownTool(toolName) === 'start_session' ? startedFrom(result) : null;
}
