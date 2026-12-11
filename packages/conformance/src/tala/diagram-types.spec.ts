// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * The other graph diagram types with `layout: tala` (#1483, D789): class, state, ER,
 * requirement, usecase, agentflow, and mindmap and architecture, which choose TALA only when
 * named. Every fixture of the PR tiers is laid out by TALA through the public seam and
 * passes v13's layout invariants (`validateLayout`), and each edge end reaches the outline its
 * node is drawn with, as far as `layered` brings it: the SVG's ends are read for every type
 * (`drawn-ends.ts`) and no end is further from the nearest outline than the same end under
 * `layered`, within `TOLERANCE`. `mermaid-goldens.spec.ts` checks the pinned inputs below
 * against the oracle.
 *
 * The diagram types are split across `diagram-types*.spec.ts` for CI shard balance; this file
 * runs `class-diagram`, `architecture`, the D851 fallback, the two skipped cases, and the pinned
 * oracle inputs.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateLayout } from '@mermaid-js/core/layout';
import { toTala } from '@mermaid-js/layout-tala/adapter';
import {
  endsWorseThanLayered,
  GROUP_EDGES,
  LOLLIPOP,
  OVER_RENDER_BUDGET,
  registerDiagramTypeChecks,
  TIMEOUT,
} from './diagram-types-helper.ts';
import { marshal, serialize, unmarshal } from './graphjson/index.ts';
import { fixtureText, renderWithTala } from './harness/mermaid-graphs.ts';

const INPUTS = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '..',
  'tools',
  'tala-oracle',
  'inputs',
  'mermaid'
);

for (const type of ['class-diagram', 'architecture'] as const) {
  registerDiagramTypeChecks(type);
}

it(
  'falls back to layered with TALA_WORK_LIMIT on the 1.2B-unit composite-state outlier at the default budget (D851)',
  async () => {
    const [type, ...rest] = OVER_RENDER_BUDGET.split('/');
    const render = await renderWithTala(fixtureText(type!, rest.join('/')));
    expect(render.warnings.map((w) => w.code)).toEqual(['TALA_WORK_LIMIT']);
    for (const { graph, model } of render.laid) expect(validateLayout(graph, model)).toEqual([]);
  },
  TIMEOUT
);

// Expected to fail, and listed in `allowlists/skips.json`: each test holds the real check, so
// that removing the entry and the `.fails` makes it a plain test once the ends meet.
it.fails(
  'class-diagram lollipop: a lollipop interface draws no outline for its end to meet',
  async () => {
    expect(
      await endsWorseThanLayered('class-diagram', LOLLIPOP.split('/').slice(1).join('/'))
    ).toEqual([]);
  },
  TIMEOUT
);

it.fails(
  'architecture group edges: a {group} end meets the service, not the group (D789)',
  async () => {
    expect(
      await endsWorseThanLayered('architecture', GROUP_EDGES.split('/').slice(1).join('/'))
    ).toEqual([]);
  },
  TIMEOUT
);

/**
 * The fixtures of the Mermaid goldens of the other types (#1483, D789) and the name of each one's
 * input, in `tools/tala-oracle/inputs/mermaid/<name>.json`, laid out by the oracle as D2's `Layout`
 * does (`mermaid-goldens.spec.ts`). `class-all-types` has `<|--` edges, which TALA lays out turned
 * round: the first golden with `reversedForLayout`. The others hold a self-loop with end labels,
 * composites, a node TALA grows, a `{group}` edge, a flow's frame.
 */
const PINNED = [
  ['class-diagram', 'baseline/relationships/all-types.mmd', 'class-all-types'],
  ['class-diagram', 'baseline/relationships/two-self-loops.mmd', 'class-two-self-loops'],
  ['state-diagram-v2', 'baseline/composites/nested.mmd', 'state-nested'],
  ['state-diagram-v2', 'baseline/states/choice.mmd', 'state-choice'],
  ['er-diagram', 'baseline/edge-labels/tags.mmd', 'er-tags'],
  ['requirement', 'baseline/relations/all-kinds-lr.mmd', 'requirement-all-kinds'],
  ['usecase', 'pr-check/small-representative-visual-snapshot.mmd', 'usecase-representative'],
  ['agentflow', 'baseline/layout/nested-collapsed-flows.mmd', 'agentflow-nested-flows'],
  ['mindmap', 'baseline/themes/default.mmd', 'mindmap-themes'],
  [
    'architecture',
    'pr-check/should-render-an-architecture-diagram-with-group-edges.mmd',
    'architecture-group-edges',
  ],
] as const;

describe("the adapter's graphs of the other types as TALA graph JSON", () => {
  it.each(PINNED)('%s %s is the pinned oracle input, and valid', async (type, file, name) => {
    const { laid } = await renderWithTala(fixtureText(type, file));
    expect(laid).toHaveLength(1);
    const first = laid[0] as (typeof laid)[number];
    expect(validateLayout(first.graph, first.model)).toEqual([]);
    const graph = toTala(first.graph).graph;
    const text = `${marshal(graph, 2)}\n`;
    await expect(text).toMatchFileSnapshot(join(INPUTS, `${name}.json`));
    expect(serialize(unmarshal(text))).toStrictEqual(serialize(graph));
  });

  it('has an edge laid out turned round (class `<|--`)', () => {
    const text = readFileSync(join(INPUTS, 'class-all-types.json'), 'utf8');
    expect(text).toContain('"reversedForLayout": true');
  });
});
