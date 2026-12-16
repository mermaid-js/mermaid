/**
 * The label range of a macro statement (D944): the argument that sets its `label` last, as the
 * builder reads them in order. That is the positional argument in the label slot
 * (`Person(a, "Label")`, `Rel(a, b, "Label")`) or a `$label="…"` from that slot on (the label
 * slot clears one before it), without `$label=`, its quotes and one pair of backticks (bare ones
 * too: v12 draws those, but they read as delimiters, and the label is what lies between them).
 * The alias is a name other statements refer to, so it is never the label.
 */
import { labelRangeIn } from '@mermaid-js/core/parser-kit';
import type { Range } from '@mermaid-js/core/parser-kit';
import type { C4Argument } from './ast.ts';

/** `args[slot]` is the positional label; the range is undefined when no argument sets it. */
export function labelRangeOf(
  src: string,
  args: readonly C4Argument[],
  slot: number
): Range | undefined {
  let label: Range | undefined;
  for (let k = 0; k < args.length; k++) {
    const arg = args[k]!;
    if (arg.name === undefined) {
      if (k === slot) label = labelRangeIn(src, arg.range);
    } else if (arg.name === 'label' && k >= slot) {
      const eq = src.indexOf('=', arg.range.start);
      if (eq >= 0 && eq < arg.range.end) {
        label = labelRangeIn(src, { start: eq + 1, end: arg.range.end });
      }
    }
  }
  return label;
}
