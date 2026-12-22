// Thumbnails of the images the page shows in the log: `GET /api/image?…&thumb=1`. A thumbnail is at most 3
// transcript lines high (about 58 px), but a web view decodes an image at its own size whatever box it is drawn
// in: a Retina page shot of 2560 x 1640 is 16 MB of pixels, and a day's sessions read dozens. So an image taller
// than THUMB_H is served scaled to that height, its shape kept (the box the page sizes from the item's `w`/`h`
// doesn't change), which covers a 2x and a 3x screen. The viewer still loads the image itself. Scaled with macOS
// `sips` (docs/macOS.md), one run at a time and one per image however many ask for it at once; the result is
// kept by the image's hash, 16 MB at most. A GIF is never scaled (it may move), nor anything sips can't read:
// then the image goes as it is, and its hash is kept so sips never runs on it again. A transcript image's thumbnail is also found by where the image sits
// (Transcripts.imageKey), so a repeat request needs no read of its record and no hash; those keys are kept per
// chat and go when it closes (main.ts).
import { runChild } from './child.ts';
import { APP } from './identity.ts';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { imageSize } from './image-header.ts';

export const THUMB_H = 240;
const KEEP_BYTES = 16 * 1024 * 1024;
const SIPS_MS = 10_000;
const UNREADABLE_KEPT = 500; // the hashes of images sips failed on, kept so none is tried twice
export type Img = { type: string; body: Buffer };
// scales an image to `h` pixels high, its width in proportion; null when it can't
export type Shrink = (img: Img, h: number) => Promise<Img | null>;
// where a transcript image sits: its chat and Transcripts.imageKey
export type ImageAt = { sid: string; key: string };

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
// `sips -s format <png|jpeg> --resampleHeight <h> <in> --out <out>`, in a temp folder of its own; a WebP comes out a PNG.
// Through child.ts: a sips that can't start, hangs or fails is no thumbnail, never a wait.
export function sipsShrink(bin = '/usr/bin/sips'): Shrink {
  return async (img, h) => {
    const ext = EXT[img.type]; if (!ext) return null;
    const dir = await mkdtemp(path.join(os.tmpdir(), `${APP.tempPrefix}thumb-`));
    const jpeg = img.type === 'image/jpeg', src = path.join(dir, `in.${ext}`), out = path.join(dir, jpeg ? 'out.jpg' : 'out.png');
    try {
      await writeFile(src, img.body);
      const r = await runChild(bin, ['-s', 'format', jpeg ? 'jpeg' : 'png', '--resampleHeight', String(h), src, '--out', out], { timeoutMs: SIPS_MS, maxBytes: 64 * 1024 });
      const ok = !r.error && !r.timedOut && r.code === 0;
      return ok ? { type: jpeg ? 'image/jpeg' : 'image/png', body: await readFile(out) } : null;
    } catch {
      return null;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
}

export class Thumbs {
  private kept = new Map<string, Img>(); // hash -> thumbnail, oldest first
  private bytes = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private running = new Map<string, Promise<Img | null>>(); // hash -> its sips run, while it runs
  private unreadable = new Set<string>(); // hashes sips failed on, oldest first (UNREADABLE_KEPT): never run again
  private at = new Map<string, Map<string, string>>(); // sid -> image key -> hash
  private shrink: Shrink;
  private keepBytes: number;
  constructor(shrink: Shrink = sipsShrink(), keepBytes = KEEP_BYTES) { this.shrink = shrink; this.keepBytes = keepBytes; }

  // The kept thumbnail of the image at `where`, or null: then the caller reads the image and calls `of`.
  keptAt(where: ImageAt): Img | null {
    const hash = this.at.get(where.sid)?.get(where.key);
    return hash ? this.touch(hash) : null;
  }

  // the thumbnail of an image: itself when it is THUMB_H high or less, a GIF, or not scaled
  async of(img: Img, where?: ImageAt): Promise<Img> {
    if (img.type === 'image/gif') return img;
    const size = imageSize(img.type, img.body.subarray(0, 64 * 1024).toString('base64'));
    if (!size || size.h <= THUMB_H) return img;
    const hash = createHash('sha1').update(img.body).digest('hex');
    const have = this.touch(hash);
    if (have) { this.note(where, hash); return have; }
    if (this.unreadable.has(hash)) return img; // a failed run is not repeated: each would hold the queue up to SIPS_MS
    let run = this.running.get(hash);
    if (!run) {
      run = this.queue.then(() => this.shrink(img, THUMB_H)).catch(() => null);
      this.queue = run;
      this.running.set(hash, run);
      void run.then((small) => {
        this.running.delete(hash);
        if (small) this.keep(hash, small);
        else this.failed(hash);
      });
    }
    const small = await run;
    if (!small) return img;
    this.note(where, hash);
    return small;
  }

  // The chat closed: its image keys go (the thumbnails stay within their budget for any chat).
  forget(sid: string): void { this.at.delete(sid); }

  // How many chats have image keys kept (the map's size, for tests).
  get size(): number { return this.at.size; }

  private touch(hash: string): Img | null {
    const have = this.kept.get(hash);
    if (!have) return null;
    this.kept.delete(hash); this.kept.set(hash, have);
    return have;
  }

  private keep(hash: string, small: Img): void {
    if (this.kept.has(hash)) return;
    this.kept.set(hash, small); this.bytes += small.body.length;
    for (const [k, v] of this.kept) { if (this.bytes <= this.keepBytes) break; this.kept.delete(k); this.bytes -= v.body.length; }
  }

  private failed(hash: string): void {
    this.unreadable.add(hash);
    for (const k of this.unreadable) { if (this.unreadable.size <= UNREADABLE_KEPT) break; this.unreadable.delete(k); }
  }

  private note(where: ImageAt | undefined, hash: string): void {
    if (!where) return;
    let m = this.at.get(where.sid);
    if (!m) this.at.set(where.sid, (m = new Map()));
    m.set(where.key, hash);
  }
}
