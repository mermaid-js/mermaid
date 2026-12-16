/**
 * Label ranges (D944): a frame's box draws its qualified name, and other statements refer to a
 * frame by its id, so the name is the frame's label. A relation draws no text; entities, data
 * blocks, notes and `gwt` draw no element of their own.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseEventModel } from './parser.ts';

const SRC = [
  'eventmodeling',
  'tf 01 ui Ordering.CartScreen',
  'tf 02 cmd AddItem ->> 01 [[AddItemData]]',
  'rf 03 evt ItemAdded ->> 02 `json`{ "a": 1 }',
  'entity Item',
  'data AddItemData {',
  '  sku: x',
  '}',
  'gwt 03 given evt Item then evt Item',
  '',
].join('\n');

function labels(src: string): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  const walk = (n: AstNode) => {
    out.push([n.id, n.labelRange && src.slice(n.labelRange.start, n.labelRange.end)]);
    for (const c of n.children ?? []) walk(c);
  };
  for (const n of parseEventModel(src).ast.children) walk(n);
  return out;
}

describe('event modeling label ranges (D944)', () => {
  it('gives frames their names as labels, nothing else', () => {
    expect(labels(SRC)).toEqual([
      ['eventmodeling', undefined],
      ['frame:01', 'Ordering.CartScreen'],
      ['frame:02', 'AddItem'],
      ['relation:01->02', undefined],
      ['frame:03', 'ItemAdded'],
      ['relation:02->03', undefined],
      ['entity:Item', undefined],
      ['data:AddItemData', undefined],
      ['gwt:03', undefined],
    ]);
  });
});
