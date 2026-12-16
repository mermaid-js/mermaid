/**
 * Label ranges (D944): the chart title, an axis title and a plot name give the span to retype,
 * without quotes, markdown backticks or blanks. Categories and point labels have no AST node of
 * their own, and the accessible title and description are not drawn.
 */
import { describe, expect, it } from 'vitest';
import { parseXyChart } from '../testing.ts';

const SRC = `xychart horizontal
  title "Sales Revenue"
  accTitle: Accessible
  accDescr: Described
  x-axis Months  of year [jan, "feb x", mar]
  y-axis "Revenue (in $)" 4000 --> 11000
  bar Sales [5000, 6000, 7500]
  line "\`**Trend**\`" [5000, 6000 "six", 7500]
  bar [1, 2, 3]
`;

describe('xychart label ranges (D944)', () => {
  it('gives the label of every labelled statement and none for the rest', () => {
    const r = parseXyChart(SRC);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const got = r.ast.children.map((n) => [
      n.id,
      n.labelRange ? SRC.slice(n.labelRange.start, n.labelRange.end) : '-',
    ]);
    expect(got).toEqual([
      ['header', '-'],
      ['title', 'Sales Revenue'],
      ['accTitle', '-'],
      ['accDescr', '-'],
      ['x-axis', 'Months  of year'],
      ['y-axis', 'Revenue (in $)'],
      ['plot:1', 'Sales'],
      ['plot:2', '**Trend**'],
      ['plot:3', '-'], // no name
    ]);
  });

  it('gives an axis without a title no label', () => {
    const r = parseXyChart('xychart\n  x-axis [a, b]\n  bar [1, 2]\n');
    expect(r.ast.children.map((n) => n.labelRange)).toEqual([undefined, undefined, undefined]);
  });
});
