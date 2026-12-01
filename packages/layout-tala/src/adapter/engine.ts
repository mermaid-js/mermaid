// Mermaid's own code, under the MIT License: see the NOTICE file.

/*!
 * @mermaid-js/layout-tala: MPL-2.0 AND BSD-3-Clause AND MIT. TALA (c) 2022 Terrastruct Inc.,
 * Go (c) The Go Authors; NOTICE in the npm package. Source of each version, by its release tag:
 * https://github.com/mermaid-js/mermaid-v13/tree/@mermaid-js/layout-tala@<version>/packages/layout-tala
 */
// A minifier keeps the comment above: it is the notice the engine chunk carries (D818, MPL §3.2).
// The plugin's `LayoutEngine`: the in pass, one TALA layout for each seed on its own clone,
// the choice among the results with the trials of the selected one (select.ts), and the out pass. It stands where D2's `Layout`
// (d2 d2layouts/d2talalayout/layout.go, d2 411e9ce52) stands.
//
// A layout that cannot finish is reported and laid out by core's `layered`, whatever stopped
// it: every seed passing a work guard's limit (TALA's way to stop a run, in place of
// cancellation), failing an invariant or panicking, a graph beyond TALA's limits or beyond the
// size a render takes (D790), or a mistake in the port.

import { layered } from '@mermaid-js/core/layout';
import type {
  LayoutContext,
  LayoutEngine,
  LayoutGraph,
  LayoutModel,
} from '@mermaid-js/core/layout';
import type { PipelineStage } from '../engine/pipeline.ts';
import { TopologyError } from '../layoutgraph/topology-preflight-errors.ts';
import { GraphSizeError } from '../invariant/errors.ts';
import { MAX_GRAPH_SIZE, RenderWorkBudget, WorkLimitError } from '../limits/work.ts';
import { TalaInputError, toTala } from './in.ts';
import { note } from './notes.ts';
import { toModel } from './out.ts';
import { DEFAULT_SEEDS, isAttemptFailure, normalizeSeeds } from './seeds.ts';
import { selectLayout } from './select.ts';
import { checkRenderSize, DEFAULT_RENDER_WORK_BUDGET } from './size-cap.ts';
import type { SizeCap } from './size-cap.ts';

/** `mermaid`'s own warning for a pin that the layout that draws does not place (D784). */
const PINS_IGNORED = {
  code: 'LAYOUT_PIN_IGNORED',
  message: 'The layout that draws ignores pins.',
};

/** What a test or the bench changes about a run. A render uses the defaults. */
export interface TalaEngineOptions {
  /** The work budget of each seed's run: the limit of its transaction work guard. */
  readonly workLimit?: number;
  /**
   * The render-wide work budget shared across all seeds and guards of one render (D851).
   * `talaEngineWith` defaults this to `DEFAULT_RENDER_WORK_BUDGET`; `layoutWithTala` leaves it
   * unset (unbounded) unless provided. Passing `Infinity` lifts the budget.
   */
  readonly workBudget?: number;
  /** The pipeline's stages, in place of TALA's own. */
  readonly stages?: readonly PipelineStage[];
  /** The size of diagram the engine takes, in place of a render's (D790). */
  readonly sizeCap?: SizeCap;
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
function fallbackNote(error: unknown, pinned: boolean): { code: string; message: string } {
  const using = 'using the built-in layered engine';
  const text = error instanceof Error ? error.message : String(error);
  if (error instanceof GraphSizeError) {
    // The one invariant an author can break: said in plain words, not as the engine reports it.
    const size = `${Math.round(error.width)} by ${Math.round(error.height)}`;
    const pins = pinned ? ' Pins that are more than that apart do this.' : '';
    return {
      code: 'TALA_FAILED',
      message: `TALA draws nothing wider or taller than ${MAX_GRAPH_SIZE} px, and this diagram came to ${size}; ${using}.${pins}`,
    };
  }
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
  const renderBudget =
    options.workBudget === undefined || options.workBudget === Infinity
      ? undefined
      : new RenderWorkBudget(options.workBudget);
  const best = selectLayout(
    {
      graph: input.graph,
      workLimit: options.workLimit,
      stages: options.stages,
      renderBudget,
    },
    seeds
  );
  return toModel(input, best.graph);
}

/** The engine of `layout: tala`, with `options` for a test or the bench. */
export function talaEngineWith(options: TalaEngineOptions): LayoutEngine {
  const runOptions: TalaEngineOptions = {
    ...options,
    workBudget: options.workBudget ?? DEFAULT_RENDER_WORK_BUDGET,
  };
  return (graph, ctx) => {
    try {
      // D790: a diagram past the cap is not started. `layoutWithTala` itself has no cap, for
      // the bench and for measurements.
      checkRenderSize(graph, options.sizeCap);
      return layoutWithTala(graph, seedsOf(ctx), runOptions);
    } catch (error) {
      const pinned = graph.nodes.some((n) => n.pin !== undefined);
      note(ctx?.config, fallbackNote(error, pinned));
      // `mermaid` asked the layout that was named, which places pins (`supports`), so it does
      // not warn. `layered` draws and places none: the engine says so itself (#1515).
      if (pinned) note(ctx?.config, PINS_IGNORED);
      return layered(graph, ctx);
    }
  };
}

/** The engine of `layout: tala`. */
export const talaEngine: LayoutEngine = talaEngineWith({});
