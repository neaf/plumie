// A short text cut to a length, and a chat title's length: shared by the writer's titles (writer.ts),
// a title start_session gives (own-tools.ts), the rules card's lines (assess.ts) and the transcript reader's
// cuts (claude-jsonl.ts, step-display.ts, transcripts.ts). Pure, with no imports, so the pure modules that need
// it import nothing heavier.
export const MAX_TITLE = 60;

// The first `n` UTF-16 units of `s`, one fewer when the last would be the first half of a surrogate pair.
export function cutAt(s: string, n: number): string {
  if (s.length <= n) return s;
  const c = s.charCodeAt(n - 1);
  return s.slice(0, c >= 0xd800 && c <= 0xdbff ? n - 1 : n);
}

// One line (white space folded), at most `n` characters, cut at a word where one is near, with `…`.
export function limit(s: string, n: number): string {
  const one = s.replace(/\s+/g, ' ').trim();
  if (one.length <= n) return one;
  const cut = cutAt(one, n - 1);
  const sp = cut.lastIndexOf(' ');
  return (sp > n / 2 ? cut.slice(0, sp) : cut).replace(/[\s,.;:–-]+$/, '') + '…';
}
