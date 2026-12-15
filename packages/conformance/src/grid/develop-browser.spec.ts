// develop's browser spec for the grid layout (`e2e/rendering/grid/pr-check/grid-layout.spec.ts`
// at a9d92c6abe, by timmy-wright), re-expressed through the public render in Node (spec
// mermaid-js/mermaid-v13#1648, seam 1; ticket G4 mermaid-js/mermaid-v13#1652). None of its
// checks needs a browser: each reads the SVG `render()` returns or the error it rejects with.
//
// What is not here: clicking a callback node and seeing the callback run is
// the interactions plugin's behaviour, covered by its own browser spec; here the node is marked
// `clickable` and, without the plugin, `CALLBACK_IGNORED` says the call is dropped. develop's
// corpus spec (medium3 with `redux`/`neo`) depends on `look`, which v13 removed (D153); every
// grid fixture is rendered by `fixtures.spec.ts` instead. develop's looks spec (classic,
// hand-drawn, neo screenshots) is not ported either, for the same reason (spec
// mermaid-js/mermaid-v13#1648, "Looks").
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import gridLayouts from '@mermaid-js/layout-grid';
import { MermaidError, createMermaid } from 'mermaid';
import { REPO_ROOT } from '../index.ts';

const fixture = (path: string): Promise<string> =>
  readFile(join(REPO_ROOT, 'e2e/diagrams/grid', path), 'utf8');

/** `source` with `layout: grid` and `config` lines in its front matter. */
const gridSource = (body: string, ...config: string[]): string =>
  ['---', 'config:', '  layout: grid', ...config.map((l) => `  ${l}`), '---', body].join('\n');

async function render(source: string, config: Record<string, unknown> = {}) {
  const m = createMermaid();
  m.registerLayoutLoaders(gridLayouts);
  m.initialize({ deterministic: true, ...config });
  return m.render('grid-0', source);
}

/** develop's `assertFiniteViewBox` and `assertFiniteEdgePaths`: no NaN or Infinity anywhere. */
function finite(svg: string): void {
  const box = /viewBox="([^"]+)"/.exec(svg)?.[1]?.split(' ').map(Number) ?? [];
  expect(box).toHaveLength(4);
  for (const n of box) expect(Number.isFinite(n)).toBe(true);
  expect(svg).not.toMatch(/NaN|Infinity/);
  expect(edgePaths(svg).length).toBeGreaterThan(0);
}

/** Every edge line's path data. */
const edgePaths = (svg: string): string[] =>
  [
    // A line in an edge's group (flowchart, class, state, ER, use case) …
    ...[...svg.matchAll(/<g class="(?:edge|transition|relation)[^"]*"[^>]*><path d="([^"]+)"/g)],
    // … or a line that carries the edge's classes itself (agentflow, requirement).
    ...[
      ...svg.matchAll(
        /<path class="[^"]*(?:flowchart-link|relationshipLine)[^"]*"[^>]* d="([^"]+)"/g
      ),
    ],
  ].map((m) => m[1]!);

/**
 * Where a node is drawn: the translate of its group, else the first label position inside it
 * (mindmap draws its nodes in place). Good enough to order nodes along an axis.
 */
function at(svg: string, id: string): { x: number; y: number } {
  const start = svg.search(new RegExp(`<g class="[^"]*node[^"]*" data-id="${id}"`));
  expect(start, id).toBeGreaterThanOrEqual(0);
  const tag = svg.slice(start, svg.indexOf('>', start));
  const m =
    /translate\(([-\d.]+),([-\d.]+)\)/.exec(tag) ??
    /<text[^>]* x="([-\d.]+)" y="([-\d.]+)"/.exec(svg.slice(start));
  return { x: Number(m![1]), y: Number(m![2]) };
}

