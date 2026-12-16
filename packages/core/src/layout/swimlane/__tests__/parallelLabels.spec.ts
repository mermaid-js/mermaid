import { describe, expect, it } from 'vitest';
import { validateLayout } from '../../validate.ts';
import { rectFromCenterSize, segmentBoundsOverlapRect } from '../direction/geometry.ts';
import { swimlane } from '../index.ts';
import { spreadParallelLabels } from '../parallelLabels.ts';
import { layoutGraph } from './graphs.ts';
import { internalData } from './internalData.ts';

// mermaid-js/mermaid#9235: the eight-edge report and the larger parallel-edges.mmd fixture.
describe('parallel edges with labels', () => {
  it.each(['already anchored', 'blocked by a node'] as const)(
    'leaves a bundle %s alone',
    (reason) => {
      const blocked = reason === 'blocked by a node';
      const data = internalData(
        [
          { id: 'lane', isGroup: true, x: 100, y: 0, width: 400, height: 300 },
          { id: 'A', parentId: 'lane', x: 0, y: 0, width: 60, height: 60 },
          { id: 'B', parentId: 'lane', x: 200, y: 0, width: 60, height: 60 },
          {
            id: 'first',
            isEdgeLabel: true,
            x: 100,
            y: blocked ? -100 : -15,
            width: 20,
            height: 12,
          },
          { id: 'second', isEdgeLabel: true, x: 100, y: 15, width: 20, height: 12 },
        ],
        [-15, 15].map((y, i) => ({
          id: `e${i}`,
          start: 'A',
          end: 'B',
          labelNodeId: i === 0 ? 'first' : 'second',
          points: [
            { x: 30, y },
            { x: 170, y },
          ],
        })),
        'LR'
      );
      if (blocked) {
        data.nodes.push({
          id: 'C',
          isGroup: false,
          parentId: 'lane',
          x: 100,
          y: -55,
          width: 40,
          height: 30,
        });
      }
      const original = JSON.stringify(data);
      spreadParallelLabels(data);
      expect(JSON.stringify(data)).toBe(original);
    }
  );

  it.each([
    ['LR', 8],
    ['RL', 9],
    ['TB', 8],
    ['BT', 9],
    ['LR', 40],
  ] as const)('keeps every label on its own route (%s, %i edges)', (direction, count) => {
    const label = { width: 23, height: 24.1 };
    const graph = layoutGraph({
      direction,
      nodes: ['A', 'B'],
      size: { width: 152, height: 40.1 },
      edges: Array.from({ length: count }, () => ['A', 'B', label] as const),
      spacing: { node: 50, rank: 50 },
    });
    const model = swimlane(graph);
    expect(validateLayout(graph, model)).toEqual([]);
    for (const [id, edge] of model.edges) {
      const { x, y } = edge.label!;
      const box = rectFromCenterSize(x, y, label.width, label.height);
      for (const [other, { points }] of model.edges) {
        const crosses = points.some(
          (p, i) => i > 0 && segmentBoundsOverlapRect(points[i - 1]!, p, box)
        );
        expect(crosses, `route ${other} through label ${id}`).toBe(other === id);
      }
    }
  });
});
