// The plugin's `LayoutEngine`: the in pass, one TALA layout for each seed on its own clone,
// the choice among the results, and the out pass. It stands where D2's `Layout`
// (d2 d2layouts/d2talalayout/layout.go, d2 411e9ce52) stands.
//
// A run that cannot finish is reported and laid out by core's `layered`: when a work guard's
// limit is passed (TALA's way to stop a run, in place of cancellation), when TALA finds one of
// its invariants broken, or when the graph is beyond TALA's limits.

import { layered } from '@mermaid-js/core/layout';
import type {
  LayoutContext,
  LayoutEngine,
  LayoutGraph,
  LayoutModel,
} from '@mermaid-js/core/layout';
import { layout } from '../engine/layout.ts';
import type { PipelineStage } from '../engine/pipeline.ts';
import { InvariantError } from '../invariant/errors.ts';
import { boundingBox } from '../layoutgraph/bounds.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { MAX_TRANSACTION_WORK_UNITS, WorkLimitError } from '../limits/work.ts';
import { TalaInputError, toTala } from './in.ts';
import { note } from './notes.ts';
import { toModel } from './out.ts';
import { coordinateSeeds, DEFAULT_SEEDS, normalizeSeeds } from './seeds.ts';
import type { LayoutScore } from './seeds.ts';

/** What a test or the bench changes about a run. A render uses the defaults. */
export interface TalaEngineOptions {
  /** The work budget of each seed's run: the limit of its transaction work guard. */
  readonly workLimit?: number;
  /** The pipeline's stages, in place of TALA's own. */
  readonly stages?: readonly PipelineStage[];
}

/** The `tala.seeds` of the render's config, or the defaults with a note when it is invalid. */
function seedsOf(ctx: LayoutContext | undefined): readonly number[] {
  const section = (ctx?.config as { tala?: { seeds?: unknown } } | undefined)?.tala;
  if (section?.seeds === undefined) return DEFAULT_SEEDS;
  const list = normalizeSeeds(section.seeds);
  if (list.seeds !== undefined) return list.seeds;
  note(ctx?.config, {
    code: 'TALA_SEEDS_INVALID',
    message: `${list.problem}; using the default seeds ${DEFAULT_SEEDS.join(', ')}.`,
  });
  return DEFAULT_SEEDS;
}

/**
 * Provisional until #1479 ports `quality`: every result has the same penalty, so the smaller
 * drawing wins, and on a tie the later seed.
 */
function score(graph: Graph): LayoutScore {
  const bounds = boundingBox(graph);
  if (bounds === undefined) return { penalty: 0, area: Number.NaN };
  return { penalty: 0, area: (bounds.br.x - bounds.tl.x) * (bounds.br.y - bounds.tl.y) };
}

function fallbackNote(error: unknown): { code: string; message: string } | undefined {
  const using = 'using the built-in layered engine';
  if (error instanceof WorkLimitError) {
    return { code: 'TALA_WORK_LIMIT', message: `${error.message}; ${using}.` };
  }
  if (error instanceof InvariantError) {
    return {
      code: 'TALA_FAILED',
      message: `TALA could not lay the diagram out: ${error.message}; ${using}.`,
    };
  }
  if (error instanceof TalaInputError) {
    return {
      code: 'TALA_INPUT',
      message: `TALA cannot lay the diagram out: ${error.message}; ${using}.`,
    };
  }
  return undefined;
}

/** One TALA layout of `graph`: in pass, a clone and a run for each seed, out pass. */
export function layoutWithTala(
  graph: LayoutGraph,
  seeds: readonly number[],
  options: TalaEngineOptions = {}
): LayoutModel {
  const input = toTala(graph);
  const best = coordinateSeeds(
    seeds,
    (seed) =>
      layout(
        newRunContext('AutolayoutTransactions', options.workLimit ?? MAX_TRANSACTION_WORK_UNITS),
        input.graph,
        { seed, stages: options.stages }
      ),
    score
  );
  return toModel(input, best.result);
}

/** The engine of `layout: tala`, with `options` for a test or the bench. */
export function talaEngineWith(options: TalaEngineOptions): LayoutEngine {
  return (graph, ctx) => {
    try {
      return layoutWithTala(graph, seedsOf(ctx), options);
    } catch (error) {
      const fallback = fallbackNote(error);
      if (fallback === undefined) throw error;
      note(ctx?.config, fallback);
      return layered(graph, ctx);
    }
  };
}

/** The engine of `layout: tala`. */
export const talaEngine: LayoutEngine = talaEngineWith({});
