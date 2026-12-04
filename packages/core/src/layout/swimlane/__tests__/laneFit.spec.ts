// Lanes grown around the final routes (v13, `laneFit.ts`): with flowchart's 20px group padding a
// rail laid 20 outside the nodes sat on the lane border (`mermaid-work`, `15-border-hugging-lr`).
import { describe, expect, it } from 'vitest';
import { fitLanesToRoutes, growGroupToBox, widenLaneSide } from '../laneFit.ts';
import { internalData } from './internalData.ts';

/** Two TB lanes side by side, 0–100 and 100–200 across, 0–300 along, with a 21px title band. */
const lanes = () =>
  [
    { id: 'L1', isGroup: true, x: 50, y: 150, width: 100, height: 300 },
    { id: 'L2', isGroup: true, x: 150, y: 150, width: 100, height: 300 },
  ].map((l) => ({ ...l, groupTitleRect: { left: l.x - 50, right: l.x + 50, top: 0, bottom: 21 } }));

const nodes = [
  { id: 'A', parentId: 'L1', x: 50, y: 80, width: 40, height: 20 },
  { id: 'B', parentId: 'L2', x: 150, y: 80, width: 40, height: 20 },
];

describe('fitLanesToRoutes', () => {
  it('grows every lane along the flow, and the outer lanes across it, around a rail', () => {
    const data = internalData(
      [...lanes(), ...nodes],
      [
        {
          start: 'A',
          end: 'B',
          points: [
            { x: 50, y: 90 },
            { x: 50, y: 295 },
            { x: 205, y: 295 },
            { x: 205, y: 80 },
            { x: 170, y: 80 },
          ],
        },
      ]
    );
    fitLanesToRoutes(data);
    const [l1, l2] = data.nodes;
    expect([l1!.y! + l1!.height! / 2, l2!.y! + l2!.height! / 2]).toEqual([305, 305]);
    expect(l2!.x! + l2!.width! / 2).toBe(215);
    // The title band stays at the top and spans the grown lane.
    expect(l2!.groupTitleRect).toEqual({ left: 100, right: 215, top: 0, bottom: 21 });
    expect(l1!.x! - l1!.width! / 2).toBe(0);
  });

  it('leaves lanes that already hold every route with room to spare', () => {
    const data = internalData(
      [...lanes(), ...nodes],
      [
        {
          start: 'A',
          end: 'B',
          points: [
            { x: 70, y: 80 },
            { x: 130, y: 80 },
          ],
        },
      ]
    );
    const before = JSON.stringify(data.nodes);
    fitLanesToRoutes(data);
    expect(JSON.stringify(data.nodes)).toBe(before);
  });

  it('moves the end of an edge that meets a lane with the lane border', () => {
    const data = internalData(
      [...lanes(), ...nodes],
      [
        {
          id: 'r',
          start: 'A',
          end: 'B',
          points: [
            { x: 50, y: 90 },
            { x: 50, y: 295 },
            { x: 130, y: 295 },
            { x: 130, y: 80 },
          ],
        },
        // B down to the bottom of its own lane, which grows to 305 for r's rail.
        {
          id: 'g',
          start: 'B',
          end: 'L2',
          points: [
            { x: 160, y: 90 },
            { x: 160, y: 300 },
          ],
        },
      ]
    );
    fitLanesToRoutes(data);
    expect(data.nodes[1]!.y! + data.nodes[1]!.height! / 2).toBe(305);
    expect(data.edges[1]!.points).toEqual([
      { x: 160, y: 90 },
      { x: 160, y: 305 },
    ]);
  });

  it("ignores the copies post-processing keeps of an end on a lane's border", () => {
    const data = internalData(
      [...lanes(), ...nodes],
      [
        {
          start: 'B',
          end: 'L2',
          points: [
            { x: 150, y: 90 },
            { x: 150, y: 90 },
            { x: 150, y: 300 },
            { x: 150, y: 300 },
          ],
        },
      ]
    );
    const before = JSON.stringify(data.nodes);
    fitLanesToRoutes(data);
    expect(JSON.stringify(data.nodes)).toBe(before);
  });

  it('moves both ends of an edge from one lane to the other with their borders', () => {
    const data = internalData(
      [...lanes(), ...nodes],
      [
        {
          id: 'r',
          start: 'A',
          end: 'B',
          points: [
            { x: 50, y: 90 },
            { x: 50, y: 295 },
            { x: 130, y: 295 },
            { x: 130, y: 80 },
          ],
        },
        // Out of L1's bottom and into L2's bottom, along the border between.
        {
          id: 'g',
          start: 'L1',
          end: 'L2',
          points: [
            { x: 20, y: 300 },
            { x: 20, y: 300 },
            { x: 180, y: 300 },
            { x: 180, y: 300 },
          ],
        },
      ]
    );
    fitLanesToRoutes(data);
    // The leg along the old border stays; each end gets a stub to the new one (both indices
    // right, though the source stub shifted the route).
    expect(data.edges[1]!.points).toEqual([
      { x: 20, y: 305 },
      { x: 20, y: 300 },
      { x: 20, y: 300 },
      { x: 180, y: 300 },
      { x: 180, y: 300 },
      { x: 180, y: 305 },
    ]);
  });
});

