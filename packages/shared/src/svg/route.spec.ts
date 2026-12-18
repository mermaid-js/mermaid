import { describe, expect, it } from 'vitest';
import type { RoutePoint } from '@mermaid-js/core/layout';
import { streamWriter } from '@mermaid-js/core/svg';
import {
  curveKind,
  curveReporter,
  curveResolver,
  DEFAULT_CURVE,
  drawEdgeRoute,
  routePath,
  type CurveKind,
} from './route.ts';

const down = (x: number, y: number): RoutePoint => ({ x, y, axis: 'v' });
const side = (x: number, y: number): RoutePoint => ({ x, y, axis: 'h' });

// The route the layered engine gives an edge between two ranks: down, across, down.
const Z: RoutePoint[] = [down(0, 0), down(0, 50), side(100, 50), down(100, 100)];

const path = (kind: CurveKind, route: readonly RoutePoint[] = Z, trim = 0): string =>
  routePath(streamWriter(), route, kind, trim, trim).d;

describe('routePath step curves (#356, D602)', () => {
  it.each(['step', 'stepBefore', 'stepAfter'] as const)('%s has right angles only', (kind) => {
    expect(path(kind)).not.toMatch(/[QAC]/);
    expect(path(kind, Z, 6)).not.toMatch(/[QAC]/);
  });

  it('draws the three step variants differently for one route', () => {
    const [step, before, after] = (['step', 'stepBefore', 'stepAfter'] as const).map((k) =>
      path(k)
    );
    expect(new Set([step, before, after]).size).toBe(3);
  });

  it('puts the step in the middle, near the start or near the end of the leg', () => {
    expect(path('step')).toBe('M0,0L0,50L100,50L100,100');
    const before = path('stepBefore');
    const after = path('stepAfter');
    expect(before).toMatch(/^M0,0L0,(\d+(\.\d+)?)L100,\1L100,100$/);
    expect(after).toMatch(/^M0,0L0,(\d+(\.\d+)?)L100,\1L100,100$/);
    const y = (d: string): number => Number(/^M0,0L0,([\d.]+)/.exec(d)![1]);
    expect(y(before)).toBeLessThan(50);
    expect(y(after)).toBeGreaterThan(50);
  });

  it('leaves a route with more than one bend as the engine routed it', () => {
    const detour = [
      down(0, 0),
      down(0, 20),
      side(60, 20),
      down(60, 80),
      side(100, 80),
      down(100, 100),
    ];
    expect(path('stepBefore', detour)).toBe(path('step', detour));
  });

  it.each(['stepBefore', 'stepAfter'] as const)(
    '%s leaves a U-shaped route as the engine routed it',
    (kind) => {
      // The across leg (y 120) lies beyond both ends (y 0 and 100): moving it between them would
      // make the last leg enter the node from the wrong side.
      const u = [down(0, 0), down(0, 120), side(100, 120), down(100, 100)];
      expect(path(kind, u)).toBe(path('step', u));
      expect(path(kind, u)).toBe('M0,0L0,120L100,120L100,100');
      expect(path(kind, u, 6)).toBe(path('step', u, 6));
      // And the same with the legs running across.
      const across = [side(0, 0), side(120, 0), down(120, 100), side(100, 100)];
      expect(path(kind, across)).toBe(path('step', across));
    }
  );

  it('moves the across leg only where it lies clear of the marker room at both ends', () => {
    const tight = [down(0, 0), down(0, 10), side(100, 10), down(100, 20)];
    for (const kind of ['stepBefore', 'stepAfter'] as const) {
      expect(path(kind, tight, 12)).toBe(path('step', tight, 12));
    }
  });

  it('turns an interior offset leg by the plain inset, without marker room', () => {
    // Not from the layered engine: a diagonal leg between two bends. The marker room (6) belongs to
    // the first and last legs only, so this leg turns a quarter of its 40 away from each end.
    const bent = [down(0, 0), down(0, 20), down(60, 60), down(60, 100)];
    expect(path('stepBefore', bent, 6)).toContain('L60,30');
    expect(path('stepAfter', bent, 6)).toContain('L0,50');
    expect(path('step', bent, 6)).toContain('L60,40');
    for (const k of ['step', 'stepBefore', 'stepAfter'] as const) {
      expect(path(k, bent, 6)).not.toMatch(/[QAC]/);
    }
  });

  it('keeps the marker room at the ends of a two-point offset route', () => {
    const diagonal = [down(0, 0), down(100, 100)];
    const [step, before, after] = (['step', 'stepBefore', 'stepAfter'] as const).map((k) =>
      path(k, diagonal, 6)
    );
    expect(step).toContain('L0,50');
    expect(before).toContain('L0,');
    expect(new Set([step, before, after]).size).toBe(3);
    const ys = (d: string): number[] => [...d.matchAll(/L0,([\d.]+)/g)].map((m) => Number(m[1]!));
    expect(Math.min(...ys(before!))).toBeGreaterThanOrEqual(6);
    expect(Math.max(...ys(after!))).toBeLessThanOrEqual(94);
  });

  it('leaves rounded corners as arcs and curved legs as S-curves', () => {
    expect(path('rounded')).toMatch(/A5,5/);
    expect(path('curved')).toMatch(/C/);
  });
});

