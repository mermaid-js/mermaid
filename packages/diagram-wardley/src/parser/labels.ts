/**
 * Label ranges (D944): the span of a drawn label as the user would retype it, without quotes,
 * markdown backticks, the `;` of a link label, the `+'…'` of a labelled arrow or the `title`
 * keyword, and without blanks at either end. Quotes or backticks around a link label or inside
 * single quotes go too, although the label rule draws them there: the label is between them.
 * Each takes the range of the one token the label is in, and gives `{}` for an empty label, so
 * the parser spreads the result into its node.
 */
import { labelRangeIn } from '@mermaid-js/core/parser-kit';
import type { Range } from '@mermaid-js/core/parser-kit';

export interface Labelled {
  labelRange?: Range;
}

const labelled = (r: Range): Labelled => (r.end > r.start ? { labelRange: r } : {});

/** A `"…"` or `'…'` string: the text between its quotes. */
export function stringLabel(src: string, r: Range): Labelled {
  if (src.charAt(r.start) !== "'") return labelled(labelRangeIn(src, r));
  return labelled(labelRangeIn(src, { start: r.start + 1, end: Math.max(r.start + 1, r.end - 1) }));
}

/** `title …`: the text after the keyword. */
export function titleLabel(src: string, r: Range): Labelled {
  const at = src.indexOf('title', r.start);
  return labelled(labelRangeIn(src, { start: Math.min(at + 'title'.length, r.end), end: r.end }));
}

/** A link's `; label` token: the text after the `;`. */
export function linkLabel(src: string, r: Range): Labelled {
  return labelled(labelRangeIn(src, { start: r.start + 1, end: r.end }));
}

/** A labelled arrow `+'label'>`: the text between the single quotes. */
export function arrowLabel(src: string, r: Range): Labelled {
  const close = src.indexOf("'", r.start + 2);
  if (close < 0 || close > r.end) return {};
  return labelled(labelRangeIn(src, { start: r.start + 2, end: close }));
}
