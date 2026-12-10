import { expect, test } from '@playwright/test';
import { imgSnapshotTest } from '../../../helpers/util';

// dagre puts an edge label on a vertex of the edge's route. With the `basis` curve, the
// drawn line cuts the corner at a bend, so a label left on the vertex floats beside its
// line: here the "No" label of n1 --> n3 sat 39 units from it. Every label must stay on
// the line it names.
const bentEdges = `flowchart TB
  n0 --> n1
  n0 -->|No| n2
  n0 --> n3
  n0 -->|Yes| n5
  n1 -->|No| n3
  n1 -->|Yes| n4
  n3 -->|Yes| n4
  n5 -->|Yes| n4`;

test.describe('flowchart edge labels on curved edges', () => {
  test('keeps every edge label on its drawn line', async ({ page }, testInfo) => {
    const options = { layout: 'dagre', look: 'classic', flowchart: { curve: 'basis' } };
    await imgSnapshotTest(page, testInfo, bentEdges, options, false, async (svg) => {
      // For each label: how far its drawn line passes from the label's box, in diagram units.
      const gaps: Record<string, number> = await svg.evaluate((element: SVGSVGElement) => {
        const toDiagram = element.getScreenCTM()!.inverse();
        const result: Record<string, number> = {};
        for (const label of element.querySelectorAll<SVGGElement>('g.edgeLabel g.label[data-id]')) {
          const id = label.dataset.id!;
          const path = element.querySelector<SVGPathElement>(`path[data-id="${id}"]`);
          const screen = label.getBoundingClientRect();
          if (!path || screen.width === 0) {
            continue;
          }
          const topLeft = new DOMPoint(screen.left, screen.top).matrixTransform(toDiagram);
          const bottomRight = new DOMPoint(screen.right, screen.bottom).matrixTransform(toDiagram);
          const pathToDiagram = toDiagram.multiply(path.getScreenCTM()!);
          const total = path.getTotalLength();
          let nearest = Infinity;
          for (let d = 0; d <= total; d += 0.5) {
            const p = path.getPointAtLength(d);
            const q = new DOMPoint(p.x, p.y).matrixTransform(pathToDiagram);
            const dx = Math.max(topLeft.x - q.x, 0, q.x - bottomRight.x);
            const dy = Math.max(topLeft.y - q.y, 0, q.y - bottomRight.y);
            nearest = Math.min(nearest, Math.hypot(dx, dy));
          }
          result[id] = Math.round(nearest);
        }
        return result;
      });

      expect(Object.keys(gaps)).toHaveLength(6);
      for (const [id, gap] of Object.entries(gaps)) {
        expect(gap, `label of ${id} is ${gap} units from its line`).toBeLessThanOrEqual(2);
      }
    });
  });
});
