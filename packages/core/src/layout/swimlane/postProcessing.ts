// Ported from v12 `swimlanes/postProcessing.ts` at upstream `c9b12739f` (D532). Changed: typed
// against the engine's `layoutData.ts` (no casts); `liftRailsOffForeignEdgeLabels` (#634).
// cspell:ignore raykov Wybrow
import type { Edge, LayoutData, Node } from './layoutData.ts';
import {
  clipEdgeEndpointsToNodeBoundaries,
  prepareEdgeEndpointsForRenderer,
} from './direction/endpointClip.ts';
import {
  cropEdgeEndsToShapes,
  revertUnsafeCrops,
  restoreLabelledDetours,
} from './direction/edgeEndCrop.ts';
import { orthogonalizePolyline, simplifyPolyline } from './direction/geometry.ts';
import { applyBtDirectionTransform, applyLrDirectionTransform } from './direction/lrTransform.ts';
import { portSwapToLShape } from './direction/portSwap.ts';
import { collapseShortTerminalStub } from './direction/terminalStub.ts';
import {
  collapseRedundantRectangularDoglegs,
  liftObstacleHuggingSameSideRails,
  liftRailsOffForeignEdgeLabels,
  liftTopLaneTitleBandsAboveRails,
  reassignCrossingExternalRailChannels,
  resolveRenderedOrthogonalCrossings,
  separateSharedRenderedTerminalLanes,
  shiftLeftLaneTitleBandsLeftOfRails,
  shortcutRedundantOrthogonalJogs,
  swapDestinationTerminalTailsToReduceCrossings,
} from './direction/materializedGeometry.ts';
import { simplifyDetouredEdges } from './direction/detourSimplification.ts';
import { collapseRouteSpikes } from './direction/spikeRemoval.ts';
import { anchorLabelsToPolyline } from './direction/labelAnchoring.ts';
import { straightenCollinearSiblingDetours } from './direction/siblingSharedFaceRouting.ts';
import { nudgeSharedInteriorSubpaths } from './direction/sharedTrackNudging.ts';
import { straightenAlignedCrossLaneEdges } from './direction/alignedEdgeStraightening.ts';
import { alignTerminalLegsToPorts } from './direction/terminalLegAlignment.ts';
export { validateSwimlanesLayout } from './direction/validation.ts';

/**
 * Straightens edges between aligned nodes in different lanes and moves terminal legs onto their
 * ports, then re-anchors labels and endpoints of the moved routes.
 */
function alignTerminalLegsAndRefresh(edges: Edge[], nodeByIdMap: Map<string, Node>): void {
  const straightened = straightenAlignedCrossLaneEdges(edges, nodeByIdMap);
  if (alignTerminalLegsToPorts(edges, nodeByIdMap) || straightened) {
    anchorLabelsToPolyline(edges, nodeByIdMap);
    prepareEdgeEndpointsForRenderer(edges, nodeByIdMap);
  }
}

