import { describe, expect, it } from 'vitest';
import { CORE_DEFAULTS, resolveConfig } from '@mermaid-js/core/config';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme, type Theme } from '@mermaid-js/core/theme';
import { flowchartConfigDefaults } from '../generated/config-defaults.ts';
import { parseFlowchart } from '../index.ts';
import { flowchart } from '../plugin.ts';
import type { FlowRenderContext } from './context.ts';
import { nesting } from './nesting.ts';
import { prepare, type Prepared } from './prepare.ts';

const of = (src: string) => nesting(parseFlowchart(src).model, 'TB');

let cachedTheme: Theme | undefined;

async function prepared(src: string): Promise<Prepared> {
  const config = resolveConfig(CORE_DEFAULTS, {}, undefined, [], {
    flowchart: flowchartConfigDefaults,
  } as never);
  cachedTheme ??= createTheme(await loadTheme('default'), { diagram: flowchart.theme });
  const ctx: FlowRenderContext = {
    config,
    measurer: tableMeasurer,
    theme: cachedTheme,
    warn: () => undefined,
  };
  return prepare(parseFlowchart(src).model, ctx);
}

function hasParentCycle(parents: ReadonlyMap<string, string | undefined>): boolean {
  for (const id of parents.keys()) {
    const seen = new Set<string>();
    for (let cur: string | undefined = id; cur !== undefined; cur = parents.get(cur)) {
      if (seen.has(cur)) return true;
      seen.add(cur);
    }
  }
  return false;
}

describe('nesting depth and flow direction', () => {
  it('puts every id at depth 0 in the diagram direction without subgraphs', () => {
    const n = of('flowchart LR\nA --> B');
    for (const id of ['A', 'B', 'A', 'unknown']) {
      expect(n.depthOf(id), id).toBe(0);
      expect(n.flowDir(id), id).toBe('TB');
    }
  });

  it('counts the clusters around an id and takes the nearest own direction, in any order', () => {
    const src = [
      'flowchart TB',
      'subgraph S1',
      '  direction LR',
      '  subgraph S2',
      '    subgraph S3',
      '      direction RL',
      '      C',
      '    end',
      '    B',
      '  end',
      '  A',
      'end',
      'D',
    ].join('\n');
    const want: Record<string, [number, string]> = {
      C: [3, 'RL'],
      S3: [2, 'LR'],
      B: [2, 'LR'],
      S2: [1, 'LR'],
      A: [1, 'LR'],
      S1: [0, 'TB'],
      D: [0, 'TB'],
    };
    // Leaf first and root first fill the memo differently; each id is asked twice.
    for (const order of [Object.keys(want), Object.keys(want).reverse()]) {
      const n = of(src);
      for (const id of [...order, ...order])
        expect([n.depthOf(id), n.flowDir(id)], id).toEqual(want[id]);
    }
  });
});

