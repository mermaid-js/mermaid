import { describe, expect, it } from 'vitest';
import type { LayoutData, Node } from '../../types.js';
import { validateOnionLayout } from './validate.js';

function leaf(id: string, x: number, y: number): Node {
  return { id, isGroup: false, shape: 'rect', x, y, width: 120, height: 60 } as Node;
}

describe('validateOnionLayout', () => {
  it('keeps an overlap between two nodes, which no ring outline explains away', () => {
    const layout = {
      nodes: [leaf('a', 0, 0), leaf('b', 40, 10)],
      edges: [],
    } as unknown as LayoutData;
    const result = validateOnionLayout(layout);
    expect(result.ok).toBe(false);
    expect(result.score).toBe(0);
    expect(result.issues.map((i) => i.type)).toContain('node-overlap');
  });

  it('passes a layout with nothing in the way', () => {
    const layout = {
      nodes: [leaf('a', 0, 0), leaf('b', 0, 200)],
      edges: [
        {
          id: 'e',
          start: 'a',
          end: 'b',
          points: [
            { x: 0, y: 30 },
            { x: 0, y: 170 },
          ],
        },
      ],
    } as unknown as LayoutData;
    const result = validateOnionLayout(layout);
    expect(result.issues).toEqual([]);
    expect(result.ok).toBe(true);
  });
});