describe('curveKind (#356, D602, D681)', () => {
  it('returns each known name unchanged and warns for none', () => {
    const seen: unknown[] = [];
    for (const k of ['linear', 'step', 'stepBefore', 'stepAfter', 'rounded']) {
      expect(curveKind(k, (w) => seen.push(w))).toBe(k);
    }
    expect(curveKind('basis', (w) => seen.push(w))).toBe('curved');
    expect(curveKind(undefined, (w) => seen.push(w))).toBe('curved');
    expect(seen).toEqual([]);
  });

  it('draws an unknown name with the default curve and reports it as CURVE_UNKNOWN (D681)', () => {
    const seen: { code: string; message: string }[] = [];
    expect(DEFAULT_CURVE).toBe('rounded');
    expect(curveKind('bogus', (w) => seen.push(w))).toBe(DEFAULT_CURVE);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.code).toBe('CURVE_UNKNOWN');
    expect(seen[0]!.message).toContain('bogus');
    expect(seen[0]!.message).toContain('rounded');
    expect(seen[0]).not.toHaveProperty('path');
  });

  it('stays silent without a sink', () => {
    expect(curveKind('bogus')).toBe(DEFAULT_CURVE);
  });
});

describe('curveReporter', () => {
  it('warns once per unknown name, however many edges use it', () => {
    const seen: string[] = [];
    const kind = curveReporter((w) => seen.push(w.message));
    for (const c of ['bogus', 'bogus', 'oops', 'bogus', 'step', undefined]) kind(c);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toContain('bogus');
    expect(seen[1]).toContain('oops');
  });

  it('starts afresh for every render', () => {
    const seen: string[] = [];
    curveReporter((w) => seen.push(w.message))('bogus');
    curveReporter((w) => seen.push(w.message))('bogus');
    expect(seen).toHaveLength(2);
  });
});

describe('curveResolver (D733)', () => {
  const quiet = (): void => undefined;

  it("takes the type's own key over the global curve", () => {
    expect(curveResolver('linear', 'rounded', quiet)('step')).toBe('step');
  });

  it('takes the first own value that is set, strongest first', () => {
    const curve = curveResolver('linear', 'rounded', quiet);
    expect(curve(undefined, 'stepAfter', 'step')).toBe('stepAfter');
    expect(curve('basis', 'stepAfter')).toBe('curved');
  });

  it("takes the global curve over the type's default", () => {
    const curve = curveResolver('linear', 'curved', quiet);
    expect(curve(undefined)).toBe('linear');
    expect(curve()).toBe('linear');
  });

  it("draws the type's default when nothing is set", () => {
    expect(curveResolver(undefined, 'rounded', quiet)(undefined, undefined)).toBe('rounded');
    expect(curveResolver(undefined, 'curved', quiet)()).toBe('curved');
  });

  it('draws an unknown name with DEFAULT_CURVE and warns CURVE_UNKNOWN once per render', () => {
    const seen: { code: string; message: string }[] = [];
    const curve = curveResolver('bogus', 'curved', (w) => seen.push(w));
    expect(curve()).toBe(DEFAULT_CURVE);
    expect(curve(undefined)).toBe(DEFAULT_CURVE);
    expect(curve('oops')).toBe(DEFAULT_CURVE);
    expect(curve('step')).toBe('step');
    expect(seen.map((w) => w.code)).toEqual(['CURVE_UNKNOWN', 'CURVE_UNKNOWN']);
    expect(seen[0]!.message).toContain('bogus');
    expect(seen[1]!.message).toContain('oops');
  });
});

