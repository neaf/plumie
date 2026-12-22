// The backend log: one line per event, with the event name and ids only.
// Never pass message text, tool input, paths from transcripts or env values.
import { appendFileSync, chmodSync, closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';

export type LogFields = Record<string, string | number | boolean | null | undefined>;
export type Log = (event: string, fields?: LogFields) => void;

const SAFE = /^[\w.:@-]{0,128}$/;

function clean(value: unknown): string {
  const s = String(value);
  return SAFE.test(s) ? s : JSON.stringify(s.slice(0, 128));
}

// The log and its folder are the user's alone (0600 in 0700): the mode given at creation is masked by the umask,
// so each gets a chmod (docs/macOS.md, "File modes").
export function openLog(file: string): Log {
  const dir = dirname(file);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(dir, 0o700);
    closeSync(openSync(file, 'a', 0o600));
    chmodSync(file, 0o600);
  } catch {
    // A log must never take the backend down; the writes below try on.
  }
  return (event, fields = {}) => {
    let line = `${new Date().toISOString()} ${clean(event)}`;
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined) line += ` ${clean(k)}=${clean(v)}`;
    }
    try {
      appendFileSync(file, line + '\n');
    } catch {
      // A log write must never take the backend down.
    }
  };
}

export const nullLog: Log = () => {};
