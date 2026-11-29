/**
 * The label code (#1478) against the label cases (#1493, `generated/labels/`): inputs with what
 * TALA's 62 cases lack, which oracle's `PlaceLabels` and every stage around it must still
 * match. Every ported stage runs alone on the oracle's state before it, and all of them run
 * chained from the input, as on the stage cases; the OVGs and the route search of every
 * EdgeRouting entry are checked as for the stage cases, so the arrowhead labels on searched
 * edges are checked by the `routeSearch` record. What each case is for is checked first: the
 * evidence has to be in the golden, or the check proves nothing.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_PIPELINE_STAGES } from '@mermaid-js/layout-tala/engine';
import { buildStageOVGs, routedStages } from './harness/ovg-case.ts';
import { searchedStages, searchStage } from './harness/route-search-case.ts';
import { labelCaseNames, loadLabelCase } from './harness/label-case.ts';
import {
  expectedAfter,
  firstIndexOf,
  INPUT,
  loadPreludes,
  loadStageCase,
  PRELUDES,
  runChain,
  runStageCase,
  stageFileName,
  waitingFor,
} from './harness/stage-case.ts';
import type { StageCase } from './harness/stage-case.ts';

const cases = labelCaseNames().map(loadLabelCase);
const preludes = await loadPreludes(PRELUDES);
const indexed = DEFAULT_PIPELINE_STAGES.map((stage, index) => ({ stage, index }));
const ported = indexed.filter(({ stage }) => stage.run !== undefined);

const byName = (name: string): StageCase => {
  const found = cases.find((c) => c.name === name);
  if (found === undefined) throw new RangeError(`no label case ${name}`);
  return found;
};

interface InputEdge {
  readonly id: number | bigint;
  readonly from: number | bigint;
  readonly label?: { readonly Position: string };
  readonly labelPercentage: number;
  readonly sourceArrowheadLabel?: unknown;
  readonly targetArrowheadLabel?: unknown;
  readonly reversedForLayout?: boolean;
}

interface InputNode {
  readonly label?: { readonly Position: string };
  readonly icon?: { readonly Position: string };
}

/**
 * The case's graph as the oracle's `Input` entry has it: after the reset every layout starts
 * with, which clears unlocked label positions and percentages. A feature that the reset
 * removes is not in it, so a check on it fails.
 */
const inputGraph = (c: StageCase): { nodes: InputNode[]; edges: InputEdge[] } =>
  expectedAfter(c, INPUT).graph as unknown as { nodes: InputNode[]; edges: InputEdge[] };

const hasCaption = (e: InputEdge): boolean =>
  e.sourceArrowheadLabel !== undefined || e.targetArrowheadLabel !== undefined;

/** The edges the route search of `c` had left to route (after the tree and loop routes). */
function searchedEdges(c: StageCase): Set<string> {
  return new Set(
    searchedStages(c).flatMap((stage) =>
      stage.routeSearch.flatMap((search) => search.edges.map(String))
    )
  );
}

describe('PlaceLabels on a stage case of TALA', () => {
  it('hierarchy_container_no_crossings: Go moves nine container labels', () => {
    // The stage case runs with every other one in stages.spec.ts; this is why it is one.
    const c = loadStageCase('layout/hierarchy_container_no_crossings');
    const index = DEFAULT_PIPELINE_STAGES.findIndex((stage) => stage.name === 'PlaceLabels');
    expect(index).toBeGreaterThan(firstIndexOf('EdgeRouting'));
    const position = (n: {
      label?: { Position?: string; position?: string };
    }): string | undefined => n.label?.Position ?? n.label?.position;
    const before = expectedAfter(c, index - 1).graph;
    const after = expectedAfter(c, index).graph;
    const labelled = (g: typeof before): Map<string, string | undefined> =>
      new Map(
        [...g.nodes, ...Object.values(g.clusterVessels ?? {})].map((n) => [
          String(n.id),
          position(n as never),
        ])
      );
    const was = labelled(before);
    const moved = [...labelled(after)].filter(([id, p]) => was.get(id) !== p);
    expect(moved).toHaveLength(9);
  });
});