describe("routePath's corner radius (D878)", () => {
  const rounded = (radius: number | undefined, route: readonly RoutePoint[] = Z, trim = 0) =>
    routePath(streamWriter(), route, 'rounded', trim, trim, radius).d;

  it('rounds with 5 when no radius is given, as before', () => {
    expect(rounded(undefined)).toBe(path('rounded'));
    expect(rounded(undefined)).toMatch(/A5,5/);
  });

  it('rounds with the radius given, less where a run is too short for it', () => {
    expect(rounded(12)).toMatch(/A12,12/);
    // The middle run is 100 long and turns at both ends: no corner takes more than half of it.
    for (const [, r] of rounded(400).matchAll(/A([\d.]+),/g))
      expect(Number(r)).toBeLessThanOrEqual(50);
  });

  it('turns at the point itself for a radius of 0', () => {
    expect(rounded(0)).toBe('M0,0L0,50L100,50L100,100');
  });

  it('stays finite on short runs and with marker room at both ends', () => {
    const short: RoutePoint[] = [down(0, 0), down(0, 4), side(4, 4), down(4, 8)];
    for (const r of [0, 3, 8, 1e6]) {
      expect(rounded(r, short, 3)).not.toMatch(/NaN|Infinity/);
      expect(rounded(r, Z, 6)).not.toMatch(/NaN|Infinity/);
    }
  });

  it('leaves every other curve as it was', () => {
    for (const kind of ['curved', 'linear', 'step'] as const)
      expect(routePath(streamWriter(), Z, kind, 0, 0, 30).d).toBe(path(kind));
  });
});

describe('drawEdgeRoute (D733, D878)', () => {
  it('prefers the engine curve over a self-loop and edge curve, and forwards radius', () => {
    const got = drawEdgeRoute(
      streamWriter(),
      { points: Z, curve: 'step', radius: 12 },
      { source: 'A', target: 'A', curve: 'linear' },
      0,
      0
    );
    expect(got.d).toBe(routePath(streamWriter(), Z, 'step', 0, 0, 12).d);
  });

  it('rounds a self-loop when the engine sets no curve, and uses e.curve otherwise', () => {
    const selfLoop = drawEdgeRoute(
      streamWriter(),
      { points: Z, radius: 10 },
      { source: 'A', target: 'A', curve: 'linear' },
      0,
      0
    );
    expect(selfLoop.d).toBe(routePath(streamWriter(), Z, 'rounded', 0, 0, 10).d);

    const normal = drawEdgeRoute(
      streamWriter(),
      { points: Z },
      { source: 'A', target: 'B', curve: 'linear' },
      0,
      0
    );
    expect(normal.d).toBe(routePath(streamWriter(), Z, 'linear', 0, 0).d);
  });

  it('uses a caller-owned points copy when given, and leaves route.points untouched otherwise', () => {
    const original = Z.map((p) => ({ ...p }));
    const fromRoute = drawEdgeRoute(
      streamWriter(),
      { points: original },
      { source: 'A', target: 'B', curve: 'rounded' },
      4,
      6
    );
    expect(original).toEqual(Z);

    const handed = Z.map((p) => ({ ...p }));
    const fromHanded = drawEdgeRoute(
      streamWriter(),
      { points: original },
      { source: 'A', target: 'B', curve: 'rounded' },
      4,
      6,
      handed
    );
    expect(fromHanded.d).toBe(fromRoute.d);
  });

  it('draws cubic S-curves for diagonal curved segments along both vertical and horizontal axes', () => {
    const vert = routePath(streamWriter(), [down(0, 0), down(40, 80)], 'curved', 0, 0).d;
    const horiz = routePath(streamWriter(), [side(0, 0), side(80, 40)], 'curved', 0, 0).d;
    expect(vert).toBe('M0,0C0,40 40,40 40,80');
    expect(horiz).toBe('M0,0C40,0 40,40 80,40');
  });
});
