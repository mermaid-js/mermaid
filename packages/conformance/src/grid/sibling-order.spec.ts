// Sibling order under `grid` (D879; mermaid-js/mermaid-v13#1650). The maintainer chose document
// order for every diagram (2026-12-03): flowchart subgraphs in source order, which differs from
// v12's reversed order and is listed in D879's differences; state composites among their states,
// as in v12, through `LayoutNode.order` and `LayoutGroup.order`.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LayoutContext, LayoutGraph, LayoutModel } from '@mermaid-js/core/layout';
import gridLayouts from '@mermaid-js/layout-grid';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from '../index.ts';

const DIR = join(REPO_ROOT, 'e2e/diagrams/grid/nightly-check');

/** The last model `grid` gives while drawing the fixture. */
async function layOut(file: string): Promise<LayoutModel> {
  const models: LayoutModel[] = [];
  const grid = await gridLayouts[0]!.loader();
  const m = createMermaid();
  m.initialize({ deterministic: true });
  m.registerLayoutLoaders(
    gridLayouts.map((entry) => ({
      ...entry,
      loader: () =>
        Promise.resolve((graph: LayoutGraph, ctx?: LayoutContext) => {
          const model = grid(graph, ctx);
          models.push(model);
          return model;
        }),
    }))
  );
  await m.render('grid-0', await readFile(join(DIR, file), 'utf8'));
  expect(models.length).toBeGreaterThan(0);
  return models.at(-1)!;
}

/** Each node's and group's centre, by id. */
const centres = (model: LayoutModel): Map<string, { x: number; y: number }> =>
  new Map([...model.nodes, ...model.groups]);

/** The ids in reading order: rows by centre (within 1 px), each left to right. */
function readingOrder(model: LayoutModel, ids: readonly string[]): string[][] {
  const at = centres(model);
  const rows: string[][] = [];
  const sorted = [...ids].sort((a, b) => at.get(a)!.y - at.get(b)!.y);
  for (const id of sorted) {
    const row = rows.at(-1);
    if (row && Math.abs(at.get(row[0]!)!.y - at.get(id)!.y) < 1) row.push(id);
    else rows.push([id]);
  }
  return rows.map((r) => r.sort((a, b) => at.get(a)!.x - at.get(b)!.x));
}

describe('grid sibling order is document order (D879)', () => {
  it('takes sibling flowchart subgraphs in source order (v12: reverse, [[S2, S1]])', async () => {
    const model = await layOut('35-flowchart-sibling-subgraph-order.mmd');
    expect(readingOrder(model, ['S1', 'S2'])).toEqual([['S1', 'S2']]);
  });

  it('keeps state composites in document order among the states, as v12 does', async () => {
    const model = await layOut('36-state-composite-sibling-order.mmd');
    expect(readingOrder(model, ['A', 'B', 'E', 'F'])).toEqual([
      ['A', 'B'],
      ['E', 'F'],
    ]);
  });
});
