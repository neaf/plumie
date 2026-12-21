// A chat's transcript files: finding a chat's file, the look again while it is missing, and the re-reads of
// one record's line by its span (a tool's full result, an image). The layout is in
// docs/Claude Code transcripts.md#files.
import fs from 'node:fs';
import path from 'node:path';
import type { Span } from './tail.ts';
import { imageIn } from './claude-jsonl.ts';

// The first `projects/*/<id>.jsonl` under the claude dir, or null. Synchronous: a chat that opens shows its
// transcript at once (open, rekey; cli-terminals.ts on a pid file's change). The folder name is the CLI's, so
// it is never built (docs/Claude Code transcripts.md#quirk-the-project-folders-name-is-the-clis).
export function findTranscript(claudeDir: string, sessionId: string): string | null {
  const projects = path.join(claudeDir, 'projects');
  let dirs: string[];
  try {
    dirs = fs.readdirSync(projects).sort();
  } catch {
    return null;
  }
  for (const d of dirs) {
    const p = path.join(projects, d, `${sessionId}.jsonl`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// The same, async: the read timer's look for a file that isn't there yet.
export async function findTranscriptLater(claudeDir: string, sessionId: string): Promise<string | null> {
  const projects = path.join(claudeDir, 'projects');
  let dirs: string[];
  try {
    dirs = (await fs.promises.readdir(projects)).sort();
  } catch {
    return null;
  }
  for (const d of dirs) {
    const p = path.join(projects, d, `${sessionId}.jsonl`);
    try {
      await fs.promises.access(p);
      return p;
    } catch { /* not in this folder */ }
  }
  return null;
}

// When to look again for a missing file. A new chat's file appears about a second after its start
// (docs/Claude Code transcripts.md#quirk-a-new-sessions-file-comes-late), so the first LOOK_FAST_MS look at
// every tick; a file still missing then (a chat restored with its file gone, one that never sent) is looked
// for every 2 s, and after LOOK_SLOW_MS every 5 s. Activity of the chat's process starts the count again.
export const LOOK_FAST_MS = 10_000;
export const LOOK_SLOW_MS = 60_000;
export function nextLookAt(since: number, now: number): number {
  const age = now - since;
  return age < LOOK_FAST_MS ? now : now + (age < LOOK_SLOW_MS ? 2000 : 5000);
}

// `<session>.jsonl` -> `<session>/`, the folder that holds `subagents/`.
export function sessionDirOf(transcriptPath: string): string {
  return transcriptPath.replace(/\.jsonl$/, '');
}

// Reads one record line again (`span`, from the tailer) and parses it; undefined when the file is gone or
// the bytes there aren't one JSON value. Async: a line with an image can be megabytes.
export async function readLine(file: string, span: Span): Promise<unknown> {
  let fh: fs.promises.FileHandle;
  try {
    fh = await fs.promises.open(file, 'r');
  } catch {
    return undefined;
  }
  try {
    const buf = Buffer.alloc(span.length);
    const { bytesRead } = await fh.read(buf, 0, span.length, span.offset);
    if (bytesRead !== span.length) return undefined;
    return JSON.parse(buf.toString('utf8'));
  } catch {
    return undefined;
  } finally {
    await fh.close();
  }
}

// Reads one record line again (`span`) and decodes the image block at `at` in it. null when the file is gone,
// the line no longer holds that record (rewritten), or there is no base64 image there.
export async function readImage(file: string, span: Span, recordId: string, at: number[]): Promise<{ mediaType: string; data: Buffer } | null> {
  const img = imageIn(await readLine(file, span), recordId, at);
  return img ? { mediaType: img.mediaType, data: Buffer.from(img.data, 'base64') } : null;
}
