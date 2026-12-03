import {
  createCommonLayoutRenderer,
  defaultMeasureLayout,
  type CommonLayoutRenderContext,
} from '../common/index.js';
import type { LayoutData, TerminalLabelKey } from '../../types.js';
import { setConfig } from '../../../diagram-api/diagramAPI.js';
// @ts-ignore TODO: Investigate D3 issue
import { curveLinear } from 'd3';
import ELK from 'elkjs/lib/elk.bundled.js';
import { type TreeData, findCommonAncestor } from './find-common-ancestor.js';
import { findSubgraphFeedbackEdges } from './subgraphFeedbackEdges.js';
import { orderNestedEdgeEnds } from './nestedEdgeOrder.js';
import { applyElkLineJumps } from './lineHops.js';
import { type EdgeEnds, type ElkDirection, nodesToSpreadPorts } from './spreadArrowheads.js';
import { clusterPaintsTitle } from '../../rendering-elements/clusters.js';
import { markerOffsets, markerOffsets2 } from '../../../utils/lineWithOffset.js';
import { getSubGraphTitleMargins } from '../../../utils/subGraphTitleMargins.js';
import { routeContacts, selfContacts } from './routeContacts.js';
import {
  EDGE_ROUTING_OPTIONS,
  PLACEMENT_OPTIONS,
  ROOT_EXPERIMENT_OVERRIDES,
  SUBGRAPH_EXPERIMENT_OVERRIDES,
} from './elkOptionCatalogue.js';

import {
  type P,
  type RectLike,
  outsideNode,
  computeNodeIntersection,
  outlineAttachPoint,
  replaceEndpoint,
  onBorder,
} from './geometry.js';

type Node = LayoutData['nodes'][number];
type Edge = LayoutData['edges'][number];

interface LabelData {
  width: number;
  height: number;
  wrappingWidth?: number;
}

interface ElkNodeOffset {
  posX: number;
  posY: number;
  x: number;
  y: number;
  depth: number;
  width: number;
  height: number;
}

interface NodeWithVertex {
  id: string;
  dir?: string;
  height?: number;
  intersect?: (point: P) => P | null;
  isGroup?: boolean;
  /**
   * Where ELK put this container, kept when `evenGroupFrames` moves the drawn
   * frame. Edge sections resolve against this, never against the moved frame.
   */
  elkOrigin?: { posX: number; posY: number };
  padding?: number;
  parentId?: string;
  shape?: string;
  width?: number;
  x?: number;
  y?: number;
  [key: string]: any;
  children?: NodeWithVertex[];
  labelData?: LabelData;
  labels?: { text?: string; width: number; height: number }[];
  layoutOptions?: Record<string, unknown>;
  offset?: ElkNodeOffset;
}

interface ElkSubgraphConfig {
  mergeEdges?: boolean;
  straightenEdges?: boolean;
  preset?: string;
  layeringStrategy?: string;
  layeringLayerBound?: number;
  nodePlacementAlignment?: string;
  nodePlacementStrategy?: string;
  cycleBreakingStrategy?: string;
}

interface ElkPreparedLayout {
  algorithm?: string;
}

interface ElkLayoutContext {
  algorithm?: string;
  /**
   * Extra root-graph `layoutOptions`, merged last over
   * {@link createRootElkGraph}'s defaults.
   *
   * NOT user-facing config: nothing in `config.schema.yaml` writes it and
   * production `render()` never sets it. It exists so the DDLT configuration
   * sweep can try ELK options that are currently hardcoded here — spacings,
   * edge routing, node placement — WITHOUT forking the layout pipeline. A
   * sweep that reimplemented `createRootElkGraph` would be measuring a graph
   * the browser never builds, which is the exact failure the single-pipeline
   * rule exists to prevent.
   *
   * Promote a winning option to a real default in `createRootElkGraph`, or to
   * a `config.elk.*` key if it should be author-controlled. Do not reach for
   * this from product code.
   */
  rootLayoutOptions?: Record<string, unknown>;
  common: { lineBreakRegex: RegExp };
  getConfig: () => any;
  interpolateToCurve: (interpolate: string | undefined, defaultCurve: unknown) => unknown;
  log: {
    debug: (...args: unknown[]) => void;
    error: (...args: unknown[]) => void;
    info: (...args: unknown[]) => void;
    warn: (...args: unknown[]) => void;
  };
}

interface ElkLayoutState {
  elkGraph: any;
  nodeDb: Record<string, NodeWithVertex>;
  parentLookupDb: TreeData;
}

interface ElkLayoutResult {
  children?: any[];
  edges?: any[];
}

type Side = 'start' | 'end';

const MIN_END_MARKER_SEGMENT_LENGTH = 8;

/**
 * How far `getLineFunctionsWithOffset` pulls a path end back along its last
 * segment to make room for this marker. Read from the same tables the edge
 * drawing uses, so a marker added there cannot be missed here — a missed one
 * leaves a stub shorter than the offset, and the pull-back then runs past the
 * previous point and flips the marker around.
 */
const markerPathOffset = (arrowType: unknown): number => {
  if (typeof arrowType !== 'string') {
    return 0;
  }
  return Math.max(
    (markerOffsets as Record<string, number>)[arrowType] ?? 0,
    (markerOffsets2 as Record<string, number>)[arrowType] ?? 0
  );
};

/**
 * `[arrowTypeStart, arrowTypeEnd]` per edge type.
 *
 * "No arrowhead on this end" is spelled `none`, which `addEdgeMarker` treats as
 * a deliberate absence. Spelling it `arrow_open` — the edge *type* meaning "no
 * arrowheads" — made it warn `Unknown arrow type: arrow_open` once per edge,
 * because that string is not a marker name. Diagrams whose db sets
 * `arrowTypeStart` itself (flowchart) never reached this fallback; state
 * diagrams, which do not, warned on every edge.
 */
const ARROW_MAP: Record<string, [string, string]> = {
  arrow_open: ['none', 'none'],
  arrow_cross: ['none', 'arrow_cross'],
  double_arrow_cross: ['arrow_cross', 'arrow_cross'],
  arrow_point: ['none', 'arrow_point'],
  double_arrow_point: ['arrow_point', 'arrow_point'],
  arrow_circle: ['none', 'arrow_circle'],
  double_arrow_circle: ['arrow_circle', 'arrow_circle'],
};

/**
 * Margin reserved at the ends of each side of a node, so that a port cannot be
 * placed on a corner. `alignDegenerateNodeToAnchor` treats a side shorter than
 * twice this as having no usable anchor span, so the option string below is
 * built from it — the two must not be able to disagree.
 */
export const PORTS_SURROUNDING_MARGIN = 12;
/** The margin spelled as an ELK margin, because `spacing.portsSurrounding` takes one. */
const PORTS_SURROUNDING = `[top=${PORTS_SURROUNDING_MARGIN},left=${PORTS_SURROUNDING_MARGIN},bottom=${PORTS_SURROUNDING_MARGIN},right=${PORTS_SURROUNDING_MARGIN}]`;
/** Padding between a subgraph frame and its children. ELK's own default is 12. */
const SUBGRAPH_PADDING = 24;
/**
 * Default `spacing.baseValue` for a subgraph that has no algorithm of its own.
 *
 * Every unset spacing derives from this, which is why it used to be 50: the
 * gap ELK derives for an edge approaching a node comes out at roughly half,
 * and below about 40 the approach ran shorter than the 10px arrowhead, so the
 * turn read as happening underneath it.
 *
 * Paying for that approach out of the base value overcharged everything else.
 * An edge routed down the inside of a frame claims a lane the same width, so a
 * group with a couple of them was pushed 50px clear of its own border on that
 * side and nowhere else — visible as a subgraph padded on one side only, for
 * no reason a reader can see.
 *
 * The two are now set separately: this stays tight, and
 * `elk.layered.spacing.edgeNodeBetweenLayers` buys the approach on its own.
 * An earlier note here claimed ELK ignored an explicit edge-node spacing "in
 * every key form"; it does honour the layered-scoped key, and the attempt that
 * failed had used `elk.layered.spacing.edgeEdgeBetweenLayers`, which is
 * edge-to-edge and a different quantity.
 */
const DEFAULT_SUBGRAPH_SPACING_BASE_VALUE = 24;
/**
 * Gap between two sibling nodes in a subgraph.
 *
 * Also used to derive from `spacing.baseValue`, so lowering that pulled a
 * group's nodes together until they tripped the validator's
 * `node-node-padding` rule — three fixtures went invalid on it. 50 is what the
 * old base value yielded, restored here so the base value is free to be small.
 *
 * Deliberately spelled the same way as the `elk.rectpacking` override in
 * `RECTPACKING_OPTIONS`: ELK reads `spacing.nodeNode` and `elk.spacing.nodeNode`
 * as the same option, so using both forms would leave a rectpacking container
 * carrying two values for it and no say in which one won.
 */
const DEFAULT_SUBGRAPH_NODE_SPACING = 50;
/** Inner padding reserved around a container that runs its own algorithm. */
const CONTAINER_PADDING = 15;
/** Same, for `elk.rectpacking`, which packs tighter. */
const RECTPACKING_CONTAINER_PADDING = 10;

/**
 * Shared layout options for elk.rectpacking — applied at both root level
 * and per-group level to reduce wasted space.
 * trybox: attempt box-like packing first for tighter results.
 * SCANLINE: width approximation scans node sizes instead of using a fixed target.
 * EQUAL_BETWEEN_STRUCTURES: distributes remaining whitespace evenly between children.
 */
const RECTPACKING_OPTIONS: Record<string, string | number> = {
  'spacing.baseValue': 15,
  'spacing.nodeNode': 15,
  'elk.aspectRatio': '1.6',
  'elk.expandNodes': 'true',
  'elk.rectpacking.trybox': 'true',
  'elk.rectpacking.packing.compaction.rowHeightReevaluation': 'true',
  'elk.rectpacking.packing.compaction.iterations': 10,
  'elk.rectpacking.whiteSpaceElimination.strategy': 'EQUAL_BETWEEN_STRUCTURES',
  'elk.rectpacking.widthApproximation.strategy': 'SCANLINE',
};

/**
 * Every option `buildSubgraphLayoutOptions` sets or overrides *because* a
 * container asked for its own algorithm. When cross-boundary edges force the
 * container back onto the inherited algorithm, all of these have to go — they
 * are not inert under `elk.layered`, so leaving them behind produced a hybrid
 * rather than the documented fallback. `nodeSize.*` is then re-applied with the
 * plain-subgraph title floor by the caller (`groupTitleSizeOptions`).
 */
const CONTAINER_ALGORITHM_OVERRIDES = [
  'nodeSize.constraints',
  'nodeSize.minimum',
  'elk.algorithm',
  'elk.aspectRatio',
  'elk.contentAlignment',
  'elk.expandNodes',
  'elk.padding',
  ...Object.keys(RECTPACKING_OPTIONS),
];

/**
 * Undo the algorithm-scoped options on a container, restoring the values a
 * plain subgraph would have had.
 */
export function clearContainerAlgorithmOptions(layoutOptions: Record<string, unknown>): void {
  for (const key of CONTAINER_ALGORITHM_OVERRIDES) {
    delete layoutOptions[key];
  }
  // `spacing.baseValue` and `spacing.nodeNode` are base options that the
  // rectpacking overrides stomp on, so restore the defaults rather than leaving
  // them unset. Missing the second one would silently hand the container back
  // ELK's own node spacing instead of ours.
  layoutOptions['spacing.baseValue'] = DEFAULT_SUBGRAPH_SPACING_BASE_VALUE;
  layoutOptions['spacing.nodeNode'] = DEFAULT_SUBGRAPH_NODE_SPACING;
}

/**
 * ELK algorithm ids a container may select through `@{ algorithm: … }`.
 *
 * The value comes from user-authored diagram metadata and would otherwise be
 * handed to ELK verbatim; an id ELK doesn't know aborts the whole layout and
 * blanks the diagram. Anything outside this list is ignored with a warning, so
 * a typo degrades to the default layout instead of losing the render.
 */
const CONTAINER_ALGORITHMS = new Set([
  'elk.layered',
  'elk.box',
  'elk.rectpacking',
  'elk.stress',
  'elk.force',
  'elk.mrtree',
  'elk.radial',
  'elk.sporeOverlap',
]);

/**
 * Resolve a container's requested layout algorithm, or `undefined` when the
 * request is absent, not a string, or not a supported ELK algorithm.
 */
export function resolveContainerAlgorithm(
  requested: unknown,
  log?: ElkLayoutContext['log']
): string | undefined {
  if (typeof requested !== 'string') {
    return undefined;
  }
  if (!CONTAINER_ALGORITHMS.has(requested)) {
    log?.warn(
      `Unknown container layout algorithm "${requested}". Supported values: ${[...CONTAINER_ALGORITHMS].join(', ')}. Falling back to the diagram's layout algorithm.`
    );
    return undefined;
  }
  return requested;
}

export function dir2ElkDirection(dir: unknown): 'RIGHT' | 'LEFT' | 'DOWN' | 'UP' {
  switch (dir) {
    case 'LR':
      return 'RIGHT';
    case 'RL':
      return 'LEFT';
    case 'TB':
    case 'TD': // TD is an alias for TB in Mermaid
      return 'DOWN';
    case 'BT':
      return 'UP';
    default:
      return 'DOWN';
  }
}

interface GroupTitleNode {
  shape?: string;
  labelData?: LabelData;
  labels?: { width?: number }[];
  padding?: number;
}

/**
 * The width the frame painter needs for the group's title, or 0 for cluster
 * shapes that paint no title (a note group's label is the note's text, which
 * the note node inside it paints; reserving it would size the frame for text
 * that never appears there).
 */
function groupTitleWidth(node: GroupTitleNode): number {
  if (!clusterPaintsTitle(node.shape)) {
    return 0;
  }
  // Match the frame painter's label width plus total horizontal padding.
  return (node.labelData?.width ?? node.labels?.[0]?.width ?? 0) + (node.padding ?? 0);
}

/**
 * ELK options reserving the painted title width before routing. Empty for
 * cluster shapes that paint no title, so they keep ELK's default sizing.
 */
function groupTitleSizeOptions(node: GroupTitleNode): Record<string, string> {
  if (!clusterPaintsTitle(node.shape)) {
    return {};
  }
  return {
    'nodeSize.constraints': '[MINIMUM_SIZE, NODE_LABELS]',
    'nodeSize.minimum': `(${groupTitleWidth(node)}, 0)`,
  };
}

