/* Where a terminal's raw stream may be cut to keep its last part: the backend's kept stream and its frames
   (terms.ts) and the page's (term.js) cut here. A cut never lands inside a character (a surrogate pair) or an
   escape sequence (CSI, OSC, ESC and one byte), so a terminal that draws from the cut starts clean.
   DOM-free. */

/* an escape sequence longer than this is not looked for: a cut inside one that long is left as it is */
const ESC_LOOK = 4096;

/* where the escape sequence that starts at s[i] ends (where a malformed one stops), or -1 when s ends first */
function seqEnd(s, i) {
  const n = s.charCodeAt(i + 1);
  if (Number.isNaN(n)) return -1;
  if (n === 0x5b) {
    let j = i + 2;
    while (j < s.length && s.charCodeAt(j) >= 0x20 && s.charCodeAt(j) <= 0x3f) j++;
    if (j === s.length) return -1;
    return s.charCodeAt(j) >= 0x40 && s.charCodeAt(j) <= 0x7e ? j + 1 : j;
  }
  if (n === 0x5d) {
    for (let j = i + 2; j < s.length; j++) {
      const c = s.charCodeAt(j);
      if (c === 0x07) return j + 1;
      if (c === 0x1b) return j + 1 === s.length ? -1 : s[j + 1] === "\\" ? j + 2 : j;
    }
    return -1;
  }
  return i + 2;
}

/* The index to keep `s` from so that about `keep` characters stay: s.length - keep, moved forward past an
   escape sequence or a character it would cut, or back to the start of a sequence that hasn't ended yet. 0
   when all of it fits. */
export function cutStart(s, keep) {
  if (s.length <= keep) return 0;
  let at = s.length - keep;
  const back = s.lastIndexOf("\x1b", at - 1);
  if (back >= 0 && at - back <= ESC_LOOK) {
    const end = seqEnd(s, back);
    if (end < 0) return back;
    if (end > at) at = end;
  }
  const c = s.charCodeAt(at);
  if (c >= 0xdc00 && c < 0xe000) at++;
  return Math.min(at, s.length);
}

/* the last part of `s`, about `keep` characters, cut as cutStart says */
export const keepLast = (s, keep) => s.slice(cutStart(s, keep));
