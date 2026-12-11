// Mermaid's own code, under the MIT License: see the NOTICE file.

// Specs for the placement helpers of d2 d2layouts/d2talalayout/internal/layoutgraph (node.go,
// graph.go, edge.go, label.go, icon.go, subgraph_access.go; d2 411e9ce52) that Go tests only
// through other packages: `CanContain`, `Nodes.unroundedBounds`, `Nodes.Center`, the rounded
// graph bounds, `ContainerRDFSOrderUnbounded`, `deltaToGuarded`, `AddIncidentEdgeUnchecked`,
// the label and icon position flags and `NodeGraphOwnershipJournal.OriginalGraph`.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { positionFromString, UNSET } from '../label/position.ts';
import { WorkGuard } from '../limits/work.ts';
import { newEdge } from './edge.ts';
import { addNewNodeToContainer, addNodeUnchecked, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { containerRdfsOrderUnbounded, graphRoundedBounds } from './graph-placement.ts';
import type { Icon, Label } from './label.ts';
import { containerPadding } from './node-fit.ts';
import {
  canContain,
  nodesBoundingBoxWithWorkGuard,
  nodesCenter,
  nodesUnroundedBounds,
} from './node-fit-placement.ts';
import { deltaToCounted } from './node-overlap.ts';
import {
  addIncidentEdgeUnchecked,
  deltaToGuarded,
  fixIconPosition,
  fixLabelPosition,
  iconPositionFixed,
  labelPositionFixed,
} from './node-placement-access.ts';
import { newNode, setShape } from './node.ts';
import type { Node } from './node.ts';
import { originalGraph, splitSubgraphsTracked } from './subgraph-split.ts';

function placed(g: Graph, id: number, x: number, y: number, w = 10, h = 10): Node {
  const node = newNode(id, w, h);
  node.topLeft = newPoint(x, y);
  addNodeUnchecked(g, node);
  return node;
}

describe('canContain', () => {
  it('refuses the shapes that cannot hold children', () => {
    const node = newNode(1, 10, 10);
    expect(canContain(node)).toBe(true);
    for (const type of ['Image', 'Code', 'Table', 'Class', 'Text']) {
      setShape(node, type);
      expect(canContain(node), type).toBe(false);
    }
    setShape(node, 'Cylinder');
    expect(canContain(node)).toBe(true);
  });
});

describe('node set bounds', () => {
  it('gives the unrounded box, its centre and the rounded graph box', () => {
    const g = newGraph();
    placed(g, 1, 0.4, 0, 10, 10);
    placed(g, 2, 20, 30.6, 10.2, 10);
    const bounds = nodesUnroundedBounds(g.nodes);
    expect(bounds?.tl).toEqual({ x: 0.4, y: 0 });
    expect(bounds?.br.x).toBeCloseTo(30.2, 12);
    expect(bounds?.br.y).toBeCloseTo(40.6, 12);
    const rounded = graphRoundedBounds(g);
    expect(rounded).toEqual({ tl: { x: 0, y: 0 }, br: { x: 30, y: 41 } });
    const centre = nodesCenter(g.nodes);
    expect(Number.isFinite(centre.x) && Number.isFinite(centre.y)).toBe(true);
  });

  it('has no bounds while a node is unplaced', () => {
    const g = newGraph();
    addNodeUnchecked(g, newNode(1, 10, 10));
    expect(nodesUnroundedBounds(g.nodes)).toBeUndefined();
    expect(() => nodesCenter(g.nodes)).toThrow(/found an unplaced node/);
  });
});

describe('containerRdfsOrderUnbounded', () => {
  it('visits the containers deepest first, the root last', () => {
    const g = newGraph();
    const outer = placed(g, 1, 0, 0);
    const inner = newNode(2, 10, 10);
    inner.container = outer;
    outer.isContainer = true;
    inner.isContainer = true;
    g.containers.set(undefined, [outer]);
    g.containers.set(outer, [inner]);
    g.containers.set(inner, []);
    const order = containerRdfsOrderUnbounded(g, undefined);
    expect(order).toEqual([inner, outer]);
  });
});

describe('deltaToGuarded', () => {
  it('is deltaTo, with one step for each edge it read', () => {
    const g = newGraph();
    const a = placed(g, 1, 0, 0);
    const b = placed(g, 2, 50, 0);
    addIncidentEdgeUnchecked(a, newEdge(a, b));
    addIncidentEdgeUnchecked(a, newEdge(a, b));
    expect(a.edges).toHaveLength(2);
    const guard = new WorkGuard('test', 100);
    const at = newPoint(5, 5);
    const delta = deltaToGuarded(a, b, at, guard);
    const counted = deltaToCounted(a, b, at);
    expect(delta).toBe(counted.delta);
    expect(guard.used).toBe(counted.units);
    expect(deltaToGuarded(a, b, at, undefined)).toBe(delta);
  });
});

describe('label and icon position flags', () => {
  it('fixes a position once and reports it', () => {
    const label: Label = { text: 'a', position: UNSET, width: 1, height: 1, positionFixed: false };
    const icon: Icon = { position: UNSET, positionFixed: false };
    expect(labelPositionFixed(label)).toBe(false);
    expect(iconPositionFixed(icon)).toBe(false);
    fixLabelPosition(label);
    fixIconPosition(icon);
    expect(labelPositionFixed(label)).toBe(true);
    expect(iconPositionFixed(icon)).toBe(true);
  });
});

describe('originalGraph', () => {
  it('reports the owner a split captured, and nothing for a node it did not see', () => {
    const g = newGraph();
    const a = placed(g, 1, 0, 0);
    a.graph = g;
    const { journal } = splitSubgraphsTracked(
      g,
      {
        includeContainers: false,
        includeNears: false,
        traverseTrees: false,
      },
      undefined
    );
    expect(originalGraph(journal, a)).toEqual({ graph: g, captured: true });
    expect(originalGraph(journal, newNode(9, 1, 1))).toEqual({ graph: undefined, captured: false });
  });
});

describe('nodesBoundingBoxWithWorkGuard and reserveCenteredTitle', () => {
  it('charges work for nodes and outside labels', () => {
    expect(nodesBoundingBoxWithWorkGuard([], new WorkGuard('empty', 1))).toEqual({
      tl: { x: -Infinity, y: -Infinity },
      br: { x: Infinity, y: Infinity },
    });
    const g = newGraph();
    const a = placed(g, 1, 0, 0, 20, 20);
    a.label = {
      text: 'out',
      position: positionFromString('OUTSIDE_TOP_CENTER'),
      width: 30,
      height: 12,
      positionFixed: false,
    };
    const b = placed(g, 2, 100, 0, 20, 20);
    const guard = new WorkGuard('bounds', 100);
    const box = nodesBoundingBoxWithWorkGuard([a, b], guard);
    expect(box).toBeDefined();
    expect(guard.used).toBe(6);

    addNodeUnchecked(g, newNode(3, 10, 10));
    expect(nodesBoundingBoxWithWorkGuard(g.nodes, new WorkGuard('unplaced', 100))).toBeUndefined();
  });

  it('reserves top padding for a centered container title overlapping its single child', () => {
    const makeContainer = (withSibling: boolean) => {
      const g = newGraph();
      const parent = newNode(1, 100, 100);
      const container = newNode(2, 100, 100);
      container.isContainer = true;
      container.label = {
        text: 'title',
        position: positionFromString('INSIDE_MIDDLE_CENTER'),
        width: 80,
        height: 30,
        positionFixed: true,
      };
      addNewNodeToContainer(g, undefined, parent);
      addNewNodeToContainer(g, parent, container);
      if (withSibling) addNewNodeToContainer(g, parent, newNode(3, 40, 40));
      const child = newNode(4, 20, 20);
      addNewNodeToContainer(g, container, child);
      return { g, container };
    };
    const alone = makeContainer(false);
    const alonePad = containerPadding(alone.g, alone.container, false);
    const sib = makeContainer(true);
    const sibPad = containerPadding(sib.g, sib.container, false);
    expect(alonePad.top).toBeGreaterThan(20);
    expect(sibPad.top).toBeGreaterThan(20);
  });
});
