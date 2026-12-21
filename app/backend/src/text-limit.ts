// A short text cut to a length, and a chat title's length: shared by the writer's titles (writer.ts),
// a title start_session gives (own-tools.ts) and the rules card's lines (assess.ts). Pure, with no
// imports, so the pure modules that need it import nothing heavier.
export const MAX_TITLE = 60;

// One line (white space folded), at most `n` characters, cut at a word where one is near, with `…`.
export function limit(s: string, n: number): string {
  const one = s.replace(/\s+/g, ' ').trim();
  if (one.length <= n) return one;
  const cut = one.slice(0, n - 1);
  const sp = cut.lastIndexOf(' ');
  return (sp > n / 2 ? cut.slice(0, sp) : cut).replace(/[\s,.;:–-]+$/, '') + '…';
}