describe('widenLaneSide', () => {
  it('widens an interior lane on its lo side while keeping neighbours contiguous', () => {
    const data = internalData(
      [
        ...lanes(),
        { id: 'A', parentId: 'L1', x: 50, y: 80, width: 40, height: 20 },
        { id: 'B', parentId: 'L2', x: 150, y: 80, width: 40, height: 20 },
      ],
      [
        {
          start: 'A',
          end: 'B',
          points: [
            { x: 70, y: 80 },
            { x: 130, y: 80 },
          ],
        },
      ]
    );
    const l1 = data.nodes[0]!;
    const l2 = data.nodes[1]!;
    const b = data.nodes[3]!;
    widenLaneSide(data, l2, 'x', 'lo', 30);
    // L1 stays [0, 100]; L2 grows from [100, 200] to [100, 230] and B shifts right by 30.
    expect([l1.x! - l1.width! / 2, l1.x! + l1.width! / 2]).toEqual([0, 100]);
    expect([l2.x! - l2.width! / 2, l2.x! + l2.width! / 2]).toEqual([100, 230]);
    expect(l2.groupTitleRect).toEqual({ left: 100, right: 230, top: 0, bottom: 21 });
    expect(b.x).toBe(180);
    expect(data.edges[0]!.points).toEqual([
      { x: 70, y: 80 },
      { x: 160, y: 80 },
    ]);
  });

  it('widens a lane on its hi side, shifting later lanes right', () => {
    const data = internalData(
      [
        ...lanes(),
        { id: 'A', parentId: 'L1', x: 50, y: 80, width: 40, height: 20 },
        { id: 'B', parentId: 'L2', x: 150, y: 80, width: 40, height: 20 },
      ],
      [
        {
          start: 'A',
          end: 'B',
          points: [
            { x: 70, y: 80 },
            { x: 130, y: 80 },
          ],
        },
      ]
    );
    const l1 = data.nodes[0]!;
    const l2 = data.nodes[1]!;
    const a = data.nodes[2]!;
    const b = data.nodes[3]!;
    widenLaneSide(data, l1, 'x', 'hi', 25);
    expect([l1.x! - l1.width! / 2, l1.x! + l1.width! / 2]).toEqual([0, 125]);
    expect([l2.x! - l2.width! / 2, l2.x! + l2.width! / 2]).toEqual([125, 225]);
    expect(a.x).toBe(50);
    expect(b.x).toBe(175);
    expect(data.edges[0]!.points).toEqual([
      { x: 70, y: 80 },
      { x: 155, y: 80 },
    ]);
  });
});

describe('growGroupToBox', () => {
  it('expands a nested group around a box and moves edges ending on its border', () => {
    const data = internalData(
      [
        {
          id: 'Inner',
          isGroup: true,
          parentId: 'L1',
          x: 50,
          y: 80,
          width: 60,
          height: 40,
          paddingBox: { top: 20, right: 10, bottom: 10, left: 10 },
        },
        { id: 'B', x: 150, y: 80, width: 40, height: 20 },
      ],
      [
        {
          start: 'Inner',
          end: 'B',
          points: [
            { x: 80, y: 80 },
            { x: 130, y: 80 },
          ],
        },
      ]
    );
    const inner = data.nodes[0]!;
    growGroupToBox(data, inner, { left: 10, right: 90, top: 60, bottom: 100 }, 10);
    expect([inner.x! - inner.width! / 2, inner.x! + inner.width! / 2]).toEqual([0, 100]);
    expect([inner.y! - inner.height! / 2, inner.y! + inner.height! / 2]).toEqual([40, 110]);
    expect(data.edges[0]!.points![0]).toEqual({ x: 100, y: 80 });
  });
});