describe('subgraph containment cycles (D872, mermaid-js/mermaid#8947)', () => {
  it('does not nest a subgraph inside its own descendant', async () => {
    const src = 'flowchart TD\nsubgraph A\n  subgraph B\n    A\n  end\nend';
    const n = of(src);
    expect(hasParentCycle(n.sgParent)).toBe(false);
    expect(hasParentCycle(n.parentOf)).toBe(false);
    expect(n.sgParent.get('B')).toBe('A');
    expect(n.sgParent.get('A')).toBeUndefined();
    expect(n.parentOf.get('B')).toBe('A');
    expect(n.parentOf.get('A')).toBeUndefined();

    const p = await prepared(src);
    const groupParents = new Map(p.graph.groups.map((g) => [g.id, g.parent]));
    expect(hasParentCycle(groupParents)).toBe(false);
    expect(groupParents.get('A')).toBeUndefined();
    expect(groupParents.get('B')).toBe('A');
  });

  it('does not let two subgraphs contain each other (last closed keeps its members)', async () => {
    const src = 'flowchart TD\nsubgraph A\n  B\nend\nsubgraph B\n  A\nend';
    const n = of(src);
    expect(hasParentCycle(n.sgParent)).toBe(false);
    expect(hasParentCycle(n.parentOf)).toBe(false);
    expect(n.sgParent.get('A')).toBe('B');
    expect(n.sgParent.get('B')).toBeUndefined();
    expect(n.parentOf.get('A')).toBe('B');
    expect(n.parentOf.get('B')).toBeUndefined();

    const p = await prepared(src);
    const groupParents = new Map(p.graph.groups.map((g) => [g.id, g.parent]));
    expect(hasParentCycle(groupParents)).toBe(false);
    expect(groupParents.get('A')).toBe('B');
    expect(groupParents.get('B')).toBeUndefined();
  });

  it('keeps every node, subgraph and edge when breaking a containment cycle', async () => {
    const src = [
      'flowchart TD',
      'subgraph A',
      '  a1',
      '  subgraph B',
      '    A',
      '    b1',
      '  end',
      'end',
      'subgraph C',
      '  D',
      '  c1',
      'end',
      'subgraph D',
      '  C',
      '  d1',
      'end',
      'a1 --> b1',
      'c1 --> d1',
      'A --> D',
    ].join('\n');
    const p = await prepared(src);
    const groupParents = new Map(p.graph.groups.map((g) => [g.id, g.parent]));
    expect(hasParentCycle(groupParents)).toBe(false);
    expect([...groupParents.entries()]).toEqual([
      ['A', undefined],
      ['D', undefined],
      ['B', 'A'],
      ['C', 'D'],
    ]);
    expect(p.graph.nodes.map((node) => node.id).sort()).toEqual(['a1', 'b1', 'c1', 'd1']);
    expect(p.graph.edges.map((e) => [e.source, e.target])).toEqual([
      ['a1', 'b1'],
      ['c1', 'd1'],
      ['A', 'D'],
    ]);
  });

  it('keeps one collapsed subgraph visible when two collapsed subgraphs contain each other', async () => {
    const src = [
      'flowchart TD',
      'subgraph C',
      '  D',
      '  x',
      'end',
      'subgraph D',
      '  C',
      '  y',
      'end',
      'C@{ view: collapsed }',
      'D@{ view: collapsed }',
      'x --> y',
    ].join('\n');
    const n = of(src);
    expect(hasParentCycle(n.sgParent)).toBe(false);
    expect(n.sgParent.get('C')).toBe('D');
    expect(n.sgParent.get('D')).toBeUndefined();

    const p = await prepared(src);
    const ids = [...p.groups, ...p.nodes].map((v) => v.id);
    expect(ids).toEqual(['D']);
    expect(p.groups).toEqual([]);
    expect(p.nodes.find((v) => v.id === 'D')?.shape).toBe('collapsedGroup');
    expect(p.nodes.find((v) => v.id === 'D')?.parent).toBeUndefined();
  });

  it('does not hide an expanded ancestor when a collapsed descendant references it', async () => {
    const src = [
      'flowchart TD',
      'subgraph A',
      '  a1',
      '  subgraph B',
      '    A',
      '    b1',
      '  end',
      'end',
      'B@{ view: collapsed }',
    ].join('\n');
    const n = of(src);
    expect(hasParentCycle(n.sgParent)).toBe(false);
    expect(n.sgParent.get('B')).toBe('A');
    expect(n.sgParent.get('A')).toBeUndefined();

    const p = await prepared(src);
    const ids = [...p.groups, ...p.nodes].map((v) => v.id);
    expect(ids).toContain('A');
    expect(ids).toContain('a1');
    expect(ids).toContain('B');
    expect(ids).not.toContain('b1');
    expect(p.views.get('A')?.group).toBe(true);
    expect(p.views.get('A')?.parent).toBeUndefined();
    expect(p.views.get('B')?.parent).toBe('A');
    expect(p.views.get('B')?.shape).toBe('collapsedGroup');
    expect(p.views.get('a1')?.parent).toBe('A');
  });

  it('does not hide an expanded sibling when a mutually nested collapsed subgraph references it', async () => {
    const src = [
      'flowchart TD',
      'subgraph C',
      '  D',
      '  x',
      'end',
      'subgraph D',
      '  C',
      '  y',
      'end',
      'C@{ view: collapsed }',
    ].join('\n');
    const n = of(src);
    expect(hasParentCycle(n.sgParent)).toBe(false);
    expect(n.sgParent.get('C')).toBe('D');
    expect(n.sgParent.get('D')).toBeUndefined();

    const p = await prepared(src);
    const ids = [...p.groups, ...p.nodes].map((v) => v.id);
    expect(ids).toContain('D');
    expect(ids).toContain('C');
    expect(ids).toContain('y');
    expect(ids).not.toContain('x');
    expect(p.views.get('D')?.group).toBe(true);
    expect(p.views.get('D')?.parent).toBeUndefined();
    expect(p.views.get('C')?.parent).toBe('D');
    expect(p.views.get('C')?.shape).toBe('collapsedGroup');
    expect(p.views.get('y')?.parent).toBe('D');
  });

  it('breaks a 3-subgraph containment cycle across multiple hops', async () => {
    const src = [
      'flowchart TD',
      'subgraph A',
      '  B',
      'end',
      'subgraph B',
      '  C',
      'end',
      'subgraph C',
      '  A',
      'end',
    ].join('\n');
    const n = of(src);
    expect(hasParentCycle(n.sgParent)).toBe(false);
    expect(hasParentCycle(n.parentOf)).toBe(false);
    // Closing order is [A, B, C]; walking reverse sets A->C, C->B, then skips B->A (2-hop cycle).
    expect(n.sgParent.get('A')).toBe('C');
    expect(n.sgParent.get('C')).toBe('B');
    expect(n.sgParent.get('B')).toBeUndefined();
    expect(n.parentOf.get('A')).toBe('C');
    expect(n.parentOf.get('C')).toBe('B');
    expect(n.parentOf.get('B')).toBeUndefined();

    const p = await prepared(src);
    const groupParents = new Map(p.graph.groups.map((g) => [g.id, g.parent]));
    expect(hasParentCycle(groupParents)).toBe(false);
    expect(groupParents.get('A')).toBe('C');
    expect(groupParents.get('C')).toBe('B');
    expect(groupParents.get('B')).toBeUndefined();
  });

  it('never parents a visible subgraph under a collapsed leaf subgraph when cycles overlap', async () => {
    const src = [
      'flowchart TD',
      'subgraph W',
      '  K',
      'end',
      'subgraph K',
      '  Z',
      'end',
      'subgraph S',
      '  K',
      'end',
      'subgraph Z',
      '  S',
      'end',
      'K@{ view: collapsed }',
      'Z@{ view: collapsed }',
    ].join('\n');
    // Also exercise the direct-model case where both W and S list K (the parser drops duplicate
    // members, so add K back to S to assert nesting() never lets parentOf diverge from sgParent).
    const model = parseFlowchart(src).model;
    model.subgraphs.find((sg) => sg.id === 'S')!.nodes.push('K');
    const n = nesting(model, 'TB');
    expect(hasParentCycle(n.sgParent)).toBe(false);
    expect(hasParentCycle(n.parentOf)).toBe(false);
    expect(n.sgParent.get('K')).toBe('W');
    expect(n.sgParent.get('Z')).toBeUndefined();
    expect(n.parentOf.get('K')).toBe('W');
    expect(n.parentOf.get('Z')).toBeUndefined();

    const config = resolveConfig(CORE_DEFAULTS, {}, undefined, [], {
      flowchart: flowchartConfigDefaults,
    } as never);
    cachedTheme ??= createTheme(await loadTheme('default'), { diagram: flowchart.theme });
    const p = prepare(model, {
      config,
      measurer: tableMeasurer,
      theme: cachedTheme,
      warn: () => undefined,
    });
    const groupIds = new Set(p.graph.groups.map((g) => g.id));
    for (const item of [...p.graph.groups, ...p.graph.nodes]) {
      if (item.parent !== undefined) expect(groupIds.has(item.parent), item.id).toBe(true);
    }
    expect(p.views.get('W')?.group).toBe(true);
    expect(p.views.get('K')?.parent).toBe('W');
    expect(p.views.get('K')?.shape).toBe('collapsedGroup');
    expect(p.views.get('Z')?.parent).toBeUndefined();
    expect(p.views.get('Z')?.shape).toBe('collapsedGroup');
    expect(p.views.has('S')).toBe(false);
  });
});
