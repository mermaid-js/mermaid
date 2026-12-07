// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * Route post-processing (#1477) against Go on built graphs (review of #1501): what no pipeline
 * input decides. `tools/tala-oracle/built/postprocess.json` holds each graph in TALA's graph
 * JSON with the stage to run and why the case is there; the oracle reads it with TALA's decoder,
 * runs the stage twelve times (it stops if the runs disagree: a result that hangs on Go's map
 * order is no evidence, D780, D781) and writes the graph JSON after it, or `null` when the stage
 * left the graph as it was, to `generated/routing/postprocess-built.json`. The port reads the
 * same graph with its decoder, runs its stage and writes the graph again.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as routing from '@mermaid-js/layout-tala/routing';
import type { Graph } from '@mermaid-js/layout-tala/layoutgraph';
import { deserialize, parseLossless, serialize } from './graphjson/index.ts';
import type { SerializedGraph } from './graphjson/index.ts';

interface BuiltCase {
  readonly name: string;
  readonly why: string;
  readonly stage: string;
  readonly graph: SerializedGraph;
  readonly result: string;
  readonly after: SerializedGraph | null;
}

const GOLDEN = join(import.meta.dirname, 'generated', 'routing', 'postprocess-built.json');
const { cases } = parseLossless(readFileSync(GOLDEN, 'utf8')) as { cases: BuiltCase[] };

/** Each stage by Go's name, as the oracle's `postprocessStages` lists them. */
const STAGES: Readonly<Record<string, (g: Graph) => void>> = {
  Crosshatch: routing.routingCrosshatch,
  SimplifyEdgeRoutes: routing.routingSimplifyEdgeRoutes,
  SwapEdgePorts: routing.swapAllEdgePorts,
  StraightEdgesFallback: routing.routingStraightEdgesFallback,
  BalanceEdgeSegments: routing.routingBalanceEdgeSegments,
  FixClusterEdgeBranching: routing.routingFixClusterEdgeBranching,
  TraceEdgesToShapeBorder: routing.routingTraceEdgesToShapeBorder,
  ReorderDuplicates: routing.routingReorderDuplicates,
  NudgeEdgeChannels: routing.routingNudgeEdgeChannels,
  ShortcutEdgeRoutes: routing.routingShortcutEdgeRoutes,
};

describe('route post-processing on built graphs, against Go', () => {
  it('has cases, each with a reason', () => {
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) expect(c.why, c.name).toMatch(/\S/);
  });

  it.each(cases.map((c) => [`${c.stage} ${c.name}`, c] as const))('%s', (_name, c) => {
    const graph = deserialize(c.graph);
    const before = serialize(graph);
    const run = STAGES[c.stage];
    expect(run, c.stage).toBeDefined();
    let result = 'ok';
    try {
      run?.(graph);
    } catch (error) {
      result = `error: ${String(error)}`;
    }
    expect(result.startsWith('error'), result).toBe(c.result.startsWith('error'));
    expect(serialize(graph)).toStrictEqual(c.after ?? before);
  });
});
