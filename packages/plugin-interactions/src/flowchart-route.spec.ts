import { expect, it } from 'vitest';
import { axis, dirIndex, intersect, rounded, route } from './flowchart-route.ts';

const view = { l: 0, r: 100, t: 0, b: 100 };
const a = { x: 10, y: 40 };
const b = { x: 90, y: 40 };
const obstacle = { l: 30, r: 65, t: 20, b: 60 };

it('detours around a node and keeps its destination without crossing the obstacle', () => {
  const points = route(a, b, [obstacle], 0, 0, view)!;
  expect(points[0]).toEqual(a);
  expect(points.at(-1)).toEqual(b);
  expect(points.length).toBeGreaterThan(2);
  expect(points.slice(1).every((p, i) => !intersect(points[i]!, p, obstacle))).toBe(true);
  expect(rounded(points)).toMatch(/^M10\.000,40\.000.*Q.*L90\.000,40\.000$/);
});

it('rejects enclosed and out-of-bounds ports and collapses straight segments', () => {
  expect(route(a, b, [{ l: 0, r: 100, t: 0, b: 100 }], 0, 0, view)).toBeNull();
  expect(route({ x: -1, y: 40 }, b, [], 0, 0, view)).toBeNull();
  expect(route(a, b, [{ l: 30, r: 65, t: -10, b: 110 }], 0, 0, view)).toBeNull();
  expect(rounded([a, a, { x: 40, y: 40 }, b])).toBe('M10.000,40.000L90.000,40.000');
});

it('accepts four orthogonal directions but not a diagonal or zero tangent', () => {
  expect(
    [
      { x: 2, y: 0 },
      { x: 0, y: 2 },
      { x: -2, y: 0 },
      { x: 0, y: -2 },
    ].map((p) => dirIndex(axis(p)!))
  ).toEqual([0, 1, 2, 3]);
  expect(axis({ x: 1, y: 1 })).toBeNull();
  expect(axis({ x: 0, y: 0 })).toBeNull();
});