export function buildSubgraphLayoutOptions(
  node: {
    dir?: string;
    shape?: string;
    padding?: number;
    labelData?: LabelData;
    metadata?: { algorithm?: unknown } & Record<string, unknown>;
  },
  elkConfig: ElkSubgraphConfig | undefined,
  algorithm: string | undefined,
  log?: ElkLayoutContext['log']
): Record<string, unknown> {
  // Every group gets its painted title width as a floor via
  // `groupTitleSizeOptions` below. Containers that run their own algorithm
  // override that floor with this wider, label-plus-both-paddings minimum.
  const labelW = node.labelData?.width ?? 0;
  const pad = node.padding ?? 0;
  const minWidth = labelW + 2 * pad;
  const labelH = node.labelData?.height ?? 0;
  // Hoisted, as in `createRootElkGraph`: the two functions resolve the same
  // preset for the same reasons, and reading alike is most of what keeps them
  // from drifting apart again.
  const preset = resolveElkPreset(elkConfig?.preset);

  const layoutOptions: Record<string, unknown> = {
    // Reserve the painted title width before routing. Enlarging a frame after
    // ELK has placed its ports leaves those ports inside the painted border.
    ...groupTitleSizeOptions(node),
    'spacing.baseValue': DEFAULT_SUBGRAPH_SPACING_BASE_VALUE,
    // The straight run an edge gets before the node it enters, bought on its
    // own rather than out of `spacing.baseValue` — see the note there. This is
    // the layered-scoped key; the unscoped `spacing.edgeNodeBetweenLayers` is
    // not an ELK id at all and setting it does nothing.
    //
    // 30, which is where the approach run stops improving: 40 measured the same
    // 30px shortest approach and only widened the lane this value also pays
    // for. That lane used to be the reason to go lower — the value is charged
    // TWICE against a group with an edge routed inside its frame, once between
    // the nodes and the lane and again between the lane and the frame, so the
    // group's extra width came out at exactly `36 + 2x`. `evenGroupFrames` now
    // pulls the frame in past the lane regardless, so a wider lane no longer
    // shows as lopsided padding and the only cost left is overall diagram size.
    //
    // Do NOT lower it further on that reasoning. Over the DDLT corpus this is
    // not monotonic: 30 and 40 leave one fixture invalid (the deliberate
    // merge-edge counterexample), while 20 leaves two and 25 leaves three —
    // `right-angles-not-curves` starts tripping `edge-parallel-segment-too-close`
    // because this spacing also separates edges running alongside each other in
    // the layer gap. 30 is the lowest value that keeps the corpus clean.
    'elk.layered.spacing.edgeNodeBetweenLayers': 30,
    // Separation between edges sharing a lane. Also raised off the base value,
    // so that lowering the base does not leave parallel edges touching.
    'elk.spacing.edgeEdge': 20,
    // Node separation, likewise bought on its own — see the note on the constant.
    'spacing.nodeNode': DEFAULT_SUBGRAPH_NODE_SPACING,
    // Breathing room between a frame and its children. Set explicitly rather
    // than left to ELK's default of 12. The top gets the same value as the
    // rest: ELK reserves the subgraph's own title strip on top of whatever is
    // given here, so adding the label height again double-counts it.
    'elk.padding': `[top=${SUBGRAPH_PADDING},left=${SUBGRAPH_PADDING},bottom=${SUBGRAPH_PADDING},right=${SUBGRAPH_PADDING}]`,
    'nodeLabels.placement': '[H_CENTER V_TOP, INSIDE]',

    'elk.layered.mergeEdges': elkConfig?.mergeEdges,
    'elk.layered.nodePlacement.bk.fixedAlignment':
      elkConfig?.nodePlacementAlignment ?? preset.alignment,
    // The preset resolves child placement separately from root placement.
    // Named presets retain their previous strategies; explicit options win.
    //
    // ONE key, fully qualified. ELK reads `nodePlacement.strategy` and
    // `elk.layered.nodePlacement.strategy` as the same option, so listing both
    // — as this did — leaves the container holding two values for it with no
    // say in which wins, and quietly ignores an explicit `nodePlacementStrategy`.
    'elk.layered.nodePlacement.strategy':
      elkConfig?.nodePlacementStrategy ?? preset.containerPlacement,
    // Resolved here as well as at the root, because a container laid out on its
    // own never sees the root's value and falls back to ELK's default, GREEDY.
    // That reverses a different edge than the preset asked for, so a composite
    // containing a loop opens on whichever node greedy promoted to a source
    // rather than on its own start node. Same key and same resolution as the
    // root, so `legacy` reproduces the old rendering inside frames too.
    'elk.layered.cycleBreaking.strategy': elkConfig?.cycleBreakingStrategy ?? preset.cycleBreaking,
    // PORT_POSITION lets a node shift so an edge can leave straight rather than
    // bending immediately off the port.
    'elk.layered.nodePlacement.networkSimplex.nodeFlexibility': 'PORT_POSITION',
    // Keep a frame's ports off its own corners. See the note in
    // `createRootElkGraph`; a container is where this bites hardest, because a
    // cross-boundary edge attaches to the frame rather than to a node inside it.
    'elk.spacing.portsSurrounding': PORTS_SURROUNDING,
  };

  // Apply per-group algorithm from metadata (e.g. @{algorithm: elk.box}).
  // SEPARATE_CHILDREN is required so the subgraph's algorithm actually
  // runs instead of being swallowed by the root INCLUDE_CHILDREN policy.
  const algo = resolveContainerAlgorithm(node.metadata?.algorithm, log);
  if (algo) {
    // These algorithms also need a minimum height for their title strip.
    const padTop = labelH + CONTAINER_PADDING;
    layoutOptions['nodeSize.constraints'] = '[MINIMUM_SIZE, NODE_LABELS]';
    // The minimum has to clear the whole reserved strip — the label plus the
    // padding above and below it — not just the label height, or a container
    // whose children are shorter than its own chrome comes out too short.
    layoutOptions['nodeSize.minimum'] = `(${minWidth}, ${padTop + CONTAINER_PADDING})`;
    layoutOptions['elk.algorithm'] = algo;
    layoutOptions['elk.hierarchyHandling'] = 'SEPARATE_CHILDREN';
    layoutOptions['elk.aspectRatio'] = '2.0';
    layoutOptions['elk.contentAlignment'] = 'H_CENTER V_TOP';
    layoutOptions['elk.expandNodes'] = 'true';
    // Reserve top padding for the label so children don't overlap it
    layoutOptions['elk.padding'] =
      `[top=${padTop},left=${CONTAINER_PADDING},bottom=${CONTAINER_PADDING},right=${CONTAINER_PADDING}]`;

    // Tighter spacing for rectpacking — uses smaller padding for nested containers.
    if (algo === 'elk.rectpacking') {
      const rectPadTop = labelH + RECTPACKING_CONTAINER_PADDING;
      Object.assign(layoutOptions, RECTPACKING_OPTIONS, {
        'elk.padding': `[top=${rectPadTop},left=${RECTPACKING_CONTAINER_PADDING},bottom=${RECTPACKING_CONTAINER_PADDING},right=${RECTPACKING_CONTAINER_PADDING}]`,
        'nodeSize.minimum': `(${minWidth}, ${rectPadTop + RECTPACKING_CONTAINER_PADDING})`,
      });
    }
  } else if (node.dir) {
    // Directional subgraph without explicit algorithm — run the parent layered
    // algorithm in the subgraph's own coordinate system.
    layoutOptions['elk.algorithm'] = algorithm;
    layoutOptions['elk.direction'] = dir2ElkDirection(node.dir);
    layoutOptions['elk.hierarchyHandling'] = 'SEPARATE_CHILDREN';
  }

  // Container-scoped experiments. Spacing, padding and label placement only
  // bite here — an option set on the root never reaches inside a frame.
  Object.assign(layoutOptions, SUBGRAPH_EXPERIMENT_OVERRIDES);

  return layoutOptions;
}

/**
 * Identify the entry node of each recursive flow so it can be pinned to the top.
 *
 * `elk.layered` must break cycles before it can rank nodes, and its default
 * cycle-breaking heuristic is purely degree-based — it has no notion of an
 * "entry point". So as soon as a flow loops back on itself (recursion), the
 * first-declared node can be ranked in the middle of the layout, scrambling the
 * reading order and hiding where the flow starts.
 *
 * For each container (grouped by `parentId`) we look only at edges internal to
 * that container and find its weakly-connected components. A component with no
 * natural source — no node with in-degree 0 once self-loops are ignored — must
 * contain a cycle. For such components we break cycles greedily in edge
 * declaration order: an edge that would close a directed cycle is treated as a
 * back-edge and skipped, and the entry is the first node in declaration order
 * that is a source of the remaining forward edges. Raw in-degree alone cannot
 * find it — a back-edge feeding the true entry hides it, and nominating by
 * node declaration order instead scrambles the layout (#79). Acyclic
 * components always have a source and nominate nothing, leaving their layout
 * untouched. The caller pins each nominee to the first layer with
 * `elk.layered.layering.layerConstraint = FIRST`.
 *
 * @param nodes - layout nodes in declaration order
 * @param edges - layout edges referencing node ids via `source`/`target`
 * @returns the ids of nodes to constrain to the first layer
 */
export function findCyclicEntryNodes(
  nodes: { id: string; parentId?: string }[],
  edges: { source?: string | number; target?: string | number }[]
): Set<string> {
  const entries = new Set<string>();

  // Group node ids by container, preserving declaration order within each group.
  const groups = new Map<string | undefined, string[]>();
  for (const { id, parentId } of nodes) {
    const group = groups.get(parentId);
    if (group) {
      group.push(id);
    } else {
      groups.set(parentId, [id]);
    }
  }

  for (const ids of groups.values()) {
    const idSet = new Set(ids);
    const inDegree = new Map<string, number>(ids.map((id) => [id, 0]));
    // Undirected adjacency, used only to find weakly-connected components.
    const neighbors = new Map<string, string[]>(ids.map((id) => [id, []]));
    // Container-internal directed edges in declaration order, for the
    // cycle-breaking fallback below.
    const internalEdges: [string, string][] = [];

    for (const edge of edges) {
      const source = edge.source == null ? undefined : String(edge.source);
      const target = edge.target == null ? undefined : String(edge.target);
      // Restrict to edges internal to this container; ignore self-loops.
      if (!source || !target || source === target) {
        continue;
      }
      if (!idSet.has(source) || !idSet.has(target)) {
        continue;
      }
      inDegree.set(target, (inDegree.get(target) ?? 0) + 1);
      neighbors.get(source)!.push(target);
      neighbors.get(target)!.push(source);
      internalEdges.push([source, target]);
    }

    // Label weakly-connected components.
    const component = new Map<string, number>();
    let componentCount = 0;
    for (const id of ids) {
      if (component.has(id)) {
        continue;
      }
      const stack = [id];
      component.set(id, componentCount);
      while (stack.length > 0) {
        const current = stack.pop()!;
        for (const next of neighbors.get(current)!) {
          if (!component.has(next)) {
            component.set(next, componentCount);
            stack.push(next);
          }
        }
      }
      componentCount++;
    }

    // A component with no in-degree-0 node necessarily contains a cycle.
    const hasSource = new Array<boolean>(componentCount).fill(false);
    for (const id of ids) {
      if ((inDegree.get(id) ?? 0) === 0) {
        hasSource[component.get(id)!] = true;
      }
    }
    if (!hasSource.includes(false)) {
      continue;
    }

    // Recover each source-less component's entry by breaking cycles greedily
    // in edge declaration order: skip any edge that would close a directed
    // cycle (a back-edge). The surviving forward edges are acyclic, so every
    // component regains at least one source; nominate the first one in
    // declaration order.
    const forward = new Map<string, string[]>(ids.map((id) => [id, []]));
    const residualInDegree = new Map<string, number>(ids.map((id) => [id, 0]));
    const reaches = (from: string, to: string): boolean => {
      const seen = new Set<string>([from]);
      const stack = [from];
      while (stack.length > 0) {
        const current = stack.pop()!;
        if (current === to) {
          return true;
        }
        for (const next of forward.get(current)!) {
          if (!seen.has(next)) {
            seen.add(next);
            stack.push(next);
          }
        }
      }
      return false;
    };
    for (const [source, target] of internalEdges) {
      if (reaches(target, source)) {
        continue;
      }
      forward.get(source)!.push(target);
      residualInDegree.set(target, (residualInDegree.get(target) ?? 0) + 1);
    }

    const nominated = new Array<boolean>(componentCount).fill(false);
    for (const id of ids) {
      const c = component.get(id)!;
      if (!hasSource[c] && !nominated[c] && residualInDegree.get(id) === 0) {
        entries.add(id);
        nominated[c] = true;
      }
    }
  }

  return entries;
}

/**
 * When `elk.keepEntryNodeOnTop` is enabled, pin each recursive flow's entry node
 * to the first layer so the diagram reads from its entry instead of an arbitrary
 * point in the loop. No-op when the option is off or the graph is acyclic, so
 * existing ELK diagrams are unaffected unless they opt in.
 */
function applyCyclicEntryConstraint(
  data4Layout: LayoutData,
  nodeDb: Record<string, NodeWithVertex>
): void {
  if (!data4Layout.config.elk?.keepEntryNodeOnTop) {
    return;
  }

  const entryNodeIds = findCyclicEntryNodes(
    data4Layout.nodes,
    data4Layout.edges.map((edge) => ({ source: edge.start, target: edge.end }))
  );

  for (const id of entryNodeIds) {
    const elkNode = nodeDb[id];
    if (elkNode) {
      elkNode.layoutOptions = {
        ...elkNode.layoutOptions,
        'elk.layered.layering.layerConstraint': 'FIRST',
      };
    }
  }
}

export function prepareLayoutForElk(
  data4Layout: LayoutData,
  context: CommonLayoutRenderContext<ElkPreparedLayout>
): ElkPreparedLayout {
  const elkContext = getElkLayoutContext(context);
  syncHostConfig(elkContext);
  applyElkEdgeRenderData(data4Layout, elkContext);
  return { algorithm: elkContext.algorithm };
}

export async function runElkLayoutCore(
  data4Layout: LayoutData,
  context: CommonLayoutRenderContext<ElkPreparedLayout>
): Promise<ElkLayoutResult> {
  const elkContext = getElkLayoutContext(context);
  const layoutState = buildElkGraphFromLayoutData(data4Layout, elkContext);

  // @ts-ignore - ELK is not typed
  const elk = new ELK();
  elkContext.log.info('Drawing flowchart using v4 renderer', elk);

  const graph = await runElkLayout(elk, layoutState.elkGraph, elkContext.log);
  applyElkLayoutResult(data4Layout, graph, layoutState, elkContext.log);
  orderNodesForElkPaint(data4Layout.nodes);
  return graph;
}

export function buildElkGraphFromLayoutData(
  data4Layout: LayoutData,
  elkContext: ElkLayoutContext
): ElkLayoutState {
  const nodeDb: Record<string, NodeWithVertex> = {};
  const elkGraph = createRootElkGraph(
    data4Layout,
    elkContext.algorithm,
    elkContext.rootLayoutOptions
  );

  const dir = (data4Layout as { direction?: string }).direction ?? 'DOWN';
  elkGraph.layoutOptions['elk.direction'] = dir2ElkDirection(dir);

  const parentLookupDb = addSubGraphs(data4Layout.nodes, elkContext.log);
  addVertices(data4Layout.nodes, elkGraph, nodeDb, elkContext);
  addEdgesToElkGraph(data4Layout, elkGraph, nodeDb, elkContext);
  configureSubgraphNodes(data4Layout, nodeDb, parentLookupDb, elkContext);
  configureCrossHierarchyEdges(elkGraph, nodeDb, parentLookupDb, elkContext.log);
  if (data4Layout.config.elk?.orientFeedbackEdges !== false) {
    reverseSubgraphFeedbackEdges(elkGraph, parentLookupDb);
  }
  spreadCrowdedArrowheads(data4Layout, elkGraph.edges, nodeDb, parentLookupDb);
  orderEdgesByNesting(elkGraph, parentLookupDb);
  applyCyclicEntryConstraint(data4Layout, nodeDb);

  return { elkGraph, nodeDb, parentLookupDb };
}

/**
 * Hand ELK the edges that re-enter a subgraph the other way round, so ELK sees no cycle through
 * the collapsed subgraph and routes them downstream instead of around it. `applyElkEdgeLayout`
 * restores the direction.
 */
function reverseSubgraphFeedbackEdges(elkGraph: { edges: any[] }, parentLookupDb: TreeData): void {
  const flags = findSubgraphFeedbackEdges(
    elkGraph.edges.map((edge) => ({ source: edge.sources[0], target: edge.targets[0] })),
    parentLookupDb
  );
  elkGraph.edges.forEach((edge, index) => {
    if (flags[index]) {
      [edge.sources, edge.targets] = [edge.targets, edge.sources];
      edge.layoutReversed = true;
    }
  });
}

/**
 * Hand ELK an edge from inside a subgraph before the edge from that subgraph's border when both
 * share their other end, so ELK's model order does not cross them (see `orderNestedEdgeEnds`).
 */
function orderEdgesByNesting(elkGraph: { edges: any[] }, parentLookupDb: TreeData): void {
  const order = orderNestedEdgeEnds(
    elkGraph.edges.map((edge) => ({ source: edge.sources[0], target: edge.targets[0] })),
    parentLookupDb
  );
  elkGraph.edges = order.map((index) => elkGraph.edges[index]);
}

export const render = createCommonLayoutRenderer<ElkLayoutResult, ElkPreparedLayout>({
  afterPaint: applyElkLineJumps,
  prepareLayout: prepareLayoutForElk,
  // ELK derives a compound node's minimum size from the measured cluster label,
  // so the label has to be measured the way `insertCluster` paints it —
  // unwrapped — rather than at the 200px flowchart wrapping width. Requested
  // here rather than sniffed for in core: core has no business knowing which
  // layout it is running.
  measureLayout: (data4Layout, context) =>
    defaultMeasureLayout(data4Layout, context, { unwrapGroupLabels: true }),
  runLayoutCore: runElkLayoutCore,
  paintOptions: {
    skipIntersect: true,
  },
});

