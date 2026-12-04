// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// The OVG harness (#1474): TALA's visibility graph is built from what the oracle recorded
// before an EdgeRouting stage, and compared with the routing snapshot the stage took. The
// oracle records, for each routed subgraph, its nodes, its edges and the nearby nodes by id
// (`ovgInputs`), and checks that the OVG it builds from them is the stage's snapshot.

import { newGraph, newRunContext } from '@mermaid-js/layout-tala/layoutgraph';
import type { EntityId, Graph, Node } from '@mermaid-js/layout-tala/layoutgraph';
import {
  buildOVGFromGraphWithGuard,
  defaultOVGBuildLimits,
  deserializeOVG,
  OVGBuildGuard,
  serializeOVG,
} from '@mermaid-js/layout-tala/routing';
import type { OVG, SerializedOVG } from '@mermaid-js/layout-tala/routing';
import {
  afterOwnRun,
  ALWAYS_NEEDED,
  carryHiddenState,
  firstIndexOf,
  pipelineBefore,
} from './stage-case.ts';
import type { StageCase, StageRecord } from './stage-case.ts';

/** Go's `routing.OracleOVGGuard`: what the build guard has counted. */
export interface OVGGuardCounts {
  readonly work: number;
  readonly nodes: number;
  readonly edges: number;
  readonly candidates: number;
}

/** Go's `routing.OracleOVGInput`: one routed subgraph, by id, and the guard after its build. */
export interface OVGInput {
  readonly nodes: readonly EntityId[];
  readonly edges: readonly EntityId[];
  readonly nearby: readonly EntityId[];
  readonly guard: OVGGuardCounts;
}

/** A stage entry with the oracle's OVG inputs (EdgeRouting stages that routed something). */
export type RoutedStageRecord = StageRecord & {
  readonly ovg: readonly SerializedOVG[];
  readonly ovgInputs: readonly OVGInput[];
};

/** The EdgeRouting entries of `c` that hold routing snapshots and their inputs. */
export function routedStages(c: StageCase): RoutedStageRecord[] {
  return c.stages.filter(
    (stage): stage is RoutedStageRecord =>
      (stage as Partial<RoutedStageRecord>).ovgInputs !== undefined
  );
}

const key = (id: EntityId): string => String(id);

/** Every node the graph can reach by id: its own, and its clusters' and sequences' members. */
function nodesById(graph: Graph): Map<string, Node> {
  const nodes = new Map<string, Node>();
  for (const node of graph.nodes) nodes.set(key(node.id), node);
  for (const group of [...graph.clusters.values(), ...graph.sequences.values()]) {
    for (const node of [group.vessel, ...group.nodes]) {
      if (!nodes.has(key(node.id))) nodes.set(key(node.id), node);
    }
  }
  return nodes;
}

function lookup<T>(map: ReadonlyMap<string, T>, id: EntityId, what: string): T {
  const found = map.get(key(id));
  if (found === undefined) throw new RangeError(`the graph has no ${what} ${key(id)}`);
  return found;
}

/**
 * The subgraph of `input`, as Go's split makes it: a new graph with the entity maps of the
 * whole one (Go's `CopyEntitiesFrom`), the subgraph's nodes and edges in their order, and each
 * node pointing at the new graph.
 */
export function subgraphOf(graph: Graph, input: OVGInput): { subgraph: Graph; nearby: Node[] } {
  const nodes = nodesById(graph);
  const edges = new Map(graph.edges.map((edge) => [key(edge.id), edge]));
  const subgraph = newGraph();
  subgraph.containers = graph.containers;
  subgraph.clusters = graph.clusters;
  subgraph.trees = graph.trees;
  subgraph.nodeToTree = graph.nodeToTree;
  subgraph.sequences = graph.sequences;
  subgraph.hubs = graph.hubs;
  subgraph.directions = graph.directions;
  subgraph.commonUncleSiblings = graph.commonUncleSiblings;
  subgraph.isRootHierarchy = graph.isRootHierarchy;
  for (const id of input.nodes) {
    const node = lookup(nodes, id, 'node');
    subgraph.nodes.push(node);
    node.graph = subgraph;
  }
  for (const id of input.edges) subgraph.edges.push(lookup(edges, id, 'edge'));
  const nearby = input.nearby.map((id) => lookup(nodes, id, 'node'));
  return { subgraph, nearby };
}

/** The OVGs of a stage in snapshot form, and the build guard's counts after each. */
export interface StageOVGs {
  readonly ovgs: SerializedOVG[];
  readonly guards: OVGGuardCounts[];
}

/** One routed subgraph of a stage, with the OVG built for it. */
export interface BuiltSubgraph {
  readonly subgraph: Graph;
  readonly nearby: Node[];
  readonly ovg: OVG;
  /** The build guard's counts after this subgraph's build. */
  readonly guard: OVGGuardCounts;
}

/**
 * The routed subgraphs of EdgeRouting stage `index` of `c`, made from the oracle's state before
 * the stage (with the hidden state of the ported stages that always carry it), each with its
 * OVG. The subgraphs share one build guard, as RouteGraph's do.
 */
export function buildStageSubgraphs(c: StageCase, stage: RoutedStageRecord): BuiltSubgraph[] {
  const pipeline = pipelineBefore(c, stage.index);
  const ctx = newRunContext('AutolayoutTransactions');
  for (const name of ALWAYS_NEEDED) {
    // A route case (generated/routes/) records only the stages around its EdgeRouting stages,
    // so a stage that carries hidden state cannot run alone on it; its OVG is built without.
    const recorded = c.stages.some((s) => s.index === firstIndexOf(name) - 1);
    if (recorded && firstIndexOf(name) < stage.index) {
      carryHiddenState(afterOwnRun(c, name, ctx).graph, pipeline.graph);
    }
  }
  const guard = new OVGBuildGuard(defaultOVGBuildLimits());
  return stage.ovgInputs.map((input) => {
    const { subgraph, nearby } = subgraphOf(pipeline.graph, input);
    const ovg = buildOVGFromGraphWithGuard(subgraph, nearby, guard);
    const { work, nodes, edges, candidates } = guard;
    return { subgraph, nearby, ovg, guard: { work, nodes, edges, candidates } };
  });
}

/**
 * The OVGs of EdgeRouting stage `index` of `c` in the form of the stage's routing snapshots:
 * JSON, read back, JSON again, as the engine takes them, and the build guard's counts after
 * each build.
 */
export function buildStageOVGs(c: StageCase, stage: RoutedStageRecord): StageOVGs {
  const built = buildStageSubgraphs(c, stage);
  return {
    ovgs: built.map(({ ovg }) => serializeOVG(deserializeOVG(serializeOVG(ovg)))),
    guards: built.map(({ guard }) => guard),
  };
}
