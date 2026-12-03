// Flowchart subgraphs that list each other (mermaid-js/mermaid#8947, mermaid-js/mermaid-v13#1646,
// D871): both the default layout and ELK must render without error or warning and receive the same
// acyclic subgraph parents.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  layered,
  validateLayout,
  type LayoutContext,
  type LayoutGraph,
  type LayoutModel,
} from '@mermaid-js/core/layout';
import elkLayouts from '@mermaid-js/layout-elk';
import { createMermaid, type Warning } from 'mermaid';
import { REPO_ROOT } from './index.ts';

const FIXTURE = readFileSync(
  join(REPO_ROOT, 'e2e/diagrams/flowchart/nightly-check/subgraph-containment-cycle.mmd'),
  'utf8'
);

interface Rendered {
  svg: string;
  warnings: Warning[];
  graph: LayoutGraph;
  model: LayoutModel;
}

async function renderWith(source: string, layout: 'default' | 'elk'): Promise<Rendered> {
  let captured: { graph: LayoutGraph; model: LayoutModel } | undefined;
  const m = createMermaid();
  m.initialize({
    deterministic: true,
    ...(layout === 'elk' ? { layout: 'elk' } : {}),
  });
  if (layout === 'elk') {
    m.registerLayoutLoaders(
      elkLayouts.map((l) => ({
        ...l,
        loader: async () => {
          const engine = await l.loader();
          return (graph: LayoutGraph, ctx?: LayoutContext) => {
            const model = engine(graph, ctx);
            captured = { graph, model };
            return model;
          };
        },
      }))
    );
  } else {
    m.registerLayoutLoaders([
      {
        name: 'layered',
        loader: () =>
          Promise.resolve((graph: LayoutGraph) => {
            const model = layered(graph);
            captured = { graph, model };
            return model;
          }),
      },
    ]);
  }
  const { svg, warnings } = await m.render('mermaid-0', source);
  expect(captured, `${layout} layout should run`).toBeDefined();
  return { svg, warnings, ...captured! };
}

function groupParents(graph: LayoutGraph): Record<string, string | undefined> {
  return Object.fromEntries(
    [...graph.groups].sort((a, b) => a.id.localeCompare(b.id)).map((g) => [g.id, g.parent])
  );
}

describe('flowchart subgraph containment cycles at the public render seam (#1646, D871)', () => {
  const cases: readonly (readonly [string, string, Record<string, string | undefined>])[] = [
    [
      'subgraph nested inside its own descendant',
      'flowchart TD\nsubgraph A\n  subgraph B\n    A\n  end\nend',
      { A: undefined, B: 'A' },
    ],
    [
      'two sibling subgraphs that list each other',
      'flowchart TD\nsubgraph C\n  D\nend\nsubgraph D\n  C\nend',
      { C: 'D', D: undefined },
    ],
    ['the #8947 regression fixture', FIXTURE, { A: undefined, B: 'A', C: 'D', D: undefined }],
  ];

  it.each(cases)(
    '%s renders with no error or warning and identical parents under default and ELK',
    async (_, source, expectedParents) => {
      const def = await renderWith(source, 'default');
      const elk = await renderWith(source, 'elk');

      for (const [name, res] of [
        ['default', def],
        ['elk', elk],
      ] as const) {
        expect(res.svg.startsWith('<svg '), name).toBe(true);
        expect(res.warnings, name).toEqual([]);
        expect(validateLayout(res.graph, res.model), name).toEqual([]);
        expect(groupParents(res.graph), name).toEqual(expectedParents);
      }
      expect(groupParents(elk.graph)).toEqual(groupParents(def.graph));
    }
  );

  it('keeps rendering a self-listing subgraph cleanly under both layouts', async () => {
    const source = 'flowchart TD\nsubgraph A\n  A\nend';
    for (const layout of ['default', 'elk'] as const) {
      const res = await renderWith(source, layout);
      expect(res.svg.startsWith('<svg '), layout).toBe(true);
      expect(res.warnings, layout).toEqual([]);
      expect(groupParents(res.graph), layout).toEqual({ A: undefined });
    }
  });

  it('never parents a visible subgraph under a collapsed leaf subgraph under default or ELK', async () => {
    const source = [
      'flowchart TD',
      '  subgraph W',
      '    K',
      '  end',
      '  subgraph K',
      '    Z',
      '  end',
      '  subgraph S',
      '    K',
      '  end',
      '  subgraph Z',
      '    S',
      '  end',
      '  K@{ view: collapsed }',
      '  Z@{ view: collapsed }',
    ].join('\n');
    const def = await renderWith(source, 'default');
    const elk = await renderWith(source, 'elk');

    for (const [name, res] of [
      ['default', def],
      ['elk', elk],
    ] as const) {
      expect(res.svg.startsWith('<svg '), name).toBe(true);
      expect(res.warnings, name).toEqual([]);
      expect(validateLayout(res.graph, res.model), name).toEqual([]);
      const groupIds = new Set(res.graph.groups.map((g) => g.id));
      for (const item of [...res.graph.groups, ...res.graph.nodes]) {
        if (item.parent !== undefined) {
          expect(groupIds.has(item.parent), `${name}:${item.id}`).toBe(true);
        }
      }
    }
    expect(groupParents(elk.graph)).toEqual(groupParents(def.graph));
    expect(elk.graph.nodes.map((n) => [n.id, n.parent])).toEqual(
      def.graph.nodes.map((n) => [n.id, n.parent])
    );
  });
});

describe('state, ER and class containment-cycle inputs from #8947 still render under both layouts', () => {
  const inputs: readonly (readonly [string, string])[] = [
    [
      'state composite nested in itself',
      [
        'stateDiagram-v2',
        '  state Test {',
        '    [*] --> Thing',
        '    Test',
        '  }',
        '  state A {',
        '    state B {',
        '      A',
        '    }',
        '  }',
      ].join('\n'),
    ],
    [
      'state colliding with synthetic note group ids',
      [
        'stateDiagram-v2',
        '  state "x" as A----note-0 {',
        '    state "y" as A----parent',
        '  }',
        '  A',
        '  note right of A : hello',
      ].join('\n'),
    ],
    [
      'ER self-listing subgraph',
      ['erDiagram', '  subgraph A', '    A ||--o{ B : has', '  end'].join('\n'),
    ],
    [
      'ER nested and mutual subgraphs',
      [
        'erDiagram',
        '  subgraph A',
        '    subgraph B',
        '      A',
        '    end',
        '  end',
        '  subgraph C',
        '    D',
        '    E ||--o{ F : has',
        '  end',
        '  subgraph D',
        '    C',
        '  end',
      ].join('\n'),
    ],
    [
      'class namespaces sharing a name with a class',
      [
        'classDiagram',
        '  namespace A {',
        '    class A',
        '    class B',
        '  }',
        '  namespace C {',
        '    namespace D {',
        '      class C',
        '    }',
        '  }',
        '  A --> B',
      ].join('\n'),
    ],
  ];

  it.each(inputs)('%s renders cleanly under both default and ELK layouts', async (_, source) => {
    for (const layout of ['default', 'elk'] as const) {
      const res = await renderWith(source, layout);
      expect(res.svg.startsWith('<svg '), layout).toBe(true);
      expect(res.warnings, layout).toEqual([]);
    }
  });
});
