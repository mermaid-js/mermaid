import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  layered,
  layoutTitles,
  titleCrossings,
  type LayoutGraph,
  type LayoutModel,
} from '@mermaid-js/core/layout';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from './index.ts';
import { linearRatio } from './linear-time.ts';

// The `auto` title position in a flowchart under `layered` (D899, mermaid-js/mermaid#9117,
// mermaid-js/mermaid-v13#1700), through `createMermaid().render()`. A layout loader registered
// as `layered` records each graph the engine is given and the model it returns; the title's
// place is read from the SVG, as a fraction of its subgraph's frame.
const DIR = join(REPO_ROOT, 'e2e/diagrams/flowchart');
const AUTO = 'nightly-check/title-position-auto.mmd';
const PER_SUBGRAPH = 'baseline/subgraphs/title-position-per-subgraph.mmd';

const CLUSTER =
  /<g class="cluster[^"]*" data-id="([^"]*)"[^>]*><rect x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"[^>]*\/><text class="cluster-label"[^>]* x="([^"]*)" y="([^"]*)"/g;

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
  const source = edit(await readFile(join(DIR, name), 'utf8'));
  const { svg, warnings } = await m.render('mermaid-0', source);
  /** Where each title is in its frame, each 0 to 1: `across` 0.5 is the middle. */
  const titles = new Map<string, { across: number; down: number }>();
  for (const [, id, ...numbers] of svg.matchAll(CLUSTER)) {
    const [x, y, width, height, tx, ty] = numbers.map(Number) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    titles.set(id!, { across: (tx - x) / width, down: (ty - y) / height });
  }
  return { svg, warnings, titles, layouts };
}

/** The title position the engine was given for each group, by group id. */
const given = ({ graph }: Layout) =>
  Object.fromEntries(graph.groups.map((g) => [g.id, g.titlePosition]));

/** The fixture with its `groupTitlePosition: auto` taken out. */
const unset = (source: string) => source.replace('config:\n  groupTitlePosition: auto\n', '');

describe('flowchart groupTitlePosition: auto (D899)', () => {
  it('keeps the first place with no route through the title: top left, top right, bottom', async () => {
    const { titles, layouts, warnings } = await render(AUTO);
    expect(warnings).toEqual([]);
    // The layout that is drawn is the last one: the first with no crossed title.
    const drawn = layouts.at(-1)!;
    expect(titleCrossings(drawn.graph, drawn.model)).toEqual([]);
    expect(given(drawn)).toEqual({
      picking: 'top-left',
      checks: 'top-left',
      shipping: 'bottom-center',
      returns: 'bottom-center',
    });
    // `checks` is cleared inside the top-left band by the D909 fallback, so it never steps;
    // `shipping` has no clear top place and moves down; `returns` fills its frame and skips.
    expect(layouts.map((l) => given(l).checks)).toEqual([
      'top-left',
      'top-left',
      'top-left',
      'top-left',
    ]);
    // A title that fills its frame has one place at the top, so it skips the others.
    expect(layouts.map((l) => given(l).returns)).toEqual([
      'top-left',
      'bottom-center',
      'bottom-center',
      'bottom-center',
    ]);
    for (const l of layouts.slice(0, -1)) expect(titleCrossings(l.graph, l.model)).not.toEqual([]);

    const at = (id: string) => titles.get(id)!;
    expect(at('picking').across).toBeLessThan(0.4);
    expect(at('picking').down).toBeLessThan(0.3);
    expect(at('checks').across).toBeGreaterThan(0.55);
    expect(at('checks').down).toBeLessThan(0.3);
    expect(at('shipping').across).toBeCloseTo(0.5, 2);
    expect(at('shipping').down).toBeGreaterThan(0.7);
    expect(at('returns').down).toBeGreaterThan(0.7);
    // The SVG shows the layout that was kept.
    for (const g of drawn.graph.groups) {
      const box = drawn.model.groups.get(g.id)!;
      expect(at(g.id).across).toBeCloseTo((box.title.x - box.x) / box.width + 0.5, 3);
    }
  });

  it('changes the size of no node and no subgraph', async () => {
    const auto = (await render(AUTO)).layouts.at(-1)!.model;
    const plain = await render(AUTO, { edit: unset });
    // Without the key the engine is called once, and a route runs through a title.
    expect(plain.layouts).toHaveLength(1);
    const { graph, model } = plain.layouts[0]!;
    expect(given(plain.layouts[0]!)).toEqual({});
    expect(titleCrossings(graph, model)).not.toEqual([]);

    expect(auto.width).toBeCloseTo(model.width, 6);
    expect(auto.height).toBeCloseTo(model.height, 6);
    for (const kind of ['nodes', 'groups'] as const) {
      expect([...auto[kind].keys()]).toEqual([...model[kind].keys()]);
      for (const [id, box] of model[kind]) {
        expect(auto[kind].get(id)!.width, id).toBeCloseTo(box.width, 6);
        expect(auto[kind].get(id)!.height, id).toBeCloseTo(box.height, 6);
      }
    }
  });

  it('puts a title that nothing crosses at the top left, in one layout', async () => {
    const { titles, layouts, warnings } = await render(PER_SUBGRAPH, {
      site: { groupTitlePosition: 'auto' },
    });
    expect(warnings).toEqual([]);
    expect(layouts).toHaveLength(1);
    expect(given(layouts[0]!)).toMatchObject({ plain: 'top-left', inner: 'top-left' });
    expect(titles.get('plain')!.across).toBeLessThan(0.4);
    expect(titles.get('plain')!.down).toBeLessThan(0.3);
  });

  it("keeps a subgraph's own position under auto, from either config key", async () => {
    for (const site of [
      { groupTitlePosition: 'auto' },
      { groupTitlePosition: 'bottom-left', flowchart: { groupTitlePosition: 'auto' } },
    ]) {
      const { titles, layouts, warnings } = await render(PER_SUBGRAPH, { site });
      expect(warnings).toEqual([]);
      expect(given(layouts.at(-1)!)).toEqual({
        tl: 'top-left',
        tc: 'top-center',
        tr: 'top-right',
        bl: 'bottom-left',
        bc: 'bottom-center',
        br: 'bottom-right',
        inner: 'top-left',
        plain: 'top-left',
      });
      const at = (id: string) => titles.get(id)!;
      expect(at('tr').across).toBeGreaterThan(0.6);
      expect(at('tr').down).toBeLessThan(0.3);
      expect(at('bl').across).toBeLessThan(0.4);
      expect(at('bl').down).toBeGreaterThan(0.7);
      expect(at('tc').across).toBeCloseTo(0.5, 2);
    }
  });

  it('places one subgraph with its own titlePosition: auto, and not the one nested in it', async () => {
    const { titles, layouts, warnings } = await render(PER_SUBGRAPH, {
      site: { flowchart: { groupTitlePosition: 'bottom-center' } },
      edit: (s) => s.replace('br@{ titlePosition: bottom-right }', 'br@{ titlePosition: auto }'),
    });
    expect(warnings).toEqual([]);
    expect(layouts).toHaveLength(1);
    // `br` is placed by auto, over the config. `inner`, nested in it, and `plain` take the config.
    expect(given(layouts[0]!)).toMatchObject({
      br: 'top-left',
      inner: 'bottom-center',
      plain: 'bottom-center',
    });
    expect(titles.get('br')!.across).toBeLessThan(0.4);
    expect(titles.get('br')!.down).toBeLessThan(0.3);
    expect(titles.get('inner')!.down).toBeGreaterThan(0.7);
    expect(titles.get('plain')!.down).toBeGreaterThan(0.7);
  });

  it('moves only the subgraph that asks for auto', async () => {
    const { layouts, titles } = await render(AUTO, {
      edit: (s) => `${unset(s)}    shipping@{ titlePosition: auto }\n`,
    });
    expect(given(layouts.at(-1)!)).toEqual({ shipping: 'bottom-center' });
    expect(titles.get('shipping')!.down).toBeGreaterThan(0.7);
    // The other titles are where they are without the key: at the top, moved along their band.
    expect(titles.get('picking')!.down).toBeLessThan(0.3);
    expect(titles.get('checks')!.down).toBeLessThan(0.3);
  });

  it('never gives the engine auto or the ladder mark', async () => {
    const { layouts } = await render(AUTO);
    expect(layouts.length).toBeGreaterThan(1);
    for (const { graph } of layouts)
      for (const g of graph.groups) {
        expect('titleLadder' in g).toBe(false);
        expect(g.titlePosition).toMatch(/^(top|bottom)-(left|center|right)$/);
      }
  });

  it('leaves text output as it is', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true });
    const source = await readFile(join(DIR, AUTO), 'utf8');
    const auto = await m.render('mermaid-0', source, { format: 'ascii' });
    const plain = await m.render('mermaid-0', unset(source), { format: 'ascii' });
    expect(auto.text).toContain('Shipping and returns');
    expect(auto.text).toBe(plain.text);
    expect(auto.warnings).toEqual([]);
  });

  // A ratio of CPU times, not a time: the one layout, and the count of routes through titles.
  it('costs less than twice the layout without auto when no title is crossed', async () => {
    const { layouts } = await render(PER_SUBGRAPH);
    const { graph } = layouts[0]!;
    const ladder: LayoutGraph = {
      ...graph,
      groups: graph.groups.map(({ titlePosition, ...g }) =>
        g.title ? { ...g, titleLadder: 'bottom-center' } : g
      ),
    };
    let calls = 0;
    const engine = (g: LayoutGraph) => (calls++, layered(g));
    layoutTitles(engine, ladder);
    expect(calls).toBe(1);
    const ratio = linearRatio(
      () => layoutTitles(layered, graph),
      () => layoutTitles(layered, ladder)
    );
    expect(ratio).toBeLessThan(2);
  }, 60_000);

  // Ratio of CPU times across n, 2n, 4n subgraphs under `auto`: linear-ish in groups + route
  // points (not groups × route points, which grew 4× per doubling / 16× over 4× size).
  it('scales linearly with group count under auto at n, 2n and 4n', async () => {
    const build = async (n: number): Promise<LayoutGraph> => {
      const lines = ['flowchart TD'];
      for (let i = 0; i < n; i++) {
        lines.push(`  subgraph g${i} [Group ${i}]`, `    a${i} --> b${i}`, '  end');
        if (i >= 1) lines.push(`  b${i - 1} --> a${i}`);
        if (i >= 5) lines.push(`  b${i - 5} --> a${i}`);
      }
      let captured: LayoutGraph | undefined;
      const m = createMermaid();
      m.initialize({ deterministic: true, maxTextSize: 200_000, maxEdges: 10_000 });
      m.registerLayoutLoaders([
        {
          name: 'layered',
          loader: () =>
            Promise.resolve((g: LayoutGraph) => {
              captured = g;
              return layered(g);
            }),
        },
      ]);
      await m.render(`s-${n}`, lines.join('\n'));
      return {
        ...captured!,
        groups: captured!.groups.map(({ titlePosition, ...g }) =>
          g.title ? { ...g, titleLadder: 'bottom-center' } : g
        ),
      };
    };
    const [g1, g2, g4] = await Promise.all([build(80), build(160), build(320)]);
    const run = (g: LayoutGraph) => () => layoutTitles(layered, g);
    // Linear is ~2× per doubling and ~4× over 4×; quadratic would be ~4× per doubling and ~16×.
    expect(linearRatio(run(g1), run(g2))).toBeLessThan(3.5);
    expect(linearRatio(run(g2), run(g4))).toBeLessThan(3.5);
    expect(linearRatio(run(g1), run(g4))).toBeLessThan(10);
  }, 60_000);
});
