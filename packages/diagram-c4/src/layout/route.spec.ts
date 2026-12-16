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

describe('c4 router past a boundary header (mermaid-v13#997)', () => {
  const a = box(0, 0, 100, 50);
  const b = box(0, 300, 100, 50);
  const header: Outline = { ...box(30, 150, 40, 20), form: 'header' };
  const around = { others: [a, b], headers: [header] };

  it('moves a straight line sideways, onto the next free place', () => {
    const first = route(a, b, { shift: 0, ...around, lanes: fresh() });
    expect(first.kind).toBe('line');
    expect(first.points[0]).toBeLessThanOrEqual(header.x - M.near);

    const lanes = fresh();
    lanes.take(first.points);
    const next = route(a, b, { shift: 0, ...around, lanes });
    expect(next.kind).toBe('line');
    expect(next.points[0]).toBeGreaterThanOrEqual(header.x + header.width + M.near);
  });

  it('goes round with a relation that is one of a pair, whose place is planned', () => {
    expect(route(a, b, { shift: M.laneStep, ...around, lanes: fresh() }).kind).toBe('bent');
  });

  it('crosses the header as before where the only way round runs against an element', () => {
    // Two elements leave 1 px each side of the header's text.
    const walls = [box(-200, 100, 229, 150), box(71, 100, 229, 150)];
    const others = [a, b, ...walls];
    expect(route(a, b, { shift: 0, others, headers: [header], lanes: fresh() })).toEqual(
      route(a, b, { shift: 0, others, lanes: fresh() })
    );
  });

  it('keeps what the straight line took when it keeps the straight line', () => {
    const walls = [box(-200, 100, 229, 150), box(71, 100, 229, 150)];
    const lanes = fresh();
    route(a, b, { shift: 0, others: [a, b, ...walls], headers: [header], lanes });
    expect(lanes.free(true, 50, a.y + a.height, b.y)).toBe(false);
  });

  it('takes the lane of the way round, and not of the straight line it left', () => {
    const lanes = fresh();
    const { points } = route(a, b, { shift: 0, ...around, lanes });
    expect(lanes.free(true, points[0]!, a.y + a.height, b.y)).toBe(false);
    expect(lanes.free(true, 50, a.y + a.height, b.y)).toBe(true);
  });
});

describe('c4 router, a way round that is not clear (mermaid-v13#997)', () => {
  it('is refused where it would run straight through an element', () => {
    const a = box(0, 0, 100, 100);
    const b = box(300, 300, 100, 100);
    const element = box(180, 180, 40, 40);
    // Header text closes every side of b but its corners, where the straight line enters.
    const headers: Outline[] = [
      box(290, 308, 10, 92),
      box(308, 290, 92, 10),
      box(400, 308, 10, 92),
      box(308, 400, 92, 10),
    ].map((h) => ({ ...h, form: 'header' }));
    const others = [a, b, element];
    const drawn = route(a, b, { shift: 0, others, headers, lanes: fresh() });
    expect(drawn.kind).toBe('bent');
    expect(drawn).toEqual(route(a, b, { shift: 0, others, lanes: fresh() }));
  });

  it('is refused where no detour clears the headers', () => {
    const a = box(0, 0, 100, 50);
    const b = box(0, 300, 100, 50);
    const others = [a, b, box(20, 150, 60, 40)];
    // One header reaches past both shapes; two more close every lane the detour tries beyond it.
    const out = M.lane - 1;
    const headers: Outline[] = [
      box(-20, 100, 140, 20),
      box(120 + out, 220, 200, 20),
      box(-220 - out, 220, 200, 20),
    ].map((h) => ({ ...h, form: 'header' }));
    expect(route(a, b, { shift: 0, others, headers, lanes: fresh() })).toEqual(
      route(a, b, { shift: 0, others, lanes: fresh() })
    );
  });

  it('keeps the ports it took, so the next line leaves from another place', () => {
    const a = box(0, 0, 100, 50);
    const b = box(200, 300, 100, 50);
    const header: Outline = { ...box(150, 140, 100, 20), form: 'header' };
    const lanes = fresh();
    const around = { shift: 0, others: [a, b, box(120, 150, 20, 40)], headers: [header] };
    const first = route(a, b, { ...around, lanes });
    const second = route(a, b, { ...around, lanes });
    expect(second.points.slice(0, 2)).not.toEqual(first.points.slice(0, 2));
  });
});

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
