import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  layered,
  titleCrossings,
  type LayoutGraph,
  type LayoutModel,
} from '@mermaid-js/core/layout';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from './index.ts';

// Group title positions in class and ER diagrams (D897, mermaid-js/mermaid#9117,
// mermaid-js/mermaid-v13#1701), through `createMermaid().render()`: `class.groupTitlePosition` and
// `er.groupTitlePosition`, then the top-level `groupTitlePosition`. Neither type has a position of
// its own per group. The title's place is read from the SVG, as a fraction of its frame.
const DIR = join(REPO_ROOT, 'e2e/diagrams');

interface Case {
  /** The key of the type's config section, and the prefix of its warning codes. */
  type: 'class' | 'er';
  /** A fixture with titled groups, and a group of it with its title at the top. */
  fixture: string;
  group: string;
  /** A fixture whose titles are crossed at the top under `layered`, and the group that is. */
  crossed: string;
  crossedGroup: string;
}

const CASES: Case[] = [
  {
    type: 'class',
    fixture: 'class-diagram/baseline/namespaces/nested.mmd',
    group: 'Shop.Catalog',
    crossed: 'class-diagram/nightly-check/namespace-title-position-auto.mmd',
    crossedGroup: 'Shop.Billing',
  },
  {
    type: 'er',
    fixture: 'er-diagram/pr-check/should-render-nested-subgraphs.mmd',
    group: 'details',
    crossed: 'er-diagram/baseline/text/markdown-emphasis.mmd',
    crossedGroup: 'Sales',
  },
];

