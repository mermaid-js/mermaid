// Mermaid's own code, under the MIT License: see the NOTICE file.

// Checks the label geometry against Go's own results (#1493): `generated/vectors/label.json` of
// the conformance suite, which the oracle writes on js/wasm (tools/tala-oracle/_inject/labels.go),
// where Go's `math` runs its pure-Go code (D774). Native arm64 values would differ from the port
// by one ulp in some arrowhead points, so nothing here may be regenerated natively. Three tables,
// every float as its IEEE 754 bits:
//
// - `points`: `label.Position.GetPointOnRoute` for the twelve positions on an edge, one that is
//   not on an edge and the unset one, on 60 routes.
// - `arrowheads`: `labelgeom.ArrowheadTopLeft`, d2's `GetArrowheadLabelPosition` as TALA calls
//   it, with every arrowhead of d2target and an unknown one.
// - `tiers`: the label positions of each preference tier of each shape type.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newPoint } from './geo/point.ts';
import type { Point } from './geo/point.ts';
import { arrowheadTopLeft } from './labelgeom/arrowhead.ts';
import { kindString, shapeLabelPositionPreferences } from './nodeshape/label-policy.ts';
import type { LabelTier } from './nodeshape/label-policy.ts';
import { newShape } from './nodeshape/shape.ts';
import { getPointOnRoute } from './label/edge-positions.ts';
import { positionFromString, positionString } from './label/position.ts';

const GOLDEN = join(import.meta.dirname, '../../conformance/src/tala/generated/vectors/label.json');

interface TierRow {
  readonly type: string;
  readonly kind: string;
  readonly tier: LabelTier;
  readonly positions: readonly string[];
}

interface LabelVectors {
  readonly routes: readonly (readonly string[])[];
  readonly points: readonly (readonly string[])[];
  readonly arrowheads: readonly (readonly string[])[];
  readonly tiers: readonly TierRow[];
}

const vectors = JSON.parse(readFileSync(GOLDEN, 'utf8')) as LabelVectors;

const scratch = new DataView(new ArrayBuffer(8));

function fromHex(hex: string): number {
  scratch.setBigUint64(0, BigInt(`0x${hex}`));
  return scratch.getFloat64(0);
}

function toHex(x: number): string {
  scratch.setFloat64(0, x);
  return scratch.getBigUint64(0).toString(16).padStart(16, '0');
}

const routes = vectors.routes.map((bits) => {
  const route: Point[] = [];
  for (let i = 0; i < bits.length; i += 2) {
    route.push(newPoint(fromHex(bits[i] as string), fromHex(bits[i + 1] as string)));
  }
  return route;
});

const routeAt = (index: string): Point[] => routes[Number(index)] as Point[];

describe('label geometry against Go', () => {
  it('has rows in each table', () => {
    expect(routes).toHaveLength(60);
    expect(vectors.points).toHaveLength(60 * 14);
    expect(vectors.arrowheads).toHaveLength(60 * 8);
    expect(vectors.tiers).toHaveLength(24 * 4);
    // Some rows are for a position that is not on an edge: Go answers nil.
    expect(vectors.points.filter((row) => row.length === 7).length).toBe(60 * 2);
  });

  it('places a label on a route (GetPointOnRoute)', () => {
    const wrong: string[] = [];
    vectors.points.forEach((row, n) => {
      const [route, position, strokeWidth, percentage, width, height, index, x, y] = row as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string | undefined,
        string | undefined,
      ];
      const got = getPointOnRoute(
        positionFromString(position),
        routeAt(route),
        fromHex(strokeWidth),
        fromHex(percentage),
        fromHex(width),
        fromHex(height)
      );
      const gotRow =
        got.point === undefined
          ? [String(got.index)]
          : [String(got.index), toHex(got.point.x), toHex(got.point.y)];
      const want = x === undefined ? [index] : [index, x, y];
      if (gotRow.join() !== want.join()) wrong.push(`${n}: ${position} ${gotRow.join(' ')}`);
    });
    expect({ wrong: wrong.length, first: wrong.slice(0, 3) }).toEqual({ wrong: 0, first: [] });
  });

  it('places an arrowhead label (ArrowheadTopLeft)', () => {
    const wrong: string[] = [];
    vectors.arrowheads.forEach((row, n) => {
      const [route, isTarget, source, target, width, height, stroke, x, y] = row as [
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
        string,
      ];
      const strokeWidth = Number(stroke);
      const got = arrowheadTopLeft(
        routeAt(route),
        isTarget === 'true',
        { source, target },
        fromHex(width),
        fromHex(height),
        strokeWidth < 0 ? undefined : strokeWidth
      );
      if (toHex(got.x) !== x || toHex(got.y) !== y) {
        wrong.push(`${n}: ${source}/${target} ${toHex(got.x)} ${toHex(got.y)}`);
      }
    });
    expect({ wrong: wrong.length, first: wrong.slice(0, 3) }).toEqual({ wrong: 0, first: [] });
  });

  it('gives each shape type its label positions in each tier', () => {
    for (const row of vectors.tiers) {
      const shape = newShape(row.type, { topLeft: newPoint(0, 0), width: 100, height: 50 });
      expect(shape, row.type).toBeDefined();
      if (shape === undefined) continue;
      const got = [...shapeLabelPositionPreferences(shape, row.tier)]
        .map(positionString)
        .sort((a, b) => positionFromString(a) - positionFromString(b));
      expect({ type: row.type, tier: row.tier, got }).toEqual({
        type: row.type,
        tier: row.tier,
        got: row.positions,
      });
      expect(kindString(shape.kind)).toBe(row.kind);
    }
  });
});
