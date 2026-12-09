// Mermaid's own code, under the MIT License: see the NOTICE file.

// Not from TALA: the size of diagram that `layout: tala` lays out in a render (D790). D2's TALA
// has no such cap. Its limits (10,000 nodes, 50,000 edges, the work guards) are sized for
// native code with a deadline behind it; the port has neither a clock nor cancellation (D776),
// and a render is synchronous, so a diagram of a few hundred nodes would hold the page for a
// minute or more and then, often, end at one of TALA's work limits anyway. The cap is on the
// input alone, so the same diagram is refused on every machine, before any work is done.

import type { LayoutGraph } from '@mermaid-js/core/layout';
import { TalaInputError } from './in.ts';

/** The most nodes and groups, together, of a diagram that a render lays out with TALA (D790). */
export const MAX_RENDER_NODES = 200;
/** The most edges of a diagram that a render lays out with TALA (D790). */
export const MAX_RENDER_EDGES = 200;
/**
 * The default render-wide work budget of `layout: tala`, shared across all seeds and work
 * guards of one render (D851, amending D790).
 */
export const DEFAULT_RENDER_WORK_BUDGET = 200_000_000;

/** The caps of one engine. A test or a measurement lifts them; a render has the defaults. */
export interface SizeCap {
  readonly nodes: number;
  readonly edges: number;
}

export const RENDER_SIZE_CAP: SizeCap = { nodes: MAX_RENDER_NODES, edges: MAX_RENDER_EDGES };

/**
 * Throws `TalaInputError` for a diagram past `cap`, which the engine reports as `TALA_INPUT`
 * and draws with `layered`. Nodes and groups count together, as TALA makes a node of each.
 */
export function checkRenderSize(graph: LayoutGraph, cap: SizeCap = RENDER_SIZE_CAP): void {
  const nodes = graph.nodes.length + graph.groups.length;
  const why = 'larger diagrams take TALA minutes';
  if (nodes > cap.nodes) {
    throw new TalaInputError(
      `${nodes} nodes and groups are more than the ${cap.nodes} that layout "tala" takes (${why})`
    );
  }
  if (graph.edges.length > cap.edges) {
    throw new TalaInputError(
      `${graph.edges.length} edges are more than the ${cap.edges} that layout "tala" takes (${why})`
    );
  }
}