/**
 * Copy the host's config into whichever config module this bundle is using —
 * except the secure keys, which `setConfig` strips.
 *
 * When this file is compiled into `@mermaid-js/layout-elk` the bundle carries
 * its own copy of the config module, and that copy never sees the host's
 * `initialize()` — so it reads schema defaults and paints, for example, edge
 * markers without `arrowMarkerAbsolute`. `setConfig` here resolves to the local
 * copy while `context.getConfig` comes from the host, so this repairs it.
 *
 * `setConfig` runs `sanitize()`, which deletes every key in
 * `['secure', ...siteConfig.secure]` — `securityLevel`, `startOnLoad`,
 * `maxTextSize`, `maxEdges`, `suppressErrorRendering` — so those never
 * propagate through this call. That is the safe direction: the plugin's local
 * copy stays at the schema default `strict` rather than inheriting a looser
 * host value. If the host's `securityLevel` ever genuinely needs to reach the
 * plugin's copy, `setSiteConfig` is the call that survives sanitization.
 *
 * Compiled into mermaid itself the two are the same module and this is a no-op.
 *
 * TODO(v13, frozen config): remove this whole sync by passing the render config down
 * explicitly (`LayoutData.config`, `ShapeRenderOptions.config`) instead of having shapes and
 * labels call `getConfig()`. Then lint against internal `getConfig()` calls in `diagrams/**`
 * and `rendering-util/**`.
 */
function syncHostConfig(elkContext: ElkLayoutContext): void {
  setConfig(elkContext.getConfig());
}

function orderNodesForElkPaint(nodes: LayoutData['nodes']): void {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));

  nodes.sort((a, b) => {
    if (a.isGroup !== b.isGroup) {
      return a.isGroup ? -1 : 1;
    }

    if (a.isGroup && b.isGroup) {
      return getGroupDepth(a, nodeById) - getGroupDepth(b, nodeById);
    }

    return 0;
  });
}

function getGroupDepth(
  node: LayoutData['nodes'][number],
  nodeById: Map<string, LayoutData['nodes'][number]>
): number {
  let depth = 0;
  const visited = new Set<string>();
  let parentId = node.parentId;

  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = nodeById.get(parentId);
    if (!parent?.isGroup) {
      break;
    }
    depth++;
    parentId = parent.parentId;
  }

  return depth;
}

function getElkLayoutContext(
  context: CommonLayoutRenderContext<ElkPreparedLayout>
): ElkLayoutContext {
  const helpers = context.helpers;
  if (!helpers) {
    throw new Error('ELK layout requires Mermaid internal helpers');
  }
  // `helpers.getConfig()` hands out a fresh copy, and label measurement reads it once per
  // node. One copy per layout phase is enough: the host config does not change mid-render.
  // TODO(v13, frozen config): drop this cache once `helpers.getConfig` returns the frozen
  // snapshot (see `internals.ts`).
  let config: ReturnType<typeof helpers.getConfig> | undefined;

  return {
    algorithm:
      context.preparedLayout?.algorithm ??
      (context.options as { algorithm?: string } | undefined)?.algorithm,
    rootLayoutOptions: (
      context.options as { rootLayoutOptions?: Record<string, unknown> } | undefined
    )?.rootLayoutOptions,
    common: helpers.common,
    getConfig: () => (config ??= helpers.getConfig()),
    interpolateToCurve: helpers.interpolateToCurve as (
      interpolate: string | undefined,
      defaultCurve: unknown
    ) => unknown,
    log: helpers.log,
  };
}

/**
 * Scratch overrides for local experimentation. MUST be empty on `develop`.
 *
 * Spread last into the root graph's `layoutOptions`, so anything here wins over
 * the defaults above — including the keys wired to `config.elk.*`. That is the
 * point: edit one line, let the dev server rebuild, and compare renders without
 * touching a diagram's frontmatter or the config schema.
 *
 * It is also why this must not ship. An entry here silently disables the
 * matching user-facing option for every diagram, and the symptom — "this config
 * key does nothing" — gives no hint where to look. `elk.cycleBreakingStrategy`
 * was dead this way, and it took a bisect against the raw ELK option to notice.
 */
/**
 * Presets supply layout choices only when the caller leaves them unspecified.
 * Root and container placement are independent, while both use the preset's
 * Brandes-Koepf alignment. Named non-default presets retain their earlier layout.
 */
const ELK_PRESETS: Record<
  string,
  {
    layering: string;
    placement: string;
    containerPlacement: string;
    alignment: string;
    cycleBreaking: string;
  }
> = {
  // Balanced Brandes-Koepf centers simple branches and composite-state entries.
  // Layering and cycle breaking retain the release defaults.
  default: {
    layering: 'NETWORK_SIMPLEX',
    placement: 'BRANDES_KOEPF',
    containerPlacement: 'BRANDES_KOEPF',
    alignment: 'BALANCED',
    cycleBreaking: 'DEPTH_FIRST',
  },
  // Reproduce the layout before presets, including ELK's own greedy cycle
  // breaking rather than the greedy-model-order value advertised by the schema.
  legacy: {
    layering: 'NETWORK_SIMPLEX',
    placement: 'BRANDES_KOEPF',
    containerPlacement: 'BRANDES_KOEPF',
    alignment: 'NONE',
    cycleBreaking: 'GREEDY',
  },
  modelOrder: {
    layering: 'NETWORK_SIMPLEX',
    placement: 'NETWORK_SIMPLEX',
    containerPlacement: 'BRANDES_KOEPF',
    alignment: 'NONE',
    cycleBreaking: 'GREEDY_MODEL_ORDER',
  },
  // Preserve the previous default recipe for callers selecting it by name.
  depthFirst: {
    layering: 'NETWORK_SIMPLEX',
    placement: 'NETWORK_SIMPLEX',
    containerPlacement: 'BRANDES_KOEPF',
    alignment: 'NONE',
    cycleBreaking: 'DEPTH_FIRST',
  },
};

/**
 * Resolve a preset name, falling back to `default` for an unknown one.
 *
 * `Object.hasOwn` rather than a plain lookup: the schema's enum only guards the
 * config path, and a directive or a programmatic config can still put anything
 * here. `ELK_PRESETS['__proto__']` is truthy, so an indexed lookup would return
 * `Object.prototype` and every strategy read off it would come back `undefined`
 * — a silently strategy-less layout rather than the documented fallback.
 */
export function resolveElkPreset(name: string | undefined) {
  return name !== undefined && Object.hasOwn(ELK_PRESETS, name)
    ? ELK_PRESETS[name]
    : ELK_PRESETS.default;
}

function createRootElkGraph(
  data4Layout: LayoutData,
  algorithm: string | undefined,
  rootLayoutOptions?: Record<string, unknown>
): any {
  const preset = resolveElkPreset(data4Layout.config.elk?.preset);
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.algorithm': algorithm,
      'elk.layered.nodePlacement.strategy':
        data4Layout.config.elk?.nodePlacementStrategy ?? preset.placement,
      'elk.layered.nodePlacement.bk.fixedAlignment':
        data4Layout.config.elk?.nodePlacementAlignment ?? preset.alignment,
      'elk.layered.mergeEdges': data4Layout.config.elk?.mergeEdges,
      'elk.direction': 'DOWN',
      'spacing.baseValue': 40,

      'elk.layered.crossingMinimization.forceNodeModelOrder':
        data4Layout.config.elk?.forceNodeModelOrder,
      'elk.layered.considerModelOrder.strategy': data4Layout.config.elk?.considerModelOrder,
      'elk.layered.unnecessaryBendpoints': true,
      'elk.layered.cycleBreaking.strategy':
        data4Layout.config.elk?.cycleBreakingStrategy ?? preset.cycleBreaking,
      'elk.layered.layering.strategy': data4Layout.config.elk?.layeringStrategy ?? preset.layering,
      // Only COFFMAN_GRAHAM reads this; the others ignore it.
      'elk.layered.layering.coffmanGraham.layerBound': data4Layout.config.elk?.layeringLayerBound,

      // 'spacing.nodeNode': 120,
      // 'spacing.nodeNodeBetweenLayers': 25,
      // 'spacing.edgeNode': 20,
      // 'spacing.edgeNodeBetweenLayers': 10,
      // 'spacing.edgeEdge': 10,
      // 'spacing.edgeEdgeBetweenLayers': 20,
      // 'spacing.nodeSelfLoop': 20,

      // Tweaking options
      'elk.layered.wrapping.multiEdge.improveCuts': true,
      'elk.layered.wrapping.multiEdge.improveWrappedEdges': true,
      'elk.layered.edgeRouting.selfLoopDistribution': 'EQUALLY',
      'elk.layered.mergeHierarchyEdges': true,
      // Reserve a margin at the ends of every side so a port cannot land on a
      // corner. ELK's default is 0, which permits it — and a corner is the one
      // boundary point with no side to leave from, so the edge came out of the
      // vertex and then ran ALONG the box's own edge before turning away. It
      // showed up on subgraphs first because a cross-boundary edge attaches to
      // the frame, which is large enough for the corner to be visible.
      //
      // Chosen at 12 by measurement, not taste: it is the smallest value that
      // clears the corner on the `elk-edge-cases` corpus. 30 was tried and
      // reorders layers, so this is not a free parameter — raising it changes
      // more than clearance.
      'elk.spacing.portsSurrounding': PORTS_SURROUNDING,
    },
    children: [],
    edges: [],
  };

  // Optimize spacing when rectpacking is the root algorithm.
  if (algorithm === 'elk.rectpacking') {
    Object.assign(graph.layoutOptions, RECTPACKING_OPTIONS, {
      'elk.contentAlignment': 'H_CENTER V_TOP',
      'elk.padding': '[top=15,left=15,bottom=15,right=15]',
    });
  }

  // Last, so a sweep override beats every default above. See
  // `ElkLayoutContext.rootLayoutOptions` for why this exists.
  if (rootLayoutOptions) {
    Object.assign(graph.layoutOptions, rootLayoutOptions);
  }

  // Hand-run experiments from `elkOptionCatalogue.ts`, last so an option
  // switched on there wins over the preset, `config.elk.*` and the sweep.
  // MUST all be commented out on `develop` — this is the production path.
  Object.assign(
    graph.layoutOptions,
    PLACEMENT_OPTIONS,
    EDGE_ROUTING_OPTIONS,
    ROOT_EXPERIMENT_OVERRIDES
  );

  return graph;
}

function addSubGraphs(nodeArr: Node[], log: ElkLayoutContext['log']): TreeData {
  const parentLookupDb: TreeData = { parentById: {}, childrenById: {} };
  const subgraphs = nodeArr.filter((node) => node.isGroup);
  log.info('Subgraphs - ', subgraphs);
  subgraphs.forEach((subgraph) => {
    const children = nodeArr.filter((node) => node.parentId === subgraph.id);
    children.forEach((node) => {
      parentLookupDb.parentById[node.id] = subgraph.id;
      parentLookupDb.childrenById[subgraph.id] ??= [];
      parentLookupDb.childrenById[subgraph.id].push(node.id);
    });
  });

  return parentLookupDb;
}

function addVertices(
  nodeArr: Node[],
  graph: { children: NodeWithVertex[] },
  nodeDb: Record<string, NodeWithVertex>,
  elkContext: ElkLayoutContext,
  parentId?: string
): { children: NodeWithVertex[] } {
  const siblings = nodeArr.filter((node) => node?.parentId === parentId);
  elkContext.log.info('addVertices APA12', siblings, parentId);

  siblings.forEach((node) => {
    addVertex(graph, nodeArr, node, nodeDb, elkContext);
  });
  return graph;
}

function addVertex(
  graph: { children: NodeWithVertex[] },
  nodeArr: Node[],
  node: Node,
  nodeDb: Record<string, NodeWithVertex>,
  elkContext: ElkLayoutContext
): void {
  const child = createElkNode(node);
  graph.children.push(child);
  nodeDb[node.id] = child;

  if (node.isGroup) {
    child.children = [];
    addVertices(nodeArr, child as { children: NodeWithVertex[] }, nodeDb, elkContext, node.id);
    child.labelData = getMeasuredLabelData(node, elkContext.getConfig());
  }
}

function createElkNode(node: Node): NodeWithVertex {
  const child = { ...node } as NodeWithVertex;
  delete (child as { domId?: unknown }).domId;

  if (node.isGroup) {
    child.children = [];
  } else {
    child.width = node.width ?? 0;
    child.height = node.height ?? 0;
    if (node.spreadPorts) {
      spreadPorts(child);
    }
  }

  return child;
}

/**
 * ELK packs a fixed-size node's implicit ports (the attachment points of
 * port-less edges) tightly around the middle of a side; CENTER alignment
 * spreads them as far as the side allows. That is the whole lever: the
 * node-level `elk.spacing.portPort` and `elk.spacing.portsSurrounding`
 * options are ignored for implicit ports (measured with elkjs 0.12.0), and
 * the root's corner margin still bounds the spread: ports sit 2px inside
 * it, so a 38px side holds three ports 9px apart.
 */
function spreadPorts(elkNode: NodeWithVertex): void {
  elkNode.layoutOptions = {
    ...elkNode.layoutOptions,
    'elk.portAlignment.default': 'CENTER',
  };
}

/**
 * The direction the layout around a node runs in: that of its nearest ancestor
 * with a direction of its own, else the diagram's.
 */
function directionAround(
  nodeId: string,
  nodeById: Map<string, Node>,
  parentById: Record<string, string>,
  diagramDirection: ElkDirection
): ElkDirection {
  for (let id = parentById[nodeId]; id !== undefined; id = parentById[id]) {
    const dir = nodeById.get(id)?.dir;
    if (dir) {
      return dir2ElkDirection(dir);
    }
  }
  return diagramDirection;
}

/** Spread the ports of every node whose arrowheads ELK would otherwise stack. */
function spreadCrowdedArrowheads(
  data4Layout: LayoutData,
  elkEdges: readonly EdgeEnds[],
  nodeDb: Record<string, NodeWithVertex>,
  parentLookupDb: TreeData
): void {
  const nodeById = new Map(data4Layout.nodes.map((node) => [node.id, node]));
  const diagramDirection = dir2ElkDirection((data4Layout as { direction?: string }).direction);
  const crowded = nodesToSpreadPorts(data4Layout.nodes, elkEdges, {
    directionOf: (id) => directionAround(id, nodeById, parentLookupDb.parentById, diagramDirection),
    cornerMargin: PORTS_SURROUNDING_MARGIN,
  });
  for (const id of crowded) {
    spreadPorts(nodeDb[id]);
  }
}

function getMeasuredLabelData(node: Node, config: any): LabelData {
  const existing = (node as unknown as { labelData?: LabelData }).labelData;
  if (existing) {
    return existing;
  }

  if (node.labelBBox) {
    return {
      width: node.labelBBox.width,
      height: Math.max(0, node.labelBBox.height - 2),
      wrappingWidth: node.wrappingWidth ?? config.flowchart?.wrappingWidth,
    };
  }

  return {
    width: 0,
    height: 0,
    wrappingWidth: node.wrappingWidth ?? config.flowchart?.wrappingWidth,
  };
}

function addEdgesToElkGraph(
  dataForLayout: LayoutData,
  graph: { edges: any[] },
  nodeDb: Record<string, NodeWithVertex>,
  elkContext: ElkLayoutContext
): { edges: any[] } {
  elkContext.log.info('abc78 DAGA edges = ', dataForLayout);
  const linkIdCnt: Record<string, number> = {};

  dataForLayout.edges.forEach((edge) => {
    const linkIdBase = edge.id;
    linkIdCnt[linkIdBase] = (linkIdCnt[linkIdBase] ?? -1) + 1;
    const linkId = linkIdBase;
    edge.id = linkId;
    elkContext.log.info(
      'abc78 new link id to be used is',
      linkIdBase,
      linkId,
      linkIdCnt[linkIdBase]
    );

    const { source, target, sourceId, targetId } = getEdgeStartEndPoint(edge, nodeDb);
    elkContext.log.debug('abc78 source and target', source, target);

    graph.edges.push({
      ...edge,
      sources: [source],
      targets: [target],
      sourceId,
      targetId,
      labels: [
        {
          width: edge.width ?? 0,
          height: edge.height ?? 0,
          orgWidth: edge.width ?? 0,
          orgHeight: edge.height ?? 0,
          text: edge.label ?? '',
          layoutOptions: {
            'edgeLabels.inline': 'true',
            'edgeLabels.placement': 'CENTER',
          },
        },
        // Only layered places end labels; the other algorithms leave them at the origin.
        ...((elkContext.rootLayoutOptions?.['elk.algorithm'] ??
          elkContext.algorithm ??
          'elk.layered') === 'elk.layered'
          ? terminalElkLabels(edge)
          : []),
      ],
    });
  });

  return graph;
}

