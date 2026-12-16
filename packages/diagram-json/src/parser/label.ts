/**
 * The label range of a scalar value (D944): the text a row draws as its value, as the user would
 * retype it. A JSON or YAML string without its quotes, a YAML block scalar without its `|` or `>`
 * header line, and no blanks at either end. Numbers, `true`, `false` and `null` are their text.
 * Keys have none: `class`, `style` and fold paths name a value by them. As everywhere, a pair of
 * backticks (or of double quotes inside single ones) is left out too, although JSON and YAML draw
 * no Markdown: the label is between them.
 */
import { labelRangeIn } from '@mermaid-js/core/parser-kit';
import type { Range } from '@mermaid-js/core/parser-kit';

/** `{ labelRange }` for the scalar at `r`, or `{}` when it is empty (`key:` in YAML, `""`). */
export function scalarLabel(src: string, r: Range): { labelRange?: Range } {
  let { start, end } = r;
  const c = src.charAt(start);
  if (c === "'") {
    start++;
    if (end > start && src.charAt(end - 1) === c) end--;
  } else if (c === '|' || c === '>') {
    const nl = src.indexOf('\n', start);
    start = nl < 0 || nl >= end ? end : nl + 1;
  }
  const label = labelRangeIn(src, { start, end });
  return label.end > label.start ? { labelRange: label } : {};
}
