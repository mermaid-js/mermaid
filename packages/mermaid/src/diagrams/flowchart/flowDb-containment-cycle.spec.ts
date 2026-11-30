import { describe, expect, it } from 'vitest';
import { FlowDB } from './flowDb.js';
import flow from './parser/flowParser.js';

const parentOf = (text: string) => {
  const flowDb = new FlowDB();
  flowDb.setGen('gen-2');
  flow.parser.yy = flowDb;
  flow.parser.parse(text);
  return new Map(flowDb.getData().nodes.map((node) => [node.id, node.parentId]));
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

describe('flowchart subgraph containment cycles', () => {
  it('does not nest a subgraph inside its own descendant', () => {
    const parents = parentOf('flowchart TD\nsubgraph A\n  subgraph B\n    A\n  end\nend');

    expect(parents.get('B')).toBe('A');
    expect(parents.get('A')).toBeUndefined();
    expect(hasParentCycle(parents)).toBe(false);
  });

  it('does not let two subgraphs contain each other', () => {
    const parents = parentOf('flowchart TD\nsubgraph A\n  B\nend\nsubgraph B\n  A\nend');

    expect(hasParentCycle(parents)).toBe(false);
  });
});
