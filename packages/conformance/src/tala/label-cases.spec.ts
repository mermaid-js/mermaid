/**
 * The label code (#1478) against the label cases (#1493, `generated/labels/`): inputs with what
 * TALA's 62 cases lack, which oracle's `PlaceLabels` and every stage around it must still
 * match. Every ported stage runs alone on the oracle's state before it, and all of them run
 * chained from the input, as on the stage cases; the OVGs and the route search of every
 * EdgeRouting entry are checked as for the stage cases, so the arrowhead labels on searched
 * edges are checked by the `routeSearch` record. What each case is for is checked first: the
 * evidence has to be in the golden, or the check proves nothing.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PIPELINE_STAGES } from '@mermaid-js/layout-tala/engine';
import { buildStageOVGs, routedStages } from './harness/ovg-case.ts';
import { searchedStages, searchStage } from './harness/route-search-case.ts';
import { labelCaseNames, loadLabelCase } from './harness/label-case.ts';
import {
  expectedAfter,
  firstIndexOf,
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

/** The case's input as the oracle read it: the reset before the first stage clears positions. */
const inputGraph = (c: StageCase): { nodes: InputNode[]; edges: InputEdge[] } =>
  JSON.parse(readFileSync(join(import.meta.dirname, 'generated', c.input), 'utf8')) as {
    nodes: InputNode[];
    edges: InputEdge[];
  };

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
  it('has the six cases', () => {
    expect(cases.map((c) => c.name)).toEqual([
      'arrowhead_search',
      'authored_edge_labels',
      'authored_node_labels',
      'hierarchy_arrowheads',
      'tree_captions_three',
      'tree_captions_two',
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

    it('authored_edge_labels: authored positions, unlocked labels and percentages', () => {
      const edges = inputGraph(byName('authored_edge_labels')).edges;
      const positions = new Set(edges.map((e) => e.label?.Position));
      for (const p of [
        'INSIDE_MIDDLE_LEFT',
        'OUTSIDE_TOP_LEFT',
        'UNLOCKED_TOP',
        'UNLOCKED_BOTTOM',
      ]) {
        expect(positions.has(p)).toBe(true);
      }
      expect(edges.filter((e) => e.labelPercentage !== 0).length).toBeGreaterThanOrEqual(4);
      expect(edges.filter(hasCaption).length).toBeGreaterThanOrEqual(3);
    });
  });

  for (const c of cases) {
    describe(c.name, () => {
      for (const { stage, index } of ported) {
        const prelude = preludes.get(stageFileName(stage.name));
        const waiting = waitingFor(prelude);
        const name = `${index} ${stage.name}, alone`;
        if (waiting.length > 0) {
          it.skip(`${name} waits for ${waiting.join(', ')}`, () => undefined);
          continue;
        }
        it(name, () => {
          const run = runStageCase(c, index, stage, undefined, prelude);
          expect(run.actual).toStrictEqual(run.expected);
        });
      }

      it('the ported stages from Input, chained on one pipeline', () => {
        for (const step of runChain(c)) {
          expect(step.actual, `${step.index} ${step.name}`).toStrictEqual(step.expected);
        }
      });

      it.each(routedStages(c).map((stage) => ({ stage, id: `stage ${stage.index}` })))(
        'OVG of $id',
        ({ stage }) => {
          const { ovgs, guards } = buildStageOVGs(c, stage);
          expect(ovgs).toStrictEqual(stage.ovg);
          expect(guards).toStrictEqual(stage.ovgInputs.map((input) => input.guard));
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