/** Applies direction transforms and post-routing cleanup to a swimlane layout. */
export function postProcessSwimlaneLayout(layout: LayoutData, direction?: string): void {
  const nodes = layout.nodes;
  const edges = layout.edges;
  const contentNodes = nodes.filter((n) => !n.isGroup);

  // TB is the canonical orientation. LR/RL rotate rank progression onto X;
  // BT mirrors the canonical Y progression. Cleanup passes below operate in
  // whichever coordinate system this step leaves behind.
  if (
    (direction === 'LR' || direction === 'RL') &&
    contentNodes.length > 0 &&
    !applyLrDirectionTransform(layout, direction)
  ) {
    return;
  }

  if (direction === 'BT' && contentNodes.length > 0 && !applyBtDirectionTransform(layout)) {
    return;
  }

  for (const edge of edges) {
    if (edge.isLayoutOnly) {
      continue;
    }
    const pts = edge.points;
    if (!pts || pts.length < 2) {
      continue;
    }
    edge.points = simplifyPolyline(orthogonalizePolyline(pts));
  }

  simplifyDetouredEdges(edges, nodes);

  // Prefer shorter sibling routes when a local port shift keeps them clear.
  straightenCollinearSiblingDetours(edges, nodes);

  // Swap a source port only when it produces a clear L-shape with fewer bends.
  portSwapToLShape(edges, nodes);

  const nodeByIdMap = new Map<string, Node>();
  for (const n of nodes) {
    nodeByIdMap.set(n.id, n);
  }
  // Initial label anchoring against the routed polylines. The cleanup passes
  // below (nudging, terminal-lane splits, crossing resolution) can still reshape
  // these polylines, so labels are re-anchored once more at the end.
  anchorLabelsToPolyline(edges, nodeByIdMap);

  clipEdgeEndpointsToNodeBoundaries(edges, nodeByIdMap);

  // Retarget short terminal stubs that are hidden by endpoint clipping.
  collapseShortTerminalStub(edges, nodeByIdMap);

  // Wybrow-style shared-track nudge. The router may legitimately bundle
  // connectors onto the same rail, but before rendering those coincident
  // middle rails must be separated into nearby parallel tracks. This pass
  // keeps endpoint stubs pinned and only offsets interior H/V segments whose
  // same-axis span overlaps another edge.
  nudgeSharedInteriorSubpaths(edges, nodeByIdMap);

  // Materialized-render terminal lane split. The raw layout can still look
  // valid while the renderer's endpoint clipping creates coincident first/last
  // stubs on a shared node face. Split those visible terminal rails before the
  // endpoint-duplication handoff pins them.
  separateSharedRenderedTerminalLanes(edges, nodeByIdMap);

  // Once terminal lanes have been separated, some earlier same-track detours
  // become unnecessary. Remove only provably redundant rectangular doglegs;
  // safety checks preserve obstacle clearance and the newly split lanes.
  collapseRedundantRectangularDoglegs(edges, nodeByIdMap);

  // Same-side rails can be routed just inside a taller intervening node's
  // border. Lift those rails outside the blocker before crossing cleanup.
  liftObstacleHuggingSameSideRails(edges, nodeByIdMap);

  // Some shared-destination crossings only improve when two terminal ports
  // exchange places together. Try that bounded transaction before falling back
  // to whole-edge reroutes.
  swapDestinationTerminalTailsToReduceCrossings(edges, nodeByIdMap);

  const finalizeRenderedEdges = (): void => {
    resolveRenderedOrthogonalCrossings(edges, nodeByIdMap);
    // Crossing cleanup can bring a route onto a face another edge already leaves or
    // enters from, so split shared terminal lanes again before endpoints are pinned.
    separateSharedRenderedTerminalLanes(edges, nodeByIdMap);
    reassignCrossingExternalRailChannels(edges, nodeByIdMap);
    shortcutRedundantOrthogonalJogs(edges, nodeByIdMap);
    anchorLabelsToPolyline(edges, nodeByIdMap);
    prepareEdgeEndpointsForRenderer(edges, nodeByIdMap);
    liftObstacleHuggingSameSideRails(edges, nodeByIdMap);
    // v13 (#634): labels are anchored by now; move rails that run along another edge's label.
    liftRailsOffForeignEdgeLabels(edges, nodeByIdMap);
    anchorLabelsToPolyline(edges, nodeByIdMap);
    prepareEdgeEndpointsForRenderer(edges, nodeByIdMap);
  };

  // Wybrow-style crossing cleanup for the materialized render geometry. This
  // pass only activates when strict H/V crossings remain after the lower-level
  // nudging passes. It tries bounded port-pair and outer-channel candidates,
  // preserving obstacle clearance. One edge alone is rerouted only to reduce the
  // rendered crossing count, or to take bends off an equally crossing route
  // without lengthening it (D919).
  finalizeRenderedEdges();

  // Renderer endpoint preparation materializes the visible endpoint geometry.
  // Run the shared-track pass once more on that visible shape, then refresh
  // labels and endpoint handoff. `prepareEdgeEndpointsForRenderer` is
  // idempotent, so unchanged edges do not accumulate duplicate endpoints.
  nudgeSharedInteriorSubpaths(edges, nodeByIdMap);

  // Endpoint preparation materializes the renderer-facing terminal stubs. In
  // long return-edge cases those stubs can reveal a crossing that was not
  // present in the pre-materialized route, so run the bounded cleanup once
  // more and then re-prepare the endpoints it reshaped.
  finalizeRenderedEdges();

  // The passes above can route an edge between two aligned nodes in different lanes around a
  // corner, or leave a terminal leg off its node's port: beside a diamond's vertex, or against a
  // rectangle's corner. Straighten the edge, or move the leg onto the port, where that is clear.
  alignTerminalLegsAndRefresh(edges, nodeByIdMap);

  // Only now: a spike left between the cleanup rounds shows the next round a crossing to move the
  // edge away from, and cutting it early leaves that edge running through a node.
  if (collapseRouteSpikes(edges)) {
    anchorLabelsToPolyline(edges, nodeByIdMap);
    prepareEdgeEndpointsForRenderer(edges, nodeByIdMap);
  }

  // Swimlane title bands are visual headers, not routing obstacles. After all
  // edge geometry is final, move the aligned title bands out of any clear rail
  // that still crosses the title section.
  liftTopLaneTitleBandsAboveRails(edges, nodeByIdMap, direction);
  shiftLeftLaneTitleBandsLeftOfRails(edges, nodeByIdMap, direction);
  // Moving one aligned title band can expose a second title/rail interaction
  // after the group bounds settle. The passes are idempotent, so one bounded
  // repeat keeps headers out of late crossing-cleanup routes without rerouting
  // the edges again.
  liftTopLaneTitleBandsAboveRails(edges, nodeByIdMap, direction);
  shiftLeftLaneTitleBandsLeftOfRails(edges, nodeByIdMap, direction);

  const originals = cropEdgeEndsToShapes(edges, nodeByIdMap);
  if (originals.size) {
    prepareEdgeEndpointsForRenderer([...originals.keys()], nodeByIdMap);
    revertUnsafeCrops(originals, nodeByIdMap);
    anchorLabelsToPolyline(edges, nodeByIdMap);
    restoreLabelledDetours(originals, nodeByIdMap);
  }
}
