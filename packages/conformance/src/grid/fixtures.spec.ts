// The `grid` engine (D879, spec mermaid-js/mermaid-v13#1648) over develop's grid fixtures
// (`e2e/diagrams/grid`, from develop a9d92c6abe): flowchart, agentflow, class, ER, state,
// requirement, use case and mindmap.
//
// Seam 1, the public render: every fixture draws through `createMermaid().render()` with the
// grid engine, with no `LAYOUT_UNKNOWN`, only the warnings `WARNINGS` lists and no NaN;
// `renderSync` draws it after `prepare()`; text output draws with `layered` and one
// `ASCII_DROPPED`.
//
// Seam 2, the layout invariants: each fixture's `LayoutGraph` is captured through a loader
// registered under `grid`, with the render's layout context, and laid out by the engine:
// `validateLayout` reports nothing, no route runs through a node, a foreign group or a group's
// title (`boxCrossings`, D877, mermaid-js/mermaid-v13#1651), and the same graph gives the same
// model twice.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  boxCrossings,
  validateLayout,
  type LayoutContext,
  type LayoutGraph,
  type LayoutModel,
} from '@mermaid-js/core/layout';
import gridLayouts from '@mermaid-js/layout-grid';
import { createMermaid } from 'mermaid';
import { REPO_ROOT, corpusFromDir } from '../index.ts';

const DIR = join(REPO_ROOT, 'e2e/diagrams/grid');

async function fixtures(): Promise<{ id: string; source: string }[]> {
  const out: { id: string; source: string }[] = [];
  for await (const item of corpusFromDir(DIR, 'grid')) out.push(item);
  return out;
}

/**
 * The warnings a fixture gives, where it gives any. Placements of ids the diagram does not have
 * are v12's console warnings, now in `RenderResult.warnings` (D879); the rest are v13's own
 * answers to config the fixtures carry from v12.
 */
const WARNINGS: Readonly<Record<string, readonly string[]>> = {
  // `Work` and `Output` name nothing in the diagram.
  'grid/nightly-check/24-nested-groups-edges-into-inner-group-and-out.mmd': [
    'GRID_PLACEMENT_UNKNOWN_ID',
    'GRID_PLACEMENT_UNKNOWN_ID',
  ],
  // `C` names nothing in the diagram.
  'grid/nightly-check/11-nested-groups-edges-to-outer-node.mmd': ['GRID_PLACEMENT_UNKNOWN_ID'],
  // `securityLevel` is the integrator's (v12 ignored it in front matter silently).
  'grid/nightly-check/22-html-label.mmd': ['CONFIG_SECURE_KEY'],
  'grid/pr-check/06-flowchart-edges-to-and-from-subgraphs.mmd': ['CONFIG_SECURE_KEY'],
  'grid/pr-check/21-multiple-parallel-routes.mmd': ['CONFIG_SECURE_KEY'],
  'grid/pr-check/07-flowchart-inline-placement.mmd': ['CONFIG_SECURE_KEY', 'CALLBACK_IGNORED'],
  // `look` is removed (D153); HTML labels are a plugin (D694).
  'grid/nightly-check/27-mindmap-occurrence-indexed-placement.mmd': ['LOOK_REMOVED'],
  'grid/nightly-check/34-labelled-self-loop-near-neighbours.mmd': ['CONFIG_REMOVED_KEY'],
  'grid/nightly-check/08-flowchart-svg-labels.mmd': ['CONFIG_REMOVED_KEY'],
};

const plain = (m: LayoutModel) =>
  JSON.stringify({ ...m, nodes: [...m.nodes], edges: [...m.edges], groups: [...m.groups] });

describe('grid over the grid fixtures, through the public render (seam 1)', () => {
  it('draws every fixture with the grid engine, without NaN, giving only the listed warnings', async () => {
    const items = await fixtures();
    expect(items).toHaveLength(36);
    const m = createMermaid();
    m.registerLayoutLoaders(gridLayouts);
    m.initialize({ deterministic: true });
    for (const item of items) {
      const r = await m.render('grid-0', item.source);
      expect(
        r.warnings.map((w) => w.code),
        item.id
      ).toEqual(WARNINGS[item.id] ?? []);
      expect(r.svg, item.id).not.toMatch(/NaN|Infinity/);
    }
  }, 300_000);

  it('draws each fixture with renderSync once prepare() has loaded the engine', async () => {
    const m = createMermaid();
    m.registerLayoutLoaders(gridLayouts);
    m.initialize({ deterministic: true });
    for (const item of await fixtures()) {
      await m.prepare(item.source);
      const sync = m.renderSync(item.source, { id: 'grid-0' });
      expect(sync.svg, item.id).toBe((await m.render('grid-0', item.source)).svg);
    }
  }, 300_000);

  it('draws text output with layered and one ASCII_DROPPED for the layout', async () => {
    const [item] = await fixtures();
    const m = createMermaid();
    m.registerLayoutLoaders(gridLayouts);
    const r = await m.render('grid-0', item!.source, { format: 'ascii' });
    expect(r.warnings.map((w) => [w.code, w.feature])).toEqual([['ASCII_DROPPED', 'layout']]);
    expect(r.warnings[0]!.message).toContain('"grid"');
  });
});

describe('grid over the captured grid fixture graphs (seam 2)', () => {
  it('lays every captured graph out validly, around every box, and the same twice', async () => {
    const seen: [LayoutGraph, LayoutContext | undefined][] = [];
    const grid = await gridLayouts[0]!.loader();
    const m = createMermaid();
    m.initialize({ deterministic: true });
    m.registerLayoutLoaders(
      gridLayouts.map((entry) => ({
        ...entry,
        loader: () =>
          Promise.resolve((graph: LayoutGraph, ctx?: LayoutContext) => {
            seen.push([structuredClone(graph), ctx]);
            return grid(graph, ctx);
          }),
      }))
    );
    let checked = 0;
    for (const item of await fixtures()) {
      seen.length = 0;
      await m.render('grid-0', item.source);
      expect(seen.length, item.id).toBeGreaterThan(0);
      for (const [graph, ctx] of seen) {
        const model = grid(graph, ctx);
        expect(validateLayout(graph, model), item.id).toEqual([]);
        expect(boxCrossings(graph, model), item.id).toEqual([]);
        expect(plain(grid(graph, ctx)), item.id).toBe(plain(model));
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(36);
  }, 300_000);
});
