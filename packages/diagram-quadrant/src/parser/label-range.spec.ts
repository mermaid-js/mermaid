/**
 * Label ranges (D944): every drawn element whose text the user wrote gives the span to retype,
 * without quotes, backticks or blanks. A point's name is its label: nothing refers to it.
 */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parseQuadrant } from '../testing.ts';

const SRC = `quadrantChart
  title  Reach and engagement
  accTitle: Accessible
  accDescr: Described
  x-axis Low Reach --> "High Reach"
  y-axis "\`**Low**\`" -->
  quadrant-1 We should expand
  Campaign A: [0.3, 0.6]
  "Campaign: B":::hot: [0.45, 0.23] radius: 10
  classDef hot color: #ff0000
`;

/** `id → label text`, `-` for a node without a label. */
function labels(src: string): Record<string, string> {
  const r = parseQuadrant(src);
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const out: Record<string, string> = {};
  const walk = (n: AstNode) => {
    out[n.id] = n.labelRange ? src.slice(n.labelRange.start, n.labelRange.end) : '-';
    for (const c of n.children ?? []) walk(c);
  };
  for (const c of r.ast.children) walk(c);
  return out;
}

describe('quadrant label ranges (D944)', () => {
  it('gives the label of every labelled element and none for the rest', () => {
    expect(labels(SRC)).toEqual({
      'st:1': '-', // header
      'st:2': 'Reach and engagement', // title
      'st:3': '-', // accTitle: not drawn
      'st:4': '-', // accDescr: not drawn
      'ax:x': 'Low Reach',
      'ax:x/end': 'High Reach',
      'ax:y': '**Low**',
      'q:1': 'We should expand',
      'pt:Campaign A': 'Campaign A',
      'pt:Campaign: B': 'Campaign: B',
      'c:hot': '-', // a class name, referred to by `:::hot`
    });
  });
});
