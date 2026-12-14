import { formattingTagAt } from './label.ts';
import { RE_ESCAPABLE, tagEnd, type LineMarks } from './link-label.ts';

/**
 * Source offsets of tag spellings a label reader may consume. Source-preserving output can
 * distinguish these from text inside Markdown code or escapes and from decoded entities.
 */
export function* labelTagRanges(
  source: string,
  markdown: boolean
): Generator<{ start: number; end: number }> {
  const tokens = markdown
    ? new RegExp('<|\\\\' + RE_ESCAPABLE.source + '|`[^`\\r\\n]+`', 'gu')
    : /</gu;
  const optionalTag = /<(?:a(?=[\s>])|img(?=[\s/>])|\/a(?=\s*>))/iy;
  const marks: LineMarks = {};
  for (let match = tokens.exec(source); match; match = tokens.exec(source)) {
    if (match[0] !== '<') continue;
    const start = match.index;
    const formatting = formattingTagAt(source, start);
    optionalTag.lastIndex = start;
    let end: number;
    if (formatting) end = start + formatting[0].length;
    else if (optionalTag.test(source)) end = tagEnd(source, start, optionalTag.lastIndex, marks);
    else continue;
    if (end <= start) continue;
    tokens.lastIndex = end;
    yield { start, end };
  }
}
