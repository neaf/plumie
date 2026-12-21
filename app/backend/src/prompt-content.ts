// The content of a message you send (FR-BOX-04): the text with its `[Image #N]` tags and the pasted images,
// in the shape the Claude Code CLI writes for a prompt with pasted images (docs/Claude Code transcripts.md).
// Pure: no SDK call, no state. sdk.ts pushes what this builds; session.ts and controls.ts check images here.
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { MAX_IMAGE_BYTES, MAX_TOTAL_IMAGE_BYTES, IMAGE_TYPES } from '../../web/js/protocol.js';

export type Content = SDKUserMessage['message']['content'];
// A pasted image as the page sends it: base64 from a data URL, and the number of its tag (none from an older page).
export type Image = { mediaType: string; data: string; n?: number };

// the caps (each image, and all of one message together) are the page's too (protocol.js)
export { MAX_IMAGE_BYTES, MAX_TOTAL_IMAGE_BYTES, IMAGE_TYPES };
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
// What base64 of this length decodes to at most: the size is checked before the data is scanned.
const decodedMax = (data: string): number => Math.floor(data.length / 4) * 3;

// Why these images can't be sent, or null. Empty or broken data is refused here, before the CLI would
// fail the whole message; so are two images with one tag number, of which only one could be sent.
export function imageError(images: Image[]): string | null {
  let total = 0;
  const numbers = new Set<number>();
  for (const im of images) {
    if (!IMAGE_TYPES.includes(im.mediaType)) return 'Only PNG and JPEG images can be sent.';
    if (typeof im.data === 'string' && decodedMax(im.data) - 2 > MAX_IMAGE_BYTES) return 'An image is over 5 MB. Send a smaller one.';
    if (!im.data || im.data.length % 4 !== 0 || !BASE64.test(im.data)) return 'An image is empty or damaged. Paste it again.';
    const bytes = Buffer.byteLength(im.data, 'base64');
    if (bytes > MAX_IMAGE_BYTES) return 'An image is over 5 MB. Send a smaller one.';
    total += bytes;
    if (Number.isInteger(im.n) && (im.n as number) >= 1) {
      const n = im.n as number;
      if (numbers.has(n)) return `Two images are both [Image #${n}]. Remove one and paste it again.`;
      numbers.add(n);
    }
  }
  if (total > MAX_TOTAL_IMAGE_BYTES) return `These images are ${Math.ceil(total / 1048576)} MB together, over ${MAX_TOTAL_IMAGE_BYTES / 1048576} MB. Send fewer at a time.`;
  return null;
}

const tagOf = (n: number) => `[Image #${n}]`;

// Each image the text still tags, at its tag's position; an untagged image (an older page) goes last.
// An image whose tag was deleted with the text isn't sent. One image per tag position.
function placed(text: string, images: Image[]): Map<Image, number> {
  const at = new Map<Image, number>();
  const taken = new Set<number>();
  for (const im of images) {
    const n = im.n;
    if (n === undefined) { at.set(im, text.length); continue; }
    if (!Number.isInteger(n) || n < 1) continue;
    const i = text.indexOf(tagOf(n));
    if (i >= 0 && !taken.has(i)) { at.set(im, i); taken.add(i); }
  }
  return at;
}

// The images of `images` that userContent(text, images) sends, in the page's order. Matched by their tags,
// not their data: of two identical pastes, one whose tag was deleted isn't counted as sent.
export function imagesIn(text: string, images: Image[]): Image[] {
  const at = placed(text, images);
  return images.filter((im) => at.has(im));
}

// One text block with an `[Image #N]` tag at the caret of each paste, then the images in the order their
// tags appear. No image left: the plain text.
export function userContent(text: string, images: Image[]): Content {
  const at = placed(text, images);
  const sent = images.filter((im) => at.has(im)).sort((a, b) => (at.get(a) as number) - (at.get(b) as number));
  if (!sent.length) return text;
  return [
    ...(text.trim() ? [{ type: 'text' as const, text }] : []),
    ...sent.map((im) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: im.mediaType as 'image/png', data: im.data } })),
  ];
}
