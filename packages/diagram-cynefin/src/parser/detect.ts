/**
 * Cynefin detection (`/^\s*cynefin(?:-beta)?(?:[\s:]|$)/`, case-sensitive, D946): after the
 * front matter, with directives and `%%` comments removed. A directive inside the header is cut
 * out of it, as v12 cut it. v12 removed a comment with the line break after it (`/\s*%%.*\n/gm`)
 * and put a line break back, so `cynefin%% c` / `cynefin-beta%% c` on a line of its own is
 * detected too.
 */
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import type { PreprocessResult } from '@mermaid-js/core/preprocess';

const HEADERS = ['cynefin-beta', 'cynefin'] as const;
/** The longest header and the two characters after it decide. */
const NEEDED = HEADERS[0].length + 2;

export function detectCynefin(src: string, pre: PreprocessResult = preprocess(src)): boolean {
  let at = diagramStart(src, pre);
  let text = '';
  for (const { range } of pre.directives) {
    if (range.end <= at) continue;
    if (text.length + range.start - at >= NEEDED) break;
    text += src.slice(at, range.start);
    at = range.end;
  }
  text += src.slice(at, at + NEEDED);
  const header = HEADERS.find((h) => text.startsWith(h));
  if (header === undefined) return false;
  const c = text.charAt(header.length);
  if (c === '' || c === ':' || /\s/.test(c)) return true;
  return (
    text.startsWith('%%', header.length) &&
    (text.includes('\n', header.length) || src.includes('\n', at))
  );
}
