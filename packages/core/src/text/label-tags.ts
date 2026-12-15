import { formattingTagAt } from './formatting-tag.ts';
import type { InlineSpans } from './inline.ts';
import {
  RE_ESCAPABLE,
  scanAnchorAt,
  tagEnd,
  type LineMarks,
  type LinkLabelContext,
} from './link-label.ts';

/**
 * Source offsets of tag spellings a label reader may consume. Source-preserving output can
 * distinguish these from text inside Markdown code or escapes and from decoded entities.
 */
export function* labelTagRanges(
  source: string,
  markdown: boolean,
  inline?: InlineSpans
): Generator<{ start: number; end: number }> {
  const tokens = markdown
    ? new RegExp('<|\\\\' + RE_ESCAPABLE.source + '|`[^`\\r\\n]+`', 'gu')
    : /</gu;
  const image = /<img(?=[\s/>])/iy;
  // Layout has already produced the diagnostics. Only its tag boundaries are needed here.
  const link: LinkLabelContext | undefined = inline?.link && {
    cfg: inline.link,
    open: false,
    used: false,
  };
  const flush = () => undefined;
  const marks: LineMarks = {};
  for (let match = tokens.exec(source); match; match = tokens.exec(source)) {
    if (match[0] !== '<') continue;
    const start = match.index;
    const formatting = formattingTagAt(source, start);
    image.lastIndex = start;
    let end = formatting
      ? start + formatting[0].length
      : scanAnchorAt(source, start, marks, link, flush);
    if (!end && inline?.image && image.test(source))
      end = tagEnd(source, start, image.lastIndex, marks);
    if (end <= start) continue;
    tokens.lastIndex = end;
    yield { start, end };
  }
}