describe("develop's grid browser spec, through the public render", () => {
  for (const [coordinate, received] of [
    ['0.5', '0.5 (number)'],
    ['first', '"first" (string)'],
  ] as const) {
    it(`rejects an invalid placement ${coordinate} with GRID_INVALID_COORDINATE`, async () => {
      const source = gridSource(
        `flowchart TB\n  A["Invalid placement"]@{ row: ${coordinate}, column: 1 }`
      );
      const error = await render(source).then(
        () => undefined,
        (e: unknown) => e
      );
      expect(error).toBeInstanceOf(MermaidError);
      const message = `Invalid row for placement "A": expected a safe integer; received ${received}.`;
      expect((error as MermaidError).diagnostics).toEqual([
        expect.objectContaining({ code: 'GRID_INVALID_COORDINATE', message }),
      ]);
    });
  }

  it('orders negative, zero and positive tracks before automatic placement', async () => {
    const { svg } = await render(
      gridSource(
        'flowchart TB\n  Negative@{ row: -5, column: -3 } --> Zero\n  Zero --> Automatic',
        'grid:',
        '  placements:',
        '    Zero: { row: 0, column: 0 }'
      )
    );
    finite(svg);
    const negative = at(svg, 'Negative');
    const zero = at(svg, 'Zero');
    const automatic = at(svg, 'Automatic');
    expect(negative.x).toBeLessThan(zero.x);
    expect(negative.y).toBeLessThan(zero.y);
    expect(zero.x).toBeLessThan(automatic.x);
    expect(zero.y).toBeLessThan(automatic.y);
  });

  it('keeps accessibility text, links, callbacks and inline placement order on a flowchart', async () => {
    const source = (await fixture('pr-check/07-flowchart-inline-placement.mmd')).replace(
      'flowchart TB\n',
      'flowchart TB\n  accTitle: Grid flowchart\n  accDescr: Flowchart rendered with the built-in grid layout.\n'
    );
    const r = await render(source, { securityLevel: 'loose' });
    finite(r.svg);
    expect(r.svg).toMatch(/aria-roledescription="flowchart"/);
    expect(r.svg).toMatch(/<title[^>]*>Grid flowchart<\/title>/);
    expect(r.svg).toMatch(/<desc[^>]*>Flowchart rendered with the built-in grid layout\.<\/desc>/);
    expect(r.svg.match(/<a /g)).toHaveLength(1);
    expect(r.svg).toMatch(/class="node default clickable" data-id="D"/);
    expect(r.warnings.map((w) => w.code)).toContain('CALLBACK_IGNORED');
    expect(at(r.svg, 'A').y).toBeLessThan(at(r.svg, 'B').y);
  });

  const oneColumn: Record<string, string> = {
    agentflow: 'agentflow-beta TB\n  a["Start"]\n  b["Review"]\n  a --> b',
    class: 'classDiagram\n  class A\n  class B\n  A --> B',
    state: 'stateDiagram-v2\n  [*] --> A\n  A --> B',
    er: 'erDiagram\n  CUSTOMER ||--o{ ORDER : places',
    requirement: [
      'requirementDiagram',
      '  requirement checkout_req {',
      '    id: 1',
      '    text: Orders must be payable online.',
      '    risk: high',
      '    verifymethod: test',
      '  }',
      '  element checkout_service {',
      '    type: service',
      '  }',
      '  checkout_service - satisfies -> checkout_req',
    ].join('\n'),
    usecase: 'usecase-beta\ndirection TB\nactor Customer\nLogin("Sign in")\nCustomer --> Login',
  };
  for (const [name, body] of Object.entries(oneColumn)) {
    it(`draws ${name} with grid.columns 1, in one column`, async () => {
      const { svg } = await render(gridSource(body, 'grid:', '  columns: 1'));
      finite(svg);
    });
  }

  const authored = [
    {
      name: 'class',
      left: 'ClassTwo',
      right: 'ClassOne',
      body: 'classDiagram\n  class ClassOne["First class"]\n  class ClassTwo["Second class"]\n  ClassOne --> ClassTwo',
      placements: ['ClassOne: { row: 1, column: 2 }', 'ClassTwo: { row: 1, column: 1 }'],
    },
    {
      name: 'state',
      left: 'Review',
      right: 'Draft',
      body: 'stateDiagram-v2\n  state "Draft state" as Draft\n  state "Review state" as Review\n  Draft --> Review',
      placements: ['Draft: { row: 1, column: 2 }', 'Review: { row: 1, column: 1 }'],
    },
    {
      name: 'requirement',
      left: 'checkout_service',
      right: 'checkout_req',
      body: oneColumn.requirement!,
      placements: [
        'checkout_req: { row: 1, column: 2 }',
        'checkout_service: { row: 1, column: 1 }',
      ],
    },
    {
      name: 'use case',
      left: 'Login',
      right: 'Customer',
      body: 'usecase-beta\n  actor Customer\n  Login("Sign in")\n  Customer --> Login',
      placements: ['Customer: { row: 1, column: 2 }', 'Login: { row: 1, column: 1 }'],
    },
  ];
  for (const c of authored) {
    it(`places ${c.name} items by the ids their author wrote`, async () => {
      const placements = c.placements.map((p) => `    ${p}`);
      const { svg } = await render(gridSource(c.body, 'grid:', '  placements:', ...placements));
      finite(svg);
      expect(at(svg, c.left).x).toBeLessThan(at(svg, c.right).x);
    });
  }

  it('places ER entities in the rows and columns of their authored ids', async () => {
    const { svg } = await render(await fixture('pr-check/05-er-authored-placement-ids.mmd'));
    finite(svg);
    expect(at(svg, 'CUSTOMER').x).toBeLessThan(at(svg, 'ORDER').x);
    expect(at(svg, 'ORDER').x).toBeLessThan(at(svg, 'LINE_ITEM').x);
    expect(at(svg, 'ORDER').y).toBeLessThan(at(svg, 'PAYMENT').y);
  });

  it('places mindmap nodes in the rows and columns of their authored ids', async () => {
    const { svg } = await render(
      await fixture('nightly-check/10-mindmap-authored-placement-ids.mmd')
    );
    expect(svg).not.toMatch(/NaN|Infinity/);
    const [root, plan, build, test, deploy] = ['root', 'Plan', 'Build', 'Test', 'Deploy'].map(
      (id) => at(svg, `n:${id}`)
    );
    expect(plan!.x).toBeLessThan(root!.x);
    expect(root!.x).toBeLessThan(test!.x);
    expect(plan!.y).toBeLessThan(root!.y);
    expect(root!.y).toBeLessThan(build!.y);
    expect(build!.y).toBeCloseTo(deploy!.y, 0);
  });

  it('draws a flowchart with SVG labels', async () => {
    const source = gridSource(
      'flowchart TB\n  A -->|next| B\n  B -->|finish| C',
      'htmlLabels: false',
      'grid:',
      '  columns: 1'
    );
    finite((await render(source)).svg);
  });

  it('keeps group titles, HTML labels, loops and parallel routes apart', async () => {
    const body = [
      'flowchart LR',
      '  subgraph G["Group"]',
      '    M["Member"]@{ row: 1, column: 1 }',
      '  end',
      '  G@{ row: 1, column: 1 }',
      '  O["Outside"]@{ row: 2, column: 4 }',
      '  Loop["Loop"]@{ row: 1, column: 5 }',
      '  Source([Source])@{ row: 2, column: 5 }',
      '  Target([Target])@{ row: 2, column: 6 }',
      '  G --> M',
      '  M --> G',
      '  M -->|<b>HTML label</b>| O',
      '  O --> M',
      '  Loop --> Loop',
      '  Loop --> Loop',
      '  Loop --> Loop',
      '  Source --> Target',
      '  Source --> Target',
      '  Source --> Target',
      '  Target --> Source',
    ].join('\n');
    const { svg } = await render(gridSource(body, 'grid:', '  rowGap: 72', '  columnGap: 96'), {
      securityLevel: 'loose',
    });
    finite(svg);
    expect(svg).toContain('Group');
    expect(svg).toContain('HTML label');
    const paths = edgePaths(svg);
    expect(paths.length).toBeGreaterThanOrEqual(10);
    expect(new Set(paths).size).toBe(paths.length);
  });
});