/** Half the width of the relation markers (their paths span 12px, see `markers.js`). */
const TERMINAL_LABEL_MARKER_CLEARANCE = 6;

/**
 * Hand the measured terminal (cardinality) labels to ELK as TAIL/HEAD labels so
 * it reserves room for them beside the ports; left alone, they were painted
 * along the path afterwards and landed under the neighbouring nodes (#8329).
 */
function terminalElkLabels(edge: Edge & { startLabelLeft?: string; endLabelRight?: string }) {
  const texts: Record<TerminalLabelKey, string | undefined> = {
    startLeft: edge.startLabelLeft,
    startRight: edge.startLabelRight,
    endLeft: edge.endLabelLeft,
    endRight: edge.endLabelRight,
  };
  return Object.entries(edge.terminalLabelSizes ?? {}).map(([key, size]) => {
    const atStart = key.startsWith('start');
    const marker = atStart ? edge.arrowTypeStart : edge.arrowTypeEnd;
    // Pad past the end's marker, which ELK does not know about.
    const pad = marker && marker !== 'none' ? TERMINAL_LABEL_MARKER_CLEARANCE : 0;
    return {
      terminal: key as TerminalLabelKey,
      // ELK skips a label without text.
      text: texts[key as TerminalLabelKey],
      width: size.width + 2 * pad,
      height: size.height + 2 * pad,
      layoutOptions: { 'edgeLabels.placement': atStart ? 'TAIL' : 'HEAD' },
    };
  });
}

function getEdgeStartEndPoint(edge: Edge, nodeDb: Record<string, NodeWithVertex>) {
  const sourceId = edge.start;
  const targetId = edge.end;
  const source = sourceId;
  const target = targetId;

  const startNode = sourceId ? nodeDb[sourceId] : undefined;
  const endNode = targetId ? nodeDb[targetId] : undefined;

  if (!startNode || !endNode) {
    return { source, target };
  }

  return { source, target, sourceId, targetId };
}

function configureSubgraphNodes(
  data4Layout: LayoutData,
  nodeDb: Record<string, NodeWithVertex>,
  parentLookupDb: TreeData,
  elkContext: ElkLayoutContext
): void {
  data4Layout.nodes.forEach((n) => {
    const node = nodeDb[n.id];
    if (!node || parentLookupDb.childrenById[node.id] === undefined) {
      return;
    }

    node.labels = [
      {
        text: node.label,
        width: node?.labelData?.width ?? 50,
        height: node?.labelData?.height ?? 50,
      },
    ];
    elkContext.log.debug('UIO node label', node?.labelData?.width, node.padding);
    node.layoutOptions = buildSubgraphLayoutOptions(
      node,
      data4Layout.config.elk,
      elkContext.algorithm,
      elkContext.log
    );
    delete node.x;
    delete node.y;
    delete node.width;
    delete node.height;
  });
}

function configureCrossHierarchyEdges(
  elkGraph: { edges: any[] },
  nodeDb: Record<string, NodeWithVertex>,
  parentLookupDb: TreeData,
  log: ElkLayoutContext['log']
): void {
  log.debug('APA01 processing edges, count:', elkGraph.edges.length);
  elkGraph.edges.forEach((edge: any, index: number) => {
    log.debug('APA01 processing edge', index, ':', edge);
    const source = edge.sources[0];
    const target = edge.targets[0];
    log.debug('APA01 source:', source, 'target:', target);
    log.debug('APA01 nodeDb[source]:', nodeDb[source]);
    log.debug('APA01 nodeDb[target]:', nodeDb[target]);

    if (nodeDb[source] && nodeDb[target] && nodeDb[source].parentId !== nodeDb[target].parentId) {
      const ancestorId = findCommonAncestor(source, target, parentLookupDb);
      setIncludeChildrenPolicy(nodeDb, source, ancestorId, log);
      setIncludeChildrenPolicy(nodeDb, target, ancestorId, log);
    }
  });
}

function setIncludeChildrenPolicy(
  nodeDb: Record<string, NodeWithVertex>,
  nodeId: string,
  ancestorId: string,
  log: ElkLayoutContext['log']
): void {
  const node = nodeDb[nodeId];

  if (!node) {
    return;
  }
  node.layoutOptions ??= {};

  // If this node has a user-specified custom algorithm (e.g. elk.box) with
  // SEPARATE_CHILDREN, clear it — cross-boundary edges are incompatible with
  // isolated layout algorithms.  Nodes using the default layered algorithm
  // (set via the dir branch) keep theirs so they still lay out correctly.
  if (
    node.layoutOptions['elk.hierarchyHandling'] === 'SEPARATE_CHILDREN' &&
    resolveContainerAlgorithm(node.metadata?.algorithm)
  ) {
    log.debug('Dropping explicit algorithm for node', node.id, 'due to cross-boundary edges');
    clearContainerAlgorithmOptions(node.layoutOptions);
    Object.assign(node.layoutOptions, groupTitleSizeOptions(node));
  }

  node.layoutOptions['elk.hierarchyHandling'] = 'INCLUDE_CHILDREN';
  if (node.id !== ancestorId && node.parentId) {
    setIncludeChildrenPolicy(nodeDb, node.parentId, ancestorId, log);
  }
}

async function runElkLayout(
  elk: { layout: (graph: any) => Promise<ElkLayoutResult> },
  elkGraph: any,
  log: ElkLayoutContext['log']
): Promise<ElkLayoutResult> {
  // Time the actual external elkjs call ("layoutCore") separately from our
  // wrapper. The render profiler isn't importable from this external package, so
  // read the single shared instance off the global — present only in
  // dev/profiling builds, undefined (and thus a no-op) otherwise.
  const profiler = (
    globalThis as typeof globalThis & {
      __mermaidProfiler?: { begin(name: string): void; end(): void };
    }
  ).__mermaidProfiler;
  try {
    // Time the actual external elkjs call ("layoutCore") on its own.
    profiler?.begin('layoutCore');
    let graph: ElkLayoutResult;
    try {
      graph = await elk.layout(elkGraph);
    } finally {
      profiler?.end();
    }
    log.debug('APA01 after - success');
    // Pass the object, not a pre-serialised string: `JSON.stringify` of the
    // whole laid-out graph ran on every render regardless of log level.
    log.debug('APA01 layout result:', graph);
    return graph;
  } catch (error) {
    log.error('ELK layout error:', error);
    throw error;
  }
}

function applyElkLayoutResult(
  data4Layout: LayoutData,
  graph: ElkLayoutResult,
  layoutState: ElkLayoutState,
  log: ElkLayoutContext['log']
): void {
  const nodeById = new Map(data4Layout.nodes.map((node) => [node.id, node]));
  applyElkNodePositions(graph.children ?? [], layoutState, nodeById, 0, 0, 0, log);
  // Between positions and edges on purpose: `boundsFor` reads the box set
  // above, and `cutter2` clips an edge that ends on a group against it, so an
  // edge attaching to a frame follows the frame when it moves.
  evenGroupFrames(graph.children ?? [], layoutState, nodeById, graph);
  applyElkEdgeLayout(data4Layout, graph, layoutState, log);
}

/**
 * Sit each group's frame an even distance from its own contents.
 *
 * ELK sizes a container around everything it put inside, edges included. An
 * edge that runs against the flow of the layout gets routed back around the
 * outside, and when that happens inside a frame the frame grows to hold the
 * lane — on one side only, since that is where the edge leaves. The result is a
 * group with 76px of space on the right and 24px on the left, which reads as a
 * mistake because nothing visible occupies it.
 *
 * The lane is real and the edge still needs it, so the fix is not to reclaim
 * the space but to stop drawing the frame around it. The frame is pulled in to
 * `SUBGRAPH_PADDING` from the children on the left, right and bottom, and the
 * edge keeps its lane just outside — which is what an edge routed around a
 * group should look like anyway.
 *
 * The top is left exactly as ELK set it. It carries the subgraph's title strip,
 * and there is no way from here to tell how much of that padding is the label
 * and how much is spare, so tightening it risks clipping the title.
 *
 * Runs deepest-first, so a parent measures against children that have already
 * been pulled in rather than against their original boxes.
 */
export function collectDescendantIds(elkNode: any, into = new Set<string>()): Set<string> {
  for (const child of elkNode.children ?? []) {
    into.add(child.id);
    collectDescendantIds(child, into);
  }
  return into;
}

/**
 * Absolute points of every edge ELK routed INSIDE this group — meaning both of
 * its endpoints are descendants of the group — plus the attachment point of
 * every edge that terminates ON the group itself.
 *
 * An edge with one endpoint outside is the case this whole pass exists for: its
 * lane belongs to the layout around the group, not to the group, so the frame
 * should not be drawn around it. An edge with both endpoints inside is the
 * opposite — its lane is part of the group's interior, and a frame pulled in
 * past it would leave the edge running outside a group it never leaves.
 *
 * An edge whose endpoint IS the group (a state diagram's `[*] --> Composite`,
 * a flowchart's `node --> subgraph`) sits between the two: ELK anchored it on
 * the frame's border, so the border must not be pulled past that anchor. When
 * it was, the stale anchor ended up floating outside the drawn frame, the
 * on-border check in `sanitizeElkEdgePoints` no longer recognised it, and
 * `cutter2` re-clipped the edge along a ray to the group's centre — painting a
 * long shallow diagonal that hugged the frame's side. Only the terminal point
 * on the group is added, never the edge's other points: those belong to the
 * layout outside the frame.
 */
function internalEdgePoints(
  graph: ElkLayoutResult,
  descendants: Set<string>,
  layoutState: ElkLayoutState,
  groupId: string
): P[] {
  const points: P[] = [];
  for (const edge of graph.edges ?? []) {
    const source = edge.sources?.[0] ?? edge.start;
    const target = edge.targets?.[0] ?? edge.end;
    const isInternal = descendants.has(source) && descendants.has(target);
    const attachesAtStart = source === groupId;
    const attachesAtEnd = target === groupId;
    if (!isInternal && !attachesAtStart && !attachesAtEnd) {
      continue;
    }
    const offset = calcOffset(source, target, layoutState.parentLookupDb, layoutState.nodeDb);
    for (const section of edge.sections ?? []) {
      const sectionPoints = isInternal
        ? [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]
        : [attachesAtStart ? section.startPoint : null, attachesAtEnd ? section.endPoint : null];
      for (const p of sectionPoints) {
        if (p) {
          points.push({ x: p.x + offset.x, y: p.y + offset.y });
        }
      }
    }
  }
  return points;
}

export function evenGroupFrames(
  elkNodes: any[],
  layoutState: ElkLayoutState,
  nodeById: Map<string, Node>,
  graph: ElkLayoutResult = {}
): void {
  for (const elkNode of elkNodes) {
    if (!elkNode?.isGroup) {
      continue;
    }
    const children = elkNode.children ?? [];
    evenGroupFrames(children, layoutState, nodeById, graph);

    const group = layoutState.nodeDb[elkNode.id];
    const boxes = children
      .map((child: { id: string }) => layoutState.nodeDb[child.id])
      .filter((child: NodeWithVertex | undefined) => child?.offset && child.width && child.height);
    if (!group?.offset || boxes.length === 0) {
      continue;
    }

    const lane = internalEdgePoints(graph, collectDescendantIds(elkNode), layoutState, elkNode.id);
    const xs = [
      ...boxes.map((b: NodeWithVertex) => b.offset!.posX),
      ...boxes.map((b: NodeWithVertex) => b.offset!.posX + b.width!),
      ...lane.map((p) => p.x),
    ];
    const ys = [
      ...boxes.map((b: NodeWithVertex) => b.offset!.posY),
      ...boxes.map((b: NodeWithVertex) => b.offset!.posY + b.height!),
      ...lane.map((p) => p.y),
    ];

    // Only ever pull a frame IN. ELK sized it to hold everything it put there,
    // so growing one would mean this pass had measured something ELK had not —
    // more likely a bug here than a gap there.
    const origin = group.offset;
    const left = Math.max(origin.posX, Math.min(...xs) - SUBGRAPH_PADDING);
    const right = Math.min(origin.posX + group.width!, Math.max(...xs) + SUBGRAPH_PADDING);
    const bottom = Math.min(origin.posY + group.height!, Math.max(...ys) + SUBGRAPH_PADDING);
    const top = origin.posY;

    // Keep the same title-plus-padding floor reserved before ELK routing and
    // used by clipping and painting.
    const labelFloor = groupTitleWidth(elkNode);
    let x = left;
    let width = right - left;
    if (width < labelFloor) {
      x -= (labelFloor - width) / 2;
      width = labelFloor;
      // Still only ever pull IN. A title wider than the frame ELK sized is a
      // frame ELK did not reserve for its own title, and widening it here would
      // paper over that while breaking the one guarantee this pass makes.
      const origRight = origin.posX + group.width!;
      x = Math.max(origin.posX, Math.min(x, origRight - width));
      width = Math.min(width, group.width!);
    }
    const height = bottom - top;
    if (height <= 0 || width <= 0) {
      continue;
    }

    // `calcOffset` resolves an edge's section against the origin of the
    // container that owns it, so moving a frame would drag every edge routed
    // inside it. Keep what ELK chose and let `calcOffset` read that instead.
    group.elkOrigin ??= { posX: origin.posX, posY: origin.posY };
    group.offset.posX = x;
    group.offset.width = width;
    group.offset.height = height;
    group.width = width;
    group.height = height;
    group.x = x + width / 2;
    group.y = top + height / 2;

    const layoutNode = nodeById.get(elkNode.id);
    if (layoutNode) {
      layoutNode.x = group.x;
      layoutNode.y = group.y;
      // The title floor was reserved before routing; never grow past ELK's
      // frame here, which could cover a neighbouring node or route.
      layoutNode.width = width;
      layoutNode.height = height;
    }
  }
}

function applyElkNodePositions(
  nodeArray: any[],
  layoutState: ElkLayoutState,
  nodeById: Map<string, Node>,
  relX: number,
  relY: number,
  depth: number,
  log: ElkLayoutContext['log']
): void {
  nodeArray.forEach((node) => {
    if (!node) {
      return;
    }

    const graphNode = layoutState.nodeDb[node.id] ?? node;
    const width = Math.max(node.width, node.labels ? node.labels[0]?.width || 0 : 0);
    const offset = {
      posX: node.x + relX,
      posY: node.y + relY,
      x: relX,
      y: relY,
      depth,
      width,
      height: node.height,
    };
    graphNode.offset = offset;
    graphNode.x = offset.posX + node.width / 2;
    graphNode.y = offset.posY + node.height / 2;
    graphNode.width = node.width;
    graphNode.height = node.height;

    const layoutNode = nodeById.get(node.id);
    if (layoutNode) {
      layoutNode.x = graphNode.x;
      layoutNode.y = graphNode.y;
      layoutNode.width = node.isGroup
        ? Math.max(node.width, node.labelData?.width ?? 0)
        : node.width;
      layoutNode.height = node.height;
      const layoutNodeLabels = layoutNode as unknown as {
        labelData?: LabelData;
        labels?: unknown[];
      };
      layoutNodeLabels.labelData = node.labelData;
      layoutNodeLabels.labels = node.labels;
    }

    if (node.isGroup) {
      log.debug('Id abc88 subgraph = ', node.id, node.x, node.y, node.labelData);
      applyElkNodePositions(
        node.children ?? [],
        layoutState,
        nodeById,
        offset.posX,
        offset.posY,
        depth + 1,
        log
      );
    } else {
      log.info(
        'Id NODE = ',
        node.id,
        node.x,
        node.y,
        relX,
        relY,
        `translate(${graphNode.x}, ${graphNode.y})`
      );
    }
  });
}

/**
 * Largest port-to-channel jog worth collapsing.
 *
 * ELK layered spreads an edge's port evenly along the node's side, then routes
 * the edge down an inter-layer channel whose row rarely lines up with that port
 * exactly. The leftover is a staircase right at the border: leave the port, run
 * a few pixels, step perpendicular onto the channel, carry on. With rounded
 * corners the two micro-bends sit on top of each other and read as a glitch.
 *
 * A step this close to the border can only be that connector — a genuine
 * obstacle dodge bends much further out — so moving the terminal onto the
 * channel row cannot introduce an overlap. The rest of the route is untouched.
 */
const TERMINAL_JOG_MAX = 16;

/**
 * How far from the node the step may sit and still count as the connector.
 *
 * Size alone does not identify a port-to-channel step: a small step a long way
 * down the route is a routing decision, and collapsing it drags the port along
 * for no reason. On the sample corpus every genuine connector turns 20–25 from
 * the border, while the ones worth leaving alone turn at 48, 112 and 173 — one
 * of which slid a port 15px into an occupied row and produced a crossing that
 * was not there before.
 */
