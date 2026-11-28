import { describe, expect, it } from 'vitest';
import { nodeOutline } from './outline.js';

describe('nodeOutline', () => {
  it('draws a diamond as the rhombus inscribed in its box', () => {
    expect(nodeOutline({ shape: 'diamond' }, 80, 40)).toEqual([
      { x: 0, y: -20 },
      { x: 40, y: 0 },
      { x: 0, y: 20 },
      { x: -40, y: 0 },
    ]);
  });

  it('draws a round shape as an ellipse through the middle of each side', () => {
    const outline = nodeOutline({ shape: 'circle' }, 80, 40);
    for (const p of outline) {
      expect((p.x / 40) ** 2 + (p.y / 20) ** 2).toBeCloseTo(1);
    }
    expect(outline).toContainEqual({ x: 40, y: 0 });
  });

  it('falls back to the box for a shape with no outline of its own', () => {
    expect(nodeOutline({ shape: 'cylinder' }, 80, 40)).toEqual([
      { x: -40, y: -20 },
      { x: 40, y: -20 },
      { x: 40, y: 20 },
      { x: -40, y: 20 },
    ]);
    expect(nodeOutline({}, 80, 40)).toEqual(nodeOutline({ shape: 'rect' }, 80, 40));
  });

  it.each(['lean_right', 'lean_left'] as const)(
    'slants a %s node by half its height on each side, inside its box',
    (shape) => {
      const outline = nodeOutline({ shape }, 120, 40);
      expect(Math.min(...outline.map((p) => p.x))).toBeCloseTo(-60);
      expect(Math.max(...outline.map((p) => p.x))).toBeCloseTo(60);
      expect(outline.filter((p) => Math.abs(p.x) === 60)).toHaveLength(2);
    }
  );

  it('points a hexagon node a quarter of its height deep, a little more in the neo look', () => {
    const classic = nodeOutline({ shape: 'hexagon' }, 120, 40);
    const neo = nodeOutline({ shape: 'hexagon', look: 'neo' }, 120, 40);
    const flatTop = (outline: { x: number; y: number }[]) =>
      Math.max(...outline.filter((p) => p.y === -20).map((p) => p.x));
    expect(flatTop(classic)).toBeCloseTo(60 - 40 / 4);
    expect(flatTop(neo)).toBeCloseTo(60 - 40 / 3.5);
  });
});
