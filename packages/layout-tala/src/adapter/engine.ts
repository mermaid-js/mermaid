// The plugin's `LayoutEngine`: the in pass, one TALA layout for each seed on its own clone,
// the choice among the results with the trials of the selected one (select.ts), and the out pass. It stands where D2's `Layout`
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
import type { PipelineStage } from '../engine/pipeline.ts';
import { InvariantError } from '../invariant/errors.ts';
import { TopologyError } from '../layoutgraph/topology-preflight-errors.ts';
import { WorkLimitError } from '../limits/work.ts';
import { TalaInputError, toTala } from './in.ts';
import { note } from './notes.ts';
import { toModel } from './out.ts';
import { DEFAULT_SEEDS, isAttemptFailure, normalizeSeeds } from './seeds.ts';
import { selectLayout } from './select.ts';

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
  if (error instanceof TalaInputError || error instanceof TopologyError) {
    return {
      code: 'TALA_INPUT',
      message: `TALA cannot lay the diagram out: ${error.message}; ${using}.`,
    };
  }
  // Every seed failed in a way Go reports as an error of the attempt (a result that does not
  // validate, a score that cannot be read).
  if (isAttemptFailure(error)) {
    return {
      code: 'TALA_FAILED',
      message: `TALA could not lay the diagram out: ${error.message}; ${using}.`,
    };
  }
  return undefined;
}

/**
 * One TALA layout of `graph`: the in pass, a clone and a run for each seed, the trials of the
 * selected result, and the out pass.
 */
export function layoutWithTala(
  graph: LayoutGraph,
  seeds: readonly number[],
  options: TalaEngineOptions = {}
): LayoutModel {
  const input = toTala(graph);
  const best = selectLayout(
    { graph: input.graph, workLimit: options.workLimit, stages: options.stages },
    seeds
  );
  return toModel(input, best.graph);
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
