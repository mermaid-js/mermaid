import { graphemes } from '@mermaid-js/core/ascii';

/** A cluster belongs to the source run containing its first code unit. Formatting can change
 * inside a combining sequence or emoji, while a terminal has only one style for that cluster. */
export function runCellWidths(
  runs: readonly { text: string }[],
  line = runs.map((r) => r.text).join('')
): number[] {
  const widths = runs.map(() => 0);
  let index = 0,
    offset = 0,
    next = runs[0]?.text.length ?? 0;
  for (const grapheme of graphemes(line)) {
    while (offset >= next && index + 1 < runs.length) next += runs[++index]!.text.length;
    widths[index]! += grapheme.width;
    offset += grapheme.text.length;
  }
  return widths;
}
