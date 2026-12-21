// Images in records: their size from the header bytes, their refs, and the image types the page is served.
// Pure: decodes a prefix only, never a whole image (docs/Claude Code transcripts.md, "Images and image tags").
import type { ImageBlock } from './claude-jsonl.ts';
import type { ImageRef } from './transcript-types.ts';

// The image types the page is served (GET /api/image); any other gets a 415. protocol.js
// IMAGE_TYPES is the other set: what a message you send may carry.
export const SERVED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const JPEG_SCAN = 64 * 1024; // how far into a JPEG to look for its size (EXIF can come first)
const sized = (w: number, h: number) => (w > 0 && h > 0 ? { w, h } : null);

// Width and height from the first bytes of a PNG, GIF, WebP or JPEG, given as base64; null when the
// header doesn't say within the first bytes. The declared type goes first, then the other served types:
// a record can label a JPEG a PNG, and the browser goes by the bytes, so this still gives the thumbnail
// its shape before it loads.
export function imageSize(mediaType: string, b64: string): { w: number; h: number } | null {
  if (!SERVED_IMAGE_TYPES.includes(mediaType)) return null;
  for (const t of [mediaType, ...SERVED_IMAGE_TYPES.filter((x) => x !== mediaType)]) {
    const size = sizeAs(t, b64);
    if (size) return size;
  }
  return null;
}
function sizeAs(mediaType: string, b64: string): { w: number; h: number } | null {
  const head = (n: number) => Buffer.from(b64.slice(0, Math.ceil(n / 3) * 4), 'base64');
  try {
    if (mediaType === 'image/png') {
      const b = head(24);
      if (b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('latin1', 12, 16) === 'IHDR') return sized(b.readUInt32BE(16), b.readUInt32BE(20));
    } else if (mediaType === 'image/gif') {
      const b = head(10);
      if (b.length >= 10 && b.toString('latin1', 0, 4) === 'GIF8') return sized(b.readUInt16LE(6), b.readUInt16LE(8));
    } else if (mediaType === 'image/webp') {
      const b = head(30);
      if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return null;
      const chunk = b.toString('latin1', 12, 16);
      // VP8: a 3-byte frame tag, the start code 9d 01 2a, then 14-bit width and height
      if (chunk === 'VP8 ') return b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a ? sized(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff) : null;
      // VP8L: the signature 0x2f, then 14 bits of width-1 and 14 of height-1
      if (chunk === 'VP8L') return b[20] === 0x2f ? sized(1 + (((b[22] & 0x3f) << 8) | b[21]), 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6))) : null;
      if (chunk === 'VP8X') return sized(1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3));
    } else if (mediaType === 'image/jpeg') {
      const b = head(JPEG_SCAN);
      if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
      for (let i = 2; i + 9 <= b.length;) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1];
        if (m === 0xff) { i++; continue; } // fill byte
        if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) { i += 2; continue; } // markers with no length
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return sized(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
        if (m === 0xd9 || m === 0xda) return null; // the end, or a scan with no frame header before it
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch {
    return null;
  }
  return null;
}

// The image blocks of a content array (a user record's, or a tool_result's under `at`), as refs.
export function imageRefs(recordId: string, blocks: ImageBlock[], at = ''): ImageRef[] {
  return blocks.map((b) => {
    const ref: ImageRef = { ref: `${recordId}:${at}${b.index}`, mediaType: b.mediaType };
    const size = b.data !== null ? imageSize(b.mediaType, b.data) : null;
    if (size) Object.assign(ref, size);
    return ref;
  });
}

// A ref's record id and block path (`[3]`, or `[1, 0]` inside a tool_result); null when it isn't one.
export function parseRef(ref: string): { recordId: string; path: number[] } | null {
  const m = /^(.+):(\d{1,4}(?:\.\d{1,4})?)$/.exec(ref);
  return m ? { recordId: m[1], path: m[2].split('.').map(Number) } : null;
}
