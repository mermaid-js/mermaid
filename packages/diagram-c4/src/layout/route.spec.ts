import { describe, expect, it } from 'vitest';
import { C4_METRICS as M } from './metrics.ts';
import { Lanes, route, Work } from './route.ts';
import type { Outline } from './shapes.ts';

const box = (x: number, y: number, width: number, height: number): Outline => ({
  x,
  y,
  width,
  height,
  form: 'rounded',
});
const fresh = (): Lanes => new Lanes(new Work(M.careBudget));

describe('c4 router elbows', () => {
  it('takes the shorter of two clear elbows', () => {
    const a = box(0, 0, 50, 100);
    const b = box(200, 300, 50, 100);
    const between = box(115, 190, 20, 20);
    const r = route(a, b, { shift: 0, others: [a, b, between], lanes: fresh() });
    // Down from a's bottom, across and into b's top: shorter than out of a's side.
    expect(r.points[1]).toBe(a.y + a.height);
  });
});
