import { describe, expect, it } from 'vitest';
import { FlowDB } from './flowDb.js';
import flow from './parser/flowParser.js';

const layoutNodes = (text: string) => {
  const flowDb = new FlowDB();
  flowDb.setGen('gen-2');
  flow.parser.yy = flowDb;
  flow.parser.parse(text);
  return flowDb.getData().nodes;
};

const parentOf = (text: string) =>
  new Map(layoutNodes(text).map((node) => [node.id, node.parentId]));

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

    // Both lists look the same as a nested declaration, so the rule is the one nesting
    // uses: the subgraph that closes last keeps its members.
    expect(parents.get('A')).toBe('B');
    expect(parents.get('B')).toBeUndefined();
    expect(hasParentCycle(parents)).toBe(false);
  });

  it('keeps one collapsed subgraph visible when two collapsed subgraphs contain each other', () => {
    const nodes = layoutNodes(
      'flowchart TD\nsubgraph C\n  D\n  x\nend\nsubgraph D\n  C\n  y\nend\nC@{ view: collapsed }\nD@{ view: collapsed }\nx --> y'
    );
    const ids = nodes.map((node) => node.id);

    expect(ids).toContain('D');
    expect(ids).not.toContain('C');
    expect(nodes.find((node) => node.id === 'D')?.shape).toBe('collapsedGroup');
  });

  it('does not hide an expanded ancestor when a collapsed descendant references it', () => {
    const nodes = layoutNodes(
      'flowchart TD\nsubgraph A\n  a1\n  subgraph B\n    A\n    b1\n  end\nend\nB@{ view: collapsed }'
    );
    const ids = nodes.map((node) => node.id);

    expect(ids).toContain('A');
    expect(ids).toContain('a1');
    expect(ids).toContain('B');
    expect(ids).not.toContain('b1');
    expect(nodes.find((node) => node.id === 'A')?.isGroup).toBe(true);
    expect(nodes.find((node) => node.id === 'B')?.parentId).toBe('A');
    expect(nodes.find((node) => node.id === 'B')?.shape).toBe('collapsedGroup');
    expect(nodes.find((node) => node.id === 'a1')?.parentId).toBe('A');
  });

  it('does not hide an expanded sibling when a mutually nested collapsed subgraph references it', () => {
    const nodes = layoutNodes(
      'flowchart TD\nsubgraph C\n  D\n  x\nend\nsubgraph D\n  C\n  y\nend\nC@{ view: collapsed }'
    );
    const ids = nodes.map((node) => node.id);

    expect(ids).toContain('D');
    expect(ids).toContain('C');
    expect(ids).toContain('y');
    expect(ids).not.toContain('x');
    expect(nodes.find((node) => node.id === 'D')?.isGroup).toBe(true);
    expect(nodes.find((node) => node.id === 'C')?.parentId).toBe('D');
    expect(nodes.find((node) => node.id === 'y')?.parentId).toBe('D');
  });
});