const TERMINAL_RUN_MAX = 30;

/**
 * Tolerance for deciding whether a segment counts as axis-aligned, and whether
 * a step is a step at all.
 *
 * Deliberately much smaller than the shared `EPS` of 1, which exists for "is
 * this point on a border" and is far too coarse here: ELK routinely leaves a
 * sub-pixel step between the port row and the channel row, and at `EPS` those
 * are not even recognised as segments. They still paint as two rounded corners
 * stacked on each other, which is the artefact this pass removes — an
 * `infra -> auth` edge stepped 0.858 and rendered exactly that way.
 */
const JOG_EPS = 0.01;

/** Axis of an axis-aligned segment: `h`, `v`, or undefined when diagonal. */
function axisOf(a: P, b: P): 'h' | 'v' | undefined {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  if (dx > JOG_EPS && dy <= JOG_EPS) {
    return 'h';
  }
  if (dy > JOG_EPS && dx <= JOG_EPS) {
    return 'v';
  }
  return undefined;
}

/**
 * A run displaced by `straightenFront`, in both its original and its
 * straightened position, so a label that was riding along it can be moved
 * with it — see `applyElkEdgeLayout`'s use of `straightenEdgeTerminals`.
 * Both a and b are given in the original (unreversed) coordinate frame,
 * regardless of whether this run came from the front or back straightening
 * pass.
 */
export interface StraightenedRun {
  old: { a: P; b: P };
  new: { a: P; b: P };
}

/**
 * Straighten the port-to-channel staircase at either end of a clipped route,
 * leaving both ports where they are.
 *
 * Returns the original array when nothing applies, so callers can compare by
 * identity.
 */
export function straightenTerminalJogs(points: P[]): P[] {
  return straightenTerminalJogsWithRuns(points).points;
}

/** Same as `straightenTerminalJogs`, but also reports which run(s) moved. */
function straightenTerminalJogsWithRuns(points: P[]): {
  points: P[];
  runs: StraightenedRun[];
} {
  const runs: StraightenedRun[] = [];
  let pts = points;

  const front = straightenFront(pts);
  if (front) {
    pts = front.points;
    runs.push(front.run);
  }

  const reversed = [...pts].reverse();
  const back = straightenFront(reversed);
  if (back) {
    pts = back.points.reverse();
    runs.push(back.run);
  }

  return { points: pts, runs };
}

/**
 * Straighten the staircase at the front of `pts`, or return null when it does
 * not apply.
 *
 * The step is removed by pulling the CHANNEL onto the port's row, never by
 * pulling the port onto the channel's. Moving the port slides the attachment
 * along the node border, and a node whose other edges are still at their spread
 * positions then looks lopsided — the reason this was rewritten. Moving the
 * channel instead keeps every port exactly where ELK placed it, at the cost of
 * displacing one run, which is why the caller checks the result for crossings.
 *
 * The run is only moved when the point after it is not the far terminal, since
 * that would move the other end's port and reintroduce the same problem there.
 */
function straightenFront(pts: P[]): { points: P[]; run: StraightenedRun } | null {
  if (pts.length < 5) {
    return null;
  }
  const [p0, p1, p2, p3] = pts;
  const axis = axisOf(p0, p1);
  if (!axis || axisOf(p2, p3) !== axis || axisOf(p1, p2) !== (axis === 'h' ? 'v' : 'h')) {
    return null;
  }
  // The step has to be next to the node to be the port-to-channel connector.
  if (Math.hypot(p1.x - p0.x, p1.y - p0.y) > TERMINAL_RUN_MAX) {
    return null;
  }
  const jog = axis === 'h' ? Math.abs(p2.y - p1.y) : Math.abs(p2.x - p1.x);
  if (jog < JOG_EPS || jog > TERMINAL_JOG_MAX) {
    return null;
  }
  // The route has to keep travelling the same way after the step, otherwise
  // this is a real turn rather than a connector.
  const forward =
    axis === 'h'
      ? Math.sign(p1.x - p0.x) === Math.sign(p3.x - p2.x)
      : Math.sign(p1.y - p0.y) === Math.sign(p3.y - p2.y);
  if (!forward) {
    return null;
  }
  // The WHOLE run has to move, not just its first segment: the channel carries
  // on past p3 until the route turns, and shifting only part of it leaves a
  // diagonal where the moved and unmoved halves meet.
  let last = 3;
  while (last + 1 < pts.length && axisOf(pts[last], pts[last + 1]) === axis) {
    last++;
  }
  // The far terminal must not be inside the run — moving it would drag the
  // other end's port, which is the thing this avoids.
  if (last === pts.length - 1) {
    return null;
  }

  // No border check is needed: the port is untouched, so it stays exactly where
  // ELK put it, and the run moves onto that same row — which the first segment
  // already occupied on its way out of the node.
  const moved = [...pts];
  for (let i = 2; i <= last; i++) {
    moved[i] = axis === 'h' ? { x: pts[i].x, y: p0.y } : { x: p0.x, y: pts[i].y };
  }
  const run: StraightenedRun = {
    old: { a: pts[2], b: pts[last] },
    new: { a: moved[2], b: moved[last] },
  };
  // p1 and p2 are now collinear with p0 and the rest of the run.
  moved.splice(1, 2);
  return { points: moved, run };
}

/** Do two axis-aligned segments cross at a point interior to both? */
function segmentsCrossStrict(a1: P, a2: P, b1: P, b2: P): boolean {
  const side = (o: P, p: P, q: P) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = side(b1, b2, a1);
  const d2 = side(b1, b2, a2);
  const d3 = side(a1, a2, b1);
  const d4 = side(a1, a2, b2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** How many times one polyline crosses another. */
function crossingCount(a: P[], b: P[]): number {
  let n = 0;
  for (let i = 0; i < a.length - 1; i++) {
    for (let j = 0; j < b.length - 1; j++) {
      if (segmentsCrossStrict(a[i], a[i + 1], b[j], b[j + 1])) {
        n++;
      }
    }
  }
  return n;
}

/** Where `p`'s projection onto the LINE through `a`-`b` falls, clamped to the segment. */
function paramOnSegment(p: P, a: P, b: P): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq === 0) {
    return 0;
  }
  return Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq));
}

