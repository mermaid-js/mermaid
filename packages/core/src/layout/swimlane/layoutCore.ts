// Ported from v12 `swimlanes/layoutCore.ts` at upstream `c9b12739f` (D532). Changed: spacing and
// tuning come from the adapter's `LayoutData.config` (`graph.spacing`, `ctx.config.swimlane`);
// the lane order the phases used, empty lanes beside their declared neighbours, is kept on
// `laneOrder` for the adapter; the curve choice (`basis` to `rounded`) is flowchart's (T1, the
// model has no curve); `validateSwimlanesLayout` only logged in v12, so it runs from the specs
// (`__tests__/ddlt.spec.ts`), not here.
import type { LayoutData } from './layoutData.ts';
import { postProcessSwimlaneLayout } from './postProcessing.ts';
import { sideLaneGap, toGraphView, topLaneGap, writeBackToLayoutData } from './helpers.ts';
import { sugiyamaLayout } from './pipeline.ts';
import { buildTopLaneOrder, resolveTopLaneOrder } from './phase2.options.ts';
import { withEmptyLanesBesideDeclaredNeighbours } from './laneOrdering.ts';
import { routeForDirection } from './turnedRouting.ts';
import { routeSelfLoops } from './selfLoops.ts';
import { fitLanesToRoutes, fitLanesToTitles, isPlaced } from './laneFit.ts';
import { placeNestedTitles } from './nestedTitles.ts';
import { reattachTerminals } from './terminalReattach.ts';
import { spreadParallelLabels } from './parallelLabels.ts';

export type SwimlaneDirection = 'TB' | 'LR' | 'BT' | 'RL';

/**
 * Pure swimlane layout core: ranks, orders and places the nodes, sizes the lanes, routes the
 * edges at right angles, turns the TB layout to the diagram's direction and cleans the routes up.
 * It mutates `data4Layout`.
 */
export function runSwimlaneLayoutCore(data4Layout: LayoutData): SwimlaneDirection {
  const g = toGraphView(data4Layout);
  const nodeGap = data4Layout.config.flowchart.nodeSpacing;
  const layerGap = data4Layout.config.flowchart.rankSpacing;
  const ignoreCrossLaneEdges = data4Layout.config.swimlane.ignoreCrossLaneEdges ?? true;
  const optimizeRanksByCrossings = data4Layout.config.swimlane.optimizeRanksByCrossings ?? true;
  const automaticLaneOrdering = data4Layout.config.swimlane.automaticLaneOrdering ?? false;
  const direction = data4Layout.direction;

  const columnsAcross = direction === 'TB' || direction === 'BT';
  const { ordered, coordinates, laneOrder } = sugiyamaLayout(g, {
    nodeGap,
    laneGap: (columnsAcross ? topLaneGap : sideLaneGap)(data4Layout.nodes, nodeGap),
    layerGap,
    ignoreCrossLaneEdges,
    optimizeRanksByCrossings,
    automaticLaneOrdering,
    direction,
    ...(data4Layout.fixedRanks ? { fixedRanks: data4Layout.fixedRanks } : {}),
  });
  writeBackToLayoutData(g, ordered, coordinates, { nodeGap, layerGap });
  // The phases size every lane with nodes; the adapter places the rest in this order.
  const empty = new Set(
    data4Layout.nodes.filter((n) => n.isGroup && !isPlaced(n)).map((n) => n.id)
  );
  data4Layout.laneOrder = withEmptyLanesBesideDeclaredNeighbours(
    resolveTopLaneOrder(g, laneOrder),
    buildTopLaneOrder(g),
    empty
  );

  // The layout phases above position nodes only; they do not emit edge routing.
  // Reset any edge points carried on the input so routeEdgesOrthogonal below is
  // the single source of truth for swimlane edge geometry.
  for (const edge of data4Layout.edges) {
    delete edge.points;
  }
  // v13: LR/RL route on the sizes the nodes are drawn at once turned (`turnedRouting.ts`).
  routeForDirection(data4Layout, direction);

  postProcessSwimlaneLayout(data4Layout, direction);
  // v13: ends v12 leaves off their (turned) boxes go back on them (`terminalReattach.ts`).
  reattachTerminals(data4Layout);
  // Where no anchor fitted on a bundle of parallel routes, give each label its own track.
  spreadParallelLabels(data4Layout);
  // v13: lanes hold every route, now that flowchart's groups have 20 padding (`laneFit.ts`).
  fitLanesToRoutes(data4Layout);
  // v12's router skips self-loops; v13's model routes every edge, widening lanes as needed.
  routeSelfLoops(data4Layout);
  // Along-flow self-loops can extend past the lanes; grow along the flow to hold them too.
  fitLanesToRoutes(data4Layout);
  // v13: a lane is at least as wide across the flow as its title (`laneFit.ts`).
  fitLanesToTitles(data4Layout);
  // v13: a nested group's title goes where no route runs through it (`nestedTitles.ts`).
  placeNestedTitles(data4Layout);

  return direction;
}
