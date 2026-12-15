import { describe, expect, it } from 'vitest';
import type { Point } from '../../types.ts';
import { cropEdgeEndsToShapes, revertUnsafeCrops } from '../direction/edgeEndCrop.ts';
import { prepareEdgeEndpointsForRenderer } from '../direction/endpointClip.ts';
import type { Edge, Node } from '../layoutData.ts';
import { node } from './internalData.ts';

describe('cropping an edge end to the box it reaches', () => {
  // B is 100 x 40 around the origin; A sits below it, its top face at y 100.
  const nodes = (b: Partial<Node> = {}) =>
    new Map<string, Node>([
      ['A', node({ id: 'A', x: 30, y: 120, width: 40, height: 40 })],
      ['B', node({ id: 'B', x: 0, y: 0, width: 100, height: 40, ...b })],
    ]);
  const cropped = (points: Point[], nodeById = nodes(), end = 'B') => {
    const edges: Edge[] = [{ id: 'A_B', start: 'A', end, points }];
    cropEdgeEndsToShapes(edges, nodeById);
    return edges[0]?.points;
  };
  const intoB = [
    { x: 30, y: 100 },
    { x: 30, y: 60 },
    { x: -20, y: 60 },
  ];

  it('ends an edge that runs on inside its box where it first meets the box', () => {
    const points = cropped([...intoB, { x: -20, y: 0 }, { x: 50, y: 0 }]);

    expect(points).toEqual([...intoB, { x: -20, y: 20 }]);
  });

  it('leaves an edge that already ends on the face', () => {
    const points = cropped([...intoB, { x: -20, y: 20 }]);

    expect(points).toEqual([...intoB, { x: -20, y: 20 }]);
  });

  it('records only the original route of an edge that needs cropping', () => {
    const through = [...intoB, { x: -20, y: 0 }];
    const onFace = [...intoB, { x: -20, y: 20 }];
    const cut = { id: 'cut', start: 'A', end: 'B', points: through };
    const unchanged = { ...cut, id: 'unchanged', points: onFace };

    const originals = cropEdgeEndsToShapes([cut, unchanged], nodes());

    expect([...originals.keys()]).toEqual([cut]);
    expect(originals.get(cut)).toBe(through);
    expect(unchanged.points).toBe(onFace);
  });

  it('leaves an edge whose last segment runs along a face of its box', () => {
    const alongTop = [
      { x: 30, y: 100 },
      { x: 30, y: 60 },
      { x: -100, y: 60 },
      { x: -100, y: -20 },
      { x: 0, y: -20 },
    ];
    const alongBottom = [
      { x: 30, y: 100 },
      { x: 30, y: 60 },
      { x: 100, y: 60 },
      { x: 100, y: 20 },
      { x: 0, y: 20 },
    ];
    const almostAlongTop = [...alongTop.slice(0, -1), { x: 0, y: -20 + 1e-7 }];

    expect(cropped(alongTop)).toEqual(alongTop);
    expect(cropped(alongBottom)).toEqual(alongBottom);
    expect(cropped(almostAlongTop)).toEqual(almostAlongTop);
  });

  it('starts an edge that leaves its box from inside where it last meets the box', () => {
    const nodeById = new Map<string, Node>([
      ['A', node({ id: 'A', x: 0, y: 0, width: 100, height: 40 })],
      ['B', node({ id: 'B', x: 80, y: 120, width: 40, height: 40 })],
    ]);
    const points = cropped(
      [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
        { x: 80, y: 100 },
      ],
      nodeById
    );

    expect(points).toEqual([
      { x: 50, y: 0 },
      { x: 80, y: 0 },
      { x: 80, y: 100 },
    ]);
  });

  it('leaves a slanted segment that crosses the box', () => {
    const slanted = [
      { x: 30, y: 100 },
      { x: -20, y: 0 },
    ];

    expect(cropped(slanted)).toEqual(slanted);
  });

  it('leaves a self-loop, even one that comes back into its box', () => {
    // The loop leaves A's top face at y 100 and comes back 10 px into A.
    const loop = [
      { x: 30, y: 100 },
      { x: 30, y: 60 },
      { x: 20, y: 60 },
      { x: 20, y: 110 },
    ];

    expect(cropped(loop, nodes(), 'A')).toEqual(loop);
  });

  it('leaves a route that cropping would leave with nothing to draw', () => {
    // A and B share the face at x 50, and the route runs from centre to centre.
    const touching = new Map<string, Node>([
      ['A', node({ id: 'A', x: 0, y: 0, width: 100, height: 40 })],
      ['B', node({ id: 'B', x: 100, y: 0, width: 100, height: 40 })],
    ]);
    const centreToCentre = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const startsInsideB = [
      { x: 0, y: 10 },
      { x: 0, y: 0 },
    ];

    expect(cropped(centreToCentre, touching)).toEqual(centreToCentre);
    expect(cropped(startsInsideB)).toEqual(startsInsideB);
  });

  it('leaves an end at a shape that draws less than its box, and cuts the same route at a box', () => {
    // B is 100 x 100 around the origin. The route passes the top right corner of that box,
    // outside a circle drawn in it, and ends on the circle's right side at (50, 0).
    const route = [
      { x: 80, y: 120 },
      { x: 40, y: 120 },
      { x: 40, y: 40 },
      { x: 100, y: 40 },
      { x: 100, y: 0 },
      { x: 50, y: 0 },
    ];
    const endingAt = (shape?: string) =>
      new Map<string, Node>([
        ['A', node({ id: 'A', x: 80, y: 140, width: 40, height: 40 })],
        ['B', node({ id: 'B', x: 0, y: 0, width: 100, height: 100, ...(shape ? { shape } : {}) })],
      ]);

    expect(cropped(route, endingAt('circle'))).toEqual(route);
    expect(cropped(route, endingAt('diam'))).toEqual(route);
    // Rounded corners curve away from the box, and a fork or join bar is drawn inside its box.
    expect(cropped(route, endingAt('rounded'))).toEqual(route);
    expect(cropped(route, endingAt('fork'))).toEqual(route);
    for (const shape of [
      undefined,
      'rect',
      'tag-rect',
      'tagged-rectangle',
      'tag-proc',
      'tagged-process',
      'div-rect',
      'div-proc',
      'divided-rectangle',
      'divided-process',
      'win-pane',
      'window-pane',
      'internal-storage',
      'note',
      'square',
      'datastore',
      'data-store',
    ]) {
      expect(cropped(route, endingAt(shape))).toEqual([
        { x: 80, y: 120 },
        { x: 40, y: 120 },
        { x: 40, y: 50 },
      ]);
    }
  });

  it('leaves a start at a shape that draws less than its box, and cuts the same route at a box', () => {
    // The same route the other way: it leaves the circle's right side and passes the corner.
    const route = [
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 40 },
      { x: 40, y: 40 },
      { x: 40, y: 120 },
      { x: 80, y: 120 },
    ];
    const startingAt = (shape: string) =>
      new Map<string, Node>([
        ['A', node({ id: 'A', x: 0, y: 0, width: 100, height: 100, shape })],
        ['B', node({ id: 'B', x: 80, y: 140, width: 40, height: 40 })],
      ]);

    expect(cropped(route, startingAt('circle'))).toEqual(route);
    expect(cropped(route, startingAt('rect'))).toEqual([
      { x: 40, y: 50 },
      { x: 40, y: 120 },
      { x: 80, y: 120 },
    ]);
  });

  it('leaves an edge into a group', () => {
    const route = [...intoB, { x: -20, y: 0 }];

    expect(cropped(route, nodes({ isGroup: true }))).toEqual(route);
  });

  it('leaves an edge out of a group', () => {
    const route = [...intoB, { x: -20, y: 0 }];
    const nodeById = nodes();
    nodeById.set('A', node({ id: 'A', x: 30, y: 120, width: 40, height: 40, isGroup: true }));

    expect(cropped(route, nodeById)).toEqual(route);
  });

  it('leaves an edge that only steers the layout', () => {
    const route = [...intoB, { x: -20, y: 0 }];
    const edges: Edge[] = [{ id: 'A_B', start: 'A', end: 'B', isLayoutOnly: true, points: route }];

    cropEdgeEndsToShapes(edges, nodes());

    expect(edges[0]?.points).toEqual(route);
  });
});