/** The point at parameter `t` (0 = `a`, 1 = `b`) along `a`-`b`. */
function pointAtParam(a: P, b: P, t: number): P {
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

/**
 * Project a label sitting on one of an edge's straightened runs onto that
 * run's new position.
 *
 * Deliberately scoped to just the run(s) `straightenEdgeTerminals` actually
 * moved, rather than searching the edge's whole route: an unrelated,
 * unchanged segment elsewhere on the route (e.g. a return leg) can be nearer
 * to the label's old position than the run that moved is, and snapping to it
 * would put the label on the wrong part of the edge entirely. Nearness is
 * judged on each run's ORIGINAL position — the same point along the run
 * (by parameter, not by nearest-point-after-the-fact) is then read off its
 * new position, since a run only ever moves perpendicular to itself.
 */
export function projectLabelOntoStraightenedRun(label: P, runs: StraightenedRun[]): P | null {
  let best: { distSq: number; point: P } | null = null;
  for (const run of runs) {
    const t = paramOnSegment(label, run.old.a, run.old.b);
    const oldPoint = pointAtParam(run.old.a, run.old.b, t);
    const dx = oldPoint.x - label.x;
    const dy = oldPoint.y - label.y;
    const distSq = dx * dx + dy * dy;
    if (!best || distSq < best.distSq) {
      best = { distSq, point: pointAtParam(run.new.a, run.new.b, t) };
    }
  }
  return best?.point ?? null;
}

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Whether segment a-b passes through the box (Liang-Barsky clip). */
function segmentHitsBox(a: P, b: P, box: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (const [p, q] of [
    [-dx, a.x - box.x1],
    [dx, box.x2 - a.x],
    [-dy, a.y - box.y1],
    [dy, box.y2 - a.y],
  ]) {
    if (p === 0) {
      if (q < 0) {
        return false;
      }
    } else if (p < 0) {
      t0 = Math.max(t0, q / p);
    } else {
      t1 = Math.min(t1, q / p);
    }
  }
  return t0 < t1;
}

const labelBox = (center: P, size: { width: number; height: number }): Box => ({
  x1: center.x - size.width / 2,
  y1: center.y - size.height / 2,
  x2: center.x + size.width / 2,
  y2: center.y + size.height / 2,
});

/**
 * Straighten the port-to-channel step on every edge that has one, but only
 * where doing so does not buy a crossing or a label overlap.
 *
 * Runs once over the finished layout rather than per edge, because the decision
 * needs the other edges: the step is removed by displacing one of this edge's
 * runs onto the port's row, and that run can land in a lane something else
 * already occupies. Trading a barely-visible step for a new crossing is a bad
 * deal, so an edge that would cause one is left exactly as ELK routed it. So is
 * one that would leave ELK's reserved label lane for a label over an edge (#8368)
 * or over another edge's label, as the two labels of a bidirectional pair would
 * when both runs close in on their port rows.
 *
 * Returns, for each edge whose points changed, the run(s) that moved, so the
 * caller can carry the edge's main label along with the specific run it sat
 * on (see `projectLabelOntoStraightenedRun` and the call site in
 * `applyElkEdgeLayout`) — the label's `x`/`y` is set from ELK's own layout
 * before this runs, and does not move on its own when a run does.
 */
export function straightenEdgeTerminals(edges: Edge[]): { edge: Edge; runs: StraightenedRun[] }[] {
  const routes = edges.map((edge) => (edge as { points?: P[] }).points ?? []);
  const labels = edges.map((edge) =>
    edge.x == null || edge.y == null || !edge.label || !edge.width || !edge.height
      ? undefined
      : { centre: { x: edge.x, y: edge.y }, size: { width: edge.width, height: edge.height } }
  );
  const covers = (route: P[], label: (typeof labels)[number]) => {
    const box = label && labelBox(label.centre, label.size);
    return (
      !!box && route.some((p, i) => i < route.length - 1 && segmentHitsBox(p, route[i + 1], box))
    );
  };
  const overlaps = (a: (typeof labels)[number], b: (typeof labels)[number]) =>
    !!a && !!b && boxesOverlap(labelBox(a.centre, a.size), labelBox(b.centre, b.size));
  const changed: { edge: Edge; runs: StraightenedRun[] }[] = [];

  for (const [index, edge] of edges.entries()) {
    const original = routes[index];
    if (original.length < 5) {
      continue;
    }
    const { points: candidate, runs } = straightenTerminalJogsWithRuns(original);
    if (candidate === original) {
      continue;
    }

    // Where the label lands if this goes ahead: the call site carries it along.
    const label = labels[index];
    const moved = label && projectLabelOntoStraightenedRun(label.centre, runs);
    const candidateLabel = label && moved ? { centre: moved, size: label.size } : label;

    let before = 0;
    let after = 0;
    // Net counts, as for crossings: label-over-edge pairs in either direction.
    let coveredBefore = 0;
    let coveredAfter = 0;
    // A label landing on another label is never worth it, whatever it clears.
    let collides = false;
    for (const [other, route] of routes.entries()) {
      if (other === index || route.length < 2) {
        continue;
      }
      before += crossingCount(original, route);
      after += crossingCount(candidate, route);
      coveredBefore += Number(covers(route, label)) + Number(covers(original, labels[other]));
      coveredAfter +=
        Number(covers(route, candidateLabel)) + Number(covers(candidate, labels[other]));
      collides ||= overlaps(candidateLabel, labels[other]) && !overlaps(label, labels[other]);
    }
    if (after > before || coveredAfter > coveredBefore || collides) {
      continue;
    }

    (edge as { points?: P[] }).points = candidate;
    routes[index] = candidate;
    labels[index] = candidateLabel;
    changed.push({ edge, runs });
  }
  return changed;
}

/**
 * Move each edge's main label onto the run its route was just moved along.
 *
 * The label's `x`/`y` was set from ELK's placement on the pre-move route;
 * projecting it onto the run it was actually riding on keeps it centred on the
 * line instead of beside it (#8292).
 */
export function carryLabelsAlong(moved: { edge: Edge; runs: StraightenedRun[] }[]): void {
  for (const { edge, runs } of moved) {
    if (edge.x == null || edge.y == null) {
      continue;
    }
    const projected = projectLabelOntoStraightenedRun({ x: edge.x, y: edge.y }, runs);
    if (projected) {
      edge.x = projected.x;
      edge.y = projected.y;
    }
  }
}

/** Half the base of a point arrowhead: `pointEnd-margin` is drawn 14 tall across the line. */
const ARROWHEAD_HALF_WIDTH = 7;

/** The gap a slid edge keeps from the title it steps past. */
const TITLE_EDGE_GAP = 4;

/**
 * Closest a slid edge may run to a vertical leg, its own or another edge's:
 * two arrowheads side by side.
 */
const SLID_EDGE_SEPARATION = 2 * ARROWHEAD_HALF_WIDTH;

/**
 * Node shapes whose top and bottom sides are straight, so an edge end that
 * slides along the side stays on the outline: across the whole width, or
 * between the corners for the rounded ones.
 */
const FLAT_SIDED_SHAPES = new Set(['rect', 'squareRect', 'rounded', 'roundedRect']);

/** The flat-sided shapes `roundedRect` draws, with corners of the theme's `radius`. */
const ROUNDED_SHAPES = new Set(['rounded', 'roundedRect']);

/** The corner radius `roundedRect` draws when the theme sets none. */
const ROUNDED_RECT_DEFAULT_RADIUS = 5;

/** A maximal stretch of a route that runs straight down or up, as indices into its points. */
interface VerticalRun {
  first: number;
  last: number;
}

type RoutedEdge = Edge & { points: P[] };

function isRouted(edge: Edge): edge is RoutedEdge {
  return edge.points !== undefined;
}

interface TitleSlideContext {
  titles: Box[];
  nodeBoxes: { id: string; box: Box }[];
  nodeById: Map<string, Node>;
  edges: RoutedEdge[];
  /** The radius of the corners of a rounded node. */
  cornerRadius: number;
}

function placedBox(node: Node): Box | undefined {
  return node.x === undefined || node.y === undefined
    ? undefined
    : labelBox({ x: node.x, y: node.y }, { width: node.width ?? 0, height: node.height ?? 0 });
}

/** The box `rect` in `clusters.js` paints a frame's title in: centred on the frame, `topMargin` below its top. */
function plainTitleBox(node: Node, topMargin: number): Box | undefined {
  const label = node.labelBBox;
  const frame = placedBox(node);
  if (!node.isGroup || (node.shape ?? 'rect') !== 'rect' || !label?.width || !frame) {
    return undefined;
  }
  const centre = (frame.x1 + frame.x2) / 2;
  const top = frame.y1 + topMargin;
  return {
    x1: centre - label.width / 2,
    y1: top,
    x2: centre + label.width / 2,
    y2: top + label.height,
  };
}

function verticalRuns(points: P[]): VerticalRun[] {
  const runs: VerticalRun[] = [];
  let first = 0;
  for (let i = 1; i <= points.length; i++) {
    if (i < points.length && axisOf(points[i - 1], points[i]) === 'v') {
      continue;
    }
    if (i - 1 > first) {
      runs.push({ first, last: i - 1 });
    }
    first = i;
  }
  return runs;
}

function routeHitsBox(route: P[], box: Box): boolean {
  return route.some((point, i) => i < route.length - 1 && segmentHitsBox(point, route[i + 1], box));
}

function countHits(route: P[], boxes: Box[]): number {
  return boxes.filter((box) => routeHitsBox(route, box)).length;
}

function runCrossingTitle(
  points: P[],
  titles: Box[]
): { run: VerticalRun; title: Box } | undefined {
  for (const run of verticalRuns(points)) {
    const title = titles.find((box) => segmentHitsBox(points[run.first], points[run.last], box));
    if (title) {
      return { run, title };
    }
  }
  return undefined;
}

/** The legs either side of a run, each as its far end and the end of the run it leaves from. */
function legsOf(points: P[], run: VerticalRun): { far: P; near: P }[] {
  return [
    { far: points[run.first - 1], near: points[run.first] },
    { far: points[run.last + 1], near: points[run.last] },
  ].filter(({ far }) => far !== undefined);
}

/**
 * Where a run at `x` can stand clear of `title`, best first: the columns of the
 * runs either side of it, nearest first, which removes the jog between them; then
 * the two sides of the title, nearest first with the right side winning a tie.
 */
function slideTargets(title: Box, x: number, neighbourColumns: number[]): number[] {
  const reach = (target: number) => Math.abs(target - x);
  const sides = [title.x2 + TITLE_EDGE_GAP, title.x1 - TITLE_EDGE_GAP].sort((a, b) => {
    const difference = reach(a) - reach(b);
    return Math.abs(difference) <= 1 ? 0 : difference;
  });
  return [...neighbourColumns.sort((a, b) => reach(a) - reach(b)), ...sides];
}

function withRunAt(points: P[], run: VerticalRun, x: number): P[] {
  return points.map((point, i) => (i >= run.first && i <= run.last ? { x, y: point.y } : point));
}

function withoutRepeats(route: P[]): P[] {
  return route.filter(
    (point, i) => i === 0 || point.x !== route[i - 1].x || point.y !== route[i - 1].y
  );
}

function standsOnFlatSide(node: Node | undefined, x: number, cornerRadius: number): boolean {
  const shape = node?.shape ?? 'rect';
  const corner = ROUNDED_SHAPES.has(shape)
    ? Math.max(ARROWHEAD_HALF_WIDTH, cornerRadius)
    : ARROWHEAD_HALF_WIDTH;
  return (
    node?.x !== undefined &&
    FLAT_SIDED_SHAPES.has(shape) &&
    Math.abs(x - node.x) <= (node.width ?? 0) / 2 - corner
  );
}

/** Whether the nodes at the ends of the run, if it has any, still have a flat side under `x`. */
function runEndsFit(
  edge: Edge,
  run: VerticalRun,
  lastIndex: number,
  x: number,
  { nodeById, cornerRadius }: TitleSlideContext
): boolean {
  const ends = [
    ...(run.first === 0 ? [edge.start] : []),
    ...(run.last === lastIndex ? [edge.end] : []),
  ];
  return ends.every((id) => standsOnFlatSide(id ? nodeById.get(id) : undefined, x, cornerRadius));
}

/**
 * Whether the legs either side of the run stay horizontal, keep their heading
 * and are either gone or longer than the separation kept between vertical legs
 * when it moves to `x`.
 */
function legsKeepHeading(points: P[], run: VerticalRun, x: number): boolean {
  return legsOf(points, run).every(({ far, near }) => {
    const length = Math.abs(x - far.x);
    const keepsHeading = Math.sign(near.x - far.x) === Math.sign(x - far.x);
    return (
      axisOf(far, near) === 'h' &&
      (length <= JOG_EPS || (keepsHeading && length > SLID_EDGE_SEPARATION))
    );
  });
}

function crowdsOtherEdge(a: P, b: P, others: RoutedEdge[]): boolean {
  const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  return others.some(({ points }) =>
    verticalRuns(points).some(({ first, last }) => {
      const [p, q] = [points[first], points[last]];
      return (
        Math.abs(p.x - a.x) < SLID_EDGE_SEPARATION &&
        Math.min(p.y, q.y) < bottom &&
        top < Math.max(p.y, q.y)
      );
    })
  );
}

function centreLabelBox(edge: Edge, at?: P): Box | undefined {
  return edge.label && edge.width && edge.height && edge.x != null && edge.y != null
    ? labelBox(at ?? { x: edge.x, y: edge.y }, { width: edge.width, height: edge.height })
    : undefined;
}

function isBox(box: Box | undefined): box is Box {
  return box !== undefined;
}

/** How often a route meets each obstacle, by a key naming the obstacle. */
type Contacts = Map<string, number>;

/**
 * Everything a route and the label riding on it run into, each obstacle on
 * its own: a node, a frame title under the label, another edge's label, the
 * points where it touches, crosses or runs along another edge's route, and
 * the points where it meets or doubles back on itself.
 */
function contactsOf(
  edge: RoutedEdge,
  route: P[],
  label: Box | undefined,
  context: TitleSlideContext
): Contacts {
  const contacts: Contacts = new Map();
  const add = (key: string, count: number) => {
    if (count > 0) {
      contacts.set(key, (contacts.get(key) ?? 0) + count);
    }
  };
  const meets = (box: Box) => routeHitsBox(route, box) || (!!label && boxesOverlap(label, box));
  for (const { id, box } of context.nodeBoxes) {
    add(`node:${id}`, meets(box) ? 1 : 0);
  }
  context.titles.forEach((title, index) => {
    add(`title:${index}`, label && boxesOverlap(label, title) ? 1 : 0);
  });
  for (const other of context.edges) {
    if (other === edge) {
      continue;
    }
    const otherLabel = centreLabelBox(other);
    add(`label:${other.id}`, otherLabel && meets(otherLabel) ? 1 : 0);
    add(`route:${other.id}`, routeContacts(route, other.points).length);
    add(`route:${other.id}`, label && routeHitsBox(other.points, label) ? 1 : 0);
  }
  add('self', selfContacts(route));
  return contacts;
}

/** Whether `after` meets some obstacle more often than `before` did. */
function addsContact(before: Contacts, after: Contacts): boolean {
  return [...after].some(([key, count]) => count > (before.get(key) ?? 0));
}

/** A run that crosses a frame title, with what the edge runs into as ELK routed it. */
interface SlideTarget {
  edge: RoutedEdge;
  points: P[];
  run: VerticalRun;
  title: Box;
  titlesCrossed: number;
  contacts: Contacts;
}

/** What sliding a run would leave: the route, the run in both places, and the label's box. */
interface SlidRoute {
  route: P[];
  moved: StraightenedRun;
  label?: Box;
}

function slidTo(target: SlideTarget, x: number): SlidRoute {
  const { edge, points, run } = target;
  const route = withRunAt(points, run, x);
  const moved: StraightenedRun = {
    old: { a: points[run.first], b: points[run.last] },
    new: { a: route[run.first], b: route[run.last] },
  };
  const centre =
    edge.x == null || edge.y == null
      ? undefined
      : projectLabelOntoStraightenedRun({ x: edge.x, y: edge.y }, [moved]);
  return {
    route: withoutRepeats(route),
    moved,
    label: centre ? centreLabelBox(edge, centre) : undefined,
  };
}

function slideFits(target: SlideTarget, slid: SlidRoute, context: TitleSlideContext): boolean {
  const { edge, points, run } = target;
  const { route, moved, label } = slid;
  const x = moved.new.a.x;
  const others = context.edges.filter((other) => other !== edge);
  return (
    runEndsFit(edge, run, points.length - 1, x, context) &&
    legsKeepHeading(points, run, x) &&
    countHits(route, context.titles) < target.titlesCrossed &&
    !crowdsOtherEdge(moved.new.a, moved.new.b, others) &&
    !addsContact(target.contacts, contactsOf(edge, route, label, context))
  );
}

function slideTargetOf(edge: RoutedEdge, context: TitleSlideContext): SlideTarget | undefined {
  const crossed = runCrossingTitle(edge.points, context.titles);
  return crossed
    ? {
        edge,
        points: edge.points,
        ...crossed,
        titlesCrossed: countHits(edge.points, context.titles),
        contacts: contactsOf(edge, edge.points, centreLabelBox(edge), context),
      }
    : undefined;
}

/**
 * Move the run of `edge` that crosses a frame title to the nearest spot beside
 * the title, or return undefined when the edge crosses none or no spot is free.
 */
function slideRunOffTitle(
  edge: RoutedEdge,
  context: TitleSlideContext
): { points: P[]; run: StraightenedRun } | undefined {
  const target = slideTargetOf(edge, context);
  if (!target) {
    return undefined;
  }
  const { points, run, title } = target;
  const neighbourColumns = legsOf(points, run).map(({ far }) => far.x);
  for (const x of slideTargets(title, points[run.first].x, neighbourColumns)) {
    const slid = slidTo(target, x);
    if (slideFits(target, slid, context)) {
      return { points: slid.route, run: slid.moved };
    }
  }
  return undefined;
}

/**
 * Slide an edge sideways, along the side of a frame it enters or leaves by,
 * when its straight run crosses the text of the frame's title.
 *
 * The run moves to the nearest spot beside the title, taking its label along.
 * It stays where ELK put it when no spot is free: the nodes at its ends need a
 * flat side under the new column, the move may add no bend, leave a leg shorter
 * than `SLID_EDGE_SEPARATION`, or newly cross or cover anything. Only plain
 * `rect` frames are looked at, and an edge that crosses two titles gets its
 * first run moved. The label is carried as soon as its edge slides, so the next
 * edge is judged against it where it now is. Returns each edge whose route
 * changed with the run that moved.
 */
export function slideEdgesOffClusterTitles(
  edges: Edge[],
  nodes: LayoutData['nodes'],
  titleTopMargin: number,
  cornerRadius = ROUNDED_RECT_DEFAULT_RADIUS
): { edge: Edge; runs: StraightenedRun[] }[] {
  const titles = nodes.map((node) => plainTitleBox(node, titleTopMargin)).filter(isBox);
  if (titles.length === 0) {
    return [];
  }
  const routed = edges.filter(isRouted);
  const context: TitleSlideContext = {
    titles,
    nodeBoxes: nodes.flatMap((node) => {
      const box = node.isGroup ? undefined : placedBox(node);
      return box ? [{ id: node.id, box }] : [];
    }),
    nodeById: new Map(nodes.map((node) => [node.id, node])),
    edges: routed,
    cornerRadius,
  };
  const changed: { edge: Edge; runs: StraightenedRun[] }[] = [];
  for (const edge of routed) {
    const slid = slideRunOffTitle(edge, context);
    if (slid) {
      edge.points = slid.points;
      carryLabelsAlong([{ edge, runs: [slid.run] }]);
      changed.push({ edge, runs: [slid.run] });
    }
  }
  return changed;
}

function applyElkEdgeLayout(
  data4Layout: LayoutData,
  graph: ElkLayoutResult,
  layoutState: ElkLayoutState,
  log: ElkLayoutContext['log']
): void {
  const edgeById = new Map(data4Layout.edges.map((edge) => [edge.id, edge]));
  // Opt-out rather than opt-in: the step this removes is never intentional.
  const straightenEdges = data4Layout.config.elk?.straightenEdges !== false;
  const terminalLabelPorts = new Map<Edge, { start: P; end: P }>();
  // Centres from an earlier run on the same data would outlive a layout that places none.
  for (const edge of data4Layout.edges) {
    delete edge.terminalLabelCenters;
  }

  // Alignment pre-pass: move degenerately-anchored small nodes onto their routed
  // lines BEFORE any edge points are built, so every edge — whichever side of the
  // node it attaches to, in whatever order the loop visits it — sees the node at
  // its final position. See `alignDegenerateNodeToAnchor` for why the node moves
  // and the edge does not.
  const layoutNodeById = new Map(data4Layout.nodes.map((node) => [node.id, node]));
  const alignedNodes = new Set<string>();
  graph.edges?.forEach((edge) => {
    if (!edge.sections?.length) {
      return;
    }
    const startNode = layoutState.nodeDb[edge.sources?.[0] ?? edge.start];
    const endNode = layoutState.nodeDb[edge.targets?.[0] ?? edge.end];
    if (!startNode || !endNode) {
      return;
    }
    const sourceId = edge.start ?? edge.sourceId ?? edge.sources?.[0];
    const targetId = edge.end ?? edge.targetId ?? edge.targets?.[0];
    const offset = calcOffset(sourceId, targetId, layoutState.parentLookupDb, layoutState.nodeDb);
    const section = edge.sections[0];
    if (startNode.shape !== 'rect33') {
      alignDegenerateNodeToAnchor(
        startNode,
        { x: section.startPoint.x + offset.x, y: section.startPoint.y + offset.y },
        layoutNodeById,
        alignedNodes
      );
    }
    if (endNode.shape !== 'rect33') {
      alignDegenerateNodeToAnchor(
        endNode,
        { x: section.endPoint.x + offset.x, y: section.endPoint.y + offset.y },
        layoutNodeById,
        alignedNodes
      );
    }
  });

  graph.edges?.forEach((edge) => {
    const layoutEdge = edgeById.get(edge.id);
    if (!layoutEdge) {
      return;
    }

    // A reversed edge was laid out from its target to its source. Everything below works in the
    // edge's own direction, so its ends are swapped back here and its route reversed once built.
    const reversed = edge.layoutReversed === true;
    let startId = edge.sources?.[0] ?? edge.start;
    let endId = edge.targets?.[0] ?? edge.end;
    if (reversed) {
      [startId, endId] = [endId, startId];
    }
    const startNode = layoutState.nodeDb[startId];
    const endNode = layoutState.nodeDb[endId];
    if (!startNode || !endNode) {
      return;
    }

    // `elk.box` and `elk.rectpacking` place nodes but never route edges, so ELK
    // returns no sections. Guarded on length, not presence: an empty array would
    // otherwise skip the fallback and hand `undefined` to
    // `createEdgePointsFromSection`, which dereferences `section.startPoint`.
    // `points` is not optional downstream — the paint step
    // filters it — so fall back to a straight line between the two node centres
    // rather than leaving the edge unlaid. The centres are then clipped back to
    // the node borders: this renderer paints with `skipIntersect`, so nothing
    // downstream would do it, and an unclipped line runs under both nodes with
    // its end marker buried inside the target.
    if (!edge.sections?.length) {
      const centre = (node: NodeWithVertex) => ({
        x: (node.offset?.posX ?? node.x ?? 0) + (node.width ?? 0) / 2,
        y: (node.offset?.posY ?? node.y ?? 0) + (node.height ?? 0) / 2,
      });
      const from = centre(startNode);
      const to = centre(endNode);
      startNode.x = from.x;
      startNode.y = from.y;
      endNode.x = to.x;
      endNode.y = to.y;
      const straightPoints = sanitizeElkEdgePoints([from, to], startNode, endNode, log);
      layoutEdge.points = straightPoints;
      layoutEdge.curve = 'linear';
      // No routing means no label position either: ELK only fills in
      // `edge.labels[*].x/y` for edges it laid out. `positionEdgeLabel` reads
      // `edge.x` / `edge.y` straight into a `translate(...)`, so leaving them
      // unset emits `translate(undefined, NaN)` — dropped by the browser, which
      // parks the label at the group origin. Put it on the line's midpoint.
      const lineStart = straightPoints[0];
      const lineEnd = straightPoints[straightPoints.length - 1];
      layoutEdge.x = (lineStart.x + lineEnd.x) / 2;
      layoutEdge.y = (lineStart.y + lineEnd.y) / 2;
      log.debug('APA18 no edge sections, using a straight line', edge.id, layoutEdge.points);
      return;
    }

    const sourceId = edge.start ?? edge.sourceId ?? startId;
    const targetId = edge.end ?? edge.targetId ?? endId;
    const offset = calcOffset(sourceId, targetId, layoutState.parentLookupDb, layoutState.nodeDb);
    log.debug('APA18 offset', offset, sourceId, ' ==> ', targetId, 'edge:', edge, startNode);

    const section = edge.sections[0];
    const points = createEdgePointsFromSection(section, offset);
    if (reversed) {
      points.reverse();
    }
    // Captured after the reversal above, so `start` is the port at the edge's own source.
    const elkPorts = { start: points[0], end: points[points.length - 1] };
    startNode.x = startNode.offset!.posX + startNode.width! / 2;
    startNode.y = startNode.offset!.posY + startNode.height! / 2;
    endNode.x = endNode.offset!.posX + endNode.width! / 2;
    endNode.y = endNode.offset!.posY + endNode.height! / 2;

    if (startNode.shape !== 'rect33') {
      points.unshift({ x: startNode.x, y: startNode.y });
    }

    if (endNode.shape !== 'rect33') {
      points.push({ x: endNode.x, y: endNode.y });
    }

    const clipped = sanitizeElkEdgePoints(points, startNode, endNode, log);
    layoutEdge.points = ensureStartMarkerSegmentLength(
      ensureEndMarkerSegmentLength(
        clipped,
        boundsFor(endNode),
        getEndMarkerPathOffset(layoutEdge),
        log
      ),
      boundsFor(startNode),
      getStartMarkerPathOffset(layoutEdge),
      log
    );
    layoutEdge.curve = 'rounded';

    const label = edge.labels?.[0];
    if (label) {
      layoutEdge.x = label.x + offset.x + label.width / 2;
      layoutEdge.y = label.y + offset.y + label.height / 2;
    }
    for (const terminal of edge.labels ?? []) {
      // A container algorithm other than layered leaves end labels unplaced at the origin;
      // those keep the along-the-path default.
      if (!terminal.terminal || (!terminal.x && !terminal.y)) {
        continue;
      }
      layoutEdge.terminalLabelCenters ??= {};
      layoutEdge.terminalLabelCenters[terminal.terminal as TerminalLabelKey] = {
        x: terminal.x + offset.x + terminal.width / 2,
        y: terminal.y + offset.y + terminal.height / 2,
      };
    }
    if (layoutEdge.terminalLabelCenters) {
      terminalLabelPorts.set(layoutEdge, elkPorts);
    }
  });

  if (straightenEdges) {
    carryLabelsAlong(straightenEdgeTerminals(data4Layout.edges));
  }
  const { subGraphTitleTopMargin } = getSubGraphTitleMargins({
    flowchart: data4Layout.config.flowchart ?? {},
  });
  const radius: unknown = data4Layout.config.themeVariables?.radius;
  slideEdgesOffClusterTitles(
    data4Layout.edges,
    data4Layout.nodes,
    subGraphTitleTopMargin,
    typeof radius === 'number' ? radius : ROUNDED_RECT_DEFAULT_RADIUS
  );
  for (const [layoutEdge, ports] of terminalLabelPorts) {
    followMovedEndpoints(layoutEdge, ports);
  }
  // Off the frames first: the mirrored spot of a label across a frame is across it too.
  slideTerminalLabelsOffFrames(data4Layout.edges, data4Layout.nodes);
  putTerminalLabelsOnTheirSide(data4Layout.edges, data4Layout.nodes);
  separateOppositeEdgeLabels(data4Layout.edges);
}

/** Minimum clearance kept between two opposite-direction edges' labels, beyond their own half-widths. */
const OPPOSITE_LABEL_MIN_GAP = 4;

/**
 * Push apart the labels of two opposite-direction edges between the same
 * node pair when they'd otherwise overlap.
 */
export function separateOppositeEdgeLabels(edges: Edge[]): void {
  const byPair = new Map<string, Edge[]>();
  for (const edge of edges) {
    if (edge.x == null || edge.y == null || !edge.label || !edge.width) {
      continue;
    }
    const key = [edge.start ?? '', edge.end ?? ''].sort().join('\u0000');
    const bucket = byPair.get(key);
    if (bucket) {
      bucket.push(edge);
    } else {
      byPair.set(key, [edge]);
    }
  }

  for (const bucket of byPair.values()) {
    if (bucket.length !== 2) {
      continue;
    }
    const [a, b] = bucket;
    // Labels whose boxes do not share any height are not actually competing
    // for the same horizontal space, however close their x may be.
    if (Math.abs(a.y! - b.y!) >= ((a.height ?? 0) + (b.height ?? 0)) / 2) {
      continue;
    }
    const required = a.width! / 2 + b.width! / 2 + OPPOSITE_LABEL_MIN_GAP;
    const current = b.x! - a.x!;
    const deficit = required - Math.abs(current);
    if (deficit <= 0) {
      continue;
    }
    const sign = Math.sign(current) || 1;
    a.x = a.x! - (sign * deficit) / 2;
    b.x = b.x! + (sign * deficit) / 2;
  }
}

const boxesOverlap = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

/**
 * What a terminal label must not touch: class boxes, centre labels, group
 * frames, other edges and other terminal labels. `frameClearance` keeps the
 * label that far off a frame's border.
 */
function terminalLabelObstacles(edges: Edge[], nodes: LayoutData['nodes']) {
  const placed = nodes.filter((node) => node.x !== undefined && node.y !== undefined);
  const boxOf = (node: LayoutData['nodes'][number]) =>
    labelBox({ x: node.x!, y: node.y! }, { width: node.width ?? 0, height: node.height ?? 0 });
  const nodeBoxes = placed.filter((node) => !node.isGroup).map(boxOf);
  // A group is hollow, so only its frame is in the way.
  const frameSegments = placed
    .filter((node) => node.isGroup)
    .map(boxOf)
    .flatMap(({ x1, y1, x2, y2 }): [P, P][] => [
      [
        { x: x1, y: y1 },
        { x: x2, y: y1 },
      ],
      [
        { x: x2, y: y1 },
        { x: x2, y: y2 },
      ],
      [
        { x: x2, y: y2 },
        { x: x1, y: y2 },
      ],
      [
        { x: x1, y: y2 },
        { x: x1, y: y1 },
      ],
    ]);
  const centreLabelBoxes = edges
    .filter((edge) => edge.label && edge.width && edge.height && edge.x !== undefined)
    .map((edge) =>
      labelBox({ x: edge.x!, y: edge.y! }, { width: edge.width!, height: edge.height! })
    );

  const hitsFrame = (box: Box, frameClearance = 0) => {
    const padded = {
      x1: box.x1 - frameClearance,
      y1: box.y1 - frameClearance,
      x2: box.x2 + frameClearance,
      y2: box.y2 + frameClearance,
    };
    return frameSegments.some(([a, b]) => segmentHitsBox(a, b, padded));
  };
  const blocked = (box: Box, edge: Edge, key: string, segment: number, frameClearance = 0) =>
    nodeBoxes.some((node) => boxesOverlap(box, node)) ||
    centreLabelBoxes.some((label) => boxesOverlap(box, label)) ||
    hitsFrame(box, frameClearance) ||
    edges.some((other) =>
      (other.points ?? []).some(
        (point, i, all) =>
          i < all.length - 1 &&
          !(other === edge && i === segment) &&
          segmentHitsBox(point, all[i + 1], box)
      )
    ) ||
    edges.some((other) =>
      Object.entries(other.terminalLabelCenters ?? {}).some(([otherKey, otherCenter]) => {
        const otherSize = other.terminalLabelSizes?.[otherKey as TerminalLabelKey];
        return (
          !(other === edge && otherKey === key) &&
          otherSize !== undefined &&
          boxesOverlap(box, labelBox(otherCenter, otherSize))
        );
      })
    );
  return { hitsFrame, blocked };
}

/** Each placed terminal label with its size and the end segment it sits beside. */
function* placedTerminalLabels(edges: Edge[]) {
  for (const edge of edges) {
    const points = edge.points;
    if (!points || points.length < 2 || !edge.terminalLabelCenters || !edge.terminalLabelSizes) {
      continue;
    }
    for (const [key, center] of Object.entries(edge.terminalLabelCenters)) {
      const size = edge.terminalLabelSizes[key as TerminalLabelKey];
      const atStart = key.startsWith('start');
      const segment = atStart ? 0 : points.length - 2;
      const [from, to] = [points[segment], points[segment + 1]];
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (!size || length === 0) {
        continue;
      }
      yield { edge, key, center, size, atStart, segment, from, to, length };
    }
  }
}

/** How far a slid terminal label stays off a group frame's border. */
const TERMINAL_LABEL_FRAME_CLEARANCE = 2;

/**
 * ELK can place the end label of an edge that crosses into another group
 * across that group's frame (#8335). Slide such a label along its end segment,
 * by the shortest distance, until it clears every frame — never off that segment.
 */
export function slideTerminalLabelsOffFrames(edges: Edge[], nodes: LayoutData['nodes']): void {
  const { hitsFrame, blocked } = terminalLabelObstacles(edges, nodes);
  for (const {
    edge,
    key,
    center,
    size,
    atStart,
    segment,
    from,
    to,
    length,
  } of placedTerminalLabels(edges)) {
    if (!hitsFrame(labelBox(center, size))) {
      continue;
    }
    // Unit direction from the far point of the end segment towards its end.
    const [far, end] = atStart ? [to, from] : [from, to];
    const dir = { x: (end.x - far.x) / length, y: (end.y - far.y) / length };
    const halfExtent = (Math.abs(dir.x) * size.width + Math.abs(dir.y) * size.height) / 2;
    // Where the label's centre sits along the segment: 0 at its end, -length at the far point.
    const along = (c: P) => (c.x - end.x) * dir.x + (c.y - end.y) * dir.y;
    const onSegment = (c: P) => along(c) + halfExtent <= 0 && along(c) - halfExtent >= -length;
    for (let step = 1; step <= length; step++) {
      const found = [step, -step]
        .map((shift) => ({ x: center.x + shift * dir.x, y: center.y + shift * dir.y }))
        .find(
          (moved) =>
            onSegment(moved) &&
            !blocked(labelBox(moved, size), edge, key, segment, TERMINAL_LABEL_FRAME_CLEARANCE)
        );
      if (found) {
        edge.terminalLabelCenters![key as TerminalLabelKey] = found;
        break;
      }
    }
  }
}

/**
 * ELK puts every end label on one fixed side of its edge, but a `…Right` label
 * belongs on the right of the direction of travel and a `…Left` one on the left,
 * which is where dagre puts them. Mirror a label that is on the wrong side
 * across its end segment, which keeps its distance from the line and the
 * marker — but only onto free space: ELK reserved room on its own side, and the
 * mirrored spot can belong to an edge leaving a neighbouring port.
 */
export function putTerminalLabelsOnTheirSide(edges: Edge[], nodes: LayoutData['nodes']): void {
  const { blocked } = terminalLabelObstacles(edges, nodes);
  for (const { edge, key, center, size, segment, from, to, length } of placedTerminalLabels(
    edges
  )) {
    // Unit normal pointing to the right of travel (y points down).
    const normal = { x: -(to.y - from.y) / length, y: (to.x - from.x) / length };
    const offset = (center.x - from.x) * normal.x + (center.y - from.y) * normal.y;
    if (offset === 0 || offset > 0 === key.endsWith('Right')) {
      continue;
    }
    const mirrored = { x: center.x - 2 * offset * normal.x, y: center.y - 2 * offset * normal.y };
    if (!blocked(labelBox(mirrored, size), edge, key, segment)) {
      edge.terminalLabelCenters![key as TerminalLabelKey] = mirrored;
    }
  }
}

/**
 * ELK places terminal labels beside the port it routed from, but the clipping
 * and straightening passes can slide the endpoint along the node's side after
 * that. Move each label with its endpoint so it stays beside the end it names.
 */
export function followMovedEndpoints(edge: Edge, ports: { start: P; end: P }): void {
  const points = edge.points;
  if (!points?.length || !edge.terminalLabelCenters) {
    return;
  }
  const moved = {
    start: { x: points[0].x - ports.start.x, y: points[0].y - ports.start.y },
    end: {
      x: points[points.length - 1].x - ports.end.x,
      y: points[points.length - 1].y - ports.end.y,
    },
  };
  for (const [key, center] of Object.entries(edge.terminalLabelCenters)) {
    const delta = key.startsWith('start') ? moved.start : moved.end;
    edge.terminalLabelCenters[key as TerminalLabelKey] = {
      x: center.x + delta.x,
      y: center.y + delta.y,
    };
  }
}

/**
 * ELK reserves `PORTS_SURROUNDING_MARGIN` at both ends of a node side before
 * distributing edge anchors along it (see `PORTS_SURROUNDING`). On a side
 * shorter than twice that margin the usable span is negative and ELK's clamping
 * parks the anchor off-centre — a 14px start/end state circle gets its edge
 * attached ~3px off the dot's centre, and no node-level option overrides it
 * (the spacing is only read per hierarchy level).
 *
 * The anchor's position along the side is garbage, but its LINE is not: with
 * `nodeFlexibility: PORT_POSITION` ELK has already placed the node so this
 * clamped port sits on a straight route — so it is the node that stands
 * off-centre, not the edge. An earlier fix repointed the edge at the node's
 * centre, which bent ELK's straight verticals visibly diagonal (every fixture
 * with `[*] --> SomeState` showed it). Move the NODE instead: shift it along
 * the side's axis until its centre sits on the anchor line. The edge stays
 * exactly as routed, and the appended centre point is collinear with it.
 *
 * The shift is at most half the side (≲4px on a state dot), first anchor wins
 * (later anchors on a degenerate side land on the same clamped point), and both
 * the nodeDb entry and the layout node move so painting and clipping agree.
 */
function alignDegenerateNodeToAnchor(
  node: NodeWithVertex,
  anchor: P,
  layoutNodeById: Map<string, Node>,
  alignedNodes: Set<string>
): void {
  const width = node.width ?? 0;
  const height = node.height ?? 0;
  const top = node.offset!.posY;
  const bottom = top + height;
  // ELK puts the anchor exactly on the border; the slack only absorbs float
  // error from the offset arithmetic. Same tolerance `onBorder` uses.
  const tol = 0.5;
  // An anchor on the top or bottom border spreads along the width; one on the
  // left or right border spreads along the height.
  const alongWidth = Math.abs(anchor.y - top) <= tol || Math.abs(anchor.y - bottom) <= tol;
  if ((alongWidth ? width : height) >= 2 * PORTS_SURROUNDING_MARGIN) {
    return;
  }
  if (alignedNodes.has(node.id)) {
    return;
  }
  alignedNodes.add(node.id);

  const delta = alongWidth
    ? anchor.x - (node.offset!.posX + width / 2)
    : anchor.y - (node.offset!.posY + height / 2);
  if (Math.abs(delta) < 0.01) {
    return;
  }
  if (alongWidth) {
    node.offset!.posX += delta;
    node.x = node.offset!.posX + width / 2;
  } else {
    node.offset!.posY += delta;
    node.y = node.offset!.posY + height / 2;
  }
  const layoutNode = layoutNodeById.get(node.id);
  if (layoutNode) {
    layoutNode.x = node.offset!.posX + width / 2;
    layoutNode.y = node.offset!.posY + height / 2;
  }
}

function createEdgePointsFromSection(section: any, offset: { x: number; y: number }): P[] {
  const src = section.startPoint;
  const dest = section.endPoint;
  const segments = section.bendPoints ? section.bendPoints : [];
  const segPoints = segments.map((segment: { x: number; y: number }) => ({
    x: segment.x + offset.x,
    y: segment.y + offset.y,
  }));

  return [
    { x: src.x + offset.x, y: src.y + offset.y },
    ...segPoints,
    { x: dest.x + offset.x, y: dest.y + offset.y },
  ];
}

function calcOffset(
  src: string,
  dest: string,
  parentLookupDb: TreeData,
  nodeDb: Record<string, NodeWithVertex>
): { x: number; y: number } {
  const ancestor = findCommonAncestor(src, dest, parentLookupDb);
  if (ancestor === undefined || ancestor === 'root') {
    return { x: 0, y: 0 };
  }

  // `elkOrigin` when present: `evenGroupFrames` may have moved the frame, but a
  // section's coordinates are relative to where ELK put the container, not to
  // where the frame is now drawn.
  const node = nodeDb[ancestor];
  const ancestorOffset = node?.elkOrigin ?? node?.offset;
  return {
    x: ancestorOffset?.posX ?? 0,
    y: ancestorOffset?.posY ?? 0,
  };
}

export function sanitizeElkEdgePoints(
  points: P[],
  startNode: NodeWithVertex,
  endNode: NodeWithVertex,
  log: ElkLayoutContext['log']
): P[] {
  const prevPoints = Array.isArray(points) ? [...points] : [];
  const endBounds = boundsFor(endNode);
  log.debug(
    'PPP cutter2: Points before cutter2:',
    JSON.stringify(points),
    'endBounds:',
    endBounds,
    onBorder(endBounds, points[points.length - 1])
  );

  let clippedPoints: P[];
  {
    const startBounds = boundsFor(startNode);
    const endBounds = boundsFor(endNode);

    const startIsGroup = !!startNode?.isGroup;
    const endIsGroup = !!endNode?.isGroup;

    const { candidate: startCandidate, centerApprox: startCenterApprox } = getCandidateBorderPoint(
      prevPoints,
      startNode,
      'start'
    );
    const { candidate: endCandidate, centerApprox: endCenterApprox } = getCandidateBorderPoint(
      prevPoints,
      endNode,
      'end'
    );

    let skipStart = startIsGroup && onBorder(startBounds, startCandidate);
    let skipEnd = endIsGroup && onBorder(endBounds, endCandidate);

    dropAutoCenterPoint(prevPoints, 'start', skipStart && startCenterApprox);
    dropAutoCenterPoint(prevPoints, 'end', skipEnd && endCenterApprox);

    // If a frame changed, remove its obsolete interior terminals and intersect
    // the actual crossing segment. A ray to the group centre changes the
    // approach direction and leaves a spurious segment along the border.
    if (startIsGroup && !skipStart) {
      skipStart = clipGroupEndpoint(prevPoints, startBounds, 'start');
    }
    if (endIsGroup && !skipEnd) {
      skipEnd = clipGroupEndpoint(prevPoints, endBounds, 'end');
    }

    if (skipStart || skipEnd) {
      if (!skipStart) {
        applyStartIntersectionIfNeeded(prevPoints, startNode, startBounds, log);
      }
      if (!skipEnd) {
        applyEndIntersectionIfNeeded(prevPoints, endNode, endBounds, log);
      }

      log.debug('PPP cutter2: skipping cutter2 due to on-border group endpoint(s)', {
        skipStart,
        skipEnd,
        startCenterApprox,
        endCenterApprox,
        startCandidate,
        endCandidate,
      });
      clippedPoints = prevPoints;
    } else {
      clippedPoints = cutter2(startNode, endNode, prevPoints, log);
    }
  }

  log.debug('PPP cutter2: Points after cutter2:', JSON.stringify(clippedPoints));
  if (!Array.isArray(clippedPoints) || clippedPoints.length < 2 || hasInvalidPoint(clippedPoints)) {
    log.warn('POI cutter2: Invalid points from cutter2, falling back to prevPoints', clippedPoints);
    const cleaned = prevPoints.filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
    clippedPoints = cleaned.length >= 2 ? cleaned : prevPoints;
  }

  log.debug('UIO cutter2: Points after cutter2 (sanitized):', clippedPoints);
  return dedupeConsecutivePoints(clippedPoints, log);
}

function hasInvalidPoint(points: P[]): boolean {
  return points?.some((point) => !Number.isFinite(point?.x) || !Number.isFinite(point?.y));
}

function dedupeConsecutivePoints(points: P[], log: ElkLayoutContext['log']): P[] {
  const deduped = points.filter((point, index, arr) => {
    if (index === 0) {
      return true;
    }
    const prev = arr[index - 1];
    return Math.abs(point.x - prev.x) > 1e-6 || Math.abs(point.y - prev.y) > 1e-6;
  });

  if (deduped.length !== points.length) {
    log.debug('UIO cutter2: removed consecutive duplicate points', {
      before: points,
      after: deduped,
    });
  }
  return deduped;
}

function getEndMarkerPathOffset(edge: Edge): number {
  return markerPathOffset((edge as { arrowTypeEnd?: unknown }).arrowTypeEnd);
}

function getStartMarkerPathOffset(edge: Edge): number {
  return markerPathOffset((edge as { arrowTypeStart?: unknown }).arrowTypeStart);
}

/**
 * Mirror of `ensureEndMarkerSegmentLength` for the start of the path: the
 * start marker's pull-back walks forward along the first segment, so a short
 * on-border stub there flips the start marker the same way.
 */
export function ensureStartMarkerSegmentLength(
  points: P[],
  startBounds: RectLike,
  markerOffset: number,
  log: { debug: (...args: unknown[]) => void }
): P[] {
  if (markerOffset <= 0 || points.length < 3) {
    return points;
  }

  const start = points[0];
  const exit = points[1];
  const segmentLength = Math.hypot(exit.x - start.x, exit.y - start.y);
  if (segmentLength >= Math.max(MIN_END_MARKER_SEGMENT_LENGTH, markerOffset * 2)) {
    return points;
  }

  if (!onBorder(startBounds, exit, 1)) {
    return points;
  }

  const adjusted = [start, ...points.slice(2)];
  log.debug('UIO cutter2: removed short start marker segment', {
    before: points,
    after: adjusted,
    markerOffset,
    segmentLength,
  });
  return adjusted;
}

export function ensureEndMarkerSegmentLength(
  points: P[],
  endBounds: RectLike,
  markerOffset: number,
  log: { debug: (...args: unknown[]) => void }
): P[] {
  if (markerOffset <= 0 || points.length < 3) {
    return points;
  }

  const end = points[points.length - 1];
  const entry = points[points.length - 2];
  const segmentLength = Math.hypot(end.x - entry.x, end.y - entry.y);
  if (segmentLength >= Math.max(MIN_END_MARKER_SEGMENT_LENGTH, markerOffset * 2)) {
    return points;
  }

  if (!onBorder(endBounds, entry, 1)) {
    return points;
  }

  const adjusted = [...points.slice(0, -2), end];
  log.debug('UIO cutter2: removed short end marker segment', {
    before: points,
    after: adjusted,
    markerOffset,
    segmentLength,
  });
  return adjusted;
}

function applyElkEdgeRenderData(data4Layout: LayoutData, elkContext: ElkLayoutContext): void {
  const defaultInterpolate = (data4Layout.edges as unknown as { defaultInterpolate?: unknown })
    .defaultInterpolate;
  const defaultStyle = (data4Layout.edges as unknown as { defaultStyle?: string[] }).defaultStyle;
  const conf = elkContext.getConfig();

  data4Layout.edges.forEach((edge) => {
    const edgeData = buildEdgeData(
      edge,
      {
        defaultStyle,
        defaultInterpolate,
        confCurve: conf.curve,
      },
      elkContext
    );
    Object.assign(edge, edgeData);
  });
}

function buildFallbackEdgeClasses(edge: Edge): string | undefined {
  if (edge.classes !== undefined) {
    return edge.classes;
  }
  if (edge.start && edge.end) {
    return `flowchart-link LS_${edge.start} LE_${edge.end}`;
  }
  return undefined;
}

function computeStroke(
  stroke: string | undefined,
  defaultStyle?: string[],
  defaultLabelStyle?: string[]
) {
  let thickness = 'normal';
  let pattern = 'solid';
  let style: string[] = [];
  let labelStyle: string[] = [];

  if (stroke === 'dotted') {
    pattern = 'dotted';
    style = ['fill:none', 'stroke-width:2px', 'stroke-dasharray:3'];
  } else if (stroke === 'thick') {
    thickness = 'thick';
    style = ['stroke-width: 3.5px', 'fill:none'];
  } else {
    style = defaultStyle ?? ['fill:none'];
    if (defaultLabelStyle !== undefined) {
      labelStyle = defaultLabelStyle;
    }
  }
  return { thickness, pattern, style, labelStyle };
}

function getCurve(edgeInterpolate: unknown, edgesDefaultInterpolate: unknown, confCurve: unknown) {
  if (edgeInterpolate !== undefined) {
    return edgeInterpolate;
  }
  if (edgesDefaultInterpolate !== undefined) {
    return edgesDefaultInterpolate;
  }
  return confCurve;
}

function buildEdgeData(
  edge: Edge,
  defaults: {
    defaultStyle?: string[];
    defaultLabelStyle?: string[];
    defaultInterpolate?: unknown;
    confCurve: unknown;
  },
  elkContext: ElkLayoutContext
) {
  const edgeData: any = {};
  edgeData.minlen = edge.minlen ?? edge.length ?? 1;
  edgeData.text = edge.text ?? edge.label;

  edgeData.arrowhead = edge.arrowhead ?? (edge.type === 'arrow_open' ? 'none' : 'normal');

  const arrowMap = ARROW_MAP[edge.type ?? 'arrow_open'] ?? ARROW_MAP.arrow_open;
  edgeData.arrowTypeStart = edge.arrowTypeStart ?? arrowMap[0];
  edgeData.arrowTypeEnd = edge.arrowTypeEnd ?? arrowMap[1];

  edgeData.startLabelRight = edge.startLabelRight;
  edgeData.endLabelLeft = edge.endLabelLeft;

  const strokeRes = computeStroke(edge.stroke, defaults.defaultStyle, defaults.defaultLabelStyle);
  edgeData.thickness = edge.thickness ?? strokeRes.thickness;
  edgeData.pattern = edge.pattern ?? strokeRes.pattern;
  edgeData.style = edge.style ?? strokeRes.style;
  edgeData.labelStyle = edge.labelStyle ?? strokeRes.labelStyle;
  edgeData.classes = buildFallbackEdgeClasses(edge);

  edgeData.curve = elkContext.interpolateToCurve(
    getCurve(edge.curve ?? edge.interpolate, defaults.defaultInterpolate, defaults.confCurve) as
      | string
      | undefined,
    curveLinear
  );

  const hasText = (edgeData.text ?? '') !== '';
  if (edge.arrowheadStyle !== undefined) {
    edgeData.arrowheadStyle = edge.arrowheadStyle;
  } else if (hasText || edge.style !== undefined) {
    edgeData.arrowheadStyle = 'fill: #333';
  }
  edgeData.labelpos = edge.labelpos ?? (hasText ? 'c' : undefined);

  edgeData.labelType = edge.labelType;
  edgeData.label = (edge.label ?? edgeData.text ?? '').replace(
    elkContext.common.lineBreakRegex,
    '\n'
  );

  return edgeData;
}

function getEffectiveGroupWidth(node: NodeWithVertex): number {
  return Math.max(node.width ?? 0, groupTitleWidth(node));
}

function boundsFor(node: NodeWithVertex): RectLike {
  const width = node?.isGroup ? getEffectiveGroupWidth(node) : node.width;
  return {
    x: node.offset!.posX + node.width! / 2,
    y: node.offset!.posY + node.height! / 2,
    width: width ?? 0,
    height: node.height ?? 0,
    padding: node.padding,
  };
}

function approxEq(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) < eps;
}

