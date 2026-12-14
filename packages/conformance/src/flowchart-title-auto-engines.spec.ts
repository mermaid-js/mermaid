import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  layered,
  titleCrossings,
  type LayoutEngine,
  type LayoutGraph,
  type LayoutModel,
} from '@mermaid-js/core/layout';
import { compass } from '@mermaid-js/core/layout/compass';
import { swimlane } from '@mermaid-js/core/layout/swimlane';
import { tree } from '@mermaid-js/core/layout/tree';
import elkLayouts from '@mermaid-js/layout-elk';
import gridLayouts from '@mermaid-js/layout-grid';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from './index.ts';

// The `auto` title position in a flowchart under the engines other than `layered` (D899,
// mermaid-js/mermaid-v13#1703), through `createMermaid().render()`. Core places an `auto` title
// before it calls whichever engine `layout` names, so each engine gets one of the six positions.
// A layout loader registered under the engine's name records each graph the engine is given and
// the model it returns.
const DIR = join(REPO_ROOT, 'e2e/diagrams/flowchart');
const AUTO = 'nightly-check/title-position-auto.mmd';
const STYLED = 'visual-check/62-should-render-styled-subgraphs.mmd';

interface Layout {
  graph: LayoutGraph;
  model: LayoutModel;
}

/** Renders `source` with `layout`, laid out by `engine` (ELK's own loaders without one). */
async function render(source: string, layout: string, site = {}, engine?: LayoutEngine) {
  const layouts: Layout[] = [];
  const wrap =
    (e: LayoutEngine): LayoutEngine =>
    (graph, ctx) => {
      const model = e(graph, ctx);
      layouts.push({ graph, model });
      return model;
    };
  const m = createMermaid();
  m.initialize({ deterministic: true, layout, ...site });
  m.registerLayoutLoaders(
    engine
      ? [{ name: layout, loader: () => Promise.resolve(wrap(engine)) }]
      : elkLayouts.map((l) => ({ ...l, loader: async () => wrap(await l.loader()) }))
  );
  const { svg, warnings } = await m.render('mermaid-0', source);
  return { svg, warnings, layouts };
}

const fixture = (name: string) => readFile(join(DIR, name), 'utf8');
const auto = { groupTitlePosition: 'auto' };

/** The title position each layout gave the engine for group `id`. */
const tried = (layouts: Layout[], id: string) =>
  layouts.map(({ graph }) => graph.groups.find((g) => g.id === id)!.titlePosition);

/** Whether a route runs through the title of group `id`. */
const crossed = ({ graph, model }: Layout, id: string) =>
  titleCrossings(graph, model).some((c) => c.endsWith(` x ${id}`));

/** Where the title of group `id` is in its frame, 0 to 1 down. */
function down({ model }: Layout, id: string): number {
  const box = model.groups.get(id)!;
  return (box.title.y - box.y) / box.height + 0.5;
}

/**
 * Two subgraphs stacked by `tree`, one chain in each; the edge from the second node of the
 * upper one runs straight down into the second node of the lower one, through the left and the
 * middle of its long title. A flowchart reaches `tree` only through a loader registered under
 * that name (D285), so no fixture can show this.
 */
const TREE = [
  'flowchart LR',
  '  subgraph release [Release]',
  '    Plan[Plan it] --> Notes[Write the notes]',
  '  end',
  '  subgraph shipping [Shipping the packages to the registry and its mirrors]',
  '    Build[Build them] --> Ship[Publish them] --> Tag[Tag them] --> Done[Announce them]',
  '  end',
  '  Notes --> Ship',
].join('\n');