describe('putting back a cut that preparation cannot make safe', () => {
  /** Cuts the ends, prepares the endpoints as the layout does, and puts back unsafe cuts. */
  const cutAndPrepared = (points: Point[], nodes: Node[]) => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const edges: Edge[] = [{ id: 'e', start: 'A', end: 'B', points }];
    const before = cropEdgeEndsToShapes(edges, byId);
    prepareEdgeEndpointsForRenderer(edges, byId);
    revertUnsafeCrops(before, byId);
    return edges[0]?.points;
  };

  it('keeps the route when the cut ends 1 px from a corner of the box and nothing can move it', () => {
    // The cut falls at (80, 16), 1 px from the top-left corner (80, 15) of B, and A's face
    // leaves no room to move the line down.
    const route = [
      { x: 20, y: 16 },
      { x: 130, y: 16 },
      { x: 130, y: 35 },
      { x: 120, y: 35 },
    ];
    const nodes = [
      node({ id: 'A', x: 0, y: 0, width: 40, height: 40 }),
      node({ id: 'B', x: 100, y: 35, width: 40, height: 40 }),
    ];

    expect(cutAndPrepared(route, nodes)).toEqual(route);
  });

  it.each([false, true])(
    'keeps the route when a corner shift would cross an obstacle (edge label %s)',
    (isEdgeLabel) => {
      // Cut at (-50, 19), 1 px from B's corner; preparation moves it to y 16, into X.
      const route = [
        { x: -130, y: 19 },
        { x: -50, y: 19 },
        { x: 0, y: 19 },
      ];
      const nodes = [
        node({ id: 'A', x: -150, y: 0, width: 40, height: 40 }),
        node({ id: 'B', x: 0, y: 0, width: 100, height: 40 }),
        node({ id: 'X', x: -70, y: 12, width: 10, height: 9, isEdgeLabel }),
      ];

      expect(cutAndPrepared(route, nodes)).toEqual(route);
    }
  );

  it('keeps a cut moved to the corner clearance exactly, on a box of a fractional height', () => {
    // B's bottom is -30.000000000000004, so a point moved 4 px in from it is a hair closer.
    const route = [
      { x: -130, y: -80 },
      { x: -90, y: -80 },
      { x: -90, y: -31 },
      { x: 0, y: -31 },
    ];
    const nodes = [
      node({ id: 'A', x: -150, y: -80, width: 40, height: 40 }),
      node({ id: 'B', x: 0, y: -50.2, width: 100, height: 40.4 }),
    ];

    expect(cutAndPrepared(route, nodes)).not.toEqual(route);
  });

  it('keeps a cut within the tolerance used to prepare a terminal leg', () => {
    const y = 16.0005;
    const route = [
      { x: -130, y: -80 },
      { x: -90, y: -80 },
      { x: -90, y },
      { x: 0, y },
    ];
    const nodes = [
      node({ id: 'A', x: -150, y: -80, width: 40, height: 40 }),
      node({ id: 'B', x: 0, y: 0, width: 100, height: 40 }),
    ];

    expect(cutAndPrepared(route, nodes)?.at(-1)).toEqual({ x: -50, y });
  });

  it('keeps the route when moving a cut end off a corner would run it through its own box', () => {
    const route = [
      { x: -90, y: 17 },
      { x: -90, y: 19 },
      { x: 0, y: 19 },
    ];
    const nodes = [
      node({ id: 'A', x: -90, y: 3.5, width: 40, height: 27 }),
      node({ id: 'B', x: 0, y: 0, width: 100, height: 40 }),
    ];

    expect(cutAndPrepared(route, nodes)).toEqual(route);
  });

  it('keeps a cut that preparation makes safe', () => {
    const route = [
      { x: -130, y: 0 },
      { x: -130, y: 19 },
      { x: 0, y: 19 },
    ];
    const nodes = [
      node({ id: 'A', x: -150, y: 0, width: 40, height: 40 }),
      node({ id: 'B', x: 0, y: 0, width: 100, height: 40 }),
    ];

    expect(cutAndPrepared(route, nodes)).not.toEqual(route);
  });
});