describe('the label cases', () => {
  it('has the seven cases', () => {
    expect(cases.map((c) => c.name)).toEqual([
      'arrowhead_search',
      'authored_edge_labels',
      'authored_node_labels',
      'hierarchy_arrowheads',
      'tree_captions_three',
      'tree_captions_two',
      'tree_edge_labels',
    ]);
  });

  describe('what each case is for', () => {
    it('arrowhead_search: arrowhead labels on edges that route search routes', () => {
      const c = byName('arrowhead_search');
      const searched = searchedEdges(c);
      const captioned = inputGraph(c).edges.filter(hasCaption);
      expect(captioned.length).toBeGreaterThanOrEqual(8);
      expect(captioned.filter((e) => searched.has(String(e.id))).length).toBeGreaterThanOrEqual(6);
    });

    it('hierarchy_arrowheads: arrowhead labels, routed by the TopDownLeftRight flavor', () => {
      const c = byName('hierarchy_arrowheads');
      const flavors = searchedStages(c).flatMap((stage) =>
        stage.routeSearch.flatMap((search) => search.flavors.map((f) => f.flavor))
      );
      expect(new Set(flavors)).toEqual(new Set(['TopDownLeftRight']));
      const searched = searchedEdges(c);
      expect(
        inputGraph(c)
          .edges.filter(hasCaption)
          .filter((e) => searched.has(String(e.id))).length
      ).toBeGreaterThanOrEqual(3);
    });

    it.each([
      ['tree_captions_two', 2],
      ['tree_captions_three', 3],
    ] as const)(
      '%s: %i captions at the parent of a tree, one edge reversed, given to the routers',
      (name, captions) => {
        const c = byName(name);
        const edges = inputGraph(c).edges;
        expect(edges.filter(hasCaption)).toHaveLength(captions);
        // The tree fallback leaves the edges with competing captions to the flavor routers,
        // which a tree with no captions never does: its every edge has a rule route.
        const searched = searchedEdges(c);
        expect(searched.size).toBeGreaterThanOrEqual(captions);
        for (const e of edges.filter(hasCaption)) expect(searched.has(String(e.id))).toBe(true);
        // The adapter wrote one of them reversed, with its caption now at the parent's source end.
        expect(edges.filter((e) => e.reversedForLayout === true)).toHaveLength(1);
      }
    );

    it('authored_node_labels: authored label and icon positions', () => {
      const nodes = inputGraph(byName('authored_node_labels')).nodes;
      expect(nodes.filter((n) => n.label !== undefined && n.label.Position !== '').length).toBe(9);
      expect(nodes.filter((n) => n.icon !== undefined && n.icon.Position !== '').length).toBe(5);
      expect(nodes.filter((n) => n.icon !== undefined && n.icon.Position === '').length).toBe(1);
    });

    it('authored_edge_labels: authored inside and outside positions, with arrowhead labels', () => {
      // Unlocked positions and percentages are not here: the reset clears them from every edge
      // label that is not fixed, and graph JSON never fixes one. tree_edge_labels has them.
      const edges = inputGraph(byName('authored_edge_labels')).edges;
      const positions = new Set(edges.map((e) => e.label?.Position));
      for (const p of ['INSIDE_MIDDLE_LEFT', 'INSIDE_MIDDLE_CENTER', 'OUTSIDE_TOP_LEFT']) {
        expect(positions.has(p), p).toBe(true);
      }
      expect(edges.filter(hasCaption).length).toBeGreaterThanOrEqual(3);
    });

    it('tree_edge_labels: tree placement gives labelled edges unlocked positions and percentages', () => {
      const c = byName('tree_edge_labels');
      // The reset leaves none: the tree placement of NodePlacement makes them.
      expect(inputGraph(c).edges.every((e) => e.labelPercentage === 0)).toBe(true);
      const placement = firstIndexOf('NodePlacement');
      const placeLabels = firstIndexOf('PlaceLabels');
      for (const index of [placement, placeLabels - 1]) {
        const edges = expectedAfter(c, index).graph.edges as unknown as InputEdge[];
        const positions = new Set(edges.map((e) => e.label?.Position));
        for (const p of ['UNLOCKED_TOP', 'UNLOCKED_MIDDLE', 'UNLOCKED_BOTTOM']) {
          expect(positions.has(p), `${p} before stage ${index + 1}`).toBe(true);
        }
        // An only child sits at 0.5; the siblings' percentages are computed; an edge written
        // from the child to the parent mirrors its position.
        const percentages = edges.map((e) => e.labelPercentage);
        expect(percentages.filter((x) => x === 0.5).length).toBeGreaterThanOrEqual(1);
        expect(percentages.filter((x) => x !== 0 && x !== 0.5).length).toBeGreaterThanOrEqual(4);
      }
      expect(inputGraph(c).edges.some((e) => e.from === 5 || e.from === 4)).toBe(true);
    });
  });

  for (const c of cases) {
    describe(c.name, () => {
      for (const { stage, index } of ported) {
        const prelude = preludes.get(stageFileName(stage.name));
        // A stage that waits for one it needs is left out: stages.spec.ts shows it as a skip (D775)
        // and fails while any stage stays waiting.
        if (waitingFor(prelude).length > 0) continue;
        it(`${index} ${stage.name}, alone`, () => {
          const run = runStageCase(c, index, stage, undefined, prelude);
          expect(run.actual).toStrictEqual(run.expected);
        });
      }

      it('the ported stages from Input, chained on one pipeline', () => {
        for (const step of runChain(c)) {
          expect(step.actual, `${step.index} ${step.name}`).toStrictEqual(step.expected);
        }
      });

      // The routing snapshots are not kept (the OVG builder reads no label state), so only the
      // build guard's counts, which the oracle recorded in `ovgInputs`, are compared.
      it.each(routedStages(c).map((stage) => ({ stage, id: `stage ${stage.index}` })))(
        'OVG build of $id',
        ({ stage }) => {
          expect(buildStageOVGs(c, stage).guards).toStrictEqual(
            stage.ovgInputs.map((input) => input.guard)
          );
        }
      );

      it.each(searchedStages(c).map((stage) => ({ stage, id: `stage ${stage.index}` })))(
        'route search of $id',
        ({ stage }) => {
          expect(searchStage(c, stage)).toStrictEqual(stage.routeSearch);
        }
      );
    });
  }
});