function isCenterApprox(point: P, node: { x?: number; y?: number }): boolean {
  return approxEq(point.x, node.x ?? 0) && approxEq(point.y, node.y ?? 0);
}

function getCandidateBorderPoint(
  points: P[],
  node: NodeWithVertex,
  side: Side
): { candidate: P; centerApprox: boolean } {
  if (!points?.length) {
    return { candidate: { x: node.x ?? 0, y: node.y ?? 0 }, centerApprox: true };
  }
  if (side === 'start') {
    const first = points[0];
    const centerApprox = isCenterApprox(first, node);
    const candidate = centerApprox && points.length > 1 ? points[1] : first;
    return { candidate, centerApprox };
  } else {
    const last = points[points.length - 1];
    const centerApprox = isCenterApprox(last, node);
    const candidate = centerApprox && points.length > 1 ? points[points.length - 2] : last;
    return { candidate, centerApprox };
  }
}

function dropAutoCenterPoint(points: P[], side: Side, doDrop: boolean): void {
  if (!doDrop) {
    return;
  }
  if (side === 'start') {
    if (points.length > 0) {
      points.shift();
    }
  } else {
    if (points.length > 0) {
      points.pop();
    }
  }
}

function clipGroupEndpoint(points: P[], bounds: RectLike, side: Side): boolean {
  const step = side === 'start' ? 1 : -1;
  let index = side === 'start' ? 0 : points.length - 1;
  const terminalIndex = index;
  while (index >= 0 && index < points.length && !outsideNode(bounds, points[index])) {
    index += step;
  }
  if (index === terminalIndex || index < 0 || index >= points.length) {
    return false;
  }

  const outside = points[index];
  const inside = points[index - step];
  const dx = outside.x - inside.x;
  const dy = outside.y - inside.y;
  // Walk from the last interior point to the first exterior point. The first
  // side reached is the crossing, including diagonal and corner approaches.
  const tx = dx === 0 ? Infinity : (bounds.x + (Math.sign(dx) * bounds.width) / 2 - inside.x) / dx;
  const ty = dy === 0 ? Infinity : (bounds.y + (Math.sign(dy) * bounds.height) / 2 - inside.y) / dy;
  const t = Math.min(tx, ty);
  const crossing = { x: inside.x + t * dx, y: inside.y + t * dy };
  if (side === 'start') {
    points.splice(0, index, crossing);
  } else {
    points.splice(index + 1, points.length - index - 1, crossing);
  }
  return true;
}

