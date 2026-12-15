import { describe, expect, it } from 'vitest';
import type { LayoutGraph, LayoutModel } from './types.ts';
import { boxCrossings, countCrossings, titleCrossings, validateLayout } from './validate.ts';

const graph: LayoutGraph = {
  direction: 'TB',
  nodes: [
    { id: 'a', width: 40, height: 20 },
    { id: 'b', width: 40, height: 20, parent: 'g' },
  ],
  edges: [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
  groups: [{ id: 'g', padding: { top: 10, right: 10, bottom: 10, left: 10 } }],
  spacing: { node: 50, rank: 50, edge: 20 },
};

function good(): LayoutModel {
  return {
    width: 100,
    height: 120,
    direction: 'TB',
    nodes: new Map([
      ['a', { x: 50, y: 10, width: 40, height: 20 }],
      ['b', { x: 50, y: 90, width: 40, height: 20 }],
    ]),
    groups: new Map([['g', { x: 50, y: 90, width: 60, height: 40, title: { x: 50, y: 75 } }]]),
    edges: new Map([
      [
        'e',
        {
          points: [
            { x: 50, y: 20, axis: 'v' },
            { x: 50, y: 80, axis: 'v' },
          ],
          ports: { source: 'bottom', target: 'top' },
        },
      ],
    ]),
  };
}

describe('validateLayout: edge-end labels (D102)', () => {
  const labelled: LayoutGraph = {
    ...graph,
    edges: [
      {
        id: 'e',
        source: 'a',
        target: 'b',
        minLen: 1,
        label: { width: 20, height: 10 },
        startLabel: { width: 10, height: 10 },
        endLabel: { width: 10, height: 10 },
      },
    ],
  };
  const placed = (start: { x: number; y: number }, end = { x: 60, y: 72 }): LayoutModel => {
    const model = good();
    const e = model.edges.get('e')!;
    model.edges.set('e', { ...e, label: { x: 50, y: 50 }, startLabel: start, endLabel: end });
    return model;
  };

  it('accepts end labels clear of nodes and of the edge’s other labels', () => {
    expect(validateLayout(labelled, placed({ x: 60, y: 28 }))).toEqual([]);
  });

  it('reports an end label without a position', () => {
    const model = good();
    model.edges.get('e')!.label = { x: 50, y: 50 };
    expect(validateLayout(labelled, model)).toContainEqual(
      "edge 'e' has a start label but no start label position"
    );
  });

  it('reports an end label over a node', () => {
    expect(validateLayout(labelled, placed({ x: 60, y: 18 }))).toContainEqual(
      "start label of edge 'e' overlaps node 'a'"
    );
  });

  it('reports end labels over each other or the middle label', () => {
    expect(validateLayout(labelled, placed({ x: 55, y: 50 }))).toContainEqual(
      "start label of edge 'e' overlaps its label"
    );
    expect(validateLayout(labelled, placed({ x: 60, y: 70 }))).toContainEqual(
      "end label of edge 'e' overlaps its start label"
    );
  });

  it('reports an end label over another edge’s labels', () => {
    const two: LayoutGraph = {
      ...labelled,
      edges: [
        labelled.edges[0]!,
        { id: 'f', source: 'a', target: 'b', minLen: 1, startLabel: { width: 10, height: 10 } },
      ],
    };
    const model = placed({ x: 60, y: 28 });
    const f = model.edges.get('e')!;
    model.edges.set('f', {
      ...f,
      label: undefined,
      endLabel: undefined,
      startLabel: { x: 62, y: 30 },
    });
    expect(validateLayout(two, model)).toContainEqual(
      "start label of edge 'f' overlaps start label of edge 'e'"
    );
    model.edges.set('f', {
      ...f,
      label: undefined,
      endLabel: undefined,
      startLabel: { x: 50, y: 52 },
    });
    expect(validateLayout(two, model)).toContainEqual(
      "start label of edge 'f' overlaps label of edge 'e'"
    );
  });

  it('reports a non-finite end label', () => {
    expect(validateLayout(labelled, placed({ x: NaN, y: 28 }))).toContainEqual(
      "edge 'e' has a non-finite coordinate"
    );
  });
});

describe('validateLayout', () => {
  it('accepts a valid model', () => {
    expect(validateLayout(graph, good())).toEqual([]);
  });

  it('reports overlapping nodes', () => {
    const model = good();
    model.nodes.set('a', { x: 50, y: 80, width: 40, height: 20 });
    expect(validateLayout(graph, model)).toContainEqual(expect.stringContaining('overlap'));
  });

  it('reports NaN and Infinity', () => {
    const model = good();
    model.nodes.set('a', { x: NaN, y: 10, width: 40, height: 20 });
    model.width = Infinity;
    const problems = validateLayout(graph, model);
    expect(problems).toContainEqual(expect.stringContaining("node 'a'"));
    expect(problems).toContainEqual(expect.stringContaining('width'));
  });

  it('reports a child outside its group', () => {
    const model = good();
    model.groups.set('g', { x: 50, y: 100, width: 60, height: 10, title: { x: 50, y: 95 } });
    expect(validateLayout(graph, model)).toContainEqual(expect.stringContaining('outside'));
  });

  it('reports missing nodes and edges ends away from their nodes', () => {
    const model = good();
    model.nodes.delete('a');
    model.edges.get('e')!.points[1] = { x: 0, y: 0, axis: 'v' };
    const problems = validateLayout(graph, model);
    expect(problems).toContainEqual(expect.stringContaining("missing node 'a'"));
    expect(problems).toContainEqual(expect.stringContaining('target'));
  });
});

describe('validateLayout labels', () => {
  it('reports an edge label over a node', () => {
    const labelled: LayoutGraph = {
      ...graph,
      edges: [{ id: 'e', source: 'a', target: 'b', minLen: 1, label: { width: 30, height: 16 } }],
    };
    const model = good();
    model.edges.get('e')!.label = { x: 50, y: 50 };
    expect(validateLayout(labelled, model)).toEqual([]);
    model.edges.get('e')!.label = { x: 50, y: 15 };
    expect(validateLayout(labelled, model)).toContainEqual(
      expect.stringContaining("label of edge 'e'")
    );
  });
});

describe('countCrossings', () => {
  it('counts proper crossings between edge routes', () => {
    const model = good();
    model.edges.set('x', {
      points: [
        { x: 0, y: 0, axis: 'v' },
        { x: 100, y: 100, axis: 'v' },
      ],
      ports: { source: 'bottom', target: 'top' },
    });
    model.edges.set('y', {
      points: [
        { x: 100, y: 0, axis: 'v' },
        { x: 0, y: 100, axis: 'v' },
      ],
      ports: { source: 'bottom', target: 'top' },
    });
    // x crosses y and the vertical edge e; y crosses e too; they all meet once in the middle.
    expect(countCrossings(model)).toBe(3);
  });

  it('does not count edges that share an end', () => {
    const model = good();
    model.edges.set('f', {
      points: [
        { x: 50, y: 20, axis: 'v' },
        { x: 90, y: 80, axis: 'v' },
      ],
      ports: { source: 'bottom', target: 'top' },
    });
    expect(countCrossings(model)).toBe(0);
  });
});

describe('validateLayout: `border` ends (D501)', () => {
  // The end meets the group's top border (y 70), 10 above node b's box.
  const atBorder = (): LayoutModel => {
    const model = good();
    model.edges.get('e')!.points[1] = { x: 50, y: 70, axis: 'v' };
    return model;
  };

  it('takes a border end at the box of the node’s group', () => {
    const bordered = { ...graph, edges: [{ ...graph.edges[0]!, border: { target: true } }] };
    expect(validateLayout(bordered, atBorder())).toEqual([]);
  });

  it('still wants a plain end at its node', () => {
    expect(validateLayout(graph, atBorder())).toEqual(["edge 'e' does not end at its target"]);
  });
});

describe('validateLayout: `border` ends lie on the right group border (D501)', () => {
  const bordered = { ...graph, edges: [{ ...graph.edges[0]!, border: { target: true } }] };

  it('refuses a border end inside the group but off its border', () => {
    const model = good();
    // Inside g (y 70..110), above b (y 80..100), on no side of g.
    model.edges.get('e')!.points[1] = { x: 50, y: 75, axis: 'v' };
    expect(validateLayout(bordered, model)).toEqual(["edge 'e' does not end at its target"]);
  });

  it('takes an end on a group at that group, not its parent, with or without `border`', () => {
    const nested: LayoutGraph = {
      ...graph,
      nodes: [graph.nodes[0]!],
      groups: [
        { id: 'p', padding: { top: 10, right: 10, bottom: 10, left: 10 } },
        { id: 'g', parent: 'p', padding: { top: 10, right: 10, bottom: 10, left: 10 } },
      ],
      edges: [{ id: 'e', source: 'a', target: 'g', minLen: 1, border: { target: true } }],
    };
    const model: LayoutModel = {
      ...good(),
      nodes: new Map([['a', { x: 50, y: 10, width: 40, height: 20 }]]),
      groups: new Map([
        ['p', { x: 50, y: 85, width: 80, height: 70, title: { x: 50, y: 55 } }],
        ['g', { x: 50, y: 90, width: 40, height: 40, title: { x: 50, y: 75 } }],
      ]),
      edges: new Map([
        [
          'e',
          {
            points: [
              { x: 50, y: 20, axis: 'v' },
              // On p's top border, well above g.
              { x: 50, y: 50, axis: 'v' },
            ],
            ports: { source: 'bottom', target: 'top' },
          },
        ],
      ]),
    };
    expect(validateLayout(nested, model)).toEqual(["edge 'e' does not end at its target"]);
    model.edges.get('e')!.points[1] = { x: 50, y: 70, axis: 'v' };
    expect(validateLayout(nested, model)).toEqual([]);
  });
});

describe('titleCrossings (#675)', () => {
  // The group's title box is x 40..60, y 70..80 in `good()`.
  const titled: LayoutGraph = {
    ...graph,
    groups: [{ ...graph.groups[0]!, title: { width: 20, height: 10 } }],
  };
  const routed = (...points: [number, number][]): LayoutModel => {
    const model = good();
    const e = model.edges.get('e')!;
    model.edges.set('e', { ...e, points: points.map(([x, y]) => ({ x, y, axis: 'v' })) });
    return model;
  };

  it('names an edge whose route runs through the title', () => {
    expect(titleCrossings(titled, good())).toEqual(['e x g']);
  });

  it('names a route that ends inside the title', () => {
    expect(titleCrossings(titled, routed([50, 20], [50, 75]))).toEqual(['e x g']);
  });

  it('names a route that crosses the title on a slant or across', () => {
    expect(titleCrossings(titled, routed([30, 60], [70, 90]))).toEqual(['e x g']);
    expect(titleCrossings(titled, routed([30, 75], [70, 75]))).toEqual(['e x g']);
  });

  it('passes a route beside the title, along its side or within the slack', () => {
    expect(titleCrossings(titled, routed([65, 20], [65, 90]))).toEqual([]);
    expect(titleCrossings(titled, routed([60, 20], [60, 90]))).toEqual([]);
    expect(titleCrossings(titled, routed([59.6, 20], [59.6, 90]))).toEqual([]);
    expect(titleCrossings(titled, routed([59.4, 20], [59.4, 90]))).toEqual(['e x g']);
  });

  // With the slack, the box counted is x 40.5..59.5, y 70.5..79.5.
  it('counts no route that lies on a side of the box counted', () => {
    expect(titleCrossings(titled, routed([40.5, 72], [40.5, 78]))).toEqual([]);
    expect(titleCrossings(titled, routed([59.5, 72], [59.5, 78]))).toEqual([]);
    expect(titleCrossings(titled, routed([45, 79.5], [55, 79.5]))).toEqual([]);
    expect(titleCrossings(titled, routed([30, 70.2], [70, 70.2]))).toEqual([]);
  });

  it('names a route that starts or ends inside the box from a point on its side', () => {
    expect(titleCrossings(titled, routed([40.5, 75], [50, 75]))).toEqual(['e x g']);
    expect(titleCrossings(titled, routed([50, 75], [40.5, 75]))).toEqual(['e x g']);
  });

  it('names a route that cuts a corner of the box', () => {
    expect(titleCrossings(titled, routed([45, 60], [65, 80]))).toEqual(['e x g']);
  });

  it('skips a group without a title', () => {
    expect(titleCrossings(graph, good())).toEqual([]);
  });

  it('bounds cell allocation for an oversized title box and still detects crossings', () => {
    // A 1,000,000 × 1,000,000 title box would span ~60 million 128 px cells if indexed per cell.
    // Adding a second normal group ensures `hitSegment` exercises its grid + overflow-list branch.
    const huge: LayoutGraph = {
      ...graph,
      groups: [
        { ...graph.groups[0]!, id: 'huge', title: { width: 1_000_000, height: 1_000_000 } },
        { ...graph.groups[0]!, id: 'small', title: { width: 20, height: 10 } },
      ],
    };
    const model = routed([50, 20], [50, 75]);
    const baseGroup = model.groups.get('g')!;
    model.groups.clear();
    model.groups.set('huge', { ...baseGroup, title: { x: 0, y: 0 } });
    model.groups.set('small', { ...baseGroup, title: { x: 500, y: 500 } });
    expect(titleCrossings(huge, model)).toEqual(['e x huge']);

    // An edge far outside the oversized box does not cross it.
    const miss = routed([2_000_000, 0], [2_000_000, 100]);
    miss.groups.clear();
    miss.groups.set('huge', { ...baseGroup, title: { x: 0, y: 0 } });
    miss.groups.set('small', { ...baseGroup, title: { x: 500, y: 500 } });
    expect(titleCrossings(huge, miss)).toEqual([]);

    // No edges: returns immediately without indexing.
    const noEdges: LayoutModel = { ...model, edges: new Map() };
    expect(titleCrossings(huge, noEdges)).toEqual([]);
  });

  it('ignores non-finite title boxes and edge endpoints without looping', () => {
    const model = good();
    const g = model.groups.get('g')!;
    for (const title of [
      { x: Infinity, y: 75 },
      { x: -Infinity, y: 75 },
      { x: Number.NaN, y: 75 },
    ]) {
      const m: LayoutModel = { ...model, groups: new Map([['g', { ...g, title }]]) };
      expect(titleCrossings(titled, m)).toEqual([]);
    }
    expect(titleCrossings(titled, routed([Infinity, 0], [Infinity, 100]))).toEqual([]);
    expect(titleCrossings(titled, routed([-Infinity, 0], [50, 75]))).toEqual([]);
    expect(titleCrossings(titled, routed([Number.NaN, 0], [50, 75]))).toEqual([]);
  });

  it('terminates on finite coordinates past safe-integer cell indices', () => {
    const farX = 2 ** 60;
    const farGraph: LayoutGraph = {
      ...graph,
      groups: [{ ...graph.groups[0]!, title: { width: 1024, height: 10 } }],
    };
    const model = routed([50, 20], [50, 75]);
    const g = model.groups.get('g')!;
    model.groups.set('g', { ...g, title: { x: farX, y: 64 } });
    expect(titleCrossings(farGraph, model)).toEqual([]);
    expect(titleCrossings(titled, routed([farX, 0], [farX, 100]))).toEqual([]);
  });
});

describe('boxCrossings (D877)', () => {
  // `good()`: a is x 30..70, y 0..20; b is x 30..70, y 80..100, in the group g, x 20..80, y 70..110.
  const more: LayoutGraph = {
    ...graph,
    nodes: [...graph.nodes, { id: 'c', width: 20, height: 20 }, { id: 'd', width: 10, height: 10 }],
    edges: [...graph.edges, { id: 'f', source: 'a', target: 'c', minLen: 1 }],
    groups: [
      { ...graph.groups[0]!, title: { width: 10, height: 4 } },
      { id: 'h', padding: graph.groups[0]!.padding },
    ],
  };
  const routed = (...points: [number, number][]): LayoutModel => {
    const model = good();
    model.nodes.set('c', { x: 50, y: 150, width: 20, height: 20 });
    model.nodes.set('d', { x: 10, y: 45, width: 10, height: 10 });
    model.groups.set('g', { ...model.groups.get('g')!, title: { x: 30, y: 73 } });
    model.groups.set('h', { x: 10, y: 45, width: 20, height: 20, title: { x: 10, y: 37 } });
    model.edges.set('f', {
      points: points.map(([x, y]) => ({ x, y, axis: 'v' })),
      ports: { source: 'bottom', target: 'top' },
    });
    return model;
  };

  it('passes routes that touch their own boxes and enter the groups around their ends', () => {
    expect(boxCrossings(graph, good())).toEqual([]);
  });

  it('names a node, a group that holds neither end and a title a route runs through', () => {
    // Straight down from a: through the group g, its title (x 25..35, y 71..75) and b.
    expect(boxCrossings(more, routed([32, 20], [32, 150], [40, 150]))).toEqual([
      'f x b',
      'f x g',
      'f x title of g',
    ]);
  });

  it('names a route that runs through one of its own ends', () => {
    expect(boxCrossings(more, routed([50, 5], [50, 140]))).toContain('f x a');
  });

  it('passes a route around the boxes, and one along a side', () => {
    expect(boxCrossings(more, routed([70, 10], [90, 10], [90, 150], [60, 150]))).toEqual([]);
    expect(boxCrossings(more, routed([50, 20], [50, 30], [80, 30], [80, 150], [60, 150]))).toEqual(
      []
    );
  });

  it('names a group apart from the node inside it', () => {
    expect(boxCrossings(more, routed([30, 10], [10, 10], [10, 150], [40, 150]))).toEqual([
      'f x d',
      'f x h',
    ]);
    expect(boxCrossings(more, routed([30, 10], [2, 10], [2, 150], [40, 150]))).toEqual(['f x h']);
  });
});
