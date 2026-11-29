// The plugin's `LayoutEngine`: the in pass, one TALA layout for each seed on its own clone,
// the choice among the results with the trials of the selected one (select.ts), and the out pass. It stands where D2's `Layout`
// (d2 d2layouts/d2talalayout/layout.go, d2 411e9ce52) stands.
//
// A layout that cannot finish is reported and laid out by core's `layered`, whatever stopped
// it: every seed passing a work guard's limit (TALA's way to stop a run, in place of
// cancellation), failing an invariant or panicking, a graph beyond TALA's limits, or a mistake
// in the port.

import { layered } from '@mermaid-js/core/layout';
import type {
  LayoutContext,
  LayoutEngine,
  LayoutGraph,
  LayoutModel,
} from '@mermaid-js/core/layout';
import type { PipelineStage } from '../engine/pipeline.ts';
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

/**
 * The warning a failed layout is reported with. Every failure has one: a render never fails
 * because TALA did, it is drawn by `layered` and says so (D786).
 */
function fallbackNote(error: unknown): { code: string; message: string } {
  const using = 'using the built-in layered engine';
  const text = error instanceof Error ? error.message : String(error);
  if (error instanceof WorkLimitError) {
    return { code: 'TALA_WORK_LIMIT', message: `${text}; ${using}.` };
  }
  if (error instanceof TalaInputError || error instanceof TopologyError) {
    return { code: 'TALA_INPUT', message: `TALA cannot lay the diagram out: ${text}; ${using}.` };
  }
  // Every seed failed as Go reports it: a broken invariant, a panic (`GoPanic`), a result that
  // does not validate, a score that cannot be read.
  if (isAttemptFailure(error)) {
    return {
      code: 'TALA_FAILED',
      message: `TALA could not lay the diagram out: ${text}; ${using}.`,
    };
  }
  // Anything else is a mistake in the port (a `TypeError` the runtime threw, say). It stopped
  // the layout at once, in whichever seed or trial it happened, so that it shows as this
  // warning and not as a slightly different drawing.
  const name = error instanceof Error ? error.name : 'error';
  return {
    code: 'TALA_FAILED',
    message: `TALA stopped on an internal error (${name}: ${text}); ${using}.`,
  };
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
      note(ctx?.config, fallbackNote(error));
      return layered(graph, ctx);
    }
  };
}

/** The engine of `layout: tala`. */
export const talaEngine: LayoutEngine = talaEngineWith({});