function applyStartIntersectionIfNeeded(
  points: P[],
  startNode: NodeWithVertex,
  startBounds: RectLike,
  log: ElkLayoutContext['log']
): void {
  let firstOutsideStartIndex = -1;
  for (const [index, point] of points.entries()) {
    if (outsideNode(startBounds, point)) {
      firstOutsideStartIndex = index;
      break;
    }
  }
  if (firstOutsideStartIndex !== -1) {
    const outsidePointForStart = points[firstOutsideStartIndex];
    const startCenter = points[0];
    const startIntersection = computeNodeIntersection(
      startNode,
      startBounds,
      outsidePointForStart,
      startCenter
    );
    replaceEndpoint(points, 'start', startIntersection);
    log.debug('UIO cutter2: start-only intersection applied', { startIntersection });
  }
}

function applyEndIntersectionIfNeeded(
  points: P[],
  endNode: NodeWithVertex,
  endBounds: RectLike,
  log: ElkLayoutContext['log']
): void {
  let outsideIndexForEnd = -1;
  for (let index = points.length - 1; index >= 0; index--) {
    if (outsideNode(endBounds, points[index])) {
      outsideIndexForEnd = index;
      break;
    }
  }
  if (outsideIndexForEnd !== -1) {
    const outsidePointForEnd = points[outsideIndexForEnd];
    const endCenter = points[points.length - 1];
    const endIntersection = computeNodeIntersection(
      endNode,
      endBounds,
      outsidePointForEnd,
      endCenter
    );
    replaceEndpoint(points, 'end', endIntersection);
    log.debug('UIO cutter2: end-only intersection applied', { endIntersection });
  }
}

/**
 * Attachment point for the terminal at `portIndex`, on the axis the edge
 * departs along.
 *
 * `step` is +1 at the start of the polyline and -1 at the end, i.e. the
 * direction that walks AWAY from the node, which is what gives the departure
 * direction. Groups are excluded: their frame already is their outline, and the
 * caller has its own on-border handling for them.
 */
function attachAlongDepartureAxis(
  node: NodeWithVertex,
  bounds: RectLike,
  points: P[],
  portIndex: number,
  step: 1 | -1
): P | null {
  if (node?.isGroup) {
    return null;
  }
  const port = points[portIndex];
  const next = points[portIndex + step];
  if (!port || !next) {
    return null;
  }
  return outlineAttachPoint(node, bounds, port, next);
}

function cutter2(
  startNode: NodeWithVertex,
  endNode: NodeWithVertex,
  originalPoints: P[],
  log: ElkLayoutContext['log']
): P[] {
  const startBounds = boundsFor(startNode);
  const endBounds = boundsFor(endNode);

  if (originalPoints.length === 0) {
    return [];
  }

  const points = [...originalPoints];
  const startCenter = points[0];
  const endCenter = points[points.length - 1];

  log.debug('PPP cutter2: bounds', { startBounds, endBounds });
  log.debug('PPP cutter2: original points', originalPoints);

  let firstOutsideStartIndex = -1;

  for (const [index, point] of points.entries()) {
    if (firstOutsideStartIndex === -1 && outsideNode(startBounds, point)) {
      firstOutsideStartIndex = index;
    }
  }

  if (firstOutsideStartIndex !== -1) {
    const outsidePointForStart = points[firstOutsideStartIndex];
    const startIntersection =
      // Prefer an attachment on the edge's own departure axis; see
      // `outlineAttachPoint`. Falls back to the centre-ray intersection, which
      // is all a non-axis-aligned or shapeless endpoint can offer.
      attachAlongDepartureAxis(startNode, startBounds, points, firstOutsideStartIndex, 1) ??
      computeNodeIntersection(startNode, startBounds, outsidePointForStart, startCenter);
    log.debug('UIO cutter2: start intersection', startIntersection);
    replaceEndpoint(points, 'start', startIntersection);
  }

  let outsidePointForEnd = null;
  let outsideIndexForEnd = -1;

  for (let index = points.length - 1; index >= 0; index--) {
    if (outsideNode(endBounds, points[index])) {
      outsidePointForEnd = points[index];
      outsideIndexForEnd = index;
      break;
    }
  }

  if (!outsidePointForEnd && points.length > 1) {
    outsidePointForEnd = points[points.length - 2];
    outsideIndexForEnd = points.length - 2;
  }

  if (outsidePointForEnd) {
    const endIntersection =
      attachAlongDepartureAxis(endNode, endBounds, points, outsideIndexForEnd, -1) ??
      computeNodeIntersection(endNode, endBounds, outsidePointForEnd, endCenter);
    log.debug('UIO cutter2: end intersection', { endIntersection, outsideIndexForEnd });
    replaceEndpoint(points, 'end', endIntersection);
  }

  if (points.length > 1) {
    const lastPoint = points[points.length - 1];
    const secondLastPoint = points[points.length - 2];
    const distance = Math.sqrt(
      (lastPoint.x - secondLastPoint.x) ** 2 + (lastPoint.y - secondLastPoint.y) ** 2
    );
    if (distance < 2) {
      log.debug('UIO cutter2: trimming tail point (too close)', {
        distance,
        lastPoint,
        secondLastPoint,
      });
      points.pop();
    }
  }

  log.debug('UIO cutter2: final points', points);

  return points;
}
