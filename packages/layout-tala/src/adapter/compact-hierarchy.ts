// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/compact_hierarchy.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/compact_hierarchy.go (d2 411e9ce52):
// `considerCompactHierarchy` and `hasCompactableRanks`. Go's context checks are cancellation,
// which the port does not have.
// cspell:ignore Compactable

import type { Graph } from '../layoutgraph/graph.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import { hierarchyLevel } from '../layoutgraph/node-routing.ts';
import { inspect } from '../quality/inspection.ts';
import type { Metrics } from '../quality/inspection.ts';
import { compareScores } from '../quality/score.ts';
import { evaluateSeedResult, layoutAttempt, refineSeedResult } from './seed-result.ts';
import type { SeedInput, SeedResult } from './seed-result.ts';

/**
 * Whether `after` keeps what a refinement must not make worse: crossings, obstructions, node
 * overlaps and text occlusions. Fewer bends can improve the score while one of these appears.
 */
export function preservesDrawingMeasures(before: Metrics, after: Metrics): boolean {
  return !(
    after.crossings > before.crossings ||
    after.interiorCrossings > before.interiorCrossings ||
    after.routeObstructions > before.routeObstructions ||
    after.nodeOverlaps > before.nodeOverlaps ||
    after.textOcclusions > before.textOcclusions
  );
}

/**
 * Go's `considerCompactHierarchy`: one more placement and routing trial for a hierarchy with
 * room to tighten. The incumbent's seed gives the same order of real and dummy nodes.
 */
export function considerCompactHierarchy(input: SeedInput, incumbent: SeedResult): SeedResult {
  if (!hasCompactableRanks(incumbent.graph)) return incumbent;
  return refineSeedResult(incumbent, () => {
    const graph = layoutAttempt(input, { seed: incumbent.seed, compactHierarchySpacing: true });
    const candidate = evaluateSeedResult(input, graph);
    if (
      compareScores(candidate.score, incumbent.score) >= 0 ||
      candidate.score.area >= incumbent.score.area
    ) {
      return incumbent;
    }
    if (!preservesDrawingMeasures(inspect(incumbent.graph), inspect(graph))) return incumbent;
    return { ...candidate, seed: incumbent.seed, compactHierarchySpacing: true };
  });
}

/** Go's `boundary`: the edges between one rank and the next, and whether one has a label. */
interface Boundary {
  edges: number;
  labeled: boolean;
}

type Ranks = Map<Hierarchy, Map<number, Boundary>>;

/** The ranks that hold a visible member, or `undefined` once one holds two. */
function singletonRanks(g: Graph): Ranks | undefined {
  const ranks: Ranks = new Map();
  for (const node of g.nodes) {
    if (node.hierarchy === undefined || node.isInvisible) continue;
    let levels = ranks.get(node.hierarchy);
    if (levels === undefined) {
      levels = new Map();
      ranks.set(node.hierarchy, levels);
    }
    const level = hierarchyLevel(node);
    // With a second member on a level, its outer spacing can matter.
    if (levels.has(level)) return undefined;
    levels.set(level, { edges: 0, labeled: false });
  }
  return ranks;
}

/**
 * Counts the edges over each boundary between two neighbouring ranks of one hierarchy. `true`
 * as soon as an edge spans more than one rank: a long edge adds a lane on an interior rank,
 * also with one real node on each level.
 */
function countBoundaryEdges(g: Graph, ranks: Ranks): boolean {
  for (const e of g.edges) {
    const h = e.from.hierarchy;
    if (h === undefined || h !== e.to.hierarchy) continue;
    const a = hierarchyLevel(e.from);
    const b = hierarchyLevel(e.to);
    if (a === b) continue;
    if (Math.max(a, b) - Math.min(a, b) > 1) return true;
    // Go's map gives a zero boundary for a rank it has not seen, and stores it.
    const gap = boundaryOf(ranks, h, Math.min(a, b));
    gap.edges++;
    gap.labeled = gap.labeled || e.label !== undefined;
  }
  return false;
}

/** The boundary below `level` in `h`, made when it is not there. */
function boundaryOf(ranks: Ranks, h: Hierarchy, level: number): Boundary {
  let levels = ranks.get(h);
  if (levels === undefined) {
    levels = new Map();
    ranks.set(h, levels);
  }
  let gap = levels.get(level);
  if (gap === undefined) {
    gap = { edges: 0, labeled: false };
    levels.set(level, gap);
  }
  return gap;
}

/**
 * Go's `hasCompactableRanks`: a rank with two members, an edge over more than one rank, or a
 * boundary that a single unlabelled edge crosses.
 */
export function hasCompactableRanks(g: Graph): boolean {
  const ranks = singletonRanks(g);
  if (ranks === undefined) return true;
  if (ranks.size === 0) return false;
  if (countBoundaryEdges(g, ranks)) return true;
  return [...ranks.values()].some((levels) =>
    [...levels.values()].some((gap) => gap.edges === 1 && !gap.labeled)
  );
}
