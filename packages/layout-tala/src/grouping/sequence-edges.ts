// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/sequences.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/sequences.go (d2 411e9ce52):
// `SequenceDefiningEdges`, which TALA's result validation (result_validate.go, #1479) calls.
//
// Go first calls `layoutgraph.Validate(ctx, "GetSequenceDefiningEdges", graph)`, the engine's
// topology preflight (topology_preflight.go), which #1479 ports. It changes nothing on a valid
// graph.

import type { Edge } from '../layoutgraph/edge.ts';
import { containerRdfsOrder } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { activeSequenceNodes, identifySequences } from './step-paths.ts';
import type { StepPathCheck } from './step-paths.ts';
import { validate } from '../layoutgraph/topology-preflight.ts';

/**
 * Go's `SequenceDefiningEdges`: the ids of the edges of `graph` (the input) that the layout
 * `result` fused into its sequences. Each original step path is checked against the runs that
 * were fused in the completed layout: port reservation and prescaling can change a step's
 * dimensions between translation and sequence discovery. Throws where Go returns an error.
 */
export function sequenceDefiningEdges(
  graph: Graph,
  result: Graph | undefined
): Set<EntityId> | undefined {
  validate('GetSequenceDefiningEdges', graph);
  if (result === undefined) throw new Error('missing layout result for sequence edge validation');
  if (result.sequences.size === 0) return undefined;
  const guard = new WorkGuard(
    'GetSequenceDefiningEdges',
    MAX_ENGINE_WORK_UNITS,
    result.renderBudget ?? graph.renderBudget
  );
  const containerOrder = containerRdfsOrder(graph, undefined, guard);
  const active = activeSequenceNodes(graph, guard);
  const fused = fusedCheck(result, resultNodesById(result, guard));
  const sequenceEdges = new Set<EntityId>();
  for (const container of [...containerOrder, undefined]) {
    guard.step();
    const children = graph.containers.get(container) ?? [];
    for (const steps of identifySequences(active, children, guard, fused)) {
      for (let i = 1; i < steps.length; i++) {
        const connection = definingEdge(steps[i - 1] as Node, steps[i] as Node, guard);
        sequenceEdges.add(connection.id);
      }
    }
  }
  return sequenceEdges;
}

/**
 * The result's nodes by id. An omission is justified only by the actual result nodes and their
 * registered sequence. An unrelated record can reuse a member id.
 */
function resultNodesById(result: Graph, guard: WorkGuard): Map<EntityId, Node> {
  const resultNodes = new Map<EntityId, Node>();
  for (const node of result.nodes) {
    guard.step();
    if (resultNodes.has(node.id)) {
      throw new Error('invalid or duplicate result node in sequence validation');
    }
    resultNodes.set(node.id, node);
  }
  return resultNodes;
}

/** Go's `fused` closure: the path's steps are, in order, the members of one result sequence. */
function fusedCheck(result: Graph, resultNodes: ReadonlyMap<EntityId, Node>): StepPathCheck {
  return (steps, guard) => {
    const first = resultNodes.get((steps[0] as Node).id);
    const seq = first?.sequence;
    if (seq === undefined) return false;
    if (
      result.sequences.get(seq.vessel) !== seq ||
      seq.graph !== result ||
      seq.nodes.length !== steps.length
    ) {
      return false;
    }
    for (let i = 0; i < steps.length; i++) {
      guard.step();
      const member = seq.nodes[i] as Node;
      if (member.sequence !== seq || resultNodes.get((steps[i] as Node).id) !== member) {
        return false;
      }
    }
    return true;
  };
}

/** The edge between two consecutive steps of a path, either way round. */
function definingEdge(previous: Node, step: Node, guard: WorkGuard): Edge {
  for (const edge of previous.edges) {
    guard.step();
    if (
      (edge.from === previous && edge.to === step) ||
      (edge.to === previous && edge.from === step)
    ) {
      return edge;
    }
  }
  throw new Error(`TALA sequence steps ${previous.id} and ${step.id} have no defining edge`);
}
