// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * Shared helpers for the TALA conformance specs of the other graph diagram types (#1483, D789).
 * Split across `diagram-types*.spec.ts` so CI unit shards can run the slower types in parallel.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { validateLayout } from '@mermaid-js/core/layout';
import type { LayoutGraph } from '@mermaid-js/core/layout';
import { createMermaid } from 'mermaid';
import { endDistances } from './drawn-ends.ts';
import type { Pt } from '../flowchart-drawn.ts';
import { fixturesOf, fixtureText, renderWithTala } from './harness/mermaid-graphs.ts';
import type { TalaRender } from './harness/mermaid-graphs.ts';

/** How much further from an outline than under `layered` an end may be. */
const TOLERANCE = 2;
export const TIMEOUT = 180_000;

export const LOLLIPOP = 'class-diagram/baseline/relationships/two-way-and-lollipop.mmd';
export const GROUP_EDGES =
  'architecture/pr-check/should-render-an-architecture-diagram-with-group-edges.mmd';
// Nine composite states beside a 14×14 `[*]` start circle (cellSize = 21, n = 10 so Go TALA
// omits checkedPositionsCache): LocalOptimize spends ~1.21B units (~14 s), so a default render
// intentionally falls back to `layered` with `TALA_WORK_LIMIT` (D851). Conformance lifts the
// budget to check TALA's own layout invariants and edge ends, and asserts the default fallback
// separately in `diagram-types.spec.ts`.
export const OVER_RENDER_BUDGET =
  'state-diagram-v2/pr-check/should-render-edge-labels-correctly-with-multiple-transitions.mmd';

function engineOptionsFor(type: string, file: string): { workBudget: number } | undefined {
  return `${type}/${file}` === OVER_RENDER_BUDGET ? { workBudget: Infinity } : undefined;
}

/**
 * What the reader adds for a use case diagram: an actor is a glyph with its name under it, and
 * its edges end on the box it was measured at (D789), so that box is its outline. The boxes are
 * the graph's measured sizes, about where each actor's `<g>` sits.
 */
function actorBoxes(graph: LayoutGraph): (centres: ReadonlyMap<string, Pt>) => Pt[][] {
  return (centres) =>
    graph.nodes
      .filter((n) => n.shape === 'actor')
      .flatMap((n) => {
        const at = centres.get(n.id.replace(/^actor:/, ''));
        if (!at) return [];
        const [hw, hh] = [n.width / 2, n.height / 2];
        return [
          [
            [at[0] - hw, at[1] - hh],
            [at[0] + hw, at[1] - hh],
            [at[0] + hw, at[1] + hh],
            [at[0] - hw, at[1] + hh],
          ] as Pt[],
        ];
      });
}

/** The ends of `svg` further from an outline than the same end of `layered`'s. */
function worseThanLayered(talaSvg: string, layeredSvg: string, graph: LayoutGraph): string[] {
  const extra = actorBoxes(graph);
  const layered = endDistances(layeredSvg, extra);
  const worse: string[] = [];
  for (const [end, off] of endDistances(talaSvg, extra)) {
    const was = layered.get(end);
    if (was === undefined || off > was + TOLERANCE) {
      worse.push(`${end}: ${off.toFixed(1)} px (layered ${was?.toFixed(1) ?? '-'})`);
    }
  }
  return worse;
}

/** The ends of a fixture's TALA drawing that are further from an outline than `layered`'s. */
export async function endsWorseThanLayered(
  type: string,
  file: string,
  cached?: TalaRender
): Promise<string[]> {
  const text = fixtureText(type, file);
  const render = cached ?? (await renderWithTala(text, engineOptionsFor(type, file)));
  const first = render.laid[0];
  // A fixture that names another layout itself has no TALA drawing to check.
  if (!first) return [];
  const mermaid = createMermaid();
  mermaid.initialize({ deterministic: true });
  return worseThanLayered(render.svg, (await mermaid.render('d', text)).svg, first.graph);
}

export interface DiagramTypeCheckOptions {
  readonly fixtures?: readonly string[];
  readonly label?: string;
  readonly checkFixtureCount?: boolean;
}

/** Registers the layout-validity and edge-end checks for a diagram type (or a slice of it). */
export function registerDiagramTypeChecks(
  type: string,
  options: DiagramTypeCheckOptions = {}
): void {
  const fixtures = options.fixtures ?? fixturesOf(type, ['pr-check', 'baseline']);
  const label = options.label ?? `${type} with layout: tala`;
  const checkFixtureCount = options.checkFixtureCount ?? true;

  describe(label, () => {
    // Reuse each fixture's deterministic TALA render between its validity and edge-end checks.
    const renders = new Map<string, TalaRender>();
    afterAll(() => {
      renders.clear();
    });

    if (checkFixtureCount) {
      it('has fixtures to check', () => {
        expect(fixturesOf(type, ['pr-check', 'baseline']).length).toBeGreaterThan(5);
      });
    }

    it.each(fixtures)(
      '%s: valid layout',
      async (file) => {
        const render = await renderWithTala(fixtureText(type, file), engineOptionsFor(type, file));
        renders.set(file, render);
        expect(render.warnings.filter((w) => w.code.startsWith('TALA'))).toEqual([]);
        for (const { graph, model } of render.laid) {
          expect(validateLayout(graph, model)).toEqual([]);
        }
      },
      TIMEOUT
    );

    // Every fixture but the two skipped in `diagram-types.spec.ts`, which have a test of their own.
    it.each(fixtures.filter((file) => ![LOLLIPOP, GROUP_EDGES].includes(`${type}/${file}`)))(
      '%s: edge ends at the drawn outlines',
      async (file) => {
        expect(await endsWorseThanLayered(type, file, renders.get(file))).toEqual([]);
      },
      TIMEOUT
    );
  });
}
