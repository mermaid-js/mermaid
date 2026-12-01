import { describe, expect, it } from 'vitest';
// @ts-expect-error No types available for JISON
import { parser } from './parser/erDiagram.jison';
import { ErDB } from './erDb.js';

const parentOf = (text: string) => {
  const erDb = new ErDB();
  parser.yy = erDb;
  parser.parse(text);
  return new Map(erDb.getData().nodes.map((node) => [node.id, node.parentId]));
};

const hasParentCycle = (parents: Map<string, string | undefined>) =>
  [...parents.keys()].some((id) => {
    const seen = new Set<string>();
    for (
      let current: string | undefined = id;
      current !== undefined;
      current = parents.get(current)
    ) {
      if (seen.has(current)) {
        return true;
      }
      seen.add(current);
    }
    return false;
  });

describe('ER subgraph containment cycles', () => {
  it('does not make a subgraph its own parent', () => {
    const parents = parentOf('erDiagram\nsubgraph A\n  A ||--o{ B : has\nend');

    expect(parents.get('A')).toBeUndefined();
    expect(parents.get('entity-B-1')).toBe('A');
    expect(hasParentCycle(parents)).toBe(false);
  });

  it('does not nest a subgraph inside its own descendant', () => {
    const parents = parentOf('erDiagram\nsubgraph A\n  subgraph B\n    A\n  end\nend');

    expect(parents.get('B')).toBe('A');
    expect(parents.get('A')).toBeUndefined();
    expect(hasParentCycle(parents)).toBe(false);
  });

  it('does not let two sibling subgraphs contain each other', () => {
    const parents = parentOf(
      'erDiagram\nsubgraph C\n  D\n  E ||--o{ F : has\nend\nsubgraph D\n  C\nend'
    );

    expect(parents.get('C')).toBe('D');
    expect(parents.get('D')).toBeUndefined();
    expect(hasParentCycle(parents)).toBe(false);
  });
});
