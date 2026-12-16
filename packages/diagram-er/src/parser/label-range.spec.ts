/**
 * Label ranges (D944): the span of the text each element draws as its label, as the user would
 * retype it. Entity and subgraph ids are names other statements refer to, so they have none.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseEr } from '../testing.ts';

const src = [
  'erDiagram',
  '  CUSTOMER["Customer"] {',
  '    string id PK "the key"',
  '  }',
  '  CUSTOMER ||--o{ ORDER : places',
  '  ORDER ||--|{ "LINE-ITEM" : "contains"',
  '  ORDER }|..|{ ADDRESS : " ships to "',
  '  ORDER ||--|| BILL : "`**md**`"',
  '  ORDER [Order]',
  '  ORDER [Ignored]',
  '  A ||--o{ B : ""',
  '  subgraph G [My group]',
  '    X',
  '  end',
  '  subgraph H ["Quoted title"]',
  '    Y',
  '  end',
  '  subgraph K',
  '    Z',
  '  end',
].join('\n');

const { ast, diagnostics } = parseEr(src);
const labels = new Map<string, string | undefined>();
const walk = (n: AstNode) => {
  labels.set(n.id, n.labelRange && src.slice(n.labelRange.start, n.labelRange.end));
  for (const c of n.children ?? []) walk(c);
};
ast.children.forEach(walk);

describe('ER label ranges (D944)', () => {
  it('parses cleanly', () => expect(diagnostics).toEqual([]));

  it.each([
    ['n:CUSTOMER', 'Customer'],
    ['a:CUSTOMER.id', 'id'],
    ['e:CUSTOMER>ORDER', 'places'],
    ['e:ORDER>LINE-ITEM', 'contains'],
    ['e:ORDER>ADDRESS', 'ships to'],
    ['e:ORDER>BILL', '**md**'],
    ['n:ORDER@5', 'Order'],
    ['e:A>B', ''],
    ['s:G', 'My group'],
    ['s:H', 'Quoted title'],
  ])('%s draws %j', (id, label) => expect(labels.get(id)).toBe(label));

  it.each([
    ['n:CUSTOMER@2', 'an entity name'],
    ['n:ORDER', 'an entity name'],
    ['n:ORDER@6', 'a second alias, which is not drawn'],
    ['s:K', 'a subgraph id'],
    ['n:X', 'an entity name'],
  ])('%s has none (%s)', (id) => {
    expect(labels.has(id)).toBe(true);
    expect(labels.get(id)).toBeUndefined();
  });
});