// The title is a `<text>` with a position, or one with a first `<tspan>` that has it (markdown).
const CLUSTER =
  /<g class="cluster[^"]*" data-id="([^"]*)"[^>]*><rect x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"[^>]*\/><text class="cluster-label"[^>]*?(?: x="([^"]*)" y="([^"]*)"|><tspan x="([^"]*)" y="([^"]*)")/g;

interface Cluster {
  width: number;
  height: number;
  /** Where the title is in the frame, each 0 to 1: 0.5 is the middle. */
  across: number;
  down: number;
}

interface Layout {
  graph: LayoutGraph;
  model: LayoutModel;
}

interface Options {
  /** Site config, as `initialize()` takes it. */
  site?: Record<string, unknown>;
  /** A change to the fixture's text before it is rendered. */
  edit?: (source: string) => string;
}

async function render(name: string, { site = {}, edit = (s) => s }: Options = {}) {
  const layouts: Layout[] = [];
  const m = createMermaid();
  m.initialize({ deterministic: true, ...site });
  m.registerLayoutLoaders([
    {
      name: 'layered',
      loader: () =>
        Promise.resolve((graph: LayoutGraph) => {
          const model = layered(graph);
          layouts.push({ graph, model });
          return model;
        }),
    },
  ]);
  const { svg, warnings } = await m.render(
    'mermaid-0',
    edit(await readFile(join(DIR, name), 'utf8'))
  );
  const clusters = new Map<string, Cluster>();
  for (const [, id, x, y, width, height, tx1, ty1, tx2, ty2] of svg.matchAll(CLUSTER)) {
    const [left, top, w, h, tx, ty] = [x, y, width, height, tx1 ?? tx2, ty1 ?? ty2].map(Number) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    clusters.set(id!, { width: w, height: h, across: (tx - left) / w, down: (ty - top) / h });
  }
  return { svg, warnings, clusters, layouts };
}

/** The title position the engine was given for each group, by group id. */
const given = ({ graph }: Layout) =>
  Object.fromEntries(graph.groups.map((g) => [g.id.replace(/^s:/, ''), g.titlePosition]));

/** The fixture with lines added to its front matter's `config:`, which it may not have. */
const withConfig = (source: string, lines: string) =>
  source.includes('\nconfig:\n')
    ? source.replace('\nconfig:\n', `\nconfig:\n${lines}`)
    : source.replace(/\n---\n(?=\w)/, `\nconfig:\n${lines}---\n`);

/** The fixture with its `groupTitlePosition: auto` taken out. */
const unset = (source: string) =>
  source.replace('config:\n  class:\n    groupTitlePosition: auto\n', '');

const SIDES = {
  left: (c: Cluster) => expect(c.across).toBeLessThan(0.4),
  center: (c: Cluster) => expect(c.across).toBeCloseTo(0.5, 2),
  right: (c: Cluster) => expect(c.across).toBeGreaterThan(0.6),
};

describe.each(CASES)(
  '$type groupTitlePosition (D897)',
  ({ type, fixture, group, crossed, crossedGroup }) => {
    const key = (value: unknown) => ({ [type]: { groupTitlePosition: value } });

    it('puts the title of each of the six positions where it says, in a group as tall as at the top', async () => {
      const top = (await render(fixture, { site: key('top-left') })).clusters.get(group)!;
      for (const row of ['top', 'bottom'] as const)
        for (const side of ['left', 'center', 'right'] as const) {
          const { clusters, warnings, layouts } = await render(fixture, {
            site: key(`${row}-${side}`),
          });
          const c = clusters.get(group)!;
          expect(warnings, `${row}-${side}`).toEqual([]);
          expect(given(layouts[0]!)[group]).toBe(`${row}-${side}`);
          SIDES[side](c);
          if (row === 'top') expect(c.down).toBeLessThan(0.3);
          else expect(c.down).toBeGreaterThan(0.7);
          expect(c.height, `${row}-${side}`).toBeCloseTo(top.height, 2);
          expect(c.width, `${row}-${side}`).toBeCloseTo(top.width, 2);
        }
    });

    it('draws top-center as it draws a diagram with no position', async () => {
      const plain = await render(fixture);
      const set = await render(fixture, { site: key('top-center') });
      expect(set.svg).toBe(plain.svg);
    });

    it('takes the top-level groupTitlePosition where the type has none, and the type key over it', async () => {
      const top = await render(fixture, { site: { groupTitlePosition: 'bottom-right' } });
      expect(top.warnings).toEqual([]);
      expect(top.clusters.get(group)!.across).toBeGreaterThan(0.6);
      expect(top.clusters.get(group)!.down).toBeGreaterThan(0.7);

      const both = await render(fixture, {
        site: { groupTitlePosition: 'bottom-right', ...key('top-left') },
      });
      expect(both.warnings).toEqual([]);
      expect(both.clusters.get(group)!.across).toBeLessThan(0.4);
      expect(both.clusters.get(group)!.down).toBeLessThan(0.3);
    });

    it('reads the key from the diagram front matter too', async () => {
      const { clusters, warnings } = await render(fixture, {
        edit: (s) => withConfig(s, `  ${type}:\n    groupTitlePosition: bottom-left\n`),
      });
      expect(warnings).toEqual([]);
      expect(clusters.get(group)!.across).toBeLessThan(0.4);
      expect(clusters.get(group)!.down).toBeGreaterThan(0.7);
    });

    it('ignores a value that is not a position, with one warning, and takes the next level', async () => {
      const own = await render(fixture, { site: key('middle') });
      expect(own.warnings.map((w) => [w.code, w.path])).toEqual([
        [`${type.toUpperCase()}_CONFIG_IGNORED`, `${type}.groupTitlePosition`],
      ]);
      expect(own.svg).toBe((await render(fixture)).svg);

      const top = await render(fixture, { site: { groupTitlePosition: 'middle' } });
      expect(top.warnings.map((w) => [w.code, w.path])).toEqual([
        [`${type.toUpperCase()}_CONFIG_IGNORED`, 'groupTitlePosition'],
      ]);
      expect(top.svg).toBe((await render(fixture)).svg);

      // The type's own key is ignored, and the top-level key applies in its place.
      const next = await render(fixture, {
        site: { groupTitlePosition: 'bottom-center', ...key('middle') },
      });
      expect(next.warnings).toHaveLength(1);
      expect(next.clusters.get(group)!.down).toBeGreaterThan(0.7);
    });

    it('clears a crossed title with auto, and changes the size of nothing', async () => {
      const plain = await render(crossed, { edit: unset });
      // Without the key the engine is called once, and a route runs through a title.
      expect(plain.layouts).toHaveLength(1);
      const before = plain.layouts[0]!;
      expect(titleCrossings(before.graph, before.model)).not.toEqual([]);

      for (const site of [key('auto'), { groupTitlePosition: 'auto' }]) {
        const auto = await render(crossed, { site });
        expect(auto.warnings).toEqual([]);
        expect(auto.layouts.length).toBeGreaterThan(1);
        expect(auto.layouts.length).toBeLessThanOrEqual(4);
        // The layout that is drawn is the last one: the first with no crossed title.
        const drawn = auto.layouts.at(-1)!;
        expect(titleCrossings(drawn.graph, drawn.model)).toEqual([]);
        expect(given(drawn)[crossedGroup]).toBe('bottom-center');
        expect(auto.clusters.get(crossedGroup)!.down).toBeGreaterThan(0.7);
        SIDES.center(auto.clusters.get(crossedGroup)!);

        // The engine gets a position and never the mark.
        for (const { graph } of auto.layouts)
          for (const g of graph.groups) {
            expect('titleLadder' in g).toBe(false);
            expect(g.titlePosition).toMatch(/^(top|bottom)-(left|center|right)$/);
          }

        const [a, b] = [drawn.model, before.model];
        expect(a.width).toBeCloseTo(b.width, 6);
        expect(a.height).toBeCloseTo(b.height, 6);
        for (const kind of ['nodes', 'groups'] as const) {
          expect([...a[kind].keys()]).toEqual([...b[kind].keys()]);
          for (const [id, box] of b[kind]) {
            expect(a[kind].get(id)!.width, id).toBeCloseTo(box.width, 6);
            expect(a[kind].get(id)!.height, id).toBeCloseTo(box.height, 6);
          }
        }
      }
    });
  }
);

describe('class groupTitlePosition: auto, nested namespaces (D897)', () => {
  it('keeps the outer title at the top left and moves the nested one down the ladder', async () => {
    const { layouts, clusters, warnings } = await render(
      'class-diagram/nightly-check/namespace-title-position-auto.mmd'
    );
    expect(warnings).toEqual([]);
    expect(layouts.map((l) => given(l)['Shop.Billing'])).toEqual([
      'top-left',
      'top-center',
      'top-right',
      'bottom-center',
    ]);
    for (const l of layouts) expect(given(l).Shop).toBe('top-left');
    expect(clusters.get('Shop')!.down).toBeLessThan(0.3);
    expect(clusters.get('Shop')!.across).toBeLessThan(0.4);
  });
});

describe('er groupTitlePosition in text output (D897)', () => {
  it('leaves text output as it is, with no warning', async () => {
    const source = await readFile(
      join(DIR, 'er-diagram/pr-check/should-render-nested-subgraphs.mmd'),
      'utf8'
    );
    const m = createMermaid();
    m.initialize({ deterministic: true });
    const plain = await m.render('mermaid-0', source, { format: 'ascii' });
    m.initialize({ deterministic: true, er: { groupTitlePosition: 'bottom-center' } });
    const bottom = await m.render('mermaid-0', source, { format: 'ascii' });
    expect(bottom.text).toBe(plain.text);
    expect(bottom.warnings).toEqual([]);
  });
});