describe('flowchart groupTitlePosition: auto under ELK, tree and compass (D899)', () => {
  it('moves a title ELK still routes through, after its own pass, to the bottom', async () => {
    const source = await fixture(STYLED);
    // ELK moves a route beside a title it can (mermaid-js/mermaid-v13#683); this one it cannot.
    const plain = await render(source, 'elk');
    expect(plain.layouts).toHaveLength(1);
    expect(crossed(plain.layouts[0]!, 'bar')).toBe(true);

    const { layouts } = await render(source, 'elk', auto);
    expect(tried(layouts, 'bar')).toEqual(['top-left', 'top-center', 'top-right', 'bottom-center']);
    expect(tried(layouts, 'foo')).toEqual(['top-left', 'top-left', 'top-left', 'top-left']);
    for (const l of layouts.slice(0, -1)) expect(crossed(l, 'bar')).toBe(true);
    const drawn = layouts.at(-1)!;
    expect(titleCrossings(drawn.graph, drawn.model)).toEqual([]);
    expect(down(drawn, 'bar')).toBeGreaterThan(0.7);
    expect(down(drawn, 'foo')).toBeLessThan(0.3);
  });

  it('moves a title tree routes through to the top right', async () => {
    const plain = await render(TREE, 'tree', {}, tree);
    expect(crossed(plain.layouts[0]!, 'shipping')).toBe(true);

    const { layouts, warnings } = await render(TREE, 'tree', auto, tree);
    expect(warnings).toEqual([]);
    expect(tried(layouts, 'shipping')).toEqual(['top-left', 'top-center', 'top-right']);
    expect(tried(layouts, 'release')).toEqual(['top-left', 'top-left', 'top-left']);
    for (const l of layouts.slice(0, -1)) expect(crossed(l, 'shipping')).toBe(true);
    const drawn = layouts.at(-1)!;
    expect(titleCrossings(drawn.graph, drawn.model)).toEqual([]);
    const box = drawn.model.groups.get('shipping')!;
    expect(box.title.x).toBeGreaterThan(box.x);
    expect(down(drawn, 'shipping')).toBeLessThan(0.3);
  });

  it('moves a title compass routes through to the bottom, and no other', async () => {
    const source = await fixture(AUTO);
    const { layouts, warnings } = await render(source, 'compass', {}, compass);
    expect(warnings).toEqual([]);
    expect(tried(layouts, 'shipping')).toEqual([
      'top-left',
      'top-center',
      'top-right',
      'bottom-center',
    ]);
    expect(tried(layouts, 'picking')).toEqual(['top-left', 'top-left', 'top-left', 'top-left']);
    for (const l of layouts.slice(0, -1)) expect(crossed(l, 'shipping')).toBe(true);
    const drawn = layouts.at(-1)!;
    expect(titleCrossings(drawn.graph, drawn.model)).toEqual([]);
    expect(down(drawn, 'shipping')).toBeGreaterThan(0.7);
    expect(down(drawn, 'checks')).toBeLessThan(0.3);
  });
});

describe('flowchart groupTitlePosition: auto under an engine that ignores the position (D899)', () => {
  it('lays out twice and draws as without auto', async () => {
    // A plugin engine that places every title itself, whatever the position.
    const fixed: LayoutEngine = (graph, ctx) =>
      layered({ ...graph, groups: graph.groups.map(({ titlePosition, ...g }) => g) }, ctx);
    const source = await fixture(AUTO);
    const plain = await render(
      source.replace(/config:\n {2}groupTitlePosition: auto\n/, ''),
      'fixed',
      {},
      fixed
    );
    expect(crossed(plain.layouts[0]!, 'shipping')).toBe(true);

    const { layouts, svg } = await render(source, 'fixed', {}, fixed);
    expect(layouts).toHaveLength(2);
    expect(svg).toBe(plain.svg);
  });

  it.each([
    ['grid', async () => gridLayouts[0]!.loader()],
    ['swimlane', async () => swimlane],
  ])('lays out at most twice under %s', async (name, loadEngine) => {
    const { layouts } = await render(await fixture(AUTO), name, {}, await loadEngine());
    expect(layouts.length).toBeGreaterThan(0);
    expect(layouts.length).toBeLessThanOrEqual(2);
    for (const { graph } of layouts)
      for (const g of graph.groups) expect('titleLadder' in g).toBe(false);
  });
});
